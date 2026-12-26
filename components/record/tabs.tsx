"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import type { Lead, LeadExtras } from "@/lib/types";
import { afterSend, api, logActivity, patchLead } from "@/lib/client";
import {
  EMAIL_FULL,
  queueMail,
  useEmailFull,
  useQueuedMail,
} from "@/lib/mail-queue";
import { setStore, useSettings, useStore } from "@/lib/store";
import {
  EQUIPMENT,
  EQUIP_LABEL,
  STAGES,
  STAGE_LABEL,
  STATE_NAMES,
  TZ_LIST,
} from "@/lib/constants";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import {
  Tabs as UiTabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
import { SelectField } from "@/components/app/select-field";
import { toast } from "@/components/app/toast";

export type Ctx = {
  lead: Lead;
  setField: (field: string, value: unknown) => Promise<void>;
  setFollowUp: (d: {
    date: string;
    time: string;
    priority: string;
    remind: boolean;
  }) => Promise<void>;
  enrich: () => Promise<void>;
  enriching: boolean;
  del: () => Promise<void>;
};
const L = ({ t, children }: { t: string; children: React.ReactNode }) => (
  <label className="block text-xs text-muted-foreground">
    {t}
    <div className="mt-0.5 text-foreground">{children}</div>
  </label>
);

function Inline({
  value,
  onSave,
  type = "text",
  label,
}: {
  value: string;
  onSave: (v: string) => void;
  type?: string;
  label: string;
}) {
  const [v, setV] = useState(value);
  const [prev, setPrev] = useState(value);
  if (prev !== value) {
    setPrev(value);
    setV(value);
  }
  const commit = () => {
    if (v !== value) onSave(v);
  };
  return (
    <Input
      aria-label={label}
      type={type}
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        if (e.key === "Escape") setV(value);
      }}
    />
  );
}

function Block({
  value,
  onSave,
  label,
}: {
  value: string;
  onSave: (v: string) => void;
  label: string;
}) {
  const [v, setV] = useState(value);
  const [prev, setPrev] = useState(value);
  if (prev !== value) {
    setPrev(value);
    setV(value);
  }
  return (
    <Textarea
      aria-label={label}
      className="min-h-16"
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => {
        if (v !== value) onSave(v);
      }}
    />
  );
}

const monthsOld = (d: string | null) => {
  if (!d) return null;
  const t = new Date(d);
  if (isNaN(+t)) return null;
  return Math.max(0, Math.floor((Date.now() - +t) / (30.44 * 864e5)));
};
const FIELDS: [keyof Lead, string, string?][] = [
  ["leadType", "Lead type"],
  ["priority", "Priority (P1/P2/P3)"],
  ["score", "Score", "number"],
  ["segment", "Segment", "number"],
  ["hauling", "Hauling"],
  ["milesReported", "Miles reported"],
  ["drivers", "Drivers", "number"],
  ["address", "Address"],
  ["watchOuts", "Watch-outs"],
  ["ownerName", "Owner"],
  ["company", "Company"],
  ["phone", "Phone"],
  ["phone2", "Phone 2"],
  ["email", "Email", "email"],
  ["state", "State"],
  ["city", "City"],
  ["zip", "ZIP"],
  ["mcNumber", "MC"],
  ["dotNumber", "DOT"],
  ["trucks", "Trucks", "number"],
  ["authorityDate", "Registration date", "date"],
];

