"use client";

import { useCallback, useEffect, useState } from "react";
import { AgentHUD } from "@/components/AgentHUD";
import { AutomationsTab } from "@/components/AutomationsTab";
import { ClipsTab } from "@/components/ClipsTab";
import { DiscoveryTab } from "@/components/DiscoveryTab";
import { GamesTab } from "@/components/GamesTab";
import { KeyWarningBanner } from "@/components/KeyWarningBanner";
import { QueueTab } from "@/components/QueueTab";
import { SettingsTab } from "@/components/SettingsTab";
import { Sidebar } from "@/components/Sidebar";
import {
  AgentLogEntry,
  AppConfig,
  ClipMeta,
  DiscussionItem,
  FacebookGroup,
  IntegrationStatus,
  MediaAsset,
  QueueItem,
  SubagentId,
  SubagentNode,
  SubagentStatus,
  TabId
} from "@/types/dashboard";

const INITIAL_SUBAGENTS: SubagentNode[] = [
  {
    id: "COPY-01",
    codename: "Hook & Copy Synthesizer",
    role: "Gemini post generation",
    status: "STANDBY",
    lastTask: "Awaiting batch command"
  },
  {
    id: "RECON-02",
    codename: "Thread Recon Scout",
    role: "Reddit & forum discovery",
    status: "STANDBY",
    lastTask: "Ready to scan communities"
  },
  {
    id: "FORGE-03",
    codename: "Media Forge Engine",
    role: "9:16 & promo clip renderer",
    status: "STANDBY",
    lastTask: "Clips indexed & armed"
  },
  {
    id: "BROWSER-04",
    codename: "FB Browser Operative",
    role: "Personal Feed & Group Playwright",
    status: "STANDBY",
    lastTask: "Persistent Chromium ready"
  },
  {
    id: "DISPATCH-05",
    codename: "API Social Dispatcher",
    role: "Facebook Page & LinkedIn API",
    status: "STANDBY",
    lastTask: "Channel routes standing by"
  }
];

function nowTime() {
  return new Date().toLocaleTimeString([], { hour12: false });
}

