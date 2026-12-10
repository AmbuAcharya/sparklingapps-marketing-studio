import fs from "node:fs";
import path from "node:path";
import { BrowserContext, chromium, Page } from "playwright";
import { getRuntimeRoot } from "@/lib/paths";

export type SocialPlatform = "facebook" | "linkedin" | "instagram" | "reddit";

export const SHARED_PROFILE_DIR = path.join(getRuntimeRoot(), ".social-browser-profile");
const SESSIONS_STATE_PATH = path.join(getRuntimeRoot(), "data", "social-sessions.json");

const PLATFORM_DOMAINS: Record<SocialPlatform, string[]> = {
  facebook: ["facebook.com", "fb.com", "messenger.com"],
  linkedin: ["linkedin.com"],
  instagram: ["instagram.com"],
  reddit: ["reddit.com", "redd.it"]
};

interface SocialSessionsState {
  connected: Record<SocialPlatform, boolean>;
  pendingClear: SocialPlatform[];
}

function defaultState(): SocialSessionsState {
  return {
    connected: {
      facebook: false,
      linkedin: false,
      instagram: false,
      reddit: false
    },
    pendingClear: []
  };
}

function readSessionsState(): SocialSessionsState {
  try {
    if (fs.existsSync(SESSIONS_STATE_PATH)) {
      const raw = JSON.parse(fs.readFileSync(SESSIONS_STATE_PATH, "utf-8")) as Partial<SocialSessionsState>;
      return {
        connected: {
          facebook: Boolean(raw.connected?.facebook),
          linkedin: Boolean(raw.connected?.linkedin),
          instagram: Boolean(raw.connected?.instagram),
          reddit: Boolean(raw.connected?.reddit)
        },
        pendingClear: Array.isArray(raw.pendingClear) ? raw.pendingClear : []
      };
    }
  } catch {
    // ignore corrupt state file
  }
  return defaultState();
}

function writeSessionsState(state: SocialSessionsState): void {
  fs.mkdirSync(path.dirname(SESSIONS_STATE_PATH), { recursive: true });
  fs.writeFileSync(SESSIONS_STATE_PATH, JSON.stringify(state, null, 2), "utf-8");
}

export function isPlatformSessionConnected(platform: SocialPlatform): boolean {
  const state = readSessionsState();
  return Boolean(state.connected[platform]);
}

export function setPlatformSessionConnected(platform: SocialPlatform, connected: boolean): void {
  const state = readSessionsState();
  state.connected[platform] = connected;
  if (connected) {
    state.pendingClear = state.pendingClear.filter((p) => p !== platform);
  }
  writeSessionsState(state);
}

async function clearPlatformCookiesOnContext(
  context: BrowserContext,
  platform: SocialPlatform
): Promise<void> {
  const domains = PLATFORM_DOMAINS[platform];
  try {
    for (const domain of domains) {
      await context.clearCookies({ domain });
    }
  } catch {
    // ignore cookie clear errors
  }

  // Close any open tabs belonging to this platform
  for (const page of context.pages()) {
    try {
      const url = page.url();
      if (domains.some((d) => url.includes(d))) {
        if (context.pages().length > 1) {
          await page.close();
        } else {
          await page.goto("about:blank");
        }
      }
    } catch {
      // ignore
    }
  }
}

declare global {
  // eslint-disable-next-line no-var
  var __sharedSocialContext: BrowserContext | null | undefined;
}

function seedSharedProfileIfNeeded() {
  if (fs.existsSync(SHARED_PROFILE_DIR)) return;
  fs.mkdirSync(SHARED_PROFILE_DIR, { recursive: true });
}

export function hasSharedBrowserSession(): boolean {
  const cookiesNew = path.join(SHARED_PROFILE_DIR, "Default", "Network", "Cookies");
  const cookiesOld = path.join(SHARED_PROFILE_DIR, "Default", "Cookies");
  return fs.existsSync(cookiesNew) || fs.existsSync(cookiesOld);
}

