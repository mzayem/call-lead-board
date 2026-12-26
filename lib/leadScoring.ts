// Pure lead-finding logic from docs/LEAD_BRIEF.md: segments, must-pass filters, score, priority, opener, talking point.
import { STATE_NAMES, STATE_TZ } from "./constants";

export interface Officer {
  name: string;
  title?: string | null;
}

/** Normalised carrier candidate (census row, optionally enriched by Motus). */
export interface Cand {
  dot: string | null;
  mc: string | null;
  legalName: string;
  dbaName?: string | null;
  officers: Officer[];
  email: string | null;
  phone: string | null;
  phone2?: string | null;
  street?: string | null;
  city: string | null;
  state: string | null;
  zip?: string | null;
  country?: string | null;
  trucks: number | null;
  drivers?: number | null;
  miles?: number | null;
  milesYear?: number | null;
  hazmat?: boolean;
  cargoKeys: string[]; // crgo_* columns flagged "X"
  cargoOther?: string | null;
  addDate?: string | null; // YYYYMMDD (census add_date)
  mcSince?: string | null; // ISO date from Motus insurance filing
  mcs150Date?: string | null; // YYYYMMDD
  classdef?: string | null;
  dotActive?: boolean;
  interstate?: boolean | null;
  mcActive?: boolean | null; // census docket1_status_code or Motus
  outOfService?: boolean | null;
  crashRate?: number | null;
  crashes?: number | null;
  fatalCrashes?: number | null;
  oosRate?: number | null; // percent
  inspections?: number | null; // unknown (null) in census; set when enriched
  safetyRating?: string | null;
  propertyAuthority?: boolean | null;
  motus?: "verified" | "unverified" | "off";
}

// ---- cargo ----
type CargoInfo = { word: string; equip: string; std: boolean };
export const CARGO_INFO: Record<string, CargoInfo> = {
  crgo_genfreight: { word: "general freight", equip: "dry_van", std: true },
  crgo_beverages: { word: "beverages", equip: "dry_van", std: true },
  crgo_paperprod: { word: "paper products", equip: "dry_van", std: true },
  crgo_usmail: { word: "mail", equip: "dry_van", std: true },
  crgo_farmsupp: { word: "farm supplies", equip: "dry_van", std: true },
  crgo_produce: { word: "produce", equip: "reefer", std: true },
  crgo_coldfood: { word: "refrigerated food", equip: "reefer", std: true },
  crgo_meat: { word: "refrigerated food", equip: "reefer", std: true },
  crgo_metalsheet: { word: "steel", equip: "flatbed", std: true },
  crgo_logpole: { word: "lumber", equip: "flatbed", std: true },
  crgo_bldgmat: { word: "building materials", equip: "flatbed", std: true },
  crgo_construct: { word: "building materials", equip: "flatbed", std: true },
  crgo_machlrg: { word: "machinery", equip: "flatbed", std: true },
  crgo_motoveh: { word: "cars", equip: "car_hauler", std: true },
  crgo_grainfeed: { word: "grain and hay", equip: "dry_bulk", std: true },
  crgo_livestock: { word: "livestock", equip: "dry_bulk", std: true },
  crgo_intermodal: { word: "containers", equip: "other", std: true },
};
/** Flags that mean "skip" or "special only". */
export const CARGO_BAD = ["crgo_household", "crgo_passengers"];
export const CARGO_SPECIAL = [
  "crgo_liqgas",
  "crgo_chem",
  "crgo_garbage",
  "crgo_drybulk",
  "crgo_coalcoke",
  "crgo_oilfield",
  "crgo_utility",
  "crgo_mobilehome",
  "crgo_waterwell",
  "crgo_drivetow",
  "crgo_cargoothr",
];
export const CARGO_FLAG_COLUMNS = [
  ...Object.keys(CARGO_INFO),
  ...CARGO_BAD,
  ...CARGO_SPECIAL,
];

const WORD_ORDER = [
  "general freight",
  "produce",
  "refrigerated food",
  "lumber",
  "steel",
  "machinery",
  "building materials",
  "cars",
  "grain and hay",
  "containers",
  "livestock",
  "beverages",
  "paper products",
  "farm supplies",
  "mail",
];

export function cargoWords(c: Pick<Cand, "cargoKeys">, max = 3): string[] {
  const set = new Set<string>();
  for (const k of c.cargoKeys) if (CARGO_INFO[k]) set.add(CARGO_INFO[k].word);
  return [...set]
    .sort((a, b) => WORD_ORDER.indexOf(a) - WORD_ORDER.indexOf(b))
    .slice(0, max);
}
const joinWords = (w: string[]) =>
  w.length <= 1
    ? (w[0] ?? "freight")
    : w.length === 2
      ? `${w[0]} and ${w[1]}`
      : `${w.slice(0, -1).join(", ")} and ${w[w.length - 1]}`;

