import { NextResponse, type NextRequest } from "next/server";
import type { Prisma, UserSettings } from "@prisma/client";
import { handle } from "@/lib/api";
import { db } from "@/lib/db";
import { ACCOUNT_DEFAULTS, SMTP_DEFAULTS, pickAccount } from "@/lib/account";
import { sessionUser, encryptPass, decryptPass, type StoredData } from "@/lib/user-settings";

export const dynamic = "force-dynamic";

const unauthorized = () => NextResponse.json({ error: "Please sign in" }, { status: 401 });

/** What the browser gets. Never includes the password. */
function view(row: UserSettings | null, name: string) {
  const { smtp, ...data } = (row?.data ?? {}) as StoredData;
  return {
    exists: !!row,
    data: { ...ACCOUNT_DEFAULTS, userName: name, ...data, smtp: { ...SMTP_DEFAULTS, ...smtp } },
    passSet: !!decryptPass(row?.smtpPass),
  };
}

export const GET = handle(async () => {
  const user = await sessionUser();
  if (!user) return unauthorized();
  const row = await db.userSettings.findUnique({ where: { userId: user.id } });
  return NextResponse.json(view(row, user.name ?? ""));
});

export const PATCH = handle(async (req: NextRequest) => {
  const user = await sessionUser();
  if (!user) return unauthorized();
  const body = await req.json().catch(() => null) as (Record<string, unknown> & { smtp?: unknown }) | null;
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "Invalid settings" }, { status: 400 });
  const { data, smtp, invalid } = pickAccount(body, body.smtp);
  if (invalid.length) return NextResponse.json({ error: `Invalid value for ${invalid.join(", ")}` }, { status: 400 });
  const { pass, ...smtpData } = smtp;

  const userId = user.id;
  const old = ((await db.userSettings.findUnique({ where: { userId } }))?.data ?? {}) as StoredData;
  const next = { ...old, ...data, ...(Object.keys(smtpData).length ? { smtp: { ...old.smtp, ...smtpData } } : {}) } as Prisma.InputJsonObject;
  // Absent keeps the stored password, "" clears it.
  const secret = pass === undefined ? {} : { smtpPass: pass ? encryptPass(pass) : null };
  const row = await db.userSettings.upsert({ where: { userId }, create: { userId, data: next, ...secret }, update: { data: next, ...secret } });
  return NextResponse.json(view(row, user.name ?? ""));
});
