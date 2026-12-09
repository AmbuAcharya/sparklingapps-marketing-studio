import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { NextRequest, NextResponse } from "next/server";

const execFileAsync = promisify(execFile);

export async function GET(req: NextRequest) {
  const appId = (req.nextUrl.searchParams.get("app_id") || "demon-dungeon").replace(
    /[^a-z0-9-_]/gi,
    ""
  );
  const engineRoot = path.resolve(process.cwd(), "..");
  const rawVideoPath = path.join(engineRoot, "assets", `${appId}-raw.mp4`);
  const fallbackRawPath = path.join(engineRoot, "assets", "demon-dungeon-raw.mp4");
  const foundPath = fs.existsSync(rawVideoPath)
    ? rawVideoPath
    : fs.existsSync(fallbackRawPath)
    ? fallbackRawPath
    : null;

  const videoStatus = foundPath
    ? {
        exists: true,
        size_mb: Number((fs.statSync(foundPath).size / (1024 * 1024)).toFixed(1))
      }
    : { exists: false };

  const clipsPath = path.join(engineRoot, "config", "clips.demon-dungeon.json");
  if (!fs.existsSync(clipsPath)) {
    return NextResponse.json({ clips: [], notes: "", videoStatus });
  }
  const data = JSON.parse(fs.readFileSync(clipsPath, "utf-8"));
  return NextResponse.json({
    clips: data.clips || [],
    notes: data.notes || "",
    videoStatus
  });
}

export async function POST(req: NextRequest) {
  const body = (await req.json()) as { app_id?: string; input_path?: string; dry_run?: boolean };
  const app_id = body.app_id || "demon-dungeon";
  const safeId = app_id.replace(/[^a-z0-9-_]/gi, "");
  const input_path = body.input_path || `assets/${safeId}-raw.mp4`;
  const dry_run = body.dry_run ?? true;

  const engineRoot = path.resolve(process.cwd(), "..");
  const scriptPath = path.join(engineRoot, "scripts", "clip_generator.py");
  const appConfig = path.join(engineRoot, "config", "apps.example.json");
  const clipsConfig = path.join(engineRoot, "config", "clips.demon-dungeon.json");
  const outDir = path.join(engineRoot, "dist", "clips");

  const args = [
    scriptPath,
    "--app",
    appConfig,
    "--app-id",
    app_id,
    "--clips",
    clipsConfig,
    "--input",
    path.resolve(engineRoot, input_path),
    "--output",
    outDir
  ];
  if (dry_run) args.push("--dry-run");

  try {
    const { stdout, stderr } = await execFileAsync("python", args, { cwd: engineRoot });
    return NextResponse.json({ ok: true, dry_run, output: stdout || stderr, outDir });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to run clip_generator.py";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