/** Equipment codes (lib/constants.ts EQUIPMENT) from cargo flags. */
export function equipmentFromCargo(keys: string[]): string[] {
  const s = new Set<string>();
  for (const k of keys) {
    const e = CARGO_INFO[k]?.equip;
    if (e && e !== "other") s.add(e);
  }
  return [...s];
}
const LABEL_TO_EQUIP: Record<string, string> = {
  "dry van": "dry_van",
  reefer: "reefer",
  flatbed: "flatbed",
  "car hauler": "car_hauler",
  hopper: "dry_bulk",
  "hopper/livestock": "dry_bulk",
  livestock: "dry_bulk",
  container: "other",
};
export function equipmentFromLabel(label: string): string {
  return LABEL_TO_EQUIP[label.trim().toLowerCase()] ?? "other";
}
/** The single equipment type used for questions and mix balancing. */
export function primaryEquipment(c: Pick<Cand, "cargoKeys">): string {
  const eq = equipmentFromCargo(c.cargoKeys);
  if (eq.length === 1 && eq[0] === "car_hauler") return "car_hauler";
  if (eq.includes("flatbed")) return "flatbed";
  if (eq.includes("reefer")) return "reefer";
  if (eq.includes("dry_van")) return "dry_van";
  if (eq.includes("car_hauler")) return "car_hauler";
  if (eq.includes("dry_bulk")) return "dry_bulk";
  return "other";
}
const hasStdCargo = (c: Cand) => c.cargoKeys.some((k) => CARGO_INFO[k]?.std);

