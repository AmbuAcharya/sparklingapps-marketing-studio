"use client";

import { useState } from "react";
import {
  Bot,
  CheckCircle2,
  ExternalLink,
  Globe,
  KeyRound,
  Plus,
  RefreshCw,
  Save,
  ShieldAlert,
  Trash2,
  Users,
  XCircle
} from "lucide-react";
import { FacebookGroup, IntegrationDetail, IntegrationStatus } from "@/types/dashboard";

interface SettingsTabProps {
  integrations: IntegrationStatus;
  groups: FacebookGroup[];
  busy: string | null;
  onRefreshSettings: () => void;
  onSaveKeys: (values: Record<string, string>) => Promise<void>;
  onSaveLinkedInCompanyUrl: (url: string) => Promise<void>;
  onConnectFbBrowser: () => void;
  onResetFbBrowser: () => void;
  onConnectLiBrowser: () => void;
  onResetLiBrowser: () => void;
  onConnectRedditBrowser: () => void;
  onResetRedditBrowser: () => void;
  onConnectIgBrowser: () => void;
  onResetIgBrowser: () => void;
  onAddGroup: (name: string, url: string) => Promise<boolean>;
  onDeleteGroup: (id: string) => void;
}

interface KeyField {
  envKey: string;
  label: string;
  placeholder: string;
}

interface IntegrationCardConfig {
  id: "gemini" | "brave" | "facebook" | "linkedin" | "ayrshare" | "webhook";
  name: string;
  note: string;
  fields: KeyField[];
}

const CARD_CONFIGS: IntegrationCardConfig[] = [
  {
    id: "gemini",
    name: "Gemini AI Core (COPY-01 & FORGE-03)",
    note: "Required: get your own Gemini API key from Google AI Studio (aistudio.google.com/apikey) to generate posts and images.",
    fields: [
      {
        envKey: "GEMINI_API_KEY",
        label: "GEMINI_API_KEY",
        placeholder: "Paste your own Gemini API key (AIza...)"
      }
    ]
  },
  {
    id: "brave",
    name: "Brave Thread Recon (Optional)",
    note: "Optional — Thread Recon already searches Reddit live for free without any key.",
    fields: [
      {
        envKey: "BRAVE_API_KEY",
        label: "BRAVE_API_KEY",
        placeholder: "Paste new Brave Search API key (never shown)"
      }
    ]
  },
  {
    id: "facebook",
    name: "Facebook Page API (DISPATCH-05)",
    note: "Official Graph API auto-posting for your Facebook Page.",
    fields: [
      {
        envKey: "FACEBOOK_PAGE_ID",
        label: "FACEBOOK_PAGE_ID",
        placeholder: "Enter Page ID (never shown)"
      },
      {
        envKey: "FACEBOOK_PAGE_ACCESS_TOKEN",
        label: "FACEBOOK_PAGE_ACCESS_TOKEN",
        placeholder: "Paste new Page Access Token (never shown)"
      }
    ]
  },
  {
    id: "linkedin",
    name: "LinkedIn API (DISPATCH-05)",
    note: "Direct text, image & video publishing to LinkedIn.",
    fields: [
      {
        envKey: "LINKEDIN_ACCESS_TOKEN",
        label: "LINKEDIN_ACCESS_TOKEN",
        placeholder: "Paste new LinkedIn Access Token (never shown)"
      },
      {
        envKey: "LINKEDIN_AUTHOR_URN",
        label: "LINKEDIN_AUTHOR_URN",
        placeholder: "urn:li:person:... or urn:li:organization:..."
      }
    ]
  },
  {
    id: "ayrshare",
    name: "Ayrshare Multi-Social",
    note: "Optional unified social API fallback.",
    fields: [
      {
        envKey: "AYRSHARE_API_KEY",
        label: "AYRSHARE_API_KEY",
        placeholder: "Paste new Ayrshare API key (never shown)"
      }
    ]
  },
  {
    id: "webhook",
    name: "Custom Webhook",
    note: "Optional outbound JSON webhook for external triggers.",
    fields: [
      {
        envKey: "SOCIAL_WEBHOOK_URL",
        label: "SOCIAL_WEBHOOK_URL",
        placeholder: "https://your-webhook-endpoint..."
      }
    ]
  }
];

