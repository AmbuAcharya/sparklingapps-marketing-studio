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
    connected: isPlatformSessionConnected("linkedin"),
    profileDir: SHARED_PROFILE_DIR
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      action: "login" | "reset" | "post_company";
      queue_id?: string;
      company_url?: string;
      auto_submit?: boolean;
    };

    if (body.action === "reset") {
      await resetPlatformBrowserSession("linkedin");
      return NextResponse.json({ connected: false, message: "LinkedIn browser session cleared." });
    }

    if (body.action === "login") {
      await openPlatformTab("https://www.linkedin.com/login");
      setPlatformSessionConnected("linkedin", true);

      return NextResponse.json({
        status: "login_window_opened",
        message:
          "Opened LinkedIn tab in shared browser. Log in once, then return to the dashboard."
      });
    }

    if (body.action === "post_company") {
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
        body.company_url?.trim() ||
        db.linkedin_company_url?.trim() ||
        "https://www.linkedin.com/feed/";

      const mediaPath = resolveDiskMediaPath(item.media_url);
      const { context, page } = await openPlatformTab(targetUrl);
      await page.waitForTimeout(3500);

      const loginInput = page.locator('input#username, input[name="session_key"]');
      if ((await loginInput.count()) > 0 && (await loginInput.first().isVisible())) {
        return NextResponse.json(
          {
            error:
              "LinkedIn session is not logged in yet. Log in inside the open browser window first, then try again."
          },
          { status: 401 }
        );
      }

      const tryOpenComposer = async (): Promise<boolean> => {
        // Wait briefly for SPA hydration across main page and any embedded frames
        for (let attempt = 0; attempt < 8; attempt++) {
          const targets = [page, ...page.frames()];
          for (const frame of targets) {
            const directTriggers = [
              frame.locator('button:has-text("Start a post")').first(),
              frame.locator('[role="button"]:has-text("Start a post")').first(),
              frame.locator('a:has-text("Start a post")').first(),
              frame.locator('button:has-text("Create a post")').first(),
              frame.locator('button[aria-label*="Start a post" i]').first(),
              frame.locator('span:text-is("Start a post")').first()
            ];

            for (const trigger of directTriggers) {
              try {
                if ((await trigger.count()) > 0 && (await trigger.isVisible())) {
                  await trigger.click({ timeout: 5000 });
                  return true;
                }
              } catch {
                // try next selector
              }
            }

            // LinkedIn Company Admin sidebar has a "Create" button that opens a menu with "Start a post"
            const createTriggers = [
              frame.locator('aside button:has-text("Create"), nav button:has-text("Create")').first(),
              frame.locator('button:text-is("Create")').first(),
              frame.locator('a:text-is("Create")').first(),
              frame.locator('[role="button"]:text-is("Create")').first()
            ];
            for (const createBtn of createTriggers) {
              try {
                if ((await createBtn.count()) > 0 && (await createBtn.isVisible())) {
                  await createBtn.click({ timeout: 4000 });
                  await page.waitForTimeout(800);
                  const menuPost = frame
                    .locator(
                      'button:has-text("Start a post"), [role="menuitem"]:has-text("Start a post"), [role="button"]:has-text("Start a post"), a:has-text("Start a post"), span:text-is("Start a post"), button:text-is("Post"), [role="menuitem"]:text-is("Post")'
                    )
                    .first();
                  if ((await menuPost.count()) > 0 && (await menuPost.isVisible())) {
                    await menuPost.click({ timeout: 4000 });
                    return true;
                  }
                }
              } catch {
                // try next selector
              }
            }
          }

          await page.waitForTimeout(1000);
        }
        return false;
      };

      let openedComposer = await tryOpenComposer();

      // If on public company page without composer, try clicking "Manage page" / "View as admin"
      if (!openedComposer) {
        const adminBtn = page
          .locator(
            'a:has-text("Manage page"), a:has-text("View as admin"), button:has-text("View as admin"), a:has-text("Super admin view"), a[href*="/admin/"]'
          )
          .first();
        if ((await adminBtn.count()) > 0 && (await adminBtn.isVisible())) {
          await adminBtn.click({ timeout: 4000 }).catch(() => {});
          await page.waitForTimeout(3000);
          openedComposer = await tryOpenComposer();
        }
      }

      if (!openedComposer) {
        return NextResponse.json({
          status: "manual_assist",
          currentUrl: page.url(),
          message: `Opened LinkedIn (${page.url()}), but could not find 'Start a post' or 'View as admin'. Verify that the signed-in LinkedIn account is an Admin of this Company Page, or paste your direct .../admin/ URL in Settings.`
        });
      }

      const dialog = page
        .locator('[role="dialog"], .artdeco-modal')
        .filter({
          has: page.locator(
            '.ql-editor[contenteditable="true"], [role="textbox"][contenteditable="true"]'
          )
        })
        .last();
      await dialog.waitFor({ state: "visible", timeout: 12000 });
      await page.waitForTimeout(500);

      let mediaAttached = false;
      if (mediaPath) {
        let fileInput = dialog.locator('input[type="file"]').first();
        if ((await fileInput.count()) === 0) {
          const mediaBtn = dialog
            .locator(
              'button[aria-label*="Add media" i], button[aria-label*="Add a photo" i], button[aria-label*="Add a video" i], button[aria-label*="media" i], button[aria-label*="photo" i], button[aria-label*="video" i]'
            )
            .first();
          if ((await mediaBtn.count()) > 0) {
            const chooserPromise = page.waitForEvent("filechooser", { timeout: 3500 }).catch(() => null);
            await mediaBtn.click();
            const chooser = await chooserPromise;
            if (chooser) {
              await chooser.setFiles(mediaPath);
              mediaAttached = true;
              await page.waitForTimeout(2500);
            } else {
              await page.waitForTimeout(1200);
              fileInput = dialog.locator('input[type="file"]').first();
            }
          }
        }
        if (!mediaAttached && (await fileInput.count()) > 0) {
          await fileInput.setInputFiles(mediaPath);
          mediaAttached = true;
          await page.waitForTimeout(2500);
        }
        if (mediaAttached) {
          // Wait for Next / Done button to become enabled (videos/large images take a few seconds to process)
          for (let step = 0; step < 2; step++) {
            const nextBtn = page
              .locator('[role="dialog"] button:has-text("Next"), .artdeco-modal button:has-text("Next"), [role="dialog"] button:has-text("Done"), .artdeco-modal button:has-text("Done")')
              .last();
            try {
              await nextBtn.waitFor({ state: "visible", timeout: 8000 });
              // Wait until enabled (up to 15s)
              for (let w = 0; w < 15; w++) {
                if (!(await nextBtn.isDisabled().catch(() => false))) break;
                await page.waitForTimeout(1000);
              }
              await nextBtn.click();
              await page.waitForTimeout(1500);
            } catch {
              break;
            }
          }
        }
      }

      // Query editor freshly from page AFTER media Next/Done so we never hold a stale dialog reference
      const textbox = page
        .locator(
          '[role="dialog"] .ql-editor[contenteditable="true"], .artdeco-modal .ql-editor[contenteditable="true"], [role="dialog"] [role="textbox"][contenteditable="true"], .artdeco-modal [role="textbox"][contenteditable="true"]'
        )
        .first();
      await textbox.waitFor({ state: "visible", timeout: 15000 });
      await textbox.click();
      await page.waitForTimeout(250);
      await textbox.fill(item.body).catch(() => {});
      const currentText = ((await textbox.innerText().catch(() => "")) || "").trim();
      if (!currentText) {
        await textbox.click();
        await page.keyboard.insertText(item.body);
      }
      await page.waitForTimeout(400);

      if (body.auto_submit) {
        const postBtn = page
          .locator(
            '[role="dialog"] button.share-actions__primary-action, .artdeco-modal button.share-actions__primary-action, [role="dialog"] button:text-is("Post"), .artdeco-modal button:text-is("Post"), [role="dialog"] button[aria-label="Post"], .artdeco-modal button[aria-label="Post"]'
          )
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
            li_browser: "company_page:auto_posted"
          }
        };
        writeDb(db);
        await finishPlatformTab(context, page);

        return NextResponse.json({
          status: "auto_posted",
          mediaAttached,
          message: `Auto-posted to LinkedIn Company Page${mediaAttached ? " with media" : ""}.`,
          item: db.queue[idx]
        });
      }

      return NextResponse.json({
        status: "draft_ready",
        mediaAttached,
        message: `LinkedIn Company Page draft ready in open browser window (${
          mediaAttached ? "caption + media attached" : "caption filled"
        }). Review and click Post!`
      });
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to launch Chromium browser";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
