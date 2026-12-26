"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Sidebar } from "@/components/app/sidebar";
import { TopBar } from "@/components/app/top-bar";
import { MobileNav } from "@/components/app/mobile-nav";
import { ReachDock } from "@/components/app/reach-dock";
import { Toaster } from "@/components/app/toast";
import { Reminders } from "@/components/app/reminders";
import { ConfirmHost } from "@/components/app/lead-bits";
import { useSettings, loadAccount, resetAccount } from "@/lib/store";
import { Button } from "@/components/ui/button";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const [s] = useSettings();
  const onLead = /^\/(prospecting|sequence)\/[^/]+$/.test(usePathname());
  useEffect(() => {
    const c = document.documentElement.classList;
    c.toggle("dark", s.theme !== "light");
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
    <div className="flex h-dvh gap-3 overflow-hidden p-3 max-md:flex-col max-md:gap-2 max-md:p-2 max-md:pt-[max(8px,env(safe-area-inset-top))] max-md:pb-[max(8px,env(safe-area-inset-bottom))]">
      <Sidebar />
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col gap-2">
        <TopBar />
        {/* the dock floats over the page; this room at the end lets the last row scroll clear of it */}
        <main className={`min-h-0 flex-1 overflow-auto ${onLead ? "md:pb-[calc(var(--dock-h,64px)+24px)]" : "pb-[calc(var(--dock-h,64px)+24px)]"}`}>{children}</main>
        <ReachDock />
      </div>
      <MobileNav />
      <Toaster />
      <ConfirmHost />
      <Reminders />
    </div>
  );
}
