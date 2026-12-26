"use client";
import { useSyncExternalStore, useCallback } from "react";
import type {
  Settings,
  Sequence,
  EmailTemplate,
  SavedFilter,
  Lane,
  LoadOffer,
  LeadExtras,
  Chatter,
  HistoryEntry,
  SmtpConfig,
} from "./types";
import { BUILTIN_TEMPLATES, PRESET_SEQUENCES } from "./presets";
import {
  ACCOUNT_DEFAULTS,
  ACCOUNT_KEYS,
  SMTP_DEFAULTS,
  pickAccount,
  type AccountData,
  type AccountKey,
  type SmtpPublic,
} from "./account";
import { toast } from "@/components/app/toast";

const NS = "dd:";
// Account fields (lib/account.ts) live in the database; everything else here is in localStorage.
export const DEFAULTS = {
  settings: {
    ...ACCOUNT_DEFAULTS,
    theme: "dark",
    timezone: "auto",
    dialer: "copy",
    dialerTemplate: "https://voice.google.com/u/0/calls?a=nc,%2B1{phone}",
    autoDialNext: false,
    activeSequenceId: null,
    dailyCallCap: 150,
    remindMinutes: 10,
    askSequenceAfterImport: true,
    researchLinks: [
      {
        label: "SAFER",
        url: "https://safer.fmcsa.dot.gov/query.asp?searchtype=ANY&query_type=queryCarrierSnapshot&query_param=USDOT&query_string={dot}",
      },
      {
        label: "SMS",
        url: "https://ai.fmcsa.dot.gov/SMS/Carrier/{dot}/CarrierRegistration.aspx",
      },
      {
        label: "L&I",
        url: "https://li-public.fmcsa.dot.gov/LIVIEW/pkg_carrquery.prc_carrlist?n_dotno={dot}",
      },
      {
        label: "Google",
        url: "https://www.google.com/search?q={company}+trucking",
      },
    ],
    spotRates: { van: null, reefer: null, flatbed: null },
    manualDiesel: null,
    loadsPerTruck: {},
    hiddenCards: [],
    sidebarCollapsed: false,
  } as Settings,
  // Database only. `pass` is only ever what was just typed.
  smtp: { ...SMTP_DEFAULTS, pass: "", passSet: false } as SmtpConfig,
  sequences: PRESET_SEQUENCES as Sequence[],
  templates: BUILTIN_TEMPLATES as EmailTemplate[],
  chatter: [] as Chatter[],
  history: [] as HistoryEntry[],
  extras: {} as Record<string, LeadExtras>,
  savedFilters: [] as SavedFilter[],
  columns: {} as Record<
    string,
    { visible: string[]; order: string[]; quick?: string[] }
  >,
  loadOffers: [] as LoadOffer[],
  agreement: { kept: null, sent: [] } as {
    kept: null | {
      title: string;
      body: string;
      company: string;
      dispatcher: string;
      commission: number;
      logo?: string;
    };
    sent: { leadId: string; at: string; to: string }[];
  },
  followUpsDone: [] as {
    leadId: string;
    company: string;
    at: string;
    doneAt: string;
    note?: string;
  }[],
  lanes: [] as Lane[],
  recentImports: [] as { tag: string; at: string; count: number }[],
  emailLog: { day: "", sent: 0 } as { day: string; sent: number },
};
export type StoreKey = keyof typeof DEFAULTS;
type V<K extends StoreKey> = (typeof DEFAULTS)[K];

const CAPS: Partial<Record<StoreKey, number>> = {
  chatter: 5000,
  history: 10000,
  followUpsDone: 2000,
  recentImports: 20,
};
const cache = new Map<string, { raw: string | null; val: unknown }>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function readLocal<K extends StoreKey>(k: K): V<K> {
  if (typeof window === "undefined") return DEFAULTS[k];
  const raw = localStorage.getItem(NS + k);
  const c = cache.get(k);
  if (c && c.raw === raw) return c.val as V<K>;
  let val: unknown = DEFAULTS[k];
  if (raw != null) {
    try {
      const p = JSON.parse(raw);
      val =
        DEFAULTS[k] &&
        typeof DEFAULTS[k] === "object" &&
        !Array.isArray(DEFAULTS[k]) &&
        p &&
        typeof p === "object" &&
        !Array.isArray(p)
          ? { ...(DEFAULTS[k] as object), ...p }
          : (p ?? DEFAULTS[k]);
      if (Array.isArray(DEFAULTS[k]) && !Array.isArray(val)) val = DEFAULTS[k];
    } catch {
      val = DEFAULTS[k];
    }
  }
  cache.set(k, { raw, val });
  return val as V<K>;
}

