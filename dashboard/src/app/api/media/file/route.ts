import fs from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";

function getMime(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".mp4") return "video/mp4";
  if (ext === ".mov") return "video/quicktime";
  if (ext === ".webm") return "video/webm";
  if (ext === ".png") return "image/png";
  if (ext === ".webp") return "image/webp";
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  return "application/octet-stream";
}

export async function GET(req: NextRequest) {
  const uploadRel = req.nextUrl.searchParams.get("upload");
  const name = req.nextUrl.searchParams.get("name");

  let filePath = "";

  if (uploadRel) {
    const cleanRel = decodeURIComponent(uploadRel).replace(/^[/\\]+/, "");
    const uploadsRoot = path.resolve(process.cwd(), "public", "uploads");
    const candidate = path.resolve(uploadsRoot, cleanRel);
    if (!candidate.startsWith(uploadsRoot)) {
      return NextResponse.json({ error: "Invalid path" }, { status: 400 });
    }
    filePath = candidate;
  } else if (name) {
    const safeName = path.basename(name);
    filePath = path.resolve(process.cwd(), "..", "dist", "clips", safeName);
  } else {
    return NextResponse.json({ error: "Missing file name or upload path" }, { status: 400 });
  }

  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    return NextResponse.json({ error: "File not found" }, { status: 404 });
  }

  const data = fs.readFileSync(filePath);
  return new NextResponse(data, {
    headers: {
      "Content-Type": getMime(filePath),
      "Content-Length": String(data.length),
      "Cache-Control": "no-store"
    }
  });
}
