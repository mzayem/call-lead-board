"use client";
import { useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { CheckCircle2, AlertCircle, Info, Loader2, X } from "lucide-react";

type Kind = "success" | "error" | "info" | "loading";
type Action = { label: string; onClick: () => void };
type T = { id: number; kind: Kind; msg: string; pct?: number; action?: Action };
let items: T[] = [];
let nid = 1;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
/** Keep the newest few, but never drop one that is still running. */
function trim(list: T[]) {
  const extra = list.length - 5;
  if (extra <= 0) return list;
  const drop = new Set(
    list.filter((t) => t.kind !== "loading").slice(0, extra),
  );
  return list.filter((t) => !drop.has(t));
}
function expire(id: number, kind: Kind, ms = 4500) {
  setTimeout(() => dismiss(id), kind === "error" ? ms + 2500 : ms);
}
function push(kind: Kind, msg: string, action?: Action) {
  const id = nid++;
  items = trim([...items, { id, kind, msg, action }]);
  emit();
  if (kind !== "loading") expire(id, kind);
  return id;
}
function dismiss(id: number) {
  items = items.filter((t) => t.id !== id);
  emit();
}

/** A toast that stays, with an optional progress bar, until you finish or dismiss it. */
function loading(msg: string, action?: Action) {
  const id = push("loading", msg, action);
  let closed = false; // dismissed by the user: stop redrawing progress, still report the result
  const set = (kind: Kind, m: string, pct?: number, button?: Action) => {
    const next = { id, kind, msg: m, pct, action: button };
    items = items.some((t) => t.id === id)
      ? items.map((t) => (t.id === id ? next : t))
      : trim([...items, next]);
    emit();
    if (kind !== "loading" && !button) expire(id, kind); // one with a button waits for you
  };
  return {
    update: (m: string, done?: number, total?: number) => {
      closed ||= !items.some((t) => t.id === id);
      if (!closed)
        set(
          "loading",
          m,
          total ? Math.round(((done ?? 0) / total) * 100) : undefined,
          action,
        );
    },
    success: (m: string) => set("success", m),
    error: (m: string, button?: Action) => set("error", m, undefined, button),
    info: (m: string) => set("info", m),
    dismiss: () => dismiss(id),
  };
}

export const toast = {
  success: (m: string) => {
    push("success", m);
  },
  error: (m: string) => {
    push("error", m);
  },
  info: (m: string) => {
    push("info", m);
  },
  loading,
};

export function Toaster() {
  const list = useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => {
        subs.delete(cb);
      };
    },
    () => items,
    () => items,
  );
  return (
    <div
      data-toaster=""
      className="pointer-events-none fixed top-3 right-3 z-100 flex max-h-[calc(100vh-1.5rem)] overflow-y-auto w-80 max-w-[calc(100vw-1.5rem)] flex-col gap-2"
      aria-live="polite"
    >
      {list.map((t) => (
        <div
          key={t.id}
          role="status"
          className="pointer-events-auto flex shrink-0 items-start gap-2 rounded-lg border border-border bg-popover p-3 text-sm text-popover-foreground shadow-lg"
        >
          {t.kind === "success" ? (
            <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-500" />
          ) : t.kind === "error" ? (
            <AlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" />
          ) : t.kind === "loading" ? (
            <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin text-primary" />
          ) : (
            <Info className="mt-0.5 size-4 shrink-0 text-primary" />
          )}
          <div className="min-w-0 flex-1">
            <span className="block wrap-break-word">{t.msg}</span>
            {t.pct !== undefined && (
              <Progress value={t.pct} className="mt-1.5" />
            )}
          </div>
          {t.action && (
            <Button
              variant="outline"
              size="xs"
              onClick={() => {
                const run = t.action!.onClick;
                if (t.kind !== "loading") dismiss(t.id);
                run();
              }}
            >
              {t.action.label}
            </Button>
          )}
          {!(t.kind === "loading" && t.action) && (
            <Button
              aria-label="Dismiss"
              variant="ghost"
              size="icon-xs"
              className="text-muted-foreground"
              onClick={() => dismiss(t.id)}
            >
              <X />
            </Button>
          )}
        </div>
      ))}
    </div>
  );
}
