/**
 * The Premium perks added on 2026-11-30: automod list caps, /case user history,
 * case exports and ModMail transcript retention. Each one is gated through
 * PREMIUM_LIMITS and premiumLimit, and free servers keep the limits they had.
 */
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { PREMIUM_LIMITS, limitValue, maxLimitValue, num, premiumBenefitLines } from "../src/config/premium";
import { premiumUpsell } from "../src/services/premiumLimits";
import { caseHistoryMore } from "../src/services/casePaging";
import { isPremium, premiumLimit, premiumLimitQuick, setPremiumStore } from "../src/services/premium";
import { memoryPremiumStore } from "../src/services/premiumStore";
import { grantAlphaPremium } from "../src/services/premiumAlpha";
import { FREE_AUTOMOD_LIMITS, automodEdit } from "../src/services/automodSettings";
import { MAX_ALLOWLIST, normalizeAutomodConfig } from "../src/services/automod";
import { AUTOMOD_WORDS_MAX_COUNT, parseAutomod, parseWordList, type ValidationContext } from "../src/web/dashboard/validation";
import { MAX_CASES_BROWSABLE } from "../src/services/casePaging";
import { CASE_EXPORT_MAX } from "../src/web/dashboard/casesCsv";
import { MODMAIL_TRANSCRIPT_TTL_DAYS, transcriptExpiry } from "../src/services/modmailLogic";
import { CASE_EXPORT_MAX_BYTES, caseExportProblem } from "../src/commands/moderation/case";
import { exportLine } from "../src/web/dashboard/views/cases";
import { transcriptKeepText } from "../src/web/dashboard/views/modmail";
import { listLimitText } from "../src/web/dashboard/views/automodForm";
import { PREMIUM_LIMIT_WHERE, renderPremiumPage } from "../src/web/dashboard/views/premium";
import type { GuildContext } from "../src/web/dashboard/views/layout";
import type { SiteConfig } from "../src/web/pages";

const G = "800000000000000001";
const NEW_KEYS = ["automodWords", "automodAllowlist", "caseHistory", "caseExport", "modmailTranscriptDays"] as const;
const viewer = { userId: "900000000000000002", username: "m", globalName: null, csrf: "c" };
const guild = { id: G, name: "Test", memberCount: 5 };
const ctx = (premium: boolean): GuildContext => ({ guild, viewer, nameOf: () => null, premium });
const vctx = (premium: boolean): ValidationContext => ({ textChannelIds: new Set(), roles: new Map(), premium });
const words = (n: number) => Array.from({ length: n }, (_, i) => `word${i}`);
const site: SiteConfig = { inviteUrl: "#", supportUrl: "https://discord.gg/x", version: "test", contactEmail: "", assetVersion: "t" };

after(() => setPremiumStore(null));

test("free servers keep the limits they had before Premium raised them", () => {
  assert.equal(AUTOMOD_WORDS_MAX_COUNT, 500);
  assert.equal(MAX_ALLOWLIST, 50);
  assert.equal(MAX_CASES_BROWSABLE, 100);
  assert.equal(CASE_EXPORT_MAX, 5_000);
  assert.equal(MODMAIL_TRANSCRIPT_TTL_DAYS, 90);
  for (const l of Object.values(PREMIUM_LIMITS)) assert.ok(l.premium > l.free, `${l.label}: Premium must raise the cap`);
  assert.deepEqual(NEW_KEYS.map(k => limitValue(k, true)), [1_000, 100, 250, 10_000, 180]);
});

test("one isPremium check decides every new cap", async () => {
  const store = memoryPremiumStore();
  setPremiumStore(store);
  for (const k of NEW_KEYS) assert.equal(await premiumLimit(G, k), PREMIUM_LIMITS[k].free);
  await grantAlphaPremium(G, viewer.userId, 30, store);
  assert.equal(await isPremium(G), true);
  for (const k of NEW_KEYS) assert.equal(await premiumLimit(G, k), PREMIUM_LIMITS[k].premium);
  assert.equal(await premiumLimitQuick(G, "modmailTranscriptDays"), 180);
  assert.equal(await premiumLimitQuick("not-a-guild", "modmailTranscriptDays"), 90, "a bad ID is free, never an error");
});

