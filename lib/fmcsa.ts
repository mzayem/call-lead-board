import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { AGE_BUCKETS } from "./constants";
import { normPhone, normState, normEmail, normId } from "./normalize";
import {
  CARGO_FLAG_COLUMNS,
  classifySegment,
  score as scoreCand,
  leadType as leadTypeOf,
  buildOpener,
  buildTalkingPoint,
  haulingText,
  milesReportedText,
  watchOuts as watchOutsOf,
  ownerText,
  companyText,
  addressText,
  callWindow,
  timezoneCode,
  authoritySince,
  mcSinceDate,
  equipmentFromCargo,
  type Cand,
  type Segment,
} from "./leadScoring";

// SODA3. The old /resource/...json endpoint answers 429/503 for this dataset even with a valid app token.
export const CENSUS_URL =
  "https://data.transportation.gov/api/v3/views/az4n-8mr2/query.json";

/** cargo flag column -> equipment guess */
export const CARGO_COLUMNS: Record<
  string,
  { label: string; equipment: string }
> = {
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

const FIELDS = [
  "dot_number",
  "legal_name",
  "dba_name",
  "status_code",
  "add_date",
  "mcs150_date",
  "phone",
  "cell_phone",
  "email_address",
  "company_officer_1",
  "company_officer_2",
  "phy_street",
  "phy_city",
  "phy_state",
  "phy_zip",
  "phy_country",
  "power_units",
  "truck_units",
  "total_drivers",
  "mcs150_mileage",
  "mcs150_mileage_year",
  "hm_ind",
  "carrier_operation",
  "classdef",
  "docket1prefix",
  "docket1",
  "docket1_status_code",
  "recordable_crash_rate",
  "safety_rating",
  ...Array.from(
    new Set([...Object.keys(CARGO_COLUMNS), ...CARGO_FLAG_COLUMNS]),
  ),
];

export type CensusRow = Record<string, string | undefined>;

export interface MappedCarrier {
  company: string;
  ownerName: string | null;
  phone: string | null;
  phone2: string | null;
  email: string | null;
  state: string | null;
  city: string | null;
  zip: string | null;
  dotNumber: string | null;
  mcNumber: string | null;
  trucks: number | null;
  equipment: string[];
  cargo: string[];
  authorityStatus: string | null;
  authorityDate: string | null;
  source: string;
  allowedToOperate?: boolean | null;
  inAccounts?: boolean;
  // lead-brief fields
  timezone?: string | null;
  segment?: number | null;
  leadType?: string | null;
  priority?: string | null;
  score?: number | null;
  opener?: string | null;
  talkingPoint?: string | null;
  hauling?: string | null;
  drivers?: number | null;
  milesReported?: string | null;
  watchOuts?: string | null;
  address?: string | null;
  callWindow?: string | null;
  authoritySince?: string | null;
  motus?: "verified" | "unverified" | "off";
}

const title = (s: string) =>
  s.toLowerCase().replace(/\b([a-z])/g, (c) => c.toUpperCase());

export function addDateToIso(s?: string): string | null {
  const m = /^(\d{4})(\d{2})(\d{2})/.exec(String(s ?? "").trim());
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

export function mapCensusRow(r: CensusRow): MappedCarrier {
  const cargoCols = Object.keys(CARGO_COLUMNS).filter(
    (c) => String(r[c] ?? "").toUpperCase() === "X",
  );
  const equipment = [
    ...new Set(
      cargoCols
        .map((c) => CARGO_COLUMNS[c].equipment)
        .filter((e) => e !== "other"),
    ),
  ];
  const prefix = String(r.docket1prefix ?? "").toUpperCase();
  const mc = prefix === "MC" || prefix === "MX" ? normId(r.docket1) : null;
  const trucks = parseInt(String(r.power_units ?? r.truck_units ?? ""), 10);
  const cand = censusToCand(r);
  const seg = classifySegment(cand);
  const extra = seg ? leadFields(cand, seg) : {};
  return {
    ...extra,
    drivers: parseInt(String(r.total_drivers ?? ""), 10) || null,
    company: (r.legal_name || r.dba_name || "Unknown").trim(),
    ownerName: r.company_officer_1 ? title(r.company_officer_1.trim()) : null,
    phone: normPhone(r.phone) ?? normPhone(r.cell_phone),
    phone2:
      normPhone(r.phone) &&
      normPhone(r.cell_phone) &&
      normPhone(r.phone) !== normPhone(r.cell_phone)
        ? normPhone(r.cell_phone)
        : null,
    email: normEmail(r.email_address),
    state: normState(r.phy_state),
    city: r.phy_city ? title(r.phy_city.trim()) : null,
    zip: r.phy_zip ? r.phy_zip.trim().slice(0, 10) : null,
    dotNumber: normId(r.dot_number),
    mcNumber: mc,
    trucks: isFinite(trucks) ? trucks : null,
    equipment,
    cargo: cargoCols.map((c) => CARGO_COLUMNS[c].label),
    authorityStatus:
      r.status_code === "A"
        ? "active"
        : r.status_code === "I"
          ? "inactive"
          : null,
    authorityDate: addDateToIso(r.add_date),
    source: "fmcsa",
  };
}

export function censusToCand(r: CensusRow): Cand {
  const num = (v?: string) => {
    const x = parseInt(String(v ?? ""), 10);
    return isFinite(x) ? x : null;
  };
  const prefix = String(r.docket1prefix ?? "").toUpperCase();
  const officers = [r.company_officer_1, r.company_officer_2]
    .filter((x): x is string => !!x && !!x.trim())
    .map((name) => ({ name: name.trim() }));
  const crash = parseFloat(String(r.recordable_crash_rate ?? ""));
  const mYear = num(r.mcs150_mileage_year);
  const miles = num(r.mcs150_mileage);
  return {
    dot: normId(r.dot_number),
    mc: prefix === "MC" || prefix === "MX" ? normId(r.docket1) : null,
    legalName: (r.legal_name || r.dba_name || "Unknown").trim(),
    dbaName: r.dba_name?.trim() || null,
    officers,
    email: normEmail(r.email_address),
    phone: normPhone(r.phone) ?? normPhone(r.cell_phone),
    phone2:
      normPhone(r.phone) &&
      normPhone(r.cell_phone) &&
      normPhone(r.phone) !== normPhone(r.cell_phone)
        ? normPhone(r.cell_phone)
        : null,
    street: r.phy_street?.trim() || null,
    city: r.phy_city?.trim() || null,
    state: normState(r.phy_state),
    zip: r.phy_zip?.trim().slice(0, 10) || null,
    country: r.phy_country?.trim() || "US",
    trucks: num(r.power_units) ?? num(r.truck_units),
    drivers: num(r.total_drivers),
    miles: miles && miles > 0 ? miles : null,
    milesYear: miles && miles > 0 && mYear ? mYear : null,
    hazmat: String(r.hm_ind ?? "").toUpperCase() === "Y",
    cargoKeys: CARGO_FLAG_COLUMNS.filter(
      (c) => String(r[c] ?? "").toUpperCase() === "X",
    ),
    addDate: r.add_date ?? null,
    mcs150Date: r.mcs150_date ?? null,
    classdef: r.classdef ?? null,
    dotActive: r.status_code ? r.status_code === "A" : true,
    interstate: r.carrier_operation ? r.carrier_operation === "A" : null,
    mcActive: r.docket1_status_code ? r.docket1_status_code === "A" : null,
    crashRate: isFinite(crash) ? crash : null,
    safetyRating: r.safety_rating ?? null,
    inspections: null,
    motus: "off",
  };
}

/** All brief-derived Lead fields for a candidate in a given segment. */
export function leadFields(c: Cand, seg: Segment) {
  const win = callWindow(c.state, c.city, null);
  return {
    segment: seg,
    leadType: leadTypeOf(c, seg),
    priority: null as string | null,
    score: scoreCand(c, seg),
    opener: buildOpener(c, seg),
    talkingPoint: buildTalkingPoint(c, seg),
    hauling: haulingText(c, seg),
    drivers: c.drivers ?? null,
    milesReported: milesReportedText(c),
    watchOuts: watchOutsOf(c),
    address: addressText(c),
    timezone: timezoneCode(c.state, c.city, null),
    callWindow: win?.text ?? null,
    authoritySince: authoritySince(mcSinceDate(c)),
    ownerName: ownerText(c),
    company: companyText(c),
    motus: c.motus ?? "off",
  };
}

/** Full Lead-shaped carrier from a (possibly Motus-enriched) candidate. */
export function candToCarrier(c: Cand, seg: Segment): MappedCarrier {
  const f = leadFields(c, seg);
  const since = mcSinceDate(c);
  return {
    ...f,
    phone: c.phone,
    phone2: c.phone2 ?? null,
    email: c.email,
    state: c.state,
    city: c.city ? title(c.city) : null,
    zip: c.zip ?? null,
    dotNumber: c.dot,
    mcNumber: c.mc,
    trucks: c.trucks,
    equipment: equipmentFromCargo(c.cargoKeys),
    cargo: Object.keys(CARGO_COLUMNS)
      .filter((k) => c.cargoKeys.includes(k))
      .map((k) => CARGO_COLUMNS[k].label),
    authorityStatus: "active",
    authorityDate: since ? since.toISOString().slice(0, 10) : null,
    source: "fmcsa",
  };
}

export const soqlStr = (s: string) => `'${s.replace(/'/g, "''")}'`;

export interface CensusQuery {
  states?: string[];
  ages?: string[];
  fleet?: number | null;
  cargo?: string[];
  mcOnly?: boolean;
  activeOnly?: boolean;
  hasPhone?: boolean;
  hasEmail?: boolean;
  forHire?: boolean;
  interstate?: boolean;
  dot?: string;
  mc?: string;
  name?: string;
  limit?: number;
  offset?: number;
}

function ymd(d: Date) {
  return d.toISOString().slice(0, 10).replace(/-/g, "");
}
function monthsAgo(n: number) {
  const d = new Date();
  d.setUTCMonth(d.getUTCMonth() - n);
  return ymd(d);
}

export function buildWhere(q: CensusQuery): string {
  const w: string[] = [];
  if (q.dot) {
    const d = normId(q.dot);
    w.push(d ? `dot_number=${soqlStr(d)}` : "1=0");
  }
  if (q.mc) {
    const m = normId(q.mc);
    w.push(m ? `docket1=${soqlStr(m)} AND docket1prefix in('MC','MX')` : "1=0");
  }
  if (q.name) {
    const n = q.name.replace(/[%_]/g, " ").trim().toUpperCase().slice(0, 80);
    w.push(
      n
        ? `(upper(legal_name) like ${soqlStr("%" + n + "%")} OR upper(dba_name) like ${soqlStr("%" + n + "%")})`
        : "1=0",
    );
  }
  const states = (q.states ?? [])
    .map((s) => normState(s))
    .filter((s): s is string => !!s);
  if (states.length) w.push(`phy_state in(${states.map(soqlStr).join(",")})`);
  const buckets = (q.ages ?? [])
    .map((k) => AGE_BUCKETS.find((b) => b.key === k))
    .filter((b): b is (typeof AGE_BUCKETS)[number] => !!b);
  if (buckets.length) {
    w.push(
      "(" +
        buckets
          .map((b) => {
            const lo = monthsAgo(b.max),
              hi = monthsAgo(b.min);
            return b.max >= 100000
              ? `add_date < ${soqlStr(hi)}`
              : `(add_date >= ${soqlStr(lo)} AND add_date <= ${soqlStr(hi + "Z")})`;
          })
          .join(" OR ") +
        ")",
    );
  }
  if (q.fleet != null && isFinite(q.fleet) && q.fleet > 0)
    w.push(`power_units::number <= ${Math.floor(q.fleet)}`);
  const eqCols = new Set<string>();
  for (const c of q.cargo ?? []) {
    if (c in CARGO_COLUMNS) w.push(`${c}='X'`);
    else
      for (const [col, v] of Object.entries(CARGO_COLUMNS))
        if (v.equipment === c) eqCols.add(col); // equipment code: any matching cargo flag
  }
  if (eqCols.size)
    w.push("(" + [...eqCols].map((c) => `${c}='X'`).join(" OR ") + ")");
  if (q.mcOnly) w.push("docket1prefix in('MC','MX')");
  if (q.activeOnly) w.push("status_code='A'");
  if (q.hasPhone) w.push("(phone IS NOT NULL OR cell_phone IS NOT NULL)");
  if (q.hasEmail) w.push("email_address IS NOT NULL");
  if (q.forHire) w.push("classdef like '%AUTHORIZED FOR HIRE%'");
  if (q.interstate) w.push("carrier_operation='A'");
  return w.join(" AND ");
}

export class CensusRateLimitError extends Error {
  constructor(
    message = "FMCSA census (data.transportation.gov) is busy. Try again in a few minutes.",
  ) {
    super(message);
    this.name = "CensusRateLimitError";
  }
}

export class CensusRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = "CensusRequestError";
  }
}

