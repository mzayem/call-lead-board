"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Modal } from "@/components/sequence/ui";
import { sanitizeHtml, htmlToText } from "@/lib/signature";

/** Rich-text (contenteditable) signature. Pasted content keeps its styling, like pasting into Word. */
export function RichSignature({
  html,
  onChange,
}: {
  html: string;
  onChange: (html: string, text: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [src, setSrc] = useState("");

  useEffect(() => {
    if (ref.current && ref.current.innerHTML !== html)
      ref.current.innerHTML = html;
  }, [html]);

  const commit = () => {
    const h = sanitizeHtml(ref.current?.innerHTML ?? "");
    onChange(h, htmlToText(h));
  };
  const onPaste = (e: React.ClipboardEvent) => {
    const h = e.clipboardData.getData("text/html");
    if (!h) return; // plain text: browser default
    e.preventDefault();
    document.execCommand("insertHTML", false, sanitizeHtml(h));
    commit();
  };
  const apply = () => {
    const h = sanitizeHtml(src);
    if (ref.current) ref.current.innerHTML = h;
    onChange(h, htmlToText(h));
    setOpen(false);
    setSrc("");
  };
  const fmt = (cmd: string) => {
    ref.current?.focus();
    document.execCommand(cmd);
    commit();
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => fmt("bold")}
        >
          <b>B</b>
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => fmt("italic")}
        >
          <i>I</i>
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => fmt("underline")}
        >
          <u>U</u>
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => {
            setSrc(html);
            setOpen(true);
          }}
        >
          Add HTML
        </Button>
        {html && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              if (ref.current) ref.current.innerHTML = "";
              onChange("", "");
            }}
          >
            Clear
          </Button>
        )}
      </div>
      <div
        ref={ref}
        id="m-sig"
        role="textbox"
        aria-multiline="true"
        aria-label="Signature"
        contentEditable
        suppressContentEditableWarning
        onInput={commit}
        onPaste={onPaste}
        onBlur={commit}
        className="min-h-28 overflow-auto rounded-md border border-input bg-white p-3 text-sm text-black outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
      <p className="text-xs text-muted-foreground">
        Paste from Word, Gmail or a web page and the styling is kept. Sent as
        HTML with a plain-text fallback.
      </p>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Add HTML signature"
        wide
      >
        <div className="space-y-2">
          <Textarea
            rows={10}
            className="font-mono text-xs"
            placeholder="<table>…</table>"
            value={src}
            onChange={(e) => setSrc(e.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            Scripts and event handlers are removed. The result is shown in the
            signature field.
          </p>
          {src.trim() && (
            <div
              className="max-h-48 overflow-auto rounded-md border border-border bg-white p-3 text-sm text-black"
              dangerouslySetInnerHTML={{ __html: sanitizeHtml(src) }}
            />
          )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button disabled={!src.trim()} onClick={apply}>
              Use as signature
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

/** Read-only preview of the signature as it will be sent. */
export function SigPreview({ text, html }: { text: string; html?: string }) {
  if (html?.trim())
    return (
      <div
        className="rounded-md border border-border bg-white p-2 text-xs text-black"
        dangerouslySetInnerHTML={{ __html: html }}
      />
    );
  return (
    <pre className="whitespace-pre-wrap text-xs text-muted-foreground">{`--\n${text}`}</pre>
  );
}
