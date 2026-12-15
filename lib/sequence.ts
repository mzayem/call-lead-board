import type { Lead, Sequence } from "./types";
import { STATE_NAMES } from "./constants";

export type Action = { stepIdx: number; day: number; kind: "call"|"email"|"text"; label: string; templateId?: string|null; talkTrack?: string; smsBody?: string; breakup?: boolean };

export function flatten(seq: Sequence): Action[] {
  const out: Action[] = [];
  [...seq.steps].sort((a, b) => a.day - b.day).forEach((s, i) => {
    if (s.call) out.push({ stepIdx: i, day: s.day, kind: "call", label: `Day ${s.day} · Call`, talkTrack: s.talkTrack });
    if (s.email) out.push({ stepIdx: i, day: s.day, kind: "email", label: `Day ${s.day} · ${s.breakup ? "Break-up email" : "Email"}`, templateId: s.templateId, breakup: s.breakup });
    if (s.text) out.push({ stepIdx: i, day: s.day, kind: "text", label: `Day ${s.day} · Text`, smsBody: s.smsBody });
  });
  return out;
}
export const startOfDay = (d: Date) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
export const endOfDay = (d: Date) => { const x = new Date(d); x.setHours(23, 59, 59, 999); return x; };
const isWeekend = (d: Date) => d.getDay() === 0 || d.getDay() === 6;

/** Due date of day N (1-based). Weekends off: count only Mon–Fri; a weekend start rolls to Monday. */
export function dueDate(start: Date, day: number, countWeekends: boolean): Date {
  const d = startOfDay(start);
  if (countWeekends) { d.setDate(d.getDate() + day - 1); return d; }
  while (isWeekend(d)) d.setDate(d.getDate() + 1);
  let left = day - 1;
  while (left > 0) { d.setDate(d.getDate() + 1); if (!isWeekend(d)) left--; }
  return d;
}
const fmtTag = (d: Date) => `${String(d.getDate()).padStart(2, "0")}-${d.toLocaleString("en-US", { month: "short" })}-${String(d.getFullYear()).slice(2)}`;

/** Patch to apply to a Lead (PATCH body `set` + `addTags`) to enrol it. */
export function enrolPatch(seq: Sequence, startDate = new Date()) {
  const acts = flatten(seq); const start = startOfDay(startDate);
  const first = acts[0];
  return {
    set: { sequenceId: seq.id, sequenceName: seq.name, sequenceStart: start.toISOString(), stepIndex: 0, stepLabel: first?.label ?? "Done",
      nextDueAt: first ? dueDate(start, first.day, seq.countWeekends).toISOString() : null },
    addTags: [`${seq.name} · Seq. ${fmtTag(new Date())}`],
  };
}
/** Patch for advancing one action. Never schedules into the past. */
export function advancePatch(seq: Sequence, lead: Pick<Lead, "stepIndex" | "sequenceStart">) {
  const acts = flatten(seq); const idx = lead.stepIndex + 1; const next = acts[idx];
  if (!next) return { set: { stepIndex: idx, stepLabel: "Done", nextDueAt: null }, addTags: [`${seq.name} seq done`] };
  const start = lead.sequenceStart ? new Date(lead.sequenceStart) : new Date();
  let due = dueDate(start, next.day, seq.countWeekends);
  const today = startOfDay(new Date()); if (due < today) due = today;
  return { set: { stepIndex: idx, stepLabel: next.label, nextDueAt: due.toISOString() }, addTags: [] as string[] };
}
export const currentAction = (seq: Sequence | undefined, lead: Pick<Lead, "stepIndex">) => seq ? flatten(seq)[lead.stepIndex] : undefined;
export const isDueToday = (l: Pick<Lead, "nextDueAt">) => !!l.nextDueAt && new Date(l.nextDueAt) <= endOfDay(new Date());
export const sequenceSummary = (seq: Sequence) => { const a = flatten(seq); const days = Math.max(0, ...seq.steps.map(s => s.day)); return `${a.filter(x => x.kind === "call").length} calls, ${a.filter(x => x.kind === "email").length} emails over ${days} days`; };

export function renderTemplate(t: string, lead: Partial<Lead>, dispatcher: string, company = "") {
  const first = (lead.ownerName || "").trim().split(/\s+/)[0] || "there";
  const map: Record<string, string> = {
    name: lead.ownerName || lead.company || "", first, email: lead.email || "", phone: lead.phone || "", company: lead.company || "",
    state: lead.state || "", where: lead.state ? ` in ${STATE_NAMES[lead.state] ?? lead.state}` : "", mc: lead.mcNumber || "", dot: lead.dotNumber || "",
    trucks: String(lead.trucks ?? ""), dispatcher,
  };
  return t.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => (k === "dispatcherCompany" ? company : map[k] ?? ""));
}
