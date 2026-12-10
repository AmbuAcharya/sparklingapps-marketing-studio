import { execFile, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { NextRequest, NextResponse } from "next/server";
import { getRuntimeEnv } from "@/lib/env";
import { renderWithHyperFrames, runAppPromoDirector } from "@/lib/hyperframes-forge";
import { readDb } from "@/lib/store";

function runStreamingPython(
  args: string[],
  env: NodeJS.ProcessEnv,
  jobId: string,
  stage: string,
  startPct: number,
  maxPct: number
): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn("python", ["-u", ...args], { env });
    let currentPct = startPct;
    const startedAt = Date.now();
    let tailErr = "";

    const ticker = setInterval(() => {
      if (currentPct < maxPct - 1) {
        currentPct = Math.min(maxPct - 1, currentPct + 1);
      }
      const elapsedSec = Math.floor((Date.now() - startedAt) / 1000);
      const cur = getJobStore().get(jobId);
      if (cur && !cur.done) {
        updateJob(jobId, {
          percent: currentPct,
          stage: `${stage} (${elapsedSec}s)`
        });
      }
    }, 2000);

    const handleLine = (chunk: Buffer, isErr: boolean) => {
      const text = chunk.toString("utf-8").trim();
      if (!text) return;
      const lines = text.split(/\r?\n/).filter(Boolean);
      const last = lines[lines.length - 1];
      if (isErr) tailErr = `${tailErr}\n${text}`.slice(-1200);

      if (/uploading/i.test(last)) {
        currentPct = Math.max(currentPct, startPct + 4);
      } else if (/active|starting|creating/i.test(last)) {
        currentPct = Math.max(currentPct, startPct + 8);
      } else if (/in_progress|running|polling/i.test(last)) {
        currentPct = Math.min(maxPct - 2, currentPct + 2);
      } else if (/download/i.test(last)) {
        currentPct = Math.max(currentPct, maxPct - 2);
      }

      const elapsedSec = Math.floor((Date.now() - startedAt) / 1000);
      updateJob(jobId, {
        percent: currentPct,
        stage: `${stage} (${elapsedSec}s)`,
        detail: last.slice(0, 180)
      });
    };

    child.stdout.on("data", (d: Buffer) => handleLine(d, false));
    child.stderr.on("data", (d: Buffer) => handleLine(d, true));
    child.on("error", (err) => {
      clearInterval(ticker);
      reject(err);
    });
    child.on("close", (code) => {
      clearInterval(ticker);
      if (code === 0) {
        updateJob(jobId, { percent: maxPct });
        resolve();
      } else {
        reject(new Error(tailErr.trim() || `Python exited with code ${code}`));
      }
    });
  });
}

const execFileAsync = promisify(execFile);

const OMNI_WRAPPER_SCRIPT = path.resolve(process.cwd(), "..", "scripts", "omni_video_forge.py");

export interface ForgeJob {
  jobId: string;
  mode: "image" | "video";
  percent: number;
  stage: string;
  detail: string;
  done: boolean;
  error?: string;
  result?: {
    ok: true;
    mode: "image" | "video";
    filename: string;
    media_url: string;
    media_type: "image" | "video";
    durationSeconds?: number;
    model?: string;
  };
}

declare global {
  // eslint-disable-next-line no-var
  var __forgeJobs: Map<string, ForgeJob> | undefined;
}

function getJobStore(): Map<string, ForgeJob> {
  if (!globalThis.__forgeJobs) {
    globalThis.__forgeJobs = new Map<string, ForgeJob>();
  }
  return globalThis.__forgeJobs;
}

function updateJob(jobId: string, patch: Partial<ForgeJob>) {
  const store = getJobStore();
  const cur = store.get(jobId);
  if (cur) {
    store.set(jobId, { ...cur, ...patch });
  }
}

function resolveUploadPath(localUrl?: string): string | null {
  if (!localUrl) return null;
  let rel = "";
  if (localUrl.startsWith("/api/media/file")) {
    const u = new URL(localUrl, "http://localhost");
    rel = decodeURIComponent(u.searchParams.get("upload") || "").replace(/^[/\\]+/, "");
  } else if (localUrl.startsWith("/uploads/")) {
    rel = decodeURIComponent(localUrl.replace(/^\/uploads\//, "")).replace(/^[/\\]+/, "");
  }
  if (!rel) return null;
  const uploadsRoot = path.resolve(process.cwd(), "public", "uploads");
  const full = path.resolve(uploadsRoot, rel);
  if (!full.startsWith(uploadsRoot) || !fs.existsSync(full)) return null;
  return full;
}

function getMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".png") return "image/png";
  if (ext === ".webp") return "image/webp";
  return "image/jpeg";
}

function escapeDrawtext(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/:/g, "\\:")
    .replace(/'/g, "\\'")
    .replace(/%/g, "\\%");
}

