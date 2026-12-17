import fs from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { getRuntimeEnv } from "@/lib/env";
import { callGeminiJson } from "@/lib/gemini";
import { getUploadsRoot } from "@/lib/paths";
import { QueueItem, readDb, writeDb } from "@/lib/store";

interface GeneratedPosts {
  posts: Array<{ angle: string; hook: string; body: string }>;
}

function getAvailableMediaForApp(
  appId: string
): Array<{ name: string; url: string; type: "image" }> {
  const safeId = appId.toLowerCase();
  const matches: Array<{ name: string; url: string; type: "image"; mtime: number }> = [];

  const uploadsDir = getUploadsRoot();
  if (fs.existsSync(uploadsDir)) {
    for (const f of fs.readdirSync(uploadsDir)) {
      const full = path.join(uploadsDir, f);
      const stat = fs.statSync(full);
      if (!stat.isFile()) continue;
      if (f.toLowerCase().includes(safeId) && /\.(png|jpe?g|webp)$/i.test(f)) {
        matches.push({
          name: f,
          url: `/api/media/file?upload=${encodeURIComponent(f)}`,
          type: "image",
          mtime: stat.mtimeMs
        });
      }
    }
  }

  // Prefer newest forged/uploaded images first
  matches.sort((a, b) => b.mtime - a.mtime);

  // Fallback to this app's own Store screenshots if no forged image exists yet
  if (matches.length === 0) {
    const storeDir = path.join(uploadsDir, "store", appId.replace(/[^a-z0-9-_]/gi, ""));
    if (fs.existsSync(storeDir)) {
      for (const f of fs.readdirSync(storeDir)) {
        if (/\.(png|jpe?g|webp)$/i.test(f) && !f.includes("icon")) {
          matches.push({
            name: f,
            url: `/api/media/file?upload=${encodeURIComponent(`store/${appId}/${f}`)}`,
            type: "image",
            mtime: 0
          });
        }
      }
    }
  }

  return matches.map(({ name, url, type }) => ({ name, url, type }));
}

