import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { getUploadsRoot, resolveMediaFilePath } from "@/lib/paths";
import {
  finishPlatformTab,
  openPlatformTab,
  setPlatformSessionConnected,
  syncSessionsFromContext,
  verifyPlatformCookiesInContext
} from "@/lib/shared-browser";
import { QueueItem, readDb } from "@/lib/store";

const execFileAsync = promisify(execFile);

export interface BrowserPublishOutcome {
  ok: boolean;
  status: "auto_posted" | "draft_ready" | "login_required" | "manual_assist" | "error";
  message?: string;
  mediaAttached?: boolean;
  error?: string;
}

export async function publishFacebookBrowser(opts: {
  item: QueueItem;
  action: "post_feed" | "post_group";
  groupUrl?: string;
  bodyText?: string;
  autoSubmit: boolean;
}): Promise<BrowserPublishOutcome> {
  const { item, action, groupUrl, bodyText, autoSubmit } = opts;
  const textToPost = bodyText?.trim() || item.body;
  const targetUrl =
    action === "post_group" && groupUrl?.trim()
      ? groupUrl.trim()
      : "https://www.facebook.com/";

  const mediaPath = resolveMediaFilePath(item.media_url);
  const { context, page } = await openPlatformTab(targetUrl, "facebook");
  await page.waitForTimeout(2500);

  const loginInput = page.locator('input[name="email"]');
  const authed = await verifyPlatformCookiesInContext(context, "facebook");
  if (!authed || ((await loginInput.count()) > 0 && (await loginInput.first().isVisible()))) {
    setPlatformSessionConnected("facebook", false);
    return {
      ok: false,
      status: "login_required",
      error: "Facebook is not logged in. Connect Facebook in Connections & Keys first."
    };
  }

  let openedComposer = false;
  for (let attempt = 0; attempt < 6 && !openedComposer; attempt++) {
    const composerTriggers = [
      page.locator('[role="button"]', { hasText: "What's on your mind" }).first(),
      page.locator('[role="button"]', { hasText: "Write something" }).first(),
      page.locator('[role="button"]', { hasText: "Create post" }).first(),
      page.locator('[aria-label="Create a post"] [role="button"]').first(),
      page.locator('span:has-text("What\'s on your mind")').first(),
      page.locator('span:has-text("Write something")').first(),
      page.locator('[role="button"]:has-text("Photo/video")').first()
    ];

    for (const trigger of composerTriggers) {
      try {
        if ((await trigger.count()) > 0 && (await trigger.isVisible())) {
          await trigger.click({ timeout: 4000 });
          openedComposer = true;
          break;
        }
      } catch {
        // try next selector
      }
    }
    if (!openedComposer) await page.waitForTimeout(900);
  }

  if (!openedComposer) {
    return {
      ok: false,
      status: "manual_assist",
      message: `Opened Facebook (${page.url()}), but could not locate the post composer button automatically.`
    };
  }

  const textbox = page.locator('[role="dialog"] [role="textbox"][contenteditable="true"]').last();
  await textbox.waitFor({ state: "visible", timeout: 10000 });
  const dialog = page
    .locator('[role="dialog"]')
    .filter({ has: page.locator('[role="textbox"][contenteditable="true"]') })
    .last();

  await textbox.click();
  await page.keyboard.insertText(textToPost);

  let mediaAttached = false;
  if (mediaPath) {
    let fileInput = dialog.locator('input[type="file"]').first();
    if ((await fileInput.count()) === 0) {
      const photoBtn = dialog
        .locator('[aria-label*="Photo/video" i], [aria-label*="Photo" i]')
        .first();
      if ((await photoBtn.count()) > 0) {
        await photoBtn.click();
        await page.waitForTimeout(1000);
      }
      fileInput = dialog.locator('input[type="file"]').first();
    }
    if ((await fileInput.count()) > 0) {
      await fileInput.setInputFiles(mediaPath);
      mediaAttached = true;
      await page.waitForTimeout(2500);
    }
  }

  if (autoSubmit) {
    const nextBtn = dialog.locator('div[role="button"]:text-is("Next"), button:text-is("Next")').first();
    if ((await nextBtn.count()) > 0 && (await nextBtn.isVisible().catch(() => false))) {
      await nextBtn.click().catch(() => {});
      await page.waitForTimeout(1200);
    }

    const postBtn = dialog
      .locator('[aria-label="Post"][role="button"], div[role="button"]:text-is("Post"), button:text-is("Post")')
      .last();
    await postBtn.waitFor({ state: "visible", timeout: 10000 });
    for (let w = 0; w < 10; w++) {
      const ariaDisabled = await postBtn.getAttribute("aria-disabled").catch(() => null);
      if (ariaDisabled !== "true") break;
      await page.waitForTimeout(500);
    }
    // Use force click because Facebook sometimes overlays a transparent div over the Post button footer
    await postBtn.click({ force: true });

    const closedQuickly = await dialog
      .waitFor({ state: "hidden", timeout: 4500 })
      .then(() => true)
      .catch(() => false);
    if (!closedQuickly) {
      await postBtn
        .evaluate((el) => {
          (el as HTMLElement).click();
        })
        .catch(() => {});
      await dialog.waitFor({ state: "hidden", timeout: 8000 }).catch(async () => {
        await page.waitForTimeout(3500);
      });
    }
    await finishPlatformTab(context, page);
    void syncSessionsFromContext();

    return {
      ok: true,
      status: "auto_posted",
      mediaAttached,
      message: `Published to ${action === "post_group" ? "Facebook Group" : "Facebook Feed"}${mediaAttached ? " with media" : ""}.`
    };
  }

  return {
    ok: true,
    status: "draft_ready",
    mediaAttached,
    message: `Facebook draft ready (${mediaAttached ? "caption + media attached" : "caption filled"}). Review and click Post!`
  };
}

