import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { BrowserContext, chromium, Page } from "playwright";
import { getRuntimeRoot } from "@/lib/paths";

const execFileAsync = promisify(execFile);

export type SocialPlatform = "facebook" | "linkedin" | "instagram" | "reddit";

export const SHARED_PROFILE_DIR = path.join(getRuntimeRoot(), ".social-browser-profile");
const SESSIONS_STATE_PATH = path.join(getRuntimeRoot(), "data", "social-sessions.json");

const PLATFORM_DOMAINS: Record<SocialPlatform, string[]> = {
  facebook: ["facebook.com", "fb.com", "messenger.com"],
  linkedin: ["linkedin.com"],
  instagram: ["instagram.com"],
  reddit: ["reddit.com", "redd.it"]
};

const PLATFORM_COOKIE_URLS: Record<SocialPlatform, string[]> = {
  facebook: ["https://www.facebook.com"],
  linkedin: ["https://www.linkedin.com"],
  instagram: ["https://www.instagram.com"],
  reddit: ["https://www.reddit.com", "https://old.reddit.com"]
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

declare global {
  // eslint-disable-next-line no-var
  var __sharedSocialContext: BrowserContext | null | undefined;
  // eslint-disable-next-line no-var
  var __socialSessionWatcher: ReturnType<typeof setInterval> | null | undefined;
}

async function checkRedditCookiesAuthenticated(
  context: BrowserContext,
  cookies: Array<{ name: string; value: string; domain: string }>
): Promise<boolean> {
  const redditSession = cookies.find((c) => c.name === "reddit_session" && Boolean(c.value?.trim()));
  if (redditSession) return true;

  const tokenCookie = cookies.find((c) => c.name === "token_v2" && Boolean(c.value?.trim()));
  if (tokenCookie) {
    try {
      const parts = tokenCookie.value.split(".");
      if (parts.length >= 2) {
        const payload = JSON.parse(
          Buffer.from(parts[1], "base64url").toString("utf-8")
        ) as { sub?: string; loggedIn?: boolean; user_id?: string };
        if (
          payload.loggedIn === true ||
          Boolean(payload.user_id) ||
          payload.sub === "user" ||
          (typeof payload.sub === "string" && payload.sub.startsWith("t2_") && payload.loggedIn !== false)
        ) {
          return true;
        }
      }
    } catch {
      // ignore malformed JWT
    }
  }

  // Fallback: check any open Reddit tab directly in-browser (avoids Node fetch 403)
  for (const page of context.pages()) {
    try {
      if (!page.url().includes("reddit.com")) continue;
      const loggedInDom = await page
        .locator('#expand-user-drawer-button, [data-testid="user-drawer-button"], #USER_DROPDOWN_ID')
        .first()
        .isVisible()
        .catch(() => false);
      if (loggedInDom) return true;

      const meName = await page
        .evaluate(async () => {
          try {
            const r = await fetch("/api/me.json", { credentials: "include" });
            if (!r.ok) return null;
            const j = await r.json();
            return j?.data?.name || null;
          } catch {
            return null;
          }
        })
        .catch(() => null);
      if (meName) return true;
    } catch {
      // ignore
    }
  }

  return false;
}

export async function verifyPlatformCookiesInContext(
  context: BrowserContext,
  platform: SocialPlatform
): Promise<boolean> {
  try {
    const cookies = await context.cookies(PLATFORM_COOKIE_URLS[platform]);
    if (platform === "facebook") {
      const cUser = cookies.find((c) => c.name === "c_user" && /^\d+$/.test(c.value || ""));
      const xs = cookies.find((c) => c.name === "xs" && Boolean(c.value?.trim()));
      return Boolean(cUser && xs);
    }
    if (platform === "linkedin") {
      return cookies.some((c) => c.name === "li_at" && Boolean(c.value?.trim()));
    }
    if (platform === "instagram") {
      return cookies.some((c) => c.name === "sessionid" && Boolean(c.value?.trim()));
    }
    if (platform === "reddit") {
      return await checkRedditCookiesAuthenticated(context, cookies);
    }
  } catch {
    // context closed or unavailable
  }
  return false;
}

export async function syncSessionsFromContext(): Promise<Record<SocialPlatform, boolean>> {
  const state = readSessionsState();
  const context = globalThis.__sharedSocialContext;
  if (!context) {
    return state.connected;
  }

  try {
    context.pages();
  } catch {
    globalThis.__sharedSocialContext = null;
    return state.connected;
  }

  const platforms: SocialPlatform[] = ["facebook", "linkedin", "instagram", "reddit"];
  let changed = false;

  for (const platform of platforms) {
    if (state.pendingClear.includes(platform)) continue;
    const verified = await verifyPlatformCookiesInContext(context, platform);
    if (state.connected[platform] !== verified) {
      state.connected[platform] = verified;
      changed = true;
    }
  }

  if (changed) {
    writeSessionsState(state);
  }
  return state.connected;
}

async function readPersistedCookiesFromDisk(): Promise<Record<SocialPlatform, boolean> | null> {
  const cookiesNew = path.join(SHARED_PROFILE_DIR, "Default", "Network", "Cookies");
  const cookiesOld = path.join(SHARED_PROFILE_DIR, "Default", "Cookies");
  const dbPath = fs.existsSync(cookiesNew) ? cookiesNew : fs.existsSync(cookiesOld) ? cookiesOld : null;
  if (!dbPath) return null;

  const tmpPath = path.join(os.tmpdir(), `sparkling-cookies-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.db`);
  try {
    fs.copyFileSync(dbPath, tmpPath);
    const pyScript = [
      "import json, sqlite3, sys",
      "con = sqlite3.connect(sys.argv[1])",
      "rows = con.execute(\"SELECT host_key, name, expires_utc FROM cookies WHERE name IN ('c_user','xs','li_at','sessionid','reddit_session')\").fetchall()",
      "con.close()",
      "print(json.dumps(rows))"
    ].join("; ");
    const pyCmd = process.platform === "win32" ? "python" : "python3";
    const { stdout } = await execFileAsync(pyCmd, ["-c", pyScript, tmpPath], { timeout: 4000 });
    const rows = JSON.parse(stdout.trim() || "[]") as Array<[string, string, number]>;
    const has = (dom: string, name: string) =>
      rows.some(([h, n]) => h.toLowerCase().includes(dom) && n === name);

    return {
      facebook: has("facebook.com", "c_user") && has("facebook.com", "xs"),
      linkedin: has("linkedin.com", "li_at"),
      instagram: has("instagram.com", "sessionid"),
      reddit: has("reddit.com", "reddit_session")
    };
  } catch {
    return null;
  } finally {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // ignore cleanup error
    }
  }
}

