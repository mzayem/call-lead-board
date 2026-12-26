"use client";
import * as React from "react";
import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { Progress } from "@/components/ui/progress";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useStore, useSettings, onChanged } from "@/lib/store";
import {
  flatten,
  endOfDay,
  startOfDay,
  renderTemplate,
  enrolPatch,
  donePatch,
  advancePatch,
} from "@/lib/sequence";
import {
  EMAIL_FULL,
  inMailQueue,
  queueMail,
  startBatch,
  useEmailFull,
  useQueuedMail,
} from "@/lib/mail-queue";
import {
  api,
  getLead,
  SentButNotSaved,
  toQuery,
  patchLead,
  nextDueLead,
  skipStep,
  sendLeadEmail,
  placeCall,
  emailsSentToday,
} from "@/lib/client";
import {
  EQUIPMENT,
  EQUIP_LABEL,
  STAGES,
  STAGE_LABEL,
  TZ_LIST,
} from "@/lib/constants";
import type { Lead, Sequence, EmailTemplate } from "@/lib/types";
import { toast } from "@/components/app/toast";
import { confirmDialog } from "@/components/app/lead-bits";
import { Field, Modal, Sel, isEmail, localTime } from "./ui";
import { withSignature } from "@/lib/signature";
import { SigPreview } from "@/components/settings/rich-signature";

