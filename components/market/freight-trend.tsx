"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/client";

type P = { date: string; value: number };
type Trend = { latest: P; prevMonth: P; yearAgo: P; points: P[] };

const pct = (a: number, b: number) => ((a - b) / b) * 100;
const month = (d: string) =>
  new Date(d + "T00:00:00").toLocaleDateString("en-US", {
    month: "short",
    year: "numeric",
  });
const Chg = ({ label, v }: { label: string; v: number }) => (
  <span className={v > 0 ? "text-destructive" : "text-muted-foreground"}>
    {label} {v >= 0 ? "+" : ""}
    {v.toFixed(1)}%
  </span>
);

/** Truckload price trend from the free FRED index (index points, not $/mile). Rising = tighter market. */
export function FreightTrend() {
  const [t, setT] = useState<Trend | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    api<Trend>("/api/market/freight-trend")
      .then(setT)
      .catch(() => setErr(true));
  }, []);
  if (err)
    return (
      <div className="rounded-md border border-border p-3 text-xs text-muted-foreground">
        Truckload trend unavailable right now.
      </div>
    );
  if (!t)
    return (
      <div className="rounded-md border border-border p-3 text-xs text-muted-foreground">
        Loading truckload trend…
      </div>
    );
  const vals = t.points.map((p) => p.value),
    lo = Math.min(...vals),
    hi = Math.max(...vals);
  const W = 160,
    H = 36;
  const line = t.points
    .map(
      (p, i) =>
        `${(i / (t.points.length - 1)) * W},${H - 2 - ((p.value - lo) / (hi - lo || 1)) * (H - 4)}`,
    )
    .join(" ");
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-md border border-border p-3">
      <div>
        <div className="text-xs text-muted-foreground">
          Truckload price trend · {month(t.latest.date)}
        </div>
        <div className="text-2xl font-semibold tabular-nums">
          {t.latest.value.toFixed(1)}
        </div>
        <div className="flex gap-3 text-xs">
          <Chg label="MoM" v={pct(t.latest.value, t.prevMonth.value)} />
          <Chg label="YoY" v={pct(t.latest.value, t.yearAgo.value)} />
        </div>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width={W}
        height={H}
        role="img"
        aria-label="Truckload price index, last 24 months"
        className="text-primary"
      >
        <polyline
          points={line}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      </svg>
      <div className="max-w-xs text-xs text-muted-foreground">
        U.S. long-distance truckload price index (FRED, Dec 2003 = 100). Rising
        means carriers are getting paid more. Index points, not $/mile.
      </div>
    </div>
  );
}