// ---- dates ----
const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];
const MONTHS_FULL = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
export function parseYmd(s?: string | null): Date | null {
  const m = /^(\d{4})-?(\d{2})-?(\d{2})/.exec(String(s ?? "").trim());
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return isNaN(+d) ? null : d;
}
export function monthsSince(d: Date, now = new Date()): number {
  let m =
    (now.getUTCFullYear() - d.getUTCFullYear()) * 12 +
    now.getUTCMonth() -
    d.getUTCMonth();
  if (now.getUTCDate() < d.getUTCDate()) m--;
  return Math.max(0, m);
}
/** Date the MC started: Motus insurance date when the carrier is new, otherwise the census add_date. */
export function mcSinceDate(c: Cand): Date | null {
  const add = parseYmd(c.addDate);
  const ins = c.mcSince ? new Date(c.mcSince) : null;
  const insOk = ins && !isNaN(+ins) ? ins : null;
  if (insOk && (!add || monthsSince(add) <= 24)) return insOk;
  return add ?? insOk;
}
export function authoritySince(
  d: Date | null,
  now = new Date(),
): string | null {
  if (!d) return null;
  const m = monthsSince(d, now);
  const age = m >= 24 ? `${Math.floor(m / 12)} yr` : `${m} mo`;
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()} (${age})`;
}
export const mcAgeMonths = (c: Cand) => {
  const d = mcSinceDate(c);
  return d ? monthsSince(d) : null;
};

// ---- derived numbers ----
const mcNum = (c: Cand) => {
  const n = parseInt(String(c.mc ?? ""), 10);
  return isFinite(n) ? n : null;
};
const trucksN = (c: Cand) => c.trucks ?? 0;
export const milesPerTruck = (c: Cand) =>
  c.miles && c.miles > 0 && trucksN(c) > 0 ? c.miles / trucksN(c) : null;
const hasMiles = (c: Cand) => !!c.miles && c.miles > 0;
const fmtN = (n: number) => Math.round(n).toLocaleString("en-US");
const NUM_WORDS = [
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
];
const trucksWord = (n: number) =>
  `${NUM_WORDS[n] ?? n} truck${n === 1 ? "" : "s"}`;
const title = (s: string) =>
  s.toLowerCase().replace(/\b([a-z])/g, (ch) => ch.toUpperCase());
const upper = (s: string) => s.trim().toUpperCase();

export function crashFlag(c: Cand): boolean {
  return (
    (c.crashes ?? 0) > 0 || (c.fatalCrashes ?? 0) > 0 || (c.crashRate ?? 0) > 0
  );
}
export function oosFlag(c: Cand): boolean {
  return (c.oosRate ?? 0) >= 34 && (c.inspections ?? 0) >= 2;
}
const safetyClean = (c: Cand) =>
  !crashFlag(c) && !oosFlag(c) && c.safetyRating?.toUpperCase() !== "U";

// ---- segments ----
export type Segment = 1 | 2 | 3 | 4;

export function classifySegment(c: Cand): Segment | null {
  const t = trucksN(c);
  if (t > 5) return 4;
  const age = mcAgeMonths(c);
  const mn = mcNum(c);
  if (age != null && age <= 6) return 1;
  if (age != null && age <= 18) return 2;
  if (mn != null && mn >= 1300000 && mn <= 1499999) return 3;
  if (age != null && age >= 36 && age <= 60) return 3;
  return null;
}

const EMAIL_BAD =
  /(dispatch|filing|permit|compliance|insur|accounting|bookkeep|ifta|tax|cpa|mcauthority|authority|registration|consult)/i;
export const isServiceEmail = (email: string | null | undefined) =>
  !!email && EMAIL_BAD.test(email);

export interface FilterResult {
  ok: boolean;
  reason?: string;
}
const fail = (reason: string): FilterResult => ({ ok: false, reason });

export function passesFilters(
  c: Cand,
  opts: { segment?: Segment | null } = {},
): FilterResult {
  const seg = opts.segment ?? classifySegment(c);
  if (!seg) return fail("no segment");
  if (c.dotActive === false) return fail("USDOT not active");
  if (c.outOfService) return fail("out of service");
  if (c.classdef && !/AUTHORIZED FOR HIRE/i.test(c.classdef))
    return fail("not authorized for hire");
  if (c.interstate === false) return fail("not interstate");
  if (c.propertyAuthority === false) return fail("no property authority");
  if (c.hazmat) return fail("hazmat");
  if (c.cargoKeys.some((k) => CARGO_BAD.includes(k)))
    return fail("household goods / passengers");
  if (!hasStdCargo(c)) return fail("no dispatchable cargo");
  const mn = mcNum(c);
  if (mn == null) return fail("no MC");
  if (c.mcActive === false) return fail("MC not active");
  // New registrations carry 8-digit docket numbers, so segments 1 and 4 allow up to 99999999.
  const range: Record<Segment, [number, number]> = {
    1: [1750000, 99999999],
    2: [1700000, 1850000],
    3: [1300000, 1499999],
    4: [1, 99999999],
  };
  if (mn < range[seg][0] || mn > range[seg][1])
    return fail("MC outside segment range");
  const t = trucksN(c);
  if (seg === 4 ? t < 5 || t > 15 : t < 1 || t > 5)
    return fail("power units out of range");
  if (!c.phone) return fail("no phone");
  if (!c.email) return fail("no email");
  if (isServiceEmail(c.email)) return fail("service-company email");
  if (!c.officers.some((o) => o.name.trim())) return fail("no officer");
  const country = (c.country ?? "US").toUpperCase();
  if (
    (country && country !== "US" && country !== "USA") ||
    !c.state ||
    !STATE_NAMES[c.state]
  )
    return fail("non-US address");
  if ((c.fatalCrashes ?? 0) > 0) return fail("fatal crash");
  if (seg === 3) {
    if (!c.milesYear || (c.milesYear !== 2025 && c.milesYear !== 2026))
      return fail("no recent mileage");
    const mpt = milesPerTruck(c);
    if (mpt == null || mpt < 5000 || mpt >= 60000)
      return fail("mileage per truck out of range");
  }
  return { ok: true };
}

// ---- score ----
const contactPts = (c: Cand) =>
  c.phone && c.email && c.officers.length ? 10 : 0;
const trucksPts2 = (t: number) => (t <= 2 ? 25 : t === 3 ? 20 : 12);

function activityPts(c: Cand): number {
  const mpt = milesPerTruck(c);
  if (mpt != null && mpt >= 80000) return 8;
  const insp = c.inspections;
  if (insp != null) {
    if (insp >= 6) return 10;
    if (insp >= 1) return 20;
    return hasMiles(c) ? 16 : 12;
  }
  return hasMiles(c) ? 16 : 12;
}

export function score(c: Cand, segment: Segment): number {
  const t = trucksN(c);
  const age = mcAgeMonths(c) ?? 99;
  const clean = safetyClean(c);
  const std = hasStdCargo(c);
  const mpt = milesPerTruck(c);
  let s = 0;
  if (segment === 2) {
    s +=
      trucksPts2(t) +
      (age <= 12 ? 20 : age <= 18 ? 15 : 0) +
      activityPts(c) +
      (clean ? 15 : 5) +
      (std ? 10 : 5) +
      contactPts(c);
  } else if (segment === 3) {
    s += t === 1 ? 20 : t <= 3 ? 25 : t === 4 ? 20 : 18;
    s +=
      mpt == null
        ? 0
        : mpt >= 45000
          ? 15
          : mpt >= 20000
            ? 25
            : mpt >= 10000
              ? 18
              : mpt >= 5000
                ? 12
                : 0;
    s += c.milesYear === 2026 ? 10 : c.milesYear === 2025 ? 7 : 0;
    s += clean ? 15 : 5;
    const eq = primaryEquipment(c);
    s += eq === "dry_van" || eq === "reefer" || eq === "flatbed" ? 15 : 8;
    s += contactPts(c);
  } else if (segment === 1) {
    s += t === 1 ? 20 : t === 2 ? 14 : 8;
    s += age <= 3 ? 15 : age <= 6 ? 10 : 5;
    const insp = c.inspections ?? 0;
    s += !hasMiles(c) && insp === 0 ? 20 : insp >= 6 ? 8 : 15;
    const upd = parseYmd(c.mcs150Date);
    s += upd && monthsSince(upd) <= 3 ? 10 : 5;
    s += clean ? 15 : 5;
    s += std ? 10 : 5;
    s += contactPts(c);
  } else {
    // larger fleets: always rank below segments 1-3
    let raw = 40 + contactPts(c) + (clean ? 15 : 5);
    const eq = primaryEquipment(c);
    raw += eq === "reefer" || eq === "dry_van" ? 15 : 8;
    raw += mpt != null && mpt < 45000 ? 20 : 0;
    s = Math.round(raw * 0.6);
  }
  return Math.max(0, Math.min(100, Math.round(s)));
}

// ---- priority ----
export type Priority = "P1" | "P2" | "P3";

/** Mutates and returns rows: segment 2 by thresholds, segments 1/3/4 by rank within their segment (30/40/30). */
export function assignPriority<
  T extends {
    segment: number | null;
    score: number | null;
    priority?: string | null;
  },
>(rows: T[]): T[] {
  const bySeg = new Map<number, T[]>();
  for (const r of rows) {
    if (r.segment === 2) {
      const s = r.score ?? 0;
      r.priority = s >= 96 ? "P1" : s >= 92 ? "P2" : "P3";
    } else if (r.segment != null) {
      const a = bySeg.get(r.segment) ?? [];
      a.push(r);
      bySeg.set(r.segment, a);
    } else r.priority = "P3";
  }
  for (const [seg, list] of bySeg) {
    if (seg === 4) {
      list.forEach((r) => (r.priority = "P3"));
      continue;
    }
    list.sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
    const n = list.length;
    const p1 = Math.ceil(n * 0.3),
      p2 = p1 + Math.round(n * 0.4);
    list.forEach((r, i) => (r.priority = i < p1 ? "P1" : i < p2 ? "P2" : "P3"));
  }
  return rows;
}

// ---- lead type / hauling / watch-outs ----
export function leadType(c: Cand, segment: Segment): string {
  const miles = hasMiles(c);
  const insp = c.inspections ?? 0;
  const age = mcAgeMonths(c) ?? 0;
  const none = !miles && insp === 0;
  if (segment === 1)
    return none
      ? age <= 2
        ? "New carrier - just started"
        : "New authority - needs first loads"
      : "Small carrier - started hauling";
  if (segment === 2) {
    if (none) return "New in field - authority active, not hauling yet";
    const mpt = milesPerTruck(c);
    if (insp >= 4 || (mpt != null && mpt >= 45000))
      return "Small carrier - running";
    if (insp > 0 && insp <= 2)
      return "New in field - running light, needs loads";
    return mpt != null && mpt < 25000
      ? "New in field - running light, needs loads"
      : "New in field - started, needs steady loads";
  }
  if (segment === 3) return "Established small carrier - underused trucks";
  return "Larger fleet - may already have a dispatcher";
}

export function haulingText(c: Cand, segment: Segment): string {
  const mpt = milesPerTruck(c);
  const insp = c.inspections ?? 0;
  const yr = c.milesYear && c.milesYear > 2000 ? c.milesYear : null;
  if (mpt != null) {
    const m = `~${fmtN(Math.round(mpt / 1000) * 1000)} mi/truck${yr ? ` in ${yr}` : ""}`;
    if (segment === 3) return `Underused (${m})`;
    return mpt >= 45000 ? `Running steadily (${m})` : `Running light (${m})`;
  }
  if (insp > 0)
    return `Running light (${insp} inspection${insp === 1 ? "" : "s"})`;
  return "Not hauling yet";
}

export function milesReportedText(c: Cand): string | null {
  if (!hasMiles(c)) return null;
  return `${fmtN(c.miles!)}${c.milesYear && c.milesYear > 2000 ? ` (${c.milesYear})` : ""}`;
}

export function watchOuts(c: Cand): string | null {
  const w: string[] = [];
  if ((c.fatalCrashes ?? 0) > 0) w.push("fatal crash on record");
  else if ((c.crashes ?? 0) > 0)
    w.push(`${c.crashes} crash${c.crashes === 1 ? "" : "es"} on record`);
  else if ((c.crashRate ?? 0) > 0) w.push("recordable crash rate on file");
  if (oosFlag(c))
    w.push(
      `OOS rate ${Math.round(c.oosRate!)}% on ${c.inspections} inspections`,
    );
  if (c.safetyRating?.toUpperCase() === "U")
    w.push("unsatisfactory safety rating");
  const mpt = milesPerTruck(c);
  if (mpt != null && mpt < 15000) w.push("may be part-time");
  if (trucksN(c) >= 4 && trucksN(c) <= 5)
    w.push("may already use a dispatcher");
  if (trucksN(c) > 5) w.push("larger fleet, likely has a dispatcher");
  if (c.motus === "unverified") w.push("MC status not verified in Motus");
  return w.length ? w.join("; ") : null;
}

export function ownerText(c: Cand): string | null {
  const o = c.officers
    .filter((x) => x.name.trim())
    .map((x) => `${upper(x.name)}${x.title ? ` (${upper(x.title)})` : ""}`);
  return o.length ? o.join("; ") : null;
}
export function companyText(c: Cand): string {
  const legal = upper(c.legalName || c.dbaName || "UNKNOWN");
  const dba = c.dbaName ? upper(c.dbaName) : "";
  return dba && dba !== legal ? `${legal} (${dba})` : legal;
}
export function addressText(c: Cand): string | null {
  const parts = [c.street && upper(c.street), c.city && upper(c.city)]
    .filter(Boolean)
    .join(" ");
  const tail = [c.state, c.zip].filter(Boolean).join(" ");
  const out = [parts, tail].filter(Boolean).join(", ");
  return out || null;
}

// ---- call window ----
export type TzZone =
  | "Eastern"
  | "Central"
  | "Mountain"
  | "Arizona"
  | "Pacific"
  | "Alaska"
  | "Hawaii";
const CITY_RULES: { state: string; zone: TzZone; cities: string[] }[] = [
  {
    state: "TX",
    zone: "Mountain",
    cities: [
      "el paso",
      "horizon city",
      "socorro",
      "san elizario",
      "anthony",
      "canutillo",
      "clint",
      "fabens",
      "van horn",
      "sierra blanca",
    ],
  },
  {
    state: "FL",
    zone: "Central",
    cities: [
      "pensacola",
      "panama city",
      "panama city beach",
      "destin",
      "fort walton beach",
      "crestview",
      "navarre",
      "niceville",
      "milton",
      "marianna",
      "chipley",
      "bonifay",
      "defuniak springs",
      "mary esther",
      "gulf breeze",
      "shalimar",
      "santa rosa beach",
      "cantonment",
      "pace",
      "century",
      "lynn haven",
      "callaway",
      "port st joe",
      "freeport",
      "perdido key",
      "molino",
      "jay",
      "laurel hill",
      "wewahitchka",
      "graceville",
      "cottondale",
      "sneads",
      "blountstown",
      "bristol",
      "mcdavid",
      "baker",
      "holt",
      "valparaiso",
      "eglin afb",
      "hurlburt field",
      "tyndall afb",
      "cinco bayou",
      "southport",
      "youngstown",
      "parker",
      "springfield",
      "mexico beach",
      "inlet beach",
      "rosemary beach",
      "miramar beach",
    ],
  },
  {
    state: "IN",
    zone: "Central",
    cities: [
      "gary",
      "hammond",
      "valparaiso",
      "portage",
      "michigan city",
      "la porte",
      "laporte",
      "merrillville",
      "crown point",
      "east chicago",
      "munster",
      "highland",
      "griffith",
      "hobart",
      "lake station",
      "chesterton",
      "dyer",
      "schererville",
      "st john",
      "lowell",
      "cedar lake",
      "whiting",
      "porter",
      "kouts",
      "demotte",
      "rensselaer",
      "knox",
      "winamac",
      "evansville",
      "newburgh",
      "mount vernon",
      "boonville",
      "princeton",
      "vincennes",
      "washington",
      "jasper",
      "tell city",
      "rockport",
      "chandler",
      "haubstadt",
      "poseyville",
      "cannelton",
      "lynnville",
      "fort branch",
      "oakland city",
      "mt vernon",
      "grandview",
      "santa claus",
    ],
  },
  {
    state: "KY",
    zone: "Central",
    cities: [
      "paducah",
      "bowling green",
      "owensboro",
      "hopkinsville",
      "madisonville",
      "murray",
      "mayfield",
      "henderson",
      "fulton",
      "princeton",
      "morganfield",
      "russellville",
      "franklin",
      "glasgow",
      "elkton",
      "central city",
      "greenville",
      "providence",
      "dawson springs",
      "marion",
      "benton",
      "calvert city",
      "wickliffe",
      "clinton",
      "hickman",
      "cadiz",
      "eddyville",
      "kuttawa",
      "smithland",
      "salem",
      "sturgis",
      "uniontown",
      "sebree",
      "calhoun",
      "hartford",
      "beaver dam",
      "leitchfield",
      "horse cave",
      "cave city",
      "scottsville",
      "bardstown",
    ],
  },
  {
    state: "TN",
    zone: "Eastern",
    cities: [
      "knoxville",
      "chattanooga",
      "johnson city",
      "kingsport",
      "bristol",
      "morristown",
      "oak ridge",
      "maryville",
      "cleveland",
      "greeneville",
      "sevierville",
      "pigeon forge",
      "gatlinburg",
      "athens",
      "lenoir city",
      "alcoa",
      "elizabethton",
      "jefferson city",
      "newport",
      "rockwood",
      "harriman",
      "sweetwater",
      "dayton",
      "loudon",
      "clinton",
      "farragut",
      "powell",
      "seymour",
      "ooltewah",
      "collegedale",
      "soddy daisy",
      "signal mountain",
      "red bank",
      "east ridge",
      "hixson",
      "lafollette",
      "jacksboro",
      "tellico plains",
      "madisonville",
      "etowah",
      "englewood",
      "niota",
      "mosheim",
      "rogersville",
      "church hill",
      "mount carmel",
      "jonesborough",
      "erwin",
      "unicoi",
      "piney flats",
      "blountville",
      "rutledge",
      "dandridge",
      "kodak",
      "friendsville",
      "townsend",
    ],
  },
  {
    state: "ID",
    zone: "Pacific",
    cities: [
      "coeur d alene",
      "coeur d'alene",
      "post falls",
      "sandpoint",
      "lewiston",
      "moscow",
      "rathdrum",
      "hayden",
      "bonners ferry",
      "kellogg",
      "wallace",
      "orofino",
      "priest river",
      "st maries",
      "saint maries",
      "sagle",
      "ponderay",
      "spirit lake",
      "athol",
      "harrison",
      "plummer",
      "kamiah",
      "grangeville",
      "cottonwood",
      "kooskia",
      "osburn",
      "pinehurst",
      "smelterville",
      "dalton gardens",
      "worley",
      "potlatch",
      "genesee",
      "troy",
      "deary",
      "juliaetta",
      "kendrick",
      "culdesac",
      "nezperce",
      "lapwai",
      "peck",
      "weippe",
      "pierce",
      "elk river",
      "clarkia",
    ],
  },
  {
    state: "OR",
    zone: "Mountain",
    cities: [
      "ontario",
      "nyssa",
      "vale",
      "adrian",
      "jordan valley",
      "harper",
      "juntura",
      "arock",
    ],
  },
];

const ZONE_CODE: Record<TzZone, string> = {
  Eastern: "EST",
  Central: "CST",
  Mountain: "MST",
  Arizona: "MST",
  Pacific: "PST",
  Alaska: "AKST",
  Hawaii: "HST",
};
const TZ_TO_ZONE: Record<string, TzZone> = {
  EST: "Eastern",
  CST: "Central",
  MST: "Mountain",
  PST: "Pacific",
  AKST: "Alaska",
  HST: "Hawaii",
};
// Pakistan-time windows in winter (standard time)
const WINTER: Record<TzZone, [number, number]> = {
  Eastern: [19, 3],
  Central: [20, 4],
  Mountain: [21, 5],
  Arizona: [21, 5],
  Pacific: [22, 6],
  Alaska: [23, 7],
  Hawaii: [0, 8],
};

export function zoneFor(
  state: string | null,
  city: string | null,
  tz?: string | null,
): TzZone | null {
  const st = (state ?? "").toUpperCase();
  const cty = (city ?? "")
    .toLowerCase()
    .replace(/\./g, "")
    .replace(/^saint /, "st ")
    .trim();
  if (st === "AZ") return "Arizona";
  for (const r of CITY_RULES)
    if (
      r.state === st &&
      r.cities.some((x) => x === cty || x.replace(/^saint /, "st ") === cty)
    )
      return r.zone;
  if (st && STATE_TZ[st]) return TZ_TO_ZONE[STATE_TZ[st]] ?? null;
  if (tz) return TZ_TO_ZONE[tz.toUpperCase()] ?? null;
  return null;
}
export function isUsDst(d = new Date()): boolean {
  const y = d.getUTCFullYear();
  const nth = (month: number, weekday: number, n: number) => {
    const f = new Date(Date.UTC(y, month, 1));
    return 1 + ((weekday - f.getUTCDay() + 7) % 7) + (n - 1) * 7;
  };
  const start = Date.UTC(y, 2, nth(2, 0, 2), 7); // second Sunday of March, ~2am local
  const end = Date.UTC(y, 10, nth(10, 0, 1), 6); // first Sunday of November
  return +d >= start && +d < end;
}
const hr = (h: number) => {
  const x = ((h % 24) + 24) % 24;
  const ap = x >= 12 ? "PM" : "AM";
  const h12 = x % 12 === 0 ? 12 : x % 12;
  return `${h12}${ap}`;
};

/** Call window in Pakistan time, e.g. "7PM-3AM PKT (Eastern)". dst defaults to today's US DST state. */
export function callWindow(
  state: string | null,
  city: string | null,
  tz?: string | null,
  dst: boolean = isUsDst(),
): { zone: TzZone; code: string; window: string; text: string } | null {
  const zone = zoneFor(state, city, tz);
  if (!zone) return null;
  const [a, b] = WINTER[zone];
  const shift = dst && zone !== "Arizona" && zone !== "Hawaii" ? -1 : 0;
  const window = `${hr(a + shift)}-${hr(b + shift)}`;
  return {
    zone,
    code: ZONE_CODE[zone],
    window,
    text: `${window} PKT (${zone})`,
  };
}
/** String form for UI: "7PM-3AM PKT (Eastern)" or "" when unknown. */
export function callWindowPK(
  state: string | null,
  city: string | null,
  tz?: string | null,
  dst: boolean = isUsDst(),
): string {
  return callWindow(state, city, tz, dst)?.text ?? "";
}

// ---- opener & talking point ----
function firstName(c: Cand): string {
  for (const o of c.officers) {
    const parts = o.name
      .trim()
      .split(/\s+/)
      .filter((p) => p.replace(/\./g, "").length > 1);
    if (parts.length) return title(parts[0]);
  }
  return "there";
}
const SUFFIX =
  /\b(l\.?l\.?c\.?|inc\.?|incorporated|corp\.?|corporation|co\.?|ltd\.?|llp|l\.?p\.?|pllc)\b\.?,?/gi;
export function spokenCompany(c: Cand): string {
  const legal = upper(c.legalName || "");
  const dba = c.dbaName ? upper(c.dbaName) : "";
  const base = dba || legal;
  const norm = (s: string) =>
    s
      .replace(SUFFIX, " ")
      .replace(/[^A-Z ]/g, " ")
      .split(/\s+/)
      .filter(Boolean);
  const ownerTokens = new Set(
    c.officers.flatMap((o) =>
      o.name
        .toUpperCase()
        .replace(/[^A-Z ]/g, " ")
        .split(/\s+/)
        .filter((t) => t.length > 1),
    ),
  );
  const toks = norm(base);
  if (
    !dba &&
    toks.length &&
    toks.every((t) => ownerTokens.has(t) || t.length === 1)
  )
    return "your company";
  const clean = base
    .replace(SUFFIX, " ")
    .replace(/[\s,]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return clean
    ? title(clean)
        .replace(/\b(Llc|Inc)\b/g, "")
        .trim()
    : "your company";
}

function sinceFact(c: Cand, segment: Segment): string {
  const d = mcSinceDate(c);
  if (segment === 1 || segment === 2) {
    if (!d) return "you recently got your authority";
    const m = MONTHS_FULL[d.getUTCMonth()];
    return `you've had your MC since ${monthsSince(d) >= 11 ? `${m} ${d.getUTCFullYear()}` : m}`;
  }
  const add = parseYmd(c.addDate) ?? d;
  return add
    ? `you've been in business since ${add.getUTCFullYear()}`
    : "you've been in business a few years";
}
function activityFact(c: Cand, segment: Segment): string {
  const insp = c.inspections;
  const clean = safetyClean(c);
  if (segment === 3 && hasMiles(c)) {
    return `You reported about ${fmtN(c.miles!)} miles for ${c.milesYear} across ${trucksWord(trucksN(c))}, and a truck running full-time usually does around 100,000 a year.`;
  }
  if (insp != null && insp > 0) {
    const n = `${insp} roadside inspection${insp === 1 ? "" : "s"}`;
    const tail = clean ? " with a clean record, which brokers like to see" : "";
    return hasMiles(c)
      ? `You've put about ${fmtN(c.miles!)} miles on and had ${n}${tail}.`
      : `You've had ${n}${tail}.`;
  }
  if (hasMiles(c))
    return `You've put about ${fmtN(c.miles!)} miles on${clean ? ", with a clean record, which brokers like to see" : ""}.`;
  return "I don't see any roadside inspections yet.";
}

