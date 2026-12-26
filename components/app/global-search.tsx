"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/client";
import type { Lead } from "@/lib/types";
import { useDebounced } from "@/hooks/use-debounced";
import { StagePill } from "./lead-bits";

export function GlobalSearch() {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<Lead[]>([]);
  const [open, setOpen] = useState(false);
  const dq = useDebounced(q.trim(), 250);
  const box = useRef<HTMLDivElement>(null);
  if (!dq && rows.length) setRows([]);
  useEffect(() => {
    if (!dq) return;
    let alive = true;
    api<{ rows: Lead[] }>(`/api/leads?q=${encodeURIComponent(dq)}&per=8`).then(r => { if (alive) setRows(r.rows); }).catch(() => {});
    return () => { alive = false; };
  }, [dq]);
  useEffect(() => {
    const f = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", f); return () => document.removeEventListener("mousedown", f);
  }, []);
  const go = (id: string) => { setOpen(false); setQ(""); router.push(`/prospecting/${id}`); };
  return (
    <div ref={box} className="relative w-full max-w-md">
      <Search className="pointer-events-none absolute top-2 left-2.5 size-4 text-muted-foreground" />
      <Input aria-label="Search leads" placeholder="Search company, owner, phone, email, DOT, MC, city" className="pl-8" value={q}
        onChange={e => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)}
        onKeyDown={e => { if (e.key === "Enter" && rows[0]) go(rows[0].id); if (e.key === "Escape") setOpen(false); }} />
      {open && dq && (
        <ul className="absolute top-9 right-0 left-0 z-50 max-h-96 overflow-auto rounded-xl border border-border bg-popover p-1 shadow-lg" role="listbox">
          {rows.length === 0 && <li className="p-2 text-sm text-muted-foreground">No matches</li>}
          {rows.map(l => (
            <li key={l.id}><Button type="button" variant="ghost" onClick={() => go(l.id)} className="h-auto w-full justify-start gap-2 rounded-md px-2 py-1.5 text-left font-normal">
              <span className="min-w-0 flex-1"><span className="block truncate font-medium">{l.company}</span>
                <span className="block truncate text-xs text-muted-foreground">{[l.ownerName, l.state, l.phone, l.dotNumber && "DOT " + l.dotNumber].filter(Boolean).join(" · ")}</span></span>
              <StagePill stage={l.stage} />
            </Button></li>
          ))}
        </ul>
      )}
    </div>
  );
}
