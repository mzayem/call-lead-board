"use client";
import { useMediaQuery } from "@/hooks/use-mobile";
import { toast } from "@/components/app/toast";
import { useEffect , useState } from "react";
import { LogoMark } from "@/components/app/logo";
import { authClient } from "@/lib/auth/client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Home, Users, ListChecks, BellRing, Handshake, BadgeCheck, Search, BarChart3, Settings as Cog, PanelLeftClose, LogOut, Sun, Moon, UserCircle, Bell, Gauge } from "lucide-react";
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
import { endCall } from "@/lib/call-session";
import { fmtDateTime } from "@/components/leads/util";
import { displayName } from "@/lib/format";

type Stats = { byStage?: Record<string, number>; followUps?: { open: number; overdue: number }; due?: number };

type Item = { href: string; label: string; icon: typeof Home; badge?: "accounts" | "due" | "overdue" };
export const NAV: { group: string; items: Item[] }[] = [
  { group: "Work", items: [
    { href: "/dashboard", label: "Home", icon: Home },
    { href: "/sequence", label: "Sequence", icon: ListChecks, badge: "due" },
    { href: "/follow-ups", label: "Follow Ups", icon: BellRing, badge: "overdue" },
  ] },
  { group: "Pipeline", items: [
    { href: "/prospecting", label: "All Accounts", icon: Users, badge: "accounts" },
    { href: "/opportunities", label: "Opportunities & Trials", icon: Handshake },
    { href: "/customers", label: "Customers", icon: BadgeCheck },
  ] },
  { group: "Grow", items: [
    { href: "/import", label: "Find Leads", icon: Search },
    { href: "/market", label: "Market Analysis", icon: BarChart3 },
  ] },
];

export const isActive = (path: string, href: string) => path === href || path.startsWith(href + "/");

/** Sidebar totals (neutral) and work that is due (amber). */
export function useNavCounts() {
  const { data: stats } = useApiData<Stats>(`/api/leads/stats?since=${encodeURIComponent(new Date(new Date().setHours(0, 0, 0, 0)).toISOString())}`);
  return {
    accounts: SCOPES.accounts.reduce((n, s) => n + (stats?.byStage?.[s] ?? 0), 0),
    due: stats?.due ?? 0,
    overdue: stats?.followUps?.overdue ?? 0,
  };
}

const row = "squash flex h-10 shrink-0 [@media(max-height:760px)]:h-8 w-full items-center gap-3 rounded-btn px-3 text-sm outline-none hover:bg-sidebar-accent max-md:min-h-11";
const on = "bg-primary/12 font-semibold text-primary hover:bg-primary/16";

export function NavLink({ item, count, collapsed, onNavigate }: { item: Item; count?: number; collapsed?: boolean; onNavigate?: () => void }) {
  const path = usePathname();
  const active = isActive(path, item.href);
  const due = item.badge === "due" || item.badge === "overdue";
  return (
    <Link href={item.href} onClick={onNavigate} title={collapsed ? item.label : undefined} aria-label={collapsed ? item.label : undefined} aria-current={active ? "page" : undefined}
      className={cn(row, "relative", collapsed && "justify-center px-0", active && on)}>
      <item.icon className="size-4.5 shrink-0" />
      {!collapsed && <span className="flex-1 truncate">{item.label}</span>}
      {!!count && (
        <span title={item.badge === "overdue" ? "Overdue follow-ups" : item.badge === "due" ? "Due today" : "Total"}
          className={cn("rounded-[999px] px-1.5 text-xs font-semibold tabular-nums", due ? "bg-primary/35 text-foreground" : "bg-secondary text-foreground", collapsed && "absolute -top-1.5 -right-1 px-1 text-xs leading-4 ring-2 ring-card")}>
          {collapsed && count > 99 ? "99+" : count}
        </span>
      )}
    </Link>
  );
}

