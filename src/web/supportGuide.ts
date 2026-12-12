/**
 * The public parts of server.md (the support server blueprint) as HTML for
 * the /support page: the channel overview, joining and verifying, the rules,
 * getting help, and the links. Staff-only sections (settings, roles,
 * permission tables, log channels, the setup checklist) are left out.
 *
 * Only the Markdown server.md uses is handled: paragraphs, `-` and `1.`
 * lists with indented continuation lines, fenced code, pipe tables and
 * inline code, bold and links (renderInline). Bare https URLs become links.
 * Pure apart from reading the file; unit-tested.
 */
import { readFileSync } from "node:fs";
import { renderInline, repoFilePath } from "./changelog";
import { isTableRow, renderTable } from "./changelogBlocks";

export const SUPPORT_GUIDE_FILE = "server.md";

/** server.md sections shown publicly: number, page anchor and heading. */
export const SUPPORT_SECTIONS: ReadonlyArray<{ n: number; id: string; title: string }> = [
  { n: 1, id: "channels", title: "How the server is laid out" },
  { n: 2, id: "joining", title: "Joining and verifying" },
  { n: 7, id: "rules", title: "Server rules" },
  { n: 8, id: "help", title: "Getting help and reporting bugs" },
  { n: 11, id: "links", title: "Links" },
];

/** Lines that start a staff-only tail inside a public section; the rest of that section is dropped. */
const STAFF_TAIL = [/^How it is wired/];

/** Cross-references to sections the page leaves out, reworded so they still read. */
const REWORDS: ReadonlyArray<[RegExp, string]> = [
  [/With the ladder in section 6, /g, "With the server's warning ladder, "],
  [/ \(the full order is in section 10\)/g, ""],
];

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** The body of `## <n>. Title` up to the next `## ` heading, without the closing `---`. */
export function extractSection(md: string, n: number): string {
  const lines = md.split(/\r?\n/);
  const start = lines.findIndex((l) => new RegExp(`^## ${n}\\. `).test(l));
  if (start < 0) return "";
  const out: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (/^## /.test(line)) break;
    if (STAFF_TAIL.some((re) => re.test(line))) break;
    out.push(line);
  }
  return out
    .join("\n")
    .replace(/\n-{3,}\s*$/, "")
    .trim();
}

/** `https://…` not already inside a Markdown link becomes `[https://…](https://…)`. */
export function autolink(text: string): string {
  return text.replace(
    /(^|[\s(])(https:\/\/[^\s)<>`]+[^\s)<>`.,;:])/g,
    (_m, before: string, url: string) => `${before}[${url}](${url})`,
  );
}

function inline(md: string): string {
  // Code spans keep their URLs as text.
  const parts = md.split(/(`[^`]+`)/);
  return renderInline(parts.map((p) => (p.startsWith("`") ? p : autolink(p))).join(""));
}

/** Markdown blocks to HTML (the subset server.md uses). */
export function guideHtml(md: string): string {
  let text = md;
  for (const [re, to] of REWORDS) text = text.replace(re, to);
  const lines = text.split("\n");
  const out: string[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim() || /^-{3,}$/.test(line.trim())) {
      i++;
      continue;
    }
    if (line.startsWith("```")) {
      const code: string[] = [];
      i++;
      while (i < lines.length && !lines[i].startsWith("```")) code.push(lines[i++]);
      i++;
      out.push(`<pre class="block"><code>${esc(code.join("\n"))}</code></pre>`);
      continue;
    }
    if (isTableRow(line)) {
      const rows: string[] = [];
      while (i < lines.length && isTableRow(lines[i])) rows.push(lines[i++]);
      out.push(`<div class="table-wrap">${renderTable(rows, inline)}</div>`);
      continue;
    }
    const ordered = /^\d+\.\s/.test(line);
    if (ordered || /^-\s/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && (ordered ? /^\d+\.\s/ : /^-\s/).test(lines[i])) {
        let item = lines[i++].replace(/^(\d+\.|-)\s+/, "");
        while (i < lines.length && /^\s{2,}\S/.test(lines[i])) item += " " + lines[i++].trim();
        items.push(`<li>${inline(item)}</li>`);
      }
      const tag = ordered ? "ol" : "ul";
      out.push(`<${tag}>${items.join("")}</${tag}>`);
      continue;
    }
    const para: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].startsWith("```") &&
      !isTableRow(lines[i]) &&
      !/^(\d+\.|-)\s/.test(lines[i])
    ) {
      para.push(lines[i++].trim());
    }
    out.push(`<p>${inline(para.join(" "))}</p>`);
  }
  return out.join("\n");
}

export interface SupportGuideSection {
  id: string;
  title: string;
  html: string;
}

/** The public sections of a server.md text; sections it does not have are skipped. */
export function supportGuideSections(md: string): SupportGuideSection[] {
  return SUPPORT_SECTIONS.map((s) => ({
    id: s.id,
    title: s.title,
    html: guideHtml(extractSection(md, s.n)),
  })).filter((s) => s.html);
}

let cached: SupportGuideSection[] | null = null;

/** server.md's public sections, read once per process; empty when the file is missing. */
export function loadSupportGuide(): SupportGuideSection[] {
  if (cached) return cached;
  const file = repoFilePath(SUPPORT_GUIDE_FILE);
  let md: string;
  try {
    md = file ? readFileSync(file, "utf8") : "";
  } catch {
    md = "";
  }
  cached = supportGuideSections(md);
  return cached;
}