/** $-style params -> one SoQL statement. */
export function toSoql(p: Record<string, string>): string {
  const clauses = [
    ["SELECT", p.$select || "*"],
    ["WHERE", p.$where],
    ["GROUP BY", p.$group],
    ["ORDER BY", p.$order],
    ["LIMIT", p.$limit],
    ["OFFSET", p.$offset],
  ];
  return clauses
    .filter(([, v]) => v && !(v === "0"))
    .map(([k, v]) => `${k} ${v}`)
    .join(" ");
}

const REQUEST_TIMEOUT_MS = 280_000; // sorted or sparse queries can take minutes

/** One POST to a v3 query endpoint. v3 requires an app token. */
async function censusRequest(
  query: string,
  endpoint: string,
): Promise<CensusRow[]> {
  const token = process.env.SOCRATA_APP_TOKEN;
  if (!token)
    throw new CensusRequestError(
      "SOCRATA_APP_TOKEN is not set. Add it to .env and restart the server.",
      0,
      false,
    );
  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      "X-App-Token": token,
    },
    body: JSON.stringify({ query, includeSystem: false }),
    cache: "no-store",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (res.ok) return res.json();
  const text = await res.text();
  // Socrata reports one of its temporary server faults as a 400 "no-secondaries"
  // 429 is deliberately not retried: asking again is what turns a warning into a long block
  const retryable = res.status >= 500 || text.includes("no-secondaries");
  if (res.status === 429)
    coolUntil =
      Date.now() +
      Math.max(Number(res.headers.get("retry-after")) * 1000 || 0, COOLDOWN_MS);
  throw new CensusRequestError(
    `Census query failed (${res.status}): ${text.replace(/\s+/g, " ").slice(0, 200)}`,
    res.status,
    retryable,
  );
}