/* ---------- account settings: in memory only (users may share a browser), saved through /api/settings ---------- */

let accountData: AccountData = ACCOUNT_DEFAULTS;
let accountSmtp: SmtpConfig = DEFAULTS.smtp;
let loaded = false;
let generation = 0; // bumped on reset, so late responses for a previous user are ignored

let merged: { local: Settings; account: AccountData; val: Settings } | null =
  null;
function read<K extends StoreKey>(k: K): V<K> {
  if (typeof window === "undefined") return DEFAULTS[k];
  if (k === "smtp") return accountSmtp as V<K>;
  if (k !== "settings") return readLocal(k);
  const local = readLocal("settings");
  // cached so useSyncExternalStore gets the same object until something changes
  if (merged?.local !== local || merged.account !== accountData)
    merged = { local, account: accountData, val: { ...local, ...accountData } };
  return merged.val as V<K>;
}

const withoutAccount = (s: object) => {
  const o = { ...s } as Record<string, unknown>;
  for (const k of ACCOUNT_KEYS) delete o[k];
  return o;
};
function writeLocal(k: StoreKey, v: unknown) {
  try {
    localStorage.setItem(NS + k, JSON.stringify(v));
  } catch {
    /* quota */
  }
}

type Patch = Partial<AccountData> & {
  smtp?: Partial<SmtpPublic> & { pass?: string };
};
const mergePatch = (a: Patch, b: Patch): Patch => ({
  ...a,
  ...b,
  ...(a.smtp || b.smtp ? { smtp: { ...a.smtp, ...b.smtp } } : {}),
});
let pending: Patch = {}; // edits not yet on the server
let sending: Patch = {};
let timer: ReturnType<typeof setTimeout> | undefined;
let saves: Promise<boolean> = Promise.resolve(true);

/** True while account settings have not reached the server. */
export const accountUnsaved = () =>
  !!(Object.keys(pending).length || Object.keys(sending).length);
function queueSave(p: Patch) {
  pending = mergePatch(pending, p);
  clearTimeout(timer);
  timer = setTimeout(flushAccount, 3000); // restarts on every change; leaving a text field saves at once
}

