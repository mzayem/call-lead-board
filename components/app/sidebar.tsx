"use client";
import { toast } from "@/components/app/toast";
import { useEffect } from "react";
import { LogoMark } from "@/components/app/logo";
import { authClient } from "@/lib/auth/client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Home, Users, ListChecks, BellRing, Handshake, BadgeCheck, Search, Settings as Cog, PanelLeftClose, LogOut, Sun, Moon, UserCircle, Bell, Gauge } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { SCOPES } from "@/lib/constants";
import { useSettings, flushAccount } from "@/lib/store";
import { confirmDialog } from "@/components/app/lead-bits";
import { useApiData } from "@/hooks/use-api-data";
import type { Lead } from "@/lib/types";
import { emailsSentToday } from "@/lib/client";
import { useNow } from "@/hooks/use-now";

type Stats = { byStage?: Record<string, number>; followUps?: { open: number; overdue: number }; due?: number };

const ITEMS = [
  { href: "/dashboard", label: "Home", icon: Home },
  { href: "/prospecting", label: "All Accounts", icon: Users, badge: "accounts" },
  { href: "/sequence", label: "Sequence", icon: ListChecks, badge: "due" },
  { href: "/follow-ups", label: "Follow Ups", icon: BellRing, badge: "overdue" },
  { href: "/opportunities", label: "Opportunities & Trials", icon: Handshake },
  { href: "/customers", label: "Customers", icon: BadgeCheck },
  { href: "/import", label: "Find Leads", icon: Search },
];

export function Sidebar() {
  const path = usePathname();
  const [settings, setSettings] = useSettings();
  const collapsed = settings.sidebarCollapsed;
  const toggle = () => setSettings(s => ({ ...s, sidebarCollapsed: !s.sidebarCollapsed }));
  useEffect(() => {
    const h = (e: KeyboardEvent) => { const t = e.target as HTMLElement; if (e.key === "[" && !e.metaKey && !e.ctrlKey && !/INPUT|TEXTAREA|SELECT/.test(t.tagName) && !t.isContentEditable) toggle(); };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  });
  const { data: stats } = useApiData<Stats>(`/api/leads/stats?since=${encodeURIComponent(new Date(new Date().setHours(0, 0, 0, 0)).toISOString())}`);
  const counts: Record<string, number> = {
    accounts: SCOPES.accounts.reduce((n, s) => n + (stats?.byStage?.[s] ?? 0), 0),
    due: stats?.due ?? 0,
    overdue: stats?.followUps?.overdue ?? 0,
  };
  return (
    <aside className={cn("flex shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground transition-[width]", collapsed ? "w-14" : "w-52")}>
      <div className={cn("flex h-12 items-center px-3", collapsed ? "justify-center" : "justify-between gap-2")}>
        {collapsed ? (
          <button onClick={toggle} aria-label="Expand sidebar" title="Expand sidebar (press [)" className="rounded-lg p-1 hover:bg-sidebar-accent"><LogoMark className="h-6" /></button>
        ) : (
          <>
            <span className="flex min-w-0 items-center gap-2"><LogoMark className="h-6 shrink-0" /><span className="truncate font-semibold">Dispatch <span className="text-primary">Desk</span></span></span>
            <button onClick={toggle} aria-label="Collapse sidebar" title="Collapse sidebar (press [)" className="rounded-lg p-1.5 text-muted-foreground hover:bg-sidebar-accent"><PanelLeftClose className="size-4.5" /></button>
          </>
        )}
      </div>
      <nav className="flex flex-1 flex-col gap-0.5 px-2 py-1" aria-label="Main">
        {ITEMS.map(i => {
          const active = path === i.href || path.startsWith(i.href + "/");
          const n = i.badge ? counts[i.badge] : 0;
          return (
            <Link key={i.href} href={i.href} title={collapsed ? i.label : undefined} aria-current={active ? "page" : undefined}
              className={cn("relative flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-sm hover:bg-sidebar-accent", active && "bg-primary/15 font-semibold text-primary hover:bg-primary/20")}>
              <i.icon className={cn("size-4.5 shrink-0", active && "text-primary")} />
              {!collapsed && <span className="flex-1 truncate">{i.label}</span>}
              {n > 0 && (collapsed
                ? <span className="absolute top-0.5 right-0.5 min-w-4 rounded-full bg-primary px-1 text-center text-[10px] leading-4 font-semibold text-primary-foreground">{n > 99 ? "99+" : n}</span>
                : <span className={cn("rounded-full px-1.5 text-xs tabular-nums", i.badge === "overdue" ? "bg-destructive/20 text-destructive" : "bg-primary/20 text-primary")}>{n}</span>)}
            </Link>
          );
        })}
      </nav>
      <div className="flex flex-col gap-0.5 border-t border-sidebar-border px-2 py-2">
        <UsagePopover collapsed={collapsed} />
        <NotificationsPopover collapsed={collapsed} />
        <Link href="/settings" title={collapsed ? "Settings" : undefined} className={cn("flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-sm hover:bg-sidebar-accent", path.startsWith("/settings") && "bg-primary/15 font-semibold text-primary hover:bg-primary/20")}>
          <Cog className="size-4.5 shrink-0" />{!collapsed && <span>Settings</span>}
        </Link>
        <ThemeToggle collapsed={collapsed} />
        <AccountMenu collapsed={collapsed} />
      </div>
    </aside>
  );
}

