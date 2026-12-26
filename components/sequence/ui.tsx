"use client";
import * as React from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { SelectField } from "@/components/app/select-field";
import { cn } from "cn";
import { api } from "@/lib/client";
import { EMAIL_FULL, useEmailFull } from "@/lib/mail-queue";
import type { Lead } from "@/lib/types";

export type Opt = { value: string; label: string };

/** Dense select (native, see SelectField). */
export function Sel({
  value,
  onChange,
  options,
  placeholder,
  label,
  className,
  disabled,
}: {
  value: string;
  onChange: (v: string) => void;
  options: Opt[];
  placeholder?: string;
  label?: string;
  className?: string;
  disabled?: boolean;
}) {
  return (
    <SelectField
      value={value}
      onChange={onChange}
      options={options}
      label={label}
      disabled={disabled}
      placeholder={placeholder}
      className={cn("w-full", className)}
    />
  );
}

export function Field({
  label,
  children,
  className = "",
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label
      className={cn(
        "flex flex-col gap-1 text-xs text-muted-foreground",
        className,
      )}
    >
      <span>{label}</span>
      {children}
    </label>
  );
}

export function Modal({
  open,
  onClose,
  title,
  children,
  wide,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
    >
      <DialogContent
        className={`max-h-[90vh] overflow-y-auto ${wide ? "sm:max-w-3xl" : "sm:max-w-lg"}`}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}

/** Insert text at the cursor of a controlled input/textarea. */
export function insertAt(
  el: HTMLInputElement | HTMLTextAreaElement | null,
  value: string,
  text: string,
  set: (v: string) => void,
) {
  if (!el) {
    set(value + text);
    return;
  }
  const s = el.selectionStart ?? value.length,
    e = el.selectionEnd ?? value.length;
  set(value.slice(0, s) + text + value.slice(e));
  requestAnimationFrame(() => {
    el.focus();
    const p = s + text.length;
    el.setSelectionRange(p, p);
  });
}

export const MERGE_FIELDS = [
  "name",
  "first",
  "email",
  "phone",
  "company",
  "state",
  "where",
  "mc",
  "dot",
  "trucks",
  "dispatcher",
  "trucksText",
  "myPhone",
  "equipment",
  "equipmentLine",
  "city",
  "owner",
  "authorityAge",
  "leadType",
  "dispatcherCompany",
];
export const SAMPLE_LEAD: Partial<Lead> = {
  ownerName: "Mike Johnson",
  company: "Johnson Hauling LLC",
  email: "mike@example.com",
  phone: "5551234567",
  state: "OH",
  mcNumber: "123456",
  dotNumber: "1234567",
  trucks: 3,
};

export const isEmail = (s?: string | null) =>
  !!s && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.trim());

export function localTime(tz?: string | null) {
  const map: Record<string, string> = {
    EST: "America/New_York",
    CST: "America/Chicago",
    MST: "America/Denver",
    PST: "America/Los_Angeles",
    AKST: "America/Anchorage",
    HST: "Pacific/Honolulu",
  };
  if (!tz || !map[tz]) return "";
  try {
    return new Date().toLocaleTimeString("en-US", {
      timeZone: map[tz],
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

export async function searchLeads(q: string, extra = ""): Promise<Lead[]> {
  const r = await api<{ rows: Lead[] }>(
    `/api/leads?q=${encodeURIComponent(q)}&per=15${extra}`,
  );
  return r.rows;
}

/** Debounced lead picker. */
export function LeadPicker({
  onPick,
  stages,
  placeholder = "Search carrier...",
}: {
  onPick: (l: Lead) => void;
  stages?: string;
  placeholder?: string;
}) {
  const [q, setQ] = React.useState("");
  const [rows, setRows] = React.useState<Lead[]>([]);
  React.useEffect(() => {
    const t = setTimeout(() => {
      searchLeads(q, stages ? `&stages=${stages}` : "")
        .then(setRows)
        .catch(() => setRows([]));
    }, 250);
    return () => clearTimeout(t);
  }, [q, stages]);
  return (
    <div className="space-y-1">
      <Input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={placeholder}
        aria-label="Search carriers"
      />
      <div className="max-h-40 overflow-y-auto rounded-lg border border-border">
        {rows.length === 0 && (
          <div className="p-2 text-xs text-muted-foreground">No matches</div>
        )}
        {rows.map((l) => (
          <Button
            key={l.id}
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onPick(l)}
            className="h-auto w-full justify-between rounded-none px-2 py-1 text-left font-normal"
          >
            <span>
              {l.ownerName || l.company}{" "}
              <span className="text-muted-foreground">· {l.company}</span>
            </span>
            <span className="text-xs text-muted-foreground">
              {l.email || "no email"}
            </span>
          </Button>
        ))}
      </div>
    </div>
  );
}

export const THEMES = {
  cream: {
    bg: "#faf6ec",
    fg: "#1f1a12",
    card: "#fffdf7",
    border: "#e4dcc6",
    accent: "#d9731a",
    muted: "#7a705c",
  },
  white: {
    bg: "#ffffff",
    fg: "#111827",
    card: "#f9fafb",
    border: "#e5e7eb",
    accent: "#2563eb",
    muted: "#6b7280",
  },
  dark: {
    bg: "#111114",
    fg: "#f2f2f3",
    card: "#1b1b20",
    border: "#2c2c33",
    accent: "#f08a24",
    muted: "#9a9aa5",
  },
} as const;

/** Replacement for window.prompt: small dialog with one email input. */
export function PromptDialog({
  open,
  title,
  label,
  onSubmit,
  onClose,
}: {
  open: boolean;
  title: string;
  label: string;
  onSubmit: (v: string) => void;
  onClose: () => void;
}) {
  const [v, setV] = React.useState("");
  const [wasOpen, setWasOpen] = React.useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (open) setV("");
  }
  const emailFull = useEmailFull();
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
    >
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit(v.trim());
          }}
        >
          <Field label={label}>
            <Input
              type="email"
              autoFocus
              value={v}
              onChange={(e) => setV(e.target.value)}
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={emailFull || !v.trim()}>
              {emailFull ? EMAIL_FULL : "Send"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
