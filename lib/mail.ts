import nodemailer from "nodemailer";
import type { SmtpConfig } from "./types";

/** Server env SMTP. Only for mail sent with no browser open (follow-up cron, public offer replies). */
const envSmtp = (): SmtpConfig | null => parseSmtp({
  host: process.env.SMTP_HOST, user: process.env.SMTP_USER, pass: process.env.SMTP_PASS, from: process.env.SMTP_FROM,
  port: Number(process.env.SMTP_PORT || 465), secure: String(process.env.SMTP_SECURE ?? "true").toLowerCase() === "true",
});
export const mailConfigured = () => !!envSmtp();

/** Validate SMTP settings. Returns null if incomplete or not allowed. */
export function parseSmtp(v: unknown): SmtpConfig | null {
  const c = (v ?? {}) as Partial<Record<keyof SmtpConfig, unknown>>;
  const str = (x: unknown) => (typeof x === "string" && x.length <= 512 && !/[\r\n]/.test(x) ? x : "");
  const host = str(c.host).trim(), user = str(c.user).trim(), pass = str(c.pass), port = Number(c.port);
  // Mail ports only, so a user-supplied host can't be used to probe other services.
  if (!host || !user || !pass || ![25, 465, 587, 2525].includes(port)) return null;
  return { host, port, secure: c.secure === true, user, pass, from: str(c.from).trim() || user };
}

export function transport(c: SmtpConfig) {
  return nodemailer.createTransport({ host: c.host, port: c.port, secure: c.secure, auth: { user: c.user, pass: c.pass } });
}

export async function sendMail(o: { to: string; subject: string; text: string; html?: string; replyTo?: string }, smtp = envSmtp()) {
  if (!smtp) throw new Error("SMTP is not configured");
  const unsub = (smtp.from.match(/<([^>]+)>/)?.[1] ?? smtp.from).trim();
  return transport(smtp).sendMail({
    from: smtp.from, to: o.to, subject: o.subject, text: o.text, html: o.html, replyTo: o.replyTo,
    headers: { "List-Unsubscribe": `<mailto:${unsub}?subject=unsubscribe>` },
  });
}

export const isEmail = (s: unknown): s is string => typeof s === "string" && s.length <= 254 && /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(s.trim());
export const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
