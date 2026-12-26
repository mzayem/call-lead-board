import type { Lead, Sequence } from "./types";
import { STATE_NAMES, EQUIP_LABEL } from "./constants";
import { getStore } from "./store";

export type Action = {
  stepIdx: number;
  day: number;
  kind: "call" | "email" | "text";
  label: string;
  templateId?: string | null;
  talkTrack?: string;
  smsBody?: string;
  breakup?: boolean;
};

export function flatten(seq: Sequence): Action[] {
  const out: Action[] = [];
  [...seq.steps]
    .sort((a, b) => a.day - b.day)
    .forEach((s, i) => {
      if (s.call)
        out.push({
          stepIdx: i,
          day: s.day,
          kind: "call",
          label: `Day ${s.day} · Call`,
          talkTrack: s.talkTrack,
        });
      if (s.email)
        out.push({
          stepIdx: i,
          day: s.day,
          kind: "email",
          label: `Day ${s.day} · ${s.breakup ? "Break-up email" : "Email"}`,
          templateId: s.templateId,
          breakup: s.breakup,
        });
      if (s.text)
        out.push({
          stepIdx: i,
          day: s.day,
          kind: "text",
          label: `Day ${s.day} · Text`,
          smsBody: s.smsBody,
        });
    });
  return out;
}
export const startOfDay = (d: Date) => {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
};
export const endOfDay = (d: Date) => {
  const x = new Date(d);
  x.setHours(23, 59, 59, 999);
  return x;
};
export const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export type Calendar = { workDays: number[]; holidays: string[] };
const DEFAULT_CAL: Calendar = { workDays: [1, 2, 3, 4, 5], holidays: [] };
/** The company calendar from Settings (working weekdays + holidays). */
export function getCalendar(): Calendar {
  try {
    if (typeof window === "undefined") return DEFAULT_CAL;
    const s = getStore("settings");
    const workDays =
      Array.isArray(s.workDays) && s.workDays.length
        ? s.workDays
        : DEFAULT_CAL.workDays;
    return { workDays, holidays: (s.holidays ?? []).map((h) => h.date) };
  } catch {
    return DEFAULT_CAL;
  }
}
const isOff = (d: Date, c: Calendar) =>
  !c.workDays.includes(d.getDay()) || c.holidays.includes(dayKey(d));

/** Due date of day N (1-based). Only working days that are not holidays count; a start on a day off rolls to the next working day.
 *  countAll (the sequence's "count every day" override) ignores the calendar entirely. */
export function dueDate(
  start: Date,
  day: number,
  countAll: boolean,
  cal: Calendar = getCalendar(),
): Date {
  const d = startOfDay(start);
  if (countAll) {
    d.setDate(d.getDate() + day - 1);
    return d;
  }
  while (isOff(d, cal)) d.setDate(d.getDate() + 1);
  let left = day - 1;
  while (left > 0) {
    d.setDate(d.getDate() + 1);
    if (!isOff(d, cal)) left--;
  }
  return d;
}
const fmtTag = (d: Date) =>
  `${String(d.getDate()).padStart(2, "0")}-${d.toLocaleString("en-US", { month: "short" })}-${String(d.getFullYear()).slice(2)}`;

