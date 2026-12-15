import { NextResponse, type NextRequest } from "next/server";
import { handle } from "@/lib/api";
import { queryCensus, hasWebKey, allowedToOperate, qcByDot, qcByMc, qcByName, mapQcCarrier, type MappedCarrier } from "@/lib/fmcsa";

export const dynamic = "force-dynamic";

export const GET = handle(async (req: NextRequest) => {
  const sp = req.nextUrl.searchParams;
  const dot = sp.get("dot")?.trim(), mc = sp.get("mc")?.trim(), name = sp.get("name")?.trim();
  if (!dot && !mc && !name) return NextResponse.json({ error: "Provide dot, mc or name" }, { status: 400 });
  let results: MappedCarrier[] = await queryCensus({ dot, mc, name, limit: 25 });
  if (!results.length && hasWebKey()) {
    const qc = dot ? [await qcByDot(dot)] : mc ? await qcByMc(mc) : await qcByName(name!);
    results = qc.filter(Boolean).slice(0, 25).map(c => mapQcCarrier(c!));
  } else if (hasWebKey()) {
    await Promise.all(results.slice(0, 10).map(async r => { if (r.dotNumber) r.allowedToOperate = await allowedToOperate(r.dotNumber); }));
  }
  return NextResponse.json({ results });
});
