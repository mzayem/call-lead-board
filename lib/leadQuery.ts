import type { Prisma } from "@prisma/client";
import { AGE_BUCKETS, SCOPES } from "./constants";

type P = URLSearchParams;
const list = (p: P, k: string) =>
  (p.get(k) ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
const monthsAgo = (m: number) => {
  const d = new Date();
  d.setMonth(d.getMonth() - m);
  return d;
};

export function toParams(
  q: string | P | Record<string, string | undefined> | null | undefined,
): P {
  if (!q) return new URLSearchParams();
  if (typeof q === "string") return new URLSearchParams(q.replace(/^\?/, ""));
  if (q instanceof URLSearchParams) return q;
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) if (v != null) p.set(k, v);
  return p;
}

/** Build a Prisma where clause from the shared lead filter params. */
export function buildWhere(
  input: string | P | Record<string, string | undefined> | null | undefined,
): Prisma.LeadWhereInput {
  const p = toParams(input);
  const and: Prisma.LeadWhereInput[] = [];

  const view = p.get("view");
  // picking stages in Accounts searches every stage, not just the account ones
  if (
    view &&
    SCOPES[view] &&
    !(view === "accounts" && list(p, "stages").length)
  )
    and.push({ stage: { in: SCOPES[view] } });

  const q = (p.get("q") ?? "").trim();
  if (q) {
    const d = q.replace(/\D/g, "");
    const or: Prisma.LeadWhereInput[] = [
      { company: { contains: q, mode: "insensitive" } },
      { ownerName: { contains: q, mode: "insensitive" } },
      { email: { contains: q, mode: "insensitive" } },
    ];
    if (d.length >= 3) {
      or.push(
        { phone: { contains: d } },
        { phone2: { contains: d } },
        { dotNumber: { contains: d.replace(/^0+/, "") || d } },
        { mcNumber: { contains: d.replace(/^0+/, "") || d } },
      );
    }
    and.push({ OR: or });
  }

  const ids = list(p, "ids");
  if (ids.length) and.push({ id: { in: ids } });
  const states = list(p, "states");
  if (states.length) and.push({ state: { in: states } });
  const eq = list(p, "equipment");
  if (eq.length) and.push({ equipment: { hasSome: eq } });
  const xeq = list(p, "excludeEquipment");
  if (xeq.length) and.push({ NOT: { equipment: { hasSome: xeq } } });
  const stages = list(p, "stages");
  if (stages.length) and.push({ stage: { in: stages } });

  // showed interest on a call or by message, and has not since been ruled out
  if (p.get("interested") === "1")
    and.push({
      OR: [
        { tags: { hasSome: ["Interested", "Replied"] } },
        { lastDisposition: { in: ["interested", "callback"] } },
      ],
      stage: { notIn: ["cool_off", "disqualified", "closed_lost"] },
    });

  const status = list(p, "status");
  if (status.length) {
    const lead = status.filter((s) =>
      ["new", "attempted", "connected"].includes(s),
    );
    const auth = status.filter((s) => !lead.includes(s));
    const or: Prisma.LeadWhereInput[] = [];
    if (lead.length) or.push({ status: { in: lead } });
    if (auth.length) or.push({ authorityStatus: { in: auth } });
    and.push({ OR: or });
  }

  const ages = list(p, "ages");
  if (ages.length) {
    const or: Prisma.LeadWhereInput[] = [];
    for (const k of ages) {
      const b = AGE_BUCKETS.find((x) => x.key === k);
      if (!b) continue;
      const f: Prisma.DateTimeNullableFilter = {};
      if (b.min > 0) f.lte = monthsAgo(b.min);
      if (b.max < 100000) f.gt = monthsAgo(b.max);
      or.push({ authorityDate: f.lte || f.gt ? f : { not: null } });
    }
    if (or.length) and.push({ OR: or });
  }

  const tz = list(p, "tz");
  if (tz.length) {
    const real = tz.filter((t) => t !== "__none__");
    const or: Prisma.LeadWhereInput[] = [];
    if (real.length) or.push({ timezone: { in: real } });
    if (tz.includes("__none__")) or.push({ timezone: null });
    and.push({ OR: or });
  }

  const tags = list(p, "tag");
  if (tags.length) {
    const real = tags.filter((t) => t !== "__none__");
    const or: Prisma.LeadWhereInput[] = [];
    if (real.length) or.push({ tags: { hasSome: real } });
    if (tags.includes("__none__")) or.push({ tags: { isEmpty: true } });
    and.push({ OR: or });
  }

  const fu = p.get("followUp");
  if (fu === "has") and.push({ followUpAt: { not: null } });
  else if (fu === "overdue") and.push({ followUpAt: { lt: new Date() } });
  else if (fu === "none") and.push({ followUpAt: null });

  const disp = list(p, "disposition");
  if (disp.length) and.push({ lastDisposition: { in: disp } });
  const xdisp = list(p, "excludeDisposition");
  if (xdisp.length)
    and.push({
      OR: [{ lastDisposition: null }, { lastDisposition: { notIn: xdisp } }],
    });

  const na = p.get("noActivity");
  if (na === "call") and.push({ callCount: 0 });
  else if (na === "email") and.push({ emailCount: 0 });
  else if (na === "neither") and.push({ callCount: 0, emailCount: 0 });

  const seq = list(p, "sequenceId");
  if (seq.length) {
    const real = seq.filter((s) => s !== "__none__");
    const or: Prisma.LeadWhereInput[] = [];
    if (real.length) or.push({ sequenceId: { in: real } });
    if (seq.includes("__none__")) or.push({ sequenceId: null });
    and.push({ OR: or });
  }
  // Leads with no call/email/text logged since this moment (the start of your day).
  const nw = p.get("notWorkedSince");
  const nwd = nw ? new Date(nw) : null;
  if (nwd && !isNaN(+nwd))
    and.push(
      { OR: [{ lastCallAt: null }, { lastCallAt: { lt: nwd } }] },
      { OR: [{ lastActivityAt: null }, { lastActivityAt: { lt: nwd } }] },
      {
        activities: {
          none: { type: { in: ["call", "email", "text"] }, at: { gte: nwd } },
        },
      },
    );
  // outreach=yes: at least one call/email/text logged. outreach=no: none yet.
  const oc = p.get("outreach");
  const OUT = { type: { in: ["call", "email", "text"] } };
  if (oc === "yes") and.push({ activities: { some: OUT } });
  else if (oc === "no") and.push({ activities: { none: OUT } });
  const os = p.get("outreachSince");
  const osd = os ? new Date(os) : null;
  if (osd && !isNaN(+osd))
    and.push({ activities: { some: { ...OUT, at: { gte: osd } } } });
  const due = p.get("dueBefore");
  if (due) {
    const d = new Date(due);
    if (!isNaN(+d)) and.push({ nextDueAt: { lte: d } });
  }
  const sl = list(p, "stepLabel");
  if (sl.length) and.push({ stepLabel: { in: sl } });
  const xsl = list(p, "excludeStepLabel");
  if (xsl.length)
    and.push({ OR: [{ stepLabel: null }, { stepLabel: { notIn: xsl } }] });

  const prio = list(p, "priority")
    .map((x) => x.toUpperCase())
    .filter((x) => ["P1", "P2", "P3"].includes(x));
  if (prio.length) and.push({ priority: { in: prio } });
  const segs = list(p, "segment")
    .map((x) => parseInt(x, 10))
    .filter((x) => isFinite(x));
  if (segs.length) and.push({ segment: { in: segs } });
  const lt = list(p, "leadType");
  if (lt.length) and.push({ leadType: { in: lt } });

  const owner = list(p, "owner");
  if (owner.length) {
    const real = owner.filter((o) => o !== "__none__");
    const or: Prisma.LeadWhereInput[] = [];
    if (real.length) or.push({ owner: { in: real } });
    if (owner.includes("__none__")) or.push({ owner: null });
    and.push({ OR: or });
  }

  return and.length ? { AND: and } : {};
}

