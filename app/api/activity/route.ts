import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handle } from "@/lib/api";
import type { Prisma } from "@prisma/client";

export const dynamic = "force-dynamic";

const TYPES = ["call", "email", "text", "skip", "note", "stage", "import", "enrich", "followup", "agreement", "offer"];
const s = (v: unknown, max: number) => { const t = String(v ?? "").trim(); return t ? t.slice(0, max) : null; };

export const GET = handle(async (req: NextRequest) => {
  const p = req.nextUrl.searchParams;
  const where: Prisma.ActivityWhereInput = {};
  const leadId = p.get("leadId"); if (leadId) where.leadId = leadId;
  const types = (p.get("type") ?? "").split(",").filter(Boolean); if (types.length) where.type = { in: types };
  const at: Prisma.DateTimeFilter = {};
  const from = p.get("from"), to = p.get("to");
  if (from && !isNaN(+new Date(from))) at.gte = new Date(from);
  if (to && !isNaN(+new Date(to))) at.lte = new Date(to);
  if (at.gte || at.lte) where.at = at;
  const limit = Math.min(500, Math.max(1, parseInt(p.get("limit") ?? "50", 10) || 50));
  const page = Math.max(1, parseInt(p.get("page") ?? "1", 10) || 1);
  const [rows, total] = await Promise.all([
    db.activity.findMany({ where, orderBy: [{ at: "desc" }, { id: "desc" }], skip: (page - 1) * limit, take: limit, include: { lead: { select: { company: true, ownerName: true } } } }),
    db.activity.count({ where }),
  ]);
  return NextResponse.json({ rows, total });
});

export const POST = handle(async (req: NextRequest) => {
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b) return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  if (!TYPES.includes(b.type as string)) return NextResponse.json({ error: "Invalid type" }, { status: 400 });
  const leadId = String(b.leadId ?? "");
  const lead = leadId ? await db.lead.findUnique({ where: { id: leadId }, select: { id: true } }) : null;
  if (!lead) return NextResponse.json({ error: "Lead not found" }, { status: 404 });
  const at = b.at ? new Date(b.at as string) : new Date();
  const row = await db.activity.create({
    data: {
      leadId, type: b.type as string, at: isNaN(+at) ? new Date() : at, by: s(b.by, 80), disposition: s(b.disposition, 24),
      connected: !!b.connected, subject: s(b.subject, 500), body: b.body == null ? null : String(b.body).slice(0, 20000),
      note: b.note == null ? null : String(b.note).slice(0, 20000), number: s(b.number, 20),
    },
  });
  return NextResponse.json(row);
});
