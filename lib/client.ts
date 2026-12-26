"use client";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { toast } from "@/components/app/toast";
import type { Lead, Activity, Sequence } from "./types";
import {
  getStore,
  setStore,
  notifyChanged,
  flushAccount,
  smtpUnsaved,
} from "./store";
import { isConnect } from "./constants";
import {
  advancePatch,
  currentAction,
  donePatch,
  dueDate,
  enrolPatch,
  flatten,
  endOfDay,
  startOfDay,
  STOP_DISPOSITIONS,
} from "./sequence";
import { DIAL_LINKS } from "./api-links";

export async function api<T = unknown>(
  url: string,
  init?: RequestInit & { json?: unknown },
): Promise<T> {
  // The server reads the saved SMTP settings, so save anything just typed first.
  if (url.startsWith("/api/email/") && !(await flushAccount()) && smtpUnsaved())
    throw new Error("Mail settings are not saved yet, so nothing was sent");
  const json = init?.json;
  const r = await fetch(url, {
    ...init,
    headers: { "content-type": "application/json", ...(init?.headers || {}) },
    body: json !== undefined ? JSON.stringify(json) : init?.body,
  });
  if (r.redirected && /\/auth\//.test(r.url)) {
    if (typeof window !== "undefined") window.location.href = "/auth/sign-in";
    throw new Error("Session expired, please sign in");
  }
  const j = await r.json().catch(() => ({}));
  // Sending without SMTP set up: go to the Mail settings instead of only showing a toast.
  if (
    url === "/api/email/send" &&
    j.error === "SMTP is not configured" &&
    typeof window !== "undefined"
  )
    window.location.assign("/settings#sec-mail");
  if (!r.ok) throw new Error(j.error || `Request failed (${r.status})`);
  return j as T;
}
export type LeadPatch = {
  set?: Record<string, unknown>;
  inc?: { callCount?: number; connectCount?: number; emailCount?: number };
  addTags?: string[];
  removeTags?: string[];
};
export const getLead = (id: string) => api<Lead>(`/api/leads/${id}`);
export const patchLead = async (id: string, p: LeadPatch) => {
  const l = await api<Lead>(`/api/leads/${id}`, { method: "PATCH", json: p });
  notifyChanged();
  return l;
};
export const logActivity = async (
  a: Partial<Activity> & { leadId: string; type: Activity["type"] },
) => {
  const by = getStore("settings").userName || null;
  const r = await api<Activity>("/api/activity", {
    method: "POST",
    json: { by, ...a },
  });
  notifyChanged();
  return r;
};
export const toQuery = (o: Record<string, unknown>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(o))
    if (
      v !== undefined &&
      v !== null &&
      v !== "" &&
      !(Array.isArray(v) && !v.length)
    )
      p.set(k, Array.isArray(v) ? v.join(",") : String(v));
  return p.toString();
};
export const seqFor = (id?: string | null): Sequence | undefined =>
  getStore("sequences").find((s) => s.id === id);

/** Log an email or text. Anything other than "sent" means the carrier answered. */
export async function logMessage(
  lead: Lead,
  opts: { type: "email" | "text"; result: string; note?: string },
) {
  const answered = opts.result !== "sent";
  const set: Record<string, unknown> = {
    lastActivityAt: new Date().toISOString(),
  };
  const addTags = ["Contacted", opts.type === "email" ? "Emailed" : "Texted"];
  if (answered) {
    set.status = "connected";
    addTags.push("Replied");
    if (opts.result === "interested") addTags.push("Interested");
    if (opts.result === "not_interested" && lead.stage === "prospect")
      set.stage = "cool_off";
    // they answered, so stop sending the automatic sequence
    const seq = seqFor(lead.sequenceId);
    if (seq) {
      const d = donePatch(seq);
      Object.assign(set, d.set);
      addTags.push(...d.addTags);
    }
  }
  await logActivity({
    leadId: lead.id,
    type: opts.type,
    disposition: opts.result,
    note: opts.note,
  });
  return patchLead(lead.id, { set, addTags });
}

