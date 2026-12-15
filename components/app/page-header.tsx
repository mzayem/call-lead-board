"use client";
import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type PageTab = { label: string; href: string; active?: boolean };
export function PageHeader({ title, actions, tabs, subtitle }: { title: ReactNode; actions?: ReactNode; tabs?: PageTab[]; subtitle?: ReactNode }) {
  return (
    <div className="mb-3 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><h1 className="text-xl font-semibold tracking-tight">{title}</h1>{subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}</div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {tabs && tabs.length > 0 && (
        <nav className="flex gap-1 border-b border-border" aria-label="Sections">
          {tabs.map(t => (
            <Link key={t.href + t.label} href={t.href} aria-current={t.active ? "page" : undefined}
              className={cn("-mb-px border-b-2 px-3 py-1.5 text-sm", t.active ? "border-primary font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}>{t.label}</Link>
          ))}
        </nav>
      )}
    </div>
  );
}