const rowBtn = "flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-sm hover:bg-sidebar-accent outline-none";

function Meter({ label, value, cap }: { label: string; value: number; cap: number }) {
  const pct = Math.min(100, cap ? (value / cap) * 100 : 0);
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-sm"><span>{label}</span><span className="tabular-nums text-muted-foreground">{value} / {cap}</span></div>
      <div className="h-2 overflow-hidden rounded-full bg-muted"><div className={cn("h-full rounded-full", pct >= 100 ? "bg-destructive" : "bg-primary")} style={{ width: `${pct}%` }} /></div>
    </div>
  );
}

function UsagePopover({ collapsed }: { collapsed: boolean }) {
  const [s] = useSettings();
  const from = new Date(); from.setHours(0, 0, 0, 0);
  const { data } = useApiData<{ total: number }>(`/api/activity?type=call&from=${encodeURIComponent(from.toISOString())}&limit=1`);
  return (
    <Popover>
      <PopoverTrigger className={rowBtn} title="Usage"><Gauge className="size-4.5 shrink-0" />{!collapsed && <span>Usage</span>}</PopoverTrigger>
      <PopoverContent side="right" align="end" className="w-64">
        <p className="font-medium">Today</p>
        <Meter label="Emails" value={emailsSentToday()} cap={s.dailyEmailCap} />
        <Meter label="Calls" value={data?.total ?? 0} cap={s.dailyCallCap} />
      </PopoverContent>
    </Popover>
  );
}

function NotificationsPopover({ collapsed }: { collapsed: boolean }) {
  const { data } = useApiData<{ rows: Lead[] }>("/api/leads?followUp=has&per=50&sort=followUpAt&dir=asc");
  const now = useNow(30000)?.getTime() ?? 0;
  const lim = now + 2 * 3600000;
  const rows = (data?.rows ?? []).filter(l => l.followUpAt && new Date(l.followUpAt).getTime() <= lim);
  return (
    <Popover>
      <PopoverTrigger className={cn(rowBtn, "relative")} title="Notifications">
        <Bell className="size-4.5 shrink-0" />{!collapsed && <span className="flex-1 text-left">Notifications</span>}
        {rows.length > 0 && <span className={cn("rounded-full bg-primary px-1.5 text-xs text-primary-foreground", collapsed && "absolute top-0.5 right-0.5 px-1 text-[10px]")}>{rows.length}</span>}
      </PopoverTrigger>
      <PopoverContent side="right" align="end" className="w-80 gap-2">
        <p className="font-medium">Follow-ups due within 2h</p>
        {rows.length === 0 && <p className="text-muted-foreground">Nothing due. You are caught up.</p>}
        <ul className="max-h-72 space-y-1 overflow-auto">
          {rows.map(l => {
            const late = new Date(l.followUpAt!).getTime() < now;
            return (
              <li key={l.id}><Link href={`/prospecting/${l.id}`} className="block rounded-md p-2 hover:bg-muted">
                <div className="truncate font-medium">{l.company}</div>
                <div className={cn("text-xs", late ? "text-destructive" : "text-muted-foreground")}>{late ? "Overdue · " : ""}{new Date(l.followUpAt!).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", hour12: true })}</div>
              </Link></li>
            );
          })}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

function ThemeToggle({ collapsed }: { collapsed: boolean }) {
  const [s, setS] = useSettings();
  const light = s.theme === "cream";
  return (
    <button type="button" className={rowBtn} title={light ? "Switch to dark mode" : "Switch to light mode"} aria-label="Toggle theme" onClick={() => setS(p => ({ ...p, theme: light ? "dark" : "cream" }))}>
      {light ? <Moon className="size-4.5 shrink-0" /> : <Sun className="size-4.5 shrink-0" />}
      {!collapsed && <span className="truncate">{light ? "Dark mode" : "Light mode"}</span>}
    </button>
  );
}

function AccountMenu({ collapsed }: { collapsed: boolean }) {
  const [s, setS] = useSettings();
  const router = useRouter();
  const toCream = s.theme !== "cream";
  async function logout() { if (!(await flushAccount()) && !(await confirmDialog("Some settings could not be saved. Sign out and lose those changes?"))) return; const t = toast.loading("Signing out…"); try { await authClient.signOut(); } catch { /* ignore */ } t.dismiss(); router.push("/auth/sign-in"); router.refresh(); }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className={rowBtn} title="Account"><UserCircle className="size-4.5 shrink-0" />{!collapsed && <span className="truncate">{s.userName || "Account"}</span>}</DropdownMenuTrigger>
      <DropdownMenuContent side="right" align="end" className="w-52">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{s.userName || "Account"}</DropdownMenuLabel>
          <DropdownMenuItem onClick={() => setS(p => ({ ...p, theme: toCream ? "cream" : "dark" }))}>{toCream ? <Sun className="size-4" /> : <Moon className="size-4" />}{toCream ? "Cream theme" : "Dark theme"}</DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={logout}><LogOut className="size-4" />Log out</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
