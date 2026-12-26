"use client";
import * as React from "react";
import { useActiveSequenceId } from "@/hooks/use-active-sequence";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { useStore, useSettings } from "@/lib/store";
import { PRESET_SEQUENCES } from "@/lib/presets";
import { sequenceSummary, endOfDay, flatten } from "@/lib/sequence";
import { api, toQuery } from "@/lib/client";
import type { Sequence, SeqStep, Lead } from "@/lib/types";
import { toast } from "@/components/app/toast";
import { confirmDialog } from "@/components/app/lead-bits";
import { Field, Sel } from "./ui";
import { TemplateEditor } from "./templates";

const kindOf = (s: Sequence) => {
  const a = flatten(s);
  const c = a.some((x) => x.kind === "call"),
    e = a.some((x) => x.kind === "email");
  return c && e ? "Call and email" : e ? "Email only" : "Calls";
};

export function runSequence(
  seqId: string,
  router: ReturnType<typeof useRouter>,
  setActive: (id: string) => void,
) {
  setActive(seqId);
  return api<{ rows: Lead[] }>(
    `/api/leads?${toQuery({ sequenceId: seqId, dueBefore: endOfDay(new Date()).toISOString(), sort: "nextDueAt", dir: "asc", per: 1 })}`,
  )
    .then((r) => {
      if (r.rows[0]) router.push(`/prospecting/${r.rows[0].id}?queue=1`);
      else toast.success("Nothing due today for this sequence");
    })
    .catch((e) => toast.error(e.message));
}