// ---- rate-limit guard: cache, share identical requests, at most 2 at a time, back off completely after a 429 ----
const MAX_ATTEMPTS = 4;
const MAX_PARALLEL = 2;
const COOLDOWN_MS = 5 * 60 * 1000;
const FRESH_MS = 12 * 60 * 60 * 1000; // FMCSA refreshes these datasets daily
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let coolUntil = 0;
let active = 0;
const waiting: (() => void)[] = [];
const inFlight = new Map<string, Promise<CensusRow[]>>();

async function withSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (active >= MAX_PARALLEL)
    await new Promise<void>((r) => waiting.push(r)); // the finishing request hands over its slot
  else active++;
  try {
    return await fn();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else active--;
  }
}

const CACHE_DIR = path.join(os.tmpdir(), "lead-board-census-cache");
const cacheFile = (key: string) =>
  path.join(CACHE_DIR, createHash("sha1").update(key).digest("hex") + ".json");
async function readCache(
  key: string,
): Promise<{ at: number; rows: CensusRow[] } | null> {
  try {
    const f = cacheFile(key);
    const [txt, st] = await Promise.all([fs.readFile(f, "utf8"), fs.stat(f)]);
    return { at: st.mtimeMs, rows: JSON.parse(txt) };
  } catch {
    return null;
  }
}
async function writeCache(key: string, rows: CensusRow[]) {
  try {
    await fs.mkdir(CACHE_DIR, { recursive: true });
    await fs.writeFile(cacheFile(key), JSON.stringify(rows));
  } catch {
    /* cache is best-effort */
  }
}