test("the cap message points to /premium only while there is something to get", () => {
  assert.equal(premiumUpsell("automodWords", 500, true), " Thalor Premium raises it to 1,000; see /premium.");
  assert.equal(premiumUpsell("automodWords", 500, false), "", "nothing to offer");
  assert.equal(premiumUpsell("automodWords", 1_000, true), "", "already Premium");
});

test("/automod words add stops at the server's cap and names Premium", () => {
  const full = normalizeAutomodConfig(G, { words: { enabled: true, action: "delete", list: words(500) } });
  const free = automodEdit(full, "words", "add", { word: "another" });
  assert.equal(free.ok, false);
  assert.match(free.message, /at most 500 words.*Premium raises it to 1,000; see \/premium/);
  const premium = automodEdit(full, "words", "add", { word: "another" }, { words: 1_000, allowlist: 100 });
  assert.ok(premium.ok);
  const removing = automodEdit(normalizeAutomodConfig(G, { words: { enabled: true, action: "delete", list: words(700) } }), "words", "remove", { word: "word1" });
  assert.ok(removing.ok, "a lapsed server over the cap can still remove words");
});

test("/automod links allow and invites allow use the allow-list cap", () => {
  const domains = Array.from({ length: 50 }, (_, i) => `site${i}.com`);
  const full = normalizeAutomodConfig(G, { links: { enabled: true, action: "delete", allowedDomains: domains } });
  const free = automodEdit(full, "links", "allow", { domain: "extra.com" }, FREE_AUTOMOD_LIMITS);
  assert.equal(free.ok, false);
  assert.match(free.message, /at most 50 domains.*raises it to 100/);
  assert.ok(automodEdit(full, "links", "allow", { domain: "extra.com" }, { words: 1_000, allowlist: 100 }).ok);
});

test("a saved allow list up to the Premium cap survives a read after Premium ends", () => {
  const domains = Array.from({ length: 120 }, (_, i) => `site${i}.com`);
  const c = normalizeAutomodConfig(G, { links: { enabled: true, action: "delete", allowedDomains: domains } });
  assert.equal(c.links.allowedDomains.length, maxLimitValue("automodAllowlist"));
});

test("the dashboard automod form holds each server to its own word cap", () => {
  const body = (n: number) => ({ words_action: "delete", links_action: "delete", invites_action: "delete", mentions_action: "delete", mentions_threshold: "5", spam_action: "delete", spam_maxMessages: "5", spam_windowSeconds: "5", duplicates_action: "delete", duplicates_maxRepeats: "3", duplicates_windowSeconds: "60", caps_action: "delete", caps_threshold: "80", emoji_action: "delete", emoji_maxEmoji: "10", timeoutMinutes: "5", words_list: words(n).join("\n") });
  const free = parseAutomod(body(501), vctx(false));
  assert.equal(free.ok, false);
  if (!free.ok) assert.match(free.errors.words_list, /500 words or fewer \(it has 501\)\. Thalor Premium raises it to 1,000/);
  assert.ok(parseAutomod(body(1_000), vctx(true)).ok);
  const lapsed = { exemptRoleIds: [], exemptChannelIds: [], words: { list: words(700) } };
  assert.ok(parseAutomod(body(700), vctx(false), lapsed).ok, "a lapsed server can save its other settings without trimming the list");
  assert.equal(parseAutomod(body(701), vctx(false), lapsed).ok, false, "but can't grow it");
  assert.equal(parseWordList(words(2).join("\n")).error, null);
});

