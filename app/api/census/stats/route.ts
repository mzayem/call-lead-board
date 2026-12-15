import { NextResponse } from "next/server";
import { handle } from "@/lib/api";
import { socrata } from "@/lib/fmcsa";
import { normState } from "@/lib/normalize";

export const dynamic = "force-dynamic";

const DAY = 24 * 3600 * 1000;
let cache: { at: number; data: { state: string; count: number }[] } | null = null;

export const GET = handle(async () => {
  if (!cache || Date.now() - cache.at > DAY) {
    const rows = await socrata({ $select: "phy_state,count(*) as n", $group: "phy_state", $where: "status_code='A'", $limit: "100" }, 86400);
    const data = rows.map(r => ({ state: normState(r.phy_state), count: parseInt(String(r.n ?? r.count ?? "0"), 10) || 0 }))
      .filter((r): r is { state: string; count: number } => !!r.state).sort((a, b) => b.count - a.count);
    cache = { at: Date.now(), data };
  }
  return NextResponse.json({ states: cache.data, updatedAt: new Date(cache.at).toISOString() });
});
