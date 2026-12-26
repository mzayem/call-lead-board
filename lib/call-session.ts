"use client";
import { useSyncExternalStore } from "react";
import { placeCall } from "./client";
import { toast } from "@/components/app/toast";
import type { Lead } from "./types";

/* The call in progress: set by a Call button, shown by the dock until it is logged or closed. */
export type CallSession = { lead: Lead; startedAt: number };

// kept in sessionStorage too: a phone can reload the page while you are in its dialer
const KEY = "dd:call";
let session: CallSession | null | undefined; // undefined = not read yet
function get(): CallSession | null {
  if (session === undefined) {
    try {
      const s = JSON.parse(sessionStorage.getItem(KEY) || "null") as CallSession | null;
      session = s && Date.now() - s.startedAt < 2 * 3.6e6 ? s : null;
    } catch {
      session = null;
    }
  }
  return session;
}
const subs = new Set<() => void>();
function set(next: CallSession | null) {
  session = next;
  try {
    if (next) sessionStorage.setItem(KEY, JSON.stringify(next));
    else sessionStorage.removeItem(KEY);
  } catch {
    /* private mode */
  }
  subs.forEach((f) => f());
}
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
};
export const useCallSession = () =>
  useSyncExternalStore(subscribe, get, () => null);

/** Dial with the user's dialer. Only ever call this from a click. */
export function startCall(lead: Lead) {
  if (!lead.phone) {
    toast.error("No phone number on this lead");
    return;
  }
  set({ lead, startedAt: Date.now() });
  void placeCall(lead.phone);
}
export const endCall = () => set(null);
