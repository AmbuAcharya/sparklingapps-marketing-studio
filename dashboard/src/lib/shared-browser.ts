import fs from "node:fs";
import path from "node:path";
import { BrowserContext, chromium, Page } from "playwright";
import { getRuntimeRoot } from "@/lib/paths";

export const SHARED_PROFILE_DIR = path.join(getRuntimeRoot(), ".social-browser-profile");

declare global {
  // eslint-disable-next-line no-var
  var __sharedSocialContext: BrowserContext | null | undefined;
}

function seedSharedProfileIfNeeded() {
  if (fs.existsSync(SHARED_PROFILE_DIR)) return;
  const legacyDirs = [
    ".fb-browser-profile",
    ".li-browser-profile",
    ".ig-browser-profile",
    ".reddit-browser-profile"
  ]
    .map((d) => path.join(getRuntimeRoot(), d))
    .filter((d) => fs.existsSync(d))
    .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);

  if (legacyDirs.length > 0) {
    try {
      fs.cpSync(legacyDirs[0], SHARED_PROFILE_DIR, { recursive: true });
      return;
    } catch {
      // fall through to fresh dir
    }
  }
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
    const legacy = path.join(process.cwd(), legacyFolderName);
    if (fs.existsSync(legacy)) {
      fs.rmSync(legacy, { recursive: true, force: true });
    }
  }
}
