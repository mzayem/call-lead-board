import { NextResponse, type NextRequest } from "next/server";
import { handle } from "@/lib/api";
import { queryCensus, hasWebKey, allowedToOperate, qcByDot, qcByMc, qcByName, mapQcCarrier, type MappedCarrier } from "@/lib/fmcsa";
import { getUsage, consume, limitMessage } from "@/lib/quota";

export const dynamic = "force-dynamic";
export const maxDuration = 300; // census queries can take minutes

export const GET = handle(async (req: NextRequest) => {
  const sp = req.nextUrl.searchParams;
  const dot = sp.get("dot")?.trim(), mc = sp.get("mc")?.trim(), name = sp.get("name")?.trim();
  if (!dot && !mc && !name) return NextResponse.json({ error: "Provide dot, mc or name" }, { status: 400 });
  const limit = Math.min(25, (await getUsage("carriers")).remaining);
  if (limit < 1) return NextResponse.json({ error: limitMessage("carriers") }, { status: 429 });
  let results: MappedCarrier[] = await queryCensus({ dot, mc, name, limit });
  if (!results.length && hasWebKey()) {
    const qc = dot ? [await qcByDot(dot)] : mc ? await qcByMc(mc) : await qcByName(name!);
    results = qc.filter(Boolean).slice(0, limit).map(c => mapQcCarrier(c!));
  } else if (hasWebKey()) {
    await Promise.all(results.slice(0, 10).map(async r => { if (r.dotNumber) r.allowedToOperate = await allowedToOperate(r.dotNumber); }));
  }
  results = results.slice(0, await consume("carriers", results.length));
  return NextResponse.json({ results });
});
