import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { NextRequest, NextResponse } from "next/server";
import {
  finishPlatformTab,
  isPlatformSessionConnected,
  openPlatformTab,
  resetPlatformBrowserSession,
  setPlatformSessionConnected,
  SHARED_PROFILE_DIR
} from "@/lib/shared-browser";
import { readDb, writeDb } from "@/lib/store";

const execFileAsync = promisify(execFile);

function resolveDiskMediaPath(mediaUrl?: string): string | null {
  if (!mediaUrl) return null;
  let filePath = "";
  if (mediaUrl.startsWith("/api/media/file")) {
    const u = new URL(mediaUrl, "http://localhost");
    const upload = u.searchParams.get("upload");
    const name = u.searchParams.get("name");
    if (upload) {
      const safeRel = path.normalize(decodeURIComponent(upload)).replace(/^(\.\.[/\\])+/, "");
      filePath = path.join(process.cwd(), "public", "uploads", safeRel);
    } else if (name) {
      filePath = path.resolve(process.cwd(), "..", "dist", "clips", path.basename(name));
    }
  } else if (mediaUrl.startsWith("/uploads/")) {
    const safeRel = path
      .normalize(decodeURIComponent(mediaUrl.replace("/uploads/", "")))
      .replace(/^(\.\.[/\\])+/, "");
    filePath = path.join(process.cwd(), "public", "uploads", safeRel);
  }
  return filePath && fs.existsSync(filePath) ? filePath : null;
}

/** Fit any image cleanly into a 1080x1350 (4:5) frame so Instagram shows the full image without cropping. */
async function prepareInstagramMedia(srcPath: string): Promise<string> {
  if (!/\.(png|jpe?g|webp)$/i.test(srcPath)) {
    return srcPath;
  }
  const outDir = path.join(process.cwd(), "public", "uploads", "ig-ready");
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, `ig-${Date.now()}.jpg`);
  try {
    await execFileAsync("ffmpeg", [
      "-y",
      "-i",
      srcPath,
      "-vf",
      "scale=1080:1350:force_original_aspect_ratio=decrease,pad=1080:1350:(ow-iw)/2:(oh-ih)/2:color=#0B0B0F",
      "-q:v",
      "2",
      outPath
    ]);
    return fs.existsSync(outPath) ? outPath : srcPath;
  } catch {
    return srcPath;
  }
}

export async function GET() {
  return NextResponse.json({
    connected: isPlatformSessionConnected("instagram"),
    profileDir: SHARED_PROFILE_DIR
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      action: "login" | "reset" | "post_instagram";
      queue_id?: string;
      caption?: string;
      auto_submit?: boolean;
    };

    if (body.action === "reset") {
      await resetPlatformBrowserSession("instagram");
      return NextResponse.json({ connected: false, message: "Instagram browser session cleared." });
    }

    if (body.action === "login") {
      await openPlatformTab("https://www.instagram.com/accounts/login/");
      setPlatformSessionConnected("instagram", true);
      return NextResponse.json({
        status: "login_window_opened",
        message: "Opened Instagram tab in shared browser. Sign in once, then return to the dashboard."
      });
    }

    if (body.action === "post_instagram") {
      if (!body.queue_id) {
        return NextResponse.json({ error: "queue_id is required" }, { status: 400 });
      }

      const db = readDb();
      const idx = db.queue.findIndex((q) => q.queue_id === body.queue_id);
      if (idx < 0) {
        return NextResponse.json({ error: "Queue item not found" }, { status: 404 });
      }

      const item = db.queue[idx];
      const rawMediaPath = resolveDiskMediaPath(item.media_url);
      if (!rawMediaPath) {
        return NextResponse.json(
          { error: "Instagram requires an image or video attachment on the queue item." },
          { status: 400 }
        );
      }

      const mediaPath = await prepareInstagramMedia(rawMediaPath);
      const { context, page } = await openPlatformTab("https://www.instagram.com/");
      await page.waitForTimeout(3000);

      if (/accounts\/login/i.test(page.url())) {
        return NextResponse.json(
          { error: "Instagram session is not logged in yet. Connect Instagram Browser in Settings first." },
          { status: 401 }
        );
      }

      const createBtn = page
        .locator('svg[aria-label="New post"], a:has-text("Create"), span:text-is("Create")')
        .first();
      await createBtn.waitFor({ state: "visible", timeout: 10000 });
      await createBtn.click();
      await page.waitForTimeout(1000);

      const postOption = page.locator('span:text-is("Post"), a:has-text("Post")').first();
      if ((await postOption.count()) > 0 && (await postOption.isVisible())) {
        await postOption.click().catch(() => {});
        await page.waitForTimeout(800);
      }

      const fileInput = page.locator('input[type="file"]').first();
      await fileInput.setInputFiles(mediaPath);
      await page.waitForTimeout(3000);

      // Instagram Web has 2 "Next" steps: Crop -> Edit/Filters -> Caption
      for (let i = 0; i < 2; i++) {
        const nextBtn = page
          .locator(
            '[role="dialog"] [role="button"]:text-is("Next"), [role="dialog"] button:text-is("Next")'
          )
          .first();
        try {
          await nextBtn.waitFor({ state: "visible", timeout: 6000 });
          await nextBtn.click();
          await page.waitForTimeout(1500);
        } catch {
          break;
        }
      }

      const captionBox = page
        .locator(
          '[role="dialog"] [role="textbox"][contenteditable="true"], [role="dialog"] [aria-label*="Write a caption" i], [role="dialog"] textarea'
        )
        .first();
      await captionBox.waitFor({ state: "visible", timeout: 10000 });
      await captionBox.click();
      await page.waitForTimeout(300);
      const igCaption = body.caption || item.body;
      await page.keyboard.insertText(igCaption);
      await page.waitForTimeout(500);

      if (body.auto_submit) {
        const shareBtn = page
          .locator(
            '[role="dialog"] [role="button"]:text-is("Share"), [role="dialog"] button:text-is("Share")'
          )
          .first();
        await shareBtn.waitFor({ state: "visible", timeout: 8000 });
        await shareBtn.click();
        await page.waitForTimeout(5000);

        db.queue[idx] = {
          ...item,
          status: "published",
          published_at: new Date().toISOString(),
          publish_results: {
            ...(item.publish_results || {}),
            ig_browser: "instagram:auto_posted"
          }
        };
        writeDb(db);
        await finishPlatformTab(context, page);

        return NextResponse.json({
          status: "auto_posted",
          message: "Auto-posted full 4:5 resized image to Instagram.",
          item: db.queue[idx]
        });
      }

      return NextResponse.json({
        status: "draft_ready",
        message: "Instagram draft ready in browser with full 4:5 image. Review and click Share!"
      });
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to launch Instagram browser";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
