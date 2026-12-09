"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Download,
  Film,
  Image as ImageIcon,
  Play,
  PlusCircle,
  RefreshCw,
  Sparkles,
  Store,
  Trash2,
  Upload,
  Wand2
} from "lucide-react";
import { KeyWarningBanner } from "@/components/KeyWarningBanner";
import { AppConfig, ClipMeta, IntegrationStatus, MediaAsset } from "@/types/dashboard";

interface StoreAsset {
  id: string;
  source: "playstore" | "appstore" | "custom";
  kind: "icon" | "screenshot" | "reference";
  url: string;
  localUrl: string;
}

interface ShotItem {
  phase: string;
  timing: string;
  lens: string;
  action: string;
  sound?: string;
  transition?: string;
}

interface StoryAnalysis {
  causal_logline?: string;
  character_and_style_lock?: string;
  reference_inventory: {
    characters_and_monsters: string[];
    equipment_and_gear: string[];
    environment: string;
    logo_found: boolean;
  };
  missing_references: string[];
  shots: ShotItem[];
  part1_prompt: string;
  part2_prompt: string;
}

interface ClipsTabProps {
  apps: AppConfig[];
  selectedAppId: string;
  clips: ClipMeta[];
  mediaAssets: MediaAsset[];
  videoStatus: { exists: boolean; size_mb?: number };
  busy: string | null;
  clipLog: string;
  onUploadVideo: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onRunClips: (dryRun: boolean) => void;
  onRefresh: () => Promise<void>;
  onQuickQueueMedia: (
    mediaUrl: string,
    mediaType: "image" | "video",
    title: string
  ) => Promise<void>;
  integrations: IntegrationStatus;
  onOpenSettings: () => void;
  onDeleteMedia: (url: string, name: string) => Promise<void>;
  onClearAllMedia: () => Promise<void>;
  forgeBusy: string | null;
  forgeStatus: string | null;
  forgeProgress: { percent: number; stage: string; detail: string } | null;
  onStartForge: (payload: {
    mode: "image" | "video";
    pipeline?: "cinema-hyperframes" | "app-promo-director" | "hyperframes-motion" | "omni-ffmpeg";
    app_id: string;
    prompt: string;
    aspect: "9:16" | "16:9" | "1:1";
    reference_urls: string[];
    logo_url?: string;
    ios_url: string;
    android_url: string;
    part1_prompt?: string;
    part2_prompt?: string;
    character_and_style_lock?: string;
    shots?: ShotItem[];
  }) => Promise<void>;
}