const SORTS = [
  "stage",
  "state",
  "followUpAt",
  "authorityDate",
  "trucks",
  "company",
  "lastCallAt",
  "lastActivityAt",
  "callCount",
  "updatedAt",
  "nextDueAt",
  "createdAt",
  "score",
  "priority",
];
const NULLABLE = [
  "state",
  "followUpAt",
  "authorityDate",
  "trucks",
  "lastCallAt",
  "lastActivityAt",
  "nextDueAt",
  "score",
  "priority",
];

export function buildOrderBy(
  input: string | P | Record<string, string | undefined> | null | undefined,
): Prisma.LeadOrderByWithRelationInput[] {
  const p = toParams(input);
  let sort = p.get("sort") ?? "default";
  if (!SORTS.includes(sort)) sort = "default";
  const dirIn = p.get("dir");
  if (sort === "default")
    return [{ updatedAt: dirIn === "asc" ? "asc" : "desc" }, { id: "asc" }];
  if (sort === "score") {
    const d = dirIn === "asc" ? "asc" : "desc";
    return [{ score: { sort: d, nulls: "last" } }, { id: "asc" }];
  }
  if (sort === "priority") {
    const d = dirIn === "desc" ? "desc" : "asc";
    return [
      { priority: { sort: d, nulls: "last" } },
      { score: { sort: "desc", nulls: "last" } },
      { id: "asc" },
    ];
  }
  const dir = dirIn === "desc" ? "desc" : "asc";
  const first = (
    NULLABLE.includes(sort)
      ? { [sort]: { sort: dir, nulls: "last" } }
      : { [sort]: dir }
  ) as Prisma.LeadOrderByWithRelationInput;
  return [first, { id: "asc" }];
}
