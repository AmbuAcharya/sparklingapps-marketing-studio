import fs from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { getRuntimeRoot } from "@/lib/paths";
import { readDb, writeDb } from "@/lib/store";
import type { IntegrationDetail } from "@/types/dashboard";

const ENV_LOCAL_PATH = path.join(getRuntimeRoot(), ".env.local");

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

function hasProfileCookies(folderName: string): boolean {
  for (const dir of [folderName, ".social-browser-profile"]) {
    const profileDir = path.join(getRuntimeRoot(), dir);
    if (
      fs.existsSync(path.join(profileDir, "Default", "Network", "Cookies")) ||
      fs.existsSync(path.join(profileDir, "Default", "Cookies"))
    ) {
      return true;
    }
  }
  return false;
}

function hasFacebookBrowserSession(): boolean {
  return hasProfileCookies(".fb-browser-profile");
}

function hasLinkedInBrowserSession(): boolean {
  return hasProfileCookies(".li-browser-profile");
}

function hasRedditBrowserSession(): boolean {
  return hasProfileCookies(".reddit-browser-profile");
}

function hasInstagramBrowserSession(): boolean {
  return hasProfileCookies(".ig-browser-profile");
}

function readEnvLocal(): Record<string, string> {
  const out: Record<string, string> = {};
  if (!fs.existsSync(ENV_LOCAL_PATH)) return out;
  const lines = fs.readFileSync(ENV_LOCAL_PATH, "utf-8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const k = trimmed.slice(0, eq).trim();
    const v = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    out[k] = v;
  }
  return out;
}

function writeEnvLocal(map: Record<string, string>) {
  const lines = Object.entries(map)
    .filter(([, v]) => v.trim().length > 0)
    .map(([k, v]) => `${k}=${v}`);
  fs.writeFileSync(ENV_LOCAL_PATH, lines.join("\n") + (lines.length ? "\n" : ""), "utf-8");
}

function getEffectiveEnv(key: string): string {
  const local = readEnvLocal();
  if (local[key]?.trim()) {
    process.env[key] = local[key].trim();
    return local[key].trim();
  }
  return process.env[key]?.trim() || "";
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
  const [gemini, brave, facebook, linkedin] = await Promise.all([
    validateGemini(),
    validateBrave(),
    validateFacebook(),
    validateLinkedIn()
  ]);
  const ayrshare = validateSimple("AYRSHARE_API_KEY");
  const webhook = validateSimple("SOCIAL_WEBHOOK_URL", true);

  const db = readDb();

  return {
    gemini: gemini.status === "online",
    brave: brave.status === "online",
    facebook: facebook.status === "online",
    fbBrowser: hasFacebookBrowserSession(),
    liBrowser: hasLinkedInBrowserSession(),
    redditBrowser: hasRedditBrowserSession(),
    igBrowser: hasInstagramBrowserSession(),
    linkedinCompanyUrl: db.linkedin_company_url || "",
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
  };
  const incoming = body.values || {};

  if (body.linkedin_company_url !== undefined) {
    const db = readDb();
    db.linkedin_company_url = body.linkedin_company_url.trim();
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