export default function DashboardPage() {
  const [tab, setTab] = useState<TabId>("queue");
  const [coreMode, setCoreMode] = useState<"CYAN" | "CRIMSON">("CYAN");

  const [apps, setApps] = useState<AppConfig[]>([]);
  const [selectedAppId, setSelectedAppId] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("pending_approval");
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [discussions, setDiscussions] = useState<DiscussionItem[]>([]);
  const [clips, setClips] = useState<ClipMeta[]>([]);
  const [mediaAssets, setMediaAssets] = useState<MediaAsset[]>([]);
  const [fbGroups, setFbGroups] = useState<FacebookGroup[]>([]);
  const [videoStatus, setVideoStatus] = useState<{ exists: boolean; size_mb?: number }>({
    exists: false
  });

  const [integrations, setIntegrations] = useState<IntegrationStatus>({
    gemini: false,
    facebook: false,
    fbBrowser: false,
    linkedin: false,
    brave: false,
    ayrshare: false,
    webhook: false
  });

  const [fbBrowserAutoSubmit, setFbBrowserAutoSubmit] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("sparkling_auto_post");
      if (saved === "true") setFbBrowserAutoSubmit(true);
    } catch {
      // ignore
    }
  }, []);

  const handleToggleAutoPost = useCallback((next: boolean) => {
    setFbBrowserAutoSubmit(next);
    try {
      localStorage.setItem("sparkling_auto_post", String(next));
    } catch {
      // ignore
    }
  }, []);
  const [busy, setBusy] = useState<string | null>(null);
  const [clipLog, setClipLog] = useState<string>("");
  const [banner, setBanner] = useState<string | null>(null);
  const [forgeBusy, setForgeBusy] = useState<string | null>(null);
  const [forgeStatus, setForgeStatus] = useState<string | null>(null);
  const [forgeProgress, setForgeProgress] = useState<{
    percent: number;
    stage: string;
    detail: string;
  } | null>(null);

  const [subagents, setSubagents] = useState<SubagentNode[]>(INITIAL_SUBAGENTS);
  const [logs, setLogs] = useState<AgentLogEntry[]>([
    {
      id: "boot-1",
      timestamp: "ONLINE",
      agent: "CORE-OS",
      level: "info",
      message: "Marketing Command Core initialized. Subagent mesh online."
    }
  ]);

  const pushLog = useCallback(
    (agent: SubagentId | "CORE-OS", level: AgentLogEntry["level"], message: string) => {
      setLogs((prev) => [
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: nowTime(),
          agent,
          level,
          message
        },
        ...prev.slice(0, 30)
      ]);
    },
    []
  );

  const setAgentState = useCallback(
    (id: SubagentId, status: SubagentStatus, lastTask: string) => {
      setSubagents((prev) =>
        prev.map((s) => (s.id === id ? { ...s, status, lastTask } : s))
      );
    },
    []
  );

  const refreshAll = useCallback(async () => {
    const appQuery = selectedAppId === "all" ? "" : `?app_id=${encodeURIComponent(selectedAppId)}`;
    const [appsRes, queueRes, discRes, clipsRes, mediaRes, settingsRes, groupsRes] =
      await Promise.all([
        fetch("/api/apps").then((r) => r.json()),
        fetch(`/api/queue${appQuery}`).then((r) => r.json()),
        fetch(`/api/discovery${appQuery}`).then((r) => r.json()),
        fetch(`/api/clips${appQuery}`).then((r) => r.json()),
        fetch(`/api/media${appQuery}`).then((r) => r.json()),
        fetch("/api/settings").then((r) => r.json()),
        fetch("/api/groups").then((r) => r.json())
      ]);

    setApps(appsRes.apps || []);
    setQueue(queueRes.queue || []);
    setDiscussions(discRes.discussions || []);
    setClips(clipsRes.clips || []);
    if (clipsRes.videoStatus) setVideoStatus(clipsRes.videoStatus);
    setMediaAssets(mediaRes.assets || []);
    if (settingsRes.integrations) setIntegrations(settingsRes.integrations);
    setFbGroups(groupsRes.groups || []);
  }, [selectedAppId]);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  const activeTargetAppId =
    selectedAppId === "all" ? apps[0]?.id || "demon-dungeon" : selectedAppId;

  async function handleGeneratePosts() {
    setBusy("generate");
    setBanner(null);
    setAgentState("COPY-01", "EXECUTING", `Synthesizing 5 posts for ${activeTargetAppId}...`);
    pushLog("COPY-01", "info", `Generating 5 promotional payloads for ${activeTargetAppId}...`);

    const rawRes = await fetch("/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ app_id: activeTargetAppId, count: 5 })
    });
    const res = await rawRes.json();

    setBusy(null);
    if (!rawRes.ok || res.error) {
      const errMsg =
        res.error || "Gemini API key is required. Add your own key in Neural Links (Settings).";
      setAgentState("COPY-01", "ALERT", errMsg);
      pushLog("COPY-01", "error", errMsg);
      setBanner(errMsg);
      return;
    }

    const count = res.added_count || 0;
    setAgentState("COPY-01", "COMPLETE", `Queued ${count} payloads (${res.mode || "ai"})`);
    pushLog("COPY-01", "success", `Queued ${count} posts via ${res.mode || "gemini"}.`);
    setBanner(`COPY-01 generated ${count} live Gemini posts.`);
    await refreshAll();
  }

  async function handleRunDiscovery() {
    setBusy("discovery");
    setBanner(null);
    setAgentState("RECON-02", "EXECUTING", `Scanning communities for ${activeTargetAppId}...`);
    pushLog("RECON-02", "info", `Scanning Reddit threads for ${activeTargetAppId}...`);

    const res = await fetch("/api/discovery", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ app_id: activeTargetAppId })
    }).then((r) => r.json());

    setBusy(null);
    const queued = res.queued_replies || 0;
    setAgentState("RECON-02", "COMPLETE", `Found ${res.discovered_count || 0}, queued ${queued}`);
    pushLog(
      "RECON-02",
      "success",
      `Discovery (${res.search_mode || "demo"}): ${res.discovered_count || 0} threads, ${queued} replies queued.`
    );
    setBanner(
      `RECON-02 scanned (${res.search_mode || "demo"} mode): found ${res.discovered_count || 0} threads and queued ${queued} replies.`
    );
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
    if (res.ok) {
      pushLog("CORE-OS", "success", `Queued custom payload "${payload.title_or_hook || "Post"}".`);
      setBanner("Added custom payload to Mission Queue.");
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
    const res = await fetch("/api/clips/upload", { method: "POST", body: form }).then((r) =>
      r.json()
    );
    setBusy(null);
    if (res.ok) {
      const asset: MediaAsset = {
        name: file.name,
        url: res.media_url,
        type: file.type.startsWith("video/") ? "video" : "image"
      };
      pushLog("FORGE-03", "success", `Ingested media asset: ${file.name}`);
      await refreshAll();
      return asset;
    }
    setBanner(`Media upload failed: ${res.error}`);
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
    pushLog("CORE-OS", "info", `Updated ${queueId} -> ${status}`);
    await refreshAll();
  }

  async function handleSaveEdit(queueId: string, title_or_hook: string, body: string) {
    setBusy(queueId);
    await fetch("/api/queue", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ queue_id: queueId, title_or_hook, body })
    });
    setBusy(null);
    pushLog("CORE-OS", "info", `Edited payload ${queueId}`);
    await refreshAll();
  }

  async function handleDeleteItem(queueId: string) {
    setBusy(queueId);
    await fetch(`/api/queue?queue_id=${encodeURIComponent(queueId)}`, { method: "DELETE" });
    setBusy(null);
    pushLog("CORE-OS", "warn", `Removed payload ${queueId} from queue.`);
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
    setBusy(item.queue_id);
    setBanner(null);
    setAgentState("DISPATCH-05", "EXECUTING", `Dispatching ${item.title_or_hook}...`);
    pushLog("DISPATCH-05", "info", `Publishing "${item.title_or_hook}" via API...`);

    const res = await fetch("/api/publish", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        queue_id: item.queue_id,
        platforms: item.platforms || ["facebook", "linkedin"],
        auto_submit: fbBrowserAutoSubmit
      })
    }).then((r) => r.json());

    setBusy(null);
    if (res.error) {
      setAgentState("DISPATCH-05", "ALERT", res.error);
      pushLog("DISPATCH-05", "error", res.error);
      setBanner(`Publish failed: ${res.error}`);
    } else {
      setAgentState("DISPATCH-05", "COMPLETE", `Dispatched (${res.mode})`);
      pushLog("DISPATCH-05", "success", `Published "${item.title_or_hook}" via ${res.mode}.`);
      setBanner(
        `DISPATCH-05 published "${item.title_or_hook}" via ${
          res.mode === "simulated" ? "Local Simulation (add API keys in Neural Links)" : res.mode
        }.`
      );
    }
    await refreshAll();
  }

  async function handlePublishAllApproved() {
    const approved = queue.filter((q) => q.status === "approved");
    if (approved.length === 0) return;
    setBusy("publish-all");
    setAgentState("DISPATCH-05", "EXECUTING", `Batch dispatching ${approved.length} items...`);
    let count = 0;
    for (const item of approved) {
      const res = await fetch("/api/publish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          queue_id: item.queue_id,
          platforms: item.platforms || ["facebook", "linkedin"],
          auto_submit: fbBrowserAutoSubmit
        })
      }).then((r) => r.json());
      if (!res.error) count++;
    }
    setBusy(null);
    setAgentState("DISPATCH-05", "COMPLETE", `Dispatched ${count}/${approved.length}`);
    pushLog("DISPATCH-05", "success", `Batch dispatched ${count} of ${approved.length} approved posts.`);
    setBanner(`Dispatched ${count} of ${approved.length} approved posts.`);
    await refreshAll();
  }

  async function handleCopyCaption(item: QueueItem) {
    try {
      await navigator.clipboard.writeText(item.body);
      pushLog("CORE-OS", "info", `Copied caption for "${item.title_or_hook}".`);
    } catch {
      setBanner("Clipboard blocked — please copy the caption manually.");
    }
  }

  function handleDownloadMedia(item: QueueItem) {
    if (!item.media_url) return;
    const a = document.createElement("a");
    a.href = item.media_url;
    a.download = item.media_url.split("name=").pop() || "promo-media";
    document.body.appendChild(a);
    a.click();
    a.remove();
    pushLog("FORGE-03", "info", `Triggered media download for "${item.title_or_hook}".`);
  }

  async function handleConnectFbBrowser() {
    setBusy("fb-login");
    setAgentState("BROWSER-04", "EXECUTING", "Opening Chromium login window...");
    pushLog("BROWSER-04", "info", "Launching Playwright Chromium at facebook.com for login...");
    const res = await fetch("/api/facebook-browser", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "login" })
    }).then((r) => r.json());
    setBusy(null);
    setAgentState("BROWSER-04", "ACTIVE", "Login window open — waiting for user");
    pushLog("BROWSER-04", "success", res.message || "Browser window opened.");
    setBanner(res.message || "Chromium opened at facebook.com. Log in once and close the window.");
    await refreshAll();
  }

  async function handleResetFbBrowser() {
    setBusy("fb-reset");
    const res = await fetch("/api/facebook-browser", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "reset" })
    }).then((r) => r.json());
    setBusy(null);
    setAgentState("BROWSER-04", "STANDBY", "Profile cleared");
    pushLog("BROWSER-04", "warn", res.message || "Browser session reset.");
    setBanner(res.message);
    await refreshAll();
  }

  async function handleBrowserPostFeed(item: QueueItem) {
    setBusy(`fb-feed-${item.queue_id}`);
    setAgentState("BROWSER-04", "EXECUTING", `Opening FB Feed for "${item.title_or_hook}"...`);
    pushLog(
      "BROWSER-04",
      "info",
      `Deploying Playwright to Personal News Feed (${fbBrowserAutoSubmit ? "Auto-Post" : "Safe Draft"})...`
    );

    const res = await fetch("/api/facebook-browser", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "post_feed",
        queue_id: item.queue_id,
        auto_submit: fbBrowserAutoSubmit
      })
    }).then((r) => r.json());

    setBusy(null);
    if (res.error) {
      setAgentState("BROWSER-04", "ALERT", res.error);
      pushLog("BROWSER-04", "error", res.error);
      setBanner(`BROWSER-04 Alert: ${res.error}`);
    } else {
      setAgentState("BROWSER-04", "COMPLETE", res.status || "Draft ready");
      pushLog("BROWSER-04", "success", res.message || "Feed composer prepared.");
      setBanner(res.message);
    }
    await refreshAll();
  }

  async function handleBrowserPostGroup(item: QueueItem, groupUrl: string, groupName: string) {
    setBusy(`fb-group-${item.queue_id}`);
    setAgentState("BROWSER-04", "EXECUTING", `Opening Group "${groupName}"...`);
    pushLog("BROWSER-04", "info", `Navigating Playwright to group "${groupName}"...`);

    const res = await fetch("/api/facebook-browser", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "post_group",
        queue_id: item.queue_id,
        group_url: groupUrl,
        auto_submit: fbBrowserAutoSubmit
      })
    }).then((r) => r.json());

    setBusy(null);
    if (res.error) {
      setAgentState("BROWSER-04", "ALERT", res.error);
      pushLog("BROWSER-04", "error", res.error);
      setBanner(`BROWSER-04 Alert: ${res.error}`);
    } else {
      setAgentState("BROWSER-04", "COMPLETE", `Group ready: ${groupName}`);
      pushLog("BROWSER-04", "success", res.message || `Prepared post in ${groupName}.`);
      setBanner(res.message);
    }
    await refreshAll();
  }

  async function handleRunClips(dryRun: boolean) {
    setBusy("clips");
    setClipLog("");
    setAgentState("FORGE-03", "EXECUTING", dryRun ? "Inspecting clip pipeline..." : "Rendering 9:16 clips...");
    pushLog("FORGE-03", "info", dryRun ? "Running dry-run clip check..." : "Rendering promo clips...");

    const res = await fetch("/api/clips", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ app_id: activeTargetAppId, dry_run: dryRun })
    }).then((r) => r.json());

    setBusy(null);
    setClipLog(res.ok ? res.output : `Error: ${res.error}`);
    setAgentState("FORGE-03", res.ok ? "COMPLETE" : "ALERT", res.ok ? "Render complete" : "Render error");
    pushLog("FORGE-03", res.ok ? "success" : "error", res.ok ? "Media Forge completed." : res.error);
    await refreshAll();
  }

  async function handleUploadVideo(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy("upload");
    const form = new FormData();
    form.append("file", file);
    form.append("app_id", activeTargetAppId);
    const res = await fetch("/api/clips/upload", { method: "POST", body: form }).then((r) =>
      r.json()
    );
    setBusy(null);
    if (res.ok) {
      pushLog("FORGE-03", "success", `Uploaded source video ${file.name} (${res.size_mb} MB).`);
      setBanner(`Uploaded ${file.name} (${res.size_mb} MB).`);
      await refreshAll();
    } else {
      setBanner(`Upload failed: ${res.error}`);
    }
    e.target.value = "";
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
    pushLog("CORE-OS", "success", `Registered new application: ${payload.name}`);
    setBanner(`Added game "${payload.name}".`);
    await refreshAll();
  }

  async function handleToggleGameStatus(app: AppConfig) {
    const next = app.status === "active" ? "paused" : "active";
    await fetch("/api/apps", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: app.id, status: next })
    });
    pushLog("CORE-OS", "info", `Set ${app.name} status -> ${next}`);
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
      pushLog("BROWSER-04", "success", `Registered target Facebook Group: ${res.group.name}`);
      setBanner(`Saved Facebook Group "${res.group.name}".`);
      await refreshAll();
      return true;
    }
    return false;
  }

  async function handleDeleteGroup(id: string) {
    await fetch(`/api/groups?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    pushLog("BROWSER-04", "warn", `Removed Facebook Group target ${id}`);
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
      pushLog("CORE-OS", "success", "Updated & validated Neural Links API keys.");
      setBanner("API keys saved & validated.");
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
      pushLog("BROWSER-04", "success", `Saved LinkedIn Company Page URL: ${url}`);
      setBanner("Saved LinkedIn Company Page URL.");
    }
  }

  async function handleConnectLiBrowser() {
    setBusy("li-login");
    setAgentState("BROWSER-04", "EXECUTING", "Opening Chromium for LinkedIn login...");
    pushLog("BROWSER-04", "info", "Launching Playwright Chromium at linkedin.com...");
    const res = await fetch("/api/linkedin-browser", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "login" })
    }).then((r) => r.json());
    setBusy(null);
    setAgentState("BROWSER-04", "ACTIVE", "LinkedIn login window open");
    pushLog("BROWSER-04", "success", res.message || "LinkedIn browser opened.");
    setBanner(res.message || "Chromium opened at linkedin.com.");
    await refreshAll();
  }

  async function handleResetLiBrowser() {
    setBusy("li-reset");
    const res = await fetch("/api/linkedin-browser", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "reset" })
    }).then((r) => r.json());
    setBusy(null);
    setAgentState("BROWSER-04", "STANDBY", "LinkedIn profile cleared");
    pushLog("BROWSER-04", "warn", res.message || "LinkedIn session reset.");
    setBanner(res.message);
    await refreshAll();
  }

  async function handleConnectRedditBrowser() {
    setBusy("reddit-login");
    setAgentState("BROWSER-04", "EXECUTING", "Opening browser for Reddit login...");
    pushLog("BROWSER-04", "info", "Launching Playwright browser at reddit.com/login...");
    const res = await fetch("/api/reddit-browser", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "login" })
    }).then((r) => r.json());
    setBusy(null);
    setAgentState("BROWSER-04", "ACTIVE", "Reddit login window open");
    pushLog("BROWSER-04", "success", res.message || "Reddit browser opened.");
    setBanner(res.message || "Browser opened at reddit.com/login.");
    await refreshAll();
  }

  async function handleResetRedditBrowser() {
    setBusy("reddit-reset");
    const res = await fetch("/api/reddit-browser", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "reset" })
    }).then((r) => r.json());
    setBusy(null);
    setAgentState("BROWSER-04", "STANDBY", "Reddit profile cleared");
    pushLog("BROWSER-04", "warn", res.message || "Reddit session reset.");
    setBanner(res.message);
    await refreshAll();
  }

  async function handleConnectIgBrowser() {
    setBusy("ig-login");
    setAgentState("BROWSER-04", "EXECUTING", "Opening browser for Instagram login...");
    pushLog("BROWSER-04", "info", "Launching Playwright browser at instagram.com/accounts/login/...");
    const res = await fetch("/api/instagram-browser", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "login" })
    }).then((r) => r.json());
    setBusy(null);
    setAgentState("BROWSER-04", "ACTIVE", "Instagram login window open");
    pushLog("BROWSER-04", "success", res.message || "Instagram browser opened.");
    setBanner(res.message || "Browser opened at instagram.com.");
    await refreshAll();
  }

  async function handleResetIgBrowser() {
    setBusy("ig-reset");
    const res = await fetch("/api/instagram-browser", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "reset" })
    }).then((r) => r.json());
    setBusy(null);
    setAgentState("BROWSER-04", "STANDBY", "Instagram profile cleared");
    pushLog("BROWSER-04", "warn", res.message || "Instagram session reset.");
    setBanner(res.message);
    await refreshAll();
  }

  async function handleBrowserPostLinkedInCompany(item: QueueItem) {
    setBusy(`li-company-${item.queue_id}`);
    setAgentState("BROWSER-04", "EXECUTING", `Opening LinkedIn Page for "${item.title_or_hook}"...`);
    pushLog(
      "BROWSER-04",
      "info",
      `Deploying Playwright to LinkedIn Company Page (${
        fbBrowserAutoSubmit ? "Auto-Post" : "Safe Draft"
      })...`
    );

    const res = await fetch("/api/linkedin-browser", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "post_company",
        queue_id: item.queue_id,
        auto_submit: fbBrowserAutoSubmit
      })
    }).then((r) => r.json());

    setBusy(null);
    if (res.error) {
      setAgentState("BROWSER-04", "ALERT", res.error);
      pushLog("BROWSER-04", "error", res.error);
      setBanner(`BROWSER-04 Alert: ${res.error}`);
    } else {
      setAgentState("BROWSER-04", "COMPLETE", res.status || "LinkedIn draft ready");
      pushLog("BROWSER-04", "success", res.message || "LinkedIn Company Page post ready.");
      setBanner(res.message);
    }
    await refreshAll();
  }

  async function handleStartForge(payload: {
    mode: "image" | "video";
    pipeline?: "cinema-hyperframes" | "app-promo-director" | "hyperframes-motion" | "omni-ffmpeg";
    app_id: string;
    prompt: string;
    aspect: "9:16" | "16:9" | "1:1";
    reference_urls: string[];
    logo_url?: string;
    ios_url: string;
    android_url: string;
    part1_prompt?: string;
    part2_prompt?: string;
    character_and_style_lock?: string;
    shots?: Array<{
      phase: string;
      timing: string;
      lens: string;
      action: string;
      sound?: string;
      transition?: string;
      omni_prompt?: string;
      ref_index?: number;
    }>;
  }) {
    setForgeBusy(payload.mode);
    setForgeStatus(null);
    setAgentState(
      "FORGE-03",
      "EXECUTING",
      payload.mode === "image" ? "Generating promo image..." : "Forging 24s storyline video..."
    );
    pushLog(
      "FORGE-03",
      "info",
      `Started ${payload.mode === "image" ? "Promo Image" : "24s Storyline Video"} job for ${payload.app_id}.`
    );

    setForgeProgress({
      percent: 5,
      stage: "Starting Job",
      detail:
        payload.mode === "image"
          ? "Sending reference images to Gemini Image..."
          : "Launching 24s AI Motion Storyline pipeline (runs in background across tabs)..."
    });

    const startRes = await fetch("/api/media-forge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    }).then((r) => r.json());

    if (!startRes.ok || !startRes.jobId) {
      setForgeBusy(null);
      setForgeProgress(null);
      const errMsg = startRes.error || "Failed to start generation job";
      setForgeStatus(`Forge error: ${errMsg}`);
      setAgentState("FORGE-03", "ALERT", errMsg);
      pushLog("FORGE-03", "error", errMsg);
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
        setForgeStatus(`Forge error: ${pollRes.error || "Lost job status"}`);
        setAgentState("FORGE-03", "ALERT", "Lost job status");
        return;
      }

      const job = pollRes.job;
      setForgeProgress({
        percent: job.percent ?? 10,
        stage: job.stage || "Processing",
        detail: job.detail || ""
      });
      setAgentState("FORGE-03", "EXECUTING", `${job.percent ?? 10}% — ${job.stage || "Working"}`);

      if (job.done) {
        setForgeBusy(null);
        if (job.error) {
          setForgeStatus(`Forge error: ${job.error}`);
          setAgentState("FORGE-03", "ALERT", job.error);
          pushLog("FORGE-03", "error", job.error);
        } else if (job.result) {
          const doneMsg =
            payload.mode === "image"
              ? `Generated promo image: ${job.result.filename}`
              : `${job.result.durationSeconds || 24}s Storyline Video ready: ${job.result.filename}`;
          setForgeStatus(doneMsg);
          setAgentState("FORGE-03", "COMPLETE", doneMsg);
          pushLog("FORGE-03", "success", doneMsg);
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
        fbBrowserConnected={integrations.fbBrowser}
      />

      <main className="flex-1 p-5 md:p-8 max-w-6xl w-full">
        <AgentHUD
          coreMode={coreMode}
          onToggleCoreMode={() => setCoreMode((m) => (m === "CYAN" ? "CRIMSON" : "CYAN"))}
          subagents={subagents}
          logs={logs}
          fbBrowserConnected={integrations.fbBrowser}
        />

        {forgeProgress && tab !== "clips" && (
          <div className="mb-5 hud-panel border border-cyan-400/50 rounded-xl px-4 py-3 space-y-2">
            <div className="flex items-center justify-between font-telemetry text-xs">
              <span className="text-cyan-300 font-semibold">
                FORGE-03 BACKGROUND JOB: {forgeProgress.stage}
              </span>
              <span className="text-emerald-300 font-bold">{forgeProgress.percent}%</span>
            </div>
            <div className="w-full h-2 rounded-full bg-slate-900 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-cyan-400 via-blue-500 to-emerald-400 transition-all duration-500"
                style={{ width: `${Math.min(100, Math.max(4, forgeProgress.percent))}%` }}
              />
            </div>
          </div>
        )}

        {banner && (
          <div className="mb-5 hud-panel border border-cyan-400/50 text-cyan-100 px-4 py-3 rounded-xl text-sm flex items-center justify-between gap-3">
            <span className="font-telemetry text-xs">{banner}</span>
            <button
              onClick={() => setBanner(null)}
              className="font-telemetry text-xs text-slate-400 hover:text-white shrink-0"
            >
              [DISMISS]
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
            fbBrowserAutoSubmit={fbBrowserAutoSubmit}
            setFbBrowserAutoSubmit={handleToggleAutoPost}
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
            onDownloadMedia={handleDownloadMedia}
            onBrowserPostFeed={handleBrowserPostFeed}
            onBrowserPostGroup={handleBrowserPostGroup}
            onBrowserPostLinkedInCompany={handleBrowserPostLinkedInCompany}
            onGoToGroupsSettings={() => setTab("settings")}
            onRequireLogin={(platformLabel) => {
              setBanner(`Please log in and connect ${platformLabel} in Settings before posting.`);
              setTab("settings");
            }}
          />
          </div>
        )}

        {tab === "automations" && (
          <AutomationsTab
            busy={busy}
            integrations={integrations}
            onOpenSettings={() => setTab("settings")}
            onRunDiscovery={handleRunDiscovery}
            onGeneratePosts={handleGeneratePosts}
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

        {tab === "clips" && (
          <ClipsTab
            apps={apps}
            selectedAppId={activeTargetAppId}
            clips={clips}
            mediaAssets={mediaAssets}
            videoStatus={videoStatus}
            busy={busy}
            clipLog={clipLog}
            onUploadVideo={handleUploadVideo}
            onRunClips={handleRunClips}
            onRefresh={refreshAll}
            integrations={integrations}
            onOpenSettings={() => setTab("settings")}
            forgeBusy={forgeBusy}
            forgeStatus={forgeStatus}
            forgeProgress={forgeProgress}
            onStartForge={handleStartForge}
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
              pushLog("FORGE-03", "warn", `Deleted media: ${name}`);
              setBanner(`Deleted "${name}".`);
              await refreshAll();
            }}
            onClearAllMedia={async () => {
              const target = selectedAppId === "all" ? "all" : activeTargetAppId;
              const res = await fetch(
                `/api/media?app_id=${encodeURIComponent(target)}&all=true`,
                { method: "DELETE" }
              ).then((r) => r.json());
              pushLog("FORGE-03", "warn", `Cleared ${res.deleted || 0} media item(s) for ${target}.`);
              setBanner(`Cleared ${res.deleted || 0} media file(s).`);
              await refreshAll();
            }}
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
                pushLog("CORE-OS", "warn", `Deleted application: ${app.name}`);
                setBanner(`Deleted "${app.name}" and cleared its associated media & queue items.`);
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
            onConnectFbBrowser={handleConnectFbBrowser}
            onResetFbBrowser={handleResetFbBrowser}
            onConnectLiBrowser={handleConnectLiBrowser}
            onResetLiBrowser={handleResetLiBrowser}
            onConnectRedditBrowser={handleConnectRedditBrowser}
            onResetRedditBrowser={handleResetRedditBrowser}
            onConnectIgBrowser={handleConnectIgBrowser}
            onResetIgBrowser={handleResetIgBrowser}
            onAddGroup={handleAddGroup}
            onDeleteGroup={handleDeleteGroup}
          />
        )}
      </main>
    </div>
  );
}
