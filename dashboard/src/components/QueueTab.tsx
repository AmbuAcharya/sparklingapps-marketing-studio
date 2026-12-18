"use client";

import { useState } from "react";
import {
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  ImagePlus,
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
  publishingQueueIds: string[];
  autoPostEnabled: boolean;
  setAutoPostEnabled: (v: boolean) => void;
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
  onSaveEdit: (
    queueId: string,
    title_or_hook: string,
    body: string,
    media_url?: string,
    media_type?: "image" | "video" | "none"
  ) => Promise<void>;
  onDeleteItem: (queueId: string) => void;
  onTogglePlatform: (item: QueueItem, platform: string) => void;
  onPublish: (item: QueueItem) => void;
  onCopyCaption: (item: QueueItem) => void;
  onEditImage: (item: QueueItem) => void;
  onBrowserPostGroup: (item: QueueItem, groupUrl: string, groupName: string) => void;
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
  publishingQueueIds,
  autoPostEnabled,
  setAutoPostEnabled,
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
  onEditImage,
  onBrowserPostGroup,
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
  const [editMediaUrl, setEditMediaUrl] = useState("");
  const [editMediaType, setEditMediaType] = useState<"image" | "video" | "none">("none");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [selectedGroupByItem, setSelectedGroupByItem] = useState<Record<string, string>>({});

  const approvedCount = queue.filter((q) => q.status === "approved").length;

  async function handleComposeSubmit(e: React.FormEvent) {
    e.preventDefault();
    const ok = await onComposePost({
      app_id: selectedApp === "all" ? composeAppId : selectedApp,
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

  return (
    <div className="space-y-5">
      {/* Header & Main Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl md:text-2xl font-bold text-white">Posts &amp; Queue</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Create, review, edit images, and publish to connected social platforms in the background.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Auto-Post On/Off Switch */}
          <button
            type="button"
            role="switch"
            aria-checked={autoPostEnabled}
            onClick={() => setAutoPostEnabled(!autoPostEnabled)}
            title="ON publishes automatically. OFF opens drafts in browser for final review."
            className={`px-3 py-2 rounded-lg text-xs font-medium border flex items-center gap-2 transition-all ${
              autoPostEnabled
                ? "border-emerald-400/60 bg-emerald-500/15 text-emerald-200"
                : "border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500"
            }`}
          >
            <ShieldCheck className="h-4 w-4" />
            <span>Auto-Post: {autoPostEnabled ? "ON" : "OFF"}</span>
            <span
              className={`inline-flex h-4 w-7 items-center rounded-full p-0.5 transition-colors ${
                autoPostEnabled ? "bg-emerald-500" : "bg-slate-700"
              }`}
            >
              <span
                className={`h-3 w-3 rounded-full bg-white transition-transform ${
                  autoPostEnabled ? "translate-x-3" : "translate-x-0"
                }`}
              />
            </span>
          </button>

          <button
            onClick={() => setComposerOpen((v) => !v)}
            className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-white flex items-center gap-1.5"
          >
            <Plus className="h-4 w-4 text-cyan-400" />
            New Post
          </button>

          <button
            onClick={onGenerateBatch}
            disabled={busy === "generate"}
            className="px-3.5 py-2 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/60 disabled:opacity-50 text-xs font-semibold text-cyan-100 flex items-center gap-1.5"
          >
            <Sparkles className="h-4 w-4 text-cyan-300" />
            {busy === "generate" ? "Generating..." : "Generate 5 Posts"}
          </button>

          {approvedCount > 0 && (
            <button
              onClick={onPublishAllApproved}
              className="px-3.5 py-2 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/60 text-xs font-semibold text-emerald-100 flex items-center gap-1.5"
            >
              <Send className="h-4 w-4 text-emerald-300" />
              Publish Approved ({approvedCount})
            </button>
          )}
        </div>
      </div>

      {/* Simple Connected Accounts Summary */}
      <div className="rounded-xl bg-slate-900/70 border border-slate-800 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-slate-400">Accounts:</span>
        <div className="flex flex-wrap items-center gap-2">
          {ALL_PLATFORMS.map((p) => {
            const linked = isPlatformLinked(p.id);
            return (
              <button
                key={p.id}
                onClick={() => onRequireLogin(p.label)}
                className={`px-2.5 py-1 rounded-full text-[11px] border flex items-center gap-1.5 transition ${
                  linked
                    ? "border-emerald-400/40 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20"
                    : "border-amber-400/40 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20"
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    linked ? "bg-emerald-400" : "bg-amber-400"
                  }`}
                />
                {p.label}: {linked ? "Connected" : "Connect"}
              </button>
            );
          })}
        </div>
      </div>

      {/* New Post Composer */}
      {composerOpen && (
        <form
          onSubmit={handleComposeSubmit}
          className="rounded-xl bg-slate-900/80 border border-cyan-500/30 p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white">Create Post</h3>
            <button
              type="button"
              onClick={() => setComposerOpen(false)}
              className="text-xs text-slate-400 hover:text-white"
            >
              Close
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] text-slate-400 block mb-1">App</label>
              <select
                value={selectedApp === "all" ? composeAppId : selectedApp}
                onChange={(e) => setComposeAppId(e.target.value)}
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white"
              >
                {apps.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[11px] text-slate-400 block mb-1">Headline</label>
              <input
                value={composeHook}
                onChange={(e) => setComposeHook(e.target.value)}
                placeholder="Post title or hook..."
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white"
              />
            </div>
          </div>

          <div>
            <label className="text-[11px] text-slate-400 block mb-1">Caption</label>
            <textarea
              required
              rows={4}
              value={composeBody}
              onChange={(e) => setComposeBody(e.target.value)}
              placeholder="Write your post copy, store links, and hashtags..."
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-end">
            <div>
              <label className="text-[11px] text-slate-400 block mb-1">Attach Media</label>
              <select
                value={composeMediaUrl}
                onChange={(e) => {
                  const val = e.target.value;
                  setComposeMediaUrl(val);
                  const found = mediaAssets.find((m) => m.url === val);
                  setComposeMediaType(found ? found.type : "none");
                }}
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white"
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
              <label className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-slate-600 bg-slate-950 px-3 py-2 text-xs text-slate-300 hover:border-cyan-400 cursor-pointer">
                <Upload className="h-4 w-4 text-cyan-400" />
                <span>{busy === "upload" ? "Uploading..." : "Upload Image or Video"}</span>
                <input
                  type="file"
                  accept="image/*,video/mp4"
                  onChange={handleUpload}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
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
                        ? "bg-cyan-500/20 border-cyan-400/60 text-cyan-100"
                        : "bg-slate-950 border-slate-700 text-slate-400"
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>

            <button
              type="submit"
              disabled={busy === "compose"}
              className="px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold"
            >
              {busy === "compose" ? "Adding..." : "Add to Queue"}
            </button>
          </div>
        </form>
      )}

      {/* Filter Tabs */}
      <div className="flex flex-wrap gap-2">
        {(["pending_approval", "approved", "published", "rejected", "all"] as const).map((s) => (
          <button
            key={s}
            onClick={() => setStatusFilter(s)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition ${
              statusFilter === s
                ? "bg-cyan-500/20 border-cyan-400/60 text-cyan-100"
                : "bg-slate-900 border-slate-800 text-slate-400 hover:text-white"
            }`}
          >
            {s === "pending_approval"
              ? "Pending"
              : s.charAt(0).toUpperCase() + s.slice(1)}
          </button>
        ))}
      </div>

      {/* Queue List */}
      {filteredQueue.length === 0 ? (
        <div className="rounded-xl bg-slate-900/60 border border-slate-800 p-10 text-center text-slate-400 text-sm">
          No posts in this view. Click <strong className="text-white">Generate 5 Posts</strong> or{" "}
          <strong className="text-white">New Post</strong>.
        </div>
      ) : (
        <div className="grid gap-4">
          {filteredQueue.map((item) => {
            const isEditing = editingId === item.queue_id;
            const selectedGroup = getSelectedGroup(item.queue_id);
            const activePlatforms = item.platforms || ["facebook", "linkedin"];
            const isPublishingItem = publishingQueueIds.includes(item.queue_id);
            const isGroupBusy = busy === `fb-group-${item.queue_id}`;
            const hasImage = Boolean(item.media_url && item.media_type !== "video");

            return (
              <div
                key={item.queue_id}
                className="rounded-xl bg-slate-900/75 border border-slate-800 p-5 flex flex-col gap-4"
              >
                {/* Card Header */}
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] mb-1">
                      <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-medium">
                        {apps.find((a) => a.id === item.app_id)?.name || item.app_id}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded border capitalize ${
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
                        setEditMediaUrl(item.media_url || "");
                        setEditMediaType(item.media_type || (item.media_url ? "image" : "none"));
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-700 text-xs text-slate-300 flex items-center gap-1"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      {isEditing ? "Cancel" : "Edit"}
                    </button>
                    <button
                      onClick={() => handleCopy(item)}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-700 text-xs text-slate-300 flex items-center gap-1"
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
                    <button
                      onClick={() => onDeleteItem(item.queue_id)}
                      disabled={busy === item.queue_id}
                      className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-300"
                      title="Delete post"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Body & Media */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
                  <div className={item.media_url ? "lg:col-span-2 space-y-3" : "lg:col-span-3 space-y-3"}>
                    {isEditing ? (
                      <div className="space-y-3">
                        <input
                          value={editHook}
                          onChange={(e) => setEditHook(e.target.value)}
                          placeholder="Post headline..."
                          className="w-full rounded-lg bg-slate-950 border border-cyan-500/40 px-3 py-2 text-sm text-white"
                        />
                        <textarea
                          rows={5}
                          value={editBody}
                          onChange={(e) => setEditBody(e.target.value)}
                          placeholder="Post caption..."
                          className="w-full rounded-lg bg-slate-950 border border-cyan-500/40 px-3 py-2 text-sm text-white"
                        />

                        {/* Replace / Choose / Upload Post Media */}
                        <div className="rounded-lg bg-slate-950/80 border border-slate-800 p-3 space-y-2.5">
                          <div className="text-[11px] font-medium text-slate-300">
                            Replace or Attach Media
                          </div>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 items-center">
                            <select
                              value={editMediaUrl}
                              onChange={(e) => {
                                const val = e.target.value;
                                setEditMediaUrl(val);
                                const found = mediaAssets.find((m) => m.url === val);
                                setEditMediaType(
                                  val ? found?.type || (/\.(mp4|mov|webm)/i.test(val) ? "video" : "image") : "none"
                                );
                              }}
                              className="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-1.5 text-xs text-white"
                            >
                              <option value="">No media (text only)</option>
                              {editMediaUrl && !mediaAssets.some((m) => m.url === editMediaUrl) && (
                                <option value={editMediaUrl}>Current attached media</option>
                              )}
                              {mediaAssets.map((m) => (
                                <option key={m.url} value={m.url}>
                                  [{m.type.toUpperCase()}] {m.name}
                                </option>
                              ))}
                            </select>

                            <div className="flex items-center gap-2">
                              <label className="flex-1 flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-slate-600 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 hover:border-cyan-400 cursor-pointer">
                                <Upload className="h-3.5 w-3.5 text-cyan-400" />
                                <span>{busy === "upload" ? "Uploading..." : "Upload Replacement"}</span>
                                <input
                                  type="file"
                                  accept="image/*,video/mp4"
                                  onChange={async (e) => {
                                    const file = e.target.files?.[0];
                                    if (!file) return;
                                    const asset = await onUploadFile(file);
                                    if (asset) {
                                      setEditMediaUrl(asset.url);
                                      setEditMediaType(asset.type);
                                    }
                                    e.target.value = "";
                                  }}
                                  className="hidden"
                                />
                              </label>
                              {editMediaUrl && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditMediaUrl("");
                                    setEditMediaType("none");
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-xs text-rose-300"
                                >
                                  Remove
                                </button>
                              )}
                            </div>
                          </div>
                          {editMediaUrl && (
                            <div className="pt-1">
                              {editMediaType === "video" ? (
                                <video
                                  src={editMediaUrl}
                                  controls
                                  className="max-h-36 rounded border border-slate-800 bg-black"
                                />
                              ) : (
                                <img
                                  src={editMediaUrl}
                                  alt="Selected media preview"
                                  className="max-h-36 rounded border border-slate-800 bg-black object-contain"
                                />
                              )}
                            </div>
                          )}
                        </div>

                        <button
                          onClick={async () => {
                            await onSaveEdit(
                              item.queue_id,
                              editHook,
                              editBody,
                              editMediaUrl,
                              editMediaType
                            );
                            setEditingId(null);
                          }}
                          className="px-4 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold"
                        >
                          Save Changes
                        </button>
                      </div>
                    ) : (
                      <pre className="whitespace-pre-wrap font-sans text-sm text-slate-200 bg-slate-950/70 border border-slate-800 rounded-lg p-3.5 leading-relaxed">
                        {item.body}
                      </pre>
                    )}

                    {/* Target Platforms */}
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs text-slate-400 mr-1">Publish to:</span>
                      {ALL_PLATFORMS.map((p) => {
                        const linked = isPlatformLinked(p.id);
                        const enabled = activePlatforms.includes(p.id);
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
                                : `Connect ${p.label} in Connections & Keys`
                            }
                            className={`px-2.5 py-1 rounded-md text-xs border transition flex items-center gap-1.5 ${
                              enabled && linked
                                ? "bg-cyan-500/20 border-cyan-400/60 text-cyan-100"
                                : linked
                                ? "bg-slate-950 border-slate-700 text-slate-400 hover:text-white"
                                : "bg-slate-950/60 border-amber-500/30 text-amber-300/80"
                            }`}
                          >
                            {p.label}
                            {!linked && <span className="text-[10px]">(Connect)</span>}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Media Preview + Edit Image */}
                  {item.media_url && (
                    <div className="rounded-lg border border-slate-800 bg-black overflow-hidden space-y-2 p-2">
                      {item.media_type === "video" ? (
                        <video
                          src={item.media_url}
                          controls
                          preload="metadata"
                          className="w-full max-h-52 object-contain rounded"
                        />
                      ) : (
                        <img
                          src={item.media_url}
                          alt={item.title_or_hook}
                          className="w-full max-h-52 object-contain rounded"
                        />
                      )}
                      {hasImage && (
                        <button
                          type="button"
                          onClick={() => onEditImage(item)}
                          className="w-full py-1.5 rounded-md bg-slate-900 hover:bg-slate-800 border border-cyan-500/40 text-xs font-medium text-cyan-200 flex items-center justify-center gap-1.5"
                        >
                          <ImagePlus className="h-3.5 w-3.5" />
                          Edit Image
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Publish Results Badge Row */}
                {item.publish_results && Object.keys(item.publish_results).length > 0 && (
                  <div className="flex flex-wrap gap-2 text-[11px]">
                    {Object.entries(item.publish_results).map(([plat, result]) => (
                      <span
                        key={plat}
                        className="px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-300"
                      >
                        {plat}: {result}
                      </span>
                    ))}
                  </div>
                )}

                {/* Bottom Actions */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-800">
                  <div className="flex flex-wrap items-center gap-2">
                    {groups.length > 0 && (
                      <div className="flex items-center gap-1.5 bg-slate-950 border border-slate-700 rounded-lg px-2 py-1">
                        <Users className="h-3.5 w-3.5 text-indigo-300" />
                        <select
                          value={selectedGroup?.id || ""}
                          onChange={(e) =>
                            setSelectedGroupByItem((prev) => ({
                              ...prev,
                              [item.queue_id]: e.target.value
                            }))
                          }
                          className="bg-transparent text-xs text-slate-200 focus:outline-none max-w-[150px]"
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
                          className="px-2 py-1 rounded bg-indigo-500/20 hover:bg-indigo-500/30 text-xs text-indigo-200"
                        >
                          {isGroupBusy ? "Posting..." : "Post to Group"}
                        </button>
                      </div>
                    )}
                  </div>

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
                        onClick={() => onPublish(item)}
                        disabled={isPublishingItem}
                        className="px-4 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 text-xs font-bold flex items-center gap-1.5"
                      >
                        <Send className="h-3.5 w-3.5" />
                        {isPublishingItem
                          ? "Publishing..."
                          : autoPostEnabled
                          ? "Publish Now"
                          : "Open Drafts"}
                      </button>
                    ) : (
                      <span className="text-xs text-emerald-300 flex items-center gap-1 font-medium">
                        <CheckCircle2 className="h-4 w-4" />
                        Published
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
