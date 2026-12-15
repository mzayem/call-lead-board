import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handle } from "@/lib/api";
import type { Prisma } from "@prisma/client";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };
const s = (v: unknown, max: number) => { const t = String(v ?? "").trim(); return t ? t.slice(0, max) : null; };

export const PATCH = handle(async (req: NextRequest, { params }: Ctx) => {
  const { id } = await params;
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const d: Prisma.ActivityUpdateInput = {};
  if ("disposition" in b) d.disposition = s(b.disposition, 24);
  if ("connected" in b) d.connected = !!b.connected;
  if ("subject" in b) d.subject = s(b.subject, 500);
  if ("body" in b) d.body = b.body == null ? null : String(b.body).slice(0, 20000);
  if ("note" in b) d.note = b.note == null ? null : String(b.note).slice(0, 20000);
  if ("number" in b) d.number = s(b.number, 20);
  if ("by" in b) d.by = s(b.by, 80);
  if ("at" in b) { const at = new Date(b.at as string); if (!isNaN(+at)) d.at = at; }
  const r = await db.activity.updateMany({ where: { id }, data: d });
  if (!r.count) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(await db.activity.findUnique({ where: { id } }));
});

export const DELETE = handle(async (_req: NextRequest, { params }: Ctx) => {
  const { id } = await params;
  const r = await db.activity.deleteMany({ where: { id } });
  if (!r.count) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
});