async function settingsRequest(init?: RequestInit) {
  const r = await fetch("/api/settings", {
    cache: "no-store",
    headers: { "content-type": "application/json" },
    ...init,
  });
  if (r.redirected && /\/auth\//.test(r.url))
    throw new Error("Session expired, please sign in");
  const j = await r.json().catch(() => null);
  if (!r.ok || !j?.data)
    throw new Error(j?.error || `Request failed (${r.status})`);
  return j as {
    exists: boolean;
    data: AccountData & { smtp: SmtpPublic };
    passSet: boolean;
  };
}

let saveToast: ReturnType<typeof toast.loading> | undefined;
async function sendPending(g: number, body: Patch) {
  saveToast?.dismiss(); // one save toast at a time
  const t = (saveToast = toast.loading("Saving settings…"));
  try {
    const r = await settingsRequest({
      method: "PATCH",
      body: JSON.stringify(body),
    });
    t.success("Settings saved to your account");
    if (
      g === generation &&
      accountSmtp.passSet !== r.passSet &&
      pending.smtp?.pass === undefined
    ) {
      accountSmtp = { ...accountSmtp, passSet: r.passSet };
    }
    return true;
  } catch (e) {
    if (g === generation) {
      pending = mergePatch(body, pending); // retried on the next change or flush
      t.error(`Settings not saved: ${(e as Error).message}`);
    }
    else t.dismiss();
    return false;
  } finally {
    sending = {};
    emit();
  }
}
function takePending(g: number) {
  if (g !== generation || !Object.keys(pending).length) return true;
  const body = pending;
  pending = {};
  sending = body;
  emit();
  return sendPending(g, body);
}

/** Save pending account settings now. Resolves false if they could not be saved. */
export function flushAccount(): Promise<boolean> {
  clearTimeout(timer);
  const g = generation;
  saves = saves.then(() => takePending(g));
  return saves;
}
/** True while mail server settings have not reached the server. */
export const smtpUnsaved = () => !!(pending.smtp || sending.smtp);

/** Forget the signed-in user's settings. */
export function resetAccount() {
  clearTimeout(timer);
  // last try for unsaved edits, sent now while the session is still this user's
  if (loaded && Object.keys(pending).length)
    void settingsRequest({
      method: "PATCH",
      body: JSON.stringify(pending),
    }).catch(() => {});
  generation++;
  pending = {};
  loaded = false;
  accountData = ACCOUNT_DEFAULTS;
  accountSmtp = DEFAULTS.smtp;
  emit();
}

function parseLocal(k: "settings" | "smtp"): Record<string, unknown> | null {
  try {
    const v = JSON.parse(localStorage.getItem(NS + k) || "null");
    return v && typeof v === "object" ? v : null;
  } catch {
    return null;
  }
}
/** Older versions kept account settings in this browser: the ones that differ from the defaults. */
function oldBrowserSettings(): Patch | null {
  const { data, smtp } = pickAccount(
    parseLocal("settings"),
    parseLocal("smtp"),
  );
  if (data.dailyEmailCap === 50) delete data.dailyEmailCap; // the old default, so not a choice
  const changed = Object.fromEntries(
    Object.entries(data).filter(
      ([k, v]) =>
        v !== "" &&
        JSON.stringify(v) !==
          JSON.stringify(ACCOUNT_DEFAULTS[k as keyof AccountData]),
    ),
  ) as Partial<AccountData>;
  const hasSmtp = !!(smtp.host || smtp.user || smtp.pass);
  if (!hasSmtp && !Object.keys(changed).length) return null;
  return { ...changed, ...(hasSmtp ? { smtp } : {}) };
}
/** The part of the old browser values that an existing database record doesn't have yet. */
function missingFromDatabase(
  old: Patch,
  r: Awaited<ReturnType<typeof settingsRequest>>,
): Patch | null {
  const { smtp, ...data } = old;
  const out: Patch = Object.fromEntries(
    Object.entries(data).filter(
      ([k]) =>
        JSON.stringify(r.data[k as AccountKey]) ===
        JSON.stringify(ACCOUNT_DEFAULTS[k as AccountKey]),
    ),
  );
  const db = r.data.smtp;
  if (
    smtp &&
    (!db.host ||
      (!r.passSet &&
        smtp.pass &&
        db.host === smtp.host &&
        db.user === smtp.user))
  )
    out.smtp = smtp;
  return Object.keys(out).length ? out : null;
}
function dropOldBrowserSettings() {
  const s = parseLocal("settings");
  if (s && ACCOUNT_KEYS.some((k) => k in s))
    writeLocal("settings", withoutAccount(s));
  localStorage.removeItem(NS + "smtp");
}

async function load(g: number) {
  if (g !== generation) return;
  let r = await settingsRequest();
  if (g !== generation) return;
  // One-time import. If saving fails this throws and the browser copy stays.
  const old = oldBrowserSettings();
  const add = old && r.exists ? missingFromDatabase(old, r) : old;
  if (add)
    r = await settingsRequest({ method: "PATCH", body: JSON.stringify(add) });
  if (r.exists) dropOldBrowserSettings();
  if (g !== generation) return;
  const { smtp, ...data } = r.data;
  accountData = data;
  accountSmtp = { ...smtp, pass: "", passSet: r.passSet };
  loaded = true;
  emit();
}
let loading: Promise<void> = Promise.resolve();
/** Fetch the signed-in user's settings. One at a time, so the import can't run twice at once. */
export function loadAccount() {
  const g = generation;
  loading = loading.catch(() => {}).then(() => load(g));
  return loading;
}

function setSettingsValue(prev: Settings, next: Settings) {
  const changed: Record<string, unknown> = {};
  for (const k of ACCOUNT_KEYS)
    if (next[k] !== undefined && next[k] !== prev[k]) changed[k] = next[k];
  if (loaded && Object.keys(changed).length) {
    accountData = { ...accountData, ...changed };
    queueSave(changed);
  }
  const local = withoutAccount(next);
  if (JSON.stringify(local) !== JSON.stringify(withoutAccount(prev)))
    writeLocal("settings", local);
}
function setSmtpValue(prev: SmtpConfig, next: SmtpConfig) {
  const changed: Record<string, unknown> = {};
  for (const k of [
    ...Object.keys(SMTP_DEFAULTS),
    "pass",
  ] as (keyof SmtpConfig)[])
    if (next[k] !== undefined && next[k] !== prev[k]) changed[k] = next[k];
  if (!loaded || !Object.keys(changed).length) return;
  accountSmtp = {
    ...next,
    passSet: changed.pass === "" ? false : prev.passSet,
  };
  queueSave({ smtp: changed });
}

export function getStore<K extends StoreKey>(k: K): V<K> {
  return read(k);
}
export function setStore<K extends StoreKey>(
  k: K,
  v: V<K> | ((p: V<K>) => V<K>),
) {
  let next = typeof v === "function" ? (v as (p: V<K>) => V<K>)(read(k)) : v;
  const cap = CAPS[k];
  if (cap && Array.isArray(next) && next.length > cap)
    next = next.slice(-cap) as V<K>;
  if (k === "settings") setSettingsValue(read("settings"), next as Settings);
  else if (k === "smtp") setSmtpValue(accountSmtp, next as SmtpConfig);
  else writeLocal(k, next);
  emit();
}
if (typeof window !== "undefined")
  window.addEventListener("beforeunload", (e) => {
    if (!accountUnsaved()) return;
    e.preventDefault();
    void flushAccount();
  });
if (typeof window !== "undefined")
  window.addEventListener("storage", (e) => {
    if (e.key?.startsWith(NS)) emit();
  });

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}
/** Whether the account settings have reached the database. */
export function useStore<K extends StoreKey>(
  k: K,
): [V<K>, (v: V<K> | ((p: V<K>) => V<K>)) => void] {
  const val = useSyncExternalStore(
    subscribe,
    () => read(k),
    () => DEFAULTS[k],
  );
  const set = useCallback(
    (v: V<K> | ((p: V<K>) => V<K>)) => setStore(k, v),
    [k],
  );
  return [val, set];
}
export const useSettings = () => useStore("settings");
export const smtpReady = (c: SmtpConfig) =>
  !!(c.host.trim() && c.user.trim() && (c.pass || c.passSet));
