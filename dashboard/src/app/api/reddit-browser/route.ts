import { NextRequest, NextResponse } from "next/server";
import {
  isPlatformSessionConnected,
  openPlatformTab,
  resetPlatformBrowserSession,
  SHARED_PROFILE_DIR,
  syncSessionsFromContext
} from "@/lib/shared-browser";
import { publishRedditBrowser } from "@/lib/social-publishers";
import { readDb, writeDb } from "@/lib/store";

export async function GET() {
  const synced = await syncSessionsFromContext();
  return NextResponse.json({
    connected: synced.reddit ?? isPlatformSessionConnected("reddit"),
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
      return NextResponse.json({ connected: false, message: "Reddit session disconnected." });
    }

    if (body.action === "login") {
      // Open reddit.com so session cookies initialize naturally and the user can click Log In cleanly
      await openPlatformTab("https://www.reddit.com/", "reddit");
      return NextResponse.json({
        status: "login_window_opened",
        message:
          "Opened Reddit in the maximized Chrome window. Click 'Log In' (top-right) to sign in — status will turn Connected automatically once logged in."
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

      const outcome = await publishRedditBrowser({
        item: db.queue[idx],
        subredditUrl: body.subreddit_url,
        title: body.title,
        bodyText: body.body_text,
        autoSubmit: Boolean(body.auto_submit)
      });

      if (outcome.status === "auto_posted") {
        db.queue[idx] = {
          ...db.queue[idx],
          status: "published",
          published_at: new Date().toISOString(),
          publish_results: {
            ...(db.queue[idx].publish_results || {}),
            reddit: "browser:auto_posted"
          }
        };
        writeDb(db);
      }

      if (!outcome.ok && outcome.status === "login_required") {
        return NextResponse.json({ error: outcome.error }, { status: 401 });
      }

      return NextResponse.json({
        status: outcome.status,
        mediaAttached: outcome.mediaAttached,
        message: outcome.message,
        error: outcome.error,
        item: db.queue[idx]
      });
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to launch Reddit browser";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