export function AllSequences({ counts }: { counts: Record<string, number> }) {
  const [seqs, setSeqs] = useStore("sequences");
  const [, setSettings] = useSettings();
  const activeId = useActiveSequenceId();
  const router = useRouter();
  const [editing, setEditing] = React.useState<Sequence | null>(null);
  if (editing)
    return <Builder seq={editing} onClose={() => setEditing(null)} />;
  const blank = (): Sequence => ({
    id: `seq-${Date.now().toString(36)}`,
    name: "New sequence",
    countWeekends: false,
    showTalkTrack: true,
    steps: [
      {
        day: 1,
        call: true,
        email: true,
        text: false,
        templateId: "t-intro",
        talkTrack: "",
      },
    ],
  });
  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <Button onClick={() => setEditing(blank())}>Create new</Button>
      </div>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {seqs.map((s) => (
          <div
            key={s.id}
            className={`rounded-xl border bg-card p-4 ${activeId === s.id ? "border-primary" : "border-border"}`}
          >
            <div className="flex items-start justify-between">
              <div className="font-medium">{s.name}</div>
              <Badge variant="secondary">{kindOf(s)}</Badge>
            </div>
            <div className="mt-1 text-xs text-muted-foreground">
              {sequenceSummary(s)}
            </div>
            <div className="mt-1 text-sm">{counts[s.id] ?? 0} enrolled</div>
            <div className="mt-3 flex gap-2">
              <Button
                size="sm"
                onClick={() =>
                  runSequence(s.id, router, (id) =>
                    setSettings((p) => ({ ...p, activeSequenceId: id })),
                  )
                }
              >
                Run
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setEditing(structuredClone(s))}
              >
                Edit
              </Button>
              <Button
                size="sm"
                variant="destructive"
                onClick={async () => {
                  if (
                    await confirmDialog(
                      `Delete sequence "${s.name}"? Enrolled leads keep their step label.`,
                    )
                  )
                    setSeqs((p) => p.filter((x) => x.id !== s.id));
                }}
              >
                Delete
              </Button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Builder({ seq, onClose }: { seq: Sequence; onClose: () => void }) {
  const [, setSeqs] = useStore("sequences");
  const [templates] = useStore("templates");
  const [d, setD] = React.useState<Sequence>(seq);
  const [tplEdit, setTplEdit] = React.useState<string | null>(null);
  const [newTpl, setNewTpl] = React.useState<string | null>(null);
  const steps = [...d.steps].sort((a, b) => a.day - b.day);
  const setSteps = (s: SeqStep[]) => setD({ ...d, steps: s });
  const upd = (i: number, p: Partial<SeqStep>) =>
    setSteps(steps.map((s, j) => (j === i ? { ...s, ...p } : s)));
  const usedBy = (tid: string) =>
    steps.filter((s) => s.email && s.templateId === tid).map((s) => s.day);
  const lastEmailIdx =
    steps
      .map((s, i) => (s.email ? i : -1))
      .filter((i) => i >= 0)
      .pop() ?? -1;
  const firstDay = steps[0]?.day ?? 1;
  const newStep = (day: number): SeqStep => ({
    day,
    call: true,
    email: false,
    text: false,
    templateId: null,
    talkTrack: "",
  });
  const rel = (s: SeqStep, i: number) => {
    if (i === 0) return "Day the lead is added";
    const diff = s.day - firstDay;
    return `${diff} ${d.countWeekends ? "calendar " : "working "}day${diff === 1 ? "" : "s"} after Day ${firstDay}`;
  };
  const addBetween = (i: number) => {
    const a = steps[i].day,
      b = steps[i + 1].day;
    const day = Math.min(30, Math.floor((a + b) / 2) || a + 1);
    setSteps([...steps, newStep(day === a ? a + 1 : day)]);
  };
  const save = () => {
    if (!d.name.trim()) return toast.error("Name required");
    const clean = { ...d, steps };
    setSeqs((p) =>
      p.some((x) => x.id === clean.id)
        ? p.map((x) => (x.id === clean.id ? clean : x))
        : [...p, clean],
    );
    toast.success("Sequence saved");
    onClose();
  };
  const editingTpl = templates.find((t) => t.id === tplEdit) ?? null;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-4">
        <Field label="Name" className="w-64">
          <Input
            value={d.name}
            onChange={(e) => setD({ ...d, name: e.target.value })}
          />
        </Field>
        <label className="flex items-center gap-1.5 text-sm">
          <Switch
            size="sm"
            checked={d.countWeekends}
            onCheckedChange={(v) => setD({ ...d, countWeekends: v })}
          />
          Count every day (ignore days off)
        </label>
        <a
          href="/settings#sec-calendar"
          target="_blank"
          rel="noreferrer"
          className="text-sm underline underline-offset-2 text-muted-foreground hover:text-foreground"
        >
          Weekends &amp; holidays…
        </a>
        <label className="flex items-center gap-1.5 text-sm">
          <Switch
            size="sm"
            checked={d.showTalkTrack}
            onCheckedChange={(v) => setD({ ...d, showTalkTrack: v })}
          />
          Show talk track
        </label>
        <Button
          variant="outline"
          size="sm"
          onClick={() =>
            setD({ ...d, steps: structuredClone(PRESET_SEQUENCES[0].steps) })
          }
        >
          Use the 14-day plan
        </Button>
        <div className="ml-auto text-sm text-muted-foreground">
          {sequenceSummary({ ...d, steps })}
        </div>
      </div>
      <div className="space-y-2">
        {steps.map((s, i) => {
          const tpl = templates.find((t) => t.id === s.templateId);
          return (
            <React.Fragment key={i}>
              <div className="rounded-xl border border-border bg-card p-3">
                <div className="flex flex-wrap items-center gap-3">
                  <Sel
                    label="Day"
                    className="w-24"
                    value={String(s.day)}
                    onChange={(v) => upd(i, { day: Number(v) })}
                    options={Array.from({ length: 30 }, (_, k) => ({
                      value: String(k + 1),
                      label: `Day ${k + 1}`,
                    }))}
                  />
                  <span className="text-xs text-muted-foreground">
                    {rel(s, i)}
                  </span>
                  {(["call", "email", "text"] as const).map((k) => (
                    <label
                      key={k}
                      className="flex items-center gap-1 text-sm capitalize"
                    >
                      <Checkbox
                        checked={s[k]}
                        onCheckedChange={(v) => upd(i, { [k]: v })}
                      />
                      {k}
                    </label>
                  ))}
                  <Button
                    className="ml-auto"
                    size="xs"
                    variant="destructive"
                    onClick={() => setSteps(steps.filter((_, j) => j !== i))}
                  >
                    Remove day
                  </Button>
                </div>
                {s.call && (
                  <Field label="Call talk track" className="mt-2">
                    <Textarea
                      rows={2}
                      value={s.talkTrack ?? ""}
                      onChange={(e) => upd(i, { talkTrack: e.target.value })}
                    />
                  </Field>
                )}
                {s.email && (
                  <div className="mt-2 space-y-2 rounded-lg bg-muted/40 p-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="text-xs font-medium">
                        DAY {s.day} SENDS:{" "}
                        <span className="font-normal">
                          {tpl?.subject ?? "(no template)"}
                        </span>
                      </div>
                      {tpl && (
                        <Button
                          size="xs"
                          variant="outline"
                          onClick={() => setTplEdit(tpl.id)}
                        >
                          Edit
                        </Button>
                      )}
                      <Button
                        size="xs"
                        variant="outline"
                        onClick={() => {
                          const id = `t-${Date.now().toString(36)}`;
                          setNewTpl(id);
                          upd(i, { templateId: id });
                        }}
                      >
                        Write a new email
                      </Button>
                    </div>
                    <Sel
                      label="Template"
                      value={s.templateId ?? ""}
                      onChange={(v) => upd(i, { templateId: v || null })}
                      placeholder="Choose template..."
                      options={[
                        { value: "", label: "Choose template..." },
                        ...templates.map((t) => {
                          const u = usedBy(t.id);
                          return {
                            value: t.id,
                            label: `${t.name}${u.length ? ` (Day ${u.join(", ")})` : ""}`,
                          };
                        }),
                      ]}
                    />
                    {i === lastEmailIdx && (
                      <label className="flex items-center gap-1.5 text-sm">
                        <Checkbox
                          checked={!!s.breakup}
                          onCheckedChange={(v) => upd(i, { breakup: v })}
                        />
                        Break-up email (closes the file)
                      </label>
                    )}
                  </div>
                )}
                {s.text && (
                  <Field
                    label="Text message (logged; opens sms:)"
                    className="mt-2"
                  >
                    <Textarea
                      rows={2}
                      value={s.smsBody ?? ""}
                      onChange={(e) => upd(i, { smsBody: e.target.value })}
                    />
                  </Field>
                )}
              </div>
              {i < steps.length - 1 && steps[i + 1].day - s.day > 1 && (
                <Button
                  type="button"
                  variant="link"
                  size="xs"
                  className="mx-auto flex"
                  onClick={() => addBetween(i)}
                >
                  + Add a day between Day {s.day} and Day {steps[i + 1].day}
                </Button>
              )}
            </React.Fragment>
          );
        })}
      </div>
      <div className="flex gap-2">
        <Button
          variant="outline"
          onClick={() =>
            setSteps([
              ...steps,
              newStep(Math.min(30, (steps[steps.length - 1]?.day ?? 0) + 1)),
            ])
          }
        >
          Add a day
        </Button>
        <Button onClick={save}>Save changes</Button>
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
      </div>
      {(tplEdit || newTpl) && (
        <TemplateEditor
          key={editingTpl?.id ?? newTpl}
          tpl={
            editingTpl ??
            (newTpl ? { id: newTpl, name: "", subject: "", body: "" } : null)
          }
          onClose={() => {
            setTplEdit(null);
            setNewTpl(null);
          }}
        />
      )}
    </div>
  );
}
