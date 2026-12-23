export interface StoreListingDetails {
  source: "playstore" | "appstore";
  url: string;
  title?: string;
  developer?: string;
  genre?: string;
  price?: string;
  rating?: string;
  ratingCount?: string;
  version?: string;
  description?: string;
  releaseNotes?: string;
}

function stripHtml(raw: string): string {
  return raw
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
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

export async function fetchAppStoreDetails(iosUrl: string): Promise<StoreListingDetails | null> {
  const idMatch = iosUrl.match(/id(\d+)/i);
  if (!idMatch?.[1]) return null;
  try {
    const res = await fetch(
      `https://itunes.apple.com/lookup?id=${encodeURIComponent(idMatch[1])}&country=us`,
      { cache: "no-store" }
    );
    if (!res.ok) return null;
    const json = await res.json();
    const info = json?.results?.[0];
    if (!info) return null;

    return {
      source: "appstore",
      url: iosUrl,
      title: info.trackName ? String(info.trackName) : undefined,
      developer: info.sellerName || info.artistName ? String(info.sellerName || info.artistName) : undefined,
      genre: Array.isArray(info.genres) && info.genres.length
        ? info.genres.join(", ")
        : info.primaryGenreName
        ? String(info.primaryGenreName)
        : undefined,
      price: info.formattedPrice ? String(info.formattedPrice) : undefined,
      rating: info.averageUserRating ? Number(info.averageUserRating).toFixed(1) : undefined,
      ratingCount: info.userRatingCount ? String(info.userRatingCount) : undefined,
      version: info.version ? String(info.version) : undefined,
      description: info.description ? String(info.description).trim().slice(0, 3000) : undefined,
      releaseNotes: info.releaseNotes ? String(info.releaseNotes).trim().slice(0, 800) : undefined
    };
  } catch {
    return null;
  }
}

export async function fetchPlayStoreDetails(
  androidUrl: string,
  appNameHint?: string,
  studioHint?: string
): Promise<StoreListingDetails | null> {
  try {
    const headers = {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36",
      "Accept-Language": "en-US,en;q=0.9"
    };

    let targetUrl = normalizePlayStoreUrl(androidUrl);
    let res = await fetch(targetUrl, { headers, cache: "no-store" });
    let html = res.ok ? await res.text() : "";

    if (
      !res.ok ||
      targetUrl.includes("/store/apps/developer") ||
      targetUrl.includes("/store/apps/dev?")
    ) {
      const q = encodeURIComponent(`${appNameHint || ""} ${studioHint || ""}`.trim());
      if (q) {
        const searchRes = await fetch(
          `https://play.google.com/store/search?q=${q}&c=apps&hl=en&gl=us`,
          { headers, cache: "no-store" }
        );
        if (searchRes.ok) {
          const searchHtml = await searchRes.text();
          const detailLinks = Array.from(
            searchHtml.matchAll(/\/store\/apps\/details\?id=[a-zA-Z0-9._-]+/g)
          ).map((m) => `https://play.google.com${m[0]}`);
          const slug = (appNameHint || "").toLowerCase().replace(/[^a-z0-9]/g, "");
          const preferred =
            (slug && detailLinks.find((l) => l.toLowerCase().replace(/[^a-z0-9]/g, "").includes(slug))) ||
            detailLinks[0];
          if (preferred) {
            targetUrl = normalizePlayStoreUrl(preferred);
            res = await fetch(targetUrl, { headers, cache: "no-store" });
            html = res.ok ? await res.text() : "";
          }
        }
      }
    }

    if (!res.ok || !html) return null;

    let title: string | undefined;
    let developer: string | undefined;
    let genre: string | undefined;
    let price: string | undefined;
    let rating: string | undefined;
    let ratingCount: string | undefined;
    let description: string | undefined;

    // 1. Parse JSON-LD structured metadata (most reliable source on Google Play)
    const jsonLdMatches = Array.from(
      html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)
    );
    for (const m of jsonLdMatches) {
      try {
        const data = JSON.parse(m[1]) as {
          name?: string;
          description?: string;
          applicationCategory?: string;
          author?: { name?: string };
          aggregateRating?: { ratingValue?: string | number; ratingCount?: string | number };
          offers?: Array<{ price?: string | number; priceCurrency?: string }> | { price?: string | number };
        };
        if (data?.name && !title) title = String(data.name);
        if (data?.description && !description) description = stripHtml(String(data.description));
        if (data?.applicationCategory && !genre) genre = String(data.applicationCategory);
        if (data?.author?.name && !developer) developer = String(data.author.name);
        if (data?.aggregateRating?.ratingValue && !rating) {
          rating = Number(data.aggregateRating.ratingValue).toFixed(1);
        }
        if (data?.aggregateRating?.ratingCount && !ratingCount) {
          ratingCount = String(data.aggregateRating.ratingCount);
        }
        const offer = Array.isArray(data?.offers) ? data.offers[0] : data?.offers;
        if (offer && offer.price !== undefined && !price) {
          price = Number(offer.price) === 0 ? "Free" : `${offer.price}`;
        }
      } catch {
        // ignore malformed JSON-LD block
      }
    }

    // 2. Extract full About / Description section from HTML if present
    const fullDescMatch =
      html.match(/data-g-id="description"[^>]*>([\s\S]*?)<\/div>/i) ||
      html.match(/itemprop="description"[^>]*>([\s\S]*?)<\/div>/i);
    if (fullDescMatch?.[1]) {
      const cleaned = stripHtml(fullDescMatch[1]);
      if (cleaned.length > (description?.length || 0)) {
        description = cleaned;
      }
    }

    // 3. Fallback meta tags
    if (!title) {
      const ogTitle =
        html.match(/property="og:title"[^>]*content="([^"]+)"/i) ||
        html.match(/content="([^"]+)"[^>]*property="og:title"/i);
      if (ogTitle?.[1]) title = stripHtml(ogTitle[1]).replace(/\s*-\s*Apps on Google Play$/i, "");
    }
    if (!description) {
      const metaDesc =
        html.match(/name="description"[^>]*content="([^"]+)"/i) ||
        html.match(/content="([^"]+)"[^>]*name="description"/i);
      if (metaDesc?.[1]) description = stripHtml(metaDesc[1]);
    }

    return {
      source: "playstore",
      url: targetUrl,
      title,
      developer,
      genre,
      price,
      rating,
      ratingCount,
      description: description?.slice(0, 3000)
    };
  } catch {
    return null;
  }
}

