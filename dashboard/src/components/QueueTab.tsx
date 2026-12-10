"use client";

import { useState } from "react";
import {
  Bot,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Download,
  ExternalLink,
  Pencil,
  Plus,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Users,
  X
} from "lucide-react";
import {
  ALL_PLATFORMS,
  AppConfig,
  FacebookGroup,
  IntegrationStatus,
  MediaAsset,
  QueueItem
} from "@/types/dashboard";

interface QueueTabProps {
  apps: AppConfig[];
  selectedApp: string;
  queue: QueueItem[];
  filteredQueue: QueueItem[];
  statusFilter: string;
  setStatusFilter: (v: string) => void;
  mediaAssets: MediaAsset[];
  groups: FacebookGroup[];
  integrations: IntegrationStatus;
  busy: string | null;
  fbBrowserAutoSubmit: boolean;
  setFbBrowserAutoSubmit: (v: boolean) => void;
  onGenerateBatch: () => void;
  onPublishAllApproved: () => void;
  onComposePost: (payload: {
    app_id: string;
    title_or_hook: string;
    body: string;
    media_url: string;
    media_type: "image" | "video" | "none";
    platforms: string[];
  }) => Promise<boolean>;
  onUploadFile: (file: File) => Promise<MediaAsset | null>;
  onUpdateStatus: (queueId: string, status: QueueItem["status"]) => void;
  onSaveEdit: (queueId: string, title_or_hook: string, body: string) => Promise<void>;
  onDeleteItem: (queueId: string) => void;
  onTogglePlatform: (item: QueueItem, platform: string) => void;
  onPublish: (item: QueueItem) => void;
  onCopyCaption: (item: QueueItem) => void;
  onDownloadMedia: (item: QueueItem) => void;
  onBrowserPostFeed: (item: QueueItem) => void;
  onBrowserPostGroup: (item: QueueItem, groupUrl: string, groupName: string) => void;
  onBrowserPostLinkedInCompany: (item: QueueItem) => void;
  onGoToGroupsSettings: () => void;
  onRequireLogin: (platformLabel: string) => void;
}