test("/case export refuses past the cap or Discord's attachment size, pointing at the dashboard", () => {
  assert.equal(caseExportProblem(5_000, 5_000, 100), null);
  assert.match(caseExportProblem(5_001, 5_000, 0, premiumUpsell("caseExport", 5_000, true)) ?? "", /more than 5,000.*Cases page on the dashboard.*raises it to 10,000/);
  assert.match(caseExportProblem(10, 10_000, CASE_EXPORT_MAX_BYTES + 1) ?? "", /larger than Discord lets a bot attach/);
});

test("the Cases page offers the export within the server's cap", () => {
  assert.match(exportLine(ctx(false), "/x.csv", 80), /Download all 80 as CSV/);
  const over = exportLine(ctx(false), "/x.csv", 6_200);
  assert.match(over, /Download the newest 5,000 as CSV/);
  assert.match(over, /href="\/dashboard\/800000000000000001\/premium">Premium exports up to 10,000/);
  const premium = exportLine(ctx(true), "/x.csv", 6_200);
  assert.match(premium, /Download all 6,200 as CSV/);
  assert.doesNotMatch(premium, /Premium exports/);
});

test("ModMail transcripts keep the length set when they close", () => {
  const closed = new Date("2026-11-30T12:00:00Z");
  assert.equal(transcriptExpiry(closed).toISOString(), "2027-02-28T12:00:00.000Z");
  assert.equal(transcriptExpiry(closed, 180).toISOString(), "2027-05-29T12:00:00.000Z");
  assert.match(transcriptKeepText(ctx(false)), /Kept for 90 days.*Premium keeps them 180 days/);
  assert.doesNotMatch(transcriptKeepText(ctx(true)), /Premium keeps/);
  assert.match(transcriptKeepText(ctx(true)), /Kept for 180 days/);
});

test("automod form hints show the server's caps", () => {
  assert.equal(listLimitText("automodWords", true), "up to 1,000");
  assert.equal(listLimitText("automodAllowlist", false), "up to 50 (100 with Premium)");
  assert.match(listLimitText("automodWords", false, G), /<a href="\/dashboard\/800000000000000001\/premium">1,000 with Premium<\/a>/);
});

test("/premium and the dashboard Premium page list every perk, and nothing that isn't real", () => {
  const lines = premiumBenefitLines();
  for (const k of NEW_KEYS) assert.ok(lines.includes(`${PREMIUM_LIMITS[k].label}: ${num(PREMIUM_LIMITS[k].premium)} instead of ${num(PREMIUM_LIMITS[k].free)}`), k);
  assert.ok(!lines.some(l => /priority/i.test(l)), "single-instance hosting has no priority lane to sell");
  assert.ok(lines.map(l => `• ${l}`).join("\n").length <= 1024, "fits one embed field");
  const html = renderPremiumPage(site, { guild, viewer, ctx: ctx(false), premium: false, entitlement: null, discord: null, stripePortal: false, buyerName: null, noticeCode: null });
  for (const k of Object.keys(PREMIUM_LIMITS) as (keyof typeof PREMIUM_LIMITS)[]) {
    assert.ok(html.includes(PREMIUM_LIMITS[k].label.replace("/", "/")), k);
    assert.ok(PREMIUM_LIMIT_WHERE[k], `${k} says where it shows`);
  }
  assert.match(html, /<th scope="col">Where<\/th>/);
  assert.match(html, /href="\/dashboard\/800000000000000001\/cases">Cases, and \/case export<\/a>/);
  assert.match(html, /<td data-label="Premium"><strong>10,000<\/strong><\/td>/);
});

test("/case user sends staff to the dashboard's filtered export when it loaded only the newest cases", () => {
  assert.equal(caseHistoryMore(100, 100), "");
  const text = caseHistoryMore(100, 340, " Thalor Premium raises it to 250; see /premium.");
  assert.match(text, /^Newest 100 loaded; the dashboard's Cases page, filtered to this member, has the rest as CSV\./);
  assert.match(text, /raises it to 250/);
  // /case export refuses the whole export past its cap, so it is never the pointer.
  assert.doesNotMatch(text, /\/case export/);
});
