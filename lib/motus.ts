// Motus (motus.dot.gov) carrier lookup with defensive parsing. Shape learned from live responses:
// { outOfService, entityNames[], entityOfficers[{firstName,middleName,lastName,title}], emailAddresses[{primaryAddressFlag,emailAddress}],
//   phoneNumbers[{phoneNumber}], locations[{primaryAddressFlag,addressLine1,city,state,zipCode,country}], entityDotNumber.dotNumberStatus.dotNumberStatus,
//   carrierEntityDetail{driverTotal,mcs150Mileage,mcs150MileageYear,...},
//   entityRegistrations[].entityRegistrationOperatingAuthorities[].entityOperatingAuthority{docketNumber,operatingAuthorityType{},operatingAuthorityStatus{operatingAuthorityStatusName},insuranceFilings[{effectiveDate,receivedDate}]} }
import { normEmail, normPhone, normId } from "./normalize";
import type { Officer } from "./leadScoring";
import { API_LINKS } from "./api-links";

export const MOTUS_URL = API_LINKS.motus;

export interface MotusInfo {
  dot: string;
  outOfService: boolean;
  dotActive: boolean | null;
  legalName: string | null;
  dbaName: string | null;
  officers: Officer[];
  email: string | null;
  phones: string[];
  street: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  country: string | null;
  drivers: number | null;
  miles: number | null;
  milesYear: number | null;
  mcs: {
    mc: string;
    type: string;
    active: boolean;
    property: boolean;
    insuranceDate: string | null;
  }[];
}
export type MotusResult =
  | { status: "ok"; info: MotusInfo }
  | { status: "notfound" }
  | { status: "ratelimited" }
  | { status: "error"; error: string };

type J = Record<string, unknown>;
const arr = (v: unknown): J[] =>
  Array.isArray(v) ? (v.filter((x) => x && typeof x === "object") as J[]) : [];
const s = (v: unknown): string | null => {
  const t =
    typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "";
  return t || null;
};
const n = (v: unknown): number | null => {
  const x = typeof v === "number" ? v : parseInt(String(v ?? ""), 10);
  return isFinite(x) ? x : null;
};
const isActive = (v: unknown) => /^active$/i.test(String(v ?? "").trim());

export function parseMotus(raw: unknown, dot: string): MotusInfo | null {
  if (!raw || typeof raw !== "object") return null;
  const j = raw as J;
  if (
    !("entityId" in j) &&
    !("entityOfficers" in j) &&
    !("entityDotNumber" in j)
  )
    return null;
  const names = arr(j.entityNames);
  const legal =
    names.find((x) => /legal/i.test(String(x.nameType)))?.entityName ??
    j.entityName;
  const dba = names.find((x) =>
    /dba|trade/i.test(String(x.nameType)),
  )?.entityName;
  const officers: Officer[] = arr(j.entityOfficers)
    .filter((o) => !o.disableDate)
    .map((o) => ({
      name: [o.firstName, o.middleName, o.lastName, o.suffix]
        .map(s)
        .filter(Boolean)
        .join(" "),
      title: s(o.title),
    }))
    .filter((o) => o.name);
  const emails = arr(j.emailAddresses).filter((e) => !e.disableDate);
  const prim = emails.find((e) => e.primaryAddressFlag) ?? emails[0];
  const phones = [
    ...new Set(
      arr(j.phoneNumbers)
        .filter((p) => !p.disableDate)
        .map((p) => normPhone(p.phoneNumber))
        .filter((p): p is string => !!p),
    ),
  ];
  const locs = arr(j.locations);
  const loc = locs.find((l) => l.primaryAddressFlag) ?? locs[0];
  const det = (j.carrierEntityDetail ?? {}) as J;
  const dotStatus = (
    (j.entityDotNumber as J | undefined)?.dotNumberStatus as J | undefined
  )?.dotNumberStatus;
  const mcs: MotusInfo["mcs"] = [];
  for (const reg of arr(j.entityRegistrations)) {
    for (const a of arr(reg.entityRegistrationOperatingAuthorities)) {
      const oa = (a.entityOperatingAuthority ?? a) as J;
      const docket = s(oa.docketNumber) ?? "";
      const mc = normId(docket);
      if (!mc || !/^MC/i.test(docket)) continue;
      const type =
        s(
          (oa.operatingAuthorityType as J | undefined)?.operatingAuthorityType,
        ) ?? "";
      const status = (oa.operatingAuthorityStatus as J | undefined)
        ?.operatingAuthorityStatusName;
      const filings = arr(oa.insuranceFilings)
        .map((f) => s(f.effectiveDate) ?? s(f.receivedDate))
        .filter((d): d is string => !!d)
        .sort();
      mcs.push({
        mc,
        type,
        active: isActive(status),
        property:
          /property/i.test(type) &&
          !/household/i.test(type.replace(/except household/i, "")),
        insuranceDate: filings[0] ?? null,
      });
    }
  }
  const miles = n(det.mcs150Mileage) ?? null;
  return {
    dot,
    outOfService: j.outOfService === true,
    dotActive: dotStatus ? isActive(dotStatus) : null,
    legalName: s(legal),
    dbaName: s(dba),
    officers,
    email: normEmail(prim?.emailAddress),
    phones,
    street: loc
      ? [s(loc.addressLine1), s(loc.addressLine2)].filter(Boolean).join(" ") ||
        null
      : null,
    city: loc ? s(loc.city) : null,
    state: loc ? s(loc.state) : null,
    zip: loc ? s(loc.zipCode) : null,
    country: loc ? s(loc.country) : null,
    drivers: n(det.driverTotal),
    miles: miles && miles > 0 ? miles : null,
    milesYear: miles && miles > 0 ? n(det.mcs150MileageYear) : null,
    mcs,
  };
}

export async function motusLookup(
  dotIn: string,
  timeoutMs = 15000,
): Promise<MotusResult> {
  const dot = normId(dotIn);
  if (!dot) return { status: "notfound" };
  try {
    const res = await fetch(`${MOTUS_URL}/${dot}`, {
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (res.status === 429) return { status: "ratelimited" };
    if (res.status === 404) return { status: "notfound" };
    if (!res.ok) return { status: "error", error: `Motus HTTP ${res.status}` };
    const info = parseMotus(await res.json().catch(() => null), dot);
    return info ? { status: "ok", info } : { status: "notfound" };
  } catch (e) {
    return {
      status: "error",
      error: e instanceof Error ? e.message : "Motus unreachable",
    };
  }
}

/** Spaced (1.1 s) lookups, shared across workers. Retries once after 20 s on 429. */
let nextSlot = 0;
export async function motusLookupPaced(
  dot: string,
  spacingMs = 1100,
  waitMs = 20000,
): Promise<MotusResult> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const now = Date.now();
    const slot = Math.max(now, nextSlot);
    nextSlot = slot + spacingMs;
    if (slot > now) await new Promise((r) => setTimeout(r, slot - now));
    const r = await motusLookup(dot);
    if (r.status !== "ratelimited") return r;
    nextSlot = Math.max(nextSlot, Date.now() + waitMs);
    if (attempt === 0) await new Promise((r2) => setTimeout(r2, waitMs));
  }
  return { status: "ratelimited" };
}

/** Verify that this exact MC is an Active property authority in Motus. */
export function motusMcFor(info: MotusInfo, mc: string | null) {
  const want = mc ? normId(mc) : null;
  return info.mcs.find((m) => m.mc === want) ?? null;
}
