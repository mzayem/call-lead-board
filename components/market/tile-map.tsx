"use client";
import { STATE_TZ } from "@/lib/constants";
import { Button } from "@/components/ui/button";

const ROWS: string[][] = [
  ["AK", "", "", "", "", "", "", "", "", "", "ME"],
  ["", "", "", "", "", "WI", "", "", "", "VT", "NH"],
  ["WA", "ID", "MT", "ND", "MN", "IL", "MI", "", "NY", "MA"],
  ["OR", "NV", "WY", "SD", "IA", "IN", "OH", "PA", "NJ", "CT", "RI"],
  ["CA", "UT", "CO", "NE", "MO", "KY", "WV", "VA", "MD", "DE"],
  ["", "AZ", "NM", "KS", "AR", "TN", "NC", "SC", "DC"],
  ["", "", "", "OK", "LA", "MS", "AL", "GA"],
  ["HI", "", "", "TX", "", "", "", "", "FL"],
];
export const TZ_COLOR: Record<string, string> = {
  EST: "#3b82f6",
  CST: "#10b981",
  MST: "#f59e0b",
  PST: "#a855f7",
  AKST: "#94a3b8",
  HST: "#94a3b8",
};

export function TileMap({
  colorBy,
  counts,
  easy,
  selected,
  onSelect,
  highlight,
}: {
  colorBy: "tz" | "heat";
  counts: Record<string, number>;
  easy: Set<string>;
  selected: string | null;
  onSelect: (s: string) => void;
  highlight: Set<string> | null;
}) {
  const max = Math.max(1, ...Object.values(counts));
  return (
    <div
      className="grid gap-1"
      style={{ gridTemplateColumns: "repeat(11, minmax(0, 1fr))" }}
      role="group"
      aria-label="US state map"
    >
      {ROWS.flatMap((row, r) =>
        Array.from({ length: 11 }, (_, c) => {
          const s = row[c];
          if (!s) return <div key={`${r}-${c}`} />;
          const bg =
            colorBy === "tz"
              ? TZ_COLOR[STATE_TZ[s] ?? "EST"]
              : `color-mix(in oklab, var(--primary) ${Math.round(15 + 85 * ((counts[s] ?? 0) / max))}%, transparent)`;
          const dim = highlight && !highlight.has(s);
          return (
            <Button
              key={s}
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onSelect(s)}
              aria-label={s}
              aria-pressed={selected === s}
              className={`relative h-auto aspect-square w-full min-w-0 rounded-md p-0 text-xs font-semibold border transition ${selected === s ? "ring-2 ring-foreground" : ""} ${dim ? "opacity-25" : ""}`}
              style={{ background: bg, borderColor: "var(--border)", color: colorBy === "tz" || (counts[s] ?? 0) / max > 0.5 ? "#0b0f14" : "var(--foreground)" }}
            >
              {s}
              {easy.has(s) && (
                <span
                  className="absolute right-0.5 top-0 text-xs"
                  title="Easy to deliver into"
                >
                  ✓
                </span>
              )}
            </Button>
          );
        }),
      )}
    </div>
  );
}
