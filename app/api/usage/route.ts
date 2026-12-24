import { NextResponse, type NextRequest } from "next/server";
import { handle } from "@/lib/api";
import { getAllUsage, setLimit, QUOTA_MAX } from "@/lib/quota";

export const dynamic = "force-dynamic";

export const GET = handle(async () => NextResponse.json(await getAllUsage()));

export const PUT = handle(async (req: NextRequest) => {
  const body = await req.json().catch(() => ({}));
  for (const kind of ["carriers", "motus"] as const) {
    const v = body[kind];
    if (v === undefined) continue;
    if (!Number.isInteger(v) || v < 0 || v > QUOTA_MAX) return NextResponse.json({ error: `Limit must be a whole number from 0 to ${QUOTA_MAX}` }, { status: 400 });
    await setLimit(kind, v);
  }
  return NextResponse.json(await getAllUsage());
});
