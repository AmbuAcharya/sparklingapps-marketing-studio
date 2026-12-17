import { NextRequest, NextResponse } from "next/server";
import {
  isPlatformSessionConnected,
  openPlatformTab,
  resetPlatformBrowserSession,
  SHARED_PROFILE_DIR,
  syncSessionsFromContext
} from "@/lib/shared-browser";
import { publishInstagramBrowser } from "@/lib/social-publishers";
import { readDb, writeDb } from "@/lib/store";

export async function GET() {
  const synced = await syncSessionsFromContext();
  return NextResponse.json({
    connected: synced.instagram ?? isPlatformSessionConnected("instagram"),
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
      return NextResponse.json({ connected: false, message: "Instagram session disconnected." });
    }

    if (body.action === "login") {
      await openPlatformTab("https://www.instagram.com/accounts/login/", "instagram");
      return NextResponse.json({
        status: "login_window_opened",
        message:
          "Opened Instagram in the Chrome window. Sign in once — status will turn Connected automatically."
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

      const outcome = await publishInstagramBrowser({
        item: db.queue[idx],
        caption: body.caption,
        autoSubmit: Boolean(body.auto_submit)
      });

      if (outcome.status === "auto_posted") {
        db.queue[idx] = {
          ...db.queue[idx],
          status: "published",
          published_at: new Date().toISOString(),
          publish_results: {
            ...(db.queue[idx].publish_results || {}),
            instagram: "browser:auto_posted"
          }
        };
        writeDb(db);
      }

      if (!outcome.ok && outcome.status === "login_required") {
        return NextResponse.json({ error: outcome.error }, { status: 401 });
      }
      if (!outcome.ok && outcome.status === "error") {
        return NextResponse.json({ error: outcome.error }, { status: 400 });
      }

      return NextResponse.json({
        status: outcome.status,
        mediaAttached: outcome.mediaAttached,
        message: outcome.message,
        item: db.queue[idx]
      });
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to launch Instagram browser";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
