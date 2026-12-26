import { NextResponse, type NextRequest } from "next/server";
import { handle } from "@/lib/api";
import { transport, sendMail, imapCheck, isEmail } from "@/lib/mail";
import { sessionUser, userSmtp } from "@/lib/user-settings";

export const dynamic = "force-dynamic";

export const POST = handle(async (req: NextRequest) => {
  const body = await req.json().catch(() => ({})) as { to?: string };
  const user = await sessionUser();
  if (!user) return NextResponse.json({ ok: false, error: "Please sign in" }, { status: 401 });
  const smtp = await userSmtp(user.id);
  if (!smtp) return NextResponse.json({ ok: false, error: "SMTP settings are incomplete, or the port is not 25, 465, 587 or 2525" }, { status: 400 });
  try { await transport(smtp).verify(); }
  catch (e) { return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : "Connection failed" }, { status: 502 }); }
  let sentFolder: string | null = null;
  if (smtp.imapHost) {
    try { sentFolder = await imapCheck(smtp); }
    catch (e) { return NextResponse.json({ ok: false, error: `SMTP works, but IMAP failed: ${e instanceof Error ? e.message : "could not log in"}` }, { status: 502 }); }
  }
  if (body.to) {
    if (!isEmail(body.to)) return NextResponse.json({ error: "Invalid recipient" }, { status: 400 });
    const r = await sendMail({ to: body.to.trim(), subject: "Test email from your lead board", text: "SMTP is working. This is a test message." }, smtp);
    return NextResponse.json({ ok: true, sent: true, saved: r.saved, saveError: r.saveError, sentFolder });
  }
  return NextResponse.json({ ok: true, sent: false, sentFolder });
});