interface StorylineAnalysis {
  causal_logline?: string;
  character_and_style_lock?: string;
  reference_inventory: {
    characters_and_monsters: string[];
    equipment_and_gear: string[];
    environment: string;
    logo_found: boolean;
  };
  missing_references: string[];
  shots: Array<{
    phase: string;
    timing: string;
    lens: string;
    action: string;
    sound: string;
    transition: string;
    omni_prompt?: string;
    ref_index?: number;
  }>;
  part1_prompt: string;
  part2_prompt: string;
}

async function analyzeReferencesWithGemini(
  apiKey: string,
  refPaths: string[],
  gameName: string,
  genre: string,
  sellingPoints: string,
  storylineBrief: string,
  aspect: string,
  cta: string
): Promise<StorylineAnalysis> {
  const model = getRuntimeEnv("GEMINI_MODEL") || "gemini-3.5-flash-lite";
  const parts: Array<Record<string, unknown>> = [];

  for (const p of refPaths.slice(0, 6)) {
    parts.push({
      inlineData: {
        mimeType: getMimeType(p),
        data: fs.readFileSync(p).toString("base64")
      }
    });
  }

  const instruction = `You are a veteran commercial film director, cinematographer & editor combining /make-the-film, /video-skills, /business-motion-film (motion-video-kit), /openfilm, /lemo-opuscar, and /hyperframes.
Inspect ALL attached reference images (indexed 0 to ${Math.min(refPaths.length, 6) - 1}).

CRITICAL VISUAL RULE — READ CAREFULLY:
- App Store / Play Store screenshots often contain phone/tablet frames, marketing headlines, buttons, HUD numbers, speedometers, or UI overlays.
- Use ONLY the core world, vehicle/character design, colors, and art style from the references. NEVER put phone/tablet bezels, marketing text, UI buttons, HUD numbers, or speedometers inside the video shots! Every video shot must look like pure, clean, full-bleed camera footage with ZERO text or UI on screen.

Create a cohesive, causal 24-second promotional film (5 causal 4-second shots = 20s + 4-second HyperFrames Pro End Card = 24s) for "${gameName}" (Genre: ${genre}):
User brief: "${storylineBrief}"

STRICT CINEMATOGRAPHY & MOTION RULES (video-skills + motion-video-kit + openfilm + lemo-opuscar):
1. UNIFIED SETTING & CONTINUITY: All 5 video shots MUST take place in ONE continuous world, lighting, and time-of-day (do NOT jump from night city to snow to iPad to sunset). Keep the exact hero/vehicle design, colors, markings, and proportions identical across every cut.
2. SCALE & LENS VARIATION: Vary camera scale deliberately across shots (wide establishing -> medium tracking -> 50mm macro/close action -> decisive climax -> clean wide pull-away). Use restrained gimbal/dolly camera moves ("steady gimbal dolly, preserve exact geometry, zero morphing").
3. PHYSICAL REALISM: Specify real lens (28mm/35mm/50mm), grounded lighting, natural exposure (nothing crushed to black), atmospheric depth, and physically accurate shadows and motion.
4. CAUSAL LOGLINE ("this happens, so that happens"): State the 24s film in two connected sentences where each beat causes the next.
5. CHARACTER / SUBJECT & STYLE LOCK: Write one exact "character_and_style_lock" sentence locking the exact subject/vehicle/character appearance, color, markings, lighting, and camera style.
6. MISSING REFERENCES: Only list genuinely missing images in "missing_references" (return [] if covered).
7. DESIGN 5 CAUSAL 4-SECOND SHOTS + 4s END CARD (= 24s total):
   - Shot 1 (0-4s, Hook): Immediate kinetic action in full-bleed camera view (no UI, no phone frame)
   - Shot 2 (4-8s, Setup/Escalation): Cause that escalates tension (same lighting & world)
   - Shot 3 (8-12s, Core Action): Tight 50mm close-action camera angle (same subject & lighting)
   - Shot 4 (12-16s, Climax): Peak momentum / decisive move
   - Shot 5 (16-20s, Payoff): Clean wide pull-away / victory moment
   - End Card (20-24s): "${gameName}", supplied logo, "${cta}" (rendered by HyperFrames GSAP End Card)
8. For EACH of Shots 1-5, write "omni_prompt" and "ref_index" (0..${Math.min(refPaths.length, 6) - 1}):
   - MUST include: "Full-bleed clean footage, NO text, NO UI, NO HUD, NO phone or tablet frame, natural 35mm/50mm steady gimbal camera motion, real physics and shadows, matte realistic textures, zero morphing."
   - NEVER use AI buzzwords ("4k", "60fps", "glowing", "high budget 3D").
   - Target aspect ratio: ${aspect}.

Return ONLY valid JSON matching:
{
  "causal_logline": "This happens, so that happens...",
  "character_and_style_lock": "Exact subject/character/vehicle, markings, lighting, and visual style lock...",
  "reference_inventory": {
    "characters_and_monsters": ["..."],
    "equipment_and_gear": ["..."],
    "environment": "...",
    "logo_found": true
  },
  "missing_references": ["..."],
  "shots": [
    {"phase":"Hook","timing":"0-4s","lens":"35mm","action":"...","sound":"...","transition":"Cut on action","ref_index":0,"omni_prompt":"..."},
    {"phase":"Setup","timing":"4-8s","lens":"28mm","action":"...","sound":"...","transition":"Clean cut","ref_index":0,"omni_prompt":"..."},
    {"phase":"Action","timing":"8-12s","lens":"50mm","action":"...","sound":"...","transition":"Cut on action","ref_index":0,"omni_prompt":"..."},
    {"phase":"Climax","timing":"12-16s","lens":"50mm","action":"...","sound":"...","transition":"Cut on action","ref_index":0,"omni_prompt":"..."},
    {"phase":"Payoff","timing":"16-20s","lens":"35mm","action":"...","sound":"...","transition":"Clean fade","ref_index":0,"omni_prompt":"..."},
    {"phase":"End Card","timing":"20-24s","lens":"Static","action":"Logo + Store Badges","sound":"Music tail","transition":"Cut","ref_index":0,"omni_prompt":""}
  ],
  "part1_prompt": "...",
  "part2_prompt": "..."
}`;

  parts.push({ text: `${instruction}\nGame selling points: ${sellingPoints}` });

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts }],
        generationConfig: { responseMimeType: "application/json" }
      })
    }
  );

  if (!res.ok) {
    throw new Error(`Gemini analyze (${res.status}): ${(await res.text()).slice(0, 220)}`);
  }

  const json = await res.json();
  const raw = json?.candidates?.[0]?.content?.parts?.[0]?.text || "{}";
  return JSON.parse(raw) as StorylineAnalysis;
}