export async function POST(req: NextRequest) {
  const apiKey = getRuntimeEnv("GEMINI_API_KEY");
  if (!apiKey) {
    return NextResponse.json(
      {
        error:
          "Gemini API key is required to generate posts. Get your own key at https://aistudio.google.com/apikey and save it in Neural Links (Settings)."
      },
      { status: 400 }
    );
  }

  const { app_id, count = 5 } = (await req.json()) as { app_id: string; count?: number };
  const db = readDb();
  const app = db.apps.find((a) => a.id === app_id);
  if (!app) {
    return NextResponse.json({ error: "App not found" }, { status: 404 });
  }

  const systemPrompt =
    `You are a growth strategist and real human founder at ${app.studio} promoting "${app.name}" (${app.genre}).\n` +
    `STEP 1 (INTERNAL MARKET ANALYSIS): Analyze the target market for "${app.name}" using its selling points (${app.selling_points.join(" | ")}) and search intent (${(app.discovery_keywords || []).join(", ")}). Identify the exact pain points, audience desires, and high-reach organic hooks that make real users stop scrolling, save, and share.\n` +
    `STEP 2 (CREATE ${count} HUMAN POSTS): Write ${count} distinct, high-reach posts tailored to different market angles (e.g., pain-point relief, founder story, real-world use case, contrarian insight, community question) that feel 100% written by a human.\n` +
    `RULES:\n` +
    `- Strictly NO AI clichés ("Dive into", "Embark on", "Unleash", "Revolutionize", "Seamless", "Game-changer", "Elevate", "Unlock").\n` +
    `- No bulleted ad-agency lists. Write clean, well-aligned short paragraphs (2–4 sentences) with a scroll-stopping human hook.\n` +
    `- End cleanly with a natural call-to-try (links will be appended cleanly) and 2–3 high-reach hashtags (${app.hashtags.slice(0, 3).join(" ")}).\n` +
    `Return ONLY valid JSON: {"posts":[{"angle":"Market Angle","hook":"Scroll-stopping 1-line hook","body":"Cleanly aligned post body"}]}.`;

  const userPrompt = `iOS: ${app.links.ios || "none"}\nAndroid: ${app.links.android || "none"}\nTrailer: ${app.links.trailer || "none"}`;
  const ai = await callGeminiJson<GeneratedPosts>(systemPrompt, userPrompt);
  if (!ai.data?.posts?.length) {
    return NextResponse.json(
      {
        error:
          ai.error ||
          "Gemini could not generate posts. Check your GEMINI_API_KEY in Neural Links (Settings)."
      },
      { status: 502 }
    );
  }

  const linkBlock = [
    app.links.ios?.trim() ? `App Store: ${app.links.ios.trim()}` : "",
    app.links.android?.trim() ? `Google Play: ${app.links.android.trim()}` : ""
  ]
    .filter(Boolean)
    .join("\n");
  const tags = app.hashtags.join(" ");

  const fallbackPosts: GeneratedPosts["posts"] = [
    {
      angle: "Built for Real Play",
      hook: `Tired of forced ads interrupting your ${app.genre.split("/")[0].trim()} sessions?`,
      body: `We built ${app.name} the way mobile games should be: fast, responsive, and zero interruptions.\n\nPick it up anywhere — even offline.\n\n${linkBlock}\n\n${tags}`.trim()
    },
    {
      angle: "Quick Session Hook",
      hook: `5 minutes to spare? Try ${app.name}.`,
      body: `No bloated menus, no pay-to-win walls — just straight into the action.\n\n${(app.selling_points || []).slice(0, 3).map((s) => `• ${s}`).join("\n")}\n\n${linkBlock}\n\n${tags}`.trim()
    },
    {
      angle: "Founder Story",
      hook: `Behind ${app.name} — made by ${app.studio}`,
      body: `Every update we ship for ${app.name} comes straight from player feedback. If you enjoy ${app.genre}, give it a spin and let us know what you think!\n\n${linkBlock}\n\n${tags}`.trim()
    },
    {
      angle: "Offline Freedom",
      hook: `Zero Wi-Fi? No problem.`,
      body: `Flights, commutes, or bad signal — ${app.name} runs smoothly offline without draining your patience.\n\n${linkBlock}\n\n${tags}`.trim()
    },
    {
      angle: "Community Challenge",
      hook: `Can you beat our best run in ${app.name}?`,
      body: `Grab ${app.name} today and see how far you can push your score.\n\n${linkBlock}\n\n${tags}`.trim()
    }
  ];

  const posts = ai.data.posts;
  const availableMedia = getAvailableMediaForApp(app.id);
  const now = new Date().toISOString();

  const added: QueueItem[] = posts.map((p, idx) => {
    const attached = availableMedia.length
      ? availableMedia[idx % availableMedia.length]
      : null;

    let finalBody = (p.body || "")
      .replace(/\r\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
    const storeLines: string[] = [];
    if (app.links.ios?.trim() && !finalBody.includes(app.links.ios.trim())) {
      storeLines.push(`App Store: ${app.links.ios.trim()}`);
    }
    if (app.links.android?.trim() && !finalBody.includes(app.links.android.trim())) {
      storeLines.push(`Google Play: ${app.links.android.trim()}`);
    }
    if (app.links.instagram?.trim() && !finalBody.includes(app.links.instagram.trim())) {
      storeLines.push(`Instagram: ${app.links.instagram.trim()}`);
    }
    if (storeLines.length > 0) {
      finalBody = `${finalBody}\n\n${storeLines.join("\n")}`;
    }
    if (app.hashtags.length > 0 && !finalBody.includes(app.hashtags[0])) {
      finalBody = `${finalBody}\n\n${app.hashtags.slice(0, 4).join(" ")}`;
    }

    return {
      queue_id: `gen-${app.id}-${Date.now()}-${idx}`,
      created_at: now,
      app_id: app.id,
      channel: "social_post",
      target_name: "facebook, linkedin, instagram, reddit",
      target_url: "",
      title_or_hook: p.hook || p.angle,
      body: finalBody,
      media_url: attached ? attached.url : "",
      media_type: attached ? attached.type : "none",
      platforms: ["facebook", "linkedin", "instagram", "reddit"],
      status: "pending_approval"
    };
  });

  db.queue.unshift(...added);
  writeDb(db);

  return NextResponse.json({
    mode: ai.mode,
    warning: ai.error,
    added_count: added.length,
    items: added
  });
}
