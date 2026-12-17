import fs from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { getClipsRoot, getUploadsRoot } from "@/lib/paths";
import { AppConfig, readDb, writeDb } from "@/lib/store";

export async function GET() {
  const db = readDb();
  return NextResponse.json({ apps: db.apps });
}

export async function POST(req: NextRequest) {
  const body = (await req.json()) as Partial<AppConfig>;
  if (!body.name?.trim()) {
    return NextResponse.json({ error: "App name is required" }, { status: 400 });
  }

  const db = readDb();
  const id =
    body.id?.trim() ||
    body.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");

  const newApp: AppConfig = {
    id,
    name: body.name.trim(),
    studio: body.studio?.trim() || "Sparkling Apps",
    contact_name: body.contact_name?.trim() || "Martijn van der Spek",
    genre: body.genre?.trim() || "Mobile Game",
    status: body.status || "active",
    links: {
      ios: body.links?.ios || "",
      android: body.links?.android || "",
      trailer: body.links?.trailer || "",
      instagram: body.links?.instagram || ""
    },
    selling_points: body.selling_points || [],
    discovery_keywords: body.discovery_keywords || [],
    hashtags: body.hashtags || [],
    cta_short: body.cta_short || `${body.name.trim()} — iOS & Android`
  };

  const existingIdx = db.apps.findIndex((a) => a.id === id);
  if (existingIdx >= 0) {
    db.apps[existingIdx] = newApp;
  } else {
    db.apps.push(newApp);
  }
  writeDb(db);
  return NextResponse.json({ app: newApp }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const body = (await req.json()) as {
    id?: string;
    status?: AppConfig["status"];
    name?: string;
    genre?: string;
    links?: Partial<AppConfig["links"]>;
  };
  if (!body.id) {
    return NextResponse.json({ error: "Missing app id" }, { status: 400 });
  }
  const db = readDb();
  const idx = db.apps.findIndex((a) => a.id === body.id);
  if (idx < 0) {
    return NextResponse.json({ error: "App not found" }, { status: 404 });
  }
  db.apps[idx] = {
    ...db.apps[idx],
    ...(body.status ? { status: body.status } : {}),
    ...(body.name !== undefined ? { name: body.name.trim() } : {}),
    ...(body.genre !== undefined ? { genre: body.genre.trim() } : {}),
    ...(body.links ? { links: { ...db.apps[idx].links, ...body.links } } : {})
  };
  writeDb(db);
  return NextResponse.json({ app: db.apps[idx] });
}

export async function DELETE(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("id")?.trim();
  if (!id) {
    return NextResponse.json({ error: "Missing app id" }, { status: 400 });
  }

  const db = readDb();
  const exists = db.apps.some((a) => a.id === id);
  if (!exists) {
    return NextResponse.json({ error: "App not found" }, { status: 404 });
  }

  db.apps = db.apps.filter((a) => a.id !== id);
  db.queue = db.queue.filter((q) => q.app_id !== id);
  db.discussions = db.discussions.filter((d) => d.app_id !== id);
  writeDb(db);

  const safeId = id.replace(/[^a-z0-9-_]/gi, "").toLowerCase();
  let removedFiles = 0;

  // Clear store cache folder
  const storeDir = path.join(getUploadsRoot(), "store", safeId);
  if (fs.existsSync(storeDir)) {
    fs.rmSync(storeDir, { recursive: true, force: true });
    removedFiles++;
  }

  // Clear app-specific uploads & rendered clips
  const uploadsDir = getUploadsRoot();
  if (fs.existsSync(uploadsDir)) {
    for (const f of fs.readdirSync(uploadsDir)) {
      const full = path.join(uploadsDir, f);
      if (fs.statSync(full).isFile() && f.toLowerCase().includes(safeId)) {
        fs.rmSync(full, { force: true });
        removedFiles++;
      }
    }
  }

  const clipsDir = getClipsRoot();
  if (fs.existsSync(clipsDir)) {
    for (const f of fs.readdirSync(clipsDir)) {
      if (f.toLowerCase().includes(safeId)) {
        fs.rmSync(path.join(clipsDir, f), { force: true });
        removedFiles++;
      }
    }
  }

  return NextResponse.json({ ok: true, deletedId: id, removedFiles });
}
