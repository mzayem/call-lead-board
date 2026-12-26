/** Client-only helpers for the HTML signature. */
const BAD_TAGS =
  "script,style,iframe,object,embed,link,meta,form,input,button,textarea,select,base,noscript";

/** Strip scripts, event handlers and javascript: URLs; keep inline styling (like pasting into Word). */
export function sanitizeHtml(html: string): string {
  if (typeof DOMParser === "undefined") return "";
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.body.querySelectorAll(BAD_TAGS).forEach((n) => n.remove());
  doc.body.querySelectorAll("*").forEach((el) => {
    for (const a of Array.from(el.attributes)) {
      const n = a.name.toLowerCase(),
        v = a.value.trim().toLowerCase();
      if (
        n.startsWith("on") ||
        n === "class" ||
        n === "id" ||
        ((n === "href" || n === "src" || n === "xlink:href") &&
          /^(javascript|vbscript|data:text)/.test(v))
      )
        el.removeAttribute(a.name);
    }
  });
  return doc.body.innerHTML.trim();
}

export function htmlToText(html: string): string {
  if (typeof DOMParser === "undefined") return "";
  const doc = new DOMParser().parseFromString(
    html
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|tr|li|h[1-6])>/gi, "$&\n"),
    "text/html",
  );
  return (doc.body.textContent ?? "")
    .replace(/\u00a0/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Plain-text body plus the signature, as the text part and (when an HTML signature is set) the html part. */
export function withSignature(
  body: string,
  s: { signature: string; signatureHtml?: string },
): { text: string; html?: string } {
  const sigHtml = (s.signatureHtml ?? "").trim();
  const sigText = (s.signature ?? "").trim();
  const text = sigText ? `${body}\n\n--\n${sigText}` : body;
  if (!sigHtml) return { text };
  const html = `<div>${esc(body).replace(/\r?\n/g, "<br>")}</div><br>-- <br>${sigHtml}`;
  return { text, html };
}
