"use client";
import { useState } from "react";
import { Copy, Check } from "lucide-react";
import type { Lead } from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { callWindowPK } from "@/lib/leadScoring";
import { toast } from "@/components/app/toast";

export const PRIORITY_LABEL: Record<string, string> = { P1: "P1 Hot", P2: "P2 Warm", P3: "P3 Cold" };
const PRIORITY_CLS: Record<string, string> = {
  P1: "bg-destructive/20 text-destructive border-destructive/30",
  P2: "bg-primary/20 text-primary border-primary/30",
  P3: "bg-muted text-muted-foreground border-border",
};

export function PriorityBadge({ p }: { p?: string | null }) {
  if (!p) return <span className="text-xs text-muted-foreground">-</span>;
  return <Badge variant="outline" className={`h-4 text-[11px] ${PRIORITY_CLS[p] ?? ""}`}>{PRIORITY_LABEL[p] ?? p}</Badge>;
}

export function isUsDst(d = new Date()): boolean {
  const y = d.getFullYear();
  const nth = (month: number, dow: number, n: number) => { const f = new Date(y, month, 1); return 1 + ((7 + dow - f.getDay()) % 7) + (n - 1) * 7; };
  const start = new Date(y, 2, nth(2, 0, 2), 2); // 2nd Sunday of March
  const end = new Date(y, 10, nth(10, 0, 1), 2); // 1st Sunday of November
  return d >= start && d < end;
}

export function callWindow(l: Pick<Lead, "state" | "city" | "timezone">): string {
  try { return callWindowPK(l.state ?? "", l.city ?? "", l.timezone ?? "", isUsDst()) || ""; } catch { return ""; }
}

export function CopyBtn({ text, label = "Copy", className = "" }: { text: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <Button type="button" variant="outline" size="xs" className={className} aria-label={label} onClick={() => {
      navigator.clipboard?.writeText(text).then(() => toast.success("Copied")).catch(() => {});
      setDone(true); setTimeout(() => setDone(false), 1200);
    }}>{done ? <Check /> : <Copy />}{label}</Button>
  );
}
