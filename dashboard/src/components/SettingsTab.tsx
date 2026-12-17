"use client";

import { useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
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
  onSaveRedditSubreddit: (sub: string) => Promise<void>;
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

const GEMINI_CARD: IntegrationCardConfig = {
  id: "gemini",
  name: "Gemini API Key (Required for AI Posts & Images)",
  note: "Get your own key from Google AI Studio (aistudio.google.com/apikey) to generate posts and promo images.",
  fields: [
    {
      envKey: "GEMINI_API_KEY",
      label: "GEMINI_API_KEY",
      placeholder: "Paste your Gemini API key (AIza...)"
    }
  ]
};

const OPTIONAL_CARDS: IntegrationCardConfig[] = [
  {
    id: "brave",
    name: "Brave Search API (Optional)",
    note: "Optional — Thread Discovery already searches Reddit without a key.",
    fields: [
      {
        envKey: "BRAVE_API_KEY",
        label: "BRAVE_API_KEY",
        placeholder: "Paste Brave Search API key"
      }
    ]
  },
  {
    id: "facebook",
    name: "Facebook Page API (Optional)",
    note: "Direct Graph API publishing for a Facebook Page.",
    fields: [
      { envKey: "FACEBOOK_PAGE_ID", label: "FACEBOOK_PAGE_ID", placeholder: "Enter Page ID" },
      {
        envKey: "FACEBOOK_PAGE_ACCESS_TOKEN",
        label: "FACEBOOK_PAGE_ACCESS_TOKEN",
        placeholder: "Paste Page Access Token"
      }
    ]
  },
  {
    id: "linkedin",
    name: "LinkedIn Official API (Optional)",
    note: "Direct REST API publishing instead of browser session.",
    fields: [
      {
        envKey: "LINKEDIN_ACCESS_TOKEN",
        label: "LINKEDIN_ACCESS_TOKEN",
        placeholder: "Paste LinkedIn Access Token"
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
    name: "Ayrshare Multi-Social (Optional)",
    note: "Optional unified API fallback.",
    fields: [
      { envKey: "AYRSHARE_API_KEY", label: "AYRSHARE_API_KEY", placeholder: "Paste Ayrshare API key" }
    ]
  },
  {
    id: "webhook",
    name: "Custom Webhook (Optional)",
    note: "Optional outbound JSON webhook.",
    fields: [
      { envKey: "SOCIAL_WEBHOOK_URL", label: "SOCIAL_WEBHOOK_URL", placeholder: "https://..." }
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
  onSaveRedditSubreddit,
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
  const [defaultSub, setDefaultSub] = useState(integrations.redditDefaultSubreddit || "r/playmygame");
  const [draftKeys, setDraftKeys] = useState<Record<string, string>>({});
  const [savingCard, setSavingCard] = useState<string | null>(null);
  const [showAdvancedKeys, setShowAdvancedKeys] = useState(false);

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

  const socialCards = [
    {
      id: "facebook",
      title: "Facebook",
      desc: "Sign in to publish posts to your Facebook feed or groups.",
      connected: Boolean(integrations.fbBrowser),
      loginBusy: busy === "fb-login",
      resetBusy: busy === "fb-reset",
      onConnect: onConnectFbBrowser,
      onReset: onResetFbBrowser,
      accent: "border-blue-500/35"
    },
    {
      id: "linkedin",
      title: "LinkedIn",
      desc: "Sign in to publish posts to your LinkedIn profile or Company Page.",
      connected: Boolean(integrations.liBrowser),
      loginBusy: busy === "li-login",
      resetBusy: busy === "li-reset",
      onConnect: onConnectLiBrowser,
      onReset: onResetLiBrowser,
      accent: "border-sky-500/35"
    },
    {
      id: "instagram",
      title: "Instagram",
      desc: "Sign in to publish image and video posts directly on Instagram.",
      connected: Boolean(integrations.igBrowser),
      loginBusy: busy === "ig-login",
      resetBusy: busy === "ig-reset",
      onConnect: onConnectIgBrowser,
      onReset: onResetIgBrowser,
      accent: "border-pink-500/35"
    },
    {
      id: "reddit",
      title: "Reddit",
      desc: "Opens Reddit in a full Chrome window. Click Log In there — status turns Connected once signed in.",
      connected: Boolean(integrations.redditBrowser),
      loginBusy: busy === "reddit-login",
      resetBusy: busy === "reddit-reset",
      onConnect: onConnectRedditBrowser,
      onReset: onResetRedditBrowser,
      accent: "border-orange-500/35"
    }
  ];

  function renderKeyCard(card: IntegrationCardConfig) {
    const detail = getDetail(card.id);
    const hasDraft = card.fields.some((f) => Boolean(draftKeys[f.envKey]?.trim()));

    return (
      <div key={card.id} className="rounded-xl bg-slate-900/75 border border-slate-800 p-4 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h4 className="text-sm font-semibold text-white flex items-center gap-1.5">
              <KeyRound className="h-3.5 w-3.5 text-cyan-400" />
              {card.name}
            </h4>
            <p className="text-xs text-slate-400 mt-0.5">{card.note}</p>
          </div>

          {detail.status === "online" ? (
            <span className="text-[11px] px-2 py-0.5 rounded border border-emerald-400/40 bg-emerald-500/10 text-emerald-300 flex items-center gap-1 shrink-0">
              <CheckCircle2 className="h-3 w-3" />
              Connected
            </span>
          ) : detail.status === "invalid" ? (
            <span className="text-[11px] px-2 py-0.5 rounded border border-rose-500/50 bg-rose-500/15 text-rose-300 flex items-center gap-1 shrink-0">
              <XCircle className="h-3 w-3" />
              Invalid
            </span>
          ) : (
            <span className="text-[11px] px-2 py-0.5 rounded border border-amber-400/40 bg-amber-500/10 text-amber-300 flex items-center gap-1 shrink-0">
              <ShieldAlert className="h-3 w-3" />
              Missing
            </span>
          )}
        </div>

        {detail.status === "invalid" && detail.error && (
          <div className="rounded bg-rose-500/10 border border-rose-500/30 px-2.5 py-1.5 text-xs text-rose-200">
            {detail.error}
          </div>
        )}

        <div className="space-y-2">
          {card.fields.map((f) => (
            <div key={f.envKey}>
              <label className="text-[11px] text-slate-400 block mb-1">
                {f.label} ({detail.status === "online" ? "saved" : "not set"})
              </label>
              <input
                type="password"
                autoComplete="new-password"
                value={draftKeys[f.envKey] || ""}
                onChange={(e) =>
                  setDraftKeys((prev) => ({ ...prev, [f.envKey]: e.target.value }))
                }
                placeholder={f.placeholder}
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-1.5 text-xs text-white focus:outline-none focus:border-cyan-400"
              />
            </div>
          ))}
        </div>

        <div className="flex items-center justify-between gap-2">
          {card.id === "gemini" ? (
            <a
              href="https://aistudio.google.com/apikey"
              target="_blank"
              rel="noreferrer"
              className="text-xs text-cyan-400 hover:underline flex items-center gap-1"
            >
              Get Gemini API Key <ExternalLink className="w-3 h-3" />
            </a>
          ) : (
            <span />
          )}
          <button
            onClick={() => handleSaveCard(card)}
            disabled={!hasDraft || savingCard === card.id}
            className="px-3 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/50 disabled:opacity-40 text-xs font-semibold text-cyan-100 flex items-center gap-1.5"
          >
            <Save className="h-3.5 w-3.5" />
            {savingCard === card.id ? "Checking..." : "Save & Validate"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl md:text-2xl font-bold text-white">Connections &amp; Keys</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Connect each social media account independently and configure your Gemini API key.
          </p>
        </div>
        <button
          onClick={onRefreshSettings}
          className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 flex items-center gap-2"
        >
          <RefreshCw className="h-3.5 w-3.5 text-cyan-400" />
          Check Connection Status
        </button>
      </div>

      {/* 4 Independent Social Media Connections */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {socialCards.map((card) => (
          <div
            key={card.id}
            className={`rounded-xl bg-slate-900/75 border ${card.accent} p-5 space-y-4`}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-semibold text-white">{card.title}</h3>
                  <span
                    className={`text-[11px] px-2 py-0.5 rounded-full border ${
                      card.connected
                        ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-300"
                        : "border-amber-400/50 bg-amber-500/15 text-amber-300"
                    }`}
                  >
                    {card.connected ? "Connected" : "Not Connected"}
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-1">{card.desc}</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={card.onConnect}
                disabled={card.loginBusy}
                className="px-3.5 py-2 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/50 text-xs font-semibold text-cyan-100 flex items-center gap-1.5"
              >
                <Globe className="h-3.5 w-3.5" />
                {card.loginBusy
                  ? "Opening Window..."
                  : card.connected
                  ? `Open ${card.title}`
                  : `Connect ${card.title}`}
              </button>

              {card.connected && (
                <button
                  onClick={card.onReset}
                  disabled={card.resetBusy}
                  className="px-3 py-2 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-xs text-rose-200 flex items-center gap-1.5"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {card.resetBusy ? "Disconnecting..." : "Disconnect"}
                </button>
              )}
            </div>

            {card.id === "linkedin" && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await onSaveLinkedInCompanyUrl(companyUrl);
                }}
                className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800"
              >
                <input
                  value={companyUrl}
                  onChange={(e) => setCompanyUrl(e.target.value)}
                  placeholder="Optional Company Page URL (leave empty for personal feed)"
                  className="flex-1 min-w-[200px] rounded-lg bg-slate-950 border border-slate-700 px-3 py-1.5 text-xs text-white"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200"
                >
                  Save URL
                </button>
              </form>
            )}

            {card.id === "reddit" && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await onSaveRedditSubreddit(defaultSub);
                }}
                className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800"
              >
                <input
                  value={defaultSub}
                  onChange={(e) => setDefaultSub(e.target.value)}
                  placeholder="Default Subreddit (e.g. r/playmygame)"
                  className="flex-1 min-w-[180px] rounded-lg bg-slate-950 border border-slate-700 px-3 py-1.5 text-xs text-white"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200"
                >
                  Save Subreddit
                </button>
              </form>
            )}
          </div>
        ))}
      </div>

      {/* Primary Required Key: Gemini */}
      <div className="space-y-3">
        <h3 className="text-sm font-semibold text-white">AI Generation Key</h3>
        {renderKeyCard(GEMINI_CARD)}
      </div>

      {/* Optional Advanced API Keys */}
      <div className="space-y-3">
        <button
          type="button"
          onClick={() => setShowAdvancedKeys((v) => !v)}
          className="text-xs text-slate-400 hover:text-white flex items-center gap-1.5"
        >
          {showAdvancedKeys ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          Advanced / Official API Keys (Optional)
        </button>

        {showAdvancedKeys && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {OPTIONAL_CARDS.map((card) => renderKeyCard(card))}
          </div>
        )}
      </div>

      {/* Optional Facebook Groups Manager */}
      <div className="rounded-xl bg-slate-900/75 border border-slate-800 p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-indigo-400" />
          <h3 className="text-sm font-semibold text-white">
            Facebook Groups ({groups.length})
          </h3>
        </div>

        <form onSubmit={handleSubmitGroup} className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <input
            required
            value={groupName}
            onChange={(e) => setGroupName(e.target.value)}
            placeholder="Group Name"
            className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white"
          />
          <input
            required
            value={groupUrl}
            onChange={(e) => setGroupUrl(e.target.value)}
            placeholder="https://www.facebook.com/groups/..."
            className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white"
          />
          <button
            type="submit"
            disabled={busy === "add-group"}
            className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-semibold text-white flex items-center justify-center gap-1.5"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Group
          </button>
        </form>

        {groups.length > 0 && (
          <div className="grid gap-2">
            {groups.map((g) => (
              <div
                key={g.id}
                className="flex items-center justify-between gap-3 rounded-lg bg-slate-950 border border-slate-800 px-3.5 py-2"
              >
                <div className="min-w-0">
                  <div className="text-xs font-medium text-white truncate">{g.name}</div>
                  <a
                    href={g.url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[11px] text-cyan-400 hover:underline truncate block"
                  >
                    {g.url}
                  </a>
                </div>
                <button
                  onClick={() => onDeleteGroup(g.id)}
                  className="px-2.5 py-1 rounded bg-rose-500/10 hover:bg-rose-500/20 text-xs text-rose-300"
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
