"use client";
import { useEffect, useState } from "react";
import { Sidebar } from "@/components/app/sidebar";
import { GlobalSearch } from "@/components/app/global-search";
import { ReachDock } from "@/components/app/reach-dock";
import { Toaster } from "@/components/app/toast";
import { Reminders } from "@/components/app/reminders";
import { ConfirmHost } from "@/components/app/lead-bits";
import { useSettings, loadAccount, resetAccount } from "@/lib/store";
import { Button } from "@/components/ui/button";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const [s] = useSettings();
  useEffect(() => {
    const c = document.documentElement.classList;
    c.toggle("cream", s.theme === "cream");
    c.toggle("dark", s.theme !== "cream");
  }, [s.theme]);
  // Nothing renders until the account settings are in, so no page sees default caps or work days.
  const [load, setLoad] = useState<{ ready: boolean; error?: string }>({ ready: false });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    loadAccount().then(() => { if (alive) setLoad({ ready: true }); }, (e: Error) => { if (alive) setLoad({ ready: false, error: e.message }); });
    return () => { alive = false; resetAccount(); };
  }, [attempt]);
  if (!load.ready) return (
    <div className="flex h-screen flex-col items-center justify-center gap-3 p-4 text-center text-sm text-muted-foreground">
      {load.error
        ? <><p role="alert">Could not load your settings: {load.error}</p><Button size="sm" onClick={() => { setLoad({ ready: false }); setAttempt(a => a + 1); }}>Retry</Button></>
        : <p role="status">Loading…</p>}
    </div>
  );
  return (
    <div className="flex h-screen overflow-hidden">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-12 shrink-0 items-center gap-3 border-b border-border px-4"><GlobalSearch /></header>
        <main className="min-h-0 flex-1 overflow-auto p-4">{children}</main>
      </div>
      <ReachDock />
      <Toaster />
      <ConfirmHost />
      <Reminders />
    </div>
  );
}
