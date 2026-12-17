import { NextRequest, NextResponse } from "next/server";
import { getRuntimeEnv, readEnvLocal, writeEnvLocal } from "@/lib/env";
import { getAllPlatformConnectionStatuses } from "@/lib/shared-browser";
import { readDb, writeDb } from "@/lib/store";
import type { IntegrationDetail } from "@/types/dashboard";

const ALLOWED_KEYS = new Set([
  "GEMINI_API_KEY",
  "BRAVE_API_KEY",
  "FACEBOOK_PAGE_ID",
  "FACEBOOK_PAGE_ACCESS_TOKEN",
  "LINKEDIN_ACCESS_TOKEN",
  "LINKEDIN_AUTHOR_URN",
  "AYRSHARE_API_KEY",
  "SOCIAL_WEBHOOK_URL"
]);

function getEffectiveEnv(key: string): string {
  return getRuntimeEnv(key);
}

async function validateGemini(): Promise<IntegrationDetail> {
  const key = getEffectiveEnv("GEMINI_API_KEY");
  if (!key) return { status: "missing", error: "Missing GEMINI_API_KEY" };
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(key)}&pageSize=1`,
      { cache: "no-store" }
    );
    if (res.ok) return { status: "online" };
    return { status: "invalid", error: `Invalid key (HTTP ${res.status})` };
  } catch {
    return { status: "invalid", error: "Network error validating Gemini key" };
  }
}

async function validateBrave(): Promise<IntegrationDetail> {
  const key = getEffectiveEnv("BRAVE_API_KEY");
  if (!key) return { status: "missing", error: "Missing BRAVE_API_KEY" };
  try {
    const res = await fetch(
      "https://api.search.brave.com/res/v1/web/search?q=test&count=1",
      {
        headers: { "X-Subscription-Token": key, Accept: "application/json" },
        cache: "no-store"
      }
    );
    if (res.ok) return { status: "online" };
    return { status: "invalid", error: `Invalid key (HTTP ${res.status})` };
  } catch {
    return { status: "invalid", error: "Network error validating Brave key" };
  }
}

async function validateFacebook(): Promise<IntegrationDetail> {
  const pageId = getEffectiveEnv("FACEBOOK_PAGE_ID");
  const token = getEffectiveEnv("FACEBOOK_PAGE_ACCESS_TOKEN");
  if (!pageId || !token) {
    return { status: "missing", error: "Missing FACEBOOK_PAGE_ID or ACCESS_TOKEN" };
  }
  try {
    const res = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}?fields=id,name&access_token=${encodeURIComponent(token)}`,
      { cache: "no-store" }
    );
    if (res.ok) return { status: "online" };
    const json = await res.json().catch(() => ({}));
    return {
      status: "invalid",
      error: json?.error?.message || `Invalid Facebook token (HTTP ${res.status})`
    };
  } catch {
    return { status: "invalid", error: "Network error validating Facebook token" };
  }
}

async function validateLinkedIn(): Promise<IntegrationDetail> {
  const token = getEffectiveEnv("LINKEDIN_ACCESS_TOKEN");
  const urn = getEffectiveEnv("LINKEDIN_AUTHOR_URN");
  if (!token || !urn) {
    return { status: "missing", error: "Missing LINKEDIN_ACCESS_TOKEN or AUTHOR_URN" };
  }
  try {
    const res = await fetch("https://api.linkedin.com/v2/userinfo", {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store"
    });
    if (res.ok) return { status: "online" };
    return { status: "invalid", error: `Invalid LinkedIn token (HTTP ${res.status})` };
  } catch {
    return { status: "invalid", error: "Network error validating LinkedIn token" };
  }
}

function validateSimple(key: string, isUrl = false): IntegrationDetail {
  const val = getEffectiveEnv(key);
  if (!val) return { status: "missing", error: `Missing ${key}` };
  if (isUrl && !/^https?:\/\//i.test(val)) {
    return { status: "invalid", error: "Must be a valid http(s):// URL" };
  }
  return { status: "online" };
}

async function buildIntegrationStatus() {
  const [gemini, brave, facebook, linkedin, browserSessions] = await Promise.all([
    validateGemini(),
    validateBrave(),
    validateFacebook(),
    validateLinkedIn(),
    getAllPlatformConnectionStatuses()
  ]);
  const ayrshare = validateSimple("AYRSHARE_API_KEY");
  const webhook = validateSimple("SOCIAL_WEBHOOK_URL", true);

  const db = readDb();

  return {
    gemini: gemini.status === "online",
    brave: brave.status === "online",
    facebook: facebook.status === "online",
    fbBrowser: browserSessions.facebook,
    liBrowser: browserSessions.linkedin,
    redditBrowser: browserSessions.reddit,
    igBrowser: browserSessions.instagram,
    linkedinCompanyUrl: db.linkedin_company_url || "",
    redditDefaultSubreddit: db.reddit_default_subreddit || "r/playmygame",
    linkedin: linkedin.status === "online",
    ayrshare: ayrshare.status === "online",
    webhook: webhook.status === "online",
    details: {
      gemini,
      brave,
      facebook,
      linkedin,
      ayrshare,
      webhook
    }
  };
}

export async function GET() {
  const integrations = await buildIntegrationStatus();
  return NextResponse.json({ integrations });
}

export async function POST(req: NextRequest) {
  const body = (await req.json()) as {
    values?: Record<string, string>;
    linkedin_company_url?: string;
    reddit_default_subreddit?: string;
  };
  const incoming = body.values || {};

  if (body.linkedin_company_url !== undefined || body.reddit_default_subreddit !== undefined) {
    const db = readDb();
    if (body.linkedin_company_url !== undefined) {
      db.linkedin_company_url = body.linkedin_company_url.trim();
    }
    if (body.reddit_default_subreddit !== undefined) {
      db.reddit_default_subreddit = body.reddit_default_subreddit.trim();
    }
    writeDb(db);
  }

  const current = readEnvLocal();
  for (const [k, v] of Object.entries(incoming)) {
    if (!ALLOWED_KEYS.has(k)) continue;
    const cleaned = String(v || "").trim();
    if (cleaned) {
      current[k] = cleaned;
      process.env[k] = cleaned;
    }
  }
  writeEnvLocal(current);

  const integrations = await buildIntegrationStatus();
  return NextResponse.json({ ok: true, integrations });
}