async function fetchFresh(
  query: string,
  endpoint: string,
  cached: CensusRow[] | undefined,
): Promise<CensusRow[]> {
  for (let attempt = 1; ; attempt++) {
    try {
      const rows = await withSlot(async () => {
        if (Date.now() < coolUntil) throw new CensusRateLimitError();
        return censusRequest(query, endpoint);
      });
      void writeCache(endpoint + query, rows);
      return rows;
    } catch (e) {
      const timedOut = (e as Error).name === "TimeoutError";
      const retryable =
        e instanceof CensusRequestError
          ? e.retryable
          : !timedOut && !(e instanceof CensusRateLimitError);
      if (retryable && attempt < MAX_ATTEMPTS) {
        await sleep(2000 * 2 ** (attempt - 1));
        continue;
      }
      if (cached) return cached;
      if (timedOut)
        throw new CensusRateLimitError(
          "The FMCSA census query took too long. Pick fewer states or segments and try again.",
        );
      if (retryable || (e instanceof CensusRequestError && e.status === 429))
        throw new CensusRateLimitError();
      throw e;
    }
  }
}

/** Run a $-style query. Cached for 12 h; a stale copy is served if FMCSA is throttling, faulty or too slow. */
export async function socrata(
  params: Record<string, string>,
  endpoint = CENSUS_URL,
): Promise<CensusRow[]> {
  const query = toSoql(params);
  const key = endpoint + query;
  const cached = await readCache(key);
  if (cached && Date.now() - cached.at < FRESH_MS) return cached.rows;
  let run = inFlight.get(key);
  if (!run) {
    run = fetchFresh(query, endpoint, cached?.rows).finally(() =>
      inFlight.delete(key),
    );
    inFlight.set(key, run);
  }
  return run;
}

