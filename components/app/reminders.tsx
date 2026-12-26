"use client";
import { useEffect, useRef } from "react";
import { useSettings } from "@/lib/store";
import { api } from "@/lib/client";
import type { Lead } from "@/lib/types";
import { toast } from "./toast";

export function Reminders() {
  const [settings] = useSettings();
  const mins = useRef(settings.remindMinutes);
  useEffect(() => {
    mins.current = settings.remindMinutes;
  }, [settings.remindMinutes]);
  const seen = useRef(new Set<string>());
  useEffect(() => {
    let alive = true;
    async function tick() {
      try {
        const r = await api<{ rows: Lead[] }>("/api/leads?followUp=has&per=100&sort=followUpAt&dir=asc");
        if (!alive) return;
        const now = Date.now(), win = mins.current * 60000;
        for (const l of r.rows) {
          if (!l.followUpAt) continue;
          const t = new Date(l.followUpAt).getTime();
          const key = l.id + "|" + l.followUpAt;
          if (t - now > win || t - now < -win * 3 && t < now - 3600000 || seen.current.has(key)) continue;
          seen.current.add(key);
          const msg = `Follow-up ${t <= now ? "due" : "in " + Math.max(1, Math.round((t - now) / 60000)) + " min"}: ${l.company}`;
          toast.info(msg);
          if (typeof Notification !== "undefined" && Notification.permission === "granted") {
            try { const n = new Notification("Dispatch Desk", { body: msg }); n.onclick = () => { window.focus(); window.location.href = `/prospecting/${l.id}`; }; } catch { /* ignore */ }
          }
        }
      } catch { /* ignore */ }
    }
    tick();
    const i = setInterval(tick, 60000);
    return () => { alive = false; clearInterval(i); };
  }, []);
  return null;
}