function Profile({ c }: { c: Ctx }) {
  const { lead } = c;
  const [s] = useSettings();
  const [extrasAll] = useStore("extras");
  const ex = extrasAll[lead.id] ?? {};
  const setEx = (p: Partial<LeadExtras>) =>
    setStore("extras", (e) => ({ ...e, [lead.id]: { ...e[lead.id], ...p } }));
  const [tag, setTag] = useState("");
  const [fu, setFu] = useState(() => {
    const d = lead.followUpAt ? new Date(lead.followUpAt) : null;
    return {
      date: d ? d.toISOString().slice(0, 10) : "",
      time: d ? d.toTimeString().slice(0, 5) : "09:00",
      priority: lead.followUpPriority ?? "med",
      remind: false,
    };
  });
  const age = monthsOld(lead.authorityDate);
  const research = s.researchLinks.map((r) => ({
    label: r.label,
    url: r.url.replace(/\{(\w+)\}/g, (_, k) =>
      encodeURIComponent(
        k === "dot"
          ? (lead.dotNumber ?? "")
          : k === "mc"
            ? (lead.mcNumber ?? "")
            : k === "company"
              ? lead.company
              : "",
      ),
    ),
  }));
  const tagOp = (add: string[], remove: string[]) =>
    patchLead(lead.id, { addTags: add, removeTags: remove }).catch((e) =>
      toast.error(e.message),
    );
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {lead.sequenceName && (
          <Badge variant="outline">
            {lead.sequenceName} · {lead.stepLabel ?? "-"}
          </Badge>
        )}
        <SelectField
          label="Stage"
          value={lead.stage}
          onChange={(v) => c.setField("stage", v)}
          options={STAGES.map((x) => ({ value: x, label: STAGE_LABEL[x] }))}
        />
        <SelectField
          label="Time zone"
          value={lead.timezone ?? ""}
          onChange={(v) => c.setField("timezone", v || null)}
          options={[
            { value: "", label: "TZ auto" },
            ...TZ_LIST.map((z) => ({ value: z, label: z })),
          ]}
        />
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {FIELDS.map(([k, label, type]) => (
          <L key={k} t={label}>
            <Inline
              label={label}
              type={type}
              value={String(lead[k] ?? "")}
              onSave={(v) =>
                c.setField(
                  k,
                  type === "number"
                    ? v === ""
                      ? null
                      : Number(v)
                    : v === "" && k !== "company"
                      ? null
                      : v,
                )
              }
            />
          </L>
        ))}
      </div>
      <div className="grid gap-2">
        <L t="Opener">
          <Block
            label="Opener"
            value={lead.opener ?? ""}
            onSave={(v) => c.setField("opener", v === "" ? null : v)}
          />
        </L>
        <L t="Talking point">
          <Block
            label="Talking point"
            value={lead.talkingPoint ?? ""}
            onSave={(v) => c.setField("talkingPoint", v === "" ? null : v)}
          />
        </L>
      </div>
      {age != null && (
        <div className="text-xs text-muted-foreground">
          {age < 6
            ? `New authority — ${age} month${age === 1 ? "" : "s"} old`
            : `Authority ${age} months old`}
          {lead.state ? ` · ${STATE_NAMES[lead.state] ?? lead.state}` : ""}
        </div>
      )}
      <L t="Industry / cargo (comma separated)">
        <Inline
          label="Cargo"
          value={lead.cargo.join(", ")}
          onSave={(v) =>
            c.setField(
              "cargo",
              v
                .split(",")
                .map((x) => x.trim())
                .filter(Boolean),
            )
          }
        />
      </L>
      <div>
        <div className="mb-1 text-xs text-muted-foreground">Trailer types</div>
        <div className="flex flex-wrap gap-1">
          {EQUIPMENT.map((e) => {
            const on = lead.equipment.includes(e);
            return (
              <Chip
                key={e}
                active={on}
                onClick={() =>
                  c.setField(
                    "equipment",
                    on
                      ? lead.equipment.filter((x) => x !== e)
                      : [...lead.equipment, e],
                  )
                }
              >
                {on && <Check />}
                {EQUIP_LABEL[e]}
              </Chip>
            );
          })}
        </div>
      </div>
      <div>
        <div className="mb-1 text-xs text-muted-foreground">Tags</div>
        <div className="flex flex-wrap gap-1">
          {lead.tags.map((t) => (
            <Badge key={t} variant="secondary">
              {t}
              <Button
                variant="ghost"
                size="icon-xs"
                className="size-4"
                aria-label={`Remove tag ${t}`}
                onClick={() => tagOp([], [t])}
              >
                ×
              </Button>
            </Badge>
          ))}
          <Input
            aria-label="Add tag"
            className="w-32"
            placeholder="Add tag"
            value={tag}
            onChange={(e) => setTag(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && tag.trim()) {
                tagOp([tag.trim()], []);
                setTag("");
              }
            }}
          />
        </div>
      </div>
      <div className="flex flex-wrap gap-2 text-xs">
        {research.map((r) => (
          <a
            key={r.label}
            href={r.url}
            target="_blank"
            rel="noreferrer"
            className="text-primary underline"
          >
            {r.label}
          </a>
        ))}
      </div>
      <fieldset className="rounded-md border border-border p-3">
        <legend className="px-1 text-xs font-semibold">
          Status &amp; follow-up
        </legend>
        <div className="grid gap-2 sm:grid-cols-3">
          <L t="Date">
            <Input
              aria-label="Follow-up date"
              type="date"
              value={fu.date}
              onChange={(e) => setFu({ ...fu, date: e.target.value })}
            />
          </L>
          <L t="Time">
            <Input
              aria-label="Follow-up time"
              type="time"
              value={fu.time}
              onChange={(e) => setFu({ ...fu, time: e.target.value })}
            />
          </L>
          <L t="Priority">
            <SelectField
              label="Priority"
              className="w-full"
              value={fu.priority}
              onChange={(v) => setFu({ ...fu, priority: v })}
              options={[
                { value: "high", label: "High" },
                { value: "med", label: "Med" },
                { value: "low", label: "Low" },
              ]}
            />
          </L>
        </div>
        <label className="mt-2 flex items-center gap-2 text-xs">
          <Checkbox
            checked={fu.remind}
            onCheckedChange={(v) => setFu({ ...fu, remind: v })}
          />
          Email me 15 min before
        </label>
        <Button
          size="sm"
          className="mt-2"
          disabled={!fu.date}
          onClick={() => c.setFollowUp(fu)}
        >
          Set follow-up
        </Button>
        {lead.followUpAt && (
          <span className="ml-2 text-xs text-muted-foreground">
            Currently {new Date(lead.followUpAt).toLocaleString()}
          </span>
        )}
      </fieldset>
      <fieldset className="rounded-md border border-border p-3">
        <legend className="px-1 text-xs font-semibold">
          Equipment details
        </legend>
        <div className="grid gap-2 sm:grid-cols-2">
          <L t="Trailer length">
            <Inline
              label="Trailer length"
              value={ex.trailerLength ?? ""}
              onSave={(v) => setEx({ trailerLength: v })}
            />
          </L>
          <L t="Weight capacity">
            <Inline
              label="Weight capacity"
              value={ex.weightCapacity ?? ""}
              onSave={(v) => setEx({ weightCapacity: v })}
            />
          </L>
          <L t="Preferred states">
            <Inline
              label="Preferred states"
              value={ex.preferredStates ?? ""}
              onSave={(v) => setEx({ preferredStates: v })}
            />
          </L>
          <L t="Broker preferences">
            <Inline
              label="Broker preferences"
              value={ex.brokerPrefs ?? ""}
              onSave={(v) => setEx({ brokerPrefs: v })}
            />
          </L>
        </div>
        <L t="Equipment notes">
          <Textarea
            aria-label="Equipment notes"
            className="min-h-14"
            defaultValue={ex.equipmentNotes ?? ""}
            onBlur={(e) => setEx({ equipmentNotes: e.target.value })}
          />
        </L>
      </fieldset>
      <L t="Notes">
        <Textarea
          aria-label="Notes"
          className="min-h-20"
          defaultValue={lead.note ?? ""}
          key={lead.note ?? ""}
          onBlur={(e) => {
            if (e.target.value !== (lead.note ?? ""))
              c.setField("note", e.target.value);
          }}
        />
      </L>
      <div className="flex gap-2">
        <Button
          size="sm"
          variant="outline"
          onClick={c.enrich}
          loading={c.enriching}
        >
          Enrich from FMCSA
        </Button>
        <Button size="sm" variant="destructive" onClick={c.del}>
          Delete lead
        </Button>
      </div>
    </div>
  );
}

