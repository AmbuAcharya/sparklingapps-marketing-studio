import fs from "node:fs";
import path from "node:path";
import { getRuntimeRoot } from "@/lib/paths";

export interface AppConfig {
  id: string;
  name: string;
  studio: string;
  contact_name: string;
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
  cta_short: string;
}

export interface QueueItem {
  queue_id: string;
  created_at: string;
  app_id: string;
  channel: "social_post" | "reddit_reply" | "reddit_post" | "press_email" | "forum";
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

export interface Database {
  apps: AppConfig[];
  queue: QueueItem[];
  discussions: DiscussionItem[];
  facebook_groups?: FacebookGroup[];
  linkedin_company_url?: string;
  reddit_default_subreddit?: string;
}

const DATA_DIR = path.join(getRuntimeRoot(), "data");
const DB_PATH = path.join(DATA_DIR, "db.json");
const ROOT_CONFIG_PATH = path.resolve(process.cwd(), "..", "config", "apps.example.json");

function seedDatabase(): Database {
  let apps: AppConfig[] = [];
  if (fs.existsSync(ROOT_CONFIG_PATH)) {
    const raw = JSON.parse(fs.readFileSync(ROOT_CONFIG_PATH, "utf-8"));
    apps = raw.apps || [];
  }

  const now = new Date().toISOString();
  const initialQueue: QueueItem[] = [
    {
      queue_id: "q-seed-1",
      created_at: now,
      app_id: "demon-dungeon",
      channel: "social_post",
      target_name: "Facebook, LinkedIn, Instagram, Reddit",
      target_url: "",
      title_or_hook: "How deep into the dungeon can you survive?",
      body: "No ads. No internet required. Just pure dark fantasy 3D dungeon crawling with giant demon bosses, sword & bow combat, and controller support.\n\niOS: https://apps.apple.com/us/app/demon-dungeon/id6832865258\nAndroid: https://play.google.com/store/apps/details?id=com.sparklingapps.demondungeon\n#DemonDungeon #DungeonCrawler #OfflineGames #ActionRPG",
      platforms: ["facebook", "linkedin", "instagram", "reddit"],
      status: "pending_approval"
    },
    {
      queue_id: "q-seed-2",
      created_at: now,
      app_id: "demon-dungeon",
      channel: "reddit_post",
      target_name: "r/playmygame",
      target_url: "https://www.reddit.com/r/playmygame/",
      title_or_hook: "Demon Dungeon – A new 3D dungeon crawler for iOS and Android",
      body: "We've just released Demon Dungeon, a dark fantasy action RPG for mobile devices. Real-time sword and bow combat, giant demon bosses, legendary loot, controller support, fully offline, and no ads or account required.",
      status: "approved"
    }
  ];

  return { apps, queue: initialQueue, discussions: [] };
}

export function readDb(): Database {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DB_PATH)) {
    const initial = seedDatabase();
    fs.writeFileSync(DB_PATH, JSON.stringify(initial, null, 2), "utf-8");
    return initial;
  }
  return JSON.parse(fs.readFileSync(DB_PATH, "utf-8")) as Database;
}

export function writeDb(db: Database): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2), "utf-8");
}
