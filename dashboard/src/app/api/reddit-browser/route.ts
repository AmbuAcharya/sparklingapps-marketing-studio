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

export async function GET() {
  return NextResponse.json({
    connected: isPlatformSessionConnected("reddit"),
    profileDir: SHARED_PROFILE_DIR
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      action: "login" | "reset" | "post_reddit";
      queue_id?: string;
      subreddit_url?: string;
      title?: string;
      body_text?: string;
      auto_submit?: boolean;
    };

    if (body.action === "reset") {
      await resetPlatformBrowserSession("reddit");
      return NextResponse.json({ connected: false, message: "Reddit browser session cleared." });
    }

    if (body.action === "login") {
      await openPlatformTab("https://www.reddit.com/login/");
      setPlatformSessionConnected("reddit", true);
      return NextResponse.json({
        status: "login_window_opened",
        message: "Opened Reddit tab in shared browser. Sign in once, then return to dashboard."
      });
    }

    if (body.action === "post_reddit") {
      if (!body.queue_id) {
        return NextResponse.json({ error: "queue_id is required" }, { status: 400 });
      }

      const db = readDb();
      const idx = db.queue.findIndex((q) => q.queue_id === body.queue_id);
      if (idx < 0) {
        return NextResponse.json({ error: "Queue item not found" }, { status: 404 });
      }

      const item = db.queue[idx];
      let submitUrl = "https://www.reddit.com/r/playmygame/submit";
      const candidate = body.subreddit_url?.trim() || item.target_url?.trim() || "";
      const subMatch = candidate.match(/reddit\.com\/(r\/[^/?#]+)/i);
      if (subMatch) {
        submitUrl = `https://www.reddit.com/${subMatch[1]}/submit`;
      }

      const { context, page } = await openPlatformTab(submitUrl);
      await page.waitForTimeout(3000);

      if (/\/login/i.test(page.url())) {
        return NextResponse.json(
          { error: "Reddit session is not logged in yet. Connect Reddit Browser in Settings first." },
          { status: 401 }
        );
      }

      const titleText = (body.title || item.title_or_hook || "App update").slice(0, 290);
      const postBody = body.body_text || item.body;

      const titleInput = page
        .locator('textarea[name="title"], input[name="title"], [placeholder*="Title" i]')
        .first();
      await titleInput.waitFor({ state: "visible", timeout: 10000 });
      await titleInput.click();
      await titleInput.fill(titleText);

      const bodyInput = page
        .locator('[role="textbox"][contenteditable="true"], textarea[name="text"], div[contenteditable="true"]')
        .first();
      if ((await bodyInput.count()) > 0 && (await bodyInput.isVisible())) {
        await bodyInput.click();
        await bodyInput.fill(postBody).catch(async () => {
          await page.keyboard.insertText(postBody);
        });
      }

      if (body.auto_submit) {
        const postBtn = page
          .locator('button[type="submit"]:has-text("Post"), button:text-is("Post")')
          .last();
        await postBtn.waitFor({ state: "visible", timeout: 8000 });
        await postBtn.click();
        await page.waitForTimeout(4000);

        db.queue[idx] = {
          ...item,
          status: "published",
          published_at: new Date().toISOString(),
          publish_results: {
            ...(item.publish_results || {}),
            reddit_browser: "reddit:auto_posted"
          }
        };
        writeDb(db);
        await finishPlatformTab(context, page);

        return NextResponse.json({
          status: "auto_posted",
          message: `Auto-posted to Reddit (${submitUrl}).`,
          item: db.queue[idx]
        });
      }

      return NextResponse.json({
        status: "draft_ready",
        message: "Reddit post draft filled in browser. Review and click Post!"
      });
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to launch Reddit browser";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