export async function getSharedBrowserContext(): Promise<BrowserContext> {
  if (globalThis.__sharedSocialContext) {
    try {
      globalThis.__sharedSocialContext.pages();
      return globalThis.__sharedSocialContext;
    } catch {
      globalThis.__sharedSocialContext = null;
    }
  }

  seedSharedProfileIfNeeded();

  const launchOpts = {
    headless: false,
    viewport: { width: 1280, height: 860 },
    ignoreDefaultArgs: ["--enable-automation"],
    args: ["--disable-blink-features=AutomationControlled", "--disable-notifications", "--no-sandbox"]
  };

  let context: BrowserContext;
  try {
    context = await chromium.launchPersistentContext(SHARED_PROFILE_DIR, {
      ...launchOpts,
      channel: "chrome"
    });
  } catch {
    try {
      context = await chromium.launchPersistentContext(SHARED_PROFILE_DIR, {
        ...launchOpts,
        channel: "msedge"
      });
    } catch {
      context = await chromium.launchPersistentContext(SHARED_PROFILE_DIR, launchOpts);
    }
  }

  context.on("close", () => {
    if (globalThis.__sharedSocialContext === context) {
      globalThis.__sharedSocialContext = null;
    }
  });

  // Apply any deferred per-platform cookie resets
  const state = readSessionsState();
  if (state.pendingClear.length > 0) {
    for (const p of state.pendingClear) {
      await clearPlatformCookiesOnContext(context, p);
    }
    state.pendingClear = [];
    writeSessionsState(state);
  }

  globalThis.__sharedSocialContext = context;
  return context;
}

export async function openPlatformTab(url: string): Promise<{ context: BrowserContext; page: Page }> {
  const context = await getSharedBrowserContext();
  const existingBlank = context.pages().find((p) => p.url() === "about:blank");
  const page = existingBlank || (await context.newPage());
  await page.bringToFront();
  await page.goto(url, { waitUntil: "domcontentloaded" });
  return { context, page };
}

export async function finishPlatformTab(context: BrowserContext, page: Page): Promise<void> {
  try {
    if (context.pages().length > 1) {
      await page.close();
    } else {
      await page.goto("about:blank");
    }
  } catch {
    // ignore if user already closed tab
  }
}

export async function resetPlatformBrowserSession(platform: SocialPlatform): Promise<void> {
  const state = readSessionsState();
  state.connected[platform] = false;

  if (globalThis.__sharedSocialContext) {
    try {
      await clearPlatformCookiesOnContext(globalThis.__sharedSocialContext, platform);
    } catch {
      // ignore
    }
  } else if (!state.pendingClear.includes(platform)) {
    state.pendingClear.push(platform);
  }

  const anyStillConnected = Object.values(state.connected).some(Boolean);
  if (!anyStillConnected) {
    if (globalThis.__sharedSocialContext) {
      try {
        await globalThis.__sharedSocialContext.close();
      } catch {
        // ignore
      }
      globalThis.__sharedSocialContext = null;
    }
    if (fs.existsSync(SHARED_PROFILE_DIR)) {
      fs.rmSync(SHARED_PROFILE_DIR, { recursive: true, force: true });
    }
    state.pendingClear = [];
  }

  writeSessionsState(state);
}

export async function resetSharedBrowserProfile(legacyFolderName?: string): Promise<void> {
  if (globalThis.__sharedSocialContext) {
    try {
      await globalThis.__sharedSocialContext.close();
    } catch {
      // ignore
    }
    globalThis.__sharedSocialContext = null;
  }
  if (fs.existsSync(SHARED_PROFILE_DIR)) {
    fs.rmSync(SHARED_PROFILE_DIR, { recursive: true, force: true });
  }
  if (legacyFolderName) {
    const legacy = path.join(getRuntimeRoot(), legacyFolderName);
    if (fs.existsSync(legacy)) {
      fs.rmSync(legacy, { recursive: true, force: true });
    }
  }
  writeSessionsState(defaultState());
}
