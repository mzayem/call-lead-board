"use client";
import { useEffect, useState } from "react";
import type { Lead } from "@/lib/types";
import { TZ_IANA, STATE_TZ } from "@/lib/constants";
import { api, toQuery } from "@/lib/client";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { confirmDialog } from "@/components/app/lead-bits";
export const confirmAsk = (msg: string): Promise<boolean> => confirmDialog(msg);

export function ageMonths(d?: string | null): number | null {
  if (!d) return null;
  const t = new Date(d); if (isNaN(+t)) return null;
  const n = new Date();
  return Math.max(0, (n.getFullYear() - t.getFullYear()) * 12 + n.getMonth() - t.getMonth());
}
export const fmtDate = (d?: string | null) => d ? new Date(d).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "2-digit" }) : "";
export const fmtDateTime = (d?: string | null) => d ? new Date(d).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", hour12: true }) : "";

export function leadTz(l: Pick<Lead, "timezone" | "state">) {
  const k = l.timezone || (l.state ? STATE_TZ[l.state] : undefined);
  return k ? { key: k, iana: TZ_IANA[k] } : null;
}
export function useTick(ms = 30000) {
  const [n, setN] = useState(0);
  useEffect(() => { const t = setInterval(() => setN(x => x + 1), ms); return () => clearInterval(t); }, [ms]);
  return n;
}
export function LocalTime({ lead }: { lead: Pick<Lead, "timezone" | "state"> }) {
  useTick();
  const tz = leadTz(lead);
  if (!tz) return null;
  const now = new Date();
  const txt = now.toLocaleTimeString("en-US", { timeZone: tz.iana, hour: "numeric", minute: "2-digit" });
  const h = Number(new Intl.DateTimeFormat("en-US", { timeZone: tz.iana, hour: "numeric", hour12: false }).format(now)) % 24;
  const off = h < 8 || h >= 19;
  return <span className={off ? "text-destructive" : "text-muted-foreground"} title={off ? "Outside 8am-7pm there" : undefined}>{txt} {tz.key}</span>;
}

export function copy(t: string) { navigator.clipboard?.writeText(t).catch(() => {}); }
export function fillLink(tpl: string, l: Pick<Lead, "dotNumber" | "mcNumber" | "company">) {
  return tpl.replace(/\{dot\}/g, l.dotNumber ?? "").replace(/\{mc\}/g, l.mcNumber ?? "").replace(/\{company\}/g, encodeURIComponent(l.company ?? ""));
}
export const fmtPhone = (p?: string | null) => p && p.length === 10 ? `(${p.slice(0, 3)}) ${p.slice(3, 6)}-${p.slice(6)}` : p ?? "";

/** Fetch all rows matching a query (paged 150), capped. */
export async function fetchAll(query: string, cap = 5000, onProgress?: (n: number) => void): Promise<Lead[]> {
  const out: Lead[] = [];
  for (let page = 1; out.length < cap; page++) {
    const r = await api<{ rows: Lead[]; total: number }>(`/api/leads?${query}${query ? "&" : ""}${toQuery({ page, per: 150 })}`);
    out.push(...r.rows); onProgress?.(out.length);
    if (!r.rows.length || out.length >= r.total) break;
  }
  return out.slice(0, cap);
}


const EMPTY = "__empty__";
export type SelOpt = { value: string; label: string };
/** Compact shadcn Select with native-like (value, onChange(string)) semantics. "" is a valid value. */
export function Sel({ value, onChange, options, className, label, disabled, placeholder }: {
  value: string; onChange: (v: string) => void; options: SelOpt[]; className?: string; label?: string; disabled?: boolean; placeholder?: string;
}) {
  const enc = (v: string) => (v === "" ? EMPTY : v);
  const items = options.map(o => ({ value: enc(o.value), label: o.label }));
  return (
    <Select value={enc(value)} onValueChange={v => onChange(v === EMPTY ? "" : String(v))} items={items} disabled={disabled}>
      <SelectTrigger size="sm" aria-label={label} className={`text-xs ${className ?? ""}`}><SelectValue placeholder={placeholder} /></SelectTrigger>
      <SelectContent alignItemWithTrigger={false} className="w-auto min-w-(--anchor-width)">
        {items.map(o => <SelectItem key={o.value} value={o.value} className="text-xs">{o.label}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}
