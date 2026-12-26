"use client";
import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, Settings as Cog } from "lucide-react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { AccountMenu, NAV, NavLink, NotificationsPopover, UsagePopover, isActive, useNavCounts } from "./sidebar";

const BAR = ["/dashboard", "/sequence", "/follow-ups", "/prospecting"];
const items = NAV.flatMap((g) => g.items);
const tab = "squash relative flex min-h-12 flex-1 flex-col items-center justify-center gap-0.5 rounded-btn text-xs whitespace-nowrap outline-none";

export function MobileNav() {
  const path = usePathname();
  const counts = useNavCounts();
  const [more, setMore] = useState(false);
  const main = BAR.map((href) => items.find((i) => i.href === href)!);
  const rest = items.filter((i) => !BAR.includes(i.href));
  const close = () => setMore(false);
  return (
    <nav aria-label="Main" className="glass mx-3 flex shrink-0 gap-0.5 rounded-card px-2 py-1 md:hidden">
      {main.map((i) => {
        const active = isActive(path, i.href);
        const due = (i.badge === "due" && counts.due) || (i.badge === "overdue" && counts.overdue) || 0;
        return (
          <Link key={i.href} href={i.href} aria-current={active ? "page" : undefined} className={cn(tab, active && "bg-primary/12 font-semibold text-primary")}>
            <i.icon className="size-5" />
            {i.href === "/prospecting" ? "Accounts" : i.label}
            {due > 0 && <span className="absolute top-0.5 right-2 rounded-[999px] bg-primary/35 px-1 text-xs font-semibold text-foreground">{due > 99 ? "99+" : due}</span>}
          </Link>
        );
      })}
      <button type="button" className={tab} onClick={() => setMore(true)}><Menu className="size-5" />More</button>
      <Sheet open={more} onOpenChange={setMore}>
        <SheetContent side="bottom" className="max-h-[80dvh] gap-1 overflow-y-auto rounded-t-card p-3">
          <SheetTitle className="px-3 pb-1">More</SheetTitle>
          {rest.map((i) => <NavLink key={i.href} item={i} onNavigate={close} />)}
          <Link href="/settings" onClick={close} className="flex min-h-11 items-center gap-3 rounded-btn px-3 text-sm"><Cog className="size-4.5" />Settings</Link>
          <UsagePopover collapsed={false} side="top" />
          <NotificationsPopover collapsed={false} side="top" />
          <AccountMenu collapsed={false} side="top" />
        </SheetContent>
      </Sheet>
    </nav>
  );
}
