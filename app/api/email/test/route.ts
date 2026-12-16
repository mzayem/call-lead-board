import { NextResponse, type NextRequest } from "next/server";
import { handle } from "@/lib/api";
import { parseSmtp, transport, sendMail, isEmail } from "@/lib/mail";

export const dynamic = "force-dynamic";

export const POST = handle(async (req: NextRequest) => {
  const body = await req.json().catch(() => ({})) as { to?: string; smtp?: unknown };
  const smtp = parseSmtp(body.smtp);
  if (!smtp) return NextResponse.json({ ok: false, error: "SMTP settings are incomplete, or the port is not 25, 465, 587 or 2525" }, { status: 400 });
  try { await transport(smtp).verify(); }
  catch (e) { return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : "Connection failed" }, { status: 502 }); }
  if (body.to) {
    if (!isEmail(body.to)) return NextResponse.json({ error: "Invalid recipient" }, { status: 400 });
    await sendMail({ to: body.to.trim(), subject: "Test email from your lead board", text: "SMTP is working. This is a test message." }, smtp);
    return NextResponse.json({ ok: true, sent: true });
  }
  return NextResponse.json({ ok: true, sent: false });
});
