import fs from "node:fs";
import path from "node:path";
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

function resolveDiskMediaPath(mediaUrl?: string): string | null {
  if (!mediaUrl) return null;
  let filePath = "";
  if (mediaUrl.startsWith("/api/media/file")) {
    const u = new URL(mediaUrl, "http://localhost");
    const uploadRel = u.searchParams.get("upload");
    if (uploadRel) {
      const cleanRel = decodeURIComponent(uploadRel).replace(/^[/\\]+/, "");
      filePath = path.resolve(process.cwd(), "public", "uploads", cleanRel);
    } else {
      const name = path.basename(u.searchParams.get("name") || "");
      if (!name) return null;
      filePath = path.resolve(process.cwd(), "..", "dist", "clips", name);
    }
  } else if (mediaUrl.startsWith("/uploads/")) {
    const name = path.basename(decodeURIComponent(mediaUrl.replace("/uploads/", "")));
    filePath = path.join(process.cwd(), "public", "uploads", name);
  } else {
    return null;
  }
  return fs.existsSync(filePath) ? filePath : null;
}

export async function GET() {
  return NextResponse.json({
    connected: isPlatformSessionConnected("facebook"),
    profileDir: SHARED_PROFILE_DIR
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      action: "login" | "reset" | "post_feed" | "post_group";
      queue_id?: string;
      group_url?: string;
      auto_submit?: boolean;
    };

    if (body.action === "reset") {
      await resetPlatformBrowserSession("facebook");
      return NextResponse.json({ connected: false, message: "Facebook browser session cleared." });
    }

    if (body.action === "login") {
      await openPlatformTab("https://www.facebook.com/");
      setPlatformSessionConnected("facebook", true);

      return NextResponse.json({
        status: "login_window_opened",
        message:
          "Opened Facebook tab in shared browser. Log in once (including 2FA), then return to the dashboard."
      });
    }

    if (body.action === "post_feed" || body.action === "post_group") {
      if (!body.queue_id) {
        return NextResponse.json({ error: "queue_id is required" }, { status: 400 });
      }

      const db = readDb();
      const idx = db.queue.findIndex((q) => q.queue_id === body.queue_id);
      if (idx < 0) {
        return NextResponse.json({ error: "Queue item not found" }, { status: 404 });
      }

      const item = db.queue[idx];
      const targetUrl =
        body.action === "post_group" && body.group_url?.trim()
          ? body.group_url.trim()
          : "https://www.facebook.com/";

      const mediaPath = resolveDiskMediaPath(item.media_url);
      const { context, page } = await openPlatformTab(targetUrl);
      await page.waitForTimeout(3000);

      const loginInput = page.locator('input[name="email"]');
      if ((await loginInput.count()) > 0 && (await loginInput.first().isVisible())) {
        return NextResponse.json(
          {
            error:
              "Facebook session is not logged in yet. Log in inside the open browser window first, then click the button again."
          },
          { status: 401 }
        );
      }

      let openedComposer = false;
      for (let attempt = 0; attempt < 6 && !openedComposer; attempt++) {
        const composerTriggers = [
          page.locator('[role="button"]', { hasText: "What's on your mind" }).first(),
          page.locator('[role="button"]', { hasText: "Write something" }).first(),
          page.locator('[role="button"]', { hasText: "Create post" }).first(),
          page.locator('[aria-label="Create a post"] [role="button"]').first(),
          page.locator('span:has-text("What\'s on your mind")').first(),
          page.locator('span:has-text("Write something")').first(),
          page.locator('[role="button"]:has-text("Photo/video")').first()
        ];

        for (const trigger of composerTriggers) {
          try {
            if ((await trigger.count()) > 0 && (await trigger.isVisible())) {
              await trigger.click({ timeout: 4000 });
              openedComposer = true;
              break;
            }
          } catch {
            // try next selector
          }
        }
        if (!openedComposer) await page.waitForTimeout(1000);
      }

      if (!openedComposer) {
        return NextResponse.json(
          {
            status: "manual_assist",
            message: `Opened Facebook (${page.url()}), but could not locate the post composer button automatically. If this is a Facebook Page, make sure you are switched into the Page profile or paste manually.`
          },
          { status: 200 }
        );
      }

      const textbox = page
        .locator('[role="dialog"] [role="textbox"][contenteditable="true"]')
        .last();
      await textbox.waitFor({ state: "visible", timeout: 10000 });
      const dialog = page
        .locator('[role="dialog"]')
        .filter({ has: page.locator('[role="textbox"][contenteditable="true"]') })
        .last();
      await textbox.click();
      await page.keyboard.insertText(item.body);

      let mediaAttached = false;
      if (mediaPath) {
        let fileInput = dialog.locator('input[type="file"]').first();
        if ((await fileInput.count()) === 0) {
          const photoBtn = dialog
            .locator('[aria-label*="Photo/video" i], [aria-label*="Photo" i]')
            .first();
          if ((await photoBtn.count()) > 0) {
            await photoBtn.click();
            await page.waitForTimeout(1000);
          }
          fileInput = dialog.locator('input[type="file"]').first();
        }
        if ((await fileInput.count()) > 0) {
          await fileInput.setInputFiles(mediaPath);
          mediaAttached = true;
          await page.waitForTimeout(2500);
        }
      }

      if (body.auto_submit) {
        const postBtn = dialog
          .locator('[aria-label="Post"][role="button"], div[role="button"]:has-text("Post")')
          .last();
        await postBtn.waitFor({ state: "visible", timeout: 10000 });
        await postBtn.click();
        await page.waitForTimeout(4500);

        db.queue[idx] = {
          ...item,
          status: "published",
          published_at: new Date().toISOString(),
          publish_results: {
            ...(item.publish_results || {}),
            fb_browser: body.action === "post_group" ? "group:auto_posted" : "feed:auto_posted"
          }
        };
        writeDb(db);
        await finishPlatformTab(context, page);

        return NextResponse.json({
          status: "auto_posted",
          mediaAttached,
          message: `Auto-posted to ${body.action === "post_group" ? "Facebook Group" : "Personal News Feed"}${mediaAttached ? " with media" : ""}.`,
          item: db.queue[idx]
        });
      }

      return NextResponse.json({
        status: "draft_ready",
        mediaAttached,
        message: `Draft ready in open Chromium window (${mediaAttached ? "caption + media attached" : "caption filled"}). Review and click Post!`
      });
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to launch Chromium browser";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