export async function publishLinkedInBrowser(opts: {
  item: QueueItem;
  companyUrl?: string;
  bodyText?: string;
  autoSubmit: boolean;
}): Promise<BrowserPublishOutcome> {
  const { item, companyUrl, bodyText, autoSubmit } = opts;
  const db = readDb();
  const textToPost = bodyText?.trim() || item.body;
  const targetUrl =
    companyUrl?.trim() || db.linkedin_company_url?.trim() || "https://www.linkedin.com/feed/";

  const mediaPath = resolveMediaFilePath(item.media_url);
  const { context, page } = await openPlatformTab(targetUrl, "linkedin");
  await page.waitForTimeout(3000);

  const loginInput = page.locator('input#username, input[name="session_key"]');
  const authed = await verifyPlatformCookiesInContext(context, "linkedin");
  if (!authed || ((await loginInput.count()) > 0 && (await loginInput.first().isVisible()))) {
    setPlatformSessionConnected("linkedin", false);
    return {
      ok: false,
      status: "login_required",
      error: "LinkedIn is not logged in. Connect LinkedIn in Connections & Keys first."
    };
  }

  const tryOpenComposer = async (): Promise<boolean> => {
    for (let attempt = 0; attempt < 8; attempt++) {
      const targets = [page, ...page.frames()];
      for (const frame of targets) {
        const directTriggers = [
          frame.locator('button:has-text("Start a post")').first(),
          frame.locator('.share-box-feed-entry__top-bar button').first(),
          frame.locator('[role="button"]:has-text("Start a post")').first(),
          frame.locator('a:has-text("Start a post")').first(),
          frame.locator('button:has-text("Create a post")').first(),
          frame.locator('button[aria-label*="Start a post" i]').first(),
          frame.locator('span:text-is("Start a post")').first()
        ];

        for (const trigger of directTriggers) {
          try {
            if ((await trigger.count()) > 0 && (await trigger.isVisible())) {
              await trigger.click({ timeout: 5000 });
              return true;
            }
          } catch {
            // try next
          }
        }

        const createTriggers = [
          frame.locator('aside button:has-text("Create"), nav button:has-text("Create")').first(),
          frame.locator('button:text-is("Create")').first(),
          frame.locator('a:text-is("Create")').first(),
          frame.locator('[role="button"]:text-is("Create")').first()
        ];
        for (const createBtn of createTriggers) {
          try {
            if ((await createBtn.count()) > 0 && (await createBtn.isVisible())) {
              await createBtn.click({ timeout: 4000 });
              await page.waitForTimeout(800);
              const menuPost = frame
                .locator(
                  'button:has-text("Start a post"), [role="menuitem"]:has-text("Start a post"), [role="button"]:has-text("Start a post"), a:has-text("Start a post"), span:text-is("Start a post"), button:text-is("Post")'
                )
                .first();
              if ((await menuPost.count()) > 0 && (await menuPost.isVisible())) {
                await menuPost.click({ timeout: 4000 });
                return true;
              }
            }
          } catch {
            // try next
          }
        }
      }
      await page.waitForTimeout(900);
    }
    return false;
  };

  let openedComposer = await tryOpenComposer();
  if (!openedComposer) {
    const adminBtn = page
      .locator(
        'a:has-text("Manage page"), a:has-text("View as admin"), button:has-text("View as admin"), a:has-text("Super admin view"), a[href*="/admin/"]'
      )
      .first();
    if ((await adminBtn.count()) > 0 && (await adminBtn.isVisible())) {
      await adminBtn.click({ timeout: 4000 }).catch(() => {});
      await page.waitForTimeout(2800);
      openedComposer = await tryOpenComposer();
    }
  }

  if (!openedComposer) {
    return {
      ok: false,
      status: "manual_assist",
      message: `Opened LinkedIn (${page.url()}), but could not find 'Start a post'. Verify page URL or admin access.`
    };
  }

  const editorLocator = page
    .locator(
      '.ql-editor[contenteditable="true"], [role="dialog"] [role="textbox"][contenteditable="true"], .artdeco-modal [role="textbox"][contenteditable="true"], .share-creation-state [contenteditable="true"], [role="textbox"][contenteditable="true"]'
    )
    .first();

  let editorReady = await editorLocator
    .waitFor({ state: "visible", timeout: 8000 })
    .then(() => true)
    .catch(() => false);

  if (!editorReady) {
    // Retry clicking Start a post in case the first click only opened a menu or finished hydrating
    await tryOpenComposer();
    await page.waitForTimeout(800);
    editorReady = await editorLocator
      .waitFor({ state: "visible", timeout: 10000 })
      .then(() => true)
      .catch(() => false);
  }

  if (!editorReady) {
    return {
      ok: false,
      status: "manual_assist",
      message: `Opened LinkedIn (${page.url()}), but the post editor did not appear. Click 'Start a post' manually and retry.`
    };
  }

  const dialogCandidate = page
    .locator('[role="dialog"], .artdeco-modal, .share-creation-state')
    .filter({
      has: page.locator('.ql-editor[contenteditable="true"], [role="textbox"][contenteditable="true"]')
    })
    .last();
  const dialog = (await dialogCandidate.count()) > 0 ? dialogCandidate : page.locator("body");
  await page.waitForTimeout(500);

  let mediaAttached = false;
  if (mediaPath) {
    let fileInput = dialog.locator('input[type="file"]').first();
    if ((await fileInput.count()) === 0) {
      const mediaBtn = dialog
        .locator(
          'button[aria-label*="Add media" i], button[aria-label*="Add a photo" i], button[aria-label*="Add a video" i], button[aria-label*="media" i], button[aria-label*="photo" i], button[aria-label*="video" i]'
        )
        .first();
      if ((await mediaBtn.count()) > 0) {
        const chooserPromise = page.waitForEvent("filechooser", { timeout: 3500 }).catch(() => null);
        await mediaBtn.click();
        const chooser = await chooserPromise;
        if (chooser) {
          await chooser.setFiles(mediaPath);
          mediaAttached = true;
          await page.waitForTimeout(2200);
        } else {
          await page.waitForTimeout(1000);
          fileInput = dialog.locator('input[type="file"]').first();
        }
      }
    }
    if (!mediaAttached && (await fileInput.count()) > 0) {
      await fileInput.setInputFiles(mediaPath);
      mediaAttached = true;
      await page.waitForTimeout(2200);
    }
    if (mediaAttached) {
      // Wait for LinkedIn's Image Preview dialog (<dialog open data-testid="dialog">) and click Next / Done
      for (let step = 0; step < 3; step++) {
        const nextBtn = page
          .locator(
            'dialog[open] button:has-text("Next"), dialog[open] button:has-text("Done"), [role="dialog"] button:has-text("Next"), .artdeco-modal button:has-text("Next"), [role="dialog"] button:has-text("Done"), .artdeco-modal button:has-text("Done"), button:text-is("Next"), button:text-is("Done")'
          )
          .last();
        try {
          await nextBtn.waitFor({ state: "visible", timeout: 6000 });
          for (let w = 0; w < 15; w++) {
            if (!(await nextBtn.isDisabled().catch(() => false))) break;
            await page.waitForTimeout(700);
          }
          await nextBtn.click({ force: true });
          await page.waitForTimeout(1200);
        } catch {
          break;
        }
      }
      // If the Image Preview dialog is still open without Next/Done, close it only if it's purely the preview overlay
      const imgPreviewOpen = await page
        .locator('dialog[open] img[alt="Image Preview"]')
        .first()
        .isVisible()
        .catch(() => false);
      if (imgPreviewOpen) {
        const doneOrNext = page
          .locator('dialog[open] button:has-text("Done"), dialog[open] button:has-text("Next"), dialog[open] button:has-text("Save")')
          .last();
        if ((await doneOrNext.count()) > 0 && (await doneOrNext.isVisible().catch(() => false))) {
          await doneOrNext.click({ force: true }).catch(() => {});
          await page.waitForTimeout(1000);
        }
      }
    }
  }

  const textbox = page
    .locator(
      '[componentkey="ShareBox_textEditor"], .ProseMirror[contenteditable="true"], [role="dialog"] .ql-editor[contenteditable="true"], .artdeco-modal .ql-editor[contenteditable="true"], [role="dialog"] [role="textbox"][contenteditable="true"], .artdeco-modal [role="textbox"][contenteditable="true"], .share-creation-state [contenteditable="true"], .ql-editor[contenteditable="true"], [role="textbox"][contenteditable="true"]'
    )
    .first();
  await textbox.waitFor({ state: "visible", timeout: 15000 });
  await textbox.click({ force: true }).catch(async () => {
    await textbox.focus().catch(() => {});
  });
  await page.waitForTimeout(250);
  await page.keyboard.insertText(textToPost);
  await page.waitForTimeout(300);
  const currentText = ((await textbox.innerText().catch(() => "")) || "").trim();
  if (!currentText) {
    await textbox.focus().catch(() => {});
    await page.keyboard.insertText(textToPost);
    await page.waitForTimeout(200);
    if (!((await textbox.innerText().catch(() => "")) || "").trim()) {
      await textbox.fill(textToPost).catch(() => {});
    }
  }
  await page.waitForTimeout(400);

  if (autoSubmit) {
    const postBtnSelectors = [
      'dialog[open] button:has-text("Post")',
      'dialog[open] [role="button"]:has-text("Post")',
      'dialog[open] button[type="submit"]',
      '[role="dialog"] button.share-actions__primary-action',
      '.artdeco-modal button.share-actions__primary-action',
      'button.share-actions__primary-action',
      '[role="dialog"] button:has-text("Post")',
      '.artdeco-modal button:has-text("Post")',
      'button[aria-label="Post"]',
      'button:text-is("Post")',
      'button:has-text("Post")'
    ];

    let clickedPost = false;
    for (let attempt = 0; attempt < 12 && !clickedPost; attempt++) {
      for (const sel of postBtnSelectors) {
        const loc = page.locator(sel);
        const count = await loc.count().catch(() => 0);
        for (let idx = count - 1; idx >= 0; idx--) {
          const btn = loc.nth(idx);
          if (!(await btn.isVisible().catch(() => false))) continue;
          const label = ((await btn.innerText().catch(() => "")) || "").trim();
          const aria = ((await btn.getAttribute("aria-label").catch(() => "")) || "").trim();
          const isPostAction =
            /^post$/i.test(label) ||
            /^post$/i.test(aria) ||
            sel.includes("share-actions__primary-action") ||
            sel.includes('type="submit"');
          if (!isPostAction) continue;

          if (await btn.isDisabled().catch(() => false)) {
            await page.waitForTimeout(500);
            continue;
          }

          await btn.scrollIntoViewIfNeeded().catch(() => {});
          await btn.click({ force: true }).catch(async () => {
            await btn.evaluate((el) => (el as HTMLElement).click()).catch(() => {});
          });
          clickedPost = true;
          break;
        }
        if (clickedPost) break;
      }
      if (!clickedPost) await page.waitForTimeout(800);
    }

    if (!clickedPost) {
      return {
        ok: false,
        status: "manual_assist",
        mediaAttached,
        message: "LinkedIn draft filled, but could not locate an enabled visible Post button. Click Post manually in Chrome."
      };
    }

    await textbox
      .waitFor({ state: "hidden", timeout: 10000 })
      .catch(async () => {
        await page.waitForTimeout(4500);
      });
    await finishPlatformTab(context, page);
    void syncSessionsFromContext();

    return {
      ok: true,
      status: "auto_posted",
      mediaAttached,
      message: `Published to LinkedIn${mediaAttached ? " with media" : ""}.`
    };
  }

  return {
    ok: true,
    status: "draft_ready",
    mediaAttached,
    message: `LinkedIn draft ready (${mediaAttached ? "caption + media attached" : "caption filled"}). Review and click Post!`
  };
}

