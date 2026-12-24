import { NextResponse, type NextRequest } from "next/server";
import { handle } from "@/lib/api";
import { motusLookup } from "@/lib/motus";
import { normId } from "@/lib/normalize";
import { consume, limitMessage } from "@/lib/quota";

export const dynamic = "force-dynamic";

export const GET = handle(async (_req: NextRequest, ctx: { params: Promise<{ dot: string }> }) => {
  const { dot } = await ctx.params;
  const d = normId(dot);
  if (!d) return NextResponse.json({ error: "Invalid USDOT" }, { status: 400 });
  if ((await consume("motus", 1)) < 1) return NextResponse.json({ status: "ratelimited", error: limitMessage("motus") }, { status: 429 });
  const r = await motusLookup(d);
  if (r.status === "ok") return NextResponse.json({ status: "ok", ...r.info });
  if (r.status === "notfound") return NextResponse.json({ status: "notfound", error: "Not found in Motus" }, { status: 404 });
  if (r.status === "ratelimited") return NextResponse.json({ status: "ratelimited", error: "Motus rate limit, retry in ~20 s" }, { status: 429 });
  return NextResponse.json({ status: "unreachable", error: r.error }, { status: 502 });
});
