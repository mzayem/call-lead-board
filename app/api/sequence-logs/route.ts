import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handle } from "@/lib/api";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Per lead in a sequence that is not Done: the call/email/text/skip entries logged since it was enrolled, oldest first. */
export const GET = handle(async (req: NextRequest) => {
  const sequenceId = req.nextUrl.searchParams.get("sequenceId");
  if (!sequenceId) return NextResponse.json({ error: "sequenceId required" }, { status: 400 });
  const leads = await db.lead.findMany({
    where: { sequenceId, NOT: { stepLabel: "Done" } },
    select: { id: true, stepIndex: true, lastCallAt: true, lastActivityAt: true, sequenceStart: true, activities: { where: { type: { in: ["call", "email", "text", "skip"] } }, orderBy: { at: "asc" }, select: { type: true, at: true } } },
    take: 5000,
  });
  const rows = leads.map(l => ({
    id: l.id, stepIndex: l.stepIndex, lastCallAt: l.lastCallAt,
    lastActivityAt: l.lastActivityAt,
    // newest logged call / any outreach, so the lead record can be brought up to date
    loggedCall: l.activities.filter(a => a.type === "call").map(a => a.at).sort((x, y) => +y - +x)[0] ?? null,
    loggedAny: l.activities.filter(a => a.type !== "skip").map(a => a.at).sort((x, y) => +y - +x)[0] ?? null, sequenceStart: l.sequenceStart,
    types: l.activities.filter(a => !l.sequenceStart || a.at >= l.sequenceStart).map(a => a.type),
  }));
  return NextResponse.json({ rows });
});
