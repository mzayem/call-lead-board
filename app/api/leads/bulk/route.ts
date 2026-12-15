import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handle } from "@/lib/api";
import { cleanLead } from "@/lib/normalize";
import { buildWhere } from "@/lib/leadQuery";
import type { Prisma } from "@prisma/client";

export const dynamic = "force-dynamic";

export const maxDuration = 60;

const tagList = (v: unknown) => [...new Set((Array.isArray(v) ? v : []).map(t => String(t).trim().slice(0, 80)).filter(Boolean))];

type Body = { ids?: unknown; query?: unknown; set?: Record<string, unknown>; addTags?: unknown; removeTags?: unknown };

function whereFrom(b: Body): Prisma.LeadWhereInput | null {
  if (Array.isArray(b.ids)) return { id: { in: b.ids.map(String) } };
  if (typeof b.query === "string") return buildWhere(b.query);
  return null;
}

export const PATCH = handle(async (req: NextRequest) => {
  const b = (await req.json().catch(() => ({}))) as Body;
  const where = whereFrom(b);
  if (!where) return NextResponse.json({ error: "ids or query required" }, { status: 400 });
  const set = b.set && typeof b.set === "object" ? cleanLead(b.set) : {};
  let updated = 0;
  if (Object.keys(set).length) {
    const r = await db.lead.updateMany({ where, data: set as Prisma.LeadUpdateManyMutationInput });
    updated = r.count;
  }
  const add = tagList(b.addTags), rem = tagList(b.removeTags);
  if (add.length || rem.length) {
    const rows = await db.lead.findMany({ where, select: { id: true } });
    const ids = rows.map(r => r.id);
    for (let i = 0; i < ids.length; i += 1000) {
      const chunk = ids.slice(i, i + 1000);
      await db.$executeRaw`UPDATE "Lead" SET "tags" = ARRAY(SELECT DISTINCT t FROM unnest("tags" || ${add}::text[]) AS t WHERE NOT (t = ANY(${rem}::text[]))), "updatedAt" = now() WHERE "id" = ANY(${chunk}::text[])`;
    }
    updated = Math.max(updated, ids.length);
  }
  return NextResponse.json({ updated });
});

export const DELETE = handle(async (req: NextRequest) => {
  const b = (await req.json().catch(() => ({}))) as Body;
  if ((b as { all?: boolean }).all === true) { const r = await db.lead.deleteMany({}); return NextResponse.json({ deleted: r.count }); }
  const where = whereFrom(b);
  if (!where) return NextResponse.json({ error: "ids or query required" }, { status: 400 });
  const r = await db.lead.deleteMany({ where });
  return NextResponse.json({ deleted: r.count });
});