export function Sidebar() {
  const path = usePathname();
  const [settings, setSettings] = useSettings();
  // below 1024px it starts as icons; opening it there does not change the saved setting
  const narrow = useMediaQuery("(max-width: 1023px)");
  const [wide, setWide] = useState(false);
  const collapsed = narrow ? !wide : settings.sidebarCollapsed;
  const toggle = () => narrow ? setWide(v => !v) : setSettings(s => ({ ...s, sidebarCollapsed: !s.sidebarCollapsed }));
  useEffect(() => {
    const h = (e: KeyboardEvent) => { const t = e.target as HTMLElement; if (e.key === "[" && !e.metaKey && !e.ctrlKey && !/INPUT|TEXTAREA|SELECT/.test(t.tagName) && !t.isContentEditable) toggle(); };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  });
  const counts = useNavCounts();
  return (
    <aside className={cn("glass flex min-h-0 shrink-0 flex-col rounded-card text-sidebar-foreground transition-[width] max-md:hidden", collapsed ? "w-16" : "w-60")}>
      <div className={cn("flex h-14 shrink-0 items-center px-3", collapsed ? "justify-center" : "justify-between gap-1")}>
        {collapsed ? (
          <button onClick={toggle} aria-label="Expand sidebar" title="Expand sidebar (press [)" className="squash rounded-btn p-1.5 hover:bg-sidebar-accent"><LogoMark className="h-5" /></button>
        ) : (
          <>
            <span className="flex items-center gap-2 pl-1 whitespace-nowrap"><LogoMark className="h-5 shrink-0" /><span className="text-base font-semibold tracking-tight">Dispatch Desk</span></span>
            <button onClick={toggle} aria-label="Collapse sidebar" title="Collapse sidebar (press [)" className="squash rounded-btn p-2 text-muted-foreground hover:bg-sidebar-accent"><PanelLeftClose className="size-4.5" /></button>
          </>
        )}
      </div>
      <nav className="min-h-0 flex-1 overflow-y-auto px-2" aria-label="Main">
        {NAV.map((g, i) => (
          <div key={g.group} className="flex flex-col gap-1 pb-3 [@media(max-height:760px)]:gap-0.5 [@media(max-height:760px)]:pb-1">
            {collapsed ? i > 0 && <hr className="mx-2 mb-1 border-border" /> : <p className="px-3 pt-1 text-xs text-muted-foreground">{g.group}</p>}
            {g.items.map(item => <NavLink key={item.href} item={item} count={item.badge ? counts[item.badge] : 0} collapsed={collapsed} />)}
          </div>
        ))}
      </nav>
      <div className="flex shrink-0 flex-col gap-1 border-t border-border p-2 [@media(max-height:760px)]:gap-0.5">
        <UsagePopover collapsed={collapsed} />
        <NotificationsPopover collapsed={collapsed} />
        <Link href="/settings" title={collapsed ? "Settings" : undefined} aria-label="Settings" className={cn(row, collapsed && "justify-center px-0", isActive(path, "/settings") && on)}>
          <Cog className="size-4.5 shrink-0" />{!collapsed && <span>Settings</span>}
        </Link>
        <AccountMenu collapsed={collapsed} />
      </div>
    </aside>
  );
}

function Meter({ label, value, cap }: { label: string; value: number; cap: number }) {
  const pct = Math.min(100, cap ? (value / cap) * 100 : 0);
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-sm"><span>{label}</span><span className="tabular-nums text-muted-foreground">{value} / {cap}</span></div>
      <div className="h-2 overflow-hidden rounded-full bg-secondary"><div className={cn("h-full rounded-full", pct >= 100 ? "bg-destructive" : "bg-primary")} style={{ width: `${pct}%` }} /></div>
    </div>
  );
}

type Place = { collapsed: boolean; side?: "right" | "top" };

