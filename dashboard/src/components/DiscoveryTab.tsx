"use client";

import { ExternalLink, Radar } from "lucide-react";
import { KeyWarningBanner } from "@/components/KeyWarningBanner";
import { DiscussionItem, IntegrationStatus } from "@/types/dashboard";

interface DiscoveryTabProps {
  discussions: DiscussionItem[];
  busy: string | null;
  integrations: IntegrationStatus;
  onOpenSettings: () => void;
  onRunDiscovery: () => void;
}

export function DiscoveryTab({
  discussions,
  busy,
  integrations,
  onOpenSettings,
  onRunDiscovery
}: DiscoveryTabProps) {
  return (
    <section className="space-y-5">
      <KeyWarningBanner
        title="GEMINI_API_KEY"
        detail={integrations.details?.gemini}
        onOpenSettings={onOpenSettings}
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-hud text-xl md:text-2xl font-bold tracking-wide text-white uppercase">
            Thread Recon Feed
          </h2>
          <p className="font-telemetry text-xs text-slate-400 mt-1">
            Scored Reddit &amp; forum threads where players ask for offline or no-ad mobile RPGs.
          </p>
        </div>
        <button
          onClick={onRunDiscovery}
          disabled={busy === "discovery"}
          className="flex items-center gap-1.5 bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/60 text-cyan-100 font-semibold px-4 py-2 rounded-lg text-xs disabled:opacity-50"
        >
          <Radar className="w-4 h-4 text-cyan-300" />
          {busy === "discovery" ? "RECON-02 Scanning..." : "Deploy RECON-02"}
        </button>
      </div>

      {discussions.length === 0 ? (
        <div className="hud-panel rounded-xl p-8 text-center text-sm text-slate-400">
          No discovered threads yet. Click &ldquo;Deploy RECON-02&rdquo; to find matching threads.
        </div>
      ) : (
        <div className="space-y-3">
          {discussions.map((d) => (
            <div
              key={d.thread_id}
              className="hud-panel rounded-xl p-5 flex flex-wrap items-start justify-between gap-4"
            >
              <div className="space-y-1.5 max-w-2xl">
                <div className="flex items-center gap-2 text-xs">
                  <span className="px-2 py-0.5 rounded bg-zinc-800 text-zinc-300 font-medium">
                    {d.platform}
                  </span>
                  <span className="text-amber-400 font-semibold">Fit: {d.relevance_score}/10</span>
                  <span className="text-zinc-500">Keyword: {d.keyword}</span>
                </div>
                <h3 className="font-semibold text-white">{d.title}</h3>
                <p className="text-sm text-zinc-400">{d.fit_reason}</p>
              </div>
              {d.url && (
                <a
                  href={d.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-semibold"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> Open Thread
                </a>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
