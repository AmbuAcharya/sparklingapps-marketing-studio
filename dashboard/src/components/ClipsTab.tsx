"use client";

import { useEffect, useState } from "react";
import {
  Check,
  Download,
  Image as ImageIcon,
  ImagePlus,
  PlusCircle,
  RefreshCw,
  Store,
  Trash2,
  Upload
} from "lucide-react";
import { KeyWarningBanner } from "@/components/KeyWarningBanner";
import { AppConfig, IntegrationStatus, MediaAsset } from "@/types/dashboard";

interface StoreAsset {
  id: string;
  source: "playstore" | "appstore" | "custom";
  kind: "icon" | "screenshot" | "reference";
  url: string;
  localUrl: string;
}

interface ClipsTabProps {
  apps: AppConfig[];
  selectedAppId: string;
  mediaAssets: MediaAsset[];
  onRefresh: () => Promise<void>;
  onQuickQueueMedia: (
    mediaUrl: string,
    mediaType: "image" | "video",
    title: string
  ) => Promise<void>;
  onEditMediaImage: (mediaUrl: string, name: string) => void;
  integrations: IntegrationStatus;
  onOpenSettings: () => void;
  onDeleteMedia: (url: string, name: string) => Promise<void>;
  onClearAllMedia: () => Promise<void>;
  forgeBusy: string | null;
  forgeStatus: string | null;
  forgeProgress: { percent: number; stage: string; detail: string } | null;
  onStartForge: (payload: {
    mode: "image" | "video";
    app_id: string;
    prompt: string;
    aspect: "9:16" | "16:9" | "1:1";
    reference_urls: string[];
    logo_url?: string;
    ios_url: string;
    android_url: string;
  }) => Promise<void>;
}

