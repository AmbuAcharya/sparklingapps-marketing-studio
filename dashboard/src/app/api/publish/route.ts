import fs from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { callGeminiJson } from "@/lib/gemini";
import { QueueItem, readDb, writeDb } from "@/lib/store";

function hasBrowserProfile(folderName: string): boolean {
  for (const dir of [folderName, ".social-browser-profile"]) {
    const profileDir = path.join(process.cwd(), dir);
    if (
      fs.existsSync(path.join(profileDir, "Default", "Network", "Cookies")) ||
      fs.existsSync(path.join(profileDir, "Default", "Cookies"))
    ) {
      return true;
    }
  }
  return false;
}

interface HumanizedCopy {
  facebook: string;
  linkedin: string;
  instagram: string;
  redditTitle: string;
  redditBody: string;
}

async function humanizeForPlatforms(
  item: QueueItem,
  studio: string
): Promise<HumanizedCopy> {
  const fallback: HumanizedCopy = {
    facebook: item.body,
    linkedin: item.body,
    instagram: item.body,
    redditTitle: item.title_or_hook || `${item.app_id} update`,
    redditBody: item.body
  };
  if (!process.env.GEMINI_API_KEY?.trim()) return fallback;

  const sys =
    `You are a real indie developer/founder at ${studio}. Rewrite the post below into 4 natural, human-written social posts that NEVER sound AI-generated.\n` +
    `BANNED WORDS: "Dive into", "Embark", "Unleash", "Revolutionize", "Seamless", "Game-changer", "Elevate", "Unlock".\n` +
    `- facebook: conversational, warm, 2-3 short paragraphs, natural CTA + links if present, max 3 hashtags.\n` +
    `- linkedin: builder perspective / market insight on why we made this, clean spacing, max 3 hashtags.\n` +
    `- instagram: punchy, visual, relatable hook + short story + 4-5 discovery hashtags.\n` +
    `- redditTitle & redditBody: genuine community tone, ZERO hashtags, zero hype, transparent indie dev voice.\n` +
    `Return ONLY JSON: {"facebook":"...","linkedin":"...","instagram":"...","redditTitle":"...","redditBody":"..."}.`;

  const res = await callGeminiJson<HumanizedCopy>(
    sys,
    `Title/Hook: ${item.title_or_hook}\nOriginal body:\n${item.body}`
  );
  if (!res.data) return fallback;
  return {
    facebook: res.data.facebook?.trim() || fallback.facebook,
    linkedin: res.data.linkedin?.trim() || fallback.linkedin,
    instagram: res.data.instagram?.trim() || fallback.instagram,
    redditTitle: res.data.redditTitle?.trim() || fallback.redditTitle,
    redditBody: res.data.redditBody?.trim() || fallback.redditBody
  };
}

function resolveMediaFile(mediaUrl?: string): { buffer: Buffer; filename: string; mime: string } | null {
  if (!mediaUrl) return null;

  let filePath = "";
  if (mediaUrl.startsWith("/api/media/file")) {
    const u = new URL(mediaUrl, "http://localhost");
    const name = path.basename(u.searchParams.get("name") || "");
    if (!name) return null;
    filePath = path.resolve(process.cwd(), "..", "dist", "clips", name);
  } else if (mediaUrl.startsWith("/uploads/")) {
    const name = path.basename(decodeURIComponent(mediaUrl.replace("/uploads/", "")));
    filePath = path.join(process.cwd(), "public", "uploads", name);
  } else {
    return null;
  }

  if (!fs.existsSync(filePath)) return null;
  const ext = path.extname(filePath).toLowerCase();
  const mime =
    ext === ".mp4"
      ? "video/mp4"
      : ext === ".png"
      ? "image/png"
      : ext === ".webp"
      ? "image/webp"
      : "image/jpeg";

  return {
    buffer: fs.readFileSync(filePath),
    filename: path.basename(filePath),
    mime
  };
}

