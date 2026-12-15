import { AGE_BUCKETS } from "./constants";
import { normPhone, normState, normEmail, normId } from "./normalize";

export const CENSUS_URL = "https://data.transportation.gov/resource/az4n-8mr2.json";

/** cargo flag column -> equipment guess */
export const CARGO_COLUMNS: Record<string, { label: string; equipment: string }> = {
  crgo_genfreight: { label: "General freight", equipment: "dry_van" },
  crgo_household: { label: "Household goods", equipment: "box_truck" },
  crgo_metalsheet: { label: "Metal sheets/coils/rolls", equipment: "flatbed" },
  crgo_motoveh: { label: "Motor vehicles", equipment: "car_hauler" },
  crgo_drivetow: { label: "Drive/tow away", equipment: "tow" },
  crgo_logpole: { label: "Logs, poles, beams, lumber", equipment: "flatbed" },
  crgo_bldgmat: { label: "Building materials", equipment: "flatbed" },
  crgo_machlrg: { label: "Machinery, large objects", equipment: "step_deck" },
  crgo_produce: { label: "Fresh produce", equipment: "reefer" },
  crgo_liqgas: { label: "Liquids/gases", equipment: "tanker" },
  crgo_meat: { label: "Meat", equipment: "reefer" },
  crgo_garbage: { label: "Garbage/refuse", equipment: "other" },
  crgo_usmail: { label: "US mail", equipment: "dry_van" },
  crgo_chem: { label: "Chemicals", equipment: "tanker" },
  crgo_drybulk: { label: "Commodities dry bulk", equipment: "dry_bulk" },
  crgo_coldfood: { label: "Refrigerated food", equipment: "reefer" },
  crgo_beverages: { label: "Beverages", equipment: "dry_van" },
  crgo_paperprod: { label: "Paper products", equipment: "dry_van" },
  crgo_utility: { label: "Utilities", equipment: "other" },
  crgo_farmsupp: { label: "Farm supplies", equipment: "dry_bulk" },
  crgo_construct: { label: "Construction", equipment: "flatbed" },
};

const FIELDS = ["dot_number","legal_name","dba_name","status_code","add_date","phone","cell_phone","email_address","company_officer_1","phy_street","phy_city","phy_state","phy_zip","power_units","truck_units","carrier_operation","classdef","docket1prefix","docket1","docket1_status_code", ...Object.keys(CARGO_COLUMNS)];

export type CensusRow = Record<string, string | undefined>;

export interface MappedCarrier {
  company: string; ownerName: string | null; phone: string | null; phone2: string | null; email: string | null;
  state: string | null; city: string | null; zip: string | null; dotNumber: string | null; mcNumber: string | null;
  trucks: number | null; equipment: string[]; cargo: string[]; authorityStatus: string | null; authorityDate: string | null;
  source: string; allowedToOperate?: boolean | null; inAccounts?: boolean;
}

const title = (s: string) => s.toLowerCase().replace(/\b([a-z])/g, c => c.toUpperCase());