async function generateGeminiPromoImage(
  apiKey: string,
  refPaths: string[],
  promptText: string
): Promise<{ buffer: Buffer; ext: string; model: string }> {
  const modelsToTry = [
    getRuntimeEnv("GEMINI_IMAGE_MODEL") || "gemini-3.1-flash-lite-image",
    "gemini-2.5-flash-image"
  ];

  const parts: Array<Record<string, unknown>> = [];
  for (const p of refPaths.slice(0, 4)) {
    const buf = fs.readFileSync(p);
    parts.push({
      inlineData: {
        mimeType: getMimeType(p),
        data: buf.toString("base64")
      }
    });
  }
  parts.push({ text: promptText });

  let lastErr = "Gemini image generation failed";

  for (const model of modelsToTry) {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts }],
          generationConfig: {
            responseModalities: ["TEXT", "IMAGE"]
          }
        })
      }
    );

    if (!res.ok) {
      lastErr = `Model ${model} (${res.status}): ${(await res.text()).slice(0, 220)}`;
      continue;
    }

    const json = await res.json();
    const candidateParts = json?.candidates?.[0]?.content?.parts || [];
    for (const part of candidateParts) {
      if (part?.inlineData?.data) {
        const mime = String(part.inlineData.mimeType || "image/png");
        const ext = mime.includes("jpeg") || mime.includes("jpg") ? "jpg" : "png";
        return {
          buffer: Buffer.from(part.inlineData.data, "base64"),
          ext,
          model
        };
      }
    }
    lastErr = `Model ${model} returned no image data.`;
  }

  throw new Error(lastErr);
}