export function SettingsTab({
  integrations,
  groups,
  busy,
  onRefreshSettings,
  onSaveKeys,
  onSaveLinkedInCompanyUrl,
  onConnectFbBrowser,
  onResetFbBrowser,
  onConnectLiBrowser,
  onResetLiBrowser,
  onConnectRedditBrowser,
  onResetRedditBrowser,
  onConnectIgBrowser,
  onResetIgBrowser,
  onAddGroup,
  onDeleteGroup
}: SettingsTabProps) {
  const [groupName, setGroupName] = useState("");
  const [groupUrl, setGroupUrl] = useState("");
  const [companyUrl, setCompanyUrl] = useState(integrations.linkedinCompanyUrl || "");
  const [draftKeys, setDraftKeys] = useState<Record<string, string>>({});
  const [savingCard, setSavingCard] = useState<string | null>(null);

  async function handleSubmitGroup(e: React.FormEvent) {
    e.preventDefault();
    const ok = await onAddGroup(groupName, groupUrl);
    if (ok) {
      setGroupName("");
      setGroupUrl("");
    }
  }

  async function handleSaveCard(card: IntegrationCardConfig) {
    const payload: Record<string, string> = {};
    for (const f of card.fields) {
      const val = draftKeys[f.envKey]?.trim();
      if (val) payload[f.envKey] = val;
    }
    if (Object.keys(payload).length === 0) return;
    setSavingCard(card.id);
    await onSaveKeys(payload);
    setDraftKeys((prev) => {
      const next = { ...prev };
      for (const f of card.fields) delete next[f.envKey];
      return next;
    });
    setSavingCard(null);
  }

  function getDetail(id: IntegrationCardConfig["id"]): IntegrationDetail {
    const d = integrations.details?.[id];
    if (d) return d;
    return integrations[id] ? { status: "online" } : { status: "missing" };
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-hud text-xl md:text-2xl font-bold tracking-wide text-white uppercase">
            Neural Links &amp; Browser Agents
          </h2>
          <p className="font-telemetry text-xs text-slate-400 mt-1">
            Add or replace API keys safely (stored in .env.local, never displayed in UI) and validate live connection status.
          </p>
        </div>
        <button
          onClick={onRefreshSettings}
          className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-cyan-500/30 text-xs font-medium text-cyan-100 flex items-center gap-2"
        >
          <RefreshCw className="h-3.5 w-3.5 text-cyan-400" />
          Re-validate Keys
        </button>
      </div>

      {/* Personal Facebook Browser Automation Agent Card */}
      <div className="hud-panel rounded-xl p-5 border border-blue-400/40 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-lg bg-blue-500/20 border border-blue-400/50 flex items-center justify-center">
              <Bot className="h-5 w-5 text-blue-300" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-hud text-sm font-bold text-white uppercase">
                  BROWSER-04 // Personal Facebook Agent
                </h3>
                <span
                  className={`font-telemetry text-[10px] px-2 py-0.5 rounded border ${
                    integrations.fbBrowser
                      ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-300"
                      : "border-amber-400/50 bg-amber-500/15 text-amber-300"
                  }`}
                >
                  {integrations.fbBrowser ? "CONNECTED" : "LOGIN REQUIRED"}
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Uses a private persistent Chromium profile on your PC so your password is never stored or shared.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={onConnectFbBrowser}
              disabled={busy === "fb-login"}
              className="px-3.5 py-2 rounded-lg bg-blue-600/30 hover:bg-blue-600/40 border border-blue-400/60 text-xs font-semibold text-blue-100 flex items-center gap-2"
            >
              <Globe className="h-4 w-4 text-blue-300" />
              {busy === "fb-login"
                ? "Launching Browser..."
                : integrations.fbBrowser
                ? "Re-open Facebook Login"
                : "Connect Personal Facebook"}
            </button>

            {integrations.fbBrowser && (
              <button
                onClick={onResetFbBrowser}
                disabled={busy === "fb-reset"}
                className="px-3 py-2 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-xs text-rose-200 flex items-center gap-1.5"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Reset Session
              </button>
            )}
          </div>
        </div>
      </div>

      {/* LinkedIn Company Page Browser Automation Card */}
      <div className="hud-panel rounded-xl p-5 border border-sky-400/40 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-lg bg-sky-500/20 border border-sky-400/50 flex items-center justify-center">
              <Bot className="h-5 w-5 text-sky-300" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-hud text-sm font-bold text-white uppercase">
                  BROWSER-04 // LinkedIn Company Page Agent
                </h3>
                <span
                  className={`font-telemetry text-[10px] px-2 py-0.5 rounded border ${
                    integrations.liBrowser
                      ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-300"
                      : "border-amber-400/50 bg-amber-500/15 text-amber-300"
                  }`}
                >
                  {integrations.liBrowser ? "CONNECTED" : "LOGIN REQUIRED"}
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Post directly to your LinkedIn Company Page using Playwright without waiting for LinkedIn API approval.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={onConnectLiBrowser}
              disabled={busy === "li-login"}
              className="px-3.5 py-2 rounded-lg bg-sky-600/30 hover:bg-sky-600/40 border border-sky-400/60 text-xs font-semibold text-sky-100 flex items-center gap-2"
            >
              <Globe className="h-4 w-4 text-sky-300" />
              {busy === "li-login"
                ? "Launching Browser..."
                : integrations.liBrowser
                ? "Re-open LinkedIn Login"
                : "Connect LinkedIn Browser"}
            </button>

            {integrations.liBrowser && (
              <button
                onClick={onResetLiBrowser}
                disabled={busy === "li-reset"}
                className="px-3 py-2 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-xs text-rose-200 flex items-center gap-1.5"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Reset Session
              </button>
            )}
          </div>
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await onSaveLinkedInCompanyUrl(companyUrl);
          }}
          className="flex flex-wrap items-center gap-2"
        >
          <input
            value={companyUrl}
            onChange={(e) => setCompanyUrl(e.target.value)}
            placeholder="https://www.linkedin.com/company/your-company/admin/page-posts/published/"
            className="flex-1 min-w-[260px] rounded-lg bg-slate-950 border border-sky-500/30 px-3 py-2 text-xs text-white"
          />
          <button
            type="submit"
            className="px-3.5 py-2 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/50 text-xs font-semibold text-sky-100 flex items-center gap-1.5"
          >
            <Save className="h-3.5 w-3.5" />
            Save Company Page URL
          </button>
        </form>
      </div>

      {/* Reddit Browser Automation */}
      <div className="hud-panel rounded-xl p-5 space-y-4 border-orange-500/30">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-lg bg-orange-500/15 border border-orange-400/30">
              <Globe className="h-5 w-5 text-orange-300" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-hud text-sm font-bold text-white uppercase">
                  Reddit Browser Session (Auto-Post)
                </h3>
                <span
                  className={`text-[10px] font-telemetry px-2 py-0.5 rounded-full border ${
                    integrations.redditBrowser
                      ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-300"
                      : "border-amber-400/50 bg-amber-500/15 text-amber-300"
                  }`}
                >
                  {integrations.redditBrowser ? "CONNECTED" : "LOGIN REQUIRED"}
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Auto-post human-written updates to Reddit via API Dispatch using your signed-in browser session.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={onConnectRedditBrowser}
              disabled={busy === "reddit-login"}
              className="px-3.5 py-2 rounded-lg bg-orange-600/30 hover:bg-orange-600/40 border border-orange-400/60 text-xs font-semibold text-orange-100 flex items-center gap-2"
            >
              <Globe className="h-4 w-4 text-orange-300" />
              {busy === "reddit-login"
                ? "Launching Browser..."
                : integrations.redditBrowser
                ? "Re-open Reddit Login"
                : "Connect Reddit Browser"}
            </button>

            {integrations.redditBrowser && (
              <button
                onClick={onResetRedditBrowser}
                disabled={busy === "reddit-reset"}
                className="px-3 py-2 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-xs text-rose-200 flex items-center gap-1.5"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Reset Session
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Instagram Browser Automation */}
      <div className="hud-panel rounded-xl p-5 space-y-4 border-pink-500/30">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-lg bg-pink-500/15 border border-pink-400/30">
              <Globe className="h-5 w-5 text-pink-300" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-hud text-sm font-bold text-white uppercase">
                  Instagram Browser Session (Auto-Post)
                </h3>
                <span
                  className={`text-[10px] font-telemetry px-2 py-0.5 rounded-full border ${
                    integrations.igBrowser
                      ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-300"
                      : "border-amber-400/50 bg-amber-500/15 text-amber-300"
                  }`}
                >
                  {integrations.igBrowser ? "CONNECTED" : "LOGIN REQUIRED"}
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Auto-post promo images &amp; human captions to Instagram via API Dispatch using your signed-in browser session.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={onConnectIgBrowser}
              disabled={busy === "ig-login"}
              className="px-3.5 py-2 rounded-lg bg-pink-600/30 hover:bg-pink-600/40 border border-pink-400/60 text-xs font-semibold text-pink-100 flex items-center gap-2"
            >
              <Globe className="h-4 w-4 text-pink-300" />
              {busy === "ig-login"
                ? "Launching Browser..."
                : integrations.igBrowser
                ? "Re-open Instagram Login"
                : "Connect Instagram Browser"}
            </button>

            {integrations.igBrowser && (
              <button
                onClick={onResetIgBrowser}
                disabled={busy === "ig-reset"}
                className="px-3 py-2 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-xs text-rose-200 flex items-center gap-1.5"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Reset Session
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Editable Masked API Key Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {CARD_CONFIGS.map((card) => {
          const detail = getDetail(card.id);
          const hasDraft = card.fields.some((f) => Boolean(draftKeys[f.envKey]?.trim()));

          return (
            <div key={card.id} className="hud-panel rounded-xl p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h4 className="text-sm font-semibold text-white flex items-center gap-1.5">
                    <KeyRound className="h-3.5 w-3.5 text-cyan-400" />
                    {card.name}
                  </h4>
                  <p className="text-xs text-slate-400 mt-0.5">{card.note}</p>
                </div>

                {detail.status === "online" ? (
                  <span className="font-telemetry text-[10px] px-2 py-0.5 rounded border border-emerald-400/40 bg-emerald-500/10 text-emerald-300 flex items-center gap-1 shrink-0">
                    <CheckCircle2 className="h-3 w-3" />
                    ONLINE
                  </span>
                ) : detail.status === "invalid" ? (
                  <span className="font-telemetry text-[10px] px-2 py-0.5 rounded border border-rose-500/50 bg-rose-500/15 text-rose-300 flex items-center gap-1 shrink-0">
                    <XCircle className="h-3 w-3" />
                    INVALID KEY
                  </span>
                ) : (
                  <span className="font-telemetry text-[10px] px-2 py-0.5 rounded border border-amber-400/40 bg-amber-500/10 text-amber-300 flex items-center gap-1 shrink-0">
                    <ShieldAlert className="h-3 w-3" />
                    MISSING KEY
                  </span>
                )}
              </div>

              {detail.status === "invalid" && detail.error && (
                <div className="rounded bg-rose-500/10 border border-rose-500/30 px-2.5 py-1.5 font-telemetry text-[11px] text-rose-200">
                  {detail.error}
                </div>
              )}

              <div className="space-y-2">
                {card.fields.map((f) => (
                  <div key={f.envKey}>
                    <label className="font-telemetry text-[10px] text-cyan-300/80 block mb-1">
                      {f.label}{" "}
                      <span className="text-slate-500">
                        ({detail.status === "online" ? "configured ••••••••" : "not set or invalid"})
                      </span>
                    </label>
                    <input
                      type="password"
                      autoComplete="new-password"
                      value={draftKeys[f.envKey] || ""}
                      onChange={(e) =>
                        setDraftKeys((prev) => ({ ...prev, [f.envKey]: e.target.value }))
                      }
                      placeholder={f.placeholder}
                      className="w-full rounded-lg bg-slate-950 border border-cyan-500/25 px-3 py-1.5 font-telemetry text-xs text-white focus:outline-none focus:border-cyan-400"
                    />
                  </div>
                ))}
              </div>

              <div className="flex justify-end">
                <button
                  onClick={() => handleSaveCard(card)}
                  disabled={!hasDraft || savingCard === card.id}
                  className="px-3 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/50 disabled:opacity-40 text-xs font-semibold text-cyan-100 flex items-center gap-1.5"
                >
                  <Save className="h-3.5 w-3.5" />
                  {savingCard === card.id ? "Saving & Checking..." : "Save & Validate"}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Saved Facebook Groups Manager */}
      <div className="hud-panel rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Users className="h-5 w-5 text-indigo-400" />
          <h3 className="font-hud text-sm font-bold text-white uppercase">
            Target Facebook Groups ({groups.length})
          </h3>
        </div>

        <form onSubmit={handleSubmitGroup} className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <input
            required
            value={groupName}
            onChange={(e) => setGroupName(e.target.value)}
            placeholder="Group Name (e.g. Android RPG Gamers)"
            className="rounded-lg bg-slate-950 border border-cyan-500/30 px-3 py-2 text-sm text-white"
          />
          <input
            required
            value={groupUrl}
            onChange={(e) => setGroupUrl(e.target.value)}
            placeholder="https://www.facebook.com/groups/..."
            className="rounded-lg bg-slate-950 border border-cyan-500/30 px-3 py-2 text-sm text-white"
          />
          <button
            type="submit"
            disabled={busy === "add-group"}
            className="px-4 py-2 rounded-lg bg-indigo-500/25 hover:bg-indigo-500/35 border border-indigo-400/50 text-sm font-semibold text-indigo-100 flex items-center justify-center gap-2"
          >
            <Plus className="h-4 w-4" />
            Save Group Target
          </button>
        </form>

        {groups.length > 0 && (
          <div className="grid gap-2">
            {groups.map((g) => (
              <div
                key={g.id}
                className="flex items-center justify-between gap-3 rounded-lg bg-slate-950/80 border border-cyan-500/15 px-3.5 py-2.5"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium text-white truncate">{g.name}</div>
                  <a
                    href={g.url}
                    target="_blank"
                    rel="noreferrer"
                    className="font-telemetry text-[11px] text-cyan-400 hover:underline flex items-center gap-1 truncate"
                  >
                    <ExternalLink className="h-3 w-3 shrink-0" />
                    {g.url}
                  </a>
                </div>
                <button
                  onClick={() => onDeleteGroup(g.id)}
                  className="px-2.5 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-xs text-rose-300"
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