export const smtpFrom = (c: SmtpConfig) => c.from.trim() || c.user.trim();

export function exportAll() {
  const o: Record<string, unknown> = {};
  for (const k of Object.keys(DEFAULTS) as StoreKey[]) o[k] = read(k);
  const { pass: _pass, passSet: _passSet, ...smtp } = accountSmtp;
  o.smtp = smtp;
  return o;
}
/** Resolves false if the account settings could not be saved to the database (they stay pending). */
export function importAll(o: Record<string, unknown>) {
  for (const k of Object.keys(DEFAULTS) as StoreKey[])
    if (k !== "settings" && k !== "smtp" && k in o) writeLocal(k, o[k]);
  const { data, smtp } = pickAccount(o.settings, o.smtp);
  if (o.settings && typeof o.settings === "object")
    setStore("settings", (p) => ({
      ...p,
      ...withoutAccount(o.settings as object),
      ...data,
    }));
  // the password is never imported, and an empty export must not wipe a working setup
  delete smtp.pass;
  if (smtp.host) setStore("smtp", (p) => ({ ...p, ...smtp }));
  emit();
  return flushAccount();
}
/** Browser data only; account settings in the database are kept. */
export function clearAll() {
  for (const k of Object.keys(DEFAULTS)) localStorage.removeItem(NS + k);
  cache.clear();
  emit();
}
export function usageKB() {
  let n = 0;
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)!;
    if (k.startsWith(NS))
      n += (k.length + (localStorage.getItem(k)?.length ?? 0)) * 2;
  }
  return Math.round(n / 1024);
}

// Cross-app "something changed" signal (badges, lists, dock refetch on this).
export const notifyChanged = () =>
  typeof window !== "undefined" &&
  window.dispatchEvent(new Event("dd:changed"));
export function useOnChanged(fn: () => void) {
  // call inside useEffect: useEffect(() => onChanged(fn), [])
  return fn;
}
export function onChanged(fn: () => void) {
  window.addEventListener("dd:changed", fn);
  return () => window.removeEventListener("dd:changed", fn);
}
