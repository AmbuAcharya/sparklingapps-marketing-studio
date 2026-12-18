import fs from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { getRuntimeEnv } from "@/lib/env";
import { callGeminiJson } from "@/lib/gemini";
import { resolveMediaFilePath } from "@/lib/paths";
import {
  getAllPlatformConnectionStatuses,
  getSharedBrowserContext,
  syncSessionsFromContext
} from "@/lib/shared-browser";
import {
  publishFacebookBrowser,
  publishInstagramBrowser,
  publishLinkedInBrowser,
  publishRedditBrowser
} from "@/lib/social-publishers";
import { QueueItem, readDb, writeDb } from "@/lib/store";
import type { PublishJob, PublishStepState } from "@/types/dashboard";

declare global {
  // eslint-disable-next-line no-var
  var __publishJobs: Map<string, PublishJob> | undefined;
}

function getPublishStore(): Map<string, PublishJob> {
  if (!globalThis.__publishJobs) {
    globalThis.__publishJobs = new Map<string, PublishJob>();
  }
  return globalThis.__publishJobs;
}

function updatePublishJob(jobId: string, patch: Partial<PublishJob>) {
  const store = getPublishStore();
  const cur = store.get(jobId);
  if (cur) {
    store.set(jobId, { ...cur, ...patch });
  }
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
  if (!getRuntimeEnv("GEMINI_API_KEY")) return fallback;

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
  const filePath = resolveMediaFilePath(mediaUrl);
  if (!filePath || !fs.existsSync(filePath)) return null;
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

async function publishToFacebookApi(item: QueueItem, text: string) {
  const pageId = getRuntimeEnv("FACEBOOK_PAGE_ID");
  const token = getRuntimeEnv("FACEBOOK_PAGE_ACCESS_TOKEN");
  if (!pageId || !token) return null;

  const media = resolveMediaFile(item.media_url);

  if (media && item.media_type === "video") {
    const form = new FormData();
    form.append("access_token", token);
    form.append("description", text);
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
    form.append("caption", text);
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
    body: JSON.stringify({ message: text, access_token: token })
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

async function publishToLinkedInApi(item: QueueItem, text: string) {
  const token = getRuntimeEnv("LINKEDIN_ACCESS_TOKEN");
  const author = getRuntimeEnv("LINKEDIN_AUTHOR_URN");
  if (!token || !author) return null;

  const media = resolveMediaFile(item.media_url);
  let mediaUrn: string | null = null;
  if (media && (item.media_type === "image" || item.media_type === "video")) {
    mediaUrn = await uploadToLinkedIn(token, author, media, item.media_type);
  }

  const payload: Record<string, unknown> = {
    author,
    commentary: text,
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

async function processSingleItem(
  jobId: string,
  queueId: string,
  platformsOverride: string[] | undefined,
  autoSubmit: boolean,
  itemIndex: number,
  totalItems: number
) {
  const db = readDb();
  const idx = db.queue.findIndex((q) => q.queue_id === queueId);
  if (idx < 0) {
    return { results: {}, errors: { item: `Queue item ${queueId} not found` } };
  }

  const item = db.queue[idx];
  const app = db.apps.find((a) => a.id === item.app_id);
  const targetPlatforms = platformsOverride?.length
    ? platformsOverride
    : item.platforms?.length
    ? item.platforms
    : ["facebook", "linkedin"];

  const stepBasePct = Math.round((itemIndex / totalItems) * 100);
  const itemSpanPct = Math.max(10, Math.round(100 / totalItems));

  const platformStatuses: Record<string, PublishStepState> = {};
  for (const p of targetPlatforms) {
    platformStatuses[p] = "pending";
  }

  updatePublishJob(jobId, {
    percent: Math.max(5, stepBasePct),
    stage: `Post ${itemIndex + 1} of ${totalItems}: ${item.title_or_hook || item.app_id}`,
    detail: "Preparing platform-tailored copy...",
    platformStatuses: { ...platformStatuses }
  });

  const copy = await humanizeForPlatforms(item, app?.studio || "Sparkling Apps");
  // Ensure live cookies in the shared browser profile are checked (even if browser was closed earlier)
  await getSharedBrowserContext().catch(() => null);
  const sessions = await syncSessionsFromContext().catch(() => getAllPlatformConnectionStatuses());
  const results: Record<string, string> = {};
  const errors: Record<string, string> = {};
  let anyAutoPosted = false;

  const updatePlat = (p: string, st: PublishStepState, detail: string, subIdx: number) => {
    platformStatuses[p] = st;
    const subFrac = (subIdx + 1) / Math.max(1, targetPlatforms.length);
    updatePublishJob(jobId, {
      percent: Math.min(96, Math.round(stepBasePct + subFrac * itemSpanPct)),
      detail,
      platformStatuses: { ...platformStatuses }
    });
  };

  for (let pIdx = 0; pIdx < targetPlatforms.length; pIdx++) {
    const plat = targetPlatforms[pIdx];
    try {
      if (plat === "facebook") {
        updatePlat("facebook", "posting", "Publishing to Facebook...", pIdx);
        const fbApi = await publishToFacebookApi(item, copy.facebook);
        if (fbApi) {
          results.facebook = fbApi;
          anyAutoPosted = true;
          updatePlat("facebook", "done", "Facebook published (API).", pIdx);
        } else if (sessions.facebook) {
          const out = await publishFacebookBrowser({
            item,
            action: "post_feed",
            bodyText: copy.facebook,
            autoSubmit
          });
          if (out.ok) {
            results.facebook = `browser:${out.status}`;
            if (out.status === "auto_posted") anyAutoPosted = true;
            updatePlat("facebook", out.status === "auto_posted" ? "done" : "draft", out.message || "Facebook ready.", pIdx);
          } else {
            errors.facebook = out.error || out.message || "Facebook publish failed";
            updatePlat("facebook", "error", errors.facebook, pIdx);
          }
        } else {
          errors.facebook = "Facebook is not connected.";
          updatePlat("facebook", "error", errors.facebook, pIdx);
        }
      } else if (plat === "linkedin") {
        updatePlat("linkedin", "posting", "Publishing to LinkedIn...", pIdx);
        const liApi = await publishToLinkedInApi(item, copy.linkedin);
        if (liApi) {
          results.linkedin = liApi;
          anyAutoPosted = true;
          updatePlat("linkedin", "done", "LinkedIn published (API).", pIdx);
        } else if (sessions.linkedin) {
          const out = await publishLinkedInBrowser({
            item,
            bodyText: copy.linkedin,
            autoSubmit
          });
          if (out.ok) {
            results.linkedin = `browser:${out.status}`;
            if (out.status === "auto_posted") anyAutoPosted = true;
            updatePlat("linkedin", out.status === "auto_posted" ? "done" : "draft", out.message || "LinkedIn ready.", pIdx);
          } else {
            errors.linkedin = out.error || out.message || "LinkedIn publish failed";
            updatePlat("linkedin", "error", errors.linkedin, pIdx);
          }
        } else {
          errors.linkedin = "LinkedIn is not connected.";
          updatePlat("linkedin", "error", errors.linkedin, pIdx);
        }
      } else if (plat === "instagram") {
        updatePlat("instagram", "posting", "Publishing to Instagram...", pIdx);
        if (sessions.instagram) {
          const out = await publishInstagramBrowser({
            item,
            caption: copy.instagram,
            autoSubmit
          });
          if (out.ok) {
            results.instagram = `browser:${out.status}`;
            if (out.status === "auto_posted") anyAutoPosted = true;
            updatePlat("instagram", out.status === "auto_posted" ? "done" : "draft", out.message || "Instagram ready.", pIdx);
          } else {
            errors.instagram = out.error || out.message || "Instagram publish failed";
            updatePlat("instagram", "error", errors.instagram, pIdx);
          }
        } else {
          errors.instagram = "Instagram is not connected.";
          updatePlat("instagram", "error", errors.instagram, pIdx);
        }
      } else if (plat === "reddit") {
        updatePlat("reddit", "posting", "Publishing to Reddit...", pIdx);
        if (sessions.reddit) {
          const out = await publishRedditBrowser({
            item,
            title: copy.redditTitle,
            bodyText: copy.redditBody,
            autoSubmit
          });
          if (out.ok) {
            results.reddit = `browser:${out.status}`;
            if (out.status === "auto_posted") anyAutoPosted = true;
            updatePlat("reddit", out.status === "auto_posted" ? "done" : "draft", out.message || "Reddit ready.", pIdx);
          } else {
            errors.reddit = out.error || out.message || "Reddit publish failed";
            updatePlat("reddit", "error", errors.reddit, pIdx);
          }
        } else {
          errors.reddit = "Reddit is not connected.";
          updatePlat("reddit", "error", errors.reddit, pIdx);
        }
      }
    } catch (err) {
      errors[plat] = err instanceof Error ? err.message : `${plat} failed`;
      updatePlat(plat, "error", errors[plat], pIdx);
    }
  }

  // Fallback to Ayrshare or Webhook if no platform succeeded via browser/API
  if (Object.keys(results).length === 0) {
    const ayrshareKey = getRuntimeEnv("AYRSHARE_API_KEY");
    const webhookUrl = getRuntimeEnv("SOCIAL_WEBHOOK_URL");
    if (ayrshareKey) {
      const res = await fetch("https://api.ayrshare.com/api/post", {
        method: "POST",
        headers: { Authorization: `Bearer ${ayrshareKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ post: item.body, platforms: targetPlatforms })
      });
      if (res.ok) {
        results.ayrshare = "ok";
        anyAutoPosted = true;
      }
    } else if (webhookUrl) {
      const res = await fetch(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...item, platforms: targetPlatforms })
      });
      if (res.ok) {
        results.webhook = "ok";
        anyAutoPosted = true;
      }
    }
  }

  const finalDb = readDb();
  const latestIdx = finalDb.queue.findIndex((q) => q.queue_id === queueId);
  if (latestIdx >= 0 && Object.keys(results).length > 0) {
    finalDb.queue[latestIdx] = {
      ...finalDb.queue[latestIdx],
      platforms: targetPlatforms,
      status: autoSubmit && anyAutoPosted ? "published" : finalDb.queue[latestIdx].status,
      published_at:
        autoSubmit && anyAutoPosted ? new Date().toISOString() : finalDb.queue[latestIdx].published_at,
      publish_results: { ...(finalDb.queue[latestIdx].publish_results || {}), ...results }
    };
    writeDb(finalDb);
  }

  return { results, errors };
}

export async function GET(req: NextRequest) {
  const jobId = req.nextUrl.searchParams.get("jobId");
  const store = getPublishStore();
  if (jobId) {
    const job = store.get(jobId);
    if (!job) {
      return NextResponse.json({ error: "Publish job not found" }, { status: 404 });
    }
    return NextResponse.json({ ok: true, job });
  }
  const jobs = Array.from(store.values())
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 10);
  return NextResponse.json({ ok: true, jobs });
}

export async function POST(req: NextRequest) {
  const body = (await req.json()) as {
    queue_id?: string;
    queue_ids?: string[];
    platforms?: string[];
    auto_submit?: boolean;
  };

  const ids = body.queue_ids?.length
    ? body.queue_ids
    : body.queue_id
    ? [body.queue_id]
    : [];

  if (ids.length === 0) {
    return NextResponse.json({ error: "queue_id or queue_ids is required" }, { status: 400 });
  }

  const db = readDb();
  const validIds = ids.filter((id) => db.queue.some((q) => q.queue_id === id));
  if (validIds.length === 0) {
    return NextResponse.json({ error: "Queue item(s) not found" }, { status: 404 });
  }

  const autoSubmit = body.auto_submit ?? true;
  const jobId = `pub-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const initialJob: PublishJob = {
    jobId,
    createdAt: Date.now(),
    totalItems: validIds.length,
    completedItems: 0,
    percent: 4,
    stage: validIds.length > 1 ? `Publishing ${validIds.length} posts...` : "Starting publish...",
    detail: "Running in background — you can continue using the studio.",
    done: false,
    platformStatuses: {},
    results: {},
    errors: {}
  };
  getPublishStore().set(jobId, initialJob);

  void (async () => {
    const aggResults: Record<string, string> = {};
    const aggErrors: Record<string, string> = {};

    for (let i = 0; i < validIds.length; i++) {
      const qid = validIds[i];
      const { results, errors } = await processSingleItem(
        jobId,
        qid,
        validIds.length === 1 ? body.platforms : undefined,
        autoSubmit,
        i,
        validIds.length
      );
      for (const [k, v] of Object.entries(results)) {
        aggResults[validIds.length > 1 ? `${qid}:${k}` : k] = v;
      }
      for (const [k, v] of Object.entries(errors)) {
        aggErrors[validIds.length > 1 ? `${qid}:${k}` : k] = v;
      }
      updatePublishJob(jobId, { completedItems: i + 1 });
    }

    const okCount = Object.keys(aggResults).length;
    const errCount = Object.keys(aggErrors).length;
    const summaryDetail =
      okCount > 0 && errCount === 0
        ? `Finished publishing (${okCount} channel${okCount === 1 ? "" : "s"} succeeded).`
        : okCount > 0
        ? `Completed with ${okCount} succeeded and ${errCount} issue(s): ${Object.entries(aggErrors)
            .map(([k, v]) => `${k}: ${v}`)
            .join(" | ")}`
        : `Publish finished with errors: ${
            Object.entries(aggErrors)
              .map(([k, v]) => `${k}: ${v}`)
              .join(" | ") || "No connected platforms succeeded."
          }`;

    updatePublishJob(jobId, {
      percent: 100,
      stage: okCount > 0 ? "Publishing Complete" : "Publish Needs Attention",
      detail: summaryDetail,
      done: true,
      results: aggResults,
      errors: aggErrors
    });
  })();

  return NextResponse.json({ ok: true, jobId, job: initialJob });
}