/** Patch to apply to a Lead (PATCH body `set` + `addTags`) to enrol it. */
export function enrolPatch(seq: Sequence, startDate = new Date()) {
  const acts = flatten(seq);
  const start = startOfDay(startDate);
  const first = acts[0];
  return {
    set: {
      sequenceId: seq.id,
      sequenceName: seq.name,
      sequenceStart: start.toISOString(),
      stepIndex: 0,
      stepLabel: first?.label ?? "Done",
      nextDueAt: first
        ? dueDate(start, first.day, seq.countWeekends).toISOString()
        : null,
    },
    addTags: [`${seq.name} · Seq. ${fmtTag(new Date())}`],
  };
}
/** Mark a lead done in its sequence without removing it: it stays enrolled, shows "Done" and is tagged. */
export function donePatch(seq: Sequence) {
  return {
    set: { stepIndex: flatten(seq).length, stepLabel: "Done", nextDueAt: null },
    addTags: [`${seq.name} seq done`],
  };
}
/** Dispositions that end a sequence for that lead (marked done, never removed). */
export const STOP_DISPOSITIONS = [
  "not_interested",
  "has_dispatcher",
  "bad_number",
  "dupe",
  "interested",
];
/** Patch for advancing one action. Never schedules into the past. */
export function advancePatch(
  seq: Sequence,
  lead: Pick<Lead, "stepIndex" | "sequenceStart">,
) {
  const acts = flatten(seq);
  const idx = lead.stepIndex + 1;
  const next = acts[idx];
  if (!next)
    return {
      set: { stepIndex: idx, stepLabel: "Done", nextDueAt: null },
      addTags: [`${seq.name} seq done`],
    };
  const start = lead.sequenceStart ? new Date(lead.sequenceStart) : new Date();
  let due = dueDate(start, next.day, seq.countWeekends);
  const today = startOfDay(new Date());
  if (due < today) due = today;
  return {
    set: {
      stepIndex: idx,
      stepLabel: next.label,
      nextDueAt: due.toISOString(),
    },
    addTags: [] as string[],
  };
}
export const currentAction = (
  seq: Sequence | undefined,
  lead: Pick<Lead, "stepIndex">,
) => (seq ? flatten(seq)[lead.stepIndex] : undefined);
export const isDueToday = (l: Pick<Lead, "nextDueAt">) =>
  !!l.nextDueAt && new Date(l.nextDueAt) <= endOfDay(new Date());
export const sequenceSummary = (seq: Sequence) => {
  const a = flatten(seq);
  const days = Math.max(0, ...seq.steps.map((s) => s.day));
  return `${a.filter((x) => x.kind === "call").length} calls, ${a.filter((x) => x.kind === "email").length} emails over ${days} days`;
};

const monthsSince = (d?: string | null) => {
  if (!d) return null;
  const t = new Date(d);
  return isNaN(+t) ? null : Math.max(0, (Date.now() - +t) / (30.44 * 864e5));
};
const FALLBACK_COMPANY = "Techstersol Logistics";

/** Merge fields: name first owner company state where mc dot trucks trucksText dispatcher dispatcherCompany myPhone equipment equipmentLine city owner authorityAge leadType phone email. */
export function renderTemplate(
  t: string,
  lead: Partial<Lead>,
  dispatcher: string,
  company = "",
  myPhone?: string,
) {
  const first =
    (lead.ownerName || "")
      .trim()
      .split(/\s+/)
      .find((w) => w.replace(/\W/g, "").length > 1) || "there";
  let cb = myPhone;
  if (cb == null) {
    try {
      cb =
        typeof window !== "undefined" ? getStore("settings").callbackPhone : "";
    } catch {
      cb = "";
    }
  }
  const n = lead.trucks;
  const trucksText =
    n != null && n > 0
      ? `${n} truck${n === 1 ? "" : "s"}`
      : "your own authority";
  const eq = (lead.equipment ?? []).map((e) =>
    (EQUIP_LABEL[e] ?? e).toLowerCase(),
  );
  const equipment =
    eq.length > 1
      ? `${eq.slice(0, -1).join(", ")} and ${eq[eq.length - 1]}`
      : (eq[0] ?? "");
  const mo = monthsSince(lead.authorityDate);
  const authorityAge =
    mo == null
      ? ""
      : mo <= 6
        ? "a new MC"
        : mo <= 18
          ? "a young MC"
          : mo < 36
            ? "an MC a couple of years old"
            : "an established MC";
  const map: Record<string, string> = {
    name: lead.ownerName || lead.company || "",
    first,
    owner: lead.ownerName || "",
    email: lead.email || "",
    phone: lead.phone || "",
    company: lead.company || "",
    state: lead.state || "",
    city: lead.city || "",
    where: lead.state ? ` in ${STATE_NAMES[lead.state] ?? lead.state}` : "",
    mc: lead.mcNumber || "",
    dot: lead.dotNumber || "",
    trucks: String(lead.trucks ?? ""),
    trucksText,
    dispatcher: (dispatcher || "").trim().split(/\s+/)[0] || "",
    dispatcherCompany: company || FALLBACK_COMPANY,
    myPhone: cb || "",
    equipment,
    equipmentLine: equipment
      ? ` I see you run ${equipment}, which we find good-paying loads for every day.`
      : "",
    authorityAge,
    leadType: lead.leadType || "",
  };
  return t.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => map[k] ?? "");
}