// ---- bulk authority check (FMCSA "Motus Carrier - All With History", refreshed daily) ----
const AUTHORITY_URL =
  "https://data.transportation.gov/api/v3/views/inys-ebih/query.json";

/** Which of these carriers hold an Active property authority on that exact MC? One request per 500 carriers. */
export async function activePropertyMcs(
  carriers: { dot: string; mc: string }[],
): Promise<Set<string>> {
  const ok = new Set<string>();
  for (let i = 0; i < carriers.length; i += 500) {
    const part = carriers.slice(i, i + 500);
    const rows = await socrata(
      {
        $select: "usdot_number,docket_number,op_auth_type",
        $where: `op_auth_status='Active' AND usdot_number in(${part.map((c) => soqlStr(c.dot)).join(",")})`,
        $limit: "5000",
      },
      AUTHORITY_URL,
    );
    for (const r of rows) {
      const type = r.op_auth_type ?? "";
      if (
        /property/i.test(type) &&
        !/household/i.test(type.replace(/except household/i, ""))
      )
        ok.add(`${r.usdot_number}:${normId(r.docket_number)}`);
    }
  }
  return ok;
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
    const res = await fetch(
      `${QC}${path}${path.includes("?") ? "&" : "?"}webKey=${encodeURIComponent(key)}`,
      { headers: { Accept: "application/json" }, cache: "no-store" },
    );
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

type QcCarrier = {
  dotNumber?: number | string;
  legalName?: string;
  dbaName?: string;
  allowedToOperate?: string;
  phyState?: string;
  phyCity?: string;
  phyZipcode?: string;
  totalPowerUnits?: number;
  statusCode?: string;
};
function qcCarriers(j: unknown): QcCarrier[] {
  const content = (j as { content?: unknown })?.content;
  const arr = Array.isArray(content) ? content : content ? [content] : [];
  return arr
    .map((x) => (x as { carrier?: QcCarrier }).carrier ?? (x as QcCarrier))
    .filter(Boolean);
}
export async function qcByDot(dot: string) {
  return qcCarriers(await qc(`/${encodeURIComponent(dot)}`))[0] ?? null;
}
export async function qcByMc(mc: string) {
  return qcCarriers(await qc(`/docket-number/${encodeURIComponent(mc)}`));
}
export async function qcByName(name: string) {
  return qcCarriers(await qc(`/name/${encodeURIComponent(name)}`));
}
export async function allowedToOperate(dot: string): Promise<boolean | null> {
  const c = await qcByDot(dot);
  return c?.allowedToOperate ? c.allowedToOperate === "Y" : null;
}
export function mapQcCarrier(c: QcCarrier): MappedCarrier {
  return {
    company: (c.legalName || c.dbaName || "Unknown").trim(),
    ownerName: null,
    phone: null,
    phone2: null,
    email: null,
    state: normState(c.phyState),
    city: c.phyCity ? title(c.phyCity) : null,
    zip: c.phyZipcode ?? null,
    dotNumber: normId(c.dotNumber),
    mcNumber: null,
    trucks: c.totalPowerUnits ?? null,
    equipment: [],
    cargo: [],
    authorityStatus:
      c.allowedToOperate === "Y"
        ? "active"
        : c.allowedToOperate === "N"
          ? "inactive"
          : null,
    authorityDate: null,
    source: "fmcsa",
    allowedToOperate: c.allowedToOperate ? c.allowedToOperate === "Y" : null,
  };
}

// ---- segment-aware SoQL (docs/LEAD_BRIEF.md) ----
export const SEGMENT3_WHERE =
  "docket1prefix='MC' AND docket1 between '1300000' and '1499999' AND status_code='A' AND carrier_operation='A' AND docket1_status_code='A' AND hm_ind='N' AND mcs150_mileage_year in ('2025','2026') AND email_address IS NOT NULL AND phone IS NOT NULL AND power_units in ('1','2','3','4','5')";
const inList = (a: (string | number)[]) =>
  a.map((x) => soqlStr(String(x))).join(",");
const COMMON_NEW =
  "docket1prefix='MC' AND status_code='A' AND carrier_operation='A' AND docket1_status_code='A' AND hm_ind='N' AND email_address IS NOT NULL AND phone IS NOT NULL AND classdef like '%AUTHORIZED FOR HIRE%'";

/** WHERE for segment 1/2/3/4. add_date is text YYYYMMDD so ranges compare as text. docket1 is text: re-check MC numerically after pulling. */
export function segmentWhere(
  segment: 1 | 2 | 3 | 4,
  states: string[] = [],
): string {
  let w: string;
  if (segment === 1)
    w = `${COMMON_NEW} AND add_date >= ${soqlStr(monthsAgo(6))} AND power_units in (${inList([1, 2, 3])}) AND docket1 between '1750000' and '9999999'`;
  else if (segment === 2)
    w = `${COMMON_NEW} AND add_date >= ${soqlStr(monthsAgo(18))} AND add_date < ${soqlStr(monthsAgo(6))} AND power_units in (${inList([1, 2, 3])}) AND docket1 between '1700000' and '1850000'`;
  else if (segment === 3) w = SEGMENT3_WHERE;
  else
    w = `${COMMON_NEW} AND power_units in (${inList([5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15])}) AND (crgo_genfreight='X' OR crgo_coldfood='X' OR crgo_produce='X' OR crgo_meat='X')`;
  const st = states.map((x) => normState(x)).filter((x): x is string => !!x);
  if (st.length) w += ` AND phy_state in(${inList(st)})`;
  return w;
}

/** Pull up to 5,000 rows per page; more pages only while `wantMore(rowsSoFar)` says so. 429 -> CensusRateLimitError. */
export async function fetchSegmentRows(
  segment: 1 | 2 | 3 | 4,
  opts: {
    states?: string[];
    maxPages?: number;
    wantMore?: (rows: CensusRow[]) => boolean;
  } = {},
): Promise<CensusRow[]> {
  const out: CensusRow[] = [];
  const maxPages = opts.maxPages ?? 3;
  for (let page = 0; page < maxPages; page++) {
    const rows = await socrata({
      $select: FIELDS.join(","),
      $where: segmentWhere(segment, opts.states),
      $order:
        segment === 3
          ? "mcs150_mileage_year DESC, dot_number DESC"
          : "add_date DESC, dot_number DESC",
      $limit: "5000",
      $offset: String(page * 5000),
    });
    out.push(...rows);
    if (rows.length < 5000) break;
    if (page + 1 < maxPages && opts.wantMore && !opts.wantMore(out)) break;
  }
  return out;
}
