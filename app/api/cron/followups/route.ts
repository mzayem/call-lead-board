import { NextResponse, type NextRequest } from "next/server";
import { handle } from "@/lib/api";
import { db } from "@/lib/db";
import { mailConfigured, sendMail, esc } from "@/lib/mail";

export const dynamic = "force-dynamic";

export const GET = handle(async (req: NextRequest) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const notify = process.env.NOTIFY_EMAIL;
  if (!notify || !mailConfigured()) return NextResponse.json({ error: "Email is not configured" }, { status: 503 });
  const until = new Date(Date.now() + 20 * 60 * 1000);
  const leads = await db.lead.findMany({
    where: { followUpAt: { not: null, lte: until }, followUpNotified: false },
    orderBy: { followUpAt: "asc" }, take: 100,
    select: { id: true, company: true, ownerName: true, phone: true, followUpAt: true, followUpPriority: true, note: true },
  });
  if (!leads.length) return NextResponse.json({ notified: 0 });
  const base = process.env.APP_URL?.replace(/\/$/, "") ?? "";
  const now = Date.now();
  const line = (l: (typeof leads)[number]) => `${l.followUpAt! .getTime() < now ? "OVERDUE " : ""}${l.followUpAt!.toISOString()} - ${l.company}${l.ownerName ? " (" + l.ownerName + ")" : ""}${l.phone ? " " + l.phone : ""}${l.followUpPriority ? " [" + l.followUpPriority + "]" : ""}${base ? "\n  " + base + "/prospecting/" + l.id : ""}`;
  const text = `${leads.length} follow-up(s) due:\n\n` + leads.map(line).join("\n");
  await sendMail({ to: notify, subject: `${leads.length} follow-up(s) due soon`, text, html: `<pre style="font-family:inherit;white-space:pre-wrap">${esc(text)}</pre>` });
  await db.lead.updateMany({ where: { id: { in: leads.map(l => l.id) } }, data: { followUpNotified: true } });
  return NextResponse.json({ notified: leads.length });
});
