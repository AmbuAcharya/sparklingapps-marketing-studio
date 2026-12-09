import { NextRequest, NextResponse } from "next/server";
import { QueueItem, readDb, writeDb } from "@/lib/store";

export async function GET(req: NextRequest) {
  const appId = req.nextUrl.searchParams.get("app_id");
  const db = readDb();
  const items = appId ? db.queue.filter((q) => q.app_id === appId) : db.queue;
  return NextResponse.json({ queue: items });
}

export async function POST(req: NextRequest) {
  const body = (await req.json()) as Partial<QueueItem>;
  if (!body.body?.trim()) {
    return NextResponse.json({ error: "Post body is required" }, { status: 400 });
  }

  const db = readDb();
  const platforms = body.platforms?.length ? body.platforms : ["facebook", "linkedin"];
  const item: QueueItem = {
    queue_id: `post-${Date.now()}`,
    created_at: new Date().toISOString(),
    app_id: body.app_id || "demon-dungeon",
    channel: "social_post",
    target_name: platforms.join(", "),
    target_url: "",
    title_or_hook: body.title_or_hook?.trim() || "New Social Post",
    body: body.body.trim(),
    media_url: body.media_url || "",
    media_type: body.media_type || "none",
    platforms,
    status: body.status || "pending_approval"
  };

  db.queue.unshift(item);
  writeDb(db);
  return NextResponse.json({ item }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const body = (await req.json()) as {
    queue_id: string;
    status?: QueueItem["status"];
    title_or_hook?: string;
    body?: string;
    platforms?: string[];
    media_url?: string;
    media_type?: QueueItem["media_type"];
  };

  if (!body.queue_id) {
    return NextResponse.json({ error: "queue_id is required" }, { status: 400 });
  }

  const db = readDb();
  const idx = db.queue.findIndex((q) => q.queue_id === body.queue_id);
  if (idx < 0) {
    return NextResponse.json({ error: "Queue item not found" }, { status: 404 });
  }

  const item = db.queue[idx];
  db.queue[idx] = {
    ...item,
    ...(body.status ? { status: body.status } : {}),
    ...(body.title_or_hook !== undefined ? { title_or_hook: body.title_or_hook } : {}),
    ...(body.body !== undefined ? { body: body.body } : {}),
    ...(body.platforms ? { platforms: body.platforms, target_name: body.platforms.join(", ") } : {}),
    ...(body.media_url !== undefined ? { media_url: body.media_url } : {}),
    ...(body.media_type !== undefined ? { media_type: body.media_type } : {}),
    ...(body.status === "published" ? { published_at: new Date().toISOString() } : {})
  };

  writeDb(db);
  return NextResponse.json({ item: db.queue[idx] });
}

export async function DELETE(req: NextRequest) {
  const queueId = req.nextUrl.searchParams.get("queue_id");
  if (!queueId) {
    return NextResponse.json({ error: "queue_id is required" }, { status: 400 });
  }
  const db = readDb();
  const before = db.queue.length;
  db.queue = db.queue.filter((q) => q.queue_id !== queueId);
  if (db.queue.length === before) {
    return NextResponse.json({ error: "Queue item not found" }, { status: 404 });
  }
  writeDb(db);
  return NextResponse.json({ ok: true });
}
