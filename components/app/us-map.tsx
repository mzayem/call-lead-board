"use client";
import { STATE_TZ } from "@/lib/constants";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// [col,row] tile grid positions
const POS: Record<string, [number, number]> = {
  AK: [0, 0], ME: [10, 0],
  VT: [9, 1], NH: [10, 1],
  WA: [0, 2], ID: [1, 2], MT: [2, 2], ND: [3, 2], MN: [4, 2], IL: [5, 2], WI: [6, 2], MI: [7, 2], NY: [8, 2], RI: [9, 2], MA: [10, 2],
  OR: [0, 3], NV: [1, 3], WY: [2, 3], SD: [3, 3], IA: [4, 3], IN: [5, 3], OH: [6, 3], PA: [7, 3], NJ: [8, 3], CT: [9, 3],
  CA: [0, 4], UT: [1, 4], CO: [2, 4], NE: [3, 4], MO: [4, 4], KY: [5, 4], WV: [6, 4], VA: [7, 4], MD: [8, 4], DE: [9, 4],
  AZ: [1, 5], NM: [2, 5], KS: [3, 5], AR: [4, 5], TN: [5, 5], NC: [6, 5], SC: [7, 5], DC: [8, 5],
  OK: [3, 6], LA: [4, 6], MS: [5, 6], AL: [6, 6], GA: [7, 6],
  HI: [0, 7], TX: [3, 7], FL: [8, 7],
};
export const TZ_COLOR: Record<string, string> = { EST: "#3b82f6", CST: "#10b981", MST: "#f59e0b", PST: "#ec4899", AKST: "#8b5cf6", HST: "#06b6d4" };

/**
 * colorBy "tz": tiles coloured by time zone. colorBy "heat": colours by values[state] (orange intensity).
 * highlight: states drawn with a ring.
 */
export function UsTileMap({ colorBy = "tz", values, onSelect, highlight, selected, className }: {
  colorBy?: "tz" | "heat"; values?: Record<string, number>; onSelect?: (st: string) => void; highlight?: string[] | Set<string>; selected?: string | null; className?: string;
}) {
  const hl = new Set(highlight ? Array.from(highlight) : []);
  const max = Math.max(1, ...Object.values(values ?? {}));
  return (
    <div className={cn("grid w-full max-w-xl gap-1", className)} style={{ gridTemplateColumns: "repeat(11, minmax(0, 1fr))", gridTemplateRows: "repeat(8, minmax(0, 1fr))" }} role="group" aria-label="US map">
      {Object.entries(POS).map(([st, [c, r]]) => {
        let bg: string, op = 1;
        if (colorBy === "heat") { const v = values?.[st] ?? 0; bg = "var(--primary)"; op = v ? 0.2 + 0.8 * (v / max) : 0.08; }
        else bg = TZ_COLOR[STATE_TZ[st] ?? ""] ?? "#64748b";
        return (
          <Button key={st} type="button" variant="ghost" onClick={() => onSelect?.(st)} title={`${st}${STATE_TZ[st] ? " · " + STATE_TZ[st] : ""}${values?.[st] != null ? " · " + values[st] : ""}`}
            style={{ gridColumn: c + 1, gridRow: r + 1, aspectRatio: "1 / 1" }}
            className={cn("relative h-auto w-full min-w-0 items-center justify-center overflow-hidden rounded-md p-0 text-[11px] font-semibold text-white outline-none focus-visible:ring-2 focus-visible:ring-ring", hl.has(st) && "ring-2 ring-foreground", selected === st && "ring-2 ring-primary ring-offset-1 ring-offset-background")}>
            <span className="absolute inset-0" style={{ background: bg, opacity: op }} />
            <span className={cn("relative", colorBy === "heat" && op < 0.5 ? "text-foreground" : "")}>{st}</span>
          </Button>
        );
      })}
    </div>
  );
}

export function TzLegend() {
  return <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">{Object.entries(TZ_COLOR).map(([k, c]) => <span key={k} className="flex items-center gap-1"><i className="inline-block size-2.5 rounded-sm" style={{ background: c }} />{k}</span>)}</div>;
}
