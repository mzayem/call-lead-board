import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { db } from "@/lib/db";
import { handle } from "@/lib/api";
import { cleanLead } from "@/lib/normalize";
import type { Prisma } from "@prisma/client";

export const dynamic = "force-dynamic";

export const maxDuration = 60;

export const POST = handle(async (req: NextRequest) => {
  const body = (await req.json().catch(() => null)) as { leads?: unknown; tag?: string; source?: string } | null;
  if (!body || !Array.isArray(body.leads)) return NextResponse.json({ error: "leads[] required" }, { status: 400 });
  const tag = String(body.tag ?? "").trim().slice(0, 80);
  const source = body.source ? String(body.source).slice(0, 12) : null;

  let invalid = 0, skipped = 0;
  const cleaned: Record<string, unknown>[] = [];
  for (const raw of body.leads as unknown[]) {
    if (!raw || typeof raw !== "object" || !String((raw as Record<string, unknown>).company ?? "").trim()) { invalid++; continue; }
    const c = cleanLead(raw as Record<string, unknown>);
    if (source && !c.source) c.source = source;
    const tags = new Set<string>(Array.isArray(c.tags) ? (c.tags as string[]) : []);
    if (tag) tags.add(tag);
    c.tags = [...tags];
    cleaned.push(c);
  }

  // in-batch dedupe
  const seenDot = new Set<string>(), seenPhone = new Set<string>();
  const batch: Record<string, unknown>[] = [];
  for (const c of cleaned) {
    const dot = c.dotNumber as string | null | undefined, ph = c.phone as string | null | undefined;
    if (dot) { if (seenDot.has(dot)) { skipped++; continue; } seenDot.add(dot); }
    else if (ph) { if (seenPhone.has(ph)) { skipped++; continue; } seenPhone.add(ph); }
    batch.push(c);
  }

  // dedupe vs DB
  const dots = [...new Set(batch.map(c => c.dotNumber as string).filter(Boolean))];
  const phones = [...new Set(batch.filter(c => !c.dotNumber && c.phone).map(c => c.phone as string))];
  const exDots = new Set<string>(), exPhones = new Set<string>();
  for (let i = 0; i < dots.length; i += 5000) {
    const r = await db.lead.findMany({ where: { dotNumber: { in: dots.slice(i, i + 5000) } }, select: { dotNumber: true } });
    r.forEach(x => x.dotNumber && exDots.add(x.dotNumber));
  }
  for (let i = 0; i < phones.length; i += 5000) {
    const r = await db.lead.findMany({ where: { phone: { in: phones.slice(i, i + 5000) } }, select: { phone: true } });
    r.forEach(x => x.phone && exPhones.add(x.phone));
  }
  const toCreate: Prisma.LeadCreateManyInput[] = [];
  for (const c of batch) {
    const dot = c.dotNumber as string | null | undefined, ph = c.phone as string | null | undefined;
    if ((dot && exDots.has(dot)) || (!dot && ph && exPhones.has(ph))) { skipped++; continue; }
    toCreate.push({ ...(c as Prisma.LeadCreateManyInput), id: randomUUID() });
  }

  let created = 0;
  const ids: string[] = [];
  for (let i = 0; i < toCreate.length; i += 500) {
    const chunk = toCreate.slice(i, i + 500);
    const r = await db.lead.createMany({ data: chunk, skipDuplicates: true });
    created += r.count;
    if (r.count === chunk.length) ids.push(...chunk.map(x => x.id as string));
    else {
      const found = await db.lead.findMany({ where: { id: { in: chunk.map(x => x.id as string) } }, select: { id: true } });
      ids.push(...found.map(f => f.id));
    }
  }
  skipped += toCreate.length - created;
  return NextResponse.json({ created, skipped, invalid, ids });
});