export function ClipsTab({
  apps,
  selectedAppId,
  clips,
  mediaAssets,
  videoStatus,
  busy,
  clipLog,
  onUploadVideo,
  onRunClips,
  onRefresh,
  onQuickQueueMedia,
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
  const [aspect, setAspect] = useState<"9:16" | "16:9" | "1:1">("9:16");
  const [localForgeBusy, setLocalForgeBusy] = useState<string | null>(null);
  const [localForgeStatus, setLocalForgeStatus] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<StoryAnalysis | null>(null);
  const activeForgeBusy = forgeBusy || localForgeBusy;
  const activeForgeStatus = forgeStatus || localForgeStatus;

  useEffect(() => {
    setIosUrl(activeApp?.links.ios || "");
    setAndroidUrl(activeApp?.links.android || "");
    setAnalysis(null);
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
    setLocalForgeBusy("fetch-store");
    setLocalForgeStatus("Extracting official icons & screenshots from Play Store / App Store...");
    const res = await fetch("/api/store-assets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        app_id: activeApp.id,
        ios_url: iosUrl,
        android_url: androidUrl
      })
    }).then((r) => r.json());
    setLocalForgeBusy(null);
    if (res.ok) {
      const list: StoreAsset[] = res.assets || [];
      setStoreAssets(list);
      setSelectedRefs(list.slice(0, 6).map((a) => a.localUrl));
      setLocalForgeStatus(`Extracted ${list.length} official product images for ${activeApp.name}.`);
    } else {
      setLocalForgeStatus(`Store extract failed: ${res.error || res.errors?.join(", ") || "No assets found"}`);
    }
  }

  async function handleUploadCustomReference(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setLocalForgeBusy("upload-ref");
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

    setLocalForgeBusy(null);
    if (uploaded.length > 0) {
      setStoreAssets((prev) => [...uploaded, ...prev]);
      setSelectedRefs((prev) => [...uploaded.map((u) => u.localUrl), ...prev].slice(0, 6));
      setLocalForgeStatus(
        `Uploaded ${uploaded.length} reference image(s). Click "Step 1: Analyze References" or "Generate 20s AI Video".`
      );
    }
    e.target.value = "";
  }

  function toggleRef(url: string) {
    setSelectedRefs((prev) =>
      prev.includes(url) ? prev.filter((u) => u !== url) : [...prev, url].slice(0, 6)
    );
  }

  async function handleForge(mode: "image" | "video") {
    if (!activeApp?.id) return;
    setLocalForgeStatus(null);
    const logoAsset = storeAssets.find((a) => a.kind === "icon");
    await onStartForge({
      mode,
      app_id: activeApp.id,
      prompt,
      aspect,
      reference_urls: selectedRefs,
      logo_url: logoAsset?.localUrl,
      ios_url: iosUrl,
      android_url: androidUrl,
      part1_prompt: analysis?.part1_prompt,
      part2_prompt: analysis?.part2_prompt,
      character_and_style_lock: analysis?.character_and_style_lock,
      shots: analysis?.shots
    });
  }

  const renderedVideos = mediaAssets.filter((m) => m.type === "video");
  const generatedImages = mediaAssets.filter((m) => m.type === "image");

  return (
    <section className="space-y-6">
      <KeyWarningBanner
        title="GEMINI_API_KEY"
        detail={integrations.details?.gemini}
        onOpenSettings={onOpenSettings}
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-hud text-xl md:text-2xl font-bold tracking-wide text-white uppercase">
            Media Forge // Realistic Promo Image Studio
          </h2>
          <p className="font-telemetry text-xs text-slate-400 mt-1">
            Uses your Play Store, App Store &amp; custom reference images to synthesize photorealistic promotional key art.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {generatedImages.length > 0 && (
            <button
              onClick={() => {
                if (
                  window.confirm(
                    `Clear all forged images & cached store assets for ${
                      activeApp?.name || "this app"
                    }?`
                  )
                ) {
                  onClearAllMedia();
                }
              }}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-200 text-xs font-semibold"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear App Media
            </button>
          )}
        </div>
      </div>

      {/* Step 1: Store Reference Extractor + Custom Reference Upload */}
      <div className="hud-panel rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Store className="w-5 h-5 text-cyan-400" />
            <h3 className="font-hud text-sm font-bold text-white uppercase">
              1. Reference Truth Images ({activeApp?.name || "Select Game"}) — max 6
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-indigo-400/50 text-xs font-semibold text-indigo-200 flex items-center gap-1.5 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              {activeForgeBusy === "upload-ref" ? "Uploading..." : "Upload Custom Reference"}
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
              disabled={activeForgeBusy === "fetch-store"}
              className="px-3.5 py-2 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/60 text-xs font-semibold text-cyan-100 flex items-center gap-2 disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${activeForgeBusy === "fetch-store" ? "animate-spin" : ""}`}
              />
              {activeForgeBusy === "fetch-store" ? "Extracting..." : "Fetch Store Images"}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="font-telemetry text-[10px] text-cyan-300/80 block mb-1 uppercase">
              Google Play Store Link
            </label>
            <input
              value={androidUrl}
              onChange={(e) => setAndroidUrl(e.target.value)}
              placeholder="https://play.google.com/store/apps/details?id=..."
              className="w-full rounded-lg bg-slate-950 border border-cyan-500/25 px-3 py-2 text-xs text-white"
            />
          </div>
          <div>
            <label className="font-telemetry text-[10px] text-cyan-300/80 block mb-1 uppercase">
              Apple App Store Link
            </label>
            <input
              value={iosUrl}
              onChange={(e) => setIosUrl(e.target.value)}
              placeholder="https://apps.apple.com/us/app/..."
              className="w-full rounded-lg bg-slate-950 border border-cyan-500/25 px-3 py-2 text-xs text-white"
            />
          </div>
        </div>

        {storeAssets.length > 0 ? (
          <div>
            <div className="font-telemetry text-[11px] text-slate-400 mb-2">
              Selected as character &amp; world references ({selectedRefs.length}/6):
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
                    <div className="px-1.5 py-0.5 bg-slate-950/90 font-telemetry text-[9px] text-slate-300 flex items-center justify-between">
                      <span>
                        {asset.kind === "icon"
                          ? "LOGO"
                          : asset.source === "custom"
                          ? "USER"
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
          <div className="rounded-lg bg-slate-950/70 border border-cyan-500/15 p-4 text-xs text-slate-400">
            Click <strong className="text-cyan-300">Fetch Store Images</strong> or upload custom reference images above.
          </div>
        )}
      </div>

      {/* Step 2: Realistic Promo Image Generation */}
      <div className="hud-panel rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <ImageIcon className="w-5 h-5 text-cyan-400" />
          <h3 className="font-hud text-sm font-bold text-white uppercase">
            2. Realistic Promo Image Generator
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
          <div className="md:col-span-3">
            <label className="font-telemetry text-[10px] text-cyan-300/80 block mb-1 uppercase">
              Image Scene Brief
            </label>
            <input
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Optional: describe the promotional image scene, or leave blank to synthesize from your selected references"
              className="w-full rounded-lg bg-slate-950 border border-cyan-500/30 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="font-telemetry text-[10px] text-cyan-300/80 block mb-1 uppercase">
              Aspect Ratio
            </label>
            <select
              value={aspect}
              onChange={(e) => setAspect(e.target.value as "9:16" | "16:9" | "1:1")}
              className="w-full rounded-lg bg-slate-950 border border-cyan-500/30 px-3 py-2 text-sm text-white"
            >
              <option value="9:16">9:16 (Stories / Vertical)</option>
              <option value="16:9">16:9 (Feed / Banner)</option>
              <option value="1:1">1:1 (Square Post)</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={() => handleForge("image")}
            disabled={Boolean(activeForgeBusy)}
            className="px-4 py-2 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/60 text-xs font-semibold text-cyan-100 flex items-center gap-2 disabled:opacity-50"
          >
            <ImageIcon className="w-4 h-4 text-cyan-300" />
            {activeForgeBusy === "image" ? "Generating Image..." : "Generate Realistic Promo Image"}
          </button>
        </div>

        {forgeProgress && (
          <div className="rounded-xl bg-slate-950/90 border border-cyan-400/40 p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2 font-telemetry text-xs">
              <span className="text-cyan-300 font-semibold uppercase tracking-wider">
                {forgeProgress.stage}
              </span>
              <span className="text-emerald-300 font-bold">{forgeProgress.percent}%</span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-slate-900 overflow-hidden border border-cyan-500/20">
              <div
                className="h-full bg-gradient-to-r from-cyan-400 via-blue-500 to-emerald-400 transition-all duration-500"
                style={{ width: `${Math.min(100, Math.max(4, forgeProgress.percent))}%` }}
              />
            </div>
            {forgeProgress.detail && (
              <div className="font-telemetry text-[11px] text-slate-300">
                {forgeProgress.detail}
              </div>
            )}
          </div>
        )}

        {activeForgeStatus && (
          <div className="rounded-lg bg-slate-950/80 border border-cyan-500/25 px-3.5 py-2.5 font-telemetry text-xs text-cyan-200">
            {activeForgeStatus}
          </div>
        )}

        {/* Reference Inventory & Missing Image Prompt */}
        {analysis && (
          <div className="space-y-4 pt-2 border-t border-cyan-500/15">
            {analysis.missing_references && analysis.missing_references.length > 0 && (
              <div className="rounded-xl border border-amber-400/60 bg-amber-500/10 p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-amber-200 font-semibold text-sm">
                    <AlertTriangle className="w-4 h-4 text-amber-400" />
                    Missing Reference Images Needed From You
                  </div>
                  <label className="px-3 py-1.5 rounded-lg bg-amber-400 text-slate-950 text-xs font-bold cursor-pointer flex items-center gap-1.5">
                    <Upload className="w-3.5 h-3.5" />
                    Upload Requested Image
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      onChange={handleUploadCustomReference}
                      className="hidden"
                    />
                  </label>
                </div>
                <ul className="list-disc list-inside text-xs text-amber-100/90 space-y-1">
                  {analysis.missing_references.map((m, idx) => (
                    <li key={idx}>{m}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="rounded-lg bg-slate-950/75 border border-cyan-500/15 p-3.5 text-xs space-y-1.5">
              <div className="font-telemetry text-[11px] text-cyan-300 uppercase">
                Reference Inventory &amp; Face/Style Lock (/make-the-film)
              </div>
              {analysis.causal_logline && (
                <div className="text-emerald-200">
                  <strong className="text-white">Storyline Arc:</strong> {analysis.causal_logline}
                </div>
              )}
              {analysis.character_and_style_lock && (
                <div className="text-cyan-200">
                  <strong className="text-white">Face &amp; Style Lock:</strong>{" "}
                  {analysis.character_and_style_lock}
                </div>
              )}
              <div className="text-slate-300">
                <strong className="text-white">Characters &amp; Subjects:</strong>{" "}
                {analysis.reference_inventory.characters_and_monsters.join(" · ") || "Detected"}
              </div>
              <div className="text-slate-300">
                <strong className="text-white">Equipment &amp; Gear:</strong>{" "}
                {analysis.reference_inventory.equipment_and_gear.join(" · ") || "Detected"}
              </div>
              <div className="text-slate-300">
                <strong className="text-white">Environment:</strong>{" "}
                {analysis.reference_inventory.environment}
              </div>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              {analysis.shots.map((s, i) => (
                <div
                  key={`${s.phase}-${i}`}
                  className="rounded-lg bg-slate-950/80 border border-cyan-500/15 p-3 space-y-1"
                >
                  <div className="font-telemetry text-[10px] text-amber-300 uppercase">
                    {s.phase} · {s.timing} · {s.lens}
                  </div>
                  <div className="text-xs text-white leading-snug">{s.action}</div>
                  {s.sound && (
                    <div className="font-telemetry text-[10px] text-slate-400">
                      SFX: {s.sound}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Source Raw Trailer Info */}
      <div className="hud-panel rounded-xl p-4 font-telemetry text-xs text-slate-300 flex flex-wrap items-center justify-between gap-2">
        <span>
          Source raw trailer:{" "}
          {videoStatus.exists
            ? `Ready (${videoStatus.size_mb ?? "?"} MB)`
            : "Optional — use Store-to-Video 20s AI Forge above"}
        </span>
        <span className="text-cyan-400">
          {renderedVideos.length} videos · {generatedImages.length} promo images
        </span>
      </div>

      {clipLog && (
        <pre className="hud-panel rounded-xl p-4 font-telemetry text-xs text-emerald-300 whitespace-pre-wrap max-h-48 overflow-auto">
          {clipLog}
        </pre>
      )}

      {/* Generated Images Gallery */}
      {generatedImages.length > 0 && (
        <div className="space-y-3">
          <h3 className="font-hud text-sm uppercase tracking-wider text-cyan-200">
            Forged Promo Images ({generatedImages.length})
          </h3>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {generatedImages.map((img) => (
              <div key={img.url} className="hud-panel rounded-xl p-3 space-y-2.5">
                <img
                  src={img.url}
                  alt={img.name}
                  className="w-full max-h-60 object-contain rounded-lg bg-black"
                />
                <div className="font-telemetry text-[11px] text-white truncate">{img.name}</div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() =>
                      onQuickQueueMedia(img.url, "image", `${activeApp?.name || "Game"} Promo Art`)
                    }
                    className="flex-1 px-2.5 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/50 text-xs text-cyan-100 flex items-center justify-center gap-1"
                  >
                    <PlusCircle className="w-3.5 h-3.5" />
                    Queue Post
                  </button>
                  <a
                    href={img.url}
                    download={img.name}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-slate-200 flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </a>
                  <button
                    onClick={() => onDeleteMedia(img.url, img.name)}
                    title={`Delete ${img.name}`}
                    className="px-2.5 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-xs text-rose-300 flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Rendered Videos Gallery */}
      <div className="space-y-3">
        <h3 className="font-hud text-sm uppercase tracking-wider text-cyan-200">
          Rendered Promo Videos ({renderedVideos.length})
        </h3>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {renderedVideos.map((vid) => (
            <div key={vid.url} className="hud-panel rounded-xl p-3 space-y-2.5">
              <video src={vid.url} controls className="w-full max-h-64 rounded-lg bg-black" />
              <div className="font-telemetry text-[11px] text-white truncate">{vid.name}</div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() =>
                    onQuickQueueMedia(vid.url, "video", `${activeApp?.name || "Game"} Promo Video`)
                  }
                  className="flex-1 px-2.5 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/50 text-xs text-cyan-100 flex items-center justify-center gap-1"
                >
                  <PlusCircle className="w-3.5 h-3.5" />
                  Queue Post
                </button>
                <a
                  href={vid.url}
                  download={vid.name}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-slate-200 flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" />
                </a>
                <button
                  onClick={() => onDeleteMedia(vid.url, vid.name)}
                  title={`Delete ${vid.name}`}
                  className="px-2.5 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-xs text-rose-300 flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {clips.length > 0 && (
        <div className="space-y-2 pt-2">
          <h3 className="font-hud text-sm uppercase tracking-wider text-slate-300">Manifest Hooks</h3>
          <div className="grid sm:grid-cols-2 gap-3">
            {clips.map((c, idx) => {
              const base = (c.file || "").split(/[/\\]/).pop() || c.id || `clip-${idx}`;
              return (
                <div
                  key={c.id || `clip-${idx}`}
                  className="hud-panel rounded-xl p-4 space-y-1"
                >
                  <div className="font-telemetry text-xs text-amber-400 font-semibold">{c.focus}</div>
                  <div className="text-sm font-semibold text-white">{c.hook}</div>
                  <div className="font-telemetry text-[11px] text-slate-500 truncate">{base}</div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