async function publishToFacebook(item: QueueItem) {
  const pageId = process.env.FACEBOOK_PAGE_ID?.trim();
  const token = process.env.FACEBOOK_PAGE_ACCESS_TOKEN?.trim();
  if (!pageId || !token) return null;

  const media = resolveMediaFile(item.media_url);

  if (media && item.media_type === "video") {
    const form = new FormData();
    form.append("access_token", token);
    form.append("description", item.body);
    form.append("source", new Blob([new Uint8Array(media.buffer)], { type: media.mime }), media.filename);
    const res = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}/videos`, {
      method: "POST",
      body: form
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json?.error?.message || `Facebook Video API ${res.status}`);
    return `facebook:video (${json.id || "posted"})`;
  }

  if (media && item.media_type === "image") {
    const form = new FormData();
    form.append("access_token", token);
    form.append("caption", item.body);
    form.append("source", new Blob([new Uint8Array(media.buffer)], { type: media.mime }), media.filename);
    const res = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}/photos`, {
      method: "POST",
      body: form
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json?.error?.message || `Facebook Photo API ${res.status}`);
    return `facebook:photo (${json.id || "posted"})`;
  }

  const res = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}/feed`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message: item.body, access_token: token })
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json?.error?.message || `Facebook API ${res.status}`);
  return `facebook:text (${json.id || "posted"})`;
}

async function uploadToLinkedIn(
  token: string,
  ownerUrn: string,
  media: { buffer: Buffer; filename: string; mime: string },
  mediaType: "image" | "video"
): Promise<string> {
  const endpoint =
    mediaType === "video"
      ? "https://api.linkedin.com/rest/videos?action=initializeUpload"
      : "https://api.linkedin.com/rest/images?action=initializeUpload";

  const initBody =
    mediaType === "video"
      ? {
          initializeUploadRequest: {
            owner: ownerUrn,
            fileSizeBytes: media.buffer.length,
            uploadCaptions: false,
            uploadThumbnail: false
          }
        }
      : { initializeUploadRequest: { owner: ownerUrn } };

  const initRes = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      "X-Restli-Protocol-Version": "2.0.0",
      "LinkedIn-Version": "202405"
    },
    body: JSON.stringify(initBody)
  });

  if (!initRes.ok) {
    throw new Error(`LinkedIn media init ${initRes.status}: ${(await initRes.text()).slice(0, 200)}`);
  }

  const initJson = await initRes.json();
  const uploadUrl =
    initJson?.value?.uploadUrl || initJson?.value?.uploadInstructions?.[0]?.uploadUrl;
  const assetUrn = initJson?.value?.video || initJson?.value?.image;

  if (!uploadUrl || !assetUrn) {
    throw new Error("LinkedIn initializeUpload did not return uploadUrl/assetUrn");
  }

  const putRes = await fetch(uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": media.mime },
    body: new Uint8Array(media.buffer)
  });
  if (!putRes.ok) {
    throw new Error(`LinkedIn media upload ${putRes.status}`);
  }

  return assetUrn;
}

async function publishToLinkedIn(item: QueueItem) {
  const token = process.env.LINKEDIN_ACCESS_TOKEN?.trim();
  const author = process.env.LINKEDIN_AUTHOR_URN?.trim();
  if (!token || !author) return null;

  const media = resolveMediaFile(item.media_url);
  let mediaUrn: string | null = null;
  if (media && (item.media_type === "image" || item.media_type === "video")) {
    mediaUrn = await uploadToLinkedIn(token, author, media, item.media_type);
  }

  const payload: Record<string, unknown> = {
    author,
    commentary: item.body,
    visibility: "PUBLIC",
    distribution: { feedDistribution: "MAIN_FEED", targetEntities: [], thirdPartyDistributionChannels: [] },
    lifecycleState: "PUBLISHED",
    isReshareDisabledByAuthor: false
  };
  if (mediaUrn) {
    payload.content = { media: { title: item.title_or_hook, id: mediaUrn } };
  }

  const res = await fetch("https://api.linkedin.com/rest/posts", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      "X-Restli-Protocol-Version": "2.0.0",
      "LinkedIn-Version": "202405"
    },
    body: JSON.stringify(payload)
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`LinkedIn API ${res.status}: ${errText.slice(0, 200)}`);
  }
  return mediaUrn ? `linkedin:${item.media_type}` : "linkedin:text";
}

export async function POST(req: NextRequest) {
  const { queue_id, platforms } = (await req.json()) as {
    queue_id: string;
    platforms?: string[];
  };

  const db = readDb();
  const idx = db.queue.findIndex((q) => q.queue_id === queue_id);
  if (idx < 0) {
    return NextResponse.json({ error: "Queue item not found" }, { status: 404 });
  }

  const item = db.queue[idx];
  const app = db.apps.find((a) => a.id === item.app_id);
  const origin = new URL(req.url).origin;
  const targetPlatforms = platforms || item.platforms || ["facebook", "linkedin", "reddit"];
  const results: Record<string, string> = {};
  const errors: Record<string, string> = {};
  let mode: "direct" | "browser" | "ayrshare" | "webhook" | "simulated" = "simulated";

  const copy = await humanizeForPlatforms(item, app?.studio || "Sparkling Apps");

  try {
    // 1. Facebook (Graph API -> else Connected Facebook Browser)
    if (targetPlatforms.includes("facebook")) {
      const fbItem = { ...item, body: copy.facebook };
      const fb = await publishToFacebook(fbItem);
      if (fb) {
        results.facebook = fb;
        mode = "direct";
      } else if (hasBrowserProfile(".fb-browser-profile")) {
        db.queue[idx] = { ...db.queue[idx], body: copy.facebook };
        writeDb(db);
        const br = await fetch(`${origin}/api/facebook-browser`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "post_feed", queue_id, auto_submit: true })
        }).then((r) => r.json());
        if (br.status === "auto_posted") {
          results.facebook = "browser:auto_posted";
          mode = "browser";
        } else {
          errors.facebook = br.error || br.message || "Facebook browser did not complete";
        }
      }
    }

    // 2. LinkedIn (Posts API -> else Connected LinkedIn Browser)
    if (targetPlatforms.includes("linkedin")) {
      const liItem = { ...item, body: copy.linkedin };
      const li = await publishToLinkedIn(liItem);
      if (li) {
        results.linkedin = li;
        mode = "direct";
      } else if (hasBrowserProfile(".li-browser-profile")) {
        const latestDb = readDb();
        latestDb.queue[idx] = { ...latestDb.queue[idx], body: copy.linkedin };
        writeDb(latestDb);
        const br = await fetch(`${origin}/api/linkedin-browser`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "post_company", queue_id, auto_submit: true })
        }).then((r) => r.json());
        if (br.status === "auto_posted") {
          results.linkedin = "browser:company_auto_posted";
          if (mode === "simulated") mode = "browser";
        } else {
          errors.linkedin = br.error || br.message || "LinkedIn browser did not complete";
        }
      }
    }

    // 3. Reddit (Connected Reddit Browser)
    if (targetPlatforms.includes("reddit") && hasBrowserProfile(".reddit-browser-profile")) {
      const br = await fetch(`${origin}/api/reddit-browser`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "post_reddit",
          queue_id,
          title: copy.redditTitle,
          body_text: copy.redditBody,
          auto_submit: true
        })
      }).then((r) => r.json());
      if (br.status === "auto_posted") {
        results.reddit = "browser:reddit_auto_posted";
        if (mode === "simulated") mode = "browser";
      } else {
        errors.reddit = br.error || br.message || "Reddit browser did not complete";
      }
    }

    // 4. Instagram (Connected Instagram Browser)
    if (targetPlatforms.includes("instagram") && hasBrowserProfile(".ig-browser-profile")) {
      const br = await fetch(`${origin}/api/instagram-browser`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "post_instagram",
          queue_id,
          caption: copy.instagram,
          auto_submit: true
        })
      }).then((r) => r.json());
      if (br.status === "auto_posted") {
        results.instagram = "browser:ig_auto_posted";
        if (mode === "simulated") mode = "browser";
      } else {
        errors.instagram = br.error || br.message || "Instagram browser did not complete";
      }
    }

    const ayrshareKey = process.env.AYRSHARE_API_KEY?.trim();
    const webhookUrl = process.env.SOCIAL_WEBHOOK_URL?.trim();

    if (mode === "simulated" && ayrshareKey) {
      const res = await fetch("https://api.ayrshare.com/api/post", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${ayrshareKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ post: item.body, platforms: targetPlatforms })
      });
      if (!res.ok) {
        const text = await res.text();
        return NextResponse.json({ error: `Ayrshare error: ${text}` }, { status: 502 });
      }
      mode = "ayrshare";
      results.ayrshare = "ok";
    } else if (mode === "simulated" && webhookUrl) {
      const res = await fetch(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...item, platforms: targetPlatforms })
      });
      if (!res.ok) {
        return NextResponse.json({ error: `Webhook returned ${res.status}` }, { status: 502 });
      }
      mode = "webhook";
      results.webhook = "ok";
    }
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Publish failed" },
      { status: 502 }
    );
  }

  if (Object.keys(results).length === 0) {
    const errDetail = Object.entries(errors)
      .map(([k, v]) => `${k}: ${v}`)
      .join(" | ");
    return NextResponse.json(
      {
        error:
          errDetail ||
          "No connected social media accounts succeeded. Connect Facebook, LinkedIn, or Reddit in Settings (Browser or API keys) first."
      },
      { status: 400 }
    );
  }

  const finalDb = readDb();
  finalDb.queue[idx] = {
    ...finalDb.queue[idx],
    platforms: targetPlatforms,
    status: "published",
    published_at: new Date().toISOString(),
    publish_results: { ...(finalDb.queue[idx].publish_results || {}), ...results }
  };
  writeDb(finalDb);

  return NextResponse.json({ mode, results, errors, item: finalDb.queue[idx] });
}
