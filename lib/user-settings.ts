// Server only: the signed-in user's settings row and the SMTP password encryption.
import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { auth } from "./auth/server";
import { db } from "./db";
import { parseSmtp } from "./mail";
import { SMTP_DEFAULTS, type AccountData, type SmtpPublic } from "./account";

export type StoredData = Partial<AccountData> & { smtp?: Partial<SmtpPublic> };

/** The user comes from the session only, never from the request. */
export async function sessionUser() {
  const { data } = await auth.getSession();
  return data?.user ?? null;
}

function key() {
  const secret = process.env.SETTINGS_SECRET || process.env.NEON_AUTH_COOKIE_SECRET;
  if (!secret) throw new Error("SETTINGS_SECRET or NEON_AUTH_COOKIE_SECRET must be set");
  return createHash("sha256").update(secret).digest();
}
export function encryptPass(pass: string) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([c.update(pass, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), body].map(b => b.toString("base64")).join(".");
}
/** "" if there is none, or it can't be read (e.g. the secret changed). */
export function decryptPass(stored: string | null | undefined) {
  if (!stored) return "";
  const k = key();
  try {
    const [iv, tag, body] = stored.split(".").map(s => Buffer.from(s, "base64"));
    const d = createDecipheriv("aes-256-gcm", k, iv, { authTagLength: 16 });
    d.setAuthTag(tag);
    return Buffer.concat([d.update(body), d.final()]).toString("utf8");
  } catch { return ""; }
}

/** The user's validated SMTP config, or null if it is incomplete. */
export async function userSmtp(userId: string) {
  const row = await db.userSettings.findUnique({ where: { userId } });
  if (!row) return null;
  const smtp = (row.data as StoredData).smtp;
  return parseSmtp({ ...SMTP_DEFAULTS, ...smtp, pass: decryptPass(row.smtpPass) });
}
