import { NextResponse } from "next/server";
import { handle } from "@/lib/api";
import { API_LINKS } from "@/lib/api-links";

export const dynamic = "force-dynamic";

// FRED: Producer Price Index, long-distance truckload (Dec 2003 = 100), monthly. Public CSV, no API key.
const SERIES = "PCU484121484121";
let cache: { at: number; data: unknown } | null = null;

export const GET = handle(async () => {
  if (cache && Date.now() - cache.at < 12 * 3600 * 1000) return NextResponse.json(cache.data);
  const res = await fetch(`${API_LINKS.fredCsv}?id=${SERIES}`, { next: { revalidate: 43200 } });
  if (!res.ok) throw new Error(`FRED request failed (${res.status})`);
  const rows = (await res.text()).trim().split(/\r?\n/).slice(1)
    .map(l => { const [date, v] = l.split(","); return { date, value: Number(v) }; })
    .filter(r => /^\d{4}-\d{2}-\d{2}$/.test(r.date) && Number.isFinite(r.value));
  if (rows.length < 14) throw new Error("FRED returned no data");
  const points = rows.slice(-25);
  const last = points[points.length - 1];
  const out = { source: "FRED PPI long-distance truckload", series: SERIES, latest: last, prevMonth: points[points.length - 2], yearAgo: points[points.length - 13], points, updatedAt: new Date().toISOString() };
  cache = { at: Date.now(), data: out };
  return NextResponse.json(out);
});
