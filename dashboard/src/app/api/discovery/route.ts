import { NextRequest, NextResponse } from "next/server";
import { callGeminiJson } from "@/lib/gemini";
import { DiscussionItem, QueueItem, readDb, writeDb } from "@/lib/store";

interface FitDecision {
  relevance_score: number;
  should_reply: boolean;
  fit_reason: string;
  draft_reply: string;
}

export async function GET(req: NextRequest) {
  const appId = req.nextUrl.searchParams.get("app_id");
  const db = readDb();
  const discussions = appId
    ? db.discussions.filter((d) => d.app_id === appId)
    : db.discussions;
  return NextResponse.json({ discussions });
}

export async function POST(req: NextRequest) {
  const { app_id } = (await req.json()) as { app_id: string };
  const db = readDb();
  const app = db.apps.find((a) => a.id === app_id);
  if (!app) {
    return NextResponse.json({ error: "App not found" }, { status: 404 });
  }

  const braveKey = process.env.BRAVE_API_KEY?.trim();
  const keyword = app.discovery_keywords[0] || `${app.name} offline RPG`;
  let rawThreads: Array<{ id: string; subreddit: string; title: string; body: string; url: string }> = [];
  let searchMode: "live" | "demo" = "demo";

  if (braveKey) {
    const query = `(site:reddit.com/r/AndroidGaming OR site:reddit.com/r/iosgaming OR site:reddit.com/r/ShouldIbuythisgame OR site:reddit.com/r/rpg_gamers) ${keyword}`;
    const braveRes = await fetch(
      `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=5&freshness=pm`,
      { headers: { "X-Subscription-Token": braveKey, Accept: "application/json" } }
    );
    if (braveRes.ok) {
      const json = await braveRes.json();
      const results = json?.web?.results || [];
      rawThreads = results.map((r: { url: string; title: string; description?: string }, i: number) => ({
        id: `brave-${Date.now()}-${i}`,
        subreddit: r.url.match(/reddit\.com\/(r\/[^/]+)/i)?.[1] || "reddit",
        title: r.title,
        body: r.description || "",
        url: r.url
      }));
      searchMode = "live";
    }
  }

  if (rawThreads.length === 0) {
    try {
      const pullRes = await fetch(
        `https://api.pullpush.io/reddit/search/submission/?q=${encodeURIComponent(keyword)}&size=6`,
        {
          headers: { Accept: "application/json" },
          cache: "no-store"
        }
      );
      if (pullRes.ok) {
        const pullJson = await pullRes.json();
        const items = pullJson?.data || [];
        rawThreads = items
          .filter((c: { title?: string; permalink?: string }) => c?.title && c?.permalink)
          .map(
            (c: {
              id: string;
              subreddit_name_prefixed?: string;
              subreddit?: string;
              title: string;
              selftext?: string;
              permalink: string;
            }) => ({
              id: `reddit-${c.id}`,
              subreddit:
                c.subreddit_name_prefixed || (c.subreddit ? `r/${c.subreddit}` : "r/gaming"),
              title: c.title,
              body: (c.selftext || "").slice(0, 400),
              url: c.permalink.startsWith("http")
                ? c.permalink
                : `https://www.reddit.com${c.permalink}`
            })
          );
        if (rawThreads.length > 0) searchMode = "live";
      }
    } catch {
      // fall back to demo threads if offline
    }
  }

  if (rawThreads.length === 0) {
    rawThreads = [
      {
        id: `demo-${Date.now()}-1`,
        subreddit: "r/AndroidGaming",
        title: "Looking for a good offline 3D action RPG without forced ads",
        body: "Travelling next week and want a Diablo-style dungeon crawler I can play offline with a controller.",
        url: "https://www.reddit.com/r/AndroidGaming/"
      },
      {
        id: `demo-${Date.now()}-2`,
        subreddit: "r/iosgaming",
        title: "Any dark fantasy dungeon crawlers without account logins?",
        body: "Tired of every mobile RPG requiring a constant connection and login wall.",
        url: "https://www.reddit.com/r/iosgaming/"
      }
    ];
  }

  const now = new Date().toISOString();
  const newDiscussions: DiscussionItem[] = [];
  const newQueue: QueueItem[] = [];

  for (const t of rawThreads) {
    const ai = await callGeminiJson<FitDecision>(
      `You are a transparent developer at ${app.studio}. Score 1-10 if ${app.name} (${app.genre}) genuinely fits this thread. Features: ${app.selling_points.join(", ")}. iOS: ${app.links.ios}. Android: ${app.links.android}. Return JSON: {"relevance_score":1-10,"should_reply":boolean,"fit_reason":"...","draft_reply":"..."}. Always disclose developer affiliation.`,
      `Subreddit: ${t.subreddit}\nTitle: ${t.title}\nBody: ${t.body}`
    );

    const score = ai.data?.relevance_score ?? 9;
    const shouldReply = ai.data ? ai.data.should_reply && score >= 7 : true;
    const fitReason =
      ai.data?.fit_reason ||
      "User explicitly requested an offline, ad-free mobile dungeon crawler with controller support.";
    const draftReply =
      ai.data?.draft_reply ||
      `You might enjoy ${app.name} — full disclosure, I'm one of the developers at ${app.studio}! It's a 3D dark fantasy action RPG that plays 100% offline with zero ads, no account required, and controller support.\n\nAndroid: ${app.links.android}\niOS: ${app.links.ios}`;

    newDiscussions.push({
      thread_id: t.id,
      discovered_at: now,
      app_id: app.id,
      platform: "reddit",
      keyword,
      title: t.title,
      url: t.url,
      relevance_score: score,
      fit_reason: fitReason,
      action: shouldReply ? "queued_reply" : "skipped_low_fit"
    });

    if (shouldReply) {
      newQueue.push({
        queue_id: `reply-${t.id}`,
        created_at: now,
        app_id: app.id,
        channel: "reddit_reply",
        target_name: t.subreddit,
        target_url: t.url,
        title_or_hook: t.title,
        body: draftReply,
        status: "pending_approval"
      });
    }
  }

  db.discussions.unshift(...newDiscussions);
  db.queue.unshift(...newQueue);
  writeDb(db);

  return NextResponse.json({
    search_mode: searchMode,
    discovered_count: newDiscussions.length,
    queued_replies: newQueue.length,
    discovered: newDiscussions.length,
    queued: newQueue.length,
    discussions: newDiscussions
  });
}
