"use client";

import { useState } from "react";
import { Gamepad2, Plus, Trash2 } from "lucide-react";
import { AppConfig } from "@/types/dashboard";

interface GamesTabProps {
  apps: AppConfig[];
  onAddGame: (payload: {
    name: string;
    genre: string;
    ios: string;
    android: string;
    instagram: string;
  }) => Promise<void>;
  onToggleStatus: (app: AppConfig) => Promise<void>;
  onDeleteGame: (app: AppConfig) => Promise<void>;
}

export function GamesTab({ apps, onAddGame, onToggleStatus, onDeleteGame }: GamesTabProps) {
  const [name, setName] = useState("");
  const [genre, setGenre] = useState("");
  const [ios, setIos] = useState("");
  const [android, setAndroid] = useState("");
  const [instagram, setInstagram] = useState("");
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    await onAddGame({ name, genre, ios, android, instagram });
    setName("");
    setGenre("");
    setIos("");
    setAndroid("");
    setInstagram("");
    setSaving(false);
  }

  return (
    <section className="space-y-5">
      <div>
        <h2 className="font-hud text-xl md:text-2xl font-bold tracking-wide text-white uppercase">
          App Arsenal
        </h2>
        <p className="font-telemetry text-xs text-slate-400 mt-1">
          Configure Play Store &amp; App Store links for Media Forge, Thread Recon, and AI copy.
        </p>
      </div>

      <div className="grid sm:grid-cols-2 gap-4">
        {apps.map((app) => (
          <div
            key={app.id}
            className="hud-panel rounded-xl p-5 space-y-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <Gamepad2 className="w-4 h-4 text-amber-400" />
                  <h3 className="font-semibold text-white">{app.name}</h3>
                </div>
                <p className="text-xs text-zinc-400 mt-0.5">{app.genre}</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => onToggleStatus(app)}
                  className={`text-xs font-semibold px-2.5 py-1 rounded-full ${
                    app.status === "active"
                      ? "bg-emerald-500/20 text-emerald-300"
                      : "bg-zinc-800 text-zinc-300"
                  }`}
                >
                  {app.status}
                </button>
                <button
                  onClick={() => {
                    if (
                      window.confirm(
                        `Delete "${app.name}" along with its queued posts and generated media?`
                      )
                    ) {
                      onDeleteGame(app);
                    }
                  }}
                  title={`Delete ${app.name}`}
                  className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-300"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {app.hashtags.slice(0, 5).map((tag) => (
                <span
                  key={tag}
                  className="text-[11px] px-2 py-0.5 rounded bg-zinc-950 text-zinc-400"
                >
                  {tag}
                </span>
              ))}
            </div>

            <div className="text-xs text-zinc-400 space-y-1">
              {app.links.ios && (
                <div className="truncate">
                  iOS:{" "}
                  <a
                    href={app.links.ios}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sky-400 hover:underline"
                  >
                    {app.links.ios}
                  </a>
                </div>
              )}
              {app.links.android && (
                <div className="truncate">
                  Android:{" "}
                  <a
                    href={app.links.android}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-emerald-400 hover:underline"
                  >
                    {app.links.android}
                  </a>
                </div>
              )}
              {app.links.instagram && (
                <div className="truncate">
                  Instagram:{" "}
                  <a
                    href={app.links.instagram}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-pink-400 hover:underline"
                  >
                    {app.links.instagram}
                  </a>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      <form
        onSubmit={handleSubmit}
        className="hud-panel rounded-xl p-5 space-y-3"
      >
        <h3 className="font-semibold text-white text-sm">Add New Game</h3>
        <div className="grid sm:grid-cols-2 gap-3">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Game Name (e.g. Champion Racer)"
            className="bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-sm text-white"
          />
          <input
            value={genre}
            onChange={(e) => setGenre(e.target.value)}
            placeholder="Genre (e.g. Arcade Racing)"
            className="bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-sm text-white"
          />
          <input
            value={ios}
            onChange={(e) => setIos(e.target.value)}
            placeholder="App Store URL"
            className="bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-sm text-white"
          />
          <input
            value={android}
            onChange={(e) => setAndroid(e.target.value)}
            placeholder="Google Play URL"
            className="bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-sm text-white"
          />
          <input
            value={instagram}
            onChange={(e) => setInstagram(e.target.value)}
            placeholder="Instagram URL (optional)"
            className="bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-sm text-white sm:col-span-2"
          />
        </div>
        <button
          type="submit"
          disabled={saving || !name.trim()}
          className="flex items-center gap-1.5 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold px-4 py-2 rounded-lg text-xs disabled:opacity-50"
        >
          <Plus className="w-3.5 h-3.5" /> {saving ? "Adding..." : "Add Game"}
        </button>
      </form>
    </section>
  );
}