export function UsagePopover({ collapsed, side = "right" }: Place) {
  const [s] = useSettings();
  const from = new Date(); from.setHours(0, 0, 0, 0);
  const { data } = useApiData<{ total: number }>(`/api/activity?type=call&from=${encodeURIComponent(from.toISOString())}&limit=1`);
  return (
    <Popover>
      <PopoverTrigger className={cn(row, collapsed && "justify-center px-0")} title="Usage" aria-label="Usage"><Gauge className="size-4.5 shrink-0" />{!collapsed && <span>Usage</span>}</PopoverTrigger>
      <PopoverContent side={side} align="end" className="w-64">
        <p className="font-medium">Today</p>
        <Meter label="Emails" value={emailsSentToday()} cap={s.dailyEmailCap} />
        <Meter label="Calls" value={data?.total ?? 0} cap={s.dailyCallCap} />
      </PopoverContent>
    </Popover>
  );
}

export function NotificationsPopover({ collapsed, side = "right" }: Place) {
  const { data } = useApiData<{ rows: Lead[] }>("/api/leads?followUp=has&per=50&sort=followUpAt&dir=asc");
  const now = useNow(30000)?.getTime() ?? 0;
  const lim = now + 2 * 3600000;
  const rows = (data?.rows ?? []).filter(l => l.followUpAt && new Date(l.followUpAt).getTime() <= lim);
  return (
    <Popover>
      <PopoverTrigger className={cn(row, "relative", collapsed && "justify-center px-0")} title="Notifications" aria-label="Notifications">
        <Bell className="size-4.5 shrink-0" />{!collapsed && <span className="flex-1 text-left">Notifications</span>}
        {rows.length > 0 && <span className={cn("rounded-[999px] bg-primary/35 px-1.5 text-xs font-semibold text-foreground", collapsed && "absolute -top-0.5 -right-0.5 px-1 text-xs")}>{rows.length}</span>}
      </PopoverTrigger>
      <PopoverContent side={side} align="end" className="w-80 gap-2">
        <p className="font-medium">Follow-ups due within 2h</p>
        {rows.length === 0 && <p className="text-muted-foreground">Nothing due. You are caught up.</p>}
        <ul className="max-h-72 space-y-1 overflow-auto">
          {rows.map(l => {
            const late = new Date(l.followUpAt!).getTime() < now;
            return (
              <li key={l.id}><Link href={`/prospecting/${l.id}`} className="block rounded-field p-2 hover:bg-accent">
                <div className="truncate font-medium">{displayName(l.company)}</div>
                <div className={cn("text-xs", late ? "text-destructive" : "text-muted-foreground")}>{late ? "Overdue, " : ""}{fmtDateTime(l.followUpAt)}</div>
              </Link></li>
            );
          })}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

export function AccountMenu({ collapsed, side = "right" }: Place) {
  const [s, setS] = useSettings();
  const router = useRouter();
  const toLight = s.theme !== "light";
  async function logout() { if (!(await flushAccount()) && !(await confirmDialog("Some settings could not be saved. Sign out and lose those changes?"))) return; const t = toast.loading("Signing out…"); try { await authClient.signOut(); } catch { /* ignore */ } endCall(); t.dismiss(); router.push("/auth/sign-in"); router.refresh(); }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className={cn(row, collapsed && "justify-center px-0")} title="Account" aria-label="Account"><UserCircle className="size-4.5 shrink-0" />{!collapsed && <span className="truncate">{s.userName || "Account"}</span>}</DropdownMenuTrigger>
      <DropdownMenuContent side={side} align="end" className="w-52">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{s.userName || "Account"}</DropdownMenuLabel>
          <DropdownMenuItem onClick={() => setS(p => ({ ...p, theme: toLight ? "light" : "dark" }))}>{toLight ? <Sun className="size-4" /> : <Moon className="size-4" />}{toLight ? "Light theme" : "Dark theme"}</DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={logout}><LogOut className="size-4" />Log out</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
