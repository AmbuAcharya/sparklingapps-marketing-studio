"use client";

import {
  CheckCircle2,
  Cpu,
  Film,
  Gamepad2,
  LayoutList,
  MessageSquareText,
  Settings,
  Zap
} from "lucide-react";
import { AppConfig, TabId } from "@/types/dashboard";

interface SidebarProps {
  tab: TabId;
  setTab: (tab: TabId) => void;
  apps: AppConfig[];
  selectedApp: string;
  setSelectedApp: (appId: string) => void;
  pendingCount: number;
  approvedCount: number;
  fbBrowserConnected: boolean;
}

export function Sidebar({
  tab,
  setTab,
  apps,
  selectedApp,
  setSelectedApp,
  pendingCount,
  approvedCount,
  fbBrowserConnected
}: SidebarProps) {
  const navItems = [
    { id: "queue" as const, label: "Mission Queue", icon: LayoutList, badge: pendingCount },
    { id: "automations" as const, label: "Subagent Ops", icon: Zap },
    { id: "discovery" as const, label: "Thread Recon", icon: MessageSquareText },
    { id: "clips" as const, label: "Media Forge", icon: Film },
    { id: "games" as const, label: "App Arsenal", icon: Gamepad2 },
    { id: "settings" as const, label: "Neural Links", icon: Settings }
  ];

  return (
    <aside className="w-68 md:w-72 border-r border-cyan-500/20 bg-slate-950/90 backdrop-blur-xl p-5 flex flex-col justify-between shrink-0">
      <div>
        <div className="flex items-center gap-3 mb-7 pb-4 border-b border-cyan-500/15">
          <div className="h-11 w-11 rounded-xl bg-gradient-to-br from-cyan-500/30 via-blue-600/25 to-rose-500/25 border border-cyan-400/50 flex items-center justify-center shadow-[0_0_20px_rgba(0,240,255,0.25)]">
            <Cpu className="h-5 w-5 text-cyan-300" />
          </div>
          <div>
            <h1 className="font-hud text-sm font-bold tracking-wider uppercase text-white">
              Sparkling OS
            </h1>
            <p className="font-telemetry text-[10px] text-cyan-400 tracking-widest uppercase">
              Autonomous Marketing AI
            </p>
          </div>
        </div>

        <div className="mb-6">
          <label className="font-telemetry text-[10px] uppercase tracking-widest text-cyan-400/80 block mb-2">
            Target Application
          </label>
          <select
            value={selectedApp}
            onChange={(e) => setSelectedApp(e.target.value)}
            className="w-full rounded-lg bg-slate-900/90 border border-cyan-500/30 px-3 py-2 text-sm text-cyan-50 focus:outline-none focus:border-cyan-400"
          >
            <option value="all">All Applications</option>
            {apps.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} ({a.status})
              </option>
            ))}
          </select>
        </div>

        <nav className="space-y-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg text-sm font-medium transition-all ${
                  active
                    ? "bg-cyan-500/15 text-cyan-200 border border-cyan-400/50 shadow-[0_0_15px_rgba(0,240,255,0.12)]"
                    : "text-slate-400 hover:text-cyan-100 hover:bg-slate-900/80 border border-transparent"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className={`h-4 w-4 ${active ? "text-cyan-300" : ""}`} />
                  <span>{item.label}</span>
                </span>
                {item.badge ? (
                  <span className="font-telemetry text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-400/30">
                    {item.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="pt-5 border-t border-cyan-500/15 space-y-2 font-telemetry text-[11px]">
        <div className="flex items-center justify-between text-slate-400">
          <span>Approved Payload</span>
          <span className="text-emerald-300 font-semibold">{approvedCount} ready</span>
        </div>
        <div className="flex items-center justify-between text-slate-400">
          <span>FB Browser Agent</span>
          <span className={fbBrowserConnected ? "text-emerald-300" : "text-amber-300"}>
            {fbBrowserConnected ? "ARMED" : "SETUP REQ"}
          </span>
        </div>
        <div className="flex items-center gap-1.5 text-cyan-400/80 pt-1">
          <CheckCircle2 className="h-3.5 w-3.5 text-cyan-400" />
          <span>Zero-n8n Autonomous Mesh</span>
        </div>
      </div>
    </aside>
  );
}
