"use client";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import {
  AlertTriangle,
  Bell,
  ChevronLeft,
  ChevronRight,
  Mail,
  PanelRightClose,
  PanelRightOpen,
  Phone,
  SkipForward,
  Sparkles,
} from "lucide-react";
import type { Lead } from "@/lib/types";
import type { MappedCarrier } from "@/lib/fmcsa";
import type { MotusInfo } from "@/lib/motus";
import {
  EMAIL_FULL,
  queueMail,
  useEmailFull,
  useQueuedMail,
} from "@/lib/mail-queue";
import {
  api,
  placeCall,
  enrol,
  getLead,
  workedToday,
  loggedToday,
  logActivity,
  logCall,
  patchLead,
  sendLeadEmail,
  skipStep,
  toQuery,
} from "@/lib/client";
import {
  currentAction,
  endOfDay,
  flatten,
  renderTemplate,
} from "@/lib/sequence";
import {
  getStore,
  onChanged,
  setStore,
  useSettings,
  useStore,
} from "@/lib/store";
import { DISPOSITIONS, EQUIP_LABEL, STATE_TZ, TZ_IANA } from "@/lib/constants";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { SelectField } from "@/components/app/select-field";
import { StagePill, confirmDialog } from "@/components/app/lead-bits";
import { toast } from "@/components/app/toast";
import { Rail } from "./rail";
import { Modal } from "@/components/sequence/ui";
import { withSignature } from "@/lib/signature";
import { SigPreview } from "@/components/settings/rich-signature";
import {
  CopyBtn,
  PriorityBadge,
  callWindow,
} from "@/components/leads/lead-intel";
import { Tabs, type Ctx } from "./tabs";

const QUICK = ["no_answer", "lvm", "connected", "callback"];
const fmt = (v: unknown) =>
  Array.isArray(v) ? v.join(", ") : v == null ? "" : String(v);

function useLocalTime(lead: Lead | null) {
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((x) => x + 1), 15000);
    return () => clearInterval(t);
  }, []);
  if (!lead) return null;
  const code = lead.timezone || (lead.state ? STATE_TZ[lead.state] : "");
  const zone = TZ_IANA[code ?? ""];
  if (!zone) return null;
  const now = new Date();
  const hour =
    Number(
      new Intl.DateTimeFormat("en-US", {
        timeZone: zone,
        hour: "numeric",
        hour12: false,
      }).format(now),
    ) % 24;
  return {
    code,
    text: new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).format(now),
    warn: hour < 8 || hour >= 19,
  };
}

/** The queue saved for this browser session, if it is under an hour old and holds this lead. */
function readQueue(id: string): string[] | null {
  try {
    const c = JSON.parse(sessionStorage.getItem("dd:queue") || "null");
    if (c && Date.now() - c.at < 3.6e6 && c.ids.includes(id)) return c.ids;
  } catch {}
  return null;
}

