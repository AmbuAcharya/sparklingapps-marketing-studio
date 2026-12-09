"use client";

import { Bot, Play, Sparkles } from "lucide-react";

import { KeyWarningBanner } from "@/components/KeyWarningBanner";
import { IntegrationStatus } from "@/types/dashboard";

interface AutomationsTabProps {
  busy: string | null;
  integrations: IntegrationStatus;
  onOpenSettings: () => void;
  onRunDiscovery: () => void;
  onGeneratePosts: () => void;
}

export function AutomationsTab({
  busy,
  integrations,
  onOpenSettings,
  onRunDiscovery,
  onGeneratePosts
}: AutomationsTabProps) {
  const workflows = [
    {
      name: "Daily Discussion Discovery",
      schedule: "On-demand or scheduled via Antigravity",
      desc: "Searches mobile RPG subreddits and forums for relevant discussions, scores fit with Gemini, and queues transparent developer replies.",
      actionLabel: "Run Discovery Now",
      onRun: onRunDiscovery,
      isBusy: busy === "discovery"
    },
    {
      name: "Weekly Social Content Generation",
      schedule: "On-demand or scheduled via Antigravity",
      desc: "Generates fresh social media posts & hooks with Gemini for each active game.",
      actionLabel: "Generate Posts Now",
      onRun: onGeneratePosts,
      isBusy: busy === "generate"
    },
    {
      name: "Google Sheets Campaign Database",
      schedule: "Synced Sheet: Sparkling Apps - Marketing Engine",
      desc: "Stores apps, communities, content_queue, discussions, and metrics in Google Sheets alongside local db.json.",
      actionLabel: null,
      onRun: null,
      isBusy: false
    }
  ];

  return (
    <section className="space-y-5">
      <KeyWarningBanner
        title="GEMINI_API_KEY"
        detail={integrations.details?.gemini}
        onOpenSettings={onOpenSettings}
      />
      <div>
        <h2 className="font-hud text-xl md:text-2xl font-bold tracking-wide text-white uppercase">
          Subagent Operations
        </h2>
        <p className="font-telemetry text-xs text-slate-400 mt-1">
          Powered directly by Gemini &amp; Playwright without n8n. Dispatch autonomous tasks below.
        </p>
      </div>

      <div className="grid gap-4">
        {workflows.map((wf) => (
          <div
            key={wf.name}
            className="hud-panel rounded-xl p-5 flex flex-wrap items-center justify-between gap-4"
          >
            <div className="space-y-1 max-w-2xl">
              <div className="flex items-center gap-2">
                <Bot className="w-4 h-4 text-amber-400" />
                <h3 className="font-semibold text-white">{wf.name}</h3>
              </div>
              <p className="text-xs text-emerald-400">{wf.schedule}</p>
              <p className="text-sm text-zinc-400">{wf.desc}</p>
            </div>

            {wf.onRun && wf.actionLabel ? (
              <button
                onClick={wf.onRun}
                disabled={wf.isBusy}
                className="flex items-center gap-1.5 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold px-4 py-2 rounded-lg text-sm disabled:opacity-50"
              >
                {wf.name.includes("Discovery") ? (
                  <Play className="w-4 h-4" />
                ) : (
                  <Sparkles className="w-4 h-4" />
                )}
                {wf.isBusy ? "Running..." : wf.actionLabel}
              </button>
            ) : (
              <span className="text-xs px-3 py-1.5 rounded-lg bg-zinc-800 text-zinc-300">
                Active Sync
              </span>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
