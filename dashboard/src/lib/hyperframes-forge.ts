import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export interface HyperFramesForgeOptions {
  projectDir: string;
  outPath: string;
  width: number;
  height: number;
  gameName: string;
  tagline: string;
  cta: string;
  hookText?: string;
  mainVideoPath?: string;
  mainVideoDuration?: number;
  refImagePaths: string[];
  logoPath: string;
  badgePaths: string[];
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildEndCardHtml(opts: {
  duration: number;
  gameName: string;
  tagline: string;
  cta: string;
  badgeCount: number;
}): string {
  const badgesHtml = Array.from({ length: opts.badgeCount }, (_, i) => {
    return `<img id="end-badge-${i}" class="end-badge" src="assets/images/badge-${i}.png" alt="Store badge" />`;
  }).join("\n        ");

  return `<template>
  <style>
    #root {
      position: absolute;
      inset: 0;
      background: radial-gradient(circle at 50% 35%, #1E1638 0%, #0E0B1E 55%, #06040D 100%);
      color: #F8FAFC;
      font-family: "Inter", "Segoe UI", system-ui, sans-serif;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 8% 10%;
      overflow: hidden;
    }
    .end-stage {
      width: 100%;
      height: 100%;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      text-align: center;
      gap: 22px;
    }
    .end-logo {
      width: clamp(120px, 14vmin, 190px);
      height: clamp(120px, 14vmin, 190px);
      border-radius: 28px;
      object-fit: cover;
      box-shadow: 0 22px 48px rgba(0, 0, 0, 0.55);
      border: 2px solid rgba(245, 158, 11, 0.4);
    }
    .end-title {
      font-size: clamp(38px, 4.6vmin, 64px);
      font-weight: 800;
      letter-spacing: 0.04em;
      color: #F59E0B;
      line-height: 1.08;
    }
    .end-divider {
      width: 240px;
      height: 3px;
      border-radius: 999px;
      background: linear-gradient(90deg, transparent, #F59E0B, transparent);
    }
    .end-tagline {
      font-size: clamp(24px, 2.5vmin, 34px);
      font-weight: 600;
      letter-spacing: 0.14em;
      color: #CBD5E1;
    }
    .end-badges {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: center;
      gap: 16px;
      margin-top: 6px;
    }
    .end-badge {
      width: clamp(210px, 24vmin, 290px);
      height: auto;
      object-fit: contain;
    }
    .end-cta {
      margin-top: 4px;
      padding: 12px 28px;
      border-radius: 999px;
      background: rgba(245, 158, 11, 0.16);
      border: 1.5px solid rgba(251, 191, 36, 0.6);
      color: #FDE68A;
      font-size: clamp(24px, 2.3vmin, 30px);
      font-weight: 700;
    }
  </style>

  <div id="root" data-composition-id="pro-endcard">
    <div id="end-card-clip" class="clip end-stage" data-start="0" data-duration="${opts.duration}" data-hold="true">
      <img id="end-logo" class="end-logo" src="assets/images/logo.png" alt="${escapeHtml(opts.gameName)}" />
      <h2 id="end-title" class="end-title">${escapeHtml(opts.gameName.toUpperCase())}</h2>
      <div id="end-divider" class="end-divider"></div>
      <p id="end-tagline" class="end-tagline">${escapeHtml(opts.tagline.toUpperCase())}</p>
      ${opts.badgeCount > 0 ? `<div id="end-badges" class="end-badges">\n        ${badgesHtml}\n      </div>` : ""}
      <div id="end-cta" class="end-cta">${escapeHtml(opts.cta)}</div>
    </div>
  </div>

  <script>
    const tl = gsap.timeline({ paused: true });
    tl.fromTo("#end-logo", { opacity: 0, scale: 0.82 }, { opacity: 1, scale: 1, duration: 0.45, ease: "back.out(1.6)" }, 0.0);
    tl.fromTo("#end-title", { opacity: 0, y: 18 }, { opacity: 1, y: 0, duration: 0.4, ease: "power3.out" }, 0.22);
    tl.fromTo("#end-divider", { opacity: 0, scaleX: 0 }, { opacity: 1, scaleX: 1, duration: 0.35, ease: "power2.out" }, 0.4);
    tl.fromTo("#end-tagline", { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.35, ease: "power3.out" }, 0.5);
    tl.fromTo("#end-cta", { opacity: 0, scale: 0.92 }, { opacity: 1, scale: 1, duration: 0.4, ease: "back.out(1.4)" }, 0.72);
    window.__timelines["pro-endcard"] = tl;
  </script>
</template>
`;
}

function buildCinemaSceneHtml(opts: {
  duration: number;
  gameName: string;
  hookText: string;
}): string {
  const hookDur = Math.min(3.2, Math.max(2.0, opts.duration - 0.5));
  return `<template>
  <style>
    #root {
      position: absolute;
      inset: 0;
      background: #050507;
      font-family: "Inter", "Segoe UI", system-ui, sans-serif;
      overflow: hidden;
    }
    .cinema-video {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }
    .hook-overlay {
      position: absolute;
      left: 10%;
      right: 10%;
      bottom: 11%;
      display: flex;
      justify-content: center;
      pointer-events: none;
    }
    .hook-pill {
      padding: 14px 26px;
      border-radius: 18px;
      background: rgba(10, 10, 16, 0.76);
      border: 1.5px solid rgba(245, 158, 11, 0.55);
      color: #F8FAFC;
      font-size: clamp(26px, 2.5vmin, 34px);
      font-weight: 700;
      text-align: center;
      box-shadow: 0 14px 32px rgba(0, 0, 0, 0.45);
    }
  </style>

  <div id="root" data-composition-id="cinema-story">
    <video
      id="story-video"
      class="clip cinema-video"
      src="assets/media/story.mp4"
      data-start="0"
      data-duration="${opts.duration}"
      data-has-audio="true"
    ></video>

    <div id="hook-overlay-clip" class="clip hook-overlay" data-start="0.35" data-duration="${hookDur}">
      <div id="hook-pill-inner" class="hook-pill">${escapeHtml(opts.hookText || opts.gameName)}</div>
    </div>
  </div>

  <script>
    const tl = gsap.timeline({ paused: true });
    tl.fromTo("#hook-pill-inner", { opacity: 0, y: 20 }, { opacity: 1, y: 0, duration: 0.4, ease: "power3.out" }, 0.35);
    tl.fromTo(
      "#hook-pill-inner",
      { opacity: 1, y: 0 },
      { opacity: 0, y: -12, duration: 0.35, ease: "power2.in", immediateRender: false },
      ${Math.max(1.2, hookDur - 0.1).toFixed(2)}
    );
    window.__timelines["cinema-story"] = tl;
  </script>
</template>
`;
}

function buildMotionShowcaseHtml(opts: {
  id: string;
  duration: number;
  imageSrc: string;
  kicker: string;
  headline: string;
  dark: boolean;
}): string {
  const bg = opts.dark ? "#0D0C14" : "#F3F1EE";
  const ink = opts.dark ? "#F8FAFC" : "#18181B";
  const accent = opts.dark ? "#38BDF8" : "#0284C7";
  return `<template>
  <style>
    #root {
      position: absolute;
      inset: 0;
      background: ${bg};
      color: ${ink};
      font-family: "Inter", "Segoe UI", system-ui, sans-serif;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 7% 9%;
      overflow: hidden;
    }
    .motion-stage {
      width: 100%;
      height: 100%;
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 5%;
      align-items: center;
    }
    @media (max-aspect-ratio: 1/1) {
      .motion-stage {
        grid-template-columns: 1fr;
        grid-template-rows: auto 1fr;
        align-content: center;
        gap: 4%;
      }
    }
    .motion-copy {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .motion-kicker {
      font-size: clamp(24px, 2.2vmin, 30px);
      font-weight: 700;
      letter-spacing: 0.1em;
      text-transform: uppercase;
      color: ${accent};
    }
    .motion-title {
      font-size: clamp(34px, 4vmin, 58px);
      font-weight: 800;
      line-height: 1.1;
      letter-spacing: -0.025em;
    }
    .motion-media-wrap {
      display: flex;
      align-items: center;
      justify-content: center;
      height: 100%;
    }
    .motion-media {
      max-height: 76vh;
      max-width: 100%;
      border-radius: 26px;
      border: 2px solid rgba(148, 163, 184, 0.25);
      box-shadow: 0 24px 56px rgba(0, 0, 0, 0.35);
      object-fit: contain;
    }
  </style>

  <div id="root" data-composition-id="${opts.id}">
    <div id="${opts.id}-clip" class="clip motion-stage" data-start="0" data-duration="${opts.duration}">
      <div class="motion-copy">
        <span id="${opts.id}-kicker" class="motion-kicker">${escapeHtml(opts.kicker)}</span>
        <h2 id="${opts.id}-title" class="motion-title">${escapeHtml(opts.headline)}</h2>
      </div>
      <div class="motion-media-wrap">
        <img id="${opts.id}-img" class="motion-media" src="${opts.imageSrc}" alt="${escapeHtml(opts.headline)}" />
      </div>
    </div>
  </div>

  <script>
    const tl = gsap.timeline({ paused: true });
    tl.fromTo("#${opts.id}-kicker", { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.35, ease: "power3.out" }, 0.0);
    tl.fromTo("#${opts.id}-title", { opacity: 0, y: 18 }, { opacity: 1, y: 0, duration: 0.45, ease: "power3.out" }, 0.15);
    tl.fromTo("#${opts.id}-img", { opacity: 0, scale: 0.94 }, { opacity: 1, scale: 1.0, duration: 0.5, ease: "power3.out" }, 0.1);
    tl.fromTo("#${opts.id}-img", { scale: 1.0 }, { scale: 1.05, duration: ${Math.max(1, opts.duration - 0.8).toFixed(2)}, ease: "none", immediateRender: false }, 0.65);
    window.__timelines["${opts.id}"] = tl;
  </script>
</template>
`;
}

export async function renderWithHyperFrames(opts: HyperFramesForgeOptions): Promise<{
  durationSeconds: number;
}> {
  const { projectDir, outPath, width, height } = opts;
  fs.mkdirSync(path.join(projectDir, "assets", "images"), { recursive: true });
  fs.mkdirSync(path.join(projectDir, "assets", "media"), { recursive: true });
  fs.mkdirSync(path.join(projectDir, "compositions"), { recursive: true });
  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  fs.writeFileSync(
    path.join(projectDir, "package.json"),
    JSON.stringify({ name: "forge-hyperframes", private: true, type: "module" }, null, 2)
  );
  fs.writeFileSync(
    path.join(projectDir, "hyperframes.json"),
    JSON.stringify({ version: 1 }, null, 2)
  );

  fs.copyFileSync(opts.logoPath, path.join(projectDir, "assets", "images", "logo.png"));
  opts.badgePaths.forEach((b, idx) => {
    fs.copyFileSync(b, path.join(projectDir, "assets", "images", `badge-${idx}.png`));
  });

  const endDur = 3.5;
  const scenes: Array<{ id: string; src: string; start: number; duration: number }> = [];
  let totalDur = 0;

  if (opts.mainVideoPath && fs.existsSync(opts.mainVideoPath)) {
    fs.copyFileSync(opts.mainVideoPath, path.join(projectDir, "assets", "media", "story.mp4"));
    const storyDur = Number((opts.mainVideoDuration || 20).toFixed(2));
    fs.writeFileSync(
      path.join(projectDir, "compositions", "cinema-story.html"),
      buildCinemaSceneHtml({
        duration: storyDur,
        gameName: opts.gameName,
        hookText: opts.hookText || `${opts.gameName} — ${opts.tagline}`
      })
    );
    scenes.push({ id: "cinema-story", src: "compositions/cinema-story.html", start: 0, duration: storyDur });
    totalDur = storyDur + endDur;
  } else {
    const refs = opts.refImagePaths.slice(0, 2);
    refs.forEach((r, idx) => {
      fs.copyFileSync(r, path.join(projectDir, "assets", "images", `ref-${idx}.png`));
    });
    const s1Dur = 5.5;
    const s2Dur = 6.0;
    fs.writeFileSync(
      path.join(projectDir, "compositions", "motion-hook.html"),
      buildMotionShowcaseHtml({
        id: "motion-hook",
        duration: s1Dur,
        imageSrc: "assets/images/ref-0.png",
        kicker: opts.tagline,
        headline: opts.hookText || opts.gameName,
        dark: true
      })
    );
    fs.writeFileSync(
      path.join(projectDir, "compositions", "motion-proof.html"),
      buildMotionShowcaseHtml({
        id: "motion-proof",
        duration: s2Dur,
        imageSrc: refs.length > 1 ? "assets/images/ref-1.png" : "assets/images/ref-0.png",
        kicker: "Built for real action",
        headline: opts.cta,
        dark: false
      })
    );
    scenes.push({ id: "motion-hook", src: "compositions/motion-hook.html", start: 0, duration: s1Dur });
    scenes.push({ id: "motion-proof", src: "compositions/motion-proof.html", start: s1Dur, duration: s2Dur });
    totalDur = s1Dur + s2Dur + endDur;
  }

  const endStart = Number((totalDur - endDur).toFixed(2));
  fs.writeFileSync(
    path.join(projectDir, "compositions", "pro-endcard.html"),
    buildEndCardHtml({
      duration: endDur,
      gameName: opts.gameName,
      tagline: opts.tagline,
      cta: opts.cta,
      badgeCount: opts.badgePaths.length
    })
  );
  scenes.push({ id: "pro-endcard", src: "compositions/pro-endcard.html", start: endStart, duration: endDur });

  const sceneHosts = scenes
    .map(
      (s) => `      <div
        id="${s.id}"
        class="clip scene-host"
        data-composition-id="${s.id}"
        data-composition-src="${s.src}"
        data-start="${s.start}"
        data-duration="${s.duration}"
        data-track-index="0"
        data-track-kind="graphics"
        data-width="${width}"
        data-height="${height}"
      ></div>`
    )
    .join("\n");

  const indexHtml = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=${width}, height=${height}" />
    <script src="https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js"></script>
    <style>
      * { margin: 0; padding: 0; box-sizing: border-box; }
      html, body { margin: 0; width: ${width}px; height: ${height}px; overflow: hidden; background: #050507; }
      #root { position: relative; width: 100%; height: 100%; }
      .scene-host { position: absolute; inset: 0; }
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="main" data-start="0" data-duration="${totalDur}" data-width="${width}" data-height="${height}">
${sceneHosts}
    </div>
    <script>
      window.__timelines = window.__timelines || {};
      window.__timelines["main"] = gsap.timeline({ paused: true });
    </script>
  </body>
</html>
`;

  fs.writeFileSync(path.join(projectDir, "index.html"), indexHtml);
  await renderHyperFramesDir(projectDir, outPath);
  return { durationSeconds: Math.round(totalDur) };
}

async function renderHyperFramesDir(projectDir: string, outPath: string): Promise<void> {
  const globalCli = path.join(
    process.env.APPDATA || "",
    "npm",
    "node_modules",
    "hyperframes",
    "bin",
    "hyperframes.mjs"
  );

  if (fs.existsSync(globalCli)) {
    await execFileAsync(
      process.execPath,
      [globalCli, "render", "-o", outPath, "-q", "looks", "--fps", "30"],
      { cwd: projectDir, maxBuffer: 20 * 1024 * 1024 }
    );
  } else {
    await execFileAsync(
      "npx",
      ["hyperframes", "render", "-o", outPath, "-q", "looks", "--fps", "30"],
      {
        cwd: projectDir,
        maxBuffer: 20 * 1024 * 1024,
        shell: process.platform === "win32"
      }
    );
  }
}

export interface AppPromoDirectorOptions {
  projectDir: string;
  outPath: string;
  aspect: "9:16" | "16:9";
  gameName: string;
  tagline: string;
  cta: string;
  hookText: string;
  shots: Array<{
    phase: string;
    action: string;
    omni_prompt?: string;
    ref_index?: number;
  }>;
  refImagePaths: string[];
  logoPath: string;
  badgePaths: string[];
  apiKey: string;
  onProgress?: (percent: number, stage: string, detail: string) => void;
}

export async function runAppPromoDirector(opts: AppPromoDirectorOptions): Promise<{
  durationSeconds: number;
}> {
  const { projectDir, outPath, aspect } = opts;
  const scriptsDir = path.resolve(process.cwd(), "..", "scripts", "app-promo-director");
  const omniScript = path.join(scriptsDir, "omni_generate.py");
  const hfScript = path.join(scriptsDir, "to_hyperframes.py");

  fs.mkdirSync(path.join(projectDir, "shots"), { recursive: true });
  fs.mkdirSync(path.join(projectDir, "brand"), { recursive: true });
  fs.mkdirSync(path.join(projectDir, "clips"), { recursive: true });
  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  const localRefs = opts.refImagePaths.slice(0, 6).map((p, idx) => {
    const rel = `shots/ref_${idx}${path.extname(p) || ".png"}`;
    fs.copyFileSync(p, path.join(projectDir, rel));
    return rel;
  });

  const logoRel = `brand/logo${path.extname(opts.logoPath) || ".png"}`;
  fs.copyFileSync(opts.logoPath, path.join(projectDir, logoRel));

  const badgeRels = opts.badgePaths.map((b, idx) => {
    const rel = `brand/badge_${idx}${path.extname(b) || ".png"}`;
    fs.copyFileSync(b, path.join(projectDir, rel));
    return rel;
  });

  const clipShots = opts.shots.filter((s) => s.omni_prompt && s.omni_prompt.trim()).slice(0, 5);
  const effectiveClips =
    clipShots.length > 0
      ? clipShots
      : [
          {
            phase: "Threat",
            action: "Opening action",
            omni_prompt: `Cinematic opening shot of ${opts.gameName} hero in action. Steady gimbal push-in, natural lighting, shallow depth of field. Subject reference: <IMAGE_REF_0>.`,
            ref_index: 0
          },
          {
            phase: "Clash",
            action: "Core gameplay climax",
            omni_prompt: `Dynamic close action shot of ${opts.gameName} hero in intense motion. 50mm lens, realistic physics and shadows. Subject reference: <IMAGE_REF_0>.`,
            ref_index: 0
          },
          {
            phase: "Payoff",
            action: "Victory / portal reveal",
            omni_prompt: `Heroic payoff shot in ${opts.gameName} as the hero stands victorious before a dramatic light reveal. Slow push-in. Subject reference: <IMAGE_REF_0>.`,
            ref_index: 0
          }
        ];

  const scenes: Array<Record<string, unknown>> = [
    {
      type: "hook",
      duration: 2.7,
      caption: opts.hookText.slice(0, 42),
      sub: opts.tagline,
      image: localRefs[0]
    },
    ...effectiveClips.map((s, idx) => {
      const refIdx = Math.min(Math.max(0, s.ref_index ?? 0), localRefs.length - 1);
      return {
        type: "clip",
        duration: 3.5,
        video: `clips/shot_${String(idx + 1).padStart(2, "0")}.mp4`,
        push: 0.05,
        omni: {
          prompt: s.omni_prompt,
          refs: [localRefs[refIdx]],
          resolution: "720p",
          model: "gemini-omni-1.2-flash"
        }
      };
    }),
    {
      type: "end",
      duration: 3.5,
      logo: logoRel,
      caption: opts.tagline,
      badges: badgeRels,
      sub: opts.cta
    }
  ];

  const storyboardPath = path.join(projectDir, "storyboard.json");
  fs.writeFileSync(
    storyboardPath,
    JSON.stringify(
      {
        app_name: opts.gameName,
        format: aspect,
        fps: 30,
        crossfade: 0.3,
        bg_color: "#0B0618",
        brand_color: "#3B1D8A",
        accent: "#F2C14E",
        scenes
      },
      null,
      2
    )
  );

  opts.onProgress?.(
    22,
    "App Promo Director: Shooting Omni Clips",
    `Generating ${effectiveClips.length} continuous Omni 1.2 Flash scenes from storyboard.json...`
  );

  await execFileAsync("python", ["-u", omniScript, storyboardPath], {
    cwd: projectDir,
    env: { ...process.env, GEMINI_API_KEY: opts.apiKey },
    maxBuffer: 20 * 1024 * 1024
  });

  opts.onProgress?.(
    80,
    "App Promo Director: Building HyperFrames Project",
    "Exporting storyboard.json to GSAP HyperFrames scenes & End Card..."
  );

  const hfDir = path.join(projectDir, "hf_project");
  await execFileAsync("python", ["-u", hfScript, storyboardPath, hfDir, "--init"], {
    cwd: projectDir,
    maxBuffer: 20 * 1024 * 1024
  });

  opts.onProgress?.(
    88,
    "App Promo Director: Rendering Master MP4",
    "Rendering deterministic 30fps MP4 via HyperFrames..."
  );

  await renderHyperFramesDir(hfDir, outPath);

  const totalDur = scenes.reduce((acc, s) => acc + Number(s.duration || 0), 0);
  return { durationSeconds: Math.round(totalDur) };
}
