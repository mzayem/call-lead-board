import nodemailer from "nodemailer";
import { ImapFlow } from "imapflow";
import type { SmtpConfig } from "./types";

/** Server env SMTP. Only for mail sent with no browser open (follow-up cron, public offer replies). */
const envSmtp = (): SmtpConfig | null =>
  parseSmtp({
    host: process.env.SMTP_HOST,
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
    from: process.env.SMTP_FROM,
    port: Number(process.env.SMTP_PORT || 465),
    secure: String(process.env.SMTP_SECURE ?? "true").toLowerCase() === "true",
  });
export const mailConfigured = () => !!envSmtp();

/** Validate SMTP settings. Returns null if incomplete or not allowed. */
export function parseSmtp(v: unknown): SmtpConfig | null {
  const c = (v ?? {}) as Partial<Record<keyof SmtpConfig, unknown>>;
  const str = (x: unknown) =>
    typeof x === "string" && x.length <= 512 && !/[\r\n]/.test(x) ? x : "";
  const host = str(c.host).trim(),
    user = str(c.user).trim(),
    pass = str(c.pass),
    port = Number(c.port);
  // Mail ports only, so a user-supplied host can't be used to probe other services.
  if (!host || !user || !pass || ![25, 465, 587, 2525].includes(port))
    return null;
  const imapHost = str(c.imapHost).trim();
  const ip = Number(c.imapPort);
  return {
    host,
    port,
    secure: c.secure === true,
    user,
    pass,
    from: str(c.from).trim() || user,
    imapHost,
    imapPort: ip === 143 ? 143 : 993,
  };
}

export function transport(c: SmtpConfig) {
  return nodemailer.createTransport({
    host: c.host,
    port: c.port,
    secure: c.secure,
    auth: { user: c.user, pass: c.pass },
  });
}

type Mail = {
  to: string;
  subject: string;
  text: string;
  html?: string;
  replyTo?: string;
};
const withTimeout = <T>(p: Promise<T>, ms: number, what: string) =>
  Promise.race([
    p,
    new Promise<T>((_, rej) =>
      setTimeout(() => rej(new Error(`${what} timed out`)), ms),
    ),
  ]);

function imapClient(c: SmtpConfig) {
  const port = c.imapPort === 143 ? 143 : 993;
  return new ImapFlow({
    host: c.imapHost!,
    port,
    secure: port === 993,
    auth: { user: c.user, pass: c.pass },
    logger: false,
  });
}
/** Check the IMAP login and find the Sent folder. Returns its name. */
export async function imapCheck(c: SmtpConfig): Promise<string> {
  const cl = imapClient(c);
  cl.on("error", () => {});
  try {
    await withTimeout(cl.connect(), 12000, "IMAP login");
    return await sentFolder(cl);
  } finally {
    await cl.logout().catch(() => {});
  }
}
async function sentFolder(cl: ImapFlow): Promise<string> {
  const boxes = await cl.list();
  return (
    boxes.find((b) => b.specialUse === "\\Sent")?.path ??
    boxes.find((b) =>
      /^(inbox[./])?sent( items| messages| mail)?$/i.test(b.path),
    )?.path ??
    "Sent"
  );
}
/** Copy a sent message into the mailbox's Sent folder (SMTP alone never does this). */
async function saveToSent(c: SmtpConfig, raw: Buffer) {
  const cl = imapClient(c);
  cl.on("error", () => {});
  try {
    await withTimeout(cl.connect(), 12000, "IMAP login");
    const path = await sentFolder(cl);
    await withTimeout(
      cl.append(path, raw, ["\\Seen"]),
      15000,
      "Saving to Sent",
    );
  } finally {
    await cl.logout().catch(() => {});
  }
}

/** Send via SMTP; if IMAP is set up, also keep a copy in the Sent folder. A failed copy never fails the send. */
export async function sendMail(o: Mail, smtp = envSmtp()) {
  if (!smtp) throw new Error("SMTP is not configured");
  const unsub = (smtp.from.match(/<([^>]+)>/)?.[1] ?? smtp.from).trim();
  const msg = {
    from: smtp.from,
    to: o.to,
    subject: o.subject,
    text: o.text,
    html: o.html,
    replyTo: o.replyTo,
    headers: { "List-Unsubscribe": `<mailto:${unsub}?subject=unsubscribe>` },
  };
  if (!smtp.imapHost)
    return {
      ...(await transport(smtp).sendMail(msg)),
      saved: false as boolean,
      saveError: null as string | null,
    };
  // Build the message once so the delivered copy and the Sent copy are identical.
  const built = await nodemailer
    .createTransport({ streamTransport: true, buffer: true, newline: "unix" })
    .sendMail(msg);
  const raw = built.message as Buffer;
  const from = (smtp.from.match(/<([^>]+)>/)?.[1] ?? smtp.from).trim();
  const info = await transport(smtp).sendMail({
    envelope: { from, to: [o.to.trim()] },
    raw,
  });
  try {
    await saveToSent(smtp, raw);
    return { ...info, saved: true, saveError: null as string | null };
  } catch (e) {
    return {
      ...info,
      saved: false,
      saveError: e instanceof Error ? e.message : "Could not save to Sent",
    };
  }
}

export const isEmail = (s: unknown): s is string =>
  typeof s === "string" &&
  s.length <= 254 &&
  /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(s.trim());
export const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
