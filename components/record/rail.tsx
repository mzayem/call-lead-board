"use client";
import { useCallback, useEffect, useState } from "react";
import { ChevronDown, ChevronRight, Pencil, Trash2 } from "lucide-react";
import type { Activity, Lead } from "@/lib/types";
import { api, logCall, logMessage, toQuery } from "@/lib/client";
import { notifyChanged, onChanged, useSettings } from "@/lib/store";
import { DISPOSITIONS, DISP_LABEL, EQUIP_LABEL } from "@/lib/constants";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Textarea } from "@/components/ui/textarea";
import { SelectField } from "@/components/app/select-field";
import { confirmDialog } from "@/components/app/lead-bits";
import { toast } from "@/components/app/toast";
import { REGION_OF } from "@/components/market/regions";

const FILTERS = ["All", "Calls", "Emails", "Texts", "Other"] as const;
const typeOf = (t: string) =>
  t === "call"
    ? "Calls"
    : t === "email"
      ? "Emails"
      : t === "text"
        ? "Texts"
        : "Other";

function MarketStrip({ lead }: { lead: Lead }) {
  const [s] = useSettings();
  const [areas, setAreas] = useState<Record<string, number>>({});
  useEffect(() => {
    api<{ areas?: { area: string; latest: number | null }[] }>(
      "/api/market/diesel",
    )
      .then((j) => {
        const m: Record<string, number> = {};
        for (const a of j.areas ?? [])
          if (typeof a.latest === "number") m[a.area] = a.latest;
        setAreas(m);
      })
      .catch(() => {});
  }, []);
  const price =
    (lead.state ? areas[REGION_OF[lead.state]] : undefined) ??
    areas.NUS ??
    s.manualDiesel;
  const diesel = price != null ? `$${Number(price).toFixed(2)}` : "";
  const eq = lead.equipment[0];
  const key =
    eq === "dry_van"
      ? "van"
      : eq === "reefer"
        ? "reefer"
        : eq === "flatbed"
          ? "flatbed"
          : null;
  const rate = key ? s.spotRates[key] : null;
  const dv = diesel;
  return (
    <div className="grid grid-cols-2 gap-2 text-xs">
      <div className="rounded-md border border-border bg-card p-2">
        <div className="text-muted-foreground">
          Spot rate{eq ? ` · ${EQUIP_LABEL[eq] ?? eq}` : ""}
        </div>
        <div className="text-sm font-semibold">
          {rate != null ? `$${Number(rate).toFixed(2)}/mi` : "n/a"}
        </div>
      </div>
      <div className="rounded-md border border-border bg-card p-2">
        <div className="text-muted-foreground">
          Diesel{lead.state ? ` · ${lead.state}` : ""}
        </div>
        <div className="text-sm font-semibold">{dv || "n/a"}</div>
      </div>
    </div>
  );
}

