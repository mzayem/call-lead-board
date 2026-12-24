"use client";
import { useSyncExternalStore, useCallback } from "react";
import type { Settings, Sequence, EmailTemplate, SavedFilter, Lane, LoadOffer, LeadExtras, Chatter, HistoryEntry, SmtpConfig } from "./types";
import { BUILTIN_TEMPLATES, PRESET_SEQUENCES } from "./presets";

const NS = "dd:";
export const DEFAULTS = {
  settings: {
    userName: "", company: "", punchLine: "", theme: "dark", timezone: "auto",
    dialer: "copy", dialerTemplate: "https://voice.google.com/u/0/calls?a=nc,%2B1{phone}", autoDialNext: false,
    activeSequenceId: null, signature: "", dailyEmailCap: 50, dailyCallCap: 150, sendSpacingSec: 45,
    remindMinutes: 10, commissionRate: 6, askSequenceAfterImport: true,
    researchLinks: [
      { label: "SAFER", url: "https://safer.fmcsa.dot.gov/query.asp?searchtype=ANY&query_type=queryCarrierSnapshot&query_param=USDOT&query_string={dot}" },
      { label: "SMS", url: "https://ai.fmcsa.dot.gov/SMS/Carrier/{dot}/CarrierRegistration.aspx" },
      { label: "L&I", url: "https://li-public.fmcsa.dot.gov/LIVIEW/pkg_carrquery.prc_carrlist?n_dotno={dot}" },
      { label: "Google", url: "https://www.google.com/search?q={company}+trucking" },
    ],
    spotRates: { van: null, reefer: null, flatbed: null }, manualDiesel: null, loadsPerTruck: {},
    callbackPhone: "(214) 506-0853", hiddenCards: [], sidebarCollapsed: false,
    workDays: [1, 2, 3, 4, 5], holidays: [],
  } as Settings,
  // Own key so the password stays out of exportAll/importAll.
  smtp: { host: "", port: 465, secure: true, user: "", pass: "", from: "", imapHost: "", imapPort: 993 } as SmtpConfig,
  sequences: PRESET_SEQUENCES as Sequence[],
  templates: BUILTIN_TEMPLATES as EmailTemplate[],
  chatter: [] as Chatter[],
  history: [] as HistoryEntry[],
  extras: {} as Record<string, LeadExtras>,
  savedFilters: [] as SavedFilter[],
  columns: {} as Record<string, { visible: string[]; order: string[]; quick?: string[] }>,
  loadOffers: [] as LoadOffer[],
  agreement: { kept: null, sent: [] } as { kept: null | { title: string; body: string; company: string; dispatcher: string; commission: number; logo?: string }; sent: { leadId: string; at: string; to: string }[] },
  followUpsDone: [] as { leadId: string; company: string; at: string; doneAt: string; note?: string }[],
  lanes: [] as Lane[],
  recentImports: [] as { tag: string; at: string; count: number }[],
  emailLog: { day: "", sent: 0 } as { day: string; sent: number },
};
export type StoreKey = keyof typeof DEFAULTS;
type V<K extends StoreKey> = (typeof DEFAULTS)[K];

const CAPS: Partial<Record<StoreKey, number>> = { chatter: 5000, history: 10000, followUpsDone: 2000, recentImports: 20 };
const cache = new Map<string, { raw: string | null; val: unknown }>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(l => l());

function read<K extends StoreKey>(k: K): V<K> {
  if (typeof window === "undefined") return DEFAULTS[k];
  const raw = localStorage.getItem(NS + k);
  const c = cache.get(k);
  if (c && c.raw === raw) return c.val as V<K>;
  let val: unknown = DEFAULTS[k];
  if (raw != null) {
    try {
      const p = JSON.parse(raw);
      val = (DEFAULTS[k] && typeof DEFAULTS[k] === "object" && !Array.isArray(DEFAULTS[k]) && p && typeof p === "object" && !Array.isArray(p)) ? { ...(DEFAULTS[k] as object), ...p } : p ?? DEFAULTS[k];
      if (Array.isArray(DEFAULTS[k]) && !Array.isArray(val)) val = DEFAULTS[k];
    } catch { val = DEFAULTS[k]; }
  }
  cache.set(k, { raw, val });
  return val as V<K>;
}
export function getStore<K extends StoreKey>(k: K): V<K> { return read(k); }
export function setStore<K extends StoreKey>(k: K, v: V<K> | ((p: V<K>) => V<K>)) {
  let next = typeof v === "function" ? (v as (p: V<K>) => V<K>)(read(k)) : v;
  const cap = CAPS[k];
  if (cap && Array.isArray(next) && next.length > cap) next = next.slice(-cap) as V<K>;
  try { localStorage.setItem(NS + k, JSON.stringify(next)); } catch { /* quota */ }
  emit();
}
if (typeof window !== "undefined") window.addEventListener("storage", e => { if (e.key?.startsWith(NS)) emit(); });

export function useStore<K extends StoreKey>(k: K): [V<K>, (v: V<K> | ((p: V<K>) => V<K>)) => void] {
  const val = useSyncExternalStore(cb => { listeners.add(cb); return () => { listeners.delete(cb); }; }, () => read(k), () => DEFAULTS[k]);
  const set = useCallback((v: V<K> | ((p: V<K>) => V<K>)) => setStore(k, v), [k]);
  return [val, set];
}
export const useSettings = () => useStore("settings");
export const smtpReady = (c: SmtpConfig) => !!(c.host.trim() && c.user.trim() && c.pass);
export const smtpFrom = (c: SmtpConfig) => c.from.trim() || c.user.trim();

export function exportAll() { const o: Record<string, unknown> = {}; for (const k of Object.keys(DEFAULTS) as StoreKey[]) if (k !== "smtp") o[k] = read(k); return o; }
export function importAll(o: Record<string, unknown>) { for (const k of Object.keys(DEFAULTS) as StoreKey[]) if (k !== "smtp" && k in o) { try { localStorage.setItem(NS + k, JSON.stringify(o[k])); } catch {} } emit(); }
export function clearAll() { for (const k of Object.keys(DEFAULTS)) localStorage.removeItem(NS + k); cache.clear(); emit(); }
export function usageKB() { let n = 0; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i)!; if (k.startsWith(NS)) n += (k.length + (localStorage.getItem(k)?.length ?? 0)) * 2; } return Math.round(n / 1024); }

// Cross-app "something changed" signal (badges, lists, dock refetch on this).
export const notifyChanged = () => typeof window !== "undefined" && window.dispatchEvent(new Event("dd:changed"));
export function useOnChanged(fn: () => void) {
  // call inside useEffect: useEffect(() => onChanged(fn), [])
  return fn;
}
export function onChanged(fn: () => void) { window.addEventListener("dd:changed", fn); return () => window.removeEventListener("dd:changed", fn); }