export async function fetchAllStoreDetails(opts: {
  iosUrl?: string;
  androidUrl?: string;
  appName?: string;
  studio?: string;
}): Promise<{ listings: StoreListingDetails[]; summaryText: string }> {
  const tasks: Array<Promise<StoreListingDetails | null>> = [];
  if (opts.androidUrl?.trim()) {
    tasks.push(fetchPlayStoreDetails(opts.androidUrl.trim(), opts.appName, opts.studio));
  }
  if (opts.iosUrl?.trim()) {
    tasks.push(fetchAppStoreDetails(opts.iosUrl.trim()));
  }

  const results = await Promise.all(tasks);
  const listings = results.filter((x): x is StoreListingDetails => Boolean(x));

  const sections = listings.map((l) => {
    const label = l.source === "playstore" ? "GOOGLE PLAY STORE LISTING" : "APPLE APP STORE LISTING";
    const lines = [
      `=== ${label} ===`,
      l.title ? `Title: ${l.title}` : "",
      l.developer ? `Developer: ${l.developer}` : "",
      l.genre ? `Genre: ${l.genre}` : "",
      l.price ? `Price: ${l.price}` : "",
      l.rating ? `Rating: ${l.rating}${l.ratingCount ? ` (${l.ratingCount} ratings)` : ""}` : "",
      l.version ? `Version: ${l.version}` : "",
      l.description ? `Description:\n${l.description}` : "",
      l.releaseNotes ? `What's New / Recent Update:\n${l.releaseNotes}` : ""
    ].filter(Boolean);
    return lines.join("\n");
  });

  return { listings, summaryText: sections.join("\n\n") };
}
