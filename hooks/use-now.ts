"use client";
import { useState, useSyncExternalStore } from "react";

function clock(ms: number) {
  let now: Date | null = null;
  return {
    subscribe(onTick: () => void) {
      now = new Date();
      const i = setInterval(() => {
        now = new Date();
        onTick();
      }, ms);
      return () => clearInterval(i);
    },
    get: () => (now ??= new Date()),
  };
}

/** The current time, refreshed every `ms`. null on the server and while hydrating. */
export function useNow(ms: number): Date | null {
  const [c] = useState(() => clock(ms));
  return useSyncExternalStore(c.subscribe, c.get, () => null);
}
