"use client";
import { useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { CheckCircle2, AlertCircle, Info, X } from "lucide-react";

type T = { id: number; kind: "success" | "error" | "info"; msg: string };
let items: T[] = [];
let nid = 1;
const subs = new Set<() => void>();
const emit = () => subs.forEach(f => f());
function push(kind: T["kind"], msg: string, ms = 4500) {
  const id = nid++;
  items = [...items, { id, kind, msg }].slice(-5);
  emit();
  setTimeout(() => dismiss(id), kind === "error" ? ms + 2500 : ms);
}
function dismiss(id: number) { items = items.filter(t => t.id !== id); emit(); }

export const toast = {
  success: (m: string) => push("success", m),
  error: (m: string) => push("error", m),
  info: (m: string) => push("info", m),
};

export function Toaster() {
  const list = useSyncExternalStore(cb => { subs.add(cb); return () => { subs.delete(cb); }; }, () => items, () => items);
  return (
    <div className="pointer-events-none fixed top-3 right-3 z-[100] flex w-80 max-w-[calc(100vw-1.5rem)] flex-col gap-2" aria-live="polite">
      {list.map(t => (
        <div key={t.id} role="status" className="pointer-events-auto flex items-start gap-2 rounded-lg border border-border bg-popover p-3 text-sm text-popover-foreground shadow-lg">
          {t.kind === "success" ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-500" /> : t.kind === "error" ? <AlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" /> : <Info className="mt-0.5 size-4 shrink-0 text-primary" />}
          <span className="flex-1 break-words">{t.msg}</span>
          <Button aria-label="Dismiss" variant="ghost" size="icon-xs" className="text-muted-foreground" onClick={() => dismiss(t.id)}><X /></Button>
        </div>
      ))}
    </div>
  );
}
