"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Loader2, XCircle } from "lucide-react";
import { ClipsTab } from "@/components/ClipsTab";
import { DiscoveryTab } from "@/components/DiscoveryTab";
import { GamesTab } from "@/components/GamesTab";
import { ImageEditorModal } from "@/components/ImageEditorModal";
import { KeyWarningBanner } from "@/components/KeyWarningBanner";
import { QueueTab } from "@/components/QueueTab";
import { SettingsTab } from "@/components/SettingsTab";
import { Sidebar } from "@/components/Sidebar";
import {
  AppConfig,
  DiscussionItem,
  FacebookGroup,
  IntegrationStatus,
  MediaAsset,
  PublishJob,
  QueueItem,
  TabId
} from "@/types/dashboard";

export default function DashboardPage() {
  const [tab, setTab] = useState<TabId>("queue");

  const [apps, setApps] = useState<AppConfig[]>([]);
  const [selectedAppId, setSelectedAppId] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("pending_approval");
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [discussions, setDiscussions] = useState<DiscussionItem[]>([]);
  const [mediaAssets, setMediaAssets] = useState<MediaAsset[]>([]);
  const [fbGroups, setFbGroups] = useState<FacebookGroup[]>([]);

  const [integrations, setIntegrations] = useState<IntegrationStatus>({
    gemini: false,
    facebook: false,
    fbBrowser: false,
    linkedin: false,
    brave: false,
    ayrshare: false,
    webhook: false
  });

  const [autoPostEnabled, setAutoPostEnabled] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [awaitingLoginUntil, setAwaitingLoginUntil] = useState<number>(0);

  // Background publishing state (allows switching tabs while publishing)
  const [publishJob, setPublishJob] = useState<PublishJob | null>(null);
  const [publishingQueueIds, setPublishingQueueIds] = useState<string[]>([]);

  // Background image forge state
  const [forgeBusy, setForgeBusy] = useState<string | null>(null);
  const [forgeStatus, setForgeStatus] = useState<string | null>(null);
  const [forgeProgress, setForgeProgress] = useState<{
    percent: number;
    stage: string;
    detail: string;
  } | null>(null);

  // Image editor modal target
  const [editorTarget, setEditorTarget] = useState<{
    mediaUrl: string;
    name: string;
    appId: string;
    queueId?: string;
  } | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("sparkling_auto_post");
      if (saved === "true") setAutoPostEnabled(true);
    } catch {
      // ignore
    }
  }, []);

  const handleToggleAutoPost = useCallback((next: boolean) => {
    setAutoPostEnabled(next);
    try {
      localStorage.setItem("sparkling_auto_post", String(next));
    } catch {
      // ignore
    }
  }, []);

  const refreshAll = useCallback(async () => {
    const appQuery = selectedAppId === "all" ? "" : `?app_id=${encodeURIComponent(selectedAppId)}`;
    const [appsRes, queueRes, discRes, mediaRes, settingsRes, groupsRes] = await Promise.all([
      fetch("/api/apps").then((r) => r.json()),
      fetch(`/api/queue${appQuery}`).then((r) => r.json()),
      fetch(`/api/discovery${appQuery}`).then((r) => r.json()),
      fetch(`/api/media${appQuery}`).then((r) => r.json()),
      fetch("/api/settings").then((r) => r.json()),
      fetch("/api/groups").then((r) => r.json())
    ]);

    setApps(appsRes.apps || []);
    setQueue(queueRes.queue || []);
    setDiscussions(discRes.discussions || []);
    setMediaAssets(mediaRes.assets || []);
    if (settingsRes.integrations) setIntegrations(settingsRes.integrations);
    setFbGroups(groupsRes.groups || []);
  }, [selectedAppId]);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  // Automatically poll connection status right after user opens a browser login window
  useEffect(() => {
    if (Date.now() > awaitingLoginUntil) return;
    const timer = setInterval(async () => {
      if (Date.now() > awaitingLoginUntil) {
        clearInterval(timer);
        return;
      }
      try {
        const res = await fetch("/api/settings", { cache: "no-store" }).then((r) => r.json());
        if (res.integrations) setIntegrations(res.integrations);
      } catch {
        // ignore transient poll error
      }
    }, 2500);
    return () => clearInterval(timer);
  }, [awaitingLoginUntil]);

  const activeTargetAppId =
    selectedAppId === "all" ? apps[0]?.id || "demon-dungeon" : selectedAppId;

  function pollPublishJob(jobId: string, queueIds: string[]) {
    setPublishingQueueIds((prev) => Array.from(new Set([...prev, ...queueIds])));
    const timer = setInterval(async () => {
      try {
        const res = await fetch(`/api/publish?jobId=${encodeURIComponent(jobId)}`, {
          cache: "no-store"
        }).then((r) => r.json());
        if (!res.ok || !res.job) {
          clearInterval(timer);
          setPublishingQueueIds((prev) => prev.filter((id) => !queueIds.includes(id)));
          return;
        }
        setPublishJob(res.job);
        if (res.job.done) {
          clearInterval(timer);
          setPublishingQueueIds((prev) => prev.filter((id) => !queueIds.includes(id)));
          await refreshAll();
        }
      } catch {
        clearInterval(timer);
        setPublishingQueueIds((prev) => prev.filter((id) => !queueIds.includes(id)));
      }
    }, 1000);
  }

  async function handleGeneratePosts() {
    setBusy("generate");
    setBanner(null);

    const rawRes = await fetch("/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ app_id: activeTargetAppId, count: 5 })
    });
    const res = await rawRes.json();

    setBusy(null);
    if (!rawRes.ok || res.error) {
      setBanner(
        res.error || "Gemini API key is required. Add your own key in Connections & Keys."
      );
      return;
    }

    const count = res.added_count || 0;
    const sources: string[] = Array.isArray(res.store_sources) ? res.store_sources : [];
    const sourceNote = sources.length
      ? ` (read ${sources.map((s) => (s === "playstore" ? "Google Play" : "App Store")).join(" & ")})`
      : "";
    setBanner(`Generated ${count} posts with Gemini${sourceNote}.`);
    await refreshAll();
  }

  async function handleRunDiscovery() {
    setBusy("discovery");
    setBanner(null);
    const res = await fetch("/api/discovery", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ app_id: activeTargetAppId })
    }).then((r) => r.json());

    setBusy(null);
    const queued = res.queued_replies || 0;
    setBanner(`Found ${res.discovered_count || 0} threads and queued ${queued} replies.`);
    await refreshAll();
  }

  async function handleComposePost(payload: {
    app_id: string;
    title_or_hook: string;
    body: string;
    media_url: string;
    media_type: "image" | "video" | "none";
    platforms: string[];
  }): Promise<boolean> {
    setBusy("compose");
    const res = await fetch("/api/queue", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...payload,
        channel: "social_post",
        target_name: payload.platforms.join(", ")
      })
    }).then((r) => r.json());
    setBusy(null);
    if (res.ok || res.item) {
      setBanner("Post added to queue.");
      await refreshAll();
      return true;
    }
    setBanner(`Failed to queue post: ${res.error || "Unknown error"}`);
    return false;
  }

  async function handleUploadFile(file: File): Promise<MediaAsset | null> {
    setBusy("upload");
    const form = new FormData();
    form.append("file", file);
    form.append("app_id", activeTargetAppId);
    const res = await fetch("/api/media", { method: "POST", body: form }).then((r) => r.json());
    setBusy(null);
    if (res.ok) {
      const asset: MediaAsset = {
        name: res.name || file.name,
        url: res.url,
        type: res.type || (file.type.startsWith("video/") ? "video" : "image")
      };
      await refreshAll();
      return asset;
    }
    setBanner(`Upload failed: ${res.error}`);
    return null;
  }

  async function handleUpdateStatus(queueId: string, status: QueueItem["status"]) {
    setBusy(queueId);
    await fetch("/api/queue", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ queue_id: queueId, status })
    });
    setBusy(null);
    await refreshAll();
  }

  async function handleSaveEdit(
    queueId: string,
    title_or_hook: string,
    body: string,
    media_url?: string,
    media_type?: "image" | "video" | "none"
  ) {
    setBusy(queueId);
    await fetch("/api/queue", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        queue_id: queueId,
        title_or_hook,
        body,
        ...(media_url !== undefined ? { media_url } : {}),
        ...(media_type !== undefined ? { media_type } : {})
      })
    });
    setBusy(null);
    await refreshAll();
  }

  async function handleDeleteItem(queueId: string) {
    setBusy(queueId);
    await fetch(`/api/queue?queue_id=${encodeURIComponent(queueId)}`, { method: "DELETE" });
    setBusy(null);
    await refreshAll();
  }

  async function handleTogglePlatform(item: QueueItem, platform: string) {
    const current = item.platforms || ["facebook", "linkedin"];
    const next = current.includes(platform)
      ? current.filter((p) => p !== platform)
      : [...current, platform];
    await fetch("/api/queue", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ queue_id: item.queue_id, platforms: next })
    });
    await refreshAll();
  }

  async function handlePublish(item: QueueItem) {
    setBanner(null);
    const res = await fetch("/api/publish", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        queue_id: item.queue_id,
        platforms: item.platforms || ["facebook", "linkedin"],
        auto_submit: autoPostEnabled
      })
    }).then((r) => r.json());

    if (!res.ok || !res.jobId) {
      setBanner(`Publish failed: ${res.error || "Could not start publish job"}`);
      return;
    }

    setPublishJob(res.job);
    pollPublishJob(res.jobId, [item.queue_id]);
  }

  async function handlePublishAllApproved() {
    const approved = queue.filter((q) => q.status === "approved");
    if (approved.length === 0) return;

    const queueIds = approved.map((q) => q.queue_id);
    const res = await fetch("/api/publish", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        queue_ids: queueIds,
        auto_submit: autoPostEnabled
      })
    }).then((r) => r.json());

    if (!res.ok || !res.jobId) {
      setBanner(`Batch publish failed: ${res.error || "Could not start publish job"}`);
      return;
    }

    setPublishJob(res.job);
    pollPublishJob(res.jobId, queueIds);
  }

  async function handleCopyCaption(item: QueueItem) {
    try {
      await navigator.clipboard.writeText(item.body);
    } catch {
      setBanner("Clipboard blocked — please copy manually.");
    }
  }

  async function handleBrowserPostGroup(item: QueueItem, groupUrl: string, groupName: string) {
    setBusy(`fb-group-${item.queue_id}`);
    const res = await fetch("/api/facebook-browser", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "post_group",
        queue_id: item.queue_id,
        group_url: groupUrl,
        auto_submit: autoPostEnabled
      })
    }).then((r) => r.json());
    setBusy(null);
    setBanner(res.error ? `Group error: ${res.error}` : res.message || `Posted to ${groupName}`);
    await refreshAll();
  }

  async function connectSocialBrowser(endpoint: string, busyKey: string) {
    setBusy(busyKey);
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "login" })
    }).then((r) => r.json());
    setBusy(null);
    setAwaitingLoginUntil(Date.now() + 90_000);
    setBanner(res.error || res.message);
    await refreshAll();
  }

  async function resetSocialBrowser(endpoint: string, busyKey: string) {
    setBusy(busyKey);
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "reset" })
    }).then((r) => r.json());
    setBusy(null);
    setBanner(res.error || res.message);
    await refreshAll();
  }

  async function handleAddGame(payload: {
    name: string;
    genre: string;
    ios: string;
    android: string;
    instagram?: string;
  }) {
    await fetch("/api/apps", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: payload.name,
        genre: payload.genre || "Mobile Game",
        status: "active",
        links: {
          ios: payload.ios,
          android: payload.android,
          trailer: "",
          instagram: payload.instagram || ""
        },
        selling_points: ["Offline gameplay", "No ads"],
        discovery_keywords: [`${payload.name} offline mobile game`],
        hashtags: [`#${payload.name.replace(/\s+/g, "")}`, "#MobileGaming", "#IndieGame"]
      })
    });
    setBanner(`Added app "${payload.name}".`);
    await refreshAll();
  }

  async function handleToggleGameStatus(app: AppConfig) {
    const next = app.status === "active" ? "paused" : "active";
    await fetch("/api/apps", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: app.id, status: next })
    });
    await refreshAll();
  }

  async function handleAddGroup(name: string, url: string): Promise<boolean> {
    setBusy("add-group");
    const res = await fetch("/api/groups", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, url })
    }).then((r) => r.json());
    setBusy(null);
    if (res.ok) {
      setBanner(`Added group "${res.group.name}".`);
      await refreshAll();
      return true;
    }
    return false;
  }

  async function handleDeleteGroup(id: string) {
    await fetch(`/api/groups?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    await refreshAll();
  }

  async function handleSaveKeys(values: Record<string, string>) {
    const res = await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ values })
    }).then((r) => r.json());
    if (res.integrations) {
      setIntegrations(res.integrations);
      setBanner("API keys saved and validated.");
    }
  }

  async function handleSaveLinkedInCompanyUrl(url: string) {
    const res = await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ linkedin_company_url: url })
    }).then((r) => r.json());
    if (res.integrations) {
      setIntegrations(res.integrations);
      setBanner("Saved LinkedIn URL.");
    }
  }

  async function handleSaveRedditSubreddit(sub: string) {
    const res = await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reddit_default_subreddit: sub })
    }).then((r) => r.json());
    if (res.integrations) {
      setIntegrations(res.integrations);
      setBanner("Saved default Reddit subreddit.");
    }
  }

  async function handleStartForge(payload: {
    mode: "image" | "video";
    app_id: string;
    prompt: string;
    aspect: "9:16" | "16:9" | "1:1";
    reference_urls: string[];
    logo_url?: string;
    ios_url: string;
    android_url: string;
  }) {
    setForgeBusy(payload.mode);
    setForgeStatus(null);
    setForgeProgress({
      percent: 5,
      stage: "Generating Image",
      detail: "Sending references to Gemini..."
    });

    const startRes = await fetch("/api/media-forge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    }).then((r) => r.json());

    if (!startRes.ok || !startRes.jobId) {
      setForgeBusy(null);
      setForgeProgress(null);
      setForgeStatus(startRes.error || "Failed to start generation.");
      return;
    }

    const jobId: string = startRes.jobId;
    while (true) {
      await new Promise((r) => setTimeout(r, 1200));
      const pollRes = await fetch(`/api/media-forge?jobId=${encodeURIComponent(jobId)}`, {
        cache: "no-store"
      }).then((r) => r.json());

      if (!pollRes.ok || !pollRes.job) {
        setForgeBusy(null);
        setForgeProgress(null);
        setForgeStatus(pollRes.error || "Lost job status.");
        return;
      }

      const job = pollRes.job;
      setForgeProgress({
        percent: job.percent ?? 10,
        stage: job.stage || "Processing",
        detail: job.detail || ""
      });

      if (job.done) {
        setForgeBusy(null);
        setForgeProgress(null);
        if (job.error) {
          setForgeStatus(`Error: ${job.error}`);
        } else if (job.result) {
          const doneMsg = `Generated ${job.result.filename}`;
          setForgeStatus(doneMsg);
          setBanner(doneMsg);
          await refreshAll();
        }
        return;
      }
    }
  }

  const pendingCount = queue.filter((q) => q.status === "pending_approval").length;
  const approvedCount = queue.filter((q) => q.status === "approved").length;
  const filteredQueue =
    statusFilter === "all" ? queue : queue.filter((q) => q.status === statusFilter);

  return (
    <div className="min-h-screen flex flex-col md:flex-row">
      <Sidebar
        tab={tab}
        setTab={setTab}
        apps={apps}
        selectedApp={selectedAppId}
        setSelectedApp={setSelectedAppId}
        pendingCount={pendingCount}
        approvedCount={approvedCount}
        integrations={integrations}
      />

      <main className="flex-1 p-5 md:p-8 max-w-6xl w-full space-y-5">
        {/* Global Background Publishing Status Strip (visible across all tabs) */}
        {publishJob && (
          <div
            className={`rounded-xl border px-4 py-3 space-y-2 ${
              publishJob.done
                ? Object.keys(publishJob.errors || {}).length > 0 &&
                  Object.keys(publishJob.results || {}).length === 0
                  ? "border-rose-500/40 bg-rose-500/10"
                  : "border-emerald-400/40 bg-emerald-500/10"
                : "border-cyan-400/50 bg-slate-900/90"
            }`}
          >
            <div className="flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 font-semibold text-white">
                {!publishJob.done ? (
                  <Loader2 className="w-4 h-4 text-cyan-400 animate-spin" />
                ) : Object.keys(publishJob.results || {}).length > 0 ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                ) : (
                  <XCircle className="w-4 h-4 text-rose-400" />
                )}
                <span>{publishJob.stage}</span>
              </div>

              <div className="flex items-center gap-3">
                <span className="text-cyan-300 font-semibold">{publishJob.percent}%</span>
                {publishJob.done && (
                  <button
                    onClick={() => setPublishJob(null)}
                    className="text-slate-400 hover:text-white"
                  >
                    Dismiss
                  </button>
                )}
              </div>
            </div>

            {!publishJob.done && (
              <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-cyan-400 transition-all duration-300"
                  style={{ width: `${Math.min(100, Math.max(5, publishJob.percent))}%` }}
                />
              </div>
            )}

            <div className="text-xs text-slate-300">{publishJob.detail}</div>

            {Object.keys(publishJob.platformStatuses || {}).length > 0 && (
              <div className="flex flex-wrap gap-2 pt-0.5">
                {Object.entries(publishJob.platformStatuses).map(([plat, st]) => (
                  <span
                    key={plat}
                    className={`text-[11px] px-2 py-0.5 rounded border capitalize ${
                      st === "done"
                        ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                        : st === "draft"
                        ? "border-cyan-400/40 bg-cyan-500/15 text-cyan-200"
                        : st === "error"
                        ? "border-rose-400/40 bg-rose-500/15 text-rose-200"
                        : st === "posting"
                        ? "border-amber-400/50 bg-amber-500/15 text-amber-200"
                        : "border-slate-700 bg-slate-950 text-slate-400"
                    }`}
                  >
                    {plat}: {st}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Background Image Generation Progress across tabs */}
        {forgeProgress && tab !== "clips" && (
          <div className="rounded-xl border border-cyan-500/40 bg-slate-900/90 px-4 py-3 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-cyan-300 font-semibold">{forgeProgress.stage}</span>
              <span className="text-emerald-300 font-bold">{forgeProgress.percent}%</span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-cyan-400 transition-all duration-300"
                style={{ width: `${Math.min(100, Math.max(4, forgeProgress.percent))}%` }}
              />
            </div>
          </div>
        )}

        {banner && (
          <div className="rounded-xl border border-slate-700 bg-slate-900/90 text-slate-100 px-4 py-3 text-xs flex items-center justify-between gap-3">
            <span>{banner}</span>
            <button
              onClick={() => setBanner(null)}
              className="text-slate-400 hover:text-white shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {tab === "queue" && (
          <div className="space-y-4">
            <KeyWarningBanner
              title="GEMINI_API_KEY"
              detail={integrations.details?.gemini}
              onOpenSettings={() => setTab("settings")}
            />
            <QueueTab
              apps={apps}
              selectedApp={selectedAppId}
              queue={queue}
              filteredQueue={filteredQueue}
              statusFilter={statusFilter}
              setStatusFilter={setStatusFilter}
              mediaAssets={mediaAssets}
              groups={fbGroups}
              integrations={integrations}
              busy={busy}
              publishingQueueIds={publishingQueueIds}
              autoPostEnabled={autoPostEnabled}
              setAutoPostEnabled={handleToggleAutoPost}
              onGenerateBatch={handleGeneratePosts}
              onPublishAllApproved={handlePublishAllApproved}
              onComposePost={handleComposePost}
              onUploadFile={handleUploadFile}
              onUpdateStatus={handleUpdateStatus}
              onSaveEdit={handleSaveEdit}
              onDeleteItem={handleDeleteItem}
              onTogglePlatform={handleTogglePlatform}
              onPublish={handlePublish}
              onCopyCaption={handleCopyCaption}
              onEditImage={(item) => {
                if (!item.media_url) return;
                setEditorTarget({
                  mediaUrl: item.media_url,
                  name: item.title_or_hook || "post-image",
                  appId: item.app_id,
                  queueId: item.queue_id
                });
              }}
              onBrowserPostGroup={handleBrowserPostGroup}
              onRequireLogin={(platformLabel) => {
                setBanner(`Connect ${platformLabel} in Connections & Keys before publishing.`);
                setTab("settings");
              }}
            />
          </div>
        )}

        {tab === "clips" && (
          <ClipsTab
            apps={apps}
            selectedAppId={activeTargetAppId}
            mediaAssets={mediaAssets}
            onRefresh={refreshAll}
            integrations={integrations}
            onOpenSettings={() => setTab("settings")}
            forgeBusy={forgeBusy}
            forgeStatus={forgeStatus}
            forgeProgress={forgeProgress}
            onStartForge={handleStartForge}
            onEditMediaImage={(mediaUrl, name) => {
              setEditorTarget({
                mediaUrl,
                name,
                appId: activeTargetAppId
              });
            }}
            onQuickQueueMedia={async (mediaUrl, mediaType, title) => {
              const targetApp = apps.find((a) => a.id === activeTargetAppId) || apps[0];
              const body = targetApp
                ? `${title} — Play ${targetApp.name} 100% offline with zero ads!\n\niOS: ${targetApp.links.ios}\nAndroid: ${targetApp.links.android}\n\n${targetApp.hashtags.join(" ")}`
                : title;
              await handleComposePost({
                app_id: activeTargetAppId,
                title_or_hook: title,
                body,
                media_url: mediaUrl,
                media_type: mediaType,
                platforms: ["facebook", "linkedin"]
              });
              setTab("queue");
            }}
            onDeleteMedia={async (url, name) => {
              await fetch(`/api/media?url=${encodeURIComponent(url)}`, { method: "DELETE" });
              setBanner(`Deleted "${name}".`);
              await refreshAll();
            }}
            onClearAllMedia={async () => {
              const target = selectedAppId === "all" ? "all" : activeTargetAppId;
              const res = await fetch(
                `/api/media?app_id=${encodeURIComponent(target)}&all=true`,
                { method: "DELETE" }
              ).then((r) => r.json());
              setBanner(`Cleared ${res.deleted || 0} media file(s).`);
              await refreshAll();
            }}
          />
        )}

        {tab === "discovery" && (
          <DiscoveryTab
            discussions={discussions}
            busy={busy}
            integrations={integrations}
            onOpenSettings={() => setTab("settings")}
            onRunDiscovery={handleRunDiscovery}
          />
        )}

        {tab === "games" && (
          <GamesTab
            apps={apps}
            onAddGame={handleAddGame}
            onToggleStatus={handleToggleGameStatus}
            onDeleteGame={async (app) => {
              const res = await fetch(`/api/apps?id=${encodeURIComponent(app.id)}`, {
                method: "DELETE"
              }).then((r) => r.json());
              if (res.ok) {
                if (selectedAppId === app.id) setSelectedAppId("all");
                setBanner(`Deleted "${app.name}".`);
                await refreshAll();
              }
            }}
          />
        )}

        {tab === "settings" && (
          <SettingsTab
            integrations={integrations}
            groups={fbGroups}
            busy={busy}
            onRefreshSettings={refreshAll}
            onSaveKeys={handleSaveKeys}
            onSaveLinkedInCompanyUrl={handleSaveLinkedInCompanyUrl}
            onSaveRedditSubreddit={handleSaveRedditSubreddit}
            onConnectFbBrowser={() => connectSocialBrowser("/api/facebook-browser", "fb-login")}
            onResetFbBrowser={() => resetSocialBrowser("/api/facebook-browser", "fb-reset")}
            onConnectLiBrowser={() => connectSocialBrowser("/api/linkedin-browser", "li-login")}
            onResetLiBrowser={() => resetSocialBrowser("/api/linkedin-browser", "li-reset")}
            onConnectRedditBrowser={() => connectSocialBrowser("/api/reddit-browser", "reddit-login")}
            onResetRedditBrowser={() => resetSocialBrowser("/api/reddit-browser", "reddit-reset")}
            onConnectIgBrowser={() => connectSocialBrowser("/api/instagram-browser", "ig-login")}
            onResetIgBrowser={() => resetSocialBrowser("/api/instagram-browser", "ig-reset")}
            onAddGroup={handleAddGroup}
            onDeleteGroup={handleDeleteGroup}
          />
        )}
      </main>

      {editorTarget && (
        <ImageEditorModal
          imageUrl={editorTarget.mediaUrl}
          imageName={editorTarget.name}
          appId={editorTarget.appId}
          canAiEdit={integrations.gemini}
          onClose={() => setEditorTarget(null)}
          onSaved={async (newUrl, newName) => {
            if (editorTarget.queueId) {
              await fetch("/api/queue", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  queue_id: editorTarget.queueId,
                  media_url: newUrl,
                  media_type: "image"
                })
              });
              setBanner("Updated post image.");
            } else {
              setBanner(`Saved edited image: ${newName}`);
            }
            await refreshAll();
          }}
        />
      )}
    </div>
  );
}
