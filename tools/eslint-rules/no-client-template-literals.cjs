/**
 * ESLint rule: no template literals in the browser scripts.
 *
 * The site and dashboard scripts (src/web/client/*.ts, src/web/dashboard/client*.ts)
 * are plain ES5 written inside String.raw`...` strings and served as files.
 * A template literal in that browser code would need an escaped backtick
 * (\`) or an escaped \${ inside the String.raw string; and a ${...} in the
 * String.raw string itself splices a TypeScript value into the script. Both
 * break the "no template literals in clientScript" rule (context.md) that the
 * web smoke test relies on. The only splice allowed is a prepared JSON
 * constant whose name ends in _JSON (core.ts: DOCS_INDEX_JSON).
 */
"use strict";

function isStringRaw(tag) {
  return (
    tag &&
    tag.type === "MemberExpression" &&
    tag.object &&
    tag.object.type === "Identifier" &&
    tag.object.name === "String" &&
    tag.property &&
    tag.property.type === "Identifier" &&
    tag.property.name === "raw"
  );
}

module.exports = {
  meta: {
    type: "problem",
    docs: {
      description: "Forbid template literals in browser scripts written as String.raw strings",
    },
    schema: [],
    messages: {
      backtick:
        "No template literals in browser scripts: use '...' + value + '...' (ES5) instead of a backtick string.",
      splice:
        "Only a prepared *_JSON constant may be spliced into a browser script; build the value in the script instead.",
    },
  },
  create(context) {
    return {
      TaggedTemplateExpression(node) {
        if (!isStringRaw(node.tag)) return;
        for (const q of node.quasi.quasis) {
          const raw = q.value && typeof q.value.raw === "string" ? q.value.raw : "";
          if (raw.includes("`") || raw.includes("\\${"))
            context.report({ node: q, messageId: "backtick" });
        }
        for (const e of node.quasi.expressions) {
          if (!(e.type === "Identifier" && /_JSON$/.test(e.name)))
            context.report({ node: e, messageId: "splice" });
        }
      },
    };
  },
};
