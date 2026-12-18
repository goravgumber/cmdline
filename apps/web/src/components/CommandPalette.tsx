"use client";

import React, { useEffect, useState } from "react";
import { Command, Search, X } from "lucide-react";

interface PaletteItem {
  label: string;
  command: string;
  hint: string;
}

const ITEMS: PaletteItem[] = [
  { label: "Search GitHub repositories", command: "Search GitHub repos for fastify", hint: "github" },
  { label: "Check city weather", command: "Check weather in Jaipur", hint: "weather" },
  { label: "Fetch latest tech news", command: "Latest news on TypeScript", hint: "news" },
  { label: "Web search lookup", command: "Search web for Model Context Protocol", hint: "web_search" },
  { label: "Show terminal help", command: "/help", hint: "slash" },
  { label: "Enable offline-only mode", command: "/offline on", hint: "slash" },
  { label: "Disable offline-only mode", command: "/offline off", hint: "slash" },
  { label: "Show cache statistics", command: "/cache stats", hint: "slash" },
  { label: "Clear terminal output", command: "/clear", hint: "slash" },
  { label: "Export active run as Markdown", command: "/export", hint: "slash" },
];

export function CommandPalette({
  open,
  onClose,
  onSelect,
}: {
  open: boolean;
  onClose: () => void;
  onSelect: (cmd: string) => void;
}) {
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

  if (!open) return null;

  const filtered = ITEMS.filter(
    (item) =>
      item.label.toLowerCase().includes(query.toLowerCase()) ||
      item.command.toLowerCase().includes(query.toLowerCase())
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/70 pt-24 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-lg border border-[#2a303c] bg-[#11141a] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-[#1f242d] px-3 py-2.5">
          <Search className="h-4 w-4 text-zinc-500" />
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Type a command or slash action..."
            className="flex-1 bg-transparent font-mono text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-zinc-500 hover:text-zinc-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-72 divide-y divide-[#1a1f27] overflow-auto">
          {filtered.length === 0 ? (
            <div className="px-4 py-6 text-center font-mono text-xs text-zinc-500">
              No matching commands
            </div>
          ) : (
            filtered.map((item) => (
              <button
                key={item.command}
                type="button"
                onClick={() => {
                  onSelect(item.command);
                  onClose();
                }}
                className="flex w-full items-center justify-between px-3.5 py-2.5 text-left transition hover:bg-[#171b23]"
              >
                <div>
                  <div className="text-xs font-medium text-zinc-200">{item.label}</div>
                  <div className="font-mono text-[11px] text-zinc-500">{item.command}</div>
                </div>
                <span className="inline-flex items-center gap-1 rounded border border-[#252b36] bg-[#0d1015] px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
                  <Command className="h-2.5 w-2.5" />
                  {item.hint}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
