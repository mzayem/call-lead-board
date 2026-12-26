"use client";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { useStore, useSettings } from "@/lib/store";
import { BUILTIN_TEMPLATES } from "@/lib/presets";
import { renderTemplate } from "@/lib/sequence";
import type { EmailTemplate } from "@/lib/types";
import { toast } from "@/components/app/toast";
import { confirmDialog } from "@/components/app/lead-bits";
import { SigPreview } from "@/components/settings/rich-signature";
import { Field, Modal, insertAt, MERGE_FIELDS, SAMPLE_LEAD } from "./ui";

export function TemplateEditor({
  tpl,
  onClose,
}: {
  tpl: EmailTemplate | null;
  onClose: () => void;
}) {
  const [, setTemplates] = useStore("templates");
  const [settings] = useSettings();
  const [t, setT] = React.useState<EmailTemplate | null>(tpl);
  const subj = React.useRef<HTMLInputElement>(null);
  const body = React.useRef<HTMLTextAreaElement>(null);
  const focus = React.useRef<"subject" | "body">("body");
  if (!t) return null;
  const disp = settings.userName || "Your Name";
  const chip = (k: string) => {
    const text = `{{${k}}}`;
    if (focus.current === "subject")
      insertAt(subj.current, t.subject, text, (v) =>
        setT({ ...t, subject: v }),
      );
    else insertAt(body.current, t.body, text, (v) => setT({ ...t, body: v }));
  };
  const save = () => {
    if (!t.name.trim()) return toast.error("Name required");
    setTemplates((p) =>
      p.some((x) => x.id === t.id)
        ? p.map((x) => (x.id === t.id ? t : x))
        : [...p, t],
    );
    toast.success("Template saved");
    onClose();
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={tpl && tpl.name ? `Edit: ${tpl.name}` : "New template"}
      wide
    >
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2">
          <Field label="Name">
            <Input
              value={t.name}
              onChange={(e) => setT({ ...t, name: e.target.value })}
            />
          </Field>
          <Field label="Subject">
            <Input
              ref={subj}
              value={t.subject}
              onFocus={() => (focus.current = "subject")}
              onChange={(e) => setT({ ...t, subject: e.target.value })}
            />
          </Field>
          <Field label="Body">
            <Textarea
              ref={body}
              rows={10}
              className="min-h-48"
              value={t.body}
              onFocus={() => (focus.current = "body")}
              onChange={(e) => setT({ ...t, body: e.target.value })}
            />
          </Field>
          <div className="flex flex-wrap gap-1" aria-label="Merge fields">
            {MERGE_FIELDS.map((k) => (
              <Button
                key={k}
                type="button"
                size="xs"
                variant="outline"
                onClick={() => chip(k)}
              >{`{{${k}}}`}</Button>
            ))}
          </div>
        </div>
        <div className="rounded-lg border border-border bg-card p-3 text-sm">
          <div className="mb-1 text-xs uppercase text-muted-foreground">
            Preview (sample lead)
          </div>
          <div className="font-medium">
            {renderTemplate(t.subject, SAMPLE_LEAD, disp, settings.company)}
          </div>
          <pre className="mt-2 whitespace-pre-wrap font-sans">
            {renderTemplate(t.body, SAMPLE_LEAD, disp, settings.company)}
          </pre>
          {settings.signature && (
            <div className="mt-2">
              <SigPreview
                text={settings.signature}
                html={settings.signatureHtml}
              />
            </div>
          )}
        </div>
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button onClick={save}>Save</Button>
      </div>
    </Modal>
  );
}

export function TemplatesTab() {
  const [templates, setTemplates] = useStore("templates");
  const [sequences] = useStore("sequences");
  const [edit, setEdit] = React.useState<EmailTemplate | null>(null);
  const usedBy = (id: string) =>
    sequences
      .filter((s) => s.steps.some((st) => st.email && st.templateId === id))
      .map((s) => s.name);
  return (
    <div className="space-y-3">
      <div className="flex justify-between">
        <p className="text-sm text-muted-foreground">
          Merge fields like {"{{first}}"} are filled per carrier when sent.
        </p>
        <Button
          onClick={() =>
            setEdit({
              id: `t-${Date.now().toString(36)}`,
              name: "",
              subject: "",
              body: "",
            })
          }
        >
          Create new
        </Button>
      </div>
      <div className="divide-y divide-border rounded-xl border border-border">
        {templates.map((t) => {
          const built = BUILTIN_TEMPLATES.find((b) => b.id === t.id);
          const changed =
            built &&
            (built.subject !== t.subject ||
              built.body !== t.body ||
              built.name !== t.name);
          const used = usedBy(t.id);
          return (
            <div key={t.id} className="flex items-center gap-3 p-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 font-medium">
                  {t.name}
                  {t.isDefault && <Badge>Default</Badge>}
                </div>
                <div className="truncate text-xs text-muted-foreground">
                  {t.subject}
                  {used.length ? ` · used in ${used.join(", ")}` : ""}
                </div>
              </div>
              {built && changed && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setTemplates((p) =>
                      p.map((x) => (x.id === t.id ? { ...built } : x)),
                    );
                    toast.success("Restored default");
                  }}
                >
                  Use default
                </Button>
              )}
              <Button size="sm" variant="secondary" onClick={() => setEdit(t)}>
                Edit
              </Button>
              {!t.builtIn && (
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={async () => {
                    if (await confirmDialog(`Delete template "${t.name}"?`))
                      setTemplates((p) => p.filter((x) => x.id !== t.id));
                  }}
                >
                  Delete
                </Button>
              )}
            </div>
          );
        })}
      </div>
      {edit && <TemplateEditor key={edit.id} tpl={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}