async function prepareInstagramMedia(srcPath: string): Promise<string> {
  if (!/\.(png|jpe?g|webp)$/i.test(srcPath)) {
    return srcPath;
  }
  const outDir = path.join(getUploadsRoot(), "ig-ready");
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, `ig-${Date.now()}.jpg`);
  try {
    await execFileAsync("ffmpeg", [
      "-y",
      "-i",
      srcPath,
      "-vf",
      "scale=1080:1350:force_original_aspect_ratio=decrease,pad=1080:1350:(ow-iw)/2:(oh-ih)/2:color=#0B0B0F",
      "-q:v",
      "2",
      outPath
    ]);
    return fs.existsSync(outPath) ? outPath : srcPath;
  } catch {
    return srcPath;
  }
}

export async function publishInstagramBrowser(opts: {
  item: QueueItem;
  caption?: string;
  autoSubmit: boolean;
}): Promise<BrowserPublishOutcome> {
  const { item, caption, autoSubmit } = opts;
  const rawMediaPath = resolveMediaFilePath(item.media_url);
  if (!rawMediaPath) {
    return {
      ok: false,
      status: "error",
      error: "Instagram requires an image or video attachment on this post."
    };
  }

  const mediaPath = await prepareInstagramMedia(rawMediaPath);
  const { context, page } = await openPlatformTab("https://www.instagram.com/", "instagram");
  await page.waitForTimeout(3000);

  const authed = await verifyPlatformCookiesInContext(context, "instagram");
  if (!authed || /accounts\/login/i.test(page.url())) {
    setPlatformSessionConnected("instagram", false);
    return {
      ok: false,
      status: "login_required",
      error: "Instagram is not logged in. Connect Instagram in Connections & Keys first."
    };
  }

  // Dismiss cookie banners, "Save your login info?", or "Turn on Notifications" prompts if shown
  for (let i = 0; i < 3; i++) {
    const dismissSelectors = [
      'button:text-is("Allow all cookies")',
      'button:text-is("Decline optional cookies")',
      'button:text-is("Not now")',
      'button:text-is("Not Now")',
      '[role="button"]:text-is("Not now")',
      'button:text-is("Dismiss")'
    ];
    let clickedAny = false;
    for (const sel of dismissSelectors) {
      const btn = page.locator(sel).first();
      if ((await btn.count()) > 0 && (await btn.isVisible().catch(() => false))) {
        await btn.click().catch(() => {});
        await page.waitForTimeout(700);
        clickedAny = true;
      }
    }
    if (!clickedAny) break;
  }

  // Find the first VISIBLE Create / New post / Post icon button (Instagram 2026 uses svg[aria-label="Post"])
  const createSelectors = [
    'a:has(svg[aria-label="Post"])',
    'div[role="button"]:has(svg[aria-label="Post"])',
    'svg[aria-label="Post"]',
    'svg[aria-label="New post"]',
    'svg[aria-label="Create"]',
    '[aria-label="New post"]',
    '[aria-label="Create"]',
    'a:has(svg[aria-label="New post"])',
    'a:has-text("Create")',
    'div[role="button"]:has-text("Create")',
    'span:text-is("Create")'
  ];

  let clickedCreate = false;
  for (let attempt = 0; attempt < 12 && !clickedCreate; attempt++) {
    for (const sel of createSelectors) {
      const loc = page.locator(sel);
      const count = await loc.count().catch(() => 0);
      for (let idx = 0; idx < count; idx++) {
        const el = loc.nth(idx);
        if (await el.isVisible().catch(() => false)) {
          await el.scrollIntoViewIfNeeded().catch(() => {});
          await el.click({ force: true }).catch(() => {});
          clickedCreate = true;
          break;
        }
      }
      if (clickedCreate) break;
    }
    if (!clickedCreate) await page.waitForTimeout(1000);
  }

  if (!clickedCreate) {
    return {
      ok: false,
      status: "manual_assist",
      error: `Could not locate visible Create / New post button on Instagram (${page.url()}).`
    };
  }
  await page.waitForTimeout(1000);

  const postOption = page.locator('[role="menuitem"]:has-text("Post"), span:text-is("Post"), a:has-text("Post")').first();
  if ((await postOption.count()) > 0 && (await postOption.isVisible().catch(() => false))) {
    await postOption.click().catch(() => {});
    await page.waitForTimeout(800);
  }

  let uploaded = false;
  const dialogInput = page.locator('[role="dialog"] input[type="file"], input[type="file"]').first();
  if ((await dialogInput.count()) > 0) {
    await dialogInput.setInputFiles(mediaPath);
    uploaded = true;
  } else {
    const selectBtn = page.locator('[role="dialog"] button:has-text("Select from computer"), button:has-text("Select from computer")').first();
    if ((await selectBtn.count()) > 0) {
      const chooserPromise = page.waitForEvent("filechooser", { timeout: 5000 }).catch(() => null);
      await selectBtn.click();
      const chooser = await chooserPromise;
      if (chooser) {
        await chooser.setFiles(mediaPath);
        uploaded = true;
      }
    }
  }

  if (!uploaded) {
    return {
      ok: false,
      status: "error",
      error: "Could not locate Instagram file upload input."
    };
  }
  await page.waitForTimeout(2500);

  // Select Original crop if available so full image stays intact
  const cropBtn = page.locator('[role="dialog"] button:has(svg[aria-label="Select crop"]), svg[aria-label="Select crop"]').first();
  if ((await cropBtn.count()) > 0 && (await cropBtn.isVisible().catch(() => false))) {
    await cropBtn.click().catch(() => {});
    await page.waitForTimeout(500);
    const origBtn = page.locator('[role="dialog"] span:text-is("Original"), [role="dialog"] button:has-text("Original")').first();
    if ((await origBtn.count()) > 0 && (await origBtn.isVisible().catch(() => false))) {
      await origBtn.click().catch(() => {});
      await page.waitForTimeout(500);
    }
  }

  for (let i = 0; i < 2; i++) {
    const nextBtn = page
      .locator(
        '[role="dialog"] [role="button"]:text-is("Next"), [role="dialog"] button:has-text("Next")'
      )
      .first();
    try {
      await nextBtn.waitFor({ state: "visible", timeout: 6000 });
      await nextBtn.click();
      await page.waitForTimeout(1400);
    } catch {
      break;
    }
  }

  const captionBox = page
    .locator(
      '[role="dialog"] [role="textbox"][contenteditable="true"], [role="dialog"] [aria-label*="Write a caption" i], [role="dialog"] textarea'
    )
    .first();
  await captionBox.waitFor({ state: "visible", timeout: 10000 });
  await captionBox.click();
  await page.waitForTimeout(300);
  await page.keyboard.insertText(caption?.trim() || item.body);
  await page.waitForTimeout(500);

  if (autoSubmit) {
    const shareBtn = page
      .locator(
        '[role="dialog"] [role="button"]:text-is("Share"), [role="dialog"] button:has-text("Share")'
      )
      .first();
    await shareBtn.waitFor({ state: "visible", timeout: 8000 });
    await shareBtn.click();

    await page
      .locator('[role="dialog"]:has-text("Your post has been shared"), [role="dialog"]:has-text("Post shared")')
      .first()
      .waitFor({ state: "visible", timeout: 15000 })
      .catch(async () => {
        await page.waitForTimeout(5500);
      });

    await finishPlatformTab(context, page);
    void syncSessionsFromContext();

    return {
      ok: true,
      status: "auto_posted",
      mediaAttached: true,
      message: "Published full image to Instagram."
    };
  }

  return {
    ok: true,
    status: "draft_ready",
    mediaAttached: true,
    message: "Instagram draft ready in browser. Review and click Share!"
  };
}