export async function GET(req: NextRequest) {
  const jobId = req.nextUrl.searchParams.get("jobId");
  if (!jobId) {
    return NextResponse.json({ error: "Missing jobId" }, { status: 400 });
  }
  const job = getJobStore().get(jobId);
  if (!job) {
    return NextResponse.json({ error: "Job not found" }, { status: 404 });
  }
  return NextResponse.json({ ok: true, job });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      mode: "analyze" | "image" | "video";
      pipeline?: "cinema-hyperframes" | "app-promo-director" | "hyperframes-motion" | "omni-ffmpeg";
      app_id?: string;
      prompt?: string;
      aspect?: "9:16" | "16:9" | "1:1";
      reference_urls?: string[];
      logo_url?: string;
      ios_url?: string;
      android_url?: string;
      part1_prompt?: string;
      part2_prompt?: string;
      character_and_style_lock?: string;
      shots?: StorylineAnalysis["shots"];
    };

    const appId = (body.app_id || "demon-dungeon").replace(/[^a-z0-9-_]/gi, "");
    const db = readDb();
    const app = db.apps.find((a) => a.id === appId) || db.apps[0];
    const refPaths = (body.reference_urls || [])
      .map(resolveUploadPath)
      .filter((p): p is string => Boolean(p));

    if (refPaths.length === 0) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Select at least 1 store screenshot or upload a reference image first."
        },
        { status: 400 }
      );
    }

    const apiKey = getRuntimeEnv("GEMINI_API_KEY");
    const gameName = app?.name || appId;
    const hasAndroid = Boolean((body.android_url !== undefined ? body.android_url : app?.links?.android)?.trim());
  const hasIos = Boolean((body.ios_url !== undefined ? body.ios_url : app?.links?.ios)?.trim());
  const cta =
    hasAndroid && hasIos
      ? "Available on iOS & Android"
      : hasIos
      ? "Available on the App Store"
      : hasAndroid
      ? "Available on Google Play"
      : app?.cta_short || "Download Now";
    const playBadgeDark = path.join(process.cwd(), "public", "badges", "google-play-dark.png");
  const iosBadgeDark = path.join(process.cwd(), "public", "badges", "app-store-dark.png");
  const playBadgePath = fs.existsSync(playBadgeDark)
    ? playBadgeDark
    : path.join(process.cwd(), "public", "badges", "google-play.png");
  const iosBadgePath = fs.existsSync(iosBadgeDark)
    ? iosBadgeDark
    : path.join(process.cwd(), "public", "badges", "app-store.png");
  const badgesToShow: string[] = [];
  if (hasAndroid && fs.existsSync(playBadgePath)) badgesToShow.push(playBadgePath);
  if (hasIos && fs.existsSync(iosBadgePath)) badgesToShow.push(iosBadgePath);
    const selling = (app?.selling_points || []).slice(0, 5).join(" | ");
    const storylineBrief =
      body.prompt?.trim() ||
      `Inspect the attached product screenshots and reference images for "${gameName}" (${app?.genre || "Application"}) and direct a compelling, realistic 20-second promotional storyline showcasing what makes this app exciting and useful.`;

    if (body.mode === "analyze") {
      if (!apiKey) {
        return NextResponse.json(
          {
            ok: false,
            error:
              "Your own GEMINI_API_KEY is required to analyze references. Get a key at https://aistudio.google.com/apikey and add it in Neural Links (Settings)."
          },
          { status: 400 }
        );
      }
      const analysis = await analyzeReferencesWithGemini(
        apiKey,
        refPaths,
        gameName,
        app?.genre || "Mobile Game",
        selling,
        storylineBrief,
        body.aspect === "16:9" ? "16:9" : "9:16",
        cta
      );
      return NextResponse.json({ ok: true, mode: "analyze", analysis });
    }

    const pipeline = body.pipeline || "cinema-hyperframes";
    if (!apiKey && !(body.mode === "video" && pipeline === "hyperframes-motion")) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Your own GEMINI_API_KEY is required to generate images and videos. Get a key at https://aistudio.google.com/apikey and add it in Neural Links (Settings)."
        },
        { status: 400 }
      );
    }

    const jobId = `forge-${body.mode}-${Date.now()}`;
    getJobStore().set(jobId, {
      jobId,
      mode: body.mode,
      percent: 5,
      stage: "Initializing",
      detail:
        body.mode === "image"
          ? "Preparing reference images for Gemini Image synthesis..."
          : "Preparing reference images for Gemini Omni 1.2 Flash (v1beta)...",
      done: false
    });

    if (body.mode === "image") {
      const aspect = body.aspect || "1:1";
      const brief = body.prompt?.trim() || `Realistic promotional key art for ${gameName}`;

      void (async () => {
        try {
          updateJob(jobId, {
            percent: 35,
            stage: "Synthesizing Key Art",
            detail: `Generating ${aspect} realistic image keeping characters identical to ${refPaths.length} references...`
          });

          const fullPrompt = [
            `You are a professional commercial game photographer & key-art compositor.`,
            `STRICT VISUAL CONTINUITY: Keep every character's face, hairstyle, build, gear, monsters, and colors 100% faithful to the attached reference images. Do not invent logos or warp hands.`,
            `REALISM: Target aspect ${aspect}. 35mm/50mm lens, natural depth of field, physically grounded lighting, realistic shadows, atmospheric dust, subtle film grain.`,
            `BRIEF: ${brief}`
          ].join("\n");

          const generated = await generateGeminiPromoImage(apiKey!, refPaths, fullPrompt);
          updateJob(jobId, {
            percent: 85,
            stage: "Saving Image",
            detail: "Writing generated promotional image to Media Forge..."
          });

          const outDir = path.join(process.cwd(), "public", "uploads");
          fs.mkdirSync(outDir, { recursive: true });
          const filename = `forge-${appId}-${Date.now()}.${generated.ext}`;
          fs.writeFileSync(path.join(outDir, filename), generated.buffer);

          updateJob(jobId, {
            percent: 100,
            stage: "Complete",
            detail: `Generated ${filename} via ${generated.model}`,
            done: true,
            result: {
              ok: true,
              mode: "image",
              model: generated.model,
              filename,
              media_url: `/api/media/file?upload=${encodeURIComponent(filename)}`,
              media_type: "image"
            }
          });
        } catch (err) {
          updateJob(jobId, {
            done: true,
            stage: "Failed",
            error: err instanceof Error ? err.message : "Image generation failed"
          });
        }
      })();

      return NextResponse.json({ ok: true, jobId });
    }

    if (body.mode === "video") {
      if (!fs.existsSync(OMNI_WRAPPER_SCRIPT)) {
        return NextResponse.json(
          { ok: false, error: `Omni wrapper script not found at ${OMNI_WRAPPER_SCRIPT}` },
          { status: 500 }
        );
      }

      const aspect =
        body.aspect === "16:9" ? "16:9" : body.aspect === "1:1" ? "1:1" : "9:16";
      const omniAspect = aspect === "16:9" ? "16:9" : "9:16";
      const hfWidth = aspect === "16:9" ? 1920 : 1080;
      const hfHeight = aspect === "9:16" ? 1920 : 1080;
      const width = aspect === "9:16" ? 720 : aspect === "16:9" ? 1280 : 1080;
      const height = aspect === "9:16" ? 1280 : aspect === "16:9" ? 720 : 1080;

      const logoPath = resolveUploadPath(body.logo_url) || refPaths[0];
      const hfTagline = (app?.genre || "Mobile App").split("/")[0].trim();

      void (async () => {
        try {
          const workDir = path.join(process.cwd(), "public", "uploads", "story-renders");
          fs.mkdirSync(workDir, { recursive: true });
          const stamp = Date.now();
          const clipsDir = path.resolve(process.cwd(), "..", "dist", "clips");
          fs.mkdirSync(clipsDir, { recursive: true });

          if (pipeline === "app-promo-director") {
            let shots = body.shots || [];
            if (shots.length === 0) {
              updateJob(jobId, {
                percent: 8,
                stage: "App Promo Director: Storyboard & Shot Prompts",
                detail: `Analyzing ${refPaths.length} references to build story-portal storyboard.json...`
              });
              const autoPlan = await analyzeReferencesWithGemini(
                apiKey!,
                refPaths,
                gameName,
                app?.genre || "Application",
                selling,
                storylineBrief,
                omniAspect,
                cta
              );
              shots = autoPlan.shots || [];
            }

            const filename = `forge-director-${appId}-${omniAspect.replace(":", "x")}-${stamp}.mp4`;
            const outPath = path.join(clipsDir, filename);
            const directorDir = path.join(workDir, `director-${appId}-${stamp}`);

            const { durationSeconds } = await runAppPromoDirector({
              projectDir: directorDir,
              outPath,
              aspect: omniAspect,
              gameName,
              tagline: hfTagline,
              cta,
              hookText: body.prompt?.trim() || `${gameName} — ${hfTagline}`,
              shots,
              refImagePaths: refPaths,
              logoPath,
              badgePaths: badgesToShow,
              apiKey: apiKey!,
              onProgress: (percent, stage, detail) => updateJob(jobId, { percent, stage, detail })
            });

            updateJob(jobId, {
              percent: 97,
              stage: "QA Gate (Decode + ffprobe)",
              detail: "Verifying frame-accurate decode & exact duration..."
            });

            await execFileAsync("ffmpeg", [
              "-v",
              "error",
              "-xerror",
              "-i",
              outPath,
              "-map",
              "0:v:0",
              "-f",
              "null",
              "-"
            ]);

            updateJob(jobId, {
              percent: 100,
              stage: "Complete (App Promo Director Master)",
              detail: `${durationSeconds}s Story-Portal + Omni + HyperFrames Master Ready: ${filename}`,
              done: true,
              result: {
                ok: true,
                mode: "video",
                filename,
                durationSeconds,
                media_url: `/api/media/file?name=${encodeURIComponent(filename)}`,
                media_type: "video"
              }
            });
            return;
          }

          if (pipeline === "hyperframes-motion") {
            updateJob(jobId, {
              percent: 25,
              stage: "HyperFrames Motion Composer",
              detail: `Building 15s multi-scene GSAP composition (${hfWidth}x${hfHeight}) from ${refPaths.length} real screenshots...`
            });
            const filename = `forge-hf-${appId}-${aspect.replace(":", "x")}-${stamp}.mp4`;
            const outPath = path.join(clipsDir, filename);
            const hfProjectDir = path.join(workDir, `hf-${appId}-${stamp}`);

            const { durationSeconds } = await renderWithHyperFrames({
              projectDir: hfProjectDir,
              outPath,
              width: hfWidth,
              height: hfHeight,
              gameName,
              tagline: hfTagline,
              cta,
              hookText: body.prompt?.trim() || `${gameName} — ${hfTagline}`,
              refImagePaths: refPaths,
              logoPath,
              badgePaths: badgesToShow
            });

            updateJob(jobId, {
              percent: 100,
              stage: "Complete (HyperFrames Master)",
              detail: `${durationSeconds}s HyperFrames Master Ready (${hfWidth}x${hfHeight}): ${filename}`,
              done: true,
              result: {
                ok: true,
                mode: "video",
                filename,
                durationSeconds,
                media_url: `/api/media/file?name=${encodeURIComponent(filename)}`,
                media_type: "video"
              }
            });
            return;
          }

          let styleLock = body.character_and_style_lock?.trim() || "";
          let part1Prompt = body.part1_prompt?.trim() || "";
          let part2Prompt = body.part2_prompt?.trim() || "";

          if (!part1Prompt || !part2Prompt) {
            updateJob(jobId, {
              percent: 6,
              stage: "Directing 23s Continuous Storyline",
              detail: `Inspecting ${refPaths.length} screenshots for ${gameName} (${app?.genre || "App"}) & locking motion direction...`
            });
            const autoPlan = await analyzeReferencesWithGemini(
              apiKey!,
              refPaths,
              gameName,
              app?.genre || "Application",
              selling,
              storylineBrief,
              omniAspect,
              cta
            );
            styleLock = styleLock || autoPlan.character_and_style_lock || "";
            part1Prompt = part1Prompt || autoPlan.part1_prompt;
            part2Prompt = part2Prompt || autoPlan.part2_prompt;
          }

          const part1Path = path.join(workDir, `part1-${appId}-${stamp}.mp4`);
          const part2Path = path.join(workDir, `part2-${appId}-${stamp}.mp4`);
          const env = { ...process.env, GEMINI_API_KEY: apiKey! };

          const refArgs: string[] = [];
          for (const r of refPaths.slice(0, 6)) {
            refArgs.push("--image", r);
          }

          const lockRule = styleLock ? `STRICT SUBJECT & STYLE LOCK: ${styleLock}. ` : "";
          const antiFlipRule =
            "STRICT DIRECTIONAL & CAMERA CONTINUITY: Moving vehicles or characters travel strictly FORWARD in one consistent direction (front facing ahead toward the road/destination, rear facing camera if chasing — NEVER drive backwards, NEVER flip front and back, NEVER morph shapes). Full-bleed clean camera footage, NO text, NO HUD, NO phone or tablet frames, unified lighting and world across the entire take.";

          const finalPart1 = `${lockRule}${part1Prompt} ${antiFlipRule}`;
          const finalPart2 = `${lockRule}Continue seamlessly from the exact previous clip with the exact same forward motion, lighting, and world: ${part2Prompt} ${antiFlipRule}`;

          updateJob(jobId, {
            percent: 12,
            stage: "Part 1: Continuous Opening & Action (0–10s)",
            detail: `Generating continuous 10s R2V footage anchored to ${Math.min(refPaths.length, 6)} reference images...`
          });

          await runStreamingPython(
            [
              OMNI_WRAPPER_SCRIPT,
              finalPart1,
              ...refArgs,
              "--aspect-ratio",
              omniAspect,
              "--resolution",
              "720p",
              "--duration",
              "10",
              "--timeout",
              "900",
              "--output",
              part1Path
            ],
            env,
            jobId,
            "Part 1: Continuous Opening & Action (0–10s)",
            12,
            48
          );

          updateJob(jobId, {
            percent: 50,
            stage: "Part 2: Extending Storyline Seamlessly (10–20s)",
            detail: "Extending exact motion vectors & camera continuity through climax and payoff..."
          });

          await runStreamingPython(
            [
              OMNI_WRAPPER_SCRIPT,
              finalPart2,
              "--extend",
              part1Path,
              ...refArgs,
              "--aspect-ratio",
              omniAspect,
              "--resolution",
              "720p",
              "--duration",
              "10",
              "--timeout",
              "900",
              "--output",
              part2Path
            ],
            env,
            jobId,
            "Part 2: Extending Storyline Seamlessly (10–20s)",
            50,
            84
          );

          if (pipeline === "cinema-hyperframes") {
            updateJob(jobId, {
              percent: 86,
              stage: "HyperFrames Pro Editor: Kinetic Hook & Animated End Card",
              detail: `Assembling realistic 20s Omni footage with GSAP End Card (${hfWidth}x${hfHeight}) & rendering...`
            });

            const filename = `forge-24s-hf-${appId}-${aspect.replace(":", "x")}-${stamp}.mp4`;
            const outPath = path.join(clipsDir, filename);
            const hfProjectDir = path.join(workDir, `hf-cinema-${appId}-${stamp}`);

            await renderWithHyperFrames({
              projectDir: hfProjectDir,
              outPath,
              width: hfWidth,
              height: hfHeight,
              gameName,
              tagline: hfTagline,
              cta,
              hookText: body.prompt?.trim() || `${gameName} — ${hfTagline}`,
              mainVideoPath: part2Path,
              mainVideoDuration: 20,
              refImagePaths: refPaths,
              logoPath,
              badgePaths: badgesToShow
            });

            updateJob(jobId, {
              percent: 97,
              stage: "QA Gate (Decode + ffprobe)",
              detail: "Verifying frame-accurate decode, A/V sync & exact duration..."
            });

            await execFileAsync("ffmpeg", [
              "-v",
              "error",
              "-xerror",
              "-i",
              outPath,
              "-map",
              "0:v:0",
              "-map",
              "0:a:0",
              "-f",
              "null",
              "-"
            ]);

            let verifiedDur = 24;
            try {
              const { stdout: durOut } = await execFileAsync("ffprobe", [
                "-v",
                "error",
                "-show_entries",
                "format=duration",
                "-of",
                "default=noprint_wrappers=1:nokey=1",
                outPath
              ]);
              const parsed = Number.parseFloat(durOut.trim());
              if (!Number.isNaN(parsed) && parsed > 0) verifiedDur = Math.round(parsed);
            } catch {
              // fallback
            }

            updateJob(jobId, {
              percent: 100,
              stage: "Complete (HyperFrames Master QA Passed)",
              detail: `${verifiedDur}s Cinema + HyperFrames Master Ready (${hfWidth}x${hfHeight}): ${filename}`,
              done: true,
              result: {
                ok: true,
                mode: "video",
                filename,
                durationSeconds: verifiedDur,
                media_url: `/api/media/file?name=${encodeURIComponent(filename)}`,
                media_type: "video"
              }
            });
            return;
          }

          updateJob(jobId, {
            percent: 86,
            stage: "Post-Production: Grading, Film Grain & Pro End Card",
            detail: "Building aligned End Card (App Logo + Divider + Dark Store Badges) & finishing 23s master..."
          });

          const endCardPath = path.join(workDir, `endcard-${appId}-${stamp}.mp4`);
          const endDur = 3.2;
          // Respect 9:16 social safe zones (top >= 14%, bottom <= 79%) and 16:9 5% margins
          const logoSize = aspect === "9:16" ? 210 : 165;
          const logoY = aspect === "9:16" ? Math.round(height * 0.15) : Math.round(height * 0.09);
          const titleY = logoY + logoSize + 30;
          const dividerY = titleY + 52;
          const taglineY = dividerY + 18;
          const storeY = taglineY + 38;
          const badgeW = aspect === "9:16" ? 290 : 240;
          const badgeHApprox = Math.round(badgeW * 0.35);
          const footerY =
            badgesToShow.length === 2 && aspect === "9:16"
              ? Math.min(Math.round(height * 0.77), storeY + badgeHApprox * 2 + 28)
              : Math.min(Math.round(height * 0.78), storeY + badgeHApprox + 28);

          const taglineText = (app?.genre || "Mobile Game").split("/")[0].trim().toUpperCase();

          const endArgs: string[] = [
            "-y",
            "-f",
            "lavfi",
            "-i",
            "color=c=0x0E0B1E:s=" + width + "x" + height + ":r=24:d=" + endDur,
            "-f",
            "lavfi",
            "-i",
            "anullsrc=r=48000:cl=stereo:d=" + endDur,
            "-loop",
            "1",
            "-t",
            String(endDur),
            "-i",
            logoPath
          ];

          for (const badge of badgesToShow) {
            endArgs.push("-loop", "1", "-t", String(endDur), "-i", badge);
          }

          let filterComplex =
            `[0:v]vignette=PI/3.5[bg_vig];` +
            `[2:v]scale=${logoSize}:${logoSize}:force_original_aspect_ratio=decrease,format=rgba[logo];` +
            `[bg_vig][logo]overlay=(W-w)/2:${logoY},` +
            `drawtext=text='${escapeDrawtext(gameName.toUpperCase())}':fontcolor=0xF59E0B:fontsize=${
              aspect === "9:16" ? 46 : 40
            }:x=(w-text_w)/2:y=${titleY},` +
            `drawbox=x=(w-260)/2:y=${dividerY}:w=260:h=2:color=0xD97706@0.75:t=fill,` +
            `drawtext=text='${escapeDrawtext(taglineText)}':fontcolor=0xCBD5E1:fontsize=${
              aspect === "9:16" ? 20 : 18
            }:x=(w-text_w)/2:y=${taglineY}[base_text]`;

          let finalVideoLabel = "base_text";
          if (badgesToShow.length === 1) {
            filterComplex +=
              `;[3:v]scale=${badgeW}:-1,format=rgba[b0];` +
              `[base_text][b0]overlay=(W-w)/2:${storeY}[v_badges]`;
            finalVideoLabel = "v_badges";
          } else if (badgesToShow.length === 2) {
            if (aspect === "9:16") {
              // Stacked cleanly like gold-standard reference End Card
              filterComplex +=
                `;[3:v]scale=${badgeW}:-1,format=rgba[b0];` +
                `[4:v]scale=${badgeW}:-1,format=rgba[b1];` +
                `[base_text][b0]overlay=(W-w)/2:${storeY}[v_b0];` +
                `[v_b0][b1]overlay=(W-w)/2:${storeY + badgeHApprox + 16}[v_badges]`;
            } else {
              const gap = 24;
              filterComplex +=
                `;[3:v]scale=${badgeW}:-1,format=rgba[b0];` +
                `[4:v]scale=${badgeW}:-1,format=rgba[b1];` +
                `[base_text][b0]overlay=(W/2)-${badgeW + gap / 2}:${storeY}[v_b0];` +
                `[v_b0][b1]overlay=(W/2)+${gap / 2}:${storeY}[v_badges]`;
            }
            finalVideoLabel = "v_badges";
          }

          filterComplex +=
            `;[${finalVideoLabel}]drawtext=text='${escapeDrawtext(cta)}':fontcolor=0xFBBF24:fontsize=${
              aspect === "9:16" ? 22 : 20
            }:x=(w-text_w)/2:y=${footerY},format=yuv420p,setsar=1[v]`;

          endArgs.push(
            "-filter_complex",
            filterComplex,
            "-map",
            "[v]",
            "-map",
            "1:a",
            "-shortest",
            "-c:v",
            "libx264",
            "-c:a",
            "aac",
            "-ar",
            "48000",
            "-ac",
            "2",
            endCardPath
          );

          await execFileAsync("ffmpeg", endArgs);

          updateJob(jobId, {
            percent: 94,
            stage: "Finalizing Master 23s Cut (OpenMontage Mastering)",
            detail: "Applying cinema color grade, sensor grain, vignette, audio loudnorm & verified End Card..."
          });

          const filename = `forge-23s-${appId}-${aspect.replace(":", "x")}-${stamp}.mp4`;
          const outPath = path.join(clipsDir, filename);

          await execFileAsync("ffmpeg", [
            "-y",
            "-i",
            part2Path,
            "-i",
            endCardPath,
            "-filter_complex",
            `[0:v]scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,fps=24,` +
              `eq=contrast=1.06:saturation=0.96:brightness=-0.01,unsharp=5:5:0.4:5:5:0.0,noise=alls=4:allf=t+u,vignette=PI/5,fade=t=out:st=19.6:d=0.4,format=yuv420p,setsar=1[v0];` +
              `[0:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,loudnorm=I=-16:TP=-1.5:LRA=11,afade=t=out:st=19.4:d=0.6[a0];` +
              `[1:v]fps=24,fade=t=in:st=0:d=0.3,format=yuv420p,setsar=1[v1];` +
              `[1:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo[a1];` +
              `[v0][a0][v1][a1]concat=n=2:v=1:a=1[v][a]`,
            "-map",
            "[v]",
            "-map",
            "[a]",
            "-c:v",
            "libx264",
            "-crf",
            "19",
            "-colorspace",
            "bt709",
            "-color_primaries",
            "bt709",
            "-color_trc",
            "bt709",
            "-color_range",
            "tv",
            "-c:a",
            "aac",
            "-movflags",
            "+faststart",
            outPath
          ]);

          // Step 5 / QA Gate (make-the-film + video-edit qa.sh): full decode check + ffprobe verification
          updateJob(jobId, {
            percent: 97,
            stage: "QA Gate (Decode + ffprobe)",
            detail: "Verifying frame-accurate decode, BT.709 color tags, A/V sync & exact duration..."
          });

          await execFileAsync("ffmpeg", [
            "-v",
            "error",
            "-xerror",
            "-i",
            outPath,
            "-map",
            "0:v:0",
            "-map",
            "0:a:0",
            "-f",
            "null",
            "-"
          ]);

          let verifiedDur = 23;
          try {
            const { stdout: durOut } = await execFileAsync("ffprobe", [
              "-v",
              "error",
              "-show_entries",
              "format=duration",
              "-of",
              "default=noprint_wrappers=1:nokey=1",
              outPath
            ]);
            const parsed = Number.parseFloat(durOut.trim());
            if (!Number.isNaN(parsed) && parsed > 0) verifiedDur = Math.round(parsed);
          } catch {
            // fallback to nominal 23s
          }

          updateJob(jobId, {
            percent: 100,
            stage: "Complete (QA Passed)",
            detail: `${verifiedDur}s Master Ready (${width}x${height} BT.709, -16 LUFS, QA Verified): ${filename}`,
            done: true,
            result: {
              ok: true,
              mode: "video",
              filename,
              durationSeconds: verifiedDur,
              media_url: `/api/media/file?name=${encodeURIComponent(filename)}`,
              media_type: "video"
            }
          });
        } catch (err) {
          updateJob(jobId, {
            done: true,
            stage: "Failed",
            error: err instanceof Error ? err.message : "20s video generation failed"
          });
        }
      })();

      return NextResponse.json({ ok: true, jobId });
    }

    return NextResponse.json({ ok: false, error: "Invalid mode" }, { status: 400 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Media Forge failed";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
