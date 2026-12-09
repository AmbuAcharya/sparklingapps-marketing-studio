"use client";

import { Activity, Bot, Cpu, Globe, Terminal } from "lucide-react";
import { AgentLogEntry, SubagentNode, SubagentStatus } from "@/types/dashboard";

interface AgentHUDProps {
  coreMode: "CYAN" | "CRIMSON";
  onToggleCoreMode: () => void;
  subagents: SubagentNode[];
  logs: AgentLogEntry[];
  fbBrowserConnected: boolean;
}

function statusColors(status: SubagentStatus) {
  switch (status) {
    case "EXECUTING":
      return "border-cyan-400/70 bg-cyan-500/15 text-cyan-300 shadow-[0_0_16px_rgba(0,240,255,0.22)]";
    case "COMPLETE":
      return "border-emerald-400/50 bg-emerald-500/10 text-emerald-300";
    case "ALERT":
      return "border-rose-500/60 bg-rose-500/15 text-rose-300";
    case "ACTIVE":
      return "border-amber-400/50 bg-amber-500/10 text-amber-300";
    default:
      return "border-cyan-500/20 bg-slate-900/70 text-slate-400";
  }
}

export function AgentHUD({
  coreMode,
  onToggleCoreMode,
  subagents,
  logs,
  fbBrowserConnected
}: AgentHUDProps) {
  const isCrimson = coreMode === "CRIMSON";
  const anyExecuting = subagents.some((s) => s.status === "EXECUTING");

  return (
    <div className="space-y-3 mb-6">
      {/* Top Orchestrator Core Bar */}
      <div
        className={`rounded-xl p-4 relative overflow-hidden transition-all ${
          isCrimson ? "hud-panel-ultron" : "hud-panel"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            {/* Animated Arc Reactor / Ultron Core */}
            <div className="relative h-14 w-14 flex items-center justify-center shrink-0">
              <div
                className={`absolute inset-0 rounded-full border-2 border-dashed animate-spin-slow ${
                  isCrimson ? "border-rose-500/70" : "border-cyan-400/70"
                }`}
              />
              <div
                className={`absolute inset-1.5 rounded-full border animate-spin-reverse ${
                  isCrimson ? "border-amber-400/60" : "border-cyan-300/60"
                }`}
              />
              <div
                className={`h-6 w-6 rounded-full flex items-center justify-center ${
                  anyExecuting
                    ? isCrimson
                      ? "bg-rose-500 shadow-[0_0_20px_#ff3b5c] animate-pulse"
                      : "bg-cyan-400 shadow-[0_0_20px_#00f0ff] animate-pulse"
                    : isCrimson
                    ? "bg-rose-500/30 border border-rose-400"
                    : "bg-cyan-400/25 border border-cyan-300"
                }`}
              >
                <Cpu className="h-3.5 w-3.5 text-white" />
              </div>
            </div>

            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h2 className="font-hud text-base md:text-lg font-bold tracking-wider uppercase text-white">
                  {isCrimson
                    ? "AI GROWTH ENGINE // AUTOPILOT"
                    : "AI MARKETING STUDIO // AUTOPILOT"}
                </h2>
                <span
                  className={`font-telemetry text-[10px] px-2 py-0.5 rounded border uppercase tracking-widest ${
                    anyExecuting
                      ? "border-cyan-400/60 bg-cyan-500/20 text-cyan-200 animate-pulse"
                      : "border-emerald-400/40 bg-emerald-500/10 text-emerald-300"
                  }`}
                >
                  {anyExecuting ? "SUBAGENT EXECUTING" : "ALL SYSTEMS NOMINAL"}
                </span>
                <span
                  className={`font-telemetry text-[10px] px-2 py-0.5 rounded border flex items-center gap-1 ${
                    fbBrowserConnected
                      ? "border-emerald-400/40 bg-emerald-500/10 text-emerald-300"
                      : "border-amber-400/40 bg-amber-500/10 text-amber-300"
                  }`}
                >
                  <Globe className="h-3 w-3" />
                  FB BROWSER: {fbBrowserConnected ? "LINKED" : "NOT LINKED"}
                </span>
              </div>
              <p className="font-telemetry text-xs text-slate-400 mt-1">
                AI Market Analysis · Human-Created Copy · Promo Image Forge · Multi-Channel Auto-Dispatch
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={onToggleCoreMode}
              className={`font-telemetry text-xs px-3 py-1.5 rounded-lg border transition-all flex items-center gap-1.5 ${
                isCrimson
                  ? "border-rose-400/60 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25"
                  : "border-cyan-400/50 bg-cyan-500/10 text-cyan-200 hover:bg-cyan-500/20"
              }`}
            >
              <Activity className="h-3.5 w-3.5" />
              HUD Accent: {isCrimson ? "CYAN CORE" : "CRIMSON OPS"}
            </button>
          </div>
        </div>

        {/* 5 Subagent Telemetry Nodes */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 mt-4 pt-3 border-t border-cyan-500/15">
          {subagents.map((agent) => (
            <div
              key={agent.id}
              className={`rounded-lg border p-2.5 transition-all ${statusColors(agent.status)}`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="font-telemetry text-[10px] font-bold tracking-wider flex items-center gap-1">
                  <Bot className="h-3 w-3" />
                  {agent.id}
                </span>
                <span className="font-telemetry text-[9px] uppercase px-1.5 py-0.5 rounded bg-black/40">
                  {agent.status}
                </span>
              </div>
              <div className="text-xs font-semibold text-white mt-1 truncate">{agent.codename}</div>
              <div className="font-telemetry text-[10px] opacity-80 truncate mt-0.5">
                {agent.lastTask}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Live Neural Execution Feed */}
      <div className="hud-panel rounded-xl px-4 py-2.5">
        <div className="flex items-center justify-between mb-1.5">
          <span className="font-telemetry text-[11px] uppercase tracking-widest text-cyan-300 flex items-center gap-1.5">
            <Terminal className="h-3.5 w-3.5" />
            Neural Execution Stream
          </span>
          <span className="font-telemetry text-[10px] text-slate-500">
            {logs.length} telemetry events
          </span>
        </div>
        <div className="space-y-1 max-h-24 overflow-y-auto pr-1 font-telemetry text-[11px]">
          {logs.slice(0, 5).map((log) => (
            <div key={log.id} className="flex items-start gap-2 text-slate-300">
              <span className="text-slate-500 shrink-0">[{log.timestamp}]</span>
              <span
                className={`shrink-0 font-semibold ${
                  log.level === "error"
                    ? "text-rose-400"
                    : log.level === "warn"
                    ? "text-amber-400"
                    : log.level === "success"
                    ? "text-emerald-400"
                    : "text-cyan-400"
                }`}
              >
                {log.agent}
              </span>
              <span className="text-slate-200 truncate">{log.message}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