export function closingQuestion(c: Cand, segment: Segment): string {
  const eq = primaryEquipment(c);
  const eqs = equipmentFromCargo(c.cargoKeys);
  const city = c.city ? title(c.city) : "your area";
  const mpt = milesPerTruck(c);
  const notHauling = !hasMiles(c) && (c.inspections ?? 0) === 0;
  if (c.state === "FL" && eq !== "reefer")
    return "Getting a good rate out of Florida is tough. How are you handling your outbound loads right now?";
  if (eqs.length === 1 && eqs[0] === "car_hauler")
    return "Are you mostly running auction and dealer cars off the load boards, or do you have regular customers?";
  if (trucksN(c) >= 2)
    return "Are both trucks staying loaded every week, or is one sitting more than you'd like?";
  if (eq === "reefer")
    return `Are you finding steady reefer loads around ${city}, or is the truck sitting between loads?`;
  if (eq === "flatbed")
    return "Are you finding enough flatbed loads close to home, or deadheading a lot to get them?";
  if (notHauling)
    return "Have you been able to get set up with brokers yet, or is that where you're getting stuck?";
  if ((mpt != null && mpt >= 45000) || (c.inspections ?? 0) >= 6)
    return "Are you happy with the rates you're getting, or do you think you could be doing better per mile?";
  return segment === 3
    ? "Is that by choice, or have loads just been hard to keep steady?"
    : "How many loads a week are you getting right now, and is it enough to keep the truck busy?";
}
/** Question used inside the talking-point/closing slot (same rules). */
export const buildClosingQuestion = closingQuestion;

