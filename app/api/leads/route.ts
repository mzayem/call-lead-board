import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handle } from "@/lib/api";
import { cleanLead } from "@/lib/normalize";
import { buildWhere, buildOrderBy } from "@/lib/leadQuery";
import type { Prisma } from "@prisma/client";

export const dynamic = "force-dynamic";


export const GET = handle(async (req: NextRequest) => {
  const p = req.nextUrl.searchParams;
  const per = Math.min(150, Math.max(1, parseInt(p.get("per") ?? "50", 10) || 50));
  const page = Math.max(1, parseInt(p.get("page") ?? "1", 10) || 1);
  const where = buildWhere(p);
  const [rows, total] = await Promise.all([
    db.lead.findMany({ where, orderBy: buildOrderBy(p), skip: (page - 1) * per, take: per }),
    db.lead.count({ where }),
  ]);
  return NextResponse.json({ rows, total, page, per });
});

export const POST = handle(async (req: NextRequest) => {
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  const data = cleanLead(body as Record<string, unknown>);
  if (!String((body as Record<string, unknown>).company ?? "").trim()) return NextResponse.json({ error: "Company is required" }, { status: 400 });
  if (data.dotNumber) {
    const ex = await db.lead.findUnique({ where: { dotNumber: data.dotNumber as string }, select: { id: true } });
    if (ex) return NextResponse.json({ duplicate: true, id: ex.id });
  }
  const lead = await db.lead.create({ data: data as Prisma.LeadCreateInput });
  return NextResponse.json(lead);
});
