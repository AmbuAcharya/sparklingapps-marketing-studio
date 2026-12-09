export type TabId = "queue" | "automations" | "discovery" | "clips" | "games" | "settings";

export interface AppConfig {
  id: string;
  name: string;
  studio: string;
  contact_name?: string;
  genre: string;
  status: "active" | "paused" | "template";
  links: {
    ios: string;
    android: string;
    trailer: string;
    instagram?: string;
  };
  selling_points: string[];
  discovery_keywords: string[];
  hashtags: string[];
  cta_short?: string;
}

export interface QueueItem {
  queue_id: string;
  created_at: string;
  app_id: string;
  channel: string;
  target_name: string;
  target_url: string;
  title_or_hook: string;
  body: string;
  media_url?: string;
  media_type?: "image" | "video" | "none";
  platforms?: string[];
  status: "pending_approval" | "approved" | "published" | "rejected";
  published_at?: string;
  publish_results?: Record<string, string>;
}

export interface DiscussionItem {
  thread_id: string;
  discovered_at: string;
  app_id: string;
  platform: string;
  keyword: string;
  title: string;
  url: string;
  relevance_score: number;
  fit_reason: string;
  action: "queued_reply" | "skipped_low_fit";
}

export interface FacebookGroup {
  id: string;
  name: string;
  url: string;
}

export interface ClipMeta {
  id: string;
  file: string;
  hook: string;
  caption: string;
  focus: string;
}

export interface MediaAsset {
  name: string;
  url: string;
  type: "image" | "video";
}

export type KeyHealthStatus = "online" | "invalid" | "missing";

export interface IntegrationDetail {
  status: KeyHealthStatus;
  error?: string;
}

export interface IntegrationStatus {
  gemini: boolean;
  facebook: boolean;
  fbBrowser: boolean;
  liBrowser?: boolean;
  redditBrowser?: boolean;
  igBrowser?: boolean;
  linkedinCompanyUrl?: string;
  linkedin: boolean;
  brave: boolean;
  ayrshare: boolean;
  webhook: boolean;
  details?: {
    gemini: IntegrationDetail;
    brave: IntegrationDetail;
    facebook: IntegrationDetail;
    linkedin: IntegrationDetail;
    ayrshare: IntegrationDetail;
    webhook: IntegrationDetail;
  };
}

export type SubagentId =
  | "COPY-01"
  | "RECON-02"
  | "FORGE-03"
  | "BROWSER-04"
  | "DISPATCH-05";

export type SubagentStatus = "STANDBY" | "ACTIVE" | "EXECUTING" | "COMPLETE" | "ALERT";

export interface SubagentNode {
  id: SubagentId;
  codename: string;
  role: string;
  status: SubagentStatus;
  lastTask: string;
}

export interface AgentLogEntry {
  id: string;
  timestamp: string;
  agent: SubagentId | "CORE-OS";
  level: "info" | "success" | "warn" | "error";
  message: string;
}

export const ALL_PLATFORMS = [
  { id: "facebook", label: "Facebook Page" },
  { id: "linkedin", label: "LinkedIn" },
  { id: "instagram", label: "Instagram" },
  { id: "reddit", label: "Reddit" }
] as const;
