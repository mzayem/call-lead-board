import { NextResponse, type NextRequest } from "next/server";
import { handle } from "@/lib/api";
import { db } from "@/lib/db";
import { queryCensus, fetchSegmentRows, censusToCand, candToCarrier, activePropertyMcs, CensusRateLimitError, type MappedCarrier } from "@/lib/fmcsa";
import { classifySegment, passesFilters, score as scoreCand, assignPriority, balanceMix, primaryEquipment, type Cand, type Segment } from "@/lib/leadScoring";
import { motusLookupPaced, motusMcFor, type MotusInfo } from "@/lib/motus";
import { normState } from "@/lib/normalize";
import { getUsage, consume, limitMessage } from "@/lib/quota";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const list = (s: string | null) => (s ?? "").split(",").map(x => x.trim()).filter(Boolean);
const flag = (s: string | null) => s === "1" || s === "true";
const LEGACY_KEYS = ["states", "ages", "fleet", "cargo", "mcOnly", "activeOnly", "hasPhone", "hasEmail", "forHire", "interstate"];
const HARD_CAP = 250;
const DEADLINE_MS = 270_000;

type Item = { cand: Cand; seg: Segment; score: number };

/** Take turns from two ranked lists, so older carriers are not crowded out by higher-scoring new ones. */
function interleave<T>(a: T[], b: T[]): T[] {
  const out: T[] = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) { if (i < a.length) out.push(a[i]); if (i < b.length) out.push(b[i]); }
  return out;
}

async function accountKeys(dots: string[], mcs: string[]) {
  const haveDot = new Set<string>(), haveMc = new Set<string>();
  for (let i = 0; i < dots.length; i += 5000) {
    const r = await db.lead.findMany({ where: { dotNumber: { in: dots.slice(i, i + 5000) } }, select: { dotNumber: true } });
    r.forEach(x => x.dotNumber && haveDot.add(x.dotNumber));
  }
  for (let i = 0; i < mcs.length; i += 5000) {
    const r = await db.lead.findMany({ where: { mcNumber: { in: mcs.slice(i, i + 5000) } }, select: { mcNumber: true } });
    r.forEach(x => x.mcNumber && haveMc.add(x.mcNumber));
  }
  return { haveDot, haveMc };
}

function applyMotus(c: Cand, info: MotusInfo): Cand | null {
  const mc = motusMcFor(info, c.mc);
  if (!mc || !mc.active || !mc.property) return null;
  if (info.outOfService || info.dotActive === false) return null;
  const phones = info.phones.length ? info.phones : [c.phone, c.phone2].filter((p): p is string => !!p);
  return {
    ...c,
    mcActive: true, propertyAuthority: true, outOfService: false, dotActive: true,
    mcSince: mc.insuranceDate ?? c.mcSince ?? null,
    officers: info.officers.length ? info.officers : c.officers,
    email: info.email ?? c.email,
    phone: phones[0] ?? c.phone, phone2: phones[1] ?? c.phone2 ?? null,
    street: info.street ?? c.street, city: info.city ?? c.city, state: info.state ?? c.state, zip: info.zip ?? c.zip,
    country: info.country ?? c.country,
    drivers: info.drivers ?? c.drivers,
    motus: "verified",
  };
}

/** How many of the requested carriers today's cap still allows. */
async function allowance(requested: number) {
  return Math.min(requested, (await getUsage("carriers")).remaining);
}
/** Charge for the rows about to be returned, dropping any the cap no longer covers. */
async function charge<T>(rows: T[], requested: number) {
  const kept = rows.slice(0, await consume("carriers", rows.length));
  return { rows: kept, quota: { ...(await getUsage("carriers")), requested, granted: kept.length } };
}
const capped = () => NextResponse.json({ error: limitMessage("carriers") }, { status: 429 });

