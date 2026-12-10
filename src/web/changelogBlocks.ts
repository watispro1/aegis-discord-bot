/**
 * Blocks inside one changelog list item that sit after a blank line and are
 * indented under it: a Markdown pipe table, or another paragraph. Without
 * this, a table under an item ended the item and showed up as one long line
 * of pipes in the release notes, which also widened the page on phones.
 *
 * Tables become a real <table> in a `.table-wrap.cl-table`. Every body cell
 * carries `data-label` (its column heading), so the phone stylesheet can show
 * each row as a small labelled card instead of a sideways-scrolling grid.
 */

/** A pipe-table row, `| a | b |`, after trimming. */
export function isTableRow(line: string): boolean {
  return /^\|.*\|$/.test(line.trim());
}

/** The `|---|:--:|` line between a table's heading and its body. */
function isDividerRow(line: string): boolean {
  return /^\|(\s*:?-{3,}:?\s*\|)+$/.test(line.trim());
}

/** Splits `| a | b |` into its cells. Pipes inside `code` stay in their cell. */
export function tableCells(line: string): string[] {
  const inner = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  const cells: string[] = [];
  let cur = "";
  let inCode = false;
  for (const ch of inner) {
    if (ch === "`") inCode = !inCode;
    if (ch === "|" && !inCode) {
      cells.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  cells.push(cur.trim());
  return cells;
}

function stripTags(html: string): string {
  return html.replace(/<[^>]+>/g, "");
}

/** Renders pipe-table rows (heading, divider, body) as HTML. `render` is the inline Markdown renderer. */
export function renderTable(rows: string[], render: (md: string) => string): string {
  const hasHead = rows.length > 1 && isDividerRow(rows[1]);
  const head = hasHead ? tableCells(rows[0]).map(render) : [];
  const body = (hasHead ? rows.slice(2) : rows).filter((r) => !isDividerRow(r));
  const thead = head.length
    ? `<thead><tr>${head.map((h) => `<th scope="col">${h}</th>`).join("")}</tr></thead>`
    : "";
  const tbody = body
    .map((r) => {
      const cells = tableCells(r).map((c, i) => {
        const label = head[i] ? ` data-label="${stripTags(head[i])}"` : "";
        return `<td${label}>${render(c)}</td>`;
      });
      return `<tr>${cells.join("")}</tr>`;
    })
    .join("");
  return `<div class="table-wrap cl-table"><table>${thead}<tbody>${tbody}</tbody></table></div>`;
}

/**
 * Collects the indented blocks that follow a blank line inside one list item.
 * The parser calls blank() on an empty line inside an item; from then on,
 * `active` is true and indented lines go to add() until the item ends.
 */
export class ItemBlocks {
  private html: string[] = [];
  private table: string[] = [];
  private para: string[] = [];
  private gap = false;
  private open = false;

  constructor(private readonly render: (md: string) => string) {}

  /** True after a blank line inside the item: indented lines are a block, not more of the item's text. */
  get active(): boolean {
    return this.gap || this.open;
  }

  /** A blank line inside the item: the current table or paragraph ends. */
  blank(): void {
    this.end();
    this.gap = true;
  }

  /** A nested bullet started: lines after it belong to that bullet again. */
  leave(): void {
    this.end();
    this.gap = this.open = false;
  }

  /** One indented line of the current block. */
  add(line: string): void {
    this.open = true;
    this.gap = false;
    const t = line.trim();
    if (isTableRow(t)) {
      this.flushPara();
      this.table.push(t);
    } else {
      this.flushTable();
      this.para.push(t);
    }
  }

  /** Everything collected for the item, as HTML, and a fresh start for the next item. */
  take(): string {
    this.leave();
    const out = this.html.join("");
    this.html = [];
    return out;
  }

  private end(): void {
    this.flushTable();
    this.flushPara();
  }

  private flushTable(): void {
    if (this.table.length) this.html.push(renderTable(this.table, this.render));
    this.table = [];
  }

  private flushPara(): void {
    if (this.para.length) this.html.push(`<p>${this.render(this.para.join(" "))}</p>`);
    this.para = [];
  }
}
