import fs from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";

export async function GET(req: NextRequest) {
  const appId = req.nextUrl.searchParams.get("app_id");

  const belongsToCurrentApp = (filename: string) => {
    if (!appId || appId === "all") return true;
    return filename.toLowerCase().includes(appId.toLowerCase());
  };
  const clipsDir = path.resolve(process.cwd(), "..", "dist", "clips");
  const uploadsDir = path.join(process.cwd(), "public", "uploads");

  const renderedClips: Array<{ name: string; url: string; type: "video" }> = [];
  if (fs.existsSync(clipsDir)) {
    for (const f of fs.readdirSync(clipsDir)) {
      if (f.endsWith(".mp4") && belongsToCurrentApp(f)) {
        renderedClips.push({
          name: f,
          url: `/api/media/file?source=clips&name=${encodeURIComponent(f)}`,
          type: "video"
        });
      }
    }
  }

  const uploadedMedia: Array<{ name: string; url: string; type: "image" | "video" }> = [];
  if (fs.existsSync(uploadsDir)) {
    for (const f of fs.readdirSync(uploadsDir)) {
      const full = path.join(uploadsDir, f);
      if (!fs.statSync(full).isFile()) continue;
      if (!/\.(mp4|mov|webm|png|jpe?g|webp)$/i.test(f)) continue;
      if (!belongsToCurrentApp(f)) continue;
      const isVid = /\.(mp4|mov|webm)$/i.test(f);
      uploadedMedia.push({
        name: f,
        url: `/api/media/file?upload=${encodeURIComponent(f)}`,
        type: isVid ? "video" : "image"
      });
    }
  }

  return NextResponse.json({
    clips: renderedClips,
    uploads: uploadedMedia,
    assets: [...renderedClips, ...uploadedMedia]
  });
}

export async function POST(req: NextRequest) {
  const form = await req.formData();
  const file = form.get("file");
  const appIdRaw = String(form.get("app_id") || "").replace(/[^a-z0-9-_]/gi, "");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No file provided" }, { status: 400 });
  }

  const uploadsDir = path.join(process.cwd(), "public", "uploads");
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }

  const prefix = appIdRaw ? `${appIdRaw}-` : "";
  const safeName = `${prefix}${Date.now()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
  const destPath = path.join(uploadsDir, safeName);
  const buffer = Buffer.from(await file.arrayBuffer());
  fs.writeFileSync(destPath, buffer);

  const isVid = /\.(mp4|mov|webm)$/i.test(safeName);
  return NextResponse.json({
    ok: true,
    name: safeName,
    url: `/api/media/file?upload=${encodeURIComponent(safeName)}`,
    type: isVid ? "video" : "image"
  });
}

export async function DELETE(req: NextRequest) {
  const urlParam = req.nextUrl.searchParams.get("url");
  const appId = req.nextUrl.searchParams.get("app_id")?.trim().toLowerCase();
  const clearAll = req.nextUrl.searchParams.get("all") === "true";

  const clipsDir = path.resolve(process.cwd(), "..", "dist", "clips");
  const uploadsDir = path.resolve(process.cwd(), "public", "uploads");

  if (clearAll) {
    let deleted = 0;
    const shouldRemove = (filename: string) => {
      if (!appId || appId === "all") return true;
      return filename.toLowerCase().includes(appId);
    };

    if (fs.existsSync(clipsDir)) {
      for (const f of fs.readdirSync(clipsDir)) {
        if (shouldRemove(f)) {
          fs.rmSync(path.join(clipsDir, f), { force: true });
          deleted++;
        }
      }
    }

    if (fs.existsSync(uploadsDir)) {
      for (const f of fs.readdirSync(uploadsDir)) {
        const full = path.join(uploadsDir, f);
        if (fs.statSync(full).isFile() && shouldRemove(f)) {
          fs.rmSync(full, { force: true });
          deleted++;
        }
      }
      if (appId && appId !== "all") {
        const storeDir = path.join(uploadsDir, "store", appId.replace(/[^a-z0-9-_]/gi, ""));
        if (fs.existsSync(storeDir)) {
          fs.rmSync(storeDir, { recursive: true, force: true });
          deleted++;
        }
      } else {
        for (const sub of ["store", "story-renders", "story-frames"]) {
          const subDir = path.join(uploadsDir, sub);
          if (fs.existsSync(subDir)) {
            fs.rmSync(subDir, { recursive: true, force: true });
            deleted++;
          }
        }
      }
    }

    return NextResponse.json({ ok: true, deleted });
  }

  if (!urlParam) {
    return NextResponse.json({ error: "Missing url or all=true" }, { status: 400 });
  }

  let targetPath = "";
  if (urlParam.startsWith("/api/media/file")) {
    const u = new URL(urlParam, "http://localhost");
    const uploadRel = u.searchParams.get("upload");
    const clipName = u.searchParams.get("name");
    if (uploadRel) {
      const cleanRel = decodeURIComponent(uploadRel).replace(/^[/\\]+/, "");
      const candidate = path.resolve(uploadsDir, cleanRel);
      if (candidate.startsWith(uploadsDir)) targetPath = candidate;
    } else if (clipName) {
      targetPath = path.resolve(clipsDir, path.basename(clipName));
    }
  } else if (urlParam.startsWith("/uploads/")) {
    const cleanRel = decodeURIComponent(urlParam.replace(/^\/uploads\//, "")).replace(/^[/\\]+/, "");
    const candidate = path.resolve(uploadsDir, cleanRel);
    if (candidate.startsWith(uploadsDir)) targetPath = candidate;
  }

  if (!targetPath || !fs.existsSync(targetPath)) {
    return NextResponse.json({ error: "Media file not found" }, { status: 404 });
  }

  fs.rmSync(targetPath, { force: true });
  return NextResponse.json({ ok: true, deleted: 1 });
}
