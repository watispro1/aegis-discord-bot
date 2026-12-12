/**
 * A small, conservative CSS minifier for /assets/site.css: drops comments,
 * collapses whitespace and trims it around braces, semicolons and commas.
 * Quoted strings are copied untouched. It never touches spaces next to a
 * colon, so descendant selectors such as `a :focus-visible` keep their
 * meaning. Pure, so it is unit tested directly (tests/siteRevamp46.test.ts).
 */
export function minifyCss(css: string): string {
  let out = "";
  let i = 0;
  const n = css.length;
  let pendingSpace = false;
  const push = (s: string) => {
    if (pendingSpace && out && !/[{};,>(\s]$/.test(out) && !/^[{};,)]/.test(s)) out += " ";
    pendingSpace = false;
    out += s;
  };
  while (i < n) {
    const c = css[i];
    if (c === "/" && css[i + 1] === "*") {
      const end = css.indexOf("*/", i + 2);
      i = end === -1 ? n : end + 2;
      pendingSpace = true;
      continue;
    }
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < n && css[j] !== c) j += css[j] === "\\" ? 2 : 1;
      push(css.slice(i, j + 1));
      i = j + 1;
      continue;
    }
    if (/\s/.test(c)) {
      pendingSpace = true;
      i++;
      continue;
    }
    if (c === "{" || c === "}" || c === ";" || c === ",") {
      pendingSpace = false;
      if (c === "}" && out.endsWith(";")) out = out.slice(0, -1);
      out += c;
      i++;
      continue;
    }
    push(c);
    i++;
  }
  return out.trim();
}
