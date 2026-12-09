import fs from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";

export async function GET(req: NextRequest) {
  const appId = req.nextUrl.searchParams.get("app_id") || "demon-dungeon";
  const safeId = appId.replace(/[^a-z0-9-_]/gi, "");
  const videoPath = path.resolve(process.cwd(), "..", "assets", `${safeId}-raw.mp4`);

  if (!fs.existsSync(videoPath)) {
    return NextResponse.json({ exists: false, path: videoPath });
  }
  const stat = fs.statSync(videoPath);
  return NextResponse.json({
    exists: true,
    path: videoPath,
    size_mb: Number((stat.size / (1024 * 1024)).toFixed(2))
  });
}

export async function POST(req: NextRequest) {
  const form = await req.formData();
  const file = form.get("file");
  const appId = String(form.get("app_id") || "demon-dungeon").replace(/[^a-z0-9-_]/gi, "");

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No video file provided" }, { status: 400 });
  }

  const assetsDir = path.resolve(process.cwd(), "..", "assets");
  if (!fs.existsSync(assetsDir)) {
    fs.mkdirSync(assetsDir, { recursive: true });
  }

  const destPath = path.join(assetsDir, `${appId}-raw.mp4`);
  const buffer = Buffer.from(await file.arrayBuffer());
  fs.writeFileSync(destPath, buffer);

  return NextResponse.json({
    ok: true,
    path: destPath,
    size_mb: Number((buffer.length / (1024 * 1024)).toFixed(2))
  });
}