export function buildOpener(c: Cand, segment: Segment): string {
  const place = [c.city && title(c.city), c.state].filter(Boolean).join(", ");
  const words = joinWords(cargoWords(c));
  const t = Math.max(1, trucksN(c));
  return `Great, ${firstName(c)}! This is Zayem from Techstersol Logistics. Quick one, I'm not selling anything today: we help truckers find good-paying loads, the kind that never get posted on the boards. I was looking at ${spokenCompany(c)}: I see you're running ${trucksWord(t)}${place ? ` out of ${place}` : ""}, hauling ${words}, and ${sinceFact(c, segment)}. ${activityFact(c, segment)} ${closingQuestion(c, segment)}`;
}

export function buildTalkingPoint(c: Cand, segment: Segment): string {
  const t = Math.max(1, trucksN(c));
  const who =
    spokenCompany(c) === "your company" ? "This carrier" : spokenCompany(c);
  const since = authoritySince(mcSinceDate(c));
  const hauling = haulingText(c, segment).toLowerCase();
  if (segment === 1) {
    return `${who} is a new authority (MC since ${since ?? "recently"}) with ${trucksWord(t)}, ${hauling}. Pitch: first steady loads, broker setups, rate negotiation and paperwork so they can focus on driving.`;
  }
  if (segment === 2) {
    return `${who} is new in the field (MC since ${since ?? "recently"}) with ${trucksWord(t)}, ${hauling}. Pitch: steady loads at negotiated rates instead of posted rates, plus broker packets and invoicing.`;
  }
  if (segment === 3) {
    const mpt = milesPerTruck(c);
    return `${who} has been in business since ${parseYmd(c.addDate)?.getUTCFullYear() ?? "a few years back"} but ${mpt ? `only runs about ${fmtN(mpt)} miles per truck` : "runs light"} against ~100,000 for a full-time truck, so the ${t === 1 ? "truck is" : "trucks are"} likely sitting. Pitch: keep ${t === 1 ? "it" : "them"} loaded with better-paying freight and take the broker paperwork off their plate.`;
  }
  return `${who} runs ${trucksWord(t)} and may already have a dispatcher. Pitch: lighter-touch help with rate negotiation, backhauls and paperwork if they have gaps.`;
}

