import fs from "node:fs";
import path from "node:path";
import { getRuntimeRoot } from "@/lib/paths";

export function getEnvLocalPath(): string {
  return path.join(getRuntimeRoot(), ".env.local");
}

export function readEnvLocal(): Record<string, string> {
  const out: Record<string, string> = {};
  const envPath = getEnvLocalPath();
  if (!fs.existsSync(envPath)) return out;
  const lines = fs.readFileSync(envPath, "utf-8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const k = trimmed.slice(0, eq).trim();
    const v = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    out[k] = v;
  }
  return out;
}

export function writeEnvLocal(map: Record<string, string>): void {
  const envPath = getEnvLocalPath();
  fs.mkdirSync(path.dirname(envPath), { recursive: true });
  const lines = Object.entries(map)
    .filter(([, v]) => v.trim().length > 0)
    .map(([k, v]) => `${k}=${v}`);
  fs.writeFileSync(envPath, lines.join("\n") + (lines.length ? "\n" : ""), "utf-8");
}

export function getRuntimeEnv(key: string): string {
  const local = readEnvLocal();
  if (local[key]?.trim()) {
    process.env[key] = local[key].trim();
    return local[key].trim();
  }
  return process.env[key]?.trim() || "";
}