export function ClipsTab({
  apps,
  selectedAppId,
  mediaAssets,
  onQuickQueueMedia,
  onEditMediaImage,
  integrations,
  onOpenSettings,
  onDeleteMedia,
  onClearAllMedia,
  forgeBusy,
  forgeStatus,
  forgeProgress,
  onStartForge
}: ClipsTabProps) {
  const activeApp =
    apps.find((a) => a.id === selectedAppId) || apps.find((a) => a.status === "active") || apps[0];

  const [iosUrl, setIosUrl] = useState(activeApp?.links.ios || "");
  const [androidUrl, setAndroidUrl] = useState(activeApp?.links.android || "");
  const [storeAssets, setStoreAssets] = useState<StoreAsset[]>([]);
  const [selectedRefs, setSelectedRefs] = useState<string[]>([]);
  const [prompt, setPrompt] = useState("");
  const [aspect, setAspect] = useState<"9:16" | "16:9" | "1:1">("1:1");
  const [localBusy, setLocalBusy] = useState<string | null>(null);
  const [localStatus, setLocalStatus] = useState<string | null>(null);
  const activeBusy = forgeBusy || localBusy;
  const activeStatus = forgeStatus || localStatus;

  useEffect(() => {
    setIosUrl(activeApp?.links.ios || "");
    setAndroidUrl(activeApp?.links.android || "");
    setSelectedRefs([]);
    setStoreAssets([]);
  }, [activeApp?.id, activeApp?.links.ios, activeApp?.links.android]);

  useEffect(() => {
    if (!activeApp?.id) return;
    fetch(`/api/store-assets?app_id=${encodeURIComponent(activeApp.id)}`)
      .then((r) => r.json())
      .then((res) => {
        const list: StoreAsset[] = res.assets || [];
        setStoreAssets(list);
        if (list.length > 0) {
          setSelectedRefs(list.slice(0, 6).map((a) => a.localUrl));
        }
      })
      .catch(() => {});
  }, [activeApp?.id]);

  async function handleFetchStoreAssets() {
    if (!activeApp?.id) return;
    setLocalBusy("fetch-store");
    setLocalStatus("Fetching icons and screenshots from Google Play & App Store...");
    const res = await fetch("/api/store-assets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        app_id: activeApp.id,
        ios_url: iosUrl,
        android_url: androidUrl
      })
    }).then((r) => r.json());
    setLocalBusy(null);
    if (res.ok) {
      const list: StoreAsset[] = res.assets || [];
      setStoreAssets(list);
      setSelectedRefs(list.slice(0, 6).map((a) => a.localUrl));
      const warnText =
        Array.isArray(res.errors) && res.errors.length > 0
          ? ` (Note: ${res.errors.join("; ")})`
          : "";
      setLocalStatus(`Fetched ${list.length} official store assets for ${activeApp.name}.${warnText}`);
    } else {
      setLocalStatus(`Store fetch failed: ${res.error || res.errors?.join(", ") || "No assets found"}`);
    }
  }

  async function handleUploadCustomReference(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setLocalBusy("upload-ref");
    const uploaded: StoreAsset[] = [];

    for (const file of files) {
      const form = new FormData();
      form.append("file", file);
      if (activeApp?.id) form.append("app_id", activeApp.id);
      const res = await fetch("/api/media", { method: "POST", body: form }).then((r) => r.json());
      if (res.ok && res.url) {
        uploaded.push({
          id: res.name,
          source: "custom",
          kind: "reference",
          url: res.url,
          localUrl: res.url
        });
      }
    }

    setLocalBusy(null);
    if (uploaded.length > 0) {
      setStoreAssets((prev) => [...uploaded, ...prev]);
      setSelectedRefs((prev) => [...uploaded.map((u) => u.localUrl), ...prev].slice(0, 6));
      setLocalStatus(`Uploaded ${uploaded.length} reference image(s).`);
    }
    e.target.value = "";
  }

  function toggleRef(url: string) {
    setSelectedRefs((prev) =>
      prev.includes(url) ? prev.filter((u) => u !== url) : [...prev, url].slice(0, 6)
    );
  }

  async function handleGenerateImage() {
    if (!activeApp?.id) return;
    setLocalStatus(null);
    const logoAsset = storeAssets.find((a) => a.kind === "icon");
    await onStartForge({
      mode: "image",
      app_id: activeApp.id,
      prompt,
      aspect,
      reference_urls: selectedRefs,
      logo_url: logoAsset?.localUrl,
      ios_url: iosUrl,
      android_url: androidUrl
    });
  }

  const generatedImages = mediaAssets.filter((m) => m.type === "image");
  const renderedVideos = mediaAssets.filter((m) => m.type === "video");

  return (
    <section className="space-y-6">
      <KeyWarningBanner
        title="GEMINI_API_KEY"
        detail={integrations.details?.gemini}
        onOpenSettings={onOpenSettings}
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl md:text-2xl font-bold text-white">Media Studio</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Fetch official Play Store &amp; App Store screenshots, generate promo images, and edit them before publishing.
          </p>
        </div>

        {generatedImages.length > 0 && (
          <button
            onClick={() => {
              if (
                window.confirm(
                  `Clear all generated images and store cache for ${activeApp?.name || "this app"}?`
                )
              ) {
                onClearAllMedia();
              }
            }}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-300 text-xs font-medium"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear Media
          </button>
        )}
      </div>

      {/* Step 1: Store & Custom Reference Images */}
      <div className="rounded-xl bg-slate-900/75 border border-slate-800 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Store className="w-4 h-4 text-cyan-400" />
            <h3 className="text-sm font-semibold text-white">
              1. Store &amp; Reference Images ({activeApp?.name || "Select App"})
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="px-3 py-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 flex items-center gap-1.5 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              {activeBusy === "upload-ref" ? "Uploading..." : "Upload Image"}
              <input
                type="file"
                accept="image/*"
                multiple
                onChange={handleUploadCustomReference}
                className="hidden"
              />
            </label>
            <button
              onClick={handleFetchStoreAssets}
              disabled={activeBusy === "fetch-store"}
              className="px-3.5 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/60 text-xs font-semibold text-cyan-100 flex items-center gap-1.5 disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${activeBusy === "fetch-store" ? "animate-spin" : ""}`}
              />
              {activeBusy === "fetch-store" ? "Fetching..." : "Fetch Store Assets"}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="text-[11px] text-slate-400 block mb-1">Google Play Store URL</label>
            <input
              value={androidUrl}
              onChange={(e) => setAndroidUrl(e.target.value)}
              placeholder="https://play.google.com/store/apps/details?id=..."
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white"
            />
          </div>
          <div>
            <label className="text-[11px] text-slate-400 block mb-1">Apple App Store URL</label>
            <input
              value={iosUrl}
              onChange={(e) => setIosUrl(e.target.value)}
              placeholder="https://apps.apple.com/us/app/..."
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white"
            />
          </div>
        </div>

        {storeAssets.length > 0 ? (
          <div>
            <div className="text-xs text-slate-400 mb-2">
              Selected references ({selectedRefs.length}/6):
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-7 gap-2.5">
              {storeAssets.map((asset) => {
                const selected = selectedRefs.includes(asset.localUrl);
                return (
                  <button
                    key={asset.id}
                    type="button"
                    onClick={() => toggleRef(asset.localUrl)}
                    className={`relative rounded-lg overflow-hidden border transition-all text-left ${
                      selected
                        ? "border-cyan-400 ring-2 ring-cyan-400/40"
                        : "border-slate-800 opacity-60 hover:opacity-100"
                    }`}
                  >
                    <img
                      src={asset.localUrl}
                      alt={asset.id}
                      className="w-full h-24 object-cover bg-slate-950"
                    />
                    <div className="px-1.5 py-0.5 bg-slate-950/90 text-[10px] text-slate-300 flex items-center justify-between">
                      <span>
                        {asset.kind === "icon"
                          ? "ICON"
                          : asset.source === "custom"
                          ? "UPLOAD"
                          : asset.source === "appstore"
                          ? "iOS"
                          : "PLAY"}
                      </span>
                      {selected && <Check className="w-3 h-3 text-cyan-400" />}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="rounded-lg bg-slate-950/70 border border-slate-800 p-4 text-xs text-slate-400">
            Click <strong className="text-cyan-300">Fetch Store Assets</strong> or upload reference images above.
          </div>
        )}
      </div>

      {/* Step 2: Generate Promo Image */}
      <div className="rounded-xl bg-slate-900/75 border border-slate-800 p-5 space-y-4">
        <div className="flex items-center gap-2">
          <ImageIcon className="w-4 h-4 text-cyan-400" />
          <h3 className="text-sm font-semibold text-white">2. Generate Promo Image</h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
          <div className="md:col-span-3">
            <label className="text-[11px] text-slate-400 block mb-1">Scene Prompt (Optional)</label>
            <input
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Describe the promo image scene, or leave blank to synthesize from selected references"
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="text-[11px] text-slate-400 block mb-1">Aspect Ratio</label>
            <select
              value={aspect}
              onChange={(e) => setAspect(e.target.value as "9:16" | "16:9" | "1:1")}
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white"
            >
              <option value="1:1">1:1 (Square)</option>
              <option value="16:9">16:9 (Landscape)</option>
              <option value="9:16">9:16 (Vertical)</option>
            </select>
          </div>
        </div>

        <button
          onClick={handleGenerateImage}
          disabled={Boolean(activeBusy)}
          className="px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold flex items-center gap-2 disabled:opacity-50"
        >
          <ImageIcon className="w-4 h-4" />
          {activeBusy === "image" ? "Generating Image..." : "Generate Promo Image"}
        </button>

        {forgeProgress && (
          <div className="rounded-lg bg-slate-950 border border-slate-800 p-3 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-cyan-300 font-medium">{forgeProgress.stage}</span>
              <span className="text-emerald-300 font-semibold">{forgeProgress.percent}%</span>
            </div>
            <div className="w-full h-2 rounded-full bg-slate-900 overflow-hidden">
              <div
                className="h-full bg-cyan-400 transition-all duration-300"
                style={{ width: `${Math.min(100, Math.max(4, forgeProgress.percent))}%` }}
              />
            </div>
            {forgeProgress.detail && (
              <div className="text-[11px] text-slate-400">{forgeProgress.detail}</div>
            )}
          </div>
        )}

        {activeStatus && (
          <div className="rounded-lg bg-slate-950 border border-slate-800 px-3.5 py-2.5 text-xs text-cyan-200">
            {activeStatus}
          </div>
        )}
      </div>

      {/* Generated Images Gallery */}
      {generatedImages.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-white">
            Images ({generatedImages.length})
          </h3>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {generatedImages.map((img) => (
              <div key={img.url} className="rounded-xl bg-slate-900/75 border border-slate-800 p-3 space-y-2.5">
                <img
                  src={img.url}
                  alt={img.name}
                  className="w-full max-h-60 object-contain rounded-lg bg-black"
                />
                <div className="text-xs text-slate-300 truncate">{img.name}</div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={() =>
                      onQuickQueueMedia(img.url, "image", `${activeApp?.name || "App"} Promo`)
                    }
                    className="flex-1 px-2.5 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/50 text-xs text-cyan-100 flex items-center justify-center gap-1"
                  >
                    <PlusCircle className="w-3.5 h-3.5" />
                    Use in Post
                  </button>
                  <button
                    onClick={() => onEditMediaImage(img.url, img.name)}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-700 text-xs text-slate-200 flex items-center gap-1"
                  >
                    <ImagePlus className="w-3.5 h-3.5" />
                    Edit
                  </button>
                  <a
                    href={img.url}
                    download={img.name}
                    className="p-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-700 text-slate-200"
                    title="Download"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </a>
                  <button
                    onClick={() => onDeleteMedia(img.url, img.name)}
                    className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-300"
                    title="Delete"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Existing Videos if any */}
      {renderedVideos.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-white">Videos ({renderedVideos.length})</h3>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {renderedVideos.map((vid) => (
              <div key={vid.url} className="rounded-xl bg-slate-900/75 border border-slate-800 p-3 space-y-2.5">
                <video src={vid.url} controls className="w-full max-h-60 rounded-lg bg-black" />
                <div className="text-xs text-slate-300 truncate">{vid.name}</div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() =>
                      onQuickQueueMedia(vid.url, "video", `${activeApp?.name || "App"} Video`)
                    }
                    className="flex-1 px-2.5 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/50 text-xs text-cyan-100 flex items-center justify-center gap-1"
                  >
                    <PlusCircle className="w-3.5 h-3.5" />
                    Use in Post
                  </button>
                  <button
                    onClick={() => onDeleteMedia(vid.url, vid.name)}
                    className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-300"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