// ---- mix balancing ----
const BUCKET_TARGET = {
  dry: 0.4,
  reefer: 0.3,
  flat: 0.25,
  other: 0.05,
} as const;
type Bucket = keyof typeof BUCKET_TARGET;
const bucketOf = (c: Cand): Bucket => {
  const e = primaryEquipment(c);
  return e === "dry_van"
    ? "dry"
    : e === "reefer"
      ? "reefer"
      : e === "flatbed"
        ? "flat"
        : "other";
};

/** Pick up to `limit` rows (assumed sorted by score desc) targeting ~40/30/25/5 equipment mix and spreading across states. */
export function balanceMix<T extends { cand: Cand; score: number | null }>(
  rows: T[],
  limit: number,
): T[] {
  if (rows.length <= 1) return rows.slice(0, limit);
  const stateCap = Math.max(2, Math.ceil(limit * 0.12));
  const chosen = new Set<T>();
  const perState = new Map<string, number>();
  const take = (r: T) => {
    chosen.add(r);
    const s = r.cand.state ?? "?";
    perState.set(s, (perState.get(s) ?? 0) + 1);
  };
  const sorted = [...rows].sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  (Object.keys(BUCKET_TARGET) as Bucket[]).forEach((b) => {
    const want = Math.round(limit * BUCKET_TARGET[b]);
    let got = 0;
    for (const r of sorted) {
      if (got >= want) break;
      if (bucketOf(r.cand) !== b || chosen.has(r)) continue;
      if ((perState.get(r.cand.state ?? "?") ?? 0) >= stateCap) continue;
      take(r);
      got++;
    }
  });
  for (const r of sorted) {
    if (chosen.size >= limit) break;
    if (!chosen.has(r) && (perState.get(r.cand.state ?? "?") ?? 0) < stateCap)
      take(r);
  }
  for (const r of sorted) {
    if (chosen.size >= limit) break;
    if (!chosen.has(r)) take(r);
  }
  return sorted.filter((r) => chosen.has(r)).slice(0, limit);
}

export const timezoneCode = (
  state: string | null,
  city: string | null,
  tz?: string | null,
): string | null => {
  const z = zoneFor(state, city, tz);
  return z ? ZONE_CODE[z] : null;
};
