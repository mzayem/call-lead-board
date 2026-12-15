import nodemailer from "nodemailer";

export const mailConfigured = () => !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
export const mailFrom = () => process.env.SMTP_FROM || process.env.SMTP_USER || "";

let cached: ReturnType<typeof nodemailer.createTransport> | null = null;
export function transport() {
  if (!mailConfigured()) throw new Error("SMTP is not configured (SMTP_HOST, SMTP_USER, SMTP_PASS)");
  if (!cached) {
    cached = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 465),
      secure: String(process.env.SMTP_SECURE ?? "true").toLowerCase() === "true",
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });
  }
  return cached;
}

export async function sendMail(o: { to: string; subject: string; text: string; html?: string; replyTo?: string }) {
  const from = mailFrom();
  const unsub = (from.match(/<([^>]+)>/)?.[1] ?? from).trim();
  return transport().sendMail({
    from, to: o.to, subject: o.subject, text: o.text, html: o.html, replyTo: o.replyTo,
    headers: { "List-Unsubscribe": `<mailto:${unsub}?subject=unsubscribe>` },
  });
}

export const isEmail = (s: unknown): s is string => typeof s === "string" && s.length <= 254 && /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(s.trim());
export const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
