import { STATE_NAMES, STATE_TZ, EQUIPMENT, STAGES } from "./constants";

export const digits = (s: unknown) => String(s ?? "").replace(/\D/g, "");
export function normPhone(s: unknown): string | null {
  let d = digits(s);
  if (d.length === 11 && d.startsWith("1")) d = d.slice(1);
  return d.length === 10 ? d : null;
}
export function normState(s: unknown): string | null {
  const t = String(s ?? "").trim();
  if (!t) return null;
  const up = t.toUpperCase();
  if (STATE_NAMES[up]) return up;
  const hit = Object.entries(STATE_NAMES).find(
    ([, n]) => n.toUpperCase() === up,
  );
  return hit ? hit[0] : null;
}
export function normId(s: unknown): string | null {
  const d = digits(s).replace(/^0+/, "");
  return d ? d.slice(0, 12) : null;
}
export function normEmail(s: unknown): string | null {
  const t = String(s ?? "")
    .trim()
    .toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t) ? t : null;
}
const str = (s: unknown, max = 200) => {
  const t = String(s ?? "").trim();
  return t ? t.slice(0, max) : null;
};
const date = (s: unknown) => {
  if (!s) return null;
  const d = new Date(s as string);
  return isNaN(+d) ? null : d;
};

/** Whitelisted, normalised Lead fields from untrusted input. Only keys present in `input` are returned. */
export function cleanLead(input: Record<string, unknown>) {
  const o: Record<string, unknown> = {};
  const has = (k: string) => k in input;
  if (has("company")) o.company = str(input.company) ?? "Unknown";
  if (has("ownerName")) o.ownerName = str(input.ownerName);
  if (has("phone")) o.phone = normPhone(input.phone);
  if (has("phone2")) o.phone2 = normPhone(input.phone2);
  if (has("email")) o.email = normEmail(input.email);
  if (has("state")) o.state = normState(input.state);
  if (has("city")) o.city = str(input.city, 80);
  if (has("zip")) o.zip = str(input.zip, 10);
  if (has("dotNumber")) o.dotNumber = normId(input.dotNumber);
  if (has("mcNumber")) o.mcNumber = normId(input.mcNumber);
  if (has("trucks")) {
    const n = parseInt(String(input.trucks), 10);
    o.trucks = isFinite(n) && n >= 0 ? n : null;
  }
  if (has("equipment"))
    o.equipment = (
      Array.isArray(input.equipment) ? input.equipment : []
    ).filter((e): e is string =>
      (EQUIPMENT as readonly string[]).includes(e as string),
    );
  if (has("cargo"))
    o.cargo = (Array.isArray(input.cargo) ? input.cargo : [])
      .map((c) => String(c).slice(0, 60))
      .slice(0, 30);
  if (has("authorityStatus"))
    o.authorityStatus = str(input.authorityStatus, 12)?.toLowerCase() ?? null;
  if (has("authorityDate")) o.authorityDate = date(input.authorityDate);
  if (has("source")) o.source = str(input.source, 12);
  if (has("timezone"))
    o.timezone = str(input.timezone, 5)?.toUpperCase() ?? null;
  if (
    has("stage") &&
    (STAGES as readonly string[]).includes(input.stage as string)
  )
    o.stage = input.stage;
  if (
    has("status") &&
    ["new", "attempted", "connected"].includes(input.status as string)
  )
    o.status = input.status;
  if (has("tags"))
    o.tags = [
      ...new Set(
        (Array.isArray(input.tags) ? input.tags : [])
          .map((t) => String(t).trim().slice(0, 80))
          .filter(Boolean),
      ),
    ];
  if (has("note"))
    o.note = input.note == null ? null : String(input.note).slice(0, 20000);
  if (has("owner")) o.owner = str(input.owner, 80);
  if (has("sequenceId")) o.sequenceId = str(input.sequenceId, 40);
  if (has("sequenceName")) o.sequenceName = str(input.sequenceName, 120);
  if (has("sequenceStart")) o.sequenceStart = date(input.sequenceStart);
  if (has("stepIndex"))
    o.stepIndex = Math.max(0, parseInt(String(input.stepIndex), 10) || 0);
  if (has("stepLabel")) o.stepLabel = str(input.stepLabel, 40);
  if (has("nextDueAt")) o.nextDueAt = date(input.nextDueAt);
  if (has("lastCallAt")) o.lastCallAt = date(input.lastCallAt);
  if (has("lastDisposition"))
    o.lastDisposition = str(input.lastDisposition, 24);
  if (has("lastActivityAt")) o.lastActivityAt = date(input.lastActivityAt);
  if (has("followUpAt")) {
    o.followUpAt = date(input.followUpAt);
    o.followUpNotified = false;
  }
  if (has("followUpPriority"))
    o.followUpPriority = ["high", "medium", "low"].includes(
      input.followUpPriority as string,
    )
      ? input.followUpPriority
      : null;
  if (has("segment")) {
    const n = parseInt(String(input.segment), 10);
    o.segment = isFinite(n) && n >= 1 && n <= 9 ? n : null;
  }
  if (has("leadType")) o.leadType = str(input.leadType, 80);
  if (has("priority")) {
    const p = String(input.priority ?? "")
      .trim()
      .toUpperCase();
    o.priority = p === "P1" || p === "P2" || p === "P3" ? p : null;
  }
  if (has("score")) {
    const n = Math.round(Number(input.score));
    o.score =
      isFinite(n) && input.score !== null && input.score !== ""
        ? Math.max(0, Math.min(100, n))
        : null;
  }
  if (has("opener")) o.opener = str(input.opener, 2000);
  if (has("talkingPoint")) o.talkingPoint = str(input.talkingPoint, 2000);
  if (has("hauling")) o.hauling = str(input.hauling, 200);
  if (has("drivers")) {
    const n = parseInt(String(input.drivers), 10);
    o.drivers = isFinite(n) && n >= 0 ? n : null;
  }
  if (has("milesReported")) o.milesReported = str(input.milesReported, 60);
  if (has("watchOuts")) o.watchOuts = str(input.watchOuts, 500);
  if (has("address")) o.address = str(input.address, 200);
  if (o.state && !("timezone" in o))
    o.timezone = STATE_TZ[o.state as string] ?? null;
  else if (o.state && !o.timezone)
    o.timezone = STATE_TZ[o.state as string] ?? null;
  return o;
}
