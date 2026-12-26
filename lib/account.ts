// Settings stored per user in the database (profile, days off, mail). Shared by the browser and /api/settings.
import type { Settings, SmtpConfig } from "./types";

export const ACCOUNT_KEYS = ["userName", "company", "punchLine", "callbackPhone", "commissionRate", "workDays", "holidays", "signature", "signatureHtml", "dailyEmailCap", "sendSpacingSec"] as const;
export type AccountKey = (typeof ACCOUNT_KEYS)[number];
export type AccountData = Pick<Settings, AccountKey>;
/** SMTP fields kept in `data`. The password is stored apart, encrypted. */
export type SmtpPublic = Omit<SmtpConfig, "pass" | "passSet">;

export const ACCOUNT_DEFAULTS: AccountData = {
  userName: "", company: "", punchLine: "", callbackPhone: "(214) 506-0853", commissionRate: 6,
  workDays: [1, 2, 3, 4, 5], holidays: [], signature: "", signatureHtml: "", dailyEmailCap: 100, sendSpacingSec: 45,
};
export const SMTP_DEFAULTS: SmtpPublic = { host: "", port: 465, secure: true, user: "", from: "", imapHost: "", imapPort: 993 };

type Check = (v: unknown) => boolean;
const text = (max: number): Check => v => typeof v === "string" && v.length <= max;
const line = (max: number): Check => v => text(max)(v) && !/[\r\n]/.test(v as string);
const num = (min: number, max: number): Check => v => typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
const isDate = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

const FIELDS: Record<AccountKey, Check> = {
  userName: line(200), company: line(200), punchLine: text(500), callbackPhone: line(50),
  commissionRate: num(0, 100), dailyEmailCap: num(0, 100000), sendSpacingSec: num(0, 86400),
  signature: text(100000), signatureHtml: text(100000),
  workDays: v => Array.isArray(v) && v.length >= 1 && v.length <= 7 && new Set(v).size === v.length && v.every(d => Number.isInteger(d) && d >= 0 && d <= 6),
  holidays: v => Array.isArray(v) && v.length <= 2000 && v.every(h => !!h && typeof h === "object" && isDate(h.date) && (h.name === undefined || text(200)(h.name))),
};
const SMTP_FIELDS: Record<keyof SmtpPublic | "pass", Check> = {
  host: line(512), user: line(512), from: line(512), imapHost: line(512), pass: line(512),
  port: v => num(1, 65535)(v) && Number.isInteger(v), imapPort: v => num(1, 65535)(v) && Number.isInteger(v),
  secure: v => typeof v === "boolean",
};

export type Picked = { data: Partial<AccountData>; smtp: Partial<SmtpPublic> & { pass?: string }; invalid: string[] };
/** Keep only known fields with acceptable values; report the rest of the known ones as invalid. */
export function pickAccount(src: unknown, smtpSrc?: unknown): Picked {
  const obj = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? v : {}) as Record<string, unknown>;
  const out: Picked = { data: {}, smtp: {}, invalid: [] };
  const take = (from: Record<string, unknown>, rules: Record<string, Check>, into: object, prefix: string) => {
    for (const [k, ok] of Object.entries(rules)) {
      if (from[k] === undefined) continue;
      if (ok(from[k])) (into as Record<string, unknown>)[k] = from[k]; else out.invalid.push(prefix + k);
    }
  };
  take(obj(src), FIELDS, out.data, "");
  take(obj(smtpSrc), SMTP_FIELDS, out.smtp, "smtp.");
  if (out.data.holidays) out.data.holidays = out.data.holidays.map(h => (h.name ? { date: h.date, name: h.name } : { date: h.date }));
  return out;
}
