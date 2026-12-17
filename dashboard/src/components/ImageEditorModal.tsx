"use client";

import { useEffect, useRef, useState } from "react";
import {
  FlipHorizontal,
  RotateCw,
  Save,
  Sparkles,
  Undo2,
  X
} from "lucide-react";

interface ImageEditorModalProps {
  imageUrl: string;
  imageName?: string;
  appId: string;
  canAiEdit?: boolean;
  onClose: () => void;
  onSaved: (newUrl: string, newName: string) => Promise<void> | void;
}

type AspectPreset = "original" | "1:1" | "4:5" | "16:9" | "9:16";
type FitMode = "cover" | "contain";

export function ImageEditorModal({
  imageUrl,
  imageName,
  appId,
  canAiEdit = true,
  onClose,
  onSaved
}: ImageEditorModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [sourceUrl, setSourceUrl] = useState(imageUrl);
  const [loadedImg, setLoadedImg] = useState<HTMLImageElement | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [aspect, setAspect] = useState<AspectPreset>("original");
  const [fitMode, setFitMode] = useState<FitMode>("cover");
  const [rotation, setRotation] = useState<number>(0);
  const [flipH, setFlipH] = useState(false);

  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [saturation, setSaturation] = useState(100);

  const [overlayText, setOverlayText] = useState("");
  const [textPos, setTextPos] = useState<"top" | "center" | "bottom">("bottom");
  const [textColor, setTextColor] = useState("#ffffff");
  const [textBackdrop, setTextBackdrop] = useState(true);
  const [fontSize, setFontSize] = useState(44);

  const [aiPrompt, setAiPrompt] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setSourceUrl(imageUrl);
  }, [imageUrl]);

  useEffect(() => {
    setLoadError(null);
    const img = new window.Image();
    img.crossOrigin = "anonymous";
    img.onload = () => setLoadedImg(img);
    img.onerror = () => setLoadError("Could not load image for editing.");
    img.src = sourceUrl;
  }, [sourceUrl]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !loadedImg) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const quarterTurns = ((rotation % 360) + 360) % 360;
    const swapped = quarterTurns === 90 || quarterTurns === 270;
    const srcW = swapped ? loadedImg.naturalHeight : loadedImg.naturalWidth;
    const srcH = swapped ? loadedImg.naturalWidth : loadedImg.naturalHeight;

    let outW = srcW;
    let outH = srcH;
    if (aspect === "1:1") {
      outW = 1080;
      outH = 1080;
    } else if (aspect === "4:5") {
      outW = 1080;
      outH = 1350;
    } else if (aspect === "16:9") {
      outW = 1280;
      outH = 720;
    } else if (aspect === "9:16") {
      outW = 1080;
      outH = 1920;
    } else {
      const maxDim = 1400;
      if (outW > maxDim || outH > maxDim) {
        const s = maxDim / Math.max(outW, outH);
        outW = Math.round(outW * s);
        outH = Math.round(outH * s);
      }
    }

    canvas.width = outW;
    canvas.height = outH;

    ctx.fillStyle = "#090d16";
    ctx.fillRect(0, 0, outW, outH);

    const scale =
      fitMode === "contain"
        ? Math.min(outW / srcW, outH / srcH)
        : Math.max(outW / srcW, outH / srcH);
    const drawW = loadedImg.naturalWidth * scale;
    const drawH = loadedImg.naturalHeight * scale;

    ctx.save();
    ctx.filter = `brightness(${brightness}%) contrast(${contrast}%) saturate(${saturation}%)`;
    ctx.translate(outW / 2, outH / 2);
    ctx.rotate((quarterTurns * Math.PI) / 180);
    if (flipH) ctx.scale(-1, 1);
    ctx.drawImage(loadedImg, -drawW / 2, -drawH / 2, drawW, drawH);
    ctx.restore();

    const cleanText = overlayText.trim();
    if (cleanText) {
      ctx.save();
      const scaledFont = Math.round((fontSize / 1080) * Math.min(outW, outH));
      ctx.font = `700 ${Math.max(18, scaledFont)}px system-ui, -apple-system, Segoe UI, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      const maxWidth = outW * 0.84;
      const words = cleanText.split(/\s+/);
      const lines: string[] = [];
      let line = "";
      for (const word of words) {
        const test = line ? `${line} ${word}` : word;
        if (ctx.measureText(test).width > maxWidth && line) {
          lines.push(line);
          line = word;
        } else {
          line = test;
        }
      }
      if (line) lines.push(line);

      const lineHeight = Math.round(Math.max(18, scaledFont) * 1.28);
      const blockH = lines.length * lineHeight + 24;
      const blockW =
        Math.min(
          outW * 0.92,
          Math.max(...lines.map((l) => ctx.measureText(l).width)) + 48
        );

      const centerY =
        textPos === "top"
          ? blockH / 2 + outH * 0.06
          : textPos === "center"
          ? outH / 2
          : outH - blockH / 2 - outH * 0.06;

      if (textBackdrop) {
        ctx.fillStyle = "rgba(9, 13, 22, 0.72)";
        const rx = outW / 2 - blockW / 2;
        const ry = centerY - blockH / 2;
        ctx.beginPath();
        ctx.roundRect(rx, ry, blockW, blockH, 16);
        ctx.fill();
      }

      ctx.fillStyle = textColor;
      ctx.shadowColor = "rgba(0,0,0,0.65)";
      ctx.shadowBlur = 8;
      const startY = centerY - ((lines.length - 1) * lineHeight) / 2;
      lines.forEach((l, i) => {
        ctx.fillText(l, outW / 2, startY + i * lineHeight);
      });
      ctx.restore();
    }
  }, [
    loadedImg,
    aspect,
    fitMode,
    rotation,
    flipH,
    brightness,
    contrast,
    saturation,
    overlayText,
    textPos,
    textColor,
    textBackdrop,
    fontSize
  ]);

  function handleReset() {
    setAspect("original");
    setFitMode("cover");
    setRotation(0);
    setFlipH(false);
    setBrightness(100);
    setContrast(100);
    setSaturation(100);
    setOverlayText("");
    setTextPos("bottom");
    setTextColor("#ffffff");
    setTextBackdrop(true);
    setFontSize(44);
  }

  async function handleAiEdit() {
    if (!aiPrompt.trim() || aiBusy) return;
    setAiBusy(true);
    setAiError(null);
    try {
      const apiAspect = aspect === "16:9" ? "16:9" : aspect === "9:16" ? "9:16" : "1:1";
      const start = await fetch("/api/media-forge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "image",
          app_id: appId,
          prompt: `Edit the attached promotional image with this change while keeping core characters/branding recognizable: ${aiPrompt.trim()}`,
          aspect: apiAspect,
          reference_urls: [sourceUrl]
        })
      }).then((r) => r.json());

      if (!start.ok || !start.jobId) {
        setAiError(start.error || "Could not start AI image edit.");
        setAiBusy(false);
        return;
      }

      while (true) {
        await new Promise((r) => setTimeout(r, 1200));
        const poll = await fetch(`/api/media-forge?jobId=${encodeURIComponent(start.jobId)}`, {
          cache: "no-store"
        }).then((r) => r.json());
        if (!poll.ok || !poll.job) {
          setAiError("Lost AI edit job status.");
          break;
        }
        if (poll.job.done) {
          if (poll.job.error) {
            setAiError(poll.job.error);
          } else if (poll.job.result?.media_url) {
            setSourceUrl(poll.job.result.media_url);
            setAiPrompt("");
          }
          break;
        }
      }
    } catch (err) {
      setAiError(err instanceof Error ? err.message : "AI edit failed");
    } finally {
      setAiBusy(false);
    }
  }

  async function handleSave() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setSaving(true);
    try {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), "image/png", 0.95)
      );
      if (!blob) {
        setLoadError("Could not export edited image.");
        setSaving(false);
        return;
      }
      const base = (imageName || "promo-image").replace(/\.[^.]+$/, "");
      const file = new File([blob], `${base}-edited.png`, { type: "image/png" });
      const form = new FormData();
      form.append("file", file);
      form.append("app_id", appId);

      const uploadRes = await fetch("/api/media", { method: "POST", body: form }).then((r) =>
        r.json()
      );
      if (!uploadRes.ok || !uploadRes.url) {
        setLoadError(uploadRes.error || "Failed to save edited image.");
        setSaving(false);
        return;
      }
      await onSaved(uploadRes.url, uploadRes.name);
      onClose();
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Failed to save image");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-5xl rounded-2xl bg-slate-950 border border-cyan-500/35 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-white">Edit Post Image</h3>
            <p className="text-xs text-slate-400">
              Crop aspect ratio, adjust colors, add a headline overlay, or refine with Gemini AI.
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 p-5 overflow-y-auto">
          {/* Canvas Preview */}
          <div className="lg:col-span-7 flex flex-col items-center justify-center bg-black/70 rounded-xl border border-slate-800 p-4 min-h-[320px]">
            {loadError ? (
              <div className="text-sm text-rose-300">{loadError}</div>
            ) : (
              <canvas
                ref={canvasRef}
                className="max-w-full max-h-[58vh] object-contain rounded-lg shadow-lg"
              />
            )}
          </div>

          {/* Controls */}
          <div className="lg:col-span-5 space-y-4 text-xs">
            {/* Crop & Transform */}
            <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-3.5 space-y-3">
              <div className="font-semibold text-slate-200 uppercase tracking-wider text-[11px]">
                Crop &amp; Transform
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(["original", "1:1", "4:5", "16:9", "9:16"] as AspectPreset[]).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setAspect(preset)}
                    className={`px-2.5 py-1 rounded-md border transition ${
                      aspect === preset
                        ? "bg-cyan-500/25 border-cyan-400 text-cyan-100 font-semibold"
                        : "bg-slate-950 border-slate-800 text-slate-400 hover:text-white"
                    }`}
                  >
                    {preset === "original" ? "Original" : preset === "4:5" ? "4:5 (IG)" : preset}
                  </button>
                ))}
              </div>
              {aspect !== "original" && (
                <div className="flex items-center gap-2">
                  <span className="text-slate-400">Framing:</span>
                  {(["cover", "contain"] as FitMode[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setFitMode(m)}
                      className={`px-2.5 py-1 rounded border ${
                        fitMode === m
                          ? "bg-cyan-500/20 border-cyan-400 text-cyan-100"
                          : "bg-slate-950 border-slate-800 text-slate-400"
                      }`}
                    >
                      {m === "cover" ? "Fill Frame" : "Fit Whole Image"}
                    </button>
                  ))}
                </div>
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setRotation((r) => (r + 90) % 360)}
                  className="px-3 py-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-700 text-slate-200 flex items-center gap-1.5"
                >
                  <RotateCw className="w-3.5 h-3.5" /> Rotate 90°
                </button>
                <button
                  type="button"
                  onClick={() => setFlipH((f) => !f)}
                  className="px-3 py-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-700 text-slate-200 flex items-center gap-1.5"
                >
                  <FlipHorizontal className="w-3.5 h-3.5" /> Flip
                </button>
                <button
                  type="button"
                  onClick={handleReset}
                  className="ml-auto px-2.5 py-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-400 flex items-center gap-1"
                >
                  <Undo2 className="w-3.5 h-3.5" /> Reset
                </button>
              </div>
            </div>

            {/* Color Adjustments */}
            <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-3.5 space-y-2.5">
              <div className="font-semibold text-slate-200 uppercase tracking-wider text-[11px]">
                Light &amp; Color
              </div>
              <label className="flex items-center justify-between gap-3 text-slate-300">
                <span>Brightness ({brightness}%)</span>
                <input
                  type="range"
                  min={50}
                  max={150}
                  value={brightness}
                  onChange={(e) => setBrightness(Number(e.target.value))}
                  className="w-36 accent-cyan-400"
                />
              </label>
              <label className="flex items-center justify-between gap-3 text-slate-300">
                <span>Contrast ({contrast}%)</span>
                <input
                  type="range"
                  min={50}
                  max={150}
                  value={contrast}
                  onChange={(e) => setContrast(Number(e.target.value))}
                  className="w-36 accent-cyan-400"
                />
              </label>
              <label className="flex items-center justify-between gap-3 text-slate-300">
                <span>Saturation ({saturation}%)</span>
                <input
                  type="range"
                  min={0}
                  max={200}
                  value={saturation}
                  onChange={(e) => setSaturation(Number(e.target.value))}
                  className="w-36 accent-cyan-400"
                />
              </label>
            </div>

            {/* Text Overlay */}
            <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-3.5 space-y-2.5">
              <div className="font-semibold text-slate-200 uppercase tracking-wider text-[11px]">
                Headline Overlay
              </div>
              <input
                value={overlayText}
                onChange={(e) => setOverlayText(e.target.value)}
                placeholder="Optional caption or promo text on image..."
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-1.5 text-xs text-white"
              />
              {overlayText.trim() && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {(["top", "center", "bottom"] as const).map((pos) => (
                    <button
                      key={pos}
                      type="button"
                      onClick={() => setTextPos(pos)}
                      className={`px-2 py-1 rounded border capitalize ${
                        textPos === pos
                          ? "bg-cyan-500/20 border-cyan-400 text-cyan-100"
                          : "bg-slate-950 border-slate-800 text-slate-400"
                      }`}
                    >
                      {pos}
                    </button>
                  ))}
                  <input
                    type="color"
                    value={textColor}
                    onChange={(e) => setTextColor(e.target.value)}
                    title="Text Color"
                    className="h-6 w-8 rounded bg-transparent border border-slate-700 cursor-pointer"
                  />
                  <label className="flex items-center gap-1 text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={textBackdrop}
                      onChange={(e) => setTextBackdrop(e.target.checked)}
                    />
                    Backdrop
                  </label>
                  <input
                    type="range"
                    min={24}
                    max={80}
                    value={fontSize}
                    onChange={(e) => setFontSize(Number(e.target.value))}
                    title="Text Size"
                    className="w-20 accent-cyan-400"
                  />
                </div>
              )}
            </div>

            {/* Optional Gemini AI Edit */}
            {canAiEdit && (
              <div className="rounded-xl bg-slate-900/70 border border-cyan-500/25 p-3.5 space-y-2">
                <div className="font-semibold text-cyan-200 uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
                  AI Image Edit (Gemini)
                </div>
                <div className="flex gap-2">
                  <input
                    value={aiPrompt}
                    onChange={(e) => setAiPrompt(e.target.value)}
                    placeholder="e.g. brighter sunset lighting, add ember sparks..."
                    className="flex-1 rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={handleAiEdit}
                    disabled={aiBusy || !aiPrompt.trim()}
                    className="px-3 py-1.5 rounded-lg bg-cyan-500/25 hover:bg-cyan-500/35 border border-cyan-400/50 text-cyan-100 font-semibold disabled:opacity-40"
                  >
                    {aiBusy ? "Editing..." : "Apply AI"}
                  </button>
                </div>
                {aiError && <div className="text-[11px] text-rose-300">{aiError}</div>}
              </div>
            )}
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-slate-800 flex items-center justify-end gap-2.5 bg-slate-950">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-slate-300"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || !loadedImg}
            className="px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? "Saving..." : "Save Edited Image"}
          </button>
        </div>
      </div>
    </div>
  );
}
