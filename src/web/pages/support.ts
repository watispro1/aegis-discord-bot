/**
 * Public /support page: the support server guide, built from the public
 * sections of server.md (src/web/supportGuide.ts), so the page and the
 * blueprint never disagree. Without server.md it still offers the invite.
 */
import { loadSupportGuide, type SupportGuideSection } from "../supportGuide";
import { needHelp, supportHref } from "./helpBlock";
import { type SiteConfig, breadcrumb, escapeHtml, page } from "./shared";

export function renderSupport(
  cfg: SiteConfig,
  sections: SupportGuideSection[] = loadSupportGuide(),
): string {
  const join = supportHref(cfg);
  const toc = sections
    .map((s) => `<li><a href="#${s.id}">${escapeHtml(s.title)}</a></li>`)
    .join("\n        ");
  const body = sections.length
    ? sections
        .map(
          (s) => `<section class="support-sec" aria-labelledby="${s.id}">
      <h2 id="${s.id}">${escapeHtml(s.title)}</h2>
      ${s.html}
    </section>`,
        )
        .join("\n    ")
    : `<p>The guide is not available right now. The support server is still open: use the button above to join.</p>`;

  const html = `
<div class="wrap">
  ${breadcrumb("Support server")}
  <div class="page-head">
    <h1>Support server</h1>
    <p class="lead">Thalor Support &amp; Community is the official Discord server: setup help, bug reports, feature ideas and release news. Real people answer there.</p>
    <div class="btn-row">
      <a class="btn" href="${join}" rel="noopener noreferrer">Join the support server</a>
      <a class="btn ghost" href="/troubleshooting">Fix a problem first</a>
    </div>
  </div>
  ${
    sections.length
      ? `<details class="toc-mobile">
    <summary>On this page</summary>
    <ul>
        ${toc}
    </ul>
  </details>`
      : ""
  }
  <div class="split">
    ${
      sections.length
        ? `<aside class="toc" aria-label="Sections">
      <p class="side-title">On this page</p>
      <ul>
        ${toc}
      </ul>
    </aside>`
        : ""
    }
    <div class="prose support-guide">
    ${body}
    ${needHelp(cfg, 'Security problems never go in the support server: follow the <a href="/security">security policy</a> instead.')}
    </div>
  </div>
</div>`;

  return page(cfg, {
    title: "Support server | Thalor",
    description:
      "How to join the Thalor support server, verify, follow the rules and get help with setup, bugs and feature ideas.",
    path: "/support",
    body: html,
  });
}
