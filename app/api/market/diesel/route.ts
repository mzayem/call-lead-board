import { NextResponse } from "next/server";
import { handle } from "@/lib/api";
import { API_LINKS } from "@/lib/api-links";

export const dynamic = "force-dynamic";

const AREAS = ["NUS", "R1X", "R1Y", "R1Z", "R20", "R30", "R40", "R5XCA", "SCA"];
let cache: { at: number; data: unknown } | null = null;

export const GET = handle(async () => {
  const key = process.env.EIA_API_KEY;
  if (!key) return NextResponse.json({ configured: false });
  if (cache && Date.now() - cache.at < 6 * 3600 * 1000) return NextResponse.json(cache.data);
  const url = new URL(API_LINKS.eiaDiesel);
  url.searchParams.set("api_key", key);
  url.searchParams.set("frequency", "weekly");
  url.searchParams.set("data[0]", "value");
  AREAS.forEach(a => url.searchParams.append("facets[series][]", `EMD_EPD2D_PTE_${a}_DPG`));
  url.searchParams.set("sort[0][column]", "period");
  url.searchParams.set("sort[0][direction]", "desc");
  url.searchParams.set("length", String(AREAS.length * 3));
  const res = await fetch(url, { next: { revalidate: 21600 } });
  if (!res.ok) throw new Error(`EIA request failed (${res.status})`);
  const j = await res.json() as { response?: { data?: { period: string; series: string; value: string | number }[] } };
  const data = j.response?.data ?? [];
  const areas = AREAS.map(area => {
    const pts = data.filter(d => d.series === `EMD_EPD2D_PTE_${area}_DPG`).sort((a, b) => b.period.localeCompare(a.period));
    const cur = pts[0], prev = pts[1];
    return { area, latest: cur ? Number(cur.value) : null, previous: prev ? Number(prev.value) : null, period: cur?.period ?? null, previousPeriod: prev?.period ?? null };
  });
  const out = { configured: true, areas, updatedAt: new Date().toISOString() };
  cache = { at: Date.now(), data: out };
  return NextResponse.json(out);
});