export function Rail({ lead }: { lead: Lead }) {
  const [rows, setRows] = useState<Activity[]>([]);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("All");
  const [open, setOpen] = useState<string | null>(null);
  const [edit, setEdit] = useState<{ id: string; text: string } | null>(null);
  const [lt, setLt] = useState("call");
  const [ld, setLd] = useState("connected");
  const [ln, setLn] = useState("");
  const [lr, setLr] = useState("sent");
  const load = useCallback(() => {
    api<{ rows: Activity[] }>(
      `/api/activity?${toQuery({ leadId: lead.id, limit: 200 })}`,
    )
      .then((r) => setRows(r.rows))
      .catch(() => {});
  }, [lead.id]);
  useEffect(() => {
    load();
    return onChanged(load);
  }, [load]);
  const counts = {
    calls: rows.filter((r) => r.type === "call").length,
    emails: rows.filter((r) => r.type === "email").length,
    texts: rows.filter((r) => r.type === "text").length,
  };
  const shown = rows.filter(
    (r) => filter === "All" || typeOf(r.type) === filter,
  );
  const body = (a: Activity) => a.body || a.note || a.subject || "";
  async function saveEdit() {
    if (!edit) return;
    const a = rows.find((r) => r.id === edit.id);
    if (!a) return;
    try {
      await api(`/api/activity/${edit.id}`, {
        method: "PATCH",
        json:
          a.type === "email" || a.body
            ? { body: edit.text }
            : { note: edit.text },
      });
      notifyChanged();
      setEdit(null);
    } catch (e) {
      toast.error((e as Error).message);
    }
  }
  async function del(id: string) {
    if (!(await confirmDialog("Delete this activity entry?"))) return;
    try {
      await api(`/api/activity/${id}`, { method: "DELETE" });
      notifyChanged();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }
  async function manual() {
    try {
      if (lt === "call")
        await logCall(lead, { disposition: ld, note: ln || undefined });
      else
        await logMessage(lead, {
          type: lt as "email" | "text",
          result: lr,
          note: ln || undefined,
        });
      setLn("");
      setLr("sent");
      toast.success("Logged");
    } catch (e) {
      toast.error((e as Error).message);
    }
  }
  return (
    <div className="space-y-3">
      <MarketStrip lead={lead} />
      <div className="rounded-md border border-border bg-card p-2 space-y-2">
        <div className="text-xs font-semibold">Log a call, email or text</div>
        <div className="flex gap-2">
          <SelectField
            label="Activity type"
            className="w-full"
            value={lt}
            onChange={setLt}
            options={[
              { value: "call", label: "Call" },
              { value: "email", label: "Email" },
              { value: "text", label: "Text" },
            ]}
          />
          {lt === "call" && (
            <SelectField
              label="Disposition"
              className="w-full"
              value={ld}
              onChange={setLd}
              options={DISPOSITIONS.map((d) => ({
                value: d.code,
                label: d.label,
              }))}
            />
          )}
          {lt !== "call" && (
            <SelectField
              label="Result"
              className="w-full"
              value={lr}
              onChange={setLr}
              options={[
                { value: "sent", label: "I sent it" },
                { value: "replied", label: "They replied" },
                { value: "interested", label: "They replied: interested" },
                {
                  value: "not_interested",
                  label: "They replied: not interested",
                },
              ]}
            />
          )}
        </div>
        <Textarea
          aria-label="Log note"
          className="min-h-14"
          placeholder="Note"
          value={ln}
          onChange={(e) => setLn(e.target.value)}
        />
        <Button size="sm" onClick={manual}>
          Log
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-1 text-xs">
        <span className="mr-1 text-muted-foreground">
          {counts.calls} calls · {counts.emails} emails · {counts.texts} texts
        </span>
        {FILTERS.map((f) => (
          <Chip key={f} active={filter === f} onClick={() => setFilter(f)}>
            {f}
          </Chip>
        ))}
      </div>
      <ul className="space-y-1">
        {shown.map((a) => {
          const isOpen = open === a.id;
          return (
            <li
              key={a.id}
              className="rounded-md border border-border bg-card text-xs"
            >
              <Button
                variant="ghost"
                size="sm"
                className="h-auto w-full justify-start gap-1 p-2 text-left text-xs font-normal"
                onClick={() => setOpen(isOpen ? null : a.id)}
                aria-expanded={isOpen}
              >
                {isOpen ? (
                  <ChevronDown className="size-3" />
                ) : (
                  <ChevronRight className="size-3" />
                )}
                <span className="font-medium capitalize">{a.type}</span>
                {a.disposition && (
                  <span className="text-muted-foreground">
                    · {DISP_LABEL[a.disposition] ?? a.disposition}
                  </span>
                )}
                <span className="ml-auto text-muted-foreground">
                  {new Date(a.at).toLocaleString([], {
                    month: "short",
                    day: "numeric",
                    hour: "numeric",
                    minute: "2-digit",
                    hour12: true,
                  })}
                </span>
              </Button>
              {isOpen && (
                <div className="space-y-1 border-t border-border p-2">
                  {a.subject && <div className="font-medium">{a.subject}</div>}
                  {edit?.id === a.id ? (
                    <div className="space-y-1">
                      <Textarea
                        aria-label="Edit entry text"
                        className="min-h-16"
                        value={edit.text}
                        onChange={(e) =>
                          setEdit({ id: a.id, text: e.target.value })
                        }
                      />
                      <div className="flex gap-1">
                        <Button size="xs" onClick={saveEdit}>
                          Save
                        </Button>
                        <Button
                          size="xs"
                          variant="ghost"
                          onClick={() => setEdit(null)}
                        >
                          Cancel
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="whitespace-pre-wrap text-muted-foreground">
                      {body(a) || "No details"}
                    </div>
                  )}
                  <div className="flex items-center gap-1 text-muted-foreground">
                    {a.by && <span>by {a.by}</span>}
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      aria-label="Edit entry"
                      className="ml-auto"
                      onClick={() =>
                        setEdit({ id: a.id, text: a.body ?? a.note ?? "" })
                      }
                    >
                      <Pencil />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      aria-label="Delete entry"
                      className="hover:text-destructive"
                      onClick={() => del(a.id)}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
        {!shown.length && (
          <li className="text-xs text-muted-foreground">No activity yet.</li>
        )}
      </ul>
    </div>
  );
}
