"use client";

import { AlertTriangle, KeyRound } from "lucide-react";
import { IntegrationDetail } from "@/types/dashboard";

interface KeyWarningBannerProps {
  title: string;
  detail?: IntegrationDetail;
  onOpenSettings: () => void;
}

export function KeyWarningBanner({ title, detail, onOpenSettings }: KeyWarningBannerProps) {
  if (detail?.status === "online") return null;
  const isInvalid = detail?.status === "invalid";

  return (
    <div
      className={`rounded-xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs ${
        isInvalid
          ? "border-rose-500/50 bg-rose-500/10 text-rose-200"
          : "border-amber-400/50 bg-amber-500/10 text-amber-100"
      }`}
    >
      <div className="flex items-center gap-2">
        <AlertTriangle
          className={`w-4 h-4 shrink-0 ${isInvalid ? "text-rose-400" : "text-amber-400"}`}
        />
        <span>
          <strong className="font-semibold">
            {isInvalid ? `${title} Invalid:` : `${title} Missing:`}
          </strong>{" "}
          {detail?.error || `Add your own ${title} in Connections & Keys to generate posts and images.`}
        </span>
      </div>
      <button
        onClick={onOpenSettings}
        className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-cyan-400/40 text-cyan-200 font-semibold flex items-center gap-1.5 shrink-0"
      >
        <KeyRound className="w-3.5 h-3.5" />
        Add Gemini Key
      </button>
    </div>
  );
}
