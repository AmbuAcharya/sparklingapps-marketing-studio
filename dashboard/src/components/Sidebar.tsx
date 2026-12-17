"use client";

import {
  Cpu,
  Gamepad2,
  Image as ImageIcon,
  LayoutList,
  Link2,
  MessageSquareText
} from "lucide-react";
import { AppConfig, IntegrationStatus, TabId } from "@/types/dashboard";

interface SidebarProps {
  tab: TabId;
  setTab: (tab: TabId) => void;
  apps: AppConfig[];
  selectedApp: string;
  setSelectedApp: (appId: string) => void;
  pendingCount: number;
  approvedCount: number;
  integrations: IntegrationStatus;
}

export function Sidebar({
  tab,
  setTab,
  apps,
  selectedApp,
  setSelectedApp,
  pendingCount,
  approvedCount,
  integrations
}: SidebarProps) {
  const navItems = [
    { id: "queue" as const, label: "Posts & Queue", icon: LayoutList, badge: pendingCount },
    { id: "clips" as const, label: "Media Studio", icon: ImageIcon },
    { id: "discovery" as const, label: "Thread Discovery", icon: MessageSquareText },
    { id: "games" as const, label: "Apps", icon: Gamepad2 },
    { id: "settings" as const, label: "Connections & Keys", icon: Link2 }
  ];

  const connectedChannels = [
    Boolean(integrations.facebook || integrations.fbBrowser),
    Boolean(integrations.linkedin || integrations.liBrowser),
    Boolean(integrations.igBrowser),
    Boolean(integrations.redditBrowser)
  ].filter(Boolean).length;

  return (
    <aside className="w-64 md:w-68 border-r border-cyan-500/20 bg-slate-950/90 backdrop-blur-xl p-5 flex flex-col justify-between shrink-0">
      <div>
        <div className="flex items-center gap-3 mb-6 pb-4 border-b border-cyan-500/15">
          <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-cyan-500/30 to-blue-600/25 border border-cyan-400/50 flex items-center justify-center">
            <Cpu className="h-5 w-5 text-cyan-300" />
          </div>
          <div>
            <h1 className="font-hud text-sm font-bold tracking-wider uppercase text-white">
              Sparkling Studio
            </h1>
            <p className="text-[11px] text-slate-400">
              Social Marketing Manager
            </p>
          </div>
        </div>

        <div className="mb-5">
          <label className="text-[11px] font-medium uppercase tracking-wider text-slate-400 block mb-1.5">
            Active App
          </label>
          <select
            value={selectedApp}
            onChange={(e) => setSelectedApp(e.target.value)}
            className="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-sm text-white focus:outline-none focus:border-cyan-400"
          >
            <option value="all">All Apps</option>
            {apps.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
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
                    ? "bg-cyan-500/15 text-cyan-100 border border-cyan-400/50"
                    : "text-slate-400 hover:text-white hover:bg-slate-900 border border-transparent"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className={`h-4 w-4 ${active ? "text-cyan-300" : ""}`} />
                  <span>{item.label}</span>
                </span>
                {item.badge ? (
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-400/30">
                    {item.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="pt-4 border-t border-slate-800 space-y-2 text-xs">
        <div className="flex items-center justify-between text-slate-400">
          <span>Approved Posts</span>
          <span className="text-emerald-300 font-semibold">{approvedCount}</span>
        </div>
        <div className="flex items-center justify-between text-slate-400">
          <span>Connected Apps</span>
          <span className={connectedChannels > 0 ? "text-emerald-300 font-semibold" : "text-amber-300"}>
            {connectedChannels} / 4
          </span>
        </div>
        <div className="flex items-center justify-between text-slate-400">
          <span>Gemini Key</span>
          <span className={integrations.gemini ? "text-emerald-300 font-semibold" : "text-amber-300"}>
            {integrations.gemini ? "Ready" : "Required"}
          </span>
        </div>
      </div>
    </aside>
  );
}