export function addDateToIso(s?: string): string | null {
  const m = /^(\d{4})(\d{2})(\d{2})/.exec(String(s ?? "").trim());
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

export function mapCensusRow(r: CensusRow): MappedCarrier {
  const cargoCols = Object.keys(CARGO_COLUMNS).filter(c => String(r[c] ?? "").toUpperCase() === "X");
  const equipment = [...new Set(cargoCols.map(c => CARGO_COLUMNS[c].equipment).filter(e => e !== "other"))];
  const prefix = String(r.docket1prefix ?? "").toUpperCase();
  const mc = prefix === "MC" || prefix === "MX" ? normId(r.docket1) : null;
  const trucks = parseInt(String(r.power_units ?? r.truck_units ?? ""), 10);
  return {
    company: (r.legal_name || r.dba_name || "Unknown").trim(),
    ownerName: r.company_officer_1 ? title(r.company_officer_1.trim()) : null,
    phone: normPhone(r.phone) ?? normPhone(r.cell_phone),
    phone2: normPhone(r.phone) && normPhone(r.cell_phone) && normPhone(r.phone) !== normPhone(r.cell_phone) ? normPhone(r.cell_phone) : null,
    email: normEmail(r.email_address),
    state: normState(r.phy_state),
    city: r.phy_city ? title(r.phy_city.trim()) : null,
    zip: r.phy_zip ? r.phy_zip.trim().slice(0, 10) : null,
    dotNumber: normId(r.dot_number),
    mcNumber: mc,
    trucks: isFinite(trucks) ? trucks : null,
    equipment,
    cargo: cargoCols.map(c => CARGO_COLUMNS[c].label),
    authorityStatus: r.status_code === "A" ? "active" : r.status_code === "I" ? "inactive" : null,
    authorityDate: addDateToIso(r.add_date),
    source: "fmcsa",
  };
}

export const soqlStr = (s: string) => `'${s.replace(/'/g, "''")}'`;

export interface CensusQuery {
  states?: string[]; ages?: string[]; fleet?: number | null; cargo?: string[];
  mcOnly?: boolean; activeOnly?: boolean; hasPhone?: boolean; hasEmail?: boolean; forHire?: boolean; interstate?: boolean;
  dot?: string; mc?: string; name?: string; limit?: number; offset?: number;
}

function ymd(d: Date) { return d.toISOString().slice(0, 10).replace(/-/g, ""); }
function monthsAgo(n: number) { const d = new Date(); d.setUTCMonth(d.getUTCMonth() - n); return ymd(d); }

export function buildWhere(q: CensusQuery): string {
  const w: string[] = [];
  if (q.dot) { const d = normId(q.dot); w.push(d ? `dot_number=${soqlStr(d)}` : "1=0"); }
  if (q.mc) { const m = normId(q.mc); w.push(m ? `docket1=${soqlStr(m)} AND docket1prefix in('MC','MX')` : "1=0"); }
  if (q.name) {
    const n = q.name.replace(/[%_]/g, " ").trim().toUpperCase().slice(0, 80);
    w.push(n ? `(upper(legal_name) like ${soqlStr("%" + n + "%")} OR upper(dba_name) like ${soqlStr("%" + n + "%")})` : "1=0");
  }
  const states = (q.states ?? []).map(s => normState(s)).filter((s): s is string => !!s);
  if (states.length) w.push(`phy_state in(${states.map(soqlStr).join(",")})`);
  const buckets = (q.ages ?? []).map(k => AGE_BUCKETS.find(b => b.key === k)).filter((b): b is (typeof AGE_BUCKETS)[number] => !!b);
  if (buckets.length) {
    w.push("(" + buckets.map(b => {
      const lo = monthsAgo(b.max), hi = monthsAgo(b.min);
      return b.max >= 100000 ? `add_date < ${soqlStr(hi)}` : `(add_date >= ${soqlStr(lo)} AND add_date <= ${soqlStr(hi + "Z")})`;
    }).join(" OR ") + ")");
  }
  if (q.fleet != null && isFinite(q.fleet) && q.fleet > 0) w.push(`power_units::number <= ${Math.floor(q.fleet)}`);
  const eqCols = new Set<string>();
  for (const c of q.cargo ?? []) {
    if (c in CARGO_COLUMNS) w.push(`${c}='X'`);
    else for (const [col, v] of Object.entries(CARGO_COLUMNS)) if (v.equipment === c) eqCols.add(col); // equipment code: any matching cargo flag
  }
  if (eqCols.size) w.push("(" + [...eqCols].map(c => `${c}='X'`).join(" OR ") + ")");
  if (q.mcOnly) w.push("docket1prefix in('MC','MX')");
  if (q.activeOnly) w.push("status_code='A'");
  if (q.hasPhone) w.push("(phone IS NOT NULL OR cell_phone IS NOT NULL)");
  if (q.hasEmail) w.push("email_address IS NOT NULL");
  if (q.forHire) w.push("classdef like '%AUTHORIZED FOR HIRE%'");
  if (q.interstate) w.push("carrier_operation='A'");
  return w.join(" AND ");
}

function headers(): Record<string, string> {
  const h: Record<string, string> = { Accept: "application/json" };
  if (process.env.SOCRATA_APP_TOKEN) h["X-App-Token"] = process.env.SOCRATA_APP_TOKEN;
  return h;
}

export async function socrata(params: Record<string, string>, revalidate = 300): Promise<CensusRow[]> {
  const url = new URL(CENSUS_URL);
  for (const [k, v] of Object.entries(params)) if (v) url.searchParams.set(k, v);
  const res = await fetch(url, { headers: headers(), next: { revalidate } });
  if (!res.ok) throw new Error(`Census query failed (${res.status})`);
  return res.json();
}

export async function queryCensus(q: CensusQuery): Promise<MappedCarrier[]> {
  const limit = Math.min(Math.max(q.limit ?? 50, 1), 500);
  const rows = await socrata({
    $select: FIELDS.join(","),
    $where: buildWhere(q),
    $order: "add_date DESC",
    $limit: String(limit),
    $offset: String(q.offset ?? 0),
  });
  return rows.map(mapCensusRow);
}

// ---- QCMobile (optional) ----
const QC = "https://mobile.fmcsa.dot.gov/qc/services/carriers";
export const hasWebKey = () => !!process.env.FMCSA_WEBKEY;

async function qc(path: string): Promise<unknown> {
  const key = process.env.FMCSA_WEBKEY;
  if (!key) return null;
  try {
    const res = await fetch(`${QC}${path}${path.includes("?") ? "&" : "?"}webKey=${encodeURIComponent(key)}`, { headers: { Accept: "application/json" }, cache: "no-store" });
    if (!res.ok) return null;
    return await res.json();
  } catch { return null; }
}

type QcCarrier = { dotNumber?: number | string; legalName?: string; dbaName?: string; allowedToOperate?: string; phyState?: string; phyCity?: string; phyZipcode?: string; totalPowerUnits?: number; statusCode?: string };
function qcCarriers(j: unknown): QcCarrier[] {
  const content = (j as { content?: unknown })?.content;
  const arr = Array.isArray(content) ? content : content ? [content] : [];
  return arr.map(x => (x as { carrier?: QcCarrier }).carrier ?? (x as QcCarrier)).filter(Boolean);
}
export async function qcByDot(dot: string) { return qcCarriers(await qc(`/${encodeURIComponent(dot)}`))[0] ?? null; }
export async function qcByMc(mc: string) { return qcCarriers(await qc(`/docket-number/${encodeURIComponent(mc)}`)); }
export async function qcByName(name: string) { return qcCarriers(await qc(`/name/${encodeURIComponent(name)}`)); }
export async function allowedToOperate(dot: string): Promise<boolean | null> {
  const c = await qcByDot(dot);
  return c?.allowedToOperate ? c.allowedToOperate === "Y" : null;
}
export function mapQcCarrier(c: QcCarrier): MappedCarrier {
  return {
    company: (c.legalName || c.dbaName || "Unknown").trim(), ownerName: null, phone: null, phone2: null, email: null,
    state: normState(c.phyState), city: c.phyCity ? title(c.phyCity) : null, zip: c.phyZipcode ?? null,
    dotNumber: normId(c.dotNumber), mcNumber: null, trucks: c.totalPowerUnits ?? null, equipment: [], cargo: [],
    authorityStatus: c.allowedToOperate === "Y" ? "active" : c.allowedToOperate === "N" ? "inactive" : null,
    authorityDate: null, source: "fmcsa", allowedToOperate: c.allowedToOperate ? c.allowedToOperate === "Y" : null,
  };
}