/** Log a call and apply every side effect from the spec. Returns the updated lead. */
export async function logCall(
  lead: Lead,
  opts: { disposition: string; note?: string },
) {
  const connect = isConnect(opts.disposition);
  const now = new Date();
  const set: Record<string, unknown> = {
    lastCallAt: now.toISOString(),
    lastDisposition: opts.disposition,
    lastActivityAt: now.toISOString(),
    status: connect
      ? "connected"
      : lead.status === "connected"
        ? "connected"
        : "attempted",
  };
  const addTags = ["Contacted", "Called"];
  if (opts.disposition === "interested") addTags.push("Interested");
  if (opts.note?.trim())
    set.note = `${lead.note ? lead.note + "\n" : ""}${fmtDate(now)}: ${opts.note.trim()}`;
  if (lead.stage === "prospect") {
    if (
      opts.disposition === "not_interested" ||
      opts.disposition === "has_dispatcher"
    )
      set.stage = "cool_off";
  }
  if (opts.disposition === "bad_number") set.stage = "disqualified";
  const seq = seqFor(lead.sequenceId);
  if (seq && currentAction(seq, lead)?.kind === "call") {
    const a = advancePatch(seq, lead);
    Object.assign(set, a.set);
    addTags.push(...a.addTags);
  }
  if (seq && STOP_DISPOSITIONS.includes(opts.disposition)) {
    const d = donePatch(seq);
    Object.assign(set, d.set);
    addTags.push(...d.addTags);
  }
  await logActivity({
    leadId: lead.id,
    type: "call",
    disposition: opts.disposition,
    connected: connect,
    note: opts.note,
    number: lead.phone ?? undefined,
  });
  return patchLead(lead.id, {
    set,
    inc: { callCount: 1, connectCount: connect ? 1 : 0 },
    addTags,
  });
}
export async function skipStep(lead: Lead) {
  const seq = seqFor(lead.sequenceId);
  if (!seq) return lead;
  const a = advancePatch(seq, lead);
  await logActivity({
    leadId: lead.id,
    type: "skip",
    note: lead.stepLabel ?? undefined,
  });
  return patchLead(lead.id, { set: a.set, addTags: a.addTags });
}
/** Set a follow-up on a lead and record it in its history and activity log. */
export async function scheduleFollowUp(
  lead: Lead,
  d: { date: string; time: string; priority: string; remind: boolean },
) {
  const iso = new Date(`${d.date}T${d.time || "09:00"}`).toISOString();
  await patchLead(lead.id, {
    set: {
      followUpAt: iso,
      followUpPriority: d.priority,
      followUpNotified: false,
    },
  });
  setStore("history", (h) => [
    ...h,
    {
      leadId: lead.id,
      at: new Date().toISOString(),
      by: getStore("settings").userName,
      changes: [{ field: "followUpAt", from: lead.followUpAt, to: iso }],
    },
  ]);
  await logActivity({
    leadId: lead.id,
    type: "followup",
    note: `Follow-up ${fmtDateTime(iso)} (${d.priority})${d.remind ? " · email 15 min before" : ""}`,
  });
}
/** True if the call/email/text log shows you already worked this lead today. */
export async function loggedToday(id: string) {
  const r = await api<{ total: number }>(
    `/api/activity?${toQuery({ leadId: id, type: "call,email,text", from: startOfDay(new Date()).toISOString(), limit: 1 })}`,
  );
  return r.total > 0;
}
/** True if you already called or emailed this lead today. */
export const workedToday = (l: Pick<Lead, "lastCallAt" | "lastActivityAt">) => {
  const t = startOfDay(new Date()).getTime();
  return [l.lastCallAt, l.lastActivityAt].some(
    (d) => !!d && new Date(d).getTime() >= t,
  );
};
/** Next lead to work in a sequence's due queue: the first due lead not yet called or emailed today (skips ones you did out of order). */
export async function nextDueLead(
  seqId: string,
): Promise<{ id: string; resumed: boolean } | null> {
  const q = {
    sequenceId: seqId,
    dueBefore: endOfDay(new Date()).toISOString(),
    sort: "nextDueAt",
    dir: "asc",
    per: 1,
  };
  // "worked" comes from the call/email log itself, not just fields on the lead
  const [open, first] = await Promise.all([
    api<{ rows: Lead[] }>(
      `/api/leads?${toQuery({ ...q, notWorkedSince: startOfDay(new Date()).toISOString() })}`,
    ),
    api<{ rows: Lead[] }>(`/api/leads?${toQuery(q)}`),
  ]);
  if (!first.rows.length) return null;
  // everyone worked today: a re-run starts again from the top
  const pick = open.rows[0] ?? first.rows[0];
  return {
    id: pick.id,
    resumed: !!open.rows[0] && open.rows[0].id !== first.rows[0].id,
  };
}
export function emailsSentToday() {
  const l = getStore("emailLog");
  return l.day === new Date().toDateString() ? l.sent : 0;
}
/** The email went out but recording it failed, so it must not be sent again. */
export class SentButNotSaved extends Error {}
export async function afterSend<T>(save: () => Promise<T>): Promise<T> {
  try {
    return await save();
  } catch (e) {
    throw new SentButNotSaved(
      `Email sent, but not recorded: ${(e as Error).message}`,
    );
  }
}
/** Send a real email via SMTP and apply side effects. Throws if the daily cap is reached. */
export async function sendLeadEmail(
  lead: Lead,
  o: { to: string; subject: string; text: string; html?: string },
) {
  const s = getStore("settings");
  if (emailsSentToday() >= s.dailyEmailCap)
    throw new Error(`Daily email cap (${s.dailyEmailCap}) reached`);
  const sent = await api<{ saved?: boolean; saveError?: string | null }>(
    "/api/email/send",
    {
      method: "POST",
      json: { to: o.to, subject: o.subject, text: o.text, html: o.html },
    },
  );
  if (getStore("smtp").imapHost && sent.saved === false)
    toast.error(
      `Sent, but not saved to your Sent folder: ${sent.saveError ?? "unknown error"}`,
    );
  setStore("emailLog", {
    day: new Date().toDateString(),
    sent: emailsSentToday() + 1,
  });
  const set: Record<string, unknown> = {
    lastActivityAt: new Date().toISOString(),
  };
  const addTags = ["Contacted", "Emailed"];
  const seq = seqFor(lead.sequenceId);
  if (seq && currentAction(seq, lead)?.kind === "email") {
    const a = advancePatch(seq, lead);
    Object.assign(set, a.set);
    addTags.push(...a.addTags);
  }
  return afterSend(async () => {
    await logActivity({
      leadId: lead.id,
      type: "email",
      subject: o.subject,
      body: o.text,
    });
    return patchLead(lead.id, { set, inc: { emailCount: 1 }, addTags });
  });
}
/** Re-date every running lead against the current calendar (after days off change). Returns how many moved. */
export async function resyncDueDates(): Promise<number> {
  let moved = 0;
  const today = startOfDay(new Date());
  for (const seq of getStore("sequences")) {
    const acts = flatten(seq);
    const byDue = new Map<string, string[]>();
    for (let page = 1; ; page++) {
      const r = await api<{ rows: Lead[]; total: number; per: number }>(
        `/api/leads?${toQuery({ sequenceId: seq.id, per: 150, page })}`,
      );
      for (const l of r.rows) {
        const next = acts[l.stepIndex ?? 0];
        if (!next || !l.nextDueAt) continue;
        let due = dueDate(
          l.sequenceStart ? new Date(l.sequenceStart) : new Date(l.nextDueAt),
          next.day,
          seq.countWeekends,
        );
        if (due < today) due = today;
        if (startOfDay(new Date(l.nextDueAt)).getTime() === due.getTime())
          continue;
        const k = due.toISOString();
        byDue.set(k, [...(byDue.get(k) ?? []), l.id]);
      }
      if (page * r.per >= r.total || !r.rows.length) break;
    }
    for (const [iso, ids] of byDue) {
      for (let i = 0; i < ids.length; i += 500)
        await api("/api/leads/bulk", {
          method: "PATCH",
          json: { ids: ids.slice(i, i + 500), set: { nextDueAt: iso } },
        });
      moved += ids.length;
    }
  }
  if (moved) notifyChanged();
  return moved;
}
export async function enrol(ids: string[], seq: Sequence, start = new Date()) {
  const e = enrolPatch(seq, start);
  await api("/api/leads/bulk", {
    method: "PATCH",
    json: { ids, set: e.set, addTags: e.addTags },
  });
  notifyChanged();
}
export function dialUrl(phone: string) {
  const s = getStore("settings");
  if (s.dialer === "gvoice")
    return DIAL_LINKS.googleVoice.replace("{phone}", phone);
  if (s.dialer === "custom") return s.dialerTemplate.replace("{phone}", phone);
  return `tel:+1${phone}`;
}

/** Place a call. With the default "copy" dialer (Google Voice can't be auto-dialled) this copies the number. */
export async function placeCall(phone: string) {
  const s = getStore("settings");
  if (s.dialer === "copy") {
    const pretty = `(${phone.slice(0, 3)}) ${phone.slice(3, 6)}-${phone.slice(6)}`;
    try {
      await navigator.clipboard.writeText(phone);
      toast.success(`Copied ${pretty}: paste it into Google Voice`);
    } catch {
      toast.info(`Number: ${pretty}`);
    }
    return;
  }
  const u = dialUrl(phone);
  if (u.startsWith("tel:")) window.location.href = u;
  else window.open(u, "_blank");
}