export default function LeadRecord({ id }: { id: string }) {
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  const base = path.startsWith("/sequence") ? "/sequence" : "/prospecting";
  const queue = sp.get("queue") === "1";
  const [s] = useSettings();
  const [templates] = useStore("templates");
  const [sequences] = useStore("sequences");
  const [lead, setLead] = useState<Lead | null>(null);
  const [err, setErr] = useState("");
  const [panel, setPanel] = useState<"" | "call" | "email">("");
  const [ids, setIds] = useState<string[]>([]);
  const [railOpen, setRailOpen] = useState(true);
  const [railW, setRailW] = useState(360);
  const leadRef = useRef<Lead | null>(null);
  useLayoutEffect(() => {
    leadRef.current = lead;
  }, [lead]);
  const [enriching, setEnriching] = useState(false);
  const enrichRef = useRef(false);
  const [enrolling, setEnrolling] = useState(false);
  const lt = useLocalTime(lead);
  const emailFull = useEmailFull();

  const reload = useCallback(() => {
    getLead(id)
      .then((l) => {
        setLead(l);
        setErr("");
      })
      .catch((e) => setErr(e.message));
  }, [id]);
  const [shownId, setShownId] = useState(id);
  if (shownId !== id) {
    setShownId(id);
    setLead(null);
  }
  useEffect(() => {
    reload();
    return onChanged(reload);
  }, [reload]);

  // queue list (cached for the session so advancing doesn't reshuffle it)
  const queueId = queue ? id : null;
  const [readFor, setReadFor] = useState<string | null>(null);
  if (readFor !== queueId) {
    setReadFor(queueId);
    const cached = queueId ? readQueue(queueId) : null;
    if (cached) setIds(cached);
  }
  useEffect(() => {
    if (!queue) {
      sessionStorage.removeItem("dd:queue");
      return;
    }
    if (readQueue(id)) return;
    const seqId = getStore("settings").activeSequenceId;
    api<{ rows: Lead[] }>(
      `/api/leads?${toQuery({ sequenceId: seqId, dueBefore: endOfDay(new Date()).toISOString(), sort: "nextDueAt", dir: "asc", per: 150 })}`,
    )
      .then((r) => {
        const x = r.rows.map((l) => l.id);
        setIds(x);
        sessionStorage.setItem(
          "dd:queue",
          JSON.stringify({ ids: x, at: Date.now() }),
        );
      })
      .catch(() => {});
  }, [queue, id]);
  const idx = ids.indexOf(id);
  const prevId = idx > 0 ? ids[idx - 1] : null;
  const nextId = idx >= 0 ? (ids[idx + 1] ?? null) : null;
  const goto = (to: string) => router.push(`${base}/${to}?queue=1`);
  async function advance() {
    if (!queue) return;
    // Skip leads already called or emailed today (you may have worked the list out of order).
    let target: Lead | null = null;
    for (let i = idx + 1; i < ids.length && i <= idx + 60; i++) {
      try {
        const n = await getLead(ids[i]);
        if (!workedToday(n) && !(await loggedToday(n.id))) {
          target = n;
          break;
        }
      } catch {
        target = null;
        break;
      }
    }
    if (!target) {
      toast.success("Queue finished");
      router.push("/sequence");
      return;
    }
    if (getStore("settings").autoDialNext && target.phone)
      placeCall(target.phone);
    goto(target.id);
  }

  async function setField(field: string, value: unknown) {
    const cur = leadRef.current;
    if (!cur) return;
    const from = cur[field as keyof Lead];
    if (fmt(from) === fmt(value)) return;
    setLead({ ...cur, [field]: value } as Lead);
    try {
      await patchLead(cur.id, { set: { [field]: value } });
      setStore("history", (h) => [
        ...h,
        {
          leadId: cur.id,
          at: new Date().toISOString(),
          by: s.userName,
          changes: [{ field, from, to: value }],
        },
      ]);
      if (field === "stage")
        await logActivity({
          leadId: cur.id,
          type: "stage",
          note: `${from} -> ${value}`,
        });
    } catch (e) {
      setLead(cur);
      toast.error((e as Error).message);
    }
  }
  async function setFollowUp(d: {
    date: string;
    time: string;
    priority: string;
    remind: boolean;
  }) {
    const cur = leadRef.current;
    if (!cur) return;
    const iso = new Date(`${d.date}T${d.time || "09:00"}`).toISOString();
    try {
      await patchLead(cur.id, {
        set: {
          followUpAt: iso,
          followUpPriority: d.priority,
          followUpNotified: false,
        },
      });
      setStore("history", (h) => [
        ...h,
        {
          leadId: cur.id,
          at: new Date().toISOString(),
          by: s.userName,
          changes: [{ field: "followUpAt", from: cur.followUpAt, to: iso }],
        },
      ]);
      await logActivity({
        leadId: cur.id,
        type: "followup",
        note: `Follow-up ${new Date(iso).toLocaleString()} (${d.priority})${d.remind ? " · email 15 min before" : ""}`,
      });
      toast.success("Follow-up set");
    } catch (e) {
      toast.error((e as Error).message);
    }
  }
  async function enrich() {
    const cur = leadRef.current;
    if (!cur) return;
    if (!cur.dotNumber) return toast.error("Add a DOT number first");
    if (enrichRef.current) return;
    enrichRef.current = true;
    setEnriching(true);
    const t = toast.loading(`Enriching ${cur.company}…`);
    t.update("Checking FMCSA and Motus…", 1, 3);
    try {
      const dot = encodeURIComponent(cur.dotNumber);
      const [fm, mo] = await Promise.allSettled([
        api<{ results?: MappedCarrier[] }>(`/api/fmcsa?dot=${dot}`),
        api<MotusInfo & { status: string }>(`/api/motus/${dot}`),
      ]);
      const r =
        fm.status === "fulfilled" ? (fm.value?.results?.[0] ?? null) : null;
      const m =
        mo.status === "fulfilled" && mo.value?.status === "ok"
          ? mo.value
          : null;
      if (!r && !m)
        throw new Error(
          fm.status === "rejected"
            ? (fm.reason?.message ?? "FMCSA lookup failed")
            : "Carrier not found in FMCSA or Motus",
        );
      const off = m?.officers?.[0]?.name as string | undefined;
      // Every carrier detail SAFER/FMCSA reports; Motus (live) wins for contact, address and drivers where it has a value.
      const cand: Record<string, unknown> = { ...(r ?? {}) };
      if (m)
        Object.assign(cand, {
          company: r?.company ?? m.legalName,
          ownerName: off ?? r?.ownerName,
          phone: r?.phone ?? m.phones?.[0],
          phone2: r?.phone2 ?? m.phones?.[1],
          email: m.email ?? r?.email,
          state: m.state ?? r?.state,
          city: r?.city ?? m.city,
          zip: m.zip ?? r?.zip,
          mcNumber: r?.mcNumber ?? m.mcs?.[0]?.mc,
          drivers: m.drivers ?? r?.drivers,
        });
      const FIELDS = [
        "company",
        "ownerName",
        "phone",
        "phone2",
        "email",
        "state",
        "city",
        "zip",
        "timezone",
        "mcNumber",
        "trucks",
        "drivers",
        "equipment",
        "cargo",
        "authorityStatus",
        "authorityDate",
        "hauling",
        "milesReported",
        "watchOuts",
        "address",
        "segment",
        "leadType",
        "score",
        "opener",
        "talkingPoint",
      ];
      const set: Record<string, unknown> = {};
      const changes: { field: string; from: unknown; to: unknown }[] = [];
      for (const k of FIELDS) {
        let nv = cand[k];
        if (nv == null || nv === "" || (Array.isArray(nv) && !nv.length))
          continue;
        if (typeof nv === "string") nv = nv.trim();
        if (["trucks", "drivers", "score", "segment"].includes(k)) {
          nv = Number(nv);
          if (!Number.isFinite(nv)) continue;
        }
        const cv = cur[k as keyof Lead];
        if (
          JSON.stringify(cv ?? null).toLowerCase() ===
          JSON.stringify(nv).toLowerCase()
        )
          continue;
        set[k] = nv;
        changes.push({ field: k, from: cv, to: nv });
      }
      if (!changes.length) return t.success("Already matches FMCSA/Motus");
      t.update(`Saving ${changes.length} field(s)…`, 2, 3);
      await patchLead(cur.id, { set });
      setStore("history", (h) => [
        ...h,
        {
          leadId: cur.id,
          at: new Date().toISOString(),
          by: s.userName,
          changes,
        },
      ]);
      await logActivity({
        leadId: cur.id,
        type: "enrich",
        note: `Updated from FMCSA/Motus: ${
          changes
            .filter((c) => typeof c.to !== "object" && String(c.to).length < 40)
            .map((c) => `${c.field} ${c.from ?? "-"} → ${c.to}`)
            .join(", ") || changes.map((c) => c.field).join(", ")
        }`,
      });
      t.success(
        `Updated ${changes.length} field(s): ${changes.map((c) => c.field).join(", ")}`,
      );
    } catch (e) {
      t.error((e as Error).message);
    } finally {
      enrichRef.current = false;
      setEnriching(false);
    }
  }
  async function del() {
    const cur = leadRef.current;
    if (!cur) return;
    if (!(await confirmDialog(`Delete ${cur.company}? This cannot be undone.`)))
      return;
    const t = toast.loading(`Deleting ${cur.company}…`);
    try {
      await api(`/api/leads/${cur.id}`, { method: "DELETE" });
      t.success("Lead deleted");
      router.push("/prospecting");
    } catch (e) {
      t.error((e as Error).message);
    }
  }
  async function skip() {
    if (!lead) return;
    try {
      await skipStep(lead);
      if (queue) await advance();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }
  function dial() {
    if (!lead?.phone) return toast.error("No phone number");
    placeCall(lead.phone);
    setPanel("call");
  }
  async function seqChange(v: string) {
    if (!lead) return;
    setEnrolling(true);
    const t = toast.loading(
      v ? "Adding to sequence…" : "Removing from sequence…",
    );
    try {
      if (v === "")
        await patchLead(lead.id, {
          set: {
            sequenceId: null,
            sequenceName: null,
            sequenceStart: null,
            stepIndex: 0,
            stepLabel: null,
            nextDueAt: null,
          },
        });
      else {
        const q = sequences.find((x) => x.id === v);
        if (q) await enrol([lead.id], q);
      }
      t.success(v ? "Added to sequence" : "Removed from sequence");
    } catch (e) {
      t.error((e as Error).message);
    } finally {
      setEnrolling(false);
    }
  }

  if (err)
    return (
      <div className="p-6 text-sm text-destructive">
        {err}{" "}
        <Link href="/prospecting" className="underline">
          Back to accounts
        </Link>
      </div>
    );
  if (!lead)
    return <div className="p-6 text-sm text-muted-foreground">Loading...</div>;
  const seq = sequences.find((x) => x.id === lead.sequenceId);
  const action = currentAction(seq, lead);
  const ctx: Ctx = { lead, setField, setFollowUp, enrich, enriching, del };

  function startDrag(e: React.PointerEvent) {
    const sx = e.clientX,
      sw = railW;
    const mv = (m: PointerEvent) =>
      setRailW(Math.max(260, Math.min(640, sw + sx - m.clientX)));
    const up = () => {
      window.removeEventListener("pointermove", mv);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", mv);
    window.addEventListener("pointerup", up);
  }

  return (
    <div
      className="flex flex-col gap-3 p-3 lg:flex-row"
      style={{ "--rw": `${railW}px` } as React.CSSProperties}
    >
      <div className="min-w-0 flex-1 space-y-3">
        <header className="flex flex-wrap items-center gap-2">
          <Link
            href={queue ? "/sequence" : "/prospecting"}
            aria-label="Back"
            className="text-muted-foreground hover:text-foreground"
          >
            <ChevronLeft className="size-4" />
          </Link>
          <div className="min-w-0">
            <h1 className="truncate text-lg font-semibold">
              {lead.ownerName || lead.company}
            </h1>
            <div className="truncate text-xs text-muted-foreground">
              {lead.ownerName ? lead.company : ""}
              {lead.state
                ? ` · ${lead.city ? lead.city + ", " : ""}${lead.state}`
                : ""}
            </div>
          </div>
          <StagePill stage={lead.stage} />
          {lead.followUpAt && (
            <span
              title={`Follow-up ${new Date(lead.followUpAt).toLocaleString()}`}
              className="inline-flex items-center gap-1 text-xs text-primary"
            >
              <Bell className="size-3" />
              {new Date(lead.followUpAt).toLocaleDateString()}
            </span>
          )}
          {lt && (
            <Badge variant={lt.warn ? "destructive" : "outline"}>
              {lt.text} {lt.code}
            </Badge>
          )}
          {queue && ids.length > 0 && (
            <div className="ml-auto flex items-center gap-1 text-xs">
              <Button
                size="icon-sm"
                variant="outline"
                aria-label="Previous"
                disabled={!prevId}
                onClick={() => prevId && goto(prevId)}
              >
                <ChevronLeft />
              </Button>
              <span>
                {idx >= 0 ? idx + 1 : "-"} of {ids.length}
              </span>
              <Button
                size="icon-sm"
                variant="outline"
                aria-label="Next"
                disabled={!nextId}
                onClick={() => nextId && goto(nextId)}
              >
                <ChevronRight />
              </Button>
            </div>
          )}
          <Button
            size="icon-sm"
            variant="ghost"
            className={queue ? "" : "ml-auto"}
            aria-label="Toggle activity panel"
            onClick={() => setRailOpen((o) => !o)}
          >
            {railOpen ? <PanelRightClose /> : <PanelRightOpen />}
          </Button>
        </header>
        {lt?.warn && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-md border border-destructive bg-destructive/10 p-2 text-sm text-destructive"
          >
            <AlertTriangle className="size-4" />
            It is {lt.text} {lt.code} for this lead (outside 8am-7pm). Consider
            calling later.
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-card p-2">
          <Button size="sm" variant="outline" onClick={skip} disabled={!seq}>
            <SkipForward />
            Skip
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setPanel(panel === "call" ? "" : "call")}
          >
            Log
          </Button>
          <Button size="sm" onClick={dial}>
            <Phone />
            Dial
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={emailFull}
            onClick={() => setPanel(panel === "email" ? "" : "email")}
          >
            {emailFull ? EMAIL_FULL : "Email"}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={enrich}
            loading={enriching}
          >
            <Sparkles />
            Enrich
          </Button>
          <SelectField
            label="Sequence"
            className="ml-auto"
            disabled={enrolling}
            value={lead.sequenceId ?? ""}
            onChange={seqChange}
            options={[
              { value: "", label: "No sequence" },
              ...sequences.map((q) => ({ value: q.id, label: q.name })),
            ]}
          />
          {lead.equipment[0] && (
            <Badge variant="secondary">
              {EQUIP_LABEL[lead.equipment[0]] ?? lead.equipment[0]}
            </Badge>
          )}
          {lead.stepLabel && (
            <span className="text-xs text-muted-foreground">
              {lead.stepLabel}
            </span>
          )}
        </div>
        {panel === "call" && (
          <CallPanel
            key={lead.id + "c"}
            lead={lead}
            talk={
              action?.kind === "call" && seq?.showTalkTrack !== false
                ? action.talkTrack
                : undefined
            }
            queue={queue}
            advance={advance}
            onFollowUp={() =>
              document.getElementById("record-tabs")?.scrollIntoView()
            }
            onSetFollowUp={setFollowUp}
            onDone={() => setPanel("")}
            email={{
              templates,
              defaultTpl: seq
                ? (flatten(seq)[lead.stepIndex + 1]?.templateId ?? undefined)
                : undefined,
              userName: s.userName,
              company: s.company,
              signature: s.signature,
            }}
          />
        )}
        {panel === "email" && (
          <EmailPanel
            key={lead.id + "e"}
            lead={lead}
            templates={templates}
            defaultTpl={
              action?.kind === "email"
                ? (action.templateId ?? undefined)
                : undefined
            }
            userName={s.userName}
            company={s.company}
            signature={s.signature}
            queue={queue}
            advance={advance}
            onDone={() => setPanel("")}
          />
        )}
        <div
          id="record-tabs"
          className="rounded-md border border-border bg-card p-3"
        >
          <Tabs c={ctx} />
        </div>
      </div>
      {railOpen && (
        <>
          <div
            onPointerDown={startDrag}
            role="separator"
            aria-orientation="vertical"
            className="hidden w-1 cursor-col-resize rounded bg-border hover:bg-primary lg:block"
          />
          <aside className="w-full shrink-0 lg:w-(--rw)" aria-label="Activity">
            <Rail lead={lead} />
          </aside>
        </>
      )}
    </div>
  );
}

function LeadIntel({ lead }: { lead: Lead }) {
  const win = callWindow(lead);
  const facts: [string, string | null | undefined][] = [
    ["Hauling", lead.hauling],
    ["Miles", lead.milesReported],
    ["Drivers", lead.drivers != null ? String(lead.drivers) : null],
    ["Trucks", lead.trucks != null ? String(lead.trucks) : null],
    [
      "Authority since",
      lead.authorityDate
        ? new Date(lead.authorityDate).toLocaleDateString(undefined, {
            month: "short",
            year: "numeric",
          })
        : null,
    ],
    ["Address", lead.address],
    ["Call window (PK)", win],
  ];
  const shown = facts.filter(([, v]) => v);
  if (!lead.opener && !lead.talkingPoint && !lead.watchOuts && !shown.length)
    return null;
  return (
    <div className="space-y-2 rounded-md border border-primary/40 bg-primary/5 p-3">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <PriorityBadge p={lead.priority} />
        {lead.score != null && (
          <span className="tabular-nums">Score {lead.score}</span>
        )}
        {lead.leadType && (
          <span className="text-muted-foreground">{lead.leadType}</span>
        )}
      </div>
      {lead.opener && (
        <div>
          <div className="mb-1 flex items-center justify-between text-xs font-semibold uppercase text-muted-foreground">
            Opener
            <CopyBtn text={lead.opener} label="Copy opener" />
          </div>
          <p className="whitespace-pre-wrap text-base leading-relaxed">
            {lead.opener}
          </p>
        </div>
      )}
      {lead.talkingPoint && (
        <div>
          <div className="mb-1 flex items-center justify-between text-xs font-semibold uppercase text-muted-foreground">
            Talking point
            <CopyBtn text={lead.talkingPoint} label="Copy" />
          </div>
          <p className="text-sm leading-relaxed">{lead.talkingPoint}</p>
        </div>
      )}
      {lead.watchOuts && (
        <div
          role="note"
          className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-2 text-sm text-destructive"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <span>
            <b>Watch-outs:</b> {lead.watchOuts}
          </span>
        </div>
      )}
      {shown.length > 0 && (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs sm:grid-cols-3">
          {shown.map(([k, v]) => (
            <div key={k}>
              <dt className="text-muted-foreground">{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

type EmailSettings = {
  templates: {
    id: string;
    name: string;
    subject: string;
    body: string;
    isDefault?: boolean;
  }[];
  defaultTpl?: string;
  userName: string;
  company: string;
  signature: string;
};

function CallPanel({
  lead,
  talk,
  queue,
  advance,
  onSetFollowUp,
  onDone,
  email,
}: {
  email: EmailSettings;
  lead: Lead;
  talk?: string;
  queue: boolean;
  advance: () => Promise<void>;
  onFollowUp: () => void;
  onSetFollowUp: Ctx["setFollowUp"];
  onDone: () => void;
}) {
  const [disp, setDisp] = useState("");
  const [note, setNote] = useState("");
  const [showTalk, setShowTalk] = useState(true);
  const [busy, setBusy] = useState(false);
  const [fu, setFu] = useState<null | {
    date: string;
    time: string;
    priority: string;
  }>(null);
  const [mailing, setMailing] = useState(false);
  const emailFull = useEmailFull();
  async function saveCall() {
    setBusy(true);
    try {
      await logCall(lead, { disposition: disp, note });
      toast.success("Call logged");
      return true;
    } catch (e) {
      toast.error((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  // A callback asks for its follow-up date before moving on.
  async function moveOn(next: boolean) {
    if (disp === "callback" && !fu)
      return setFu({
        date: new Date(Date.now() + 864e5).toISOString().slice(0, 10),
        time: "09:00",
        priority: "med",
      });
    if (next) await advance();
    else onDone();
  }
  async function save(next: boolean) {
    if (!disp) return toast.error("Pick a disposition");
    if (await saveCall()) await moveOn(next);
  }
  async function saveFu(next: boolean) {
    if (fu) await onSetFollowUp({ ...fu, remind: false });
    setFu(null);
    if (next && queue) await advance();
    else onDone();
  }
  return (
    <div className="space-y-2 rounded-md border border-border bg-card p-3">
      <LeadIntel lead={lead} />
      <div className="flex flex-wrap gap-1">
        {QUICK.map((c) => (
          <Chip key={c} active={disp === c} onClick={() => setDisp(c)}>
            {DISPOSITIONS.find((d) => d.code === c)?.label}
          </Chip>
        ))}
        <SelectField
          label="Disposition"
          value={disp}
          onChange={setDisp}
          options={[
            { value: "", label: "Disposition..." },
            ...DISPOSITIONS.map((d) => ({ value: d.code, label: d.label })),
          ]}
        />
      </div>
      {talk && (
        <div>
          <Button
            size="xs"
            variant="link"
            className="px-0"
            onClick={() => setShowTalk((v) => !v)}
          >
            {showTalk ? "Hide" : "Show"} talk track
          </Button>
          {showTalk && (
            <div className="mt-1 whitespace-pre-wrap rounded-md bg-muted p-2 text-sm">
              {talk}
            </div>
          )}
        </div>
      )}
      <Textarea
        aria-label="Call note"
        className="min-h-16"
        placeholder="Note"
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      {fu ? (
        <div className="space-y-2 rounded-md border border-primary p-2">
          <div className="text-xs font-semibold">
            Set a follow-up for the callback
          </div>
          <div className="flex flex-wrap gap-2">
            <Input
              aria-label="Follow-up date"
              type="date"
              className="w-auto"
              value={fu.date}
              onChange={(e) => setFu({ ...fu, date: e.target.value })}
            />
            <Input
              aria-label="Follow-up time"
              type="time"
              className="w-auto"
              value={fu.time}
              onChange={(e) => setFu({ ...fu, time: e.target.value })}
            />
            <SelectField
              label="Priority"
              value={fu.priority}
              onChange={(v) => setFu({ ...fu, priority: v })}
              options={[
                { value: "high", label: "High" },
                { value: "med", label: "Med" },
                { value: "low", label: "Low" },
              ]}
            />
          </div>
          <div className="flex gap-2">
            <Button size="sm" onClick={() => saveFu(true)}>
              {queue ? "Set & next" : "Set follow-up"}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setFu(null);
                onDone();
              }}
            >
              Skip
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" disabled={busy} onClick={() => save(false)}>
            Save call
          </Button>
          {queue && (
            <Button
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={() => save(true)}
            >
              Save &amp; next
            </Button>
          )}
          {queue && (
            <Button
              size="sm"
              variant="secondary"
              disabled={busy || emailFull}
              onClick={() =>
                disp ? setMailing(true) : toast.error("Pick a disposition")
              }
            >
              <Mail />
              {emailFull ? EMAIL_FULL : "Email, save & next"}
            </Button>
          )}
          {queue && (
            <Button size="sm" variant="ghost" onClick={advance}>
              Skip
            </Button>
          )}
        </div>
      )}
      {mailing && (
        <Modal
          open
          onClose={() => setMailing(false)}
          title={`Email ${lead.ownerName || lead.company}`}
          wide
        >
          <EmailPanel
            lead={lead}
            {...email}
            queue={false}
            advance={advance}
            onDone={() => setMailing(false)}
            withCall={{
              save: saveCall,
              then: async () => {
                setMailing(false);
                await moveOn(true);
              },
            }}
          />
        </Modal>
      )}
    </div>
  );
}

function EmailPanel({
  lead,
  templates,
  defaultTpl,
  userName,
  company,
  signature,
  queue,
  advance,
  onDone,
  withCall,
}: {
  withCall?: { save: () => Promise<boolean>; then: () => Promise<void> };
  lead: Lead;
  templates: {
    id: string;
    name: string;
    subject: string;
    body: string;
    isDefault?: boolean;
  }[];
  defaultTpl?: string;
  userName: string;
  company: string;
  signature: string;
  queue: boolean;
  advance: () => Promise<void>;
  onDone: () => void;
}) {
  const render = (id: string) => {
    const t = templates.find((x) => x.id === id);
    return t
      ? {
          subject: renderTemplate(t.subject, lead, userName, company),
          body: renderTemplate(t.body, lead, userName, company),
        }
      : { subject: "", body: "" };
  };
  const init =
    defaultTpl ??
    templates.find((t) => t.isDefault)?.id ??
    templates[0]?.id ??
    "";
  const [tpl, setTpl] = useState(init);
  const [to, setTo] = useState(lead.email ?? "");
  const [f, setF] = useState(() => render(init));
  const sending = useQueuedMail().has(`lead:${lead.id}`);
  const emailFull = useEmailFull();
  const pick = (id: string) => {
    setTpl(id);
    setF(render(id));
  };
  async function send(next: boolean) {
    if (!to.trim()) return toast.error("Recipient required");
    const mail = {
      to: to.trim(),
      subject: f.subject,
      ...withSignature(f.body, {
        signature,
        signatureHtml: getStore("settings").signatureHtml,
      }),
    };
    // log the call first, so the email lands on the step after it
    if (withCall && (sending || !(await withCall.save()))) return;
    if (
      !queueMail({
        key: `lead:${lead.id}`,
        label: `email to ${lead.company}`,
        send: async () => sendLeadEmail(await getLead(lead.id), mail),
      })
    )
      return;
    if (withCall) await withCall.then();
    else if (next && queue) await advance();
    else onDone();
  }
  return (
    <div
      className={
        withCall
          ? "space-y-2"
          : "space-y-2 rounded-md border border-border bg-card p-3"
      }
    >
      <SelectField
        label="Template"
        className="w-full"
        value={tpl}
        onChange={pick}
        options={templates.map((t) => ({ value: t.id, label: t.name }))}
      />
      <Input
        aria-label="To"
        value={to}
        onChange={(e) => setTo(e.target.value)}
        placeholder="To"
      />
      <Input
        aria-label="Subject"
        value={f.subject}
        onChange={(e) => setF({ ...f, subject: e.target.value })}
        placeholder="Subject"
      />
      <Textarea
        aria-label="Body"
        className="min-h-40"
        value={f.body}
        onChange={(e) => setF({ ...f, body: e.target.value })}
      />
      {signature.trim() && (
        <SigPreview
          text={signature}
          html={getStore("settings").signatureHtml}
        />
      )}
      <div className="flex gap-2">
        <Button
          size="sm"
          loading={sending}
          disabled={emailFull}
          onClick={() => send(false)}
        >
          {emailFull
            ? EMAIL_FULL
            : sending
              ? "Sending..."
              : withCall
                ? "Send, save & next"
                : "Send"}
        </Button>
        {withCall && (
          <Button size="sm" variant="ghost" onClick={onDone}>
            Cancel
          </Button>
        )}
        {queue && (
          <Button
            size="sm"
            variant="secondary"
            disabled={sending || emailFull}
            onClick={() => send(true)}
          >
            {emailFull ? EMAIL_FULL : "Send & next"}
          </Button>
        )}
        {queue && (
          <Button size="sm" variant="ghost" onClick={advance}>
            Skip
          </Button>
        )}
      </div>
    </div>
  );
}
