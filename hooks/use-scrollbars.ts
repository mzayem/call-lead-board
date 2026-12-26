"use client";
import { useEffect } from "react";

/** Marks whatever is scrolling, so its scrollbar shows and then fades (see globals.css). */
export function useScrollbars() {
  useEffect(() => {
    const timers = new Map<Element, number>();
    const onScroll = (e: Event) => {
      const el = e.target instanceof Element ? e.target : document.documentElement;
      el.setAttribute("data-scrolling", "");
      window.clearTimeout(timers.get(el));
      timers.set(el, window.setTimeout(() => { el.removeAttribute("data-scrolling"); timers.delete(el); }, 800));
    };
    // scroll does not bubble, so listen on the way down
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    return () => {
      document.removeEventListener("scroll", onScroll, { capture: true });
      timers.forEach((t, el) => { window.clearTimeout(t); el.removeAttribute("data-scrolling"); });
    };
  }, []);
}
