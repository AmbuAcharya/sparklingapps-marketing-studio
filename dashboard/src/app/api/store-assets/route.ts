import fs from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { getUploadsRoot } from "@/lib/paths";
import { readDb } from "@/lib/store";

export interface StoreAssetItem {
  id: string;
  source: "playstore" | "appstore";
  kind: "icon" | "screenshot";
  url: string;
  localUrl: string;
}

function getCacheDir(appId: string) {
  const safe = appId.replace(/[^a-z0-9-_]/gi, "") || "app";
  const dir = path.join(getUploadsRoot(), "store", safe);
  return {
    safe,
    dir,
    makeLocalUrl: (file: string) =>
      `/api/media/file?upload=${encodeURIComponent(`store/${safe}/${file}`)}`
  };
}

async function downloadToLocal(url: string, destPath: string): Promise<boolean> {
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36",
        Accept: "image/avif,image/webp,image/apng,image/png,image/jpeg,*/*;q=0.8"
      },
      cache: "no-store"
    });
    if (!res.ok) return false;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 1024) return false;
    fs.writeFileSync(destPath, buf);
    return true;
  } catch {
    return false;
  }
}

function normalizePlayStoreUrl(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    if (!u.searchParams.has("hl")) u.searchParams.set("hl", "en");
    if (!u.searchParams.has("gl")) u.searchParams.set("gl", "us");
    return u.toString();
  } catch {
    return rawUrl;
  }
}

function stripGoogleImageParams(imgUrl: string): string {
  const eqIdx = imgUrl.indexOf("=");
  return eqIdx > 0 ? imgUrl.slice(0, eqIdx) : imgUrl;
}