export async function getAllPlatformConnectionStatuses(): Promise<Record<SocialPlatform, boolean>> {
  if (globalThis.__sharedSocialContext) {
    return await syncSessionsFromContext();
  }

  const state = readSessionsState();
  const fromDisk = await readPersistedCookiesFromDisk();
  if (!fromDisk) {
    return state.connected;
  }

  let changed = false;
  for (const p of ["facebook", "linkedin", "instagram", "reddit"] as SocialPlatform[]) {
    if (state.pendingClear.includes(p)) continue;
    if (fromDisk[p] && !state.connected[p]) {
      state.connected[p] = true;
      changed = true;
    } else if (!fromDisk[p] && state.connected[p]) {
      state.connected[p] = false;
      changed = true;
    }
  }
  if (changed) {
    writeSessionsState(state);
  }
  return state.connected;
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
    const allCookies = await context.cookies();
    const matching = allCookies.filter((c) =>
      domains.some((d) => c.domain.toLowerCase().includes(d))
    );
    for (const cookie of matching) {
      await context.clearCookies({ name: cookie.name, domain: cookie.domain });
    }
  } catch {
    // ignore cookie clear errors
  }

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

function ensureSessionWatcher(context: BrowserContext) {
  if (globalThis.__socialSessionWatcher) {
    clearInterval(globalThis.__socialSessionWatcher);
  }
  globalThis.__socialSessionWatcher = setInterval(() => {
    if (globalThis.__sharedSocialContext !== context) {
      if (globalThis.__socialSessionWatcher) {
        clearInterval(globalThis.__socialSessionWatcher);
        globalThis.__socialSessionWatcher = null;
      }
      return;
    }
    void syncSessionsFromContext();
  }, 1500);
}

async function maximizeAndFocusBrowserWindow(context: BrowserContext, page: Page): Promise<void> {
  try {
    await page.bringToFront();
    const cdp = await context.newCDPSession(page);
    const { windowId } = await cdp.send("Browser.getWindowForTarget");
    // Un-minimize first if minimized, then maximize to ensure full visibility
    await cdp.send("Browser.setWindowBounds", {
      windowId,
      bounds: { windowState: "normal" }
    }).catch(() => {});
    await cdp.send("Browser.setWindowBounds", {
      windowId,
      bounds: { windowState: "maximized" }
    });
    await cdp.detach().catch(() => {});
    await page.bringToFront();
  } catch {
    // fallback if CDP bounds unsupported
    await page.bringToFront().catch(() => {});
  }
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

  fs.mkdirSync(SHARED_PROFILE_DIR, { recursive: true });

  const launchArgs = [
    "--start-maximized",
    "--disable-blink-features=AutomationControlled",
    "--disable-notifications"
  ];
  if (process.platform === "linux" && typeof process.getuid === "function" && process.getuid() === 0) {
    launchArgs.push("--no-sandbox");
  }

  const launchOpts = {
    headless: false,
    viewport: null,
    ignoreDefaultArgs: ["--enable-automation", "--no-sandbox"],
    args: launchArgs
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
    if (globalThis.__socialSessionWatcher) {
      clearInterval(globalThis.__socialSessionWatcher);
      globalThis.__socialSessionWatcher = null;
    }
    if (globalThis.__sharedSocialContext === context) {
      globalThis.__sharedSocialContext = null;
    }
  });

  // Apply any deferred per-platform cookie resets before opening any page
  const state = readSessionsState();
  if (state.pendingClear.length > 0) {
    for (const p of state.pendingClear) {
      await clearPlatformCookiesOnContext(context, p);
      state.connected[p] = false;
    }
    state.pendingClear = [];
    writeSessionsState(state);
  }

  globalThis.__sharedSocialContext = context;
  ensureSessionWatcher(context);
  return context;
}

export async function openPlatformTab(
  url: string,
  watchPlatform?: SocialPlatform
): Promise<{ context: BrowserContext; page: Page }> {
  const context = await getSharedBrowserContext();
  const existingBlank = context.pages().find((p) => p.url() === "about:blank");
  const page = existingBlank || (await context.newPage());

  if (watchPlatform) {
    page.on("load", () => {
      void syncSessionsFromContext();
    });
    page.on("framenavigated", () => {
      void syncSessionsFromContext();
    });
    page.on("close", () => {
      void syncSessionsFromContext();
    });
  }

  await maximizeAndFocusBrowserWindow(context, page);
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
  await maximizeAndFocusBrowserWindow(context, page);

  if (watchPlatform) {
    void syncSessionsFromContext();
  }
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
      state.pendingClear = state.pendingClear.filter((p) => p !== platform);
    } catch {
      if (!state.pendingClear.includes(platform)) {
        state.pendingClear.push(platform);
      }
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