export const GET = handle(async (req: NextRequest) => {
  const sp = req.nextUrl.searchParams;
  const startedAt = Date.now();

  // Legacy free-form search (kept for existing callers) when no segment is requested.
  if (!sp.has("segment") && LEGACY_KEYS.some(k => sp.has(k))) {
    const fleet = parseInt(sp.get("fleet") ?? "", 10);
    const requested = Math.min(Math.max(parseInt(sp.get("limit") ?? "50", 10) || 50, 1), 500);
    const limit = await allowance(requested);
    if (limit < 1) return capped();
    try {
      const rows = await queryCensus({
        states: list(sp.get("states")), ages: list(sp.get("ages")), fleet: isFinite(fleet) ? fleet : null, cargo: list(sp.get("cargo")),
        mcOnly: flag(sp.get("mcOnly")), activeOnly: flag(sp.get("activeOnly")), hasPhone: flag(sp.get("hasPhone")), hasEmail: flag(sp.get("hasEmail")),
        forHire: flag(sp.get("forHire")), interstate: flag(sp.get("interstate")), limit,
      });
      const dots = rows.map(r => r.dotNumber).filter((d): d is string => !!d);
      const existing = dots.length ? await db.lead.findMany({ where: { dotNumber: { in: dots } }, select: { dotNumber: true } }) : [];
      const have = new Set(existing.map(e => e.dotNumber));
      const out = rows.map(r => ({ ...r, inAccounts: !!r.dotNumber && have.has(r.dotNumber) }));
      const paid = await charge(out, requested);
      return NextResponse.json({ rows: paid.rows, total: paid.rows.length, quota: paid.quota });
    } catch (e) {
      if (e instanceof CensusRateLimitError) return NextResponse.json({ error: e.message }, { status: 429 });
      throw e;
    }
  }

  const segParam = (sp.get("segment") ?? "all").toLowerCase();
  const older = segParam === "all" && flag(sp.get("older"));
  // "all" means new carriers only, unless older ones are asked for
  const segs: Segment[] = segParam === "all" ? (older ? [1, 2, 3] : [1, 2]) : ["1", "2", "3", "4"].includes(segParam) ? [parseInt(segParam, 10) as Segment] : [1, 2];
  const requested = Math.min(Math.max(parseInt(sp.get("limit") ?? "100", 10) || 100, 1), 500);
  const limit = await allowance(requested);
  if (limit < 1) return capped();
  const verify = sp.get("verify") === "motus"; // live, one carrier at a time
  const bulk = sp.get("verify") === "fast";   // FMCSA daily authority file, hundreds per request
  const mix = flag(sp.get("mix"));
  const includeAccounts = flag(sp.get("includeAccounts"));
  const states = list(sp.get("states")).map(s => normState(s)).filter((s): s is string => !!s);

  if (verify && (await getUsage("motus")).remaining < 1) return NextResponse.json({ error: `${limitMessage("motus")} Or turn off Verify in Motus.` }, { status: 429 });

  // 1) pull + census-level filters
  const pool: Item[] = [];
  const seen = new Set<string>();
  let pulled = 0;
  try {
    // requested together; the fetch layer runs at most two at a time
    const fetched = await Promise.all(segs.map(seg => fetchSegmentRows(seg as 1 | 2 | 3 | 4, { states, maxPages: 3, wantMore: r => r.length < limit * 40 })));
    for (const [n, seg] of segs.entries()) {
      const rows = fetched[n];
      pulled += rows.length;
      for (const r of rows) {
        const cand = censusToCand(r);
        if (!cand.dot || seen.has(cand.dot)) continue;
        if (!passesFilters(cand, { segment: seg }).ok) continue;
        seen.add(cand.dot);
        pool.push({ cand, seg, score: scoreCand(cand, seg) });
      }
    }
  } catch (e) {
    if (e instanceof CensusRateLimitError) return NextResponse.json({ error: e.message }, { status: 429 });
    throw e;
  }

  // 2) exclude carriers already in accounts (DOT and MC)
  const { haveDot, haveMc } = await accountKeys(pool.map(i => i.cand.dot!).filter(Boolean), pool.map(i => i.cand.mc!).filter(Boolean));
  const inAcc = (c: Cand) => (!!c.dot && haveDot.has(c.dot)) || (!!c.mc && haveMc.has(c.mc));
  const eligible = (includeAccounts ? pool : pool.filter(i => !inAcc(i.cand))).sort((a, b) => b.score - a.score);

  // 3) rank (balanced by equipment if asked), then optionally verify
  const rank = (items: Item[], n: number) => mix ? balanceMix(items, n) : items.slice(0, n);
  const pick = (n: number) => older
    ? interleave(rank(eligible.filter(i => i.seg !== 3), n), rank(eligible.filter(i => i.seg === 3), n)).slice(0, n)
    : rank(eligible, n);
  let chosen: Item[];
  let verifiedCount = 0, motusFailures = 0, lookups = 0, motusUnreachable = false, motusCapped = false;
  if (verify) {
    const order = pick(Math.min(eligible.length, older || mix ? HARD_CAP : eligible.length));
    const verified: Item[] = [];
    let idx = 0, consecutiveFail = 0;
    // Count Motus checks in `lookups` and write the total once at the end.
    const allowed = Math.min(HARD_CAP, (await getUsage("motus")).remaining);
    const worker = async () => {
      while (verified.length < limit && lookups < HARD_CAP && Date.now() - startedAt < DEADLINE_MS && consecutiveFail < 8) {
        const it = order[idx++];
        if (!it) return;
        if (lookups >= allowed) { motusCapped = true; return; }
        lookups++;
        const r = await motusLookupPaced(it.cand.dot!);
        if (r.status === "error" || r.status === "ratelimited") { motusFailures++; consecutiveFail++; continue; }
        consecutiveFail = 0;
        if (r.status !== "ok") continue;
        const c2 = applyMotus(it.cand, r.info);
        if (!c2) continue;
        const seg2 = classifySegment(c2) ?? it.seg;
        const segUse = segs.includes(seg2) ? seg2 : it.seg;
        if (!passesFilters(c2, { segment: segUse }).ok) continue;
        if (verified.length < limit) verified.push({ cand: c2, seg: segUse, score: scoreCand(c2, segUse) });
      }
    };
    try { await Promise.all([worker(), worker()]); }
    finally { await consume("motus", lookups); }
    verifiedCount = verified.length;
    motusUnreachable = verifiedCount === 0 && motusFailures > 0;
    if (motusUnreachable) {
      const fallback = pick(limit);
      chosen = fallback.map(i => ({ ...i, cand: { ...i.cand, motus: "unverified" as const } }));
    } else chosen = verified;
  } else if (bulk) {
    const order = pick(Math.min(eligible.length, limit * 4));
    try {
      const active = await activePropertyMcs(order.map(i => ({ dot: i.cand.dot!, mc: i.cand.mc! })));
      chosen = order.filter(i => active.has(`${i.cand.dot}:${i.cand.mc}`)).slice(0, limit).map(i => ({ ...i, cand: { ...i.cand, motus: "verified" as const } }));
      verifiedCount = chosen.length;
    } catch (e) {
      if (!(e instanceof CensusRateLimitError)) throw e;
      motusFailures = 1; motusUnreachable = true;
      chosen = pick(limit).map(i => ({ ...i, cand: { ...i.cand, motus: "unverified" as const } }));
    }
  } else {
    chosen = pick(limit);
  }

  // 4) rows, priority, counts
  const paid = await charge(chosen.sort((a, b) => b.score - a.score), requested);
  chosen = paid.rows;
  const rows: (MappedCarrier & { inAccounts: boolean })[] = chosen
    .map(i => ({ ...candToCarrier(i.cand, i.seg), inAccounts: inAcc(i.cand) }));
  assignPriority(rows as { segment: number | null; score: number | null; priority?: string | null }[]);
  const byPriority: Record<string, number> = { P1: 0, P2: 0, P3: 0 };
  const bySegment: Record<string, number> = {};
  const byEquipment: Record<string, number> = {};
  chosen.forEach((i, k) => {
    const r = rows[k];
    byPriority[r.priority ?? "P3"] = (byPriority[r.priority ?? "P3"] ?? 0) + 1;
    bySegment[String(r.segment)] = (bySegment[String(r.segment)] ?? 0) + 1;
    const e = primaryEquipment(i.cand);
    byEquipment[e] = (byEquipment[e] ?? 0) + 1;
  });
  return NextResponse.json({
    rows, total: eligible.length, counts: { byPriority, bySegment, byEquipment },
    ...(verify || bulk ? { verify: verify ? "motus" : "fast", verifiedCount, motusFailures, lookups, motusUnreachable } : { verify: "off" }),
    pulled, quota: paid.quota, motusCapped,
  });
});