function extractPlayStoreImages(html: string): { iconUrl: string | null; screenshotUrls: string[] } {
  let iconUrl: string | null = null;
  const screenshotUrls: string[] = [];
  const seen = new Set<string>();

  const imgTags = html.match(/<img\b[^>]*>/gi) || [];

  for (const tag of imgTags) {
    const srcMatch =
      tag.match(/\bsrcset="([^"]+)"/i) ||
      tag.match(/\bdata-src="([^"]+)"/i) ||
      tag.match(/\bsrc="([^"]+)"/i);
    if (!srcMatch) continue;
    const rawCandidate = srcMatch[1].split(",")[0].trim().split(" ")[0].trim();
    if (!rawCandidate.includes("play-lh.googleusercontent.com")) continue;

    const base = stripGoogleImageParams(rawCandidate);
    const altMatch = tag.match(/\balt="([^"]*)"/i);
    const alt = (altMatch?.[1] || "").toLowerCase();

    if (!iconUrl && alt.includes("icon")) {
      iconUrl = `${base}=s512`;
      seen.add(base);
      continue;
    }

    if (
      alt.includes("screenshot") ||
      tag.includes("B5GQxf") ||
      tag.includes("data-screenshot-index")
    ) {
      if (!seen.has(base)) {
        seen.add(base);
        screenshotUrls.push(`${base}=s2048`);
      }
    }
  }

  // Fallback to og:image for icon if alt="Icon image" wasn't found
  if (!iconUrl) {
    const ogMatch =
      html.match(/property="og:image"[^>]*content="([^"]+)"/i) ||
      html.match(/content="([^"]+)"[^>]*property="og:image"/i);
    if (ogMatch?.[1]?.includes("play-lh.googleusercontent.com")) {
      const base = stripGoogleImageParams(ogMatch[1]);
      iconUrl = `${base}=s512`;
      seen.add(base);
    }
  }

  // Regex fallback supporting nested paths like /pcsb/... if screenshot img tags changed
  if (screenshotUrls.length === 0) {
    const matches = Array.from(
      html.matchAll(
        /https:\/\/play-lh\.googleusercontent\.com\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+(?:=[^"'\s<>)]*)?/g
      )
    ).map((m) => m[0]);

    for (const m of matches) {
      if (/=s(16|20|24|32|38|48|76|96)|=w(48|96)-|-br30/.test(m)) continue;
      const base = stripGoogleImageParams(m);
      if (seen.has(base)) continue;
      seen.add(base);
      if (!iconUrl) {
        iconUrl = `${base}=s512`;
      } else {
        screenshotUrls.push(`${base}=s2048`);
      }
      if (screenshotUrls.length >= 8) break;
    }
  }

  return { iconUrl, screenshotUrls: screenshotUrls.slice(0, 8) };
}

export async function GET(req: NextRequest) {
  const appId = req.nextUrl.searchParams.get("app_id") || "demon-dungeon";
  const { dir, makeLocalUrl } = getCacheDir(appId);
  if (!fs.existsSync(dir)) {
    return NextResponse.json({ assets: [] });
  }
  const files = fs
    .readdirSync(dir)
    .filter((f) => /\.(png|jpe?g|webp)$/i.test(f))
    .map((f) => ({
      id: f,
      source: f.startsWith("ios") ? ("appstore" as const) : ("playstore" as const),
      kind: f.includes("icon") ? ("icon" as const) : ("screenshot" as const),
      url: makeLocalUrl(f),
      localUrl: makeLocalUrl(f)
    }));

  return NextResponse.json({ assets: files });
}

export async function POST(req: NextRequest) {
  const body = (await req.json()) as {
    app_id?: string;
    ios_url?: string;
    android_url?: string;
  };

  const appId = body.app_id || "demon-dungeon";
  const db = readDb();
  const app = db.apps.find((a) => a.id === appId);

  const iosUrl =
    body.ios_url !== undefined ? body.ios_url.trim() : app?.links.ios?.trim() || "";
  const androidUrl =
    body.android_url !== undefined ? body.android_url.trim() : app?.links.android?.trim() || "";

  if (!iosUrl && !androidUrl) {
    return NextResponse.json(
      { error: "No Play Store or App Store URL configured for this game." },
      { status: 400 }
    );
  }

  const { dir, makeLocalUrl } = getCacheDir(appId);
  fs.mkdirSync(dir, { recursive: true });

  const collected: StoreAssetItem[] = [];
  const errors: string[] = [];

  // 1. Apple App Store via official public iTunes Lookup API
  if (iosUrl) {
    const idMatch = iosUrl.match(/id(\d+)/i);
    if (idMatch?.[1]) {
      try {
        const lookupRes = await fetch(
          `https://itunes.apple.com/lookup?id=${encodeURIComponent(idMatch[1])}&country=us`,
          { cache: "no-store" }
        );
        if (lookupRes.ok) {
          const json = await lookupRes.json();
          const info = json?.results?.[0];
          if (info) {
            if (info.artworkUrl512 || info.artworkUrl100) {
              const iconUrl = String(info.artworkUrl512 || info.artworkUrl100);
              const file = "ios-icon.jpg";
              if (await downloadToLocal(iconUrl, path.join(dir, file))) {
                collected.push({
                  id: file,
                  source: "appstore",
                  kind: "icon",
                  url: iconUrl,
                  localUrl: makeLocalUrl(file)
                });
              }
            }
            const shots: string[] = [
              ...(Array.isArray(info.screenshotUrls) ? info.screenshotUrls : []),
              ...(Array.isArray(info.ipadScreenshotUrls) ? info.ipadScreenshotUrls : [])
            ].slice(0, 8);
            for (let i = 0; i < shots.length; i++) {
              const file = `ios-shot-${i + 1}.jpg`;
              if (await downloadToLocal(shots[i], path.join(dir, file))) {
                collected.push({
                  id: file,
                  source: "appstore",
                  kind: "screenshot",
                  url: shots[i],
                  localUrl: makeLocalUrl(file)
                });
              }
            }
          }
        }
      } catch (err) {
        errors.push(`App Store fetch error: ${err instanceof Error ? err.message : "unknown"}`);
      }
    }
  }

  // 2. Google Play Store HTML extraction (supports /pcsb/... paths & developer pages)
  if (androidUrl) {
    try {
      let targetPlayUrl = normalizePlayStoreUrl(androidUrl);
      const headers = {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36",
        "Accept-Language": "en-US,en;q=0.9"
      };

      let playRes = await fetch(targetPlayUrl, { headers, cache: "no-store" });
      let html = playRes.ok ? await playRes.text() : "";

      // If a Play Store developer URL or 404 was encountered, search Google Play by app name to find the details page
      if (
        !playRes.ok ||
        targetPlayUrl.includes("/store/apps/developer") ||
        targetPlayUrl.includes("/store/apps/dev?")
      ) {
        const searchQuery = encodeURIComponent(`${app?.name || appId} ${app?.studio || ""}`.trim());
        const searchUrl = `https://play.google.com/store/search?q=${searchQuery}&c=apps&hl=en&gl=us`;
        const searchRes = await fetch(searchUrl, { headers, cache: "no-store" });
        if (searchRes.ok) {
          const searchHtml = await searchRes.text();
          const detailLinks = Array.from(
            searchHtml.matchAll(/\/store\/apps\/details\?id=[a-zA-Z0-9._-]+/g)
          ).map((m) => `https://play.google.com${m[0]}`);
          const appSlug = (app?.name || appId).toLowerCase().replace(/[^a-z0-9]/g, "");
          const preferred =
            detailLinks.find((l) => l.toLowerCase().replace(/[^a-z0-9]/g, "").includes(appSlug)) ||
            detailLinks[0];
          if (preferred) {
            targetPlayUrl = normalizePlayStoreUrl(preferred);
            playRes = await fetch(targetPlayUrl, { headers, cache: "no-store" });
            html = playRes.ok ? await playRes.text() : "";
          }
        }
      }

      if (playRes.ok && html) {
        const { iconUrl, screenshotUrls } = extractPlayStoreImages(html);

        if (iconUrl && (await downloadToLocal(iconUrl, path.join(dir, "play-icon.png")))) {
          collected.push({
            id: "play-icon.png",
            source: "playstore",
            kind: "icon",
            url: iconUrl,
            localUrl: makeLocalUrl("play-icon.png")
          });
        }

        for (let i = 0; i < screenshotUrls.length; i++) {
          const file = `play-shot-${i + 1}.png`;
          if (await downloadToLocal(screenshotUrls[i], path.join(dir, file))) {
            collected.push({
              id: file,
              source: "playstore",
              kind: "screenshot",
              url: screenshotUrls[i],
              localUrl: makeLocalUrl(file)
            });
          }
        }

        if (!iconUrl && screenshotUrls.length === 0) {
          errors.push("No Play Store icon or screenshots were found on the provided URL.");
        }
      } else {
        errors.push(`Play Store returned HTTP ${playRes.status}`);
      }
    } catch (err) {
      errors.push(`Play Store fetch error: ${err instanceof Error ? err.message : "unknown"}`);
    }
  }

  return NextResponse.json({
    ok: collected.length > 0,
    count: collected.length,
    assets: collected,
    errors
  });
}
