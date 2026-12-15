import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { handle } from "@/lib/api";
import { buildWhere, buildOrderBy } from "@/lib/leadQuery";

export const dynamic = "force-dynamic";

export const maxDuration = 60;

const COLS = ["company", "ownerName", "phone", "phone2", "email", "state", "city", "zip", "timezone", "dotNumber", "mcNumber", "trucks", "equipment", "cargo", "authorityStatus", "authorityDate", "source", "stage", "status", "tags", "note", "owner", "sequenceName", "stepLabel", "nextDueAt", "callCount", "connectCount", "emailCount", "lastCallAt", "lastDisposition", "lastActivityAt", "followUpAt", "followUpPriority", "createdAt", "updatedAt", "segment", "leadType", "priority", "score", "opener", "talkingPoint", "hauling", "drivers", "milesReported", "watchOuts", "address"] as const;

function cell(v: unknown): string {
  if (v == null) return "";
  const s = v instanceof Date ? v.toISOString() : Array.isArray(v) ? v.join("; ") : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export const GET = handle(async (req: NextRequest) => {
  const p = req.nextUrl.searchParams;
  const rows = await db.lead.findMany({ where: buildWhere(p), orderBy: buildOrderBy(p), take: 50000 });
  const lines = [COLS.join(",")];
  for (const r of rows) lines.push(COLS.map(c => cell((r as Record<string, unknown>)[c])).join(","));
  return new Response("\uFEFF" + lines.join("\r\n"), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="leads-${new Date().toISOString().slice(0, 10)}.csv"` },
  });
});
