import fs from "node:fs";
import path from "node:path";

/**
 * Returns the writable data root:
 * - In local dev/start: `process.cwd()`
 * - In packaged Electron (.exe / .dmg): `process.env.SPARKLING_USER_DATA` (app.getPath("userData"))
 */
export function getRuntimeRoot(): string {
  return process.env.SPARKLING_USER_DATA?.trim() || process.cwd();
}

export function getUploadsRoot(): string {
  const dir = path.join(getRuntimeRoot(), "public", "uploads");
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

export function getClipsRoot(): string {
  if (process.env.SPARKLING_USER_DATA?.trim()) {
    const dir = path.join(getRuntimeRoot(), "clips");
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    return dir;
  }
  return path.resolve(process.cwd(), "..", "dist", "clips");
}

export function resolveMediaFilePath(mediaUrl?: string): string | null {
  if (!mediaUrl) return null;

  const candidateUploadDirs = [
    getUploadsRoot(),
    path.resolve(process.cwd(), "public", "uploads")
  ];
  const candidateClipDirs = [
    getClipsRoot(),
    path.resolve(process.cwd(), "..", "dist", "clips")
  ];

  let uploadRel = "";
  let clipName = "";

  if (mediaUrl.startsWith("/api/media/file")) {
    const u = new URL(mediaUrl, "http://localhost");
    const upload = u.searchParams.get("upload");
    const name = u.searchParams.get("name");
    if (upload) {
      uploadRel = path.normalize(decodeURIComponent(upload)).replace(/^(\.\.[/\\])+/, "").replace(/^[/\\]+/, "");
    } else if (name) {
      clipName = path.basename(name);
    }
  } else if (mediaUrl.startsWith("/uploads/")) {
    uploadRel = path
      .normalize(decodeURIComponent(mediaUrl.replace("/uploads/", "")))
      .replace(/^(\.\.[/\\])+/, "")
      .replace(/^[/\\]+/, "");
  }

  if (uploadRel) {
    for (const root of candidateUploadDirs) {
      const resolved = path.resolve(root, uploadRel);
      if (resolved.startsWith(path.resolve(root)) && fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
        return resolved;
      }
    }
  }

  if (clipName) {
    for (const root of candidateClipDirs) {
      const resolved = path.resolve(root, clipName);
      if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
        return resolved;
      }
    }
  }

  return null;
}
