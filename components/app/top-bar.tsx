"use client";
import { GlobalSearch } from "./global-search";
import { localTime } from "./lead-bits";
import { useNow } from "@/hooks/use-now";
import { cn } from "@/lib/utils";

const ZONES = [["ET", "EST"], ["CT", "CST"], ["MT", "MST"], ["PT", "PST"]] as const;

export function TopBar() {
  const now = useNow(15000);
  return (
    // above the page so the search results are not covered by it
    <header className="glass relative z-30 flex h-14 shrink-0 items-center gap-3 rounded-card px-3 max-md:rounded-inner">
      <GlobalSearch />
      <ul className="ml-auto flex shrink-0 items-center gap-4 pr-2 max-lg:hidden" aria-label="Current time by US time zone">
        {ZONES.map(([label, code]) => {
          const t = now ? localTime(code, now) : null;
          return (
            <li key={code} title={t?.off ? "Outside 8am-9pm there" : "Fine to call"} className="flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="text-xs text-muted-foreground">{label}</span>
              <span className={cn("text-sm font-semibold tabular-nums", t?.off && "text-warning")}>{t?.text ?? "--:--"}</span>
            </li>
          );
        })}
      </ul>
    </header>
  );
}