export async function publishRedditBrowser(opts: {
  item: QueueItem;
  subredditUrl?: string;
  title?: string;
  bodyText?: string;
  autoSubmit: boolean;
}): Promise<BrowserPublishOutcome> {
  const { item, subredditUrl, title, bodyText, autoSubmit } = opts;
  const db = readDb();

  let subPath = db.reddit_default_subreddit?.trim() || "r/playmygame";
  if (!/^r\//i.test(subPath)) subPath = `r/${subPath.replace(/^\/+/, "")}`;

  const candidate = subredditUrl?.trim() || item.target_url?.trim() || "";
  const subMatch = candidate.match(/reddit\.com\/(r\/[^/?#]+)/i);
  if (subMatch?.[1]) {
    subPath = subMatch[1];
  } else if (/^r\/[a-z0-9_]+$/i.test(candidate)) {
    subPath = candidate;
  }

  const submitUrl = `https://www.reddit.com/${subPath}/submit`;
  const mediaPath = resolveMediaFilePath(item.media_url);
  const { context, page } = await openPlatformTab(submitUrl, "reddit");
  await page.waitForTimeout(3000);

  const authed = await verifyPlatformCookiesInContext(context, "reddit");
  const pageTitle = (await page.title().catch(() => "")).toLowerCase();
  if (!authed || /\/login/i.test(page.url()) || pageTitle.includes("prove your humanity")) {
    if (!authed) setPlatformSessionConnected("reddit", false);
    return {
      ok: false,
      status: "login_required",
      error:
        "Reddit is not logged in (or requires human verification). Open Connections & Keys -> Connect Reddit and sign in inside Chrome."
    };
  }

  const app = db.apps.find((a) => a.id === item.app_id);
  const titleText = (title || item.title_or_hook || app?.name || "App update").slice(0, 290);
  const rawBody = (bodyText?.trim() || item.body || "").trim();

  const buildPlayMyGameTemplate = (content: string): string => {
    const gameTitle = app?.name || item.app_id || titleText;
    const studio = app?.studio || "Sparkling Apps";
    const iosLink = app?.links?.ios?.trim() || "";
    const androidLink = app?.links?.android?.trim() || "";
    const linkParts: string[] = [];
    if (androidLink) linkParts.push(`Android: ${androidLink}`);
    if (iosLink) linkParts.push(`iOS: ${iosLink}`);
    const urlMatches = content.match(/https?:\/\/[^\s)]+/g) || [];
    const playableLink =
      linkParts.length > 0 ? linkParts.join(" | ") : urlMatches[0] || "See store links in profile";

    const platform =
      iosLink && androidLink
        ? "iOS & Android (Mobile)"
        : iosLink
        ? "iOS (Mobile)"
        : androidLink
        ? "Android (Mobile)"
        : "Mobile";

    const cleanedContent = content
      .replace(/#[a-zA-Z0-9_]+/g, "")
      .replace(/\n{3,}/g, "\n\n")
      .trim();

    let description = cleanedContent;
    const wordCount = description.split(/\s+/).filter(Boolean).length;
    if (wordCount < 100 && app) {
      const points = (app.selling_points || []).filter(Boolean);
      const extraDetails = [
        `${gameTitle} is a ${app.genre || "mobile game"} created by ${studio} for players looking for a focused, rewarding mobile experience.`,
        points.length > 0
          ? `Key features include: ${points.join(". ")}.`
          : "",
        `We designed ${gameTitle} to feel snappy, accessible, and genuinely fun to pick up whether you have a few minutes or a longer session.`,
        `We'd love to hear your honest feedback on gameplay feel, pacing, controls, visuals, and anything you'd like to see improved or added in future updates.`
      ]
        .filter(Boolean)
        .join(" ");
      description = `${description}\n\n${extraDetails}`.trim();
    }

    return [
      `Game Title: ${gameTitle}`,
      "",
      `Playable Link: ${playableLink}`,
      "",
      `Platform: ${platform}`,
      "",
      `Description: ${description}`,
      "",
      `Free to Play Status:`,
      "",
      `[X] Free to play`,
      "",
      `[ ] Demo/Key available`,
      "",
      `[ ] Paid (Allowed only on Tuesdays with [TT] in the title)`,
      "",
      `Involvement: I am one of the developers at ${studio} working on ${gameTitle}.`
    ].join("\n");
  };

  const postBody =
    subPath.toLowerCase() === "r/playmygame"
      ? buildPlayMyGameTemplate(rawBody)
      : rawBody;

  // Attach image/video on modern Reddit (Images & Video tab -> filechooser or dropzone input)
  let mediaAttached = false;
  if (mediaPath && /\.(png|jpe?g|webp|mp4|mov)$/i.test(mediaPath)) {
    const imgTab = page
      .locator(
        '[role="tab"]:has-text("Image"), button:has-text("Images & Video"), button:has-text("Images & video"), a[href*="type=IMAGE"]'
      )
      .first();
    if ((await imgTab.count()) > 0 && (await imgTab.isVisible().catch(() => false))) {
      await imgTab.click().catch(() => {});
      await page.waitForTimeout(1000);
    }

    // Prefer clicking the Upload trigger (#device-upload-button) with filechooser so Reddit's Shadow DOM binds the file
    const uploadBtn = page
      .locator(
        '#device-upload-button, #post-composer_media button:has-text("Upload"), r-post-media-input button:has-text("Upload"), button:has-text("Upload files"), button[aria-label*="Upload" i]'
      )
      .first();
    if ((await uploadBtn.count()) > 0 && (await uploadBtn.isVisible().catch(() => false))) {
      const chooserPromise = page.waitForEvent("filechooser", { timeout: 4000 }).catch(() => null);
      await uploadBtn.click().catch(() => {});
      const chooser = await chooserPromise;
      if (chooser) {
        await chooser.setFiles(mediaPath);
        mediaAttached = true;
      }
    }

    // Fallback: setInputFiles directly on the media dropzone file input (#post-composer_media)
    if (!mediaAttached) {
      const fileInput = page
        .locator(
          '#post-composer_media input[type="file"], r-post-media-input input[type="file"], input[type="file"][accept*="image"], input[type="file"]'
        )
        .last();
      if ((await fileInput.count()) > 0) {
        await fileInput.setInputFiles(mediaPath);
        mediaAttached = true;
      }
    }

    // Wait for Reddit to finish uploading and render preview/remove button
    if (mediaAttached) {
      await page
        .locator(
          'r-post-media-input img, r-post-media-input video, button[aria-label*="Remove" i], button[aria-label*="Delete" i]'
        )
        .first()
        .waitFor({ state: "visible", timeout: 10000 })
        .catch(async () => {
          await page.waitForTimeout(4000);
        });
      await page.waitForTimeout(1000);
    }
  }

  const titleInput = page
    .locator(
      'faceplate-textarea-input[name="title"] textarea, textarea[name="title"], input[name="title"], [placeholder*="Title" i]'
    )
    .first();
  await titleInput.waitFor({ state: "visible", timeout: 12000 });
  await titleInput.click();
  await titleInput.fill(titleText);

  // Reddit's modern shreddit-composer uses Lexical contenteditable where .fill() is ignored by React state.
  // Click/focus and insertText via keyboard so Lexical commits the body content before submitting.
  const bodySelectors = [
    'shreddit-composer[name="body"] div[slot="rte"][contenteditable="true"]',
    'shreddit-composer[name="body"] [contenteditable="true"]',
    'shreddit-composer div[slot="rte"][contenteditable="true"]',
    'shreddit-composer [data-lexical-editor="true"]',
    'shreddit-composer [role="textbox"][contenteditable="true"]',
    'div[slot="rte"][contenteditable="true"]',
    '[data-lexical-editor="true"]',
    '[role="textbox"][contenteditable="true"]',
    'textarea[name="body"]',
    'textarea[name="text"]'
  ];

  let bodyEntered = false;
  for (const sel of bodySelectors) {
    const candidateBody = page.locator(sel).first();
    if ((await candidateBody.count()) > 0 && (await candidateBody.isVisible().catch(() => false))) {
      await candidateBody.scrollIntoViewIfNeeded().catch(() => {});
      await candidateBody.click();
      await page.waitForTimeout(250);
      // Clear any subreddit-inserted template (e.g. r/playmygame "Use this template:...")
      await page.keyboard.press("ControlOrMeta+A").catch(() => {});
      await page.keyboard.press("Backspace").catch(() => {});
      await page.waitForTimeout(150);
      await page.keyboard.insertText(postBody);
      await page.waitForTimeout(450);

      let entered = (
        (await candidateBody.innerText().catch(() => "")) ||
        (await candidateBody.inputValue().catch(() => "")) ||
        ""
      ).trim();
      if (!entered || entered.startsWith("Use this template:")) {
        await candidateBody.click();
        await page.keyboard.press("ControlOrMeta+A").catch(() => {});
        await page.keyboard.press("Backspace").catch(() => {});
        await page.keyboard.type(postBody, { delay: 3 });
        await page.waitForTimeout(400);
        entered = (
          (await candidateBody.innerText().catch(() => "")) ||
          (await candidateBody.inputValue().catch(() => "")) ||
          ""
        ).trim();
      }
      bodyEntered = entered.length > 0 && !entered.startsWith("Use this template:");
      break;
    }
  }

  // Always select required Post Flair BEFORE checking submit button
  let flairApplied = false;
  const flairBtn = page
    .locator(
      '#reddit-post-flair-button, button:has-text("Add flair and tags"), button:has-text("Add flair"), button[aria-label*="flair" i]'
    )
    .first();
  if ((await flairBtn.count()) > 0 && (await flairBtn.isVisible().catch(() => false))) {
    const initialFlairText = ((await flairBtn.innerText().catch(() => "")) || "").toLowerCase();
    if (initialFlairText.includes("add flair")) {
      await flairBtn.scrollIntoViewIfNeeded().catch(() => {});
      await flairBtn.click().catch(() => {});
      await page.waitForTimeout(1000);

      const selectedFlair = await page.evaluate(() => {
        const pickFlair = (): string | false => {
          const radios: HTMLElement[] = [];
          const walk = (root: Document | ShadowRoot) => {
            for (const el of Array.from(root.querySelectorAll('faceplate-radio-input[name="flairId"]'))) {
              radios.push(el as HTMLElement);
            }
            for (const el of Array.from(root.querySelectorAll("*"))) {
              if (el.shadowRoot) walk(el.shadowRoot);
            }
          };
          walk(document);
          if (radios.length === 0) return false;

          const chosen =
            radios.find((r) => /mobile/i.test(r.textContent || "")) ||
            radios.find((r) => /general/i.test(r.textContent || "")) ||
            radios[0];

          const innerInput = (
            chosen.shadowRoot?.querySelector('input[type="radio"]') ||
            chosen.querySelector('input[type="radio"]')
          ) as HTMLInputElement | null;
          const innerLabel = (
            chosen.shadowRoot?.querySelector("label") || chosen.querySelector("label")
          ) as HTMLElement | null;

          if (innerLabel) innerLabel.click();
          else if (innerInput) innerInput.click();
          else chosen.click();

          if (innerInput) {
            innerInput.checked = true;
            innerInput.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
            innerInput.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
          }
          chosen.setAttribute("checked", "");
          chosen.setAttribute("aria-checked", "true");
          chosen.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
          chosen.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
          return (chosen.textContent || "").trim();
        };
        return pickFlair();
      });

      if (selectedFlair) {
        await page.waitForTimeout(600);
        const applyBtn = page
          .locator(
            '#post-flair-modal-apply-button, button:text-is("Add"), [role="dialog"] button:has-text("Apply"), [role="dialog"] button:has-text("Save")'
          )
          .first();
        if ((await applyBtn.count()) > 0 && (await applyBtn.isVisible().catch(() => false))) {
          await applyBtn.click({ force: true }).catch(() => {});
          await page.waitForTimeout(1000);
        }
        const afterFlairText = ((await flairBtn.innerText().catch(() => "")) || "").toLowerCase();
        flairApplied = !afterFlairText.includes("add flair");
      }
    }
  }

  if (autoSubmit) {
    const postBtn = page
      .locator(
        '#inner-post-submit-button, r-post-form-submit-button#submit-post-button button, button#submit-post-button, button[type="submit"]:has-text("Post"), button:text-is("Post")'
      )
      .first();
    await postBtn.waitFor({ state: "visible", timeout: 8000 });

    const isDisabled = await postBtn.isDisabled().catch(() => false);
    if (isDisabled) {
      const reasons: string[] = [];
      if (!bodyEntered) reasons.push("body text not accepted");
      const flairBtnNow = ((await flairBtn.innerText().catch(() => "")) || "").toLowerCase();
      if (flairBtnNow.includes("add flair") && !flairApplied) reasons.push("flair not applied");
      const diag = reasons.length > 0 ? ` (${reasons.join(", ")})` : "";
      return {
        ok: false,
        status: "manual_assist",
        mediaAttached,
        message: `Reddit draft filled, but Post is still disabled${diag}. Complete the highlighted field in the open browser window and click Post.`
      };
    }

    await postBtn.click();
    await page.waitForURL((u) => !u.toString().includes("/submit"), { timeout: 12000 }).catch(
      async () => {
        await page.waitForTimeout(4500);
      }
    );

    if (page.url().includes("/submit")) {
      return {
        ok: false,
        status: "manual_assist",
        mediaAttached,
        message: `Reddit composer stayed on ${page.url()} — verify if subreddit flair is required and click Post.`
      };
    }

    await finishPlatformTab(context, page);
    void syncSessionsFromContext();

    return {
      ok: true,
      status: "auto_posted",
      mediaAttached,
      message: `Published to Reddit (${subPath}).`
    };
  }

  return {
    ok: true,
    status: "draft_ready",
    mediaAttached,
    message: `Reddit draft filled (${subPath}). Review and click Post!`
  };
}
