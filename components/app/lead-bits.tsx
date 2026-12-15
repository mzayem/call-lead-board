"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { STAGE_LABEL, TZ_IANA } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
export { PageHeader } from "./page-header";

/** Local hour (0-23) and formatted time for a tz code (EST...) or IANA name. */
export function localTime(tz: string | null | undefined, now = new Date()) {
  const zone = tz ? (TZ_IANA[tz] ?? tz) : undefined;
  if (!zone) return null;
  try {
    const f = new Intl.DateTimeFormat("en-US", { timeZone: zone, hour: "numeric", minute: "2-digit", hour12: true });
    const h = Number(new Intl.DateTimeFormat("en-US", { timeZone: zone, hour: "numeric", hourCycle: "h23" }).format(now));
    return { text: f.format(now), hour: h, off: h < 8 || h >= 19 };
  } catch { return null; }
}

export function LiveClock({ tz, className, showCode = true }: { tz?: string | null; className?: string; showCode?: boolean }) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => { setNow(new Date()); const i = setInterval(() => setNow(new Date()), 30000); return () => clearInterval(i); }, []);
  if (!tz || !now) return <span className={cn("text-muted-foreground", className)}>{tz ?? ""}</span>;
  const t = localTime(tz, now);
  if (!t) return <span className={cn("text-muted-foreground", className)}>{tz}</span>;
  return (
    <span className={cn("whitespace-nowrap tabular-nums", t.off ? "text-amber-500" : "text-muted-foreground", className)} title={t.off ? "Outside 8am-7pm there. Avoid calling." : "Business hours"}>
      {t.text}{showCode && ` ${tz}`}{t.off && " ⚠"}
    </span>
  );
}

const STAGE_CLS: Record<string, string> = {
  prospect: "bg-muted text-muted-foreground", opportunity: "bg-sky-500/15 text-sky-500", qualified: "bg-indigo-500/15 text-indigo-400",
  trial: "bg-amber-500/15 text-amber-500", customer: "bg-emerald-500/15 text-emerald-500", cool_off: "bg-slate-500/15 text-slate-400",
  disqualified: "bg-red-500/15 text-red-400", closed_lost: "bg-red-500/15 text-red-400",
};
export function StagePill({ stage, className }: { stage: string; className?: string }) {
  return <Badge variant="ghost" className={cn(STAGE_CLS[stage] ?? "bg-muted text-muted-foreground", className)}>{STAGE_LABEL[stage] ?? stage}</Badge>;
}

// ---- confirm dialog ----
type Req = { message: string; resolve: (v: boolean) => void } | null;
let req: Req = null;
const subs = new Set<() => void>();
export function confirmDialog(message: string): Promise<boolean> {
  return new Promise(resolve => { req?.resolve(false); req = { message, resolve }; subs.forEach(f => f()); });
}
export function ConfirmHost() {
  const r = useSyncExternalStore(cb => { subs.add(cb); return () => { subs.delete(cb); }; }, () => req, () => null);
  const done = (v: boolean) => { if (req) { const c = req; req = null; subs.forEach(f => f()); c.resolve(v); } };
  return (
    <AlertDialog open={!!r} onOpenChange={o => { if (!o) done(false); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Are you sure?</AlertDialogTitle>
          <AlertDialogDescription>{r?.message}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => done(false)}>Cancel</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={() => done(true)}>Confirm</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
