import { NextResponse, type NextRequest } from "next/server";
import { handle } from "@/lib/api";
import { db } from "@/lib/db";
import { queryCensus } from "@/lib/fmcsa";

export const dynamic = "force-dynamic";

const list = (s: string | null) => (s ?? "").split(",").map(x => x.trim()).filter(Boolean);
const flag = (s: string | null) => s === "1" || s === "true";

export const GET = handle(async (req: NextRequest) => {
  const sp = req.nextUrl.searchParams;
  const fleet = parseInt(sp.get("fleet") ?? "", 10);
  const limit = Math.min(Math.max(parseInt(sp.get("limit") ?? "50", 10) || 50, 1), 500);
  const rows = await queryCensus({
    states: list(sp.get("states")), ages: list(sp.get("ages")), fleet: isFinite(fleet) ? fleet : null, cargo: list(sp.get("cargo")),
    mcOnly: flag(sp.get("mcOnly")), activeOnly: flag(sp.get("activeOnly")), hasPhone: flag(sp.get("hasPhone")), hasEmail: flag(sp.get("hasEmail")),
    forHire: flag(sp.get("forHire")), interstate: flag(sp.get("interstate")), limit,
  });
  const dots = rows.map(r => r.dotNumber).filter((d): d is string => !!d);
  const existing = dots.length ? await db.lead.findMany({ where: { dotNumber: { in: dots } }, select: { dotNumber: true } }) : [];
  const have = new Set(existing.map(e => e.dotNumber));
  const out = rows.map(r => ({ ...r, inAccounts: !!r.dotNumber && have.has(r.dotNumber) }));
  return NextResponse.json({ rows: out, total: out.length });
});