type Stats = {
  tags: { tag: string; count: number }[];
  sequences: { id: string; name: string; enrolled: number; due: number }[];
  due: number;
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const PER = 50;

/** Send spacing of about `sec` seconds, plus or minus 30%. */
const jitteredMs = (sec: number) => sec * 1000 * (0.7 + Math.random() * 0.6);

export function useStats() {
  const [stats, setStats] = React.useState<Stats | null>(null);
  const load = React.useCallback(() => {
    api<Stats>(
      `/api/leads/stats?since=${encodeURIComponent(new Date(new Date().setHours(0, 0, 0, 0)).toISOString())}`,
    )
      .then(setStats)
      .catch(() => {});
  }, []);
  React.useEffect(() => {
    load();
    return onChanged(load);
  }, [load]);
  return stats;
}

function EmailCompose({
  lead,
  seq,
  onClose,
}: {
  lead: Lead;
  seq?: Sequence;
  onClose: () => void;
}) {
  const [templates] = useStore("templates");
  const [settings] = useSettings();
  const act = seq ? flatten(seq)[lead.stepIndex] : undefined;
  const [tid, setTid] = React.useState(
    act?.templateId ?? templates[0]?.id ?? "",
  );
  const emailFull = useEmailFull();
  const fill = (t?: EmailTemplate) => ({
    subject: t
      ? renderTemplate(t.subject, lead, settings.userName, settings.company)
      : "",
    text: t
      ? renderTemplate(t.body, lead, settings.userName, settings.company)
      : "",
  });
  const [f, setF] = React.useState({
    to: lead.email ?? "",
    ...fill(templates.find((t) => t.id === tid)),
  });
  const send = () => {
    if (!isEmail(f.to)) return toast.error("Enter a valid email");
    const mail = {
      to: f.to,
      subject: f.subject,
      ...withSignature(f.text, settings),
    };
    if (
      queueMail({
        key: `lead:${lead.id}`,
        label: `email to ${lead.company}`,
        send: async () => sendLeadEmail(await getLead(lead.id), mail),
      })
    )
      onClose();
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={`Email ${lead.ownerName || lead.company}`}
      wide
    >
      <div className="space-y-2">
        <Field label="Template">
          <Sel
            value={tid}
            onChange={(v) => {
              setTid(v);
              setF((p) => ({
                ...p,
                ...fill(templates.find((t) => t.id === v)),
              }));
            }}
            options={templates.map((t) => ({ value: t.id, label: t.name }))}
          />
        </Field>
        <Field label="To">
          <Input
            value={f.to}
            onChange={(e) => setF({ ...f, to: e.target.value })}
          />
        </Field>
        <Field label="Subject">
          <Input
            value={f.subject}
            onChange={(e) => setF({ ...f, subject: e.target.value })}
          />
        </Field>
        <Field label="Body">
          <Textarea
            rows={9}
            className="min-h-44"
            value={f.text}
            onChange={(e) => setF({ ...f, text: e.target.value })}
          />
        </Field>
        {settings.signature && (
          <SigPreview text={settings.signature} html={settings.signatureHtml} />
        )}
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button disabled={emailFull} onClick={send}>
          {emailFull ? EMAIL_FULL : "Send"}
        </Button>
      </div>
    </Modal>
  );
}

function BulkEdit({
  ids,
  onClose,
  onDone,
}: {
  ids: string[];
  onClose: () => void;
  onDone: () => void;
}) {
  const [stage, setStage] = React.useState("");
  const run = async (kind: "remove" | "stage") => {
    const t = toast.loading(`Updating ${ids.length} leads…`);
    try {
      const set =
        kind === "remove"
          ? {
              sequenceId: null,
              sequenceName: null,
              sequenceStart: null,
              stepIndex: 0,
              stepLabel: null,
              nextDueAt: null,
            }
          : { stage };
      await api("/api/leads/bulk", { method: "PATCH", json: { ids, set } });
      t.success(`Updated ${ids.length} leads`);
      onDone();
      onClose();
    } catch (e) {
      t.error((e as Error).message);
    }
  };
  return (
    <Modal open onClose={onClose} title={`Edit ${ids.length} selected`}>
      <Button
        variant="destructive"
        onClick={async () => {
          if (
            await confirmDialog(
              `Remove ${ids.length} leads from their sequence?`,
            )
          )
            await run("remove");
        }}
      >
        Remove from sequence
      </Button>
      <div className="flex items-end gap-2">
        <Field label="Set stage" className="flex-1">
          <Sel
            value={stage}
            onChange={setStage}
            placeholder="Choose stage..."
            options={[
              { value: "", label: "Choose stage..." },
              ...STAGES.map((s) => ({ value: s, label: STAGE_LABEL[s] })),
            ]}
          />
        </Field>
        <Button disabled={!stage} onClick={() => run("stage")}>
          Apply
        </Button>
      </div>
    </Modal>
  );
}

function AddMore({
  seqs,
  stats,
  onClose,
  onDone,
}: {
  seqs: Sequence[];
  stats: Stats | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const [seqId, setSeqId] = React.useState(seqs[0]?.id ?? "");
  const [tag, setTag] = React.useState("");
  const [stage, setStage] = React.useState("prospect");
  const [q, setQ] = React.useState("");
  const [n, setN] = React.useState<number | null>(null);
  const query = toQuery({ stages: stage, tag, q, sequenceId: "__none__" });
  React.useEffect(() => {
    api<{ total: number }>(`/api/leads?${query}&per=1`)
      .then((r) => setN(r.total))
      .catch(() => setN(null));
  }, [query]);
  const go = async () => {
    const seq = seqs.find((s) => s.id === seqId);
    if (!seq) return;
    const e = enrolPatch(seq);
    const t = toast.loading(`Enrolling ${n ?? ""} leads…`);
    try {
      await api("/api/leads/bulk", {
        method: "PATCH",
        json: { query, set: e.set, addTags: e.addTags },
      });
      t.success(`Enrolled ${n ?? ""} leads`);
      onDone();
      onClose();
    } catch (er) {
      t.error((er as Error).message);
    }
  };
  return (
    <Modal open onClose={onClose} title="Add more leads to a sequence">
      <div className="grid gap-2">
        <Field label="Sequence">
          <Sel
            value={seqId}
            onChange={setSeqId}
            options={seqs.map((s) => ({ value: s.id, label: s.name }))}
          />
        </Field>
        <Field label="Stage">
          <Sel
            value={stage}
            onChange={setStage}
            options={STAGES.map((s) => ({ value: s, label: STAGE_LABEL[s] }))}
          />
        </Field>
        <Field label="Tag">
          <Sel
            value={tag}
            onChange={setTag}
            options={[
              { value: "", label: "Any tag" },
              ...(stats?.tags ?? []).map((t) => ({
                value: t.tag,
                label: `${t.tag} (${t.count})`,
              })),
            ]}
          />
        </Field>
        <Field label="Search">
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Name, company, phone"
          />
        </Field>
        <div className="text-sm">
          {n === null ? "..." : `${n} matching leads not in a sequence`}
        </div>
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button
          disabled={!n}
          onClick={async () => {
            if (await confirmDialog(`Enrol ${n} leads?`)) await go();
          }}
        >
          Enrol {n ?? ""}
        </Button>
      </div>
    </Modal>
  );
}

export function RunningTab() {
  const router = useRouter();
  const [seqs] = useStore("sequences");
  const [templates] = useStore("templates");
  const [settings, setSettings] = useSettings();
  const stats = useStats();
  const queued = useQueuedMail();
  const emailFull = useEmailFull();
  const seqId =
    settings.activeSequenceId &&
    seqs.some((s) => s.id === settings.activeSequenceId)
      ? settings.activeSequenceId
      : (seqs[0]?.id ?? "");
  const seq = seqs.find((s) => s.id === seqId);
  const [f, setF] = React.useState({
    step: "all",
    st: "open",
    eq: "",
    ex: "",
    tz: "",
    tag: "",
    sort: "nextDueAt",
    dir: "asc",
  });
  const [page, setPage] = React.useState(1);
  const [data, setData] = React.useState<{ rows: Lead[]; total: number }>({
    rows: [],
    total: 0,
  });
  const [sel, setSel] = React.useState<Set<string>>(new Set());
  const [compose, setCompose] = React.useState<Lead | null>(null);
  const [bulkEdit, setBulkEdit] = React.useState(false);
  const [addMore, setAddMore] = React.useState(false);
  const [prog, setProg] = React.useState<{
    done: number;
    total: number;
    sent: number;
    skipped: number;
  } | null>(null);
  const stopRef = React.useRef(false);
  const [rev, setRev] = React.useState(0);
  React.useEffect(() => onChanged(() => setRev((r) => r + 1)), []);

  const baseQ = React.useMemo(
    () => ({
      sequenceId: seqId,
      dueBefore:
        f.st !== "done" && f.st !== "today" && f.step === "due"
          ? endOfDay(new Date()).toISOString()
          : undefined,
      outreachSince:
        f.st === "today" ? startOfDay(new Date()).toISOString() : undefined,
      outreach:
        f.st === "started" ? "yes" : f.st === "fresh" ? "no" : undefined,
      stepLabel:
        f.st === "done"
          ? "Done"
          : f.step !== "due" && f.step !== "all"
            ? f.step
            : undefined,
      excludeStepLabel:
        f.st === "open" ||
        f.st === "today" ||
        f.st === "started" ||
        f.st === "fresh"
          ? "Done"
          : undefined,
      tz: f.tz,
      tag: f.tag,
      equipment: f.eq,
      excludeEquipment: f.ex,
    }),
    [seqId, f],
  );
  const listUrl = `/api/leads?${toQuery({ ...baseQ, sort: f.sort, dir: f.dir, page, per: PER })}`;
  // loading until the latest request (url + refetch counter) has finished
  const request = `${listUrl}#${rev}`;
  const [doneRequest, setDoneRequest] = React.useState("");
  const loading = !!seqId && doneRequest !== request;
  React.useEffect(() => {
    if (!seqId) return;
    let alive = true;
    api<{ rows: Lead[]; total: number }>(listUrl)
      .then((r) => {
        if (alive) setData(r);
      })
      .catch((e) => toast.error(e.message))
      .finally(() => alive && setDoneRequest(request));
    return () => {
      alive = false;
    };
  }, [listUrl, request, seqId]);
  // a new filter or sequence goes back to page 1 with nothing selected
  const [shownFor, setShownFor] = React.useState({ seqId, f });
  if (shownFor.seqId !== seqId || shownFor.f !== f) {
    setShownFor({ seqId, f });
    setPage(1);
    setSel(new Set());
  }

  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  const refresh = () => setRev((r) => r + 1);
  const statSeq = stats?.sequences.find((s) => s.id === seqId);
  const dueCount = statSeq?.due ?? 0;
  const known = (id?: string | null) => !!id && seqs.some((s) => s.id === id);
  const foreign = data.rows.some((l) => l.sequenceId && !known(l.sequenceId));

  // Hand the lead page this list so its previous/next arrows walk the rows you are looking at.
  const go = (id: string, extra = "") => {
    stash();
    router.push(`/prospecting/${id}?queue=1${extra}`);
  };
  const stash = () => {
    try {
      sessionStorage.setItem(
        "dd:queue",
        JSON.stringify({ ids: data.rows.map((r) => r.id), at: Date.now() }),
      );
    } catch {
      /* ignore */
    }
  };
  const startDue = async () => {
    try {
      const n = await nextDueLead(seqId);
      if (!n) return toast.success("Nothing due today");
      if (n.resumed) toast.success("Resuming where you left off");
      router.push(`/prospecting/${n.id}?queue=1`);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  const clearDue = async () => {
    if (!(await confirmDialog(`Push ${dueCount} due leads to tomorrow?`)))
      return;
    const t = startOfDay(new Date());
    t.setDate(t.getDate() + 1);
    const progress = toast.loading("Clearing due leads…");
    try {
      await api("/api/leads/bulk", {
        method: "PATCH",
        json: {
          query: toQuery({
            sequenceId: seqId,
            dueBefore: endOfDay(new Date()).toISOString(),
          }),
          set: { nextDueAt: t.toISOString() },
        },
      });
      progress.success("Cleared due today");
      refresh();
    } catch (e) {
      progress.error((e as Error).message);
    }
  };
  const sendDue = async () => {
    if (!seq) return;
    const release = startBatch();
    if (!release) return toast.info("A batch of emails is already going out");
    stopRef.current = false;
    const t = toast.loading("Collecting due emails…");
    try {
      const all: Lead[] = [];
      for (let p = 1; p < 40; p++) {
        const r = await api<{ rows: Lead[]; total: number }>(
          `/api/leads?${toQuery({ sequenceId: seqId, dueBefore: endOfDay(new Date()).toISOString(), sort: "nextDueAt", page: p, per: 200 })}`,
        );
        all.push(...r.rows);
        if (all.length >= r.total || !r.rows.length) break;
      }
      const acts = flatten(seq);
      const todo = all.filter((l) => acts[l.stepIndex]?.kind === "email");
      if (!todo.length) return t.info("No due emails");
      t.dismiss();
      if (
        !(await confirmDialog(
          `Send ${todo.length} emails, about ${settings.sendSpacingSec}s apart? Keep this tab open.`,
        ))
      )
        return;
      let sent = 0,
        skipped = 0;
      setProg({ done: 0, total: todo.length, sent, skipped });
      const sending = toast.loading(`Sending 0/${todo.length} emails…`, {
        label: "Stop",
        onClick: () => {
          stopRef.current = true;
        },
      });
      for (let i = 0; i < todo.length; i++) {
        if (stopRef.current) break;
        if (emailsSentToday() >= settings.dailyEmailCap) {
          toast.error("Daily cap reached, stopped");
          break;
        }
        const l = todo[i];
        const a = acts[l.stepIndex];
        const tpl = templates.find((t) => t.id === a.templateId);
        if (!isEmail(l.email) || !tpl) skipped++;
        else {
          try {
            const text = renderTemplate(
              tpl.body,
              l,
              settings.userName,
              settings.company,
            );
            const went = await inMailQueue(async () => {
              const fresh = await getLead(l.id);
              // already emailed or moved on by hand since the list was collected
              if (fresh.stepIndex !== l.stepIndex) return false;
              await sendLeadEmail(fresh, {
                to: l.email!.trim(),
                subject: renderTemplate(
                  tpl.subject,
                  l,
                  settings.userName,
                  settings.company,
                ),
                ...withSignature(text, settings),
              });
              return true;
            });
            if (went) sent++;
            else skipped++;
          } catch (e) {
            if (e instanceof SentButNotSaved) sent++;
            else skipped++;
            toast.error(`${l.company}: ${(e as Error).message}`);
          }
          if (i < todo.length - 1 && !stopRef.current) {
            const ms = jitteredMs(settings.sendSpacingSec);
            for (let w = 0; w < ms && !stopRef.current; w += 500)
              await sleep(Math.min(500, ms - w));
          }
        }
        setProg({ done: i + 1, total: todo.length, sent, skipped });
        sending.update(
          `Sending ${i + 1}/${todo.length} emails…`,
          i + 1,
          todo.length,
        );
      }
      sending.success(`Sent ${sent}, skipped ${skipped}`);
    } catch (e) {
      t.error((e as Error).message);
    } finally {
      release();
      t.dismiss();
      setTimeout(() => setProg(null), 2500);
      refresh();
    }
  };

  const copy = (t?: string | null) => {
    if (t) {
      navigator.clipboard?.writeText(t);
      toast.success("Copied");
    }
  };
  const markSelDone = async () => {
    if (!seq) return;
    const d = donePatch(seq);
    const t = toast.loading(`Marking ${sel.size} done…`);
    try {
      await api("/api/leads/bulk", {
        method: "PATCH",
        json: { ids: [...sel], set: d.set, addTags: d.addTags },
      });
      t.success(`Marked ${sel.size} done`);
      setSel(new Set());
      refresh();
    } catch (e) {
      t.error((e as Error).message);
    }
  };
  const syncLogs = async () => {
    if (!seq) return;
    if (
      !(await confirmDialog(
        "Move leads forward to match the calls and emails already logged? Steps only move forward; finished leads are untouched.",
      ))
    )
      return;
    const t = toast.loading("Reading call and email logs…");
    try {
      const acts = flatten(seq);
      const r = await api<{
        rows: {
          id: string;
          stepIndex: number;
          sequenceStart: string | null;
          types: string[];
          lastCallAt: string | null;
          lastActivityAt: string | null;
          loggedCall: string | null;
          loggedAny: string | null;
        }[];
      }>(`/api/sequence-logs?sequenceId=${seqId}`);
      let n = 0;
      for (const [i, l] of r.rows.entries()) {
        t.update(
          `Syncing ${i + 1}/${r.rows.length} leads…`,
          i + 1,
          r.rows.length,
        );
        let idx = 0;
        for (const t of l.types) {
          if (idx >= acts.length) break;
          if (t === "skip" || t === acts[idx].kind) idx++;
        }
        const newer = (a: string | null, b: string | null) =>
          !!a && (!b || +new Date(a) > +new Date(b));
        const set: Record<string, unknown> = {};
        let tags: string[] = [];
        if (idx > l.stepIndex) {
          const p =
            idx >= acts.length
              ? donePatch(seq)
              : advancePatch(seq, {
                  stepIndex: idx - 1,
                  sequenceStart: l.sequenceStart,
                });
          Object.assign(set, p.set);
          tags = p.addTags;
        }
        if (newer(l.loggedCall, l.lastCallAt)) set.lastCallAt = l.loggedCall;
        if (newer(l.loggedAny, l.lastActivityAt))
          set.lastActivityAt = l.loggedAny;
        if (!Object.keys(set).length) continue;
        await api(`/api/leads/${l.id}`, {
          method: "PATCH",
          json: { set, addTags: tags },
        });
        n++;
      }
      t.success(n ? `Updated ${n} leads` : "Nothing to update");
      refresh();
    } catch (e) {
      t.error((e as Error).message);
    }
  };
  const allSel = data.rows.length > 0 && data.rows.every((r) => sel.has(r.id));
  const sortBy = (k: string) =>
    set({ sort: k, dir: f.sort === k && f.dir === "asc" ? "desc" : "asc" });
  const pages = Math.max(1, Math.ceil(data.total / PER));
  const stepOptions = seq ? [...new Set(flatten(seq).map((a) => a.label))] : [];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" onClick={() => setAddMore(true)}>
          Add more
        </Button>
        <Button onClick={startDue} disabled={!dueCount}>
          Start due today ({dueCount} left)
        </Button>
        <Button
          variant="secondary"
          onClick={sendDue}
          disabled={!!prog || !dueCount || emailFull}
        >
          {emailFull ? EMAIL_FULL : "Send due emails"}
        </Button>
        <Button
          variant="outline"
          onClick={syncLogs}
          title="Move steps forward to match calls and emails already logged"
        >
          Sync from logs
        </Button>
        <Button variant="outline" onClick={clearDue} disabled={!dueCount}>
          Clear due today
        </Button>
        {sel.size > 0 && (
          <Button variant="secondary" onClick={() => setBulkEdit(true)}>
            Edit {sel.size} selected
          </Button>
        )}
        {sel.size > 0 && seq && (
          <Button variant="secondary" onClick={markSelDone}>
            Mark {sel.size} done
          </Button>
        )}
      </div>
      {prog && (
        <div
          className="rounded-lg border border-border bg-card p-3 text-sm"
          role="status"
        >
          <div className="mb-1 flex justify-between">
            <span>
              Sending {prog.done}/{prog.total} (sent {prog.sent}, skipped{" "}
              {prog.skipped})
            </span>
            <Button
              size="xs"
              variant="destructive"
              onClick={() => (stopRef.current = true)}
            >
              Stop
            </Button>
          </div>
          <Progress value={(prog.done / prog.total) * 100} />
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Field label="Sequence">
          <Sel
            className="min-w-40"
            value={seqId}
            onChange={(v) => {
              setSettings((p) => ({ ...p, activeSequenceId: v }));
              set({ step: "all" });
            }}
            options={seqs.map((s) => {
              const st = stats?.sequences.find((x) => x.id === s.id);
              return { value: s.id, label: `${s.name} (${st?.enrolled ?? 0})` };
            })}
          />
        </Field>
        <Field label="Status">
          <Sel
            className="min-w-32"
            value={f.st}
            onChange={(v) => set({ st: v })}
            options={[
              { value: "", label: "All" },
              { value: "open", label: "Not done" },
              { value: "today", label: "Called today" },
              { value: "started", label: "In progress (called)" },
              { value: "fresh", label: "Not started" },
              { value: "done", label: "Done" },
            ]}
          />
        </Field>
        <Field label="Step">
          <Sel
            className="min-w-32"
            value={f.step}
            onChange={(v) => set({ step: v })}
            options={[
              { value: "due", label: "Due today" },
              { value: "all", label: "All steps" },
              ...stepOptions.map((l) => ({ value: l, label: l })),
            ]}
          />
        </Field>
        <Field label="Equipment">
          <Sel
            className="min-w-32"
            value={f.eq}
            onChange={(v) => set({ eq: v })}
            options={[
              { value: "", label: "Any" },
              ...EQUIPMENT.map((e) => ({ value: e, label: EQUIP_LABEL[e] })),
            ]}
          />
        </Field>
        <Field label="Take out...">
          <Sel
            className="min-w-32"
            value={f.ex}
            onChange={(v) => set({ ex: v })}
            options={[
              { value: "", label: "None" },
              ...EQUIPMENT.map((e) => ({ value: e, label: EQUIP_LABEL[e] })),
            ]}
          />
        </Field>
        <Field label="Time zone">
          <Sel
            className="min-w-32"
            value={f.tz}
            onChange={(v) => set({ tz: v })}
            options={[
              { value: "", label: "All" },
              ...TZ_LIST.map((z) => ({
                value: z,
                label: `${z} · ${localTime(z)}`,
              })),
            ]}
          />
        </Field>
        <Field label="Sequence tag">
          <Sel
            className="min-w-32"
            value={f.tag}
            onChange={(v) => set({ tag: v })}
            options={[
              { value: "", label: "All" },
              ...(stats?.tags ?? []).map((t) => ({
                value: t.tag,
                label: `${t.tag} (${t.count})`,
              })),
            ]}
          />
        </Field>
      </div>
      {foreign && (
        <div className="rounded-lg border border-border bg-muted/50 p-2 text-sm">
          Some leads belong to a sequence that is not in this browser. Step
          labels are shown;{" "}
          <Link className="text-primary underline" href="/settings">
            import your settings
          </Link>{" "}
          to restore it.
        </div>
      )}
      <div
        aria-busy={loading}
        className={cn(
          "rounded-xl border border-border transition-opacity",
          loading && "opacity-60",
        )}
      >
        <Table>
          <TableHeader className="bg-muted/50 text-xs uppercase">
            <TableRow>
              <TableHead>
                <Checkbox
                  aria-label="Select all"
                  checked={allSel}
                  onCheckedChange={(v) =>
                    setSel(v ? new Set(data.rows.map((r) => r.id)) : new Set())
                  }
                />
              </TableHead>
              <TableHead>#</TableHead>
              <TableHead>Carrier</TableHead>
              <TableHead>Tags</TableHead>
              <TableHead>Contact</TableHead>
              <TableHead
                className="cursor-pointer"
                onClick={() => sortBy("timezone")}
              >
                Time zone
              </TableHead>
              <TableHead
                className="cursor-pointer"
                onClick={() => sortBy("nextDueAt")}
              >
                Outreach
              </TableHead>
              <TableHead>Stage</TableHead>
              <TableHead>Progress</TableHead>
              <TableHead>Resources</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.rows.map((l, i) => {
              const ls = seqs.find((s) => s.id === l.sequenceId);
              const acts = ls ? flatten(ls) : [];
              const a = acts[l.stepIndex];
              const lt = localTime(l.timezone);
              return (
                <TableRow key={l.id}>
                  <TableCell>
                    <Checkbox
                      aria-label={`Select ${l.company}`}
                      checked={sel.has(l.id)}
                      onCheckedChange={(v) =>
                        setSel((p) => {
                          const n = new Set(p);
                          v ? n.add(l.id) : n.delete(l.id);
                          return n;
                        })
                      }
                    />
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {(page - 1) * PER + i + 1}
                  </TableCell>
                  <TableCell>
                    <Link
                      href={`/prospecting/${l.id}?queue=1`}
                      onClick={stash}
                      className="font-medium hover:underline"
                    >
                      {l.ownerName || l.company}
                    </Link>
                    <div className="text-xs text-muted-foreground">
                      {l.company}
                      {l.state ? ` · ${l.state}` : ""}
                    </div>
                  </TableCell>
                  <TableCell className="max-w-40">
                    <div className="flex flex-wrap gap-1">
                      {l.tags.slice(0, 2).map((t) => (
                        <Badge
                          key={t}
                          variant="secondary"
                          className="max-w-full truncate"
                        >
                          {t}
                        </Badge>
                      ))}
                    </div>
                  </TableCell>
                  <TableCell className="text-xs">
                    <Button
                      variant="link"
                      size="xs"
                      className="h-auto p-0 text-foreground"
                      onClick={() => copy(l.phone)}
                    >
                      {l.phone || "No phone"}
                    </Button>
                    <Button
                      variant="link"
                      size="xs"
                      className="block h-auto p-0 text-foreground"
                      onClick={() => copy(l.email)}
                    >
                      {l.email || "No email"}
                    </Button>
                  </TableCell>
                  <TableCell className="text-xs">
                    {l.timezone ?? "-"} {lt}
                  </TableCell>
                  <TableCell>
                    <div className="text-xs font-medium">
                      {l.stepLabel ?? "-"}
                    </div>
                    {l.sequenceId && l.stepLabel !== "Done" && (
                      <div className="mt-1 flex gap-1">
                        {a?.kind === "call" && (
                          <>
                            <Button
                              size="xs"
                              variant="outline"
                              onClick={() =>
                                skipStep(l).catch((e) => toast.error(e.message))
                              }
                            >
                              Skip
                            </Button>
                            <Button
                              size="xs"
                              variant="outline"
                              onClick={() => go(l.id, "&log=1")}
                            >
                              Log
                            </Button>
                            {l.phone ? (
                              <Button
                                size="xs"
                                variant="call"
                                onClick={() => {
                                  placeCall(l.phone!);
                                  go(l.id);
                                }}
                              >
                                Dial
                              </Button>
                            ) : (
                              <span className="text-xs text-muted-foreground">
                                No phone
                              </span>
                            )}
                          </>
                        )}
                        {a?.kind === "email" && (
                          <>
                            {isEmail(l.email) ? (
                              <Button
                                size="xs"
                                loading={queued.has(`lead:${l.id}`)}
                                disabled={emailFull}
                                onClick={() => setCompose(l)}
                              >
                                {emailFull ? EMAIL_FULL : "Email"}
                              </Button>
                            ) : (
                              <span className="text-xs text-muted-foreground">
                                No email
                              </span>
                            )}
                            <Button
                              size="xs"
                              variant="outline"
                              onClick={() =>
                                skipStep(l).catch((e) => toast.error(e.message))
                              }
                            >
                              Skip
                            </Button>
                          </>
                        )}
                        {a?.kind === "text" && (
                          <>
                            <Button
                              size="xs"
                              variant="outline"
                              onClick={() =>
                                skipStep(l).catch((e) => toast.error(e.message))
                              }
                            >
                              Skip
                            </Button>
                            {l.phone && (
                              <Button
                                size="xs"
                                onClick={() =>
                                  window.open(
                                    `sms:${l.phone}?body=${encodeURIComponent(a.smsBody ?? "")}`,
                                    "_self",
                                  )
                                }
                              >
                                Text
                              </Button>
                            )}
                          </>
                        )}
                        {!a && (
                          <Button
                            size="xs"
                            variant="outline"
                            onClick={() => go(l.id)}
                          >
                            Open
                          </Button>
                        )}
                        {ls && (
                          <Button
                            size="xs"
                            variant="ghost"
                            title="Keep in the sequence but mark it finished"
                            onClick={() => {
                              const d = donePatch(ls);
                              return patchLead(l.id, {
                                set: d.set,
                                addTags: d.addTags,
                              })
                                .then(refresh)
                                .catch((e) => toast.error(e.message));
                            }}
                          >
                            Mark done
                          </Button>
                        )}
                      </div>
                    )}
                  </TableCell>
                  <TableCell className="text-xs">{l.stage}</TableCell>
                  <TableCell className="text-xs">
                    {ls ? (
                      <div className="flex flex-wrap items-center gap-1">
                        {(["call", "email", "text"] as const).map((k) => {
                          const ks = acts
                            .map((x, n) => ({ x, n }))
                            .filter((o) => o.x.kind === k);
                          if (!ks.length) return null;
                          const dn = ks.filter((o) => o.n < l.stepIndex).length;
                          const full = dn === ks.length;
                          return (
                            <span
                              key={k}
                              title={`${dn} of ${ks.length} ${k}s done`}
                              className={cn(
                                "rounded-full px-1.5 py-0.5 whitespace-nowrap",
                                full
                                  ? "bg-primary/15 text-primary"
                                  : "border border-border text-muted-foreground",
                              )}
                            >
                              {full ? "✓ " : ""}
                              {dn}/{ks.length}{" "}
                              {k === "call"
                                ? "calls"
                                : k === "email"
                                  ? "emails"
                                  : "texts"}
                            </span>
                          );
                        })}
                        {l.stepLabel === "Done" && (
                          <Badge variant="secondary">Done</Badge>
                        )}
                      </div>
                    ) : (
                      "-"
                    )}
                  </TableCell>
                  <TableCell className="text-xs">
                    {settings.researchLinks.slice(0, 2).map((r) => (
                      <a
                        key={r.label}
                        target="_blank"
                        rel="noreferrer"
                        className="mr-2 text-primary hover:underline"
                        href={r.url
                          .replace("{dot}", l.dotNumber ?? "")
                          .replace("{mc}", l.mcNumber ?? "")
                          .replace("{company}", encodeURIComponent(l.company))}
                      >
                        {r.label}
                      </a>
                    ))}
                  </TableCell>
                </TableRow>
              );
            })}
            {!data.rows.length && (
              <TableRow>
                <TableCell
                  colSpan={10}
                  className="p-6 text-center text-muted-foreground"
                >
                  {loading ? "Loading..." : "No leads in this view."}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <span className="flex items-center gap-1.5">
          {data.total} leads
          {loading && (
            <Loader2 className="size-3.5 animate-spin" aria-label="Loading" />
          )}
        </span>
        <div className="flex items-center gap-2">
          <Button
            size="xs"
            variant="outline"
            disabled={loading || page <= 1}
            onClick={() => setPage(page - 1)}
          >
            Prev
          </Button>
          <span>
            {page} / {pages}
          </span>
          <Button
            size="xs"
            variant="outline"
            disabled={loading || page >= pages}
            onClick={() => setPage(page + 1)}
          >
            Next
          </Button>
        </div>
      </div>
      {compose && (
        <EmailCompose
          key={compose.id}
          lead={compose}
          seq={seqs.find((s) => s.id === compose.sequenceId)}
          onClose={() => setCompose(null)}
        />
      )}
      {bulkEdit && (
        <BulkEdit
          ids={[...sel]}
          onClose={() => setBulkEdit(false)}
          onDone={() => {
            setSel(new Set());
            refresh();
          }}
        />
      )}
      {addMore && (
        <AddMore
          seqs={seqs}
          stats={stats}
          onClose={() => setAddMore(false)}
          onDone={refresh}
        />
      )}
    </div>
  );
}
