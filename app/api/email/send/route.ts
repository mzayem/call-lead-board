import { NextResponse, type NextRequest } from "next/server";
import { handle } from "@/lib/api";
import { sendMail, isEmail } from "@/lib/mail";
import { sessionUser, userSmtp } from "@/lib/user-settings";

export const dynamic = "force-dynamic";

export const POST = handle(async (req: NextRequest) => {
  const b = await req.json().catch(() => null) as { to?: unknown; subject?: unknown; text?: unknown; html?: unknown } | null;
  const user = await sessionUser();
  if (!user) return NextResponse.json({ error: "Please sign in" }, { status: 401 });
  const smtp = await userSmtp(user.id);
  if (!smtp) return NextResponse.json({ error: "SMTP is not configured" }, { status: 400 });
  if (!b || !isEmail(b.to)) return NextResponse.json({ error: "Invalid recipient" }, { status: 400 });
  const subject = typeof b.subject === "string" ? b.subject.trim() : "";
  const text = typeof b.text === "string" ? b.text : "";
  if (!subject || subject.length > 300 || /[\r\n]/.test(subject)) return NextResponse.json({ error: "Invalid subject" }, { status: 400 });
  if (!text || text.length > 50000) return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  if (b.html != null && (typeof b.html !== "string" || b.html.length > 100000)) return NextResponse.json({ error: "Invalid html" }, { status: 400 });
  const info = await sendMail({ to: b.to.trim(), subject, text, html: (b.html as string | undefined) || undefined }, smtp);
  return NextResponse.json({ ok: true, messageId: info.messageId, saved: info.saved, saveError: info.saveError });
});
