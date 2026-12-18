import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handle } from "@/lib/api";

export const dynamic = "force-dynamic";


export const GET = handle(async (req: NextRequest) => {
  const now = new Date();
  const eod = new Date(now); eod.setHours(23, 59, 59, 999);
  // With ?since=<start of your day>, "due" counts only leads you have not called or emailed yet today.
  const sinceRaw = req.nextUrl.searchParams.get("since"); const since = sinceRaw ? new Date(sinceRaw) : null;
  const dueWhere = { nextDueAt: { lte: eod }, sequenceId: { not: null },
    ...(since && !isNaN(+since) ? { AND: [{ OR: [{ lastCallAt: null }, { lastCallAt: { lt: since } }] }, { OR: [{ lastActivityAt: null }, { lastActivityAt: { lt: since } }] },
      { activities: { none: { type: { in: ["call", "email", "text"] }, at: { gte: since } } } }] } : {}) };
  const [stages, tags, seqs, seqDue, open, overdue, total, due] = await Promise.all([
    db.lead.groupBy({ by: ["stage"], _count: { _all: true } }),
    db.$queryRaw<{ tag: string; count: number }[]>`SELECT t AS tag, count(*)::int AS count FROM "Lead", unnest("tags") AS t GROUP BY t ORDER BY count DESC, t ASC`,
    db.lead.groupBy({ by: ["sequenceId"], where: { sequenceId: { not: null } }, _count: { _all: true }, _max: { sequenceName: true } }),
    db.lead.groupBy({ by: ["sequenceId"], where: dueWhere, _count: { _all: true } }),
    db.lead.count({ where: { followUpAt: { not: null } } }),
    db.lead.count({ where: { followUpAt: { lt: now } } }),
    db.lead.count(),
    db.lead.count({ where: dueWhere }),
  ]);
  const dueBy = new Map(seqDue.map(s => [s.sequenceId, s._count._all]));
  return NextResponse.json({
    byStage: Object.fromEntries(stages.map(s => [s.stage, s._count._all])),
    tags,
    sequences: seqs.map(s => ({ id: s.sequenceId, name: s._max.sequenceName ?? s.sequenceId, enrolled: s._count._all, due: dueBy.get(s.sequenceId) ?? 0 })),
    followUps: { open, overdue },
    total,
    due,
  });
});