const b64url = (o: unknown) => {
  const b = new TextEncoder().encode(JSON.stringify(o));
  let s = "";
  b.forEach((x) => (s += String.fromCharCode(x)));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
function Agreement({ c }: { c: Ctx }) {
  const { lead } = c;
  const [s] = useSettings();
  const [ag] = useStore("agreement");
  const [to, setTo] = useState(lead.email ?? "");
  const [comm, setComm] = useState(String(s.commissionRate));
  const sending = useQueuedMail().has(`agreement:${lead.id}`);
  const emailFull = useEmailFull();
  const merge = (t: string) =>
    t.replace(
      /\{\{\s*(\w+)\s*\}\}/g,
      (_, k) =>
        (
          ({
            carrier: lead.company,
            dispatcher: s.userName,
            company: s.company,
            commission: comm,
          }) as Record<string, string>
        )[k] ?? "",
    );
  const kept = ag.kept;
  const sent = ag.sent.filter((x) => x.leadId === lead.id);
  if (!kept)
    return (
      <div className="text-sm">
        No agreement saved yet.{" "}
        <Link href="/sequence?tab=agreement" className="text-primary underline">
          Create one in Sequences → Agreement
        </Link>
        .
      </div>
    );
  function send() {
    if (!kept || !to.trim()) return toast.error("Driver email required");
    queueMail({
      key: `agreement:${lead.id}`,
      label: `agreement to ${to}`,
      send: async () => {
        const payload = {
          leadId: lead.id,
          carrier: lead.company,
          to,
          title: merge(kept.title),
          body: merge(kept.body),
          company: s.company,
          dispatcher: s.userName,
          commission: comm,
          logo: kept.logo,
          at: new Date().toISOString(),
        };
        const link = `${location.origin}/sign#${b64url(payload)}`;
        await api("/api/email/send", {
          method: "POST",
          json: {
            to,
            subject: `${merge(kept.title)} - please review and sign`,
            text: `Hi,\n\nPlease review and sign the agreement here:\n${link}\n\nThanks,\n${s.userName}${s.company ? `\n${s.company}` : ""}`,
          },
        });
        await afterSend(async () => {
          setStore("agreement", (a) => ({
            ...a,
            sent: [...a.sent, { leadId: lead.id, at: payload.at, to }],
          }));
          await logActivity({
            leadId: lead.id,
            type: "agreement",
            subject: payload.title,
            note: `Sent to ${to}`,
          });
        });
      },
    });
  }
  return (
    <div className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-2">
        <L t="Driver email">
          <Input
            aria-label="Driver email"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </L>
        <L t="Commission %">
          <Input
            aria-label="Commission"
            value={comm}
            onChange={(e) => setComm(e.target.value)}
          />
        </L>
      </div>
      <div className="max-h-80 overflow-auto rounded-md border border-border bg-card p-3 text-sm">
        <div className="mb-2 font-semibold">{merge(kept.title)}</div>
        <div className="whitespace-pre-wrap">{merge(kept.body)}</div>
      </div>
      <Button size="sm" onClick={send} loading={sending} disabled={emailFull}>
        {emailFull ? EMAIL_FULL : sending ? "Sending..." : "Send agreement"}
      </Button>
      {sent.length > 0 && (
        <ul className="text-xs text-muted-foreground">
          {sent.map((x, i) => (
            <li key={i}>
              Sent to {x.to} · {new Date(x.at).toLocaleString()}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Contacts({ c }: { c: Ctx }) {
  const { lead } = c;
  const [all] = useStore("extras");
  const list = all[lead.id]?.contacts ?? [];
  const [f, setF] = useState({ name: "", phone: "", email: "" });
  return (
    <div className="space-y-3 text-sm">
      <div className="rounded-md border border-border bg-card p-2">
        <div className="font-medium">
          {lead.ownerName || lead.company}{" "}
          <span className="text-xs text-muted-foreground">primary</span>
        </div>
        <div className="text-xs text-muted-foreground">
          {lead.phone} {lead.email}
        </div>
      </div>
      {list.map((x, i) => (
        <div
          key={i}
          className="flex items-center rounded-md border border-border bg-card p-2"
        >
          <div>
            <div className="font-medium">{x.name}</div>
            <div className="text-xs text-muted-foreground">
              {x.phone} {x.email}
            </div>
          </div>
          <Button
            size="xs"
            variant="ghost"
            className="ml-auto text-muted-foreground hover:text-destructive"
            onClick={() =>
              setStore("extras", (e) => ({
                ...e,
                [lead.id]: {
                  ...e[lead.id],
                  contacts: list.filter((_, j) => j !== i),
                },
              }))
            }
          >
            Remove
          </Button>
        </div>
      ))}
      <div className="grid gap-2 sm:grid-cols-4">
        <Input
          aria-label="Contact name"
          placeholder="Name"
          value={f.name}
          onChange={(e) => setF({ ...f, name: e.target.value })}
        />
        <Input
          aria-label="Contact phone"
          placeholder="Phone"
          value={f.phone}
          onChange={(e) => setF({ ...f, phone: e.target.value })}
        />
        <Input
          aria-label="Contact email"
          placeholder="Email"
          value={f.email}
          onChange={(e) => setF({ ...f, email: e.target.value })}
        />
        <Button
          size="sm"
          disabled={!f.name.trim()}
          onClick={() => {
            setStore("extras", (e) => ({
              ...e,
              [lead.id]: {
                ...e[lead.id],
                contacts: [...list, { ...f, name: f.name.trim() }],
              },
            }));
            setF({ name: "", phone: "", email: "" });
          }}
        >
          Add
        </Button>
      </div>
    </div>
  );
}

function Opps({ c }: { c: Ctx }) {
  const { lead } = c;
  const [all] = useStore("extras");
  const list = all[lead.id]?.opportunities ?? [];
  const [f, setF] = useState({
    title: "",
    value: "",
    status: "open" as "open" | "won" | "lost",
  });
  const upd = (next: typeof list) =>
    setStore("extras", (e) => ({
      ...e,
      [lead.id]: { ...e[lead.id], opportunities: next },
    }));
  async function create() {
    if (!f.title.trim()) return;
    const o = {
      id: Math.random().toString(36).slice(2),
      title: f.title.trim(),
      value: Number(f.value) || 0,
      status: f.status,
      at: new Date().toISOString(),
    };
    upd([...list, o]);
    try {
      if (lead.stage !== "opportunity")
        await c.setField("stage", "opportunity");
      await logActivity({
        leadId: lead.id,
        type: "note",
        note: `Opportunity created: ${o.title} ($${o.value}, ${o.status})`,
      });
      setF({ title: "", value: "", status: "open" });
      toast.success("Opportunity created");
    } catch (e) {
      toast.error((e as Error).message);
    }
  }
  return (
    <div className="space-y-3 text-sm">
      {list.map((o) => (
        <div
          key={o.id}
          className="flex items-center gap-2 rounded-md border border-border bg-card p-2"
        >
          <div className="font-medium">{o.title}</div>
          <div className="text-xs text-muted-foreground">
            ${o.value.toLocaleString()}
          </div>
          <SelectField
            label="Opportunity status"
            className="ml-auto w-24"
            value={o.status}
            onChange={(v) =>
              upd(
                list.map((x) =>
                  x.id === o.id ? { ...x, status: v as typeof o.status } : x,
                ),
              )
            }
            options={[
              { value: "open", label: "Open" },
              { value: "won", label: "Won" },
              { value: "lost", label: "Lost" },
            ]}
          />
        </div>
      ))}
      {!list.length && (
        <div className="text-muted-foreground">No opportunities.</div>
      )}
      <div className="grid gap-2 sm:grid-cols-4">
        <Input
          aria-label="Opportunity title"
          placeholder="Title"
          value={f.title}
          onChange={(e) => setF({ ...f, title: e.target.value })}
        />
        <Input
          aria-label="Opportunity value"
          type="number"
          placeholder="Value $"
          value={f.value}
          onChange={(e) => setF({ ...f, value: e.target.value })}
        />
        <SelectField
          label="Status"
          className="w-full"
          value={f.status}
          onChange={(v) => setF({ ...f, status: v as typeof f.status })}
          options={[
            { value: "open", label: "Open" },
            { value: "won", label: "Won" },
            { value: "lost", label: "Lost" },
          ]}
        />
        <Button size="sm" onClick={create}>
          New opportunity
        </Button>
      </div>
    </div>
  );
}

function Chatter({ c }: { c: Ctx }) {
  const { lead } = c;
  const [s] = useSettings();
  const [all] = useStore("chatter");
  const [t, setT] = useState("");
  const list = all
    .filter((x) => x.leadId === lead.id)
    .slice()
    .reverse();
  return (
    <div className="space-y-3 text-sm">
      <Textarea
        aria-label="Chatter message"
        className="min-h-16"
        placeholder="Internal note. Use @name to mention."
        value={t}
        onChange={(e) => setT(e.target.value)}
      />
      <Button
        size="sm"
        disabled={!t.trim()}
        onClick={() => {
          setStore("chatter", (a) => [
            ...a,
            {
              leadId: lead.id,
              at: new Date().toISOString(),
              by: s.userName || "Me",
              text: t.trim(),
            },
          ]);
          setT("");
        }}
      >
        Post
      </Button>
      {list.map((x, i) => (
        <div key={i} className="rounded-md border border-border bg-card p-2">
          <div className="text-xs text-muted-foreground">
            {x.by} · {new Date(x.at).toLocaleString()}
          </div>
          <div className="whitespace-pre-wrap">
            {x.text.split(/(@\w+)/g).map((p, j) =>
              p.startsWith("@") ? (
                <span key={j} className="text-primary">
                  {p}
                </span>
              ) : (
                p
              ),
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

function History({ c }: { c: Ctx }) {
  const [all] = useStore("history");
  const [f, setF] = useState<"all" | "stage">("all");
  const list = useMemo(
    () =>
      all
        .filter(
          (h) =>
            h.leadId === c.lead.id &&
            (f === "all" || h.changes.some((x) => x.field === "stage")),
        )
        .slice()
        .reverse(),
    [all, f, c.lead.id],
  );
  return (
    <div className="space-y-2 text-sm">
      <div className="flex gap-1 text-xs">
        {(["all", "stage"] as const).map((x) => (
          <Chip key={x} active={f === x} onClick={() => setF(x)}>
            {x === "all" ? "All" : "Stage only"}
          </Chip>
        ))}
      </div>
      {list.map((h, i) => (
        <div key={i} className="rounded-md border border-border bg-card p-2">
          <div className="text-xs text-muted-foreground">
            {h.by} · {new Date(h.at).toLocaleString()}
          </div>
          {h.changes.map((x, j) => (
            <div key={j}>
              <b>{x.field}</b>: {String(x.from ?? "") || "empty"} →{" "}
              {String(x.to ?? "") || "empty"}
            </div>
          ))}
        </div>
      ))}
      {!list.length && (
        <div className="text-muted-foreground">No changes recorded.</div>
      )}
    </div>
  );
}

const TABS = [
  "Profile",
  "Agreement",
  "Contacts",
  "Opportunities",
  "Chatter",
  "History",
] as const;
export function Tabs({ c }: { c: Ctx }) {
  const [tab, setTab] = useState<(typeof TABS)[number]>("Profile");
  return (
    <UiTabs
      value={tab}
      onValueChange={(v) => setTab(v as (typeof TABS)[number])}
    >
      <TabsList className="mb-3">
        {TABS.map((t) => (
          <TabsTrigger key={t} value={t}>
            {t}
          </TabsTrigger>
        ))}
      </TabsList>
      <TabsContent value="Profile">
        <Profile c={c} />
      </TabsContent>
      <TabsContent value="Agreement">
        <Agreement c={c} />
      </TabsContent>
      <TabsContent value="Contacts">
        <Contacts c={c} />
      </TabsContent>
      <TabsContent value="Opportunities">
        <Opps c={c} />
      </TabsContent>
      <TabsContent value="Chatter">
        <Chatter c={c} />
      </TabsContent>
      <TabsContent value="History">
        <History c={c} />
      </TabsContent>
    </UiTabs>
  );
}
