import sanitizeHtml from "sanitize-html";

/** What rich text (posts, comments, the terms page) may contain. Everything else is stripped. */
const OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: ["p", "br", "b", "strong", "i", "em", "u", "s", "ul", "ol", "li", "a", "blockquote", "h2", "h3", "div", "span"],
  allowedAttributes: { a: ["href", "target", "rel"], span: [], div: [] },
  allowedSchemes: ["http", "https", "mailto", "tel"],
  transformTags: {
    a: (tagName, attribs) => ({ tagName, attribs: { ...attribs, target: "_blank", rel: "noopener nofollow" } }),
  },
  exclusiveFilter: (frame) => frame.tag === "p" && !frame.text.trim() && !frame.mediaChildren.length,
};

export function sanitizeRich(html: string): string {
  return sanitizeHtml(html ?? "", OPTIONS).trim();
}

/** Plain text of rich HTML – for previews, e-mails and length checks. */
export function richToText(html: string): string {
  return sanitizeHtml(html ?? "", { allowedTags: [], allowedAttributes: {} })
    .replace(/\s+/g, " ")
    .trim();
}

export function isRichEmpty(html: string): boolean {
  return richToText(html).length === 0 && !/<img|<ul|<ol/.test(html ?? "");
}

/** Plain text (a team-inbox message, a textarea) as paragraphs of HTML – blank lines split paragraphs, single breaks stay. */
export function textToRich(text: string): string {
  const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const paras = (text ?? "")
    .replace(/\r/g, "")
    .trim()
    .split(/\n{2,}/)
    .map((p) => esc(p).replace(/\n/g, "<br>"))
    .filter(Boolean);
  return paras.length ? `<p>${paras.join("</p><p>")}</p>` : "";
}
