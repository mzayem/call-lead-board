"use client";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export type SelectOption = { value: string; label: string };

/** Native select with the app's look (value + onChange(string)). The browser handles opening and closing, so it always closes on pick or outside click. */
export function SelectField({ value, onChange, options, label, placeholder, className, id, disabled }: {
  value: string; onChange: (v: string) => void; options: SelectOption[]; label?: string; placeholder?: string; className?: string; id?: string; disabled?: boolean;
}) {
  const known = options.some(o => o.value === value);
  return (
    <span className={cn("relative inline-flex w-fit", className)}>
      <select id={id} aria-label={label} value={value} disabled={disabled} onChange={e => onChange(e.target.value)}
        className="h-8 max-md:h-11 w-full min-w-0 cursor-pointer appearance-none rounded-field border border-input bg-muted py-0 pr-8 pl-3 text-sm text-foreground outline-none transition-[color,box-shadow] duration-200 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50">
        {!known && <option value={value} disabled hidden>{placeholder ?? ""}</option>}
        {options.map(o => <option key={o.value} value={o.value} className="bg-popover text-popover-foreground">{o.label}</option>)}
      </select>
      <ChevronDown aria-hidden className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
    </span>
  );
}