export function QueueTab({
  apps,
  selectedApp,
  queue,
  filteredQueue,
  statusFilter,
  setStatusFilter,
  mediaAssets,
  groups,
  integrations,
  busy,
  fbBrowserAutoSubmit,
  setFbBrowserAutoSubmit,
  onGenerateBatch,
  onPublishAllApproved,
  onComposePost,
  onUploadFile,
  onUpdateStatus,
  onSaveEdit,
  onDeleteItem,
  onTogglePlatform,
  onPublish,
  onCopyCaption,
  onDownloadMedia,
  onBrowserPostFeed,
  onBrowserPostGroup,
  onBrowserPostLinkedInCompany,
  onGoToGroupsSettings,
  onRequireLogin
}: QueueTabProps) {
  const [composerOpen, setComposerOpen] = useState(false);
  const [composeAppId, setComposeAppId] = useState(apps[0]?.id || "demon-dungeon");
  const [composeHook, setComposeHook] = useState("");
  const [composeBody, setComposeBody] = useState("");
  const [composeMediaUrl, setComposeMediaUrl] = useState("");
  const [composeMediaType, setComposeMediaType] = useState<"image" | "video" | "none">("none");
  const [composePlatforms, setComposePlatforms] = useState<string[]>(["facebook", "linkedin"]);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editHook, setEditHook] = useState("");
  const [editBody, setEditBody] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [selectedGroupByItem, setSelectedGroupByItem] = useState<Record<string, string>>({});

  const approvedCount = queue.filter((q) => q.status === "approved").length;

  async function handleComposeSubmit(e: React.FormEvent) {
    e.preventDefault();
    const ok = await onComposePost({
      app_id: composeAppId,
      title_or_hook: composeHook,
      body: composeBody,
      media_url: composeMediaUrl,
      media_type: composeMediaType,
      platforms: composePlatforms
    });
    if (ok) {
      setComposeHook("");
      setComposeBody("");
      setComposeMediaUrl("");
      setComposeMediaType("none");
      setComposerOpen(false);
    }
  }

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const asset = await onUploadFile(file);
    if (asset) {
      setComposeMediaUrl(asset.url);
      setComposeMediaType(asset.type);
    }
  }

  function handleCopy(item: QueueItem) {
    onCopyCaption(item);
    setCopiedId(item.queue_id);
    setTimeout(() => setCopiedId((prev) => (prev === item.queue_id ? null : prev)), 2000);
  }

  function getSelectedGroup(itemId: string): FacebookGroup | undefined {
    const selectedId = selectedGroupByItem[itemId] || groups[0]?.id;
    return groups.find((g) => g.id === selectedId) || groups[0];
  }

  function isPlatformLinked(id: string): boolean {
    if (id === "facebook") return Boolean(integrations.facebook || integrations.fbBrowser);
    if (id === "linkedin") return Boolean(integrations.linkedin || integrations.liBrowser);
    if (id === "instagram") return Boolean(integrations.igBrowser);
    if (id === "reddit") return Boolean(integrations.redditBrowser);
    return false;
  }

  const anyPlatformLinked = ALL_PLATFORMS.some((p) => isPlatformLinked(p.id));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-hud text-xl md:text-2xl font-bold tracking-wide text-white uppercase">
            AI Growth Queue &amp; Auto-Publish
          </h2>
          <p className="font-telemetry text-xs text-slate-400 mt-1">
            AI analyzes your product market, crafts human-sounding posts, and auto-dispatches to all linked social accounts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Auto-Post On/Off Toggle Switch */}
          <button
            type="button"
            role="switch"
            aria-checked={fbBrowserAutoSubmit}
            onClick={() => setFbBrowserAutoSubmit(!fbBrowserAutoSubmit)}
            title="Switch Auto-Post ON (submits automatically) or OFF (pauses as Safe Draft before posting)"
            className={`px-3 py-2 rounded-lg font-telemetry text-xs border flex items-center gap-2.5 transition-all ${
              fbBrowserAutoSubmit
                ? "border-emerald-400/60 bg-emerald-500/15 text-emerald-200 shadow-[0_0_14px_rgba(16,185,129,0.2)]"
                : "border-slate-600 bg-slate-900/90 text-slate-300 hover:border-cyan-400/50"
            }`}
          >
            <ShieldCheck className="h-4 w-4" />
            <span>Auto-Post: {fbBrowserAutoSubmit ? "ON" : "OFF"}</span>
            <span
              className={`inline-flex h-4 w-7 items-center rounded-full p-0.5 transition-colors ${
                fbBrowserAutoSubmit ? "bg-emerald-500" : "bg-slate-700"
              }`}
            >
              <span
                className={`h-3 w-3 rounded-full bg-white transition-transform ${
                  fbBrowserAutoSubmit ? "translate-x-3" : "translate-x-0"
                }`}
              />
            </span>
          </button>

          <button
            onClick={() => setComposerOpen((v) => !v)}
            className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-cyan-500/30 text-sm font-medium text-cyan-100 flex items-center gap-2"
          >
            <Plus className="h-4 w-4 text-cyan-400" />
            New Mission Post
          </button>

          <button
            onClick={onGenerateBatch}
            disabled={busy === "generate"}
            className="px-3.5 py-2 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/60 disabled:opacity-50 text-sm font-medium text-cyan-100 flex items-center gap-2 shadow-[0_0_18px_rgba(0,240,255,0.18)]"
          >
            <Sparkles className="h-4 w-4 text-cyan-300" />
            {busy === "generate" ? "COPY-01 Synthesizing..." : "Deploy COPY-01 (5 Posts)"}
          </button>

          {approvedCount > 0 && (
            <button
              onClick={onPublishAllApproved}
              disabled={busy === "publish-all"}
              className="px-3.5 py-2 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/60 disabled:opacity-50 text-sm font-medium text-emerald-100 flex items-center gap-2"
            >
              <Send className="h-4 w-4 text-emerald-300" />
              {busy === "publish-all" ? "Dispatching..." : `Dispatch All (${approvedCount})`}
            </button>
          )}
        </div>
      </div>

      {/* Connected Social Accounts Strip */}
      <div className="hud-panel rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <span className="font-telemetry text-[11px] uppercase tracking-wider text-slate-300">
          Connected AI Channels:
        </span>
        <div className="flex flex-wrap items-center gap-2">
          {ALL_PLATFORMS.map((p) => {
            const linked = isPlatformLinked(p.id);
            return (
              <button
                key={p.id}
                onClick={() => {
                  if (!linked) onRequireLogin(p.label);
                }}
                className={`px-2.5 py-1 rounded-full font-telemetry text-[11px] border flex items-center gap-1.5 transition ${
                  linked
                    ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-200 cursor-default"
                    : "border-amber-400/50 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20 cursor-pointer"
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    linked ? "bg-emerald-400" : "bg-amber-400"
                  }`}
                />
                {p.label}: {linked ? "LINKED" : "LOGIN REQUIRED"}
              </button>
            );
          })}
        </div>
      </div>

      {/* Composer */}
      {composerOpen && (
        <form onSubmit={handleComposeSubmit} className="hud-panel rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-hud text-sm uppercase tracking-wider text-cyan-200">
              Compose Custom Payload
            </h3>
            <button
              type="button"
              onClick={() => setComposerOpen(false)}
              className="text-xs text-slate-400 hover:text-white"
            >
              Close
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="font-telemetry text-[11px] text-cyan-300/80 block mb-1">
                Target Game
              </label>
              <select
                value={selectedApp === "all" ? composeAppId : selectedApp}
                onChange={(e) => setComposeAppId(e.target.value)}
                className="w-full rounded-lg bg-slate-950 border border-cyan-500/30 px-3 py-2 text-sm text-white"
              >
                {apps.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="font-telemetry text-[11px] text-cyan-300/80 block mb-1">
                Hook / Headline
              </label>
              <input
                value={composeHook}
                onChange={(e) => setComposeHook(e.target.value)}
                placeholder="e.g. Conquer The Ember Vault — 100% Offline"
                className="w-full rounded-lg bg-slate-950 border border-cyan-500/30 px-3 py-2 text-sm text-white"
              />
            </div>
          </div>

          <div>
            <label className="font-telemetry text-[11px] text-cyan-300/80 block mb-1">
              Post Caption
            </label>
            <textarea
              required
              rows={4}
              value={composeBody}
              onChange={(e) => setComposeBody(e.target.value)}
              placeholder="Write your promotional copy, store links, and hashtags..."
              className="w-full rounded-lg bg-slate-950 border border-cyan-500/30 px-3 py-2 text-sm text-white"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
            <div>
              <label className="font-telemetry text-[11px] text-cyan-300/80 block mb-1">
                Attach Existing Clip or Image
              </label>
              <select
                value={composeMediaUrl}
                onChange={(e) => {
                  const val = e.target.value;
                  setComposeMediaUrl(val);
                  const found = mediaAssets.find((m) => m.url === val);
                  setComposeMediaType(found ? found.type : "none");
                }}
                className="w-full rounded-lg bg-slate-950 border border-cyan-500/30 px-3 py-2 text-sm text-white"
              >
                <option value="">No media (text only)</option>
                {mediaAssets.map((m) => (
                  <option key={m.url} value={m.url}>
                    [{m.type.toUpperCase()}] {m.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="font-telemetry text-[11px] text-cyan-300/80 block mb-1">
                Or Upload New Media
              </label>
              <label className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-cyan-500/40 bg-slate-950/60 px-3 py-2 text-xs text-cyan-200 hover:border-cyan-400 cursor-pointer">
                <Upload className="h-4 w-4 text-cyan-400" />
                <span>{busy === "upload" ? "Uploading..." : "Choose image or .mp4"}</span>
                <input
                  type="file"
                  accept="image/*,video/mp4"
                  onChange={handleUpload}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          <div>
            <label className="font-telemetry text-[11px] text-cyan-300/80 block mb-2">
              Target Channels
            </label>
            <div className="flex flex-wrap gap-2">
              {ALL_PLATFORMS.map((p) => {
                const active = composePlatforms.includes(p.id);
                return (
                  <button
                    type="button"
                    key={p.id}
                    onClick={() =>
                      setComposePlatforms((prev) =>
                        prev.includes(p.id) ? prev.filter((x) => x !== p.id) : [...prev, p.id]
                      )
                    }
                    className={`px-3 py-1.5 rounded-lg text-xs border transition ${
                      active
                        ? "bg-cyan-500/20 border-cyan-400/60 text-cyan-200"
                        : "bg-slate-950 border-slate-700 text-slate-400"
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={busy === "compose"}
              className="px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-sm font-bold"
            >
              {busy === "compose" ? "Queuing..." : "Queue Payload"}
            </button>
          </div>
        </form>
      )}

      {/* Status Filter Tabs */}
      <div className="flex flex-wrap gap-2">
        {(["pending_approval", "approved", "published", "rejected", "all"] as const).map((s) => (
          <button
            key={s}
            onClick={() => setStatusFilter(s)}
            className={`px-3 py-1.5 rounded-lg font-telemetry text-xs border transition ${
              statusFilter === s
                ? "bg-cyan-500/20 border-cyan-400/60 text-cyan-200"
                : "bg-slate-900/70 border-slate-800 text-slate-400 hover:text-white"
            }`}
          >
            {s.replace("_", " ").toUpperCase()}
          </button>
        ))}
      </div>

      {/* Queue Cards */}
      {filteredQueue.length === 0 ? (
        <div className="hud-panel rounded-xl p-10 text-center text-slate-400 text-sm">
          No payloads in <span className="text-cyan-300 font-telemetry">{statusFilter}</span>. Click{" "}
          <strong className="text-white">Deploy COPY-01 (5 Posts)</strong> or{" "}
          <strong className="text-white">New Mission Post</strong>.
        </div>
      ) : (
        <div className="grid gap-4">
          {filteredQueue.map((item) => {
            const isEditing = editingId === item.queue_id;
            const selectedGroup = getSelectedGroup(item.queue_id);
            const activePlatforms = item.platforms || ["facebook", "linkedin"];
            const isFeedBusy = busy === `fb-feed-${item.queue_id}`;
            const isGroupBusy = busy === `fb-group-${item.queue_id}`;
            const isLiBusy = busy === `li-company-${item.queue_id}`;

            return (
              <div key={item.queue_id} className="hud-panel rounded-xl p-5 flex flex-col gap-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 font-telemetry text-[11px] mb-1.5">
                      <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-400/30 text-cyan-300 uppercase">
                        {item.channel}
                      </span>
                      <span className="text-slate-400">{item.app_id}</span>
                      <span
                        className={`px-2 py-0.5 rounded border uppercase ${
                          item.status === "published"
                            ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-300"
                            : item.status === "approved"
                            ? "border-cyan-400/40 bg-cyan-500/15 text-cyan-300"
                            : item.status === "rejected"
                            ? "border-rose-400/40 bg-rose-500/15 text-rose-300"
                            : "border-amber-400/40 bg-amber-500/15 text-amber-300"
                        }`}
                      >
                        {item.status.replace("_", " ")}
                      </span>
                    </div>
                    <h3 className="text-base font-semibold text-white">{item.title_or_hook}</h3>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => {
                        setEditingId(isEditing ? null : item.queue_id);
                        setEditHook(item.title_or_hook);
                        setEditBody(item.body);
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-slate-300 flex items-center gap-1"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      {isEditing ? "Cancel" : "Edit"}
                    </button>
                    <button
                      onClick={() => onDeleteItem(item.queue_id)}
                      disabled={busy === item.queue_id}
                      className="px-2.5 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-xs text-rose-300 flex items-center gap-1"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </button>
                  </div>
                </div>

                {/* Body / Editor */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
                  <div className="lg:col-span-2 space-y-3">
                    {isEditing ? (
                      <div className="space-y-2.5">
                        <input
                          value={editHook}
                          onChange={(e) => setEditHook(e.target.value)}
                          className="w-full rounded-lg bg-slate-950 border border-cyan-500/40 px-3 py-2 text-sm text-white"
                        />
                        <textarea
                          rows={5}
                          value={editBody}
                          onChange={(e) => setEditBody(e.target.value)}
                          className="w-full rounded-lg bg-slate-950 border border-cyan-500/40 px-3 py-2 text-sm text-white"
                        />
                        <button
                          onClick={async () => {
                            await onSaveEdit(item.queue_id, editHook, editBody);
                            setEditingId(null);
                          }}
                          className="px-3.5 py-1.5 rounded-lg bg-cyan-500 text-slate-950 text-xs font-bold"
                        >
                          Save Payload
                        </button>
                      </div>
                    ) : (
                      <pre className="whitespace-pre-wrap font-sans text-sm text-slate-200 bg-slate-950/80 border border-cyan-500/15 rounded-lg p-3.5 leading-relaxed">
                        {item.body}
                      </pre>
                    )}

                    {/* Platform Selector */}
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-telemetry text-[11px] text-slate-400 mr-1">
                        API Channels:
                      </span>
                      {ALL_PLATFORMS.map((p) => {
                        const linked = isPlatformLinked(p.id);
                        const enabled = linked && activePlatforms.includes(p.id);
                        return (
                          <button
                            key={p.id}
                            onClick={() => {
                              if (!linked) {
                                onRequireLogin(p.label);
                                return;
                              }
                              onTogglePlatform(item, p.id);
                            }}
                            title={
                              linked
                                ? `Toggle ${p.label}`
                                : `${p.label} is not linked. Click to log in in Settings.`
                            }
                            className={`px-2.5 py-1 rounded text-[11px] border transition ${
                              enabled
                                ? "bg-cyan-500/15 border-cyan-400/50 text-cyan-200"
                                : linked
                                ? "bg-slate-950 border-slate-800 text-slate-400"
                                : "bg-slate-950/60 border-amber-500/30 text-amber-300/70"
                            }`}
                          >
                            {p.label}
                            {!linked ? " (Login)" : ""}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Media Preview */}
                  {item.media_url ? (
                    <div className="rounded-lg border border-cyan-500/20 bg-black overflow-hidden">
                      {item.media_type === "video" ? (
                        <video
                          src={item.media_url}
                          controls
                          preload="metadata"
                          className="w-full max-h-52 object-contain bg-black"
                        />
                      ) : (
                        <img
                          src={item.media_url}
                          alt={item.title_or_hook}
                          className="w-full max-h-52 object-contain"
                        />
                      )}
                    </div>
                  ) : null}
                </div>

                {/* Action Bar: Personal FB Browser Agent + Copy/Download + API Publish */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-cyan-500/15">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={() => {
                        if (!integrations.fbBrowser) {
                          onRequireLogin("Facebook");
                          return;
                        }
                        onBrowserPostFeed(item);
                      }}
                      disabled={isFeedBusy}
                      className={`px-3 py-1.5 rounded-lg border disabled:opacity-50 text-xs font-semibold flex items-center gap-1.5 ${
                        integrations.fbBrowser
                          ? "bg-blue-600/25 hover:bg-blue-600/35 border-blue-400/60 text-blue-100 shadow-[0_0_12px_rgba(59,130,246,0.2)]"
                          : "bg-slate-900/70 border-amber-500/30 text-amber-200/80"
                      }`}
                    >
                      <Bot className="h-3.5 w-3.5 text-blue-300" />
                      {isFeedBusy
                        ? "BROWSER-04 Running..."
                        : !integrations.fbBrowser
                        ? "FB Feed (Login)"
                        : fbBrowserAutoSubmit
                        ? "Auto-Post Feed"
                        : "FB Feed Agent"}
                    </button>

                    {groups.length > 0 ? (
                      <div className="flex items-center gap-1.5 bg-slate-950 border border-indigo-500/30 rounded-lg px-2 py-1">
                        <Users className="h-3.5 w-3.5 text-indigo-300" />
                        <select
                          value={selectedGroup?.id || ""}
                          onChange={(e) =>
                            setSelectedGroupByItem((prev) => ({
                              ...prev,
                              [item.queue_id]: e.target.value
                            }))
                          }
                          className="bg-transparent text-xs text-slate-200 focus:outline-none max-w-[160px]"
                        >
                          {groups.map((g) => (
                            <option key={g.id} value={g.id} className="bg-slate-900">
                              {g.name}
                            </option>
                          ))}
                        </select>
                        <button
                          onClick={() => {
                            if (selectedGroup) {
                              onBrowserPostGroup(item, selectedGroup.url, selectedGroup.name);
                            }
                          }}
                          disabled={isGroupBusy || !selectedGroup}
                          className="px-2.5 py-1 rounded bg-indigo-500/25 hover:bg-indigo-500/35 border border-indigo-400/50 text-xs font-semibold text-indigo-100 flex items-center gap-1"
                        >
                          <Bot className="h-3 w-3" />
                          {isGroupBusy ? "Running..." : "FB Group Agent"}
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={onGoToGroupsSettings}
                        className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-slate-300 flex items-center gap-1.5"
                      >
                        <Users className="h-3.5 w-3.5" />
                        Add FB Groups
                      </button>
                    )}

                    <button
                      onClick={() => {
                        if (!integrations.liBrowser) {
                          onRequireLogin("LinkedIn");
                          return;
                        }
                        onBrowserPostLinkedInCompany(item);
                      }}
                      disabled={isLiBusy}
                      className={`px-3 py-1.5 rounded-lg border disabled:opacity-50 text-xs font-semibold flex items-center gap-1.5 ${
                        integrations.liBrowser
                          ? "bg-sky-600/25 hover:bg-sky-600/35 border-sky-400/60 text-sky-100"
                          : "bg-slate-900/70 border-amber-500/30 text-amber-200/80"
                      }`}
                    >
                      <Bot className="h-3.5 w-3.5 text-sky-300" />
                      {isLiBusy
                        ? "BROWSER-04 Running..."
                        : !integrations.liBrowser
                        ? "LinkedIn (Login)"
                        : fbBrowserAutoSubmit
                        ? "Auto-Post LinkedIn"
                        : "LinkedIn Page Agent"}
                    </button>

                    <button
                      onClick={() => handleCopy(item)}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-slate-200 flex items-center gap-1.5"
                    >
                      {copiedId === item.queue_id ? (
                        <>
                          <ClipboardCheck className="h-3.5 w-3.5 text-emerald-400" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Copy
                        </>
                      )}
                    </button>

                    {item.media_url && (
                      <button
                        onClick={() => onDownloadMedia(item)}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-slate-200 flex items-center gap-1.5"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Media
                      </button>
                    )}

                    {item.target_url && (
                      <a
                        href={item.target_url}
                        target="_blank"
                        rel="noreferrer"
                        className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-slate-300 flex items-center gap-1"
                      >
                        <ExternalLink className="h-3 w-3" />
                        Thread
                      </a>
                    )}
                  </div>

                  {/* Approval & Direct API Dispatch */}
                  <div className="flex flex-wrap items-center gap-2">
                    {item.status !== "approved" && item.status !== "published" && (
                      <button
                        onClick={() => onUpdateStatus(item.queue_id, "approved")}
                        disabled={busy === item.queue_id}
                        className="px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/40 text-xs font-medium text-emerald-200 flex items-center gap-1"
                      >
                        <Check className="h-3.5 w-3.5" />
                        Approve
                      </button>
                    )}
                    {item.status !== "rejected" && item.status !== "published" && (
                      <button
                        onClick={() => onUpdateStatus(item.queue_id, "rejected")}
                        disabled={busy === item.queue_id}
                        className="px-3 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-xs font-medium text-rose-300 flex items-center gap-1"
                      >
                        <X className="h-3.5 w-3.5" />
                        Reject
                      </button>
                    )}
                    {item.status !== "published" ? (
                      <button
                        onClick={() => {
                          if (!anyPlatformLinked) {
                            onRequireLogin("at least one social account (Facebook, LinkedIn, Instagram, or Reddit)");
                            return;
                          }
                          onPublish(item);
                        }}
                        disabled={busy === item.queue_id}
                        className={`px-3.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 ${
                          anyPlatformLinked
                            ? "bg-cyan-500/20 hover:bg-cyan-500/30 border-cyan-400/60 text-cyan-100"
                            : "bg-slate-900/70 border-amber-500/40 text-amber-200"
                        }`}
                      >
                        <Send className="h-3.5 w-3.5" />
                        {busy === item.queue_id
                          ? "Dispatching..."
                          : anyPlatformLinked
                          ? "API Dispatch"
                          : "API Dispatch (Login Required)"}
                      </button>
                    ) : (
                      <span className="font-telemetry text-xs text-emerald-300 flex items-center gap-1">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Dispatched
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
