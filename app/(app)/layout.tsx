"use client";
import { useEffect } from "react";
import { Sidebar } from "@/components/app/sidebar";
import { GlobalSearch } from "@/components/app/global-search";
import { ReachDock } from "@/components/app/reach-dock";
import { Toaster } from "@/components/app/toast";
import { Reminders } from "@/components/app/reminders";
import { ConfirmHost } from "@/components/app/lead-bits";
import { useSettings } from "@/lib/store";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const [s] = useSettings();
  useEffect(() => {
    const c = document.documentElement.classList;
    c.toggle("cream", s.theme === "cream");
    c.toggle("dark", s.theme !== "cream");
  }, [s.theme]);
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
