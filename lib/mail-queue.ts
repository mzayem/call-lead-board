"use client";
import { useSyncExternalStore } from "react";
import { toast } from "@/components/app/toast";
import { SentButNotSaved } from "@/lib/client";
import { useSettings, useStore } from "@/lib/store";

/* Lives outside React, so sending carries on after a dialog closes or you change page. */

let chain: Promise<unknown> = Promise.resolve();
let active = 0; // sends waiting or running, plus any batch in progress

/** Run one send at a time, in the order asked. */
export function inMailQueue<T>(task: () => Promise<T>): Promise<T> {
  active++;
  const run = chain.then(task);
  chain = run
    .catch(() => {})
    .finally(() => {
      active--;
    });
  return run;
}

let batching = false;
/** Only one spaced-out batch at a time. Returns a release function, or null if one is running. */
export function startBatch() {
  if (batching) return null;
  batching = true;
  active++;
  return () => {
    batching = false;
    active--;
  };
}

let queued: ReadonlySet<string> = new Set();
const subs = new Set<() => void>();
function mark(key: string, on: boolean) {
  const next = new Set(queued);
  if (on) next.add(key);
  else next.delete(key);
  queued = next;
  subs.forEach((f) => f());
}
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
};
/** Keys still waiting or sending, to disable the matching buttons. */
export const useQueuedMail = () =>
  useSyncExternalStore(
    subscribe,
    () => queued,
    () => queued,
  );

export const EMAIL_FULL = "Email limit full";
/** True once today's daily email cap is used up. Send buttons disable and say so. */
export function useEmailFull() {
  const [log] = useStore("emailLog");
  const [settings] = useSettings();
  return (
    (log.day === new Date().toDateString() ? log.sent : 0) >=
    settings.dailyEmailCap
  );
}

/** Queue one email with its own toast. Returns false if that key is already queued. */
export function queueMail(job: {
  key: string;
  label: string;
  send: () => Promise<unknown>;
}): boolean {
  const { key, label, send } = job;
  if (queued.has(key)) {
    toast.info(`Already sending ${label}`);
    return false;
  }
  mark(key, true);
  const t = toast.loading(`Queued: ${label}`);
  void inMailQueue(async () => {
    t.update(`Sending ${label}…`);
    await send();
  })
    .then(
      () => t.success(`Sent ${label}`),
      (e: Error) =>
        e instanceof SentButNotSaved
          ? t.error(`${label}: ${e.message}`)
          : t.error(`Could not send ${label}: ${e.message}`, {
              label: "Retry",
              onClick: () => {
                queueMail(job);
              },
            }),
    )
    .finally(() => mark(key, false));
  return true;
}

if (typeof window !== "undefined")
  window.addEventListener("beforeunload", (e) => {
    if (active > 0) e.preventDefault();
  });
