import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handle } from "@/lib/api";
import { cleanLead } from "@/lib/normalize";
import type { Prisma } from "@prisma/client";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };
const INC = ["callCount", "connectCount", "emailCount"] as const;
const tagList = (v: unknown) => (Array.isArray(v) ? v : []).map(t => String(t).trim().slice(0, 80)).filter(Boolean);

export const GET = handle(async (_req: NextRequest, { params }: Ctx) => {
  const { id } = await params;
  const lead = await db.lead.findUnique({ where: { id } });
  if (!lead) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(lead);
});

export const PATCH = handle(async (req: NextRequest, { params }: Ctx) => {
  const { id } = await params;
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const data: Record<string, unknown> = body.set && typeof body.set === "object" ? cleanLead(body.set as Record<string, unknown>) : {};
  const inc = (body.inc ?? {}) as Record<string, unknown>;
  for (const k of INC) {
    const n = Number(inc[k]);
    if (Number.isFinite(n) && n !== 0) data[k] = { increment: Math.trunc(n) };
  }
  const add = tagList(body.addTags), rem = tagList(body.removeTags);
  const lead = await db.$transaction(async tx => {
    const cur = await tx.lead.findUnique({ where: { id }, select: { tags: true } });
    if (!cur) return null;
    if (add.length || rem.length) {
      const base = Array.isArray(data.tags) ? (data.tags as string[]) : cur.tags;
      data.tags = [...new Set([...base, ...add])].filter(t => !rem.includes(t));
    }
    if (data.dotNumber) {
      const ex = await tx.lead.findUnique({ where: { dotNumber: data.dotNumber as string }, select: { id: true } });
      if (ex && ex.id !== id) throw new Error("Another lead already has that DOT number");
    }
    return tx.lead.update({ where: { id }, data: data as Prisma.LeadUpdateInput });
  });
  if (!lead) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(lead);
});

export const DELETE = handle(async (_req: NextRequest, { params }: Ctx) => {
  const { id } = await params;
  const r = await db.lead.deleteMany({ where: { id } });
  if (!r.count) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
});
