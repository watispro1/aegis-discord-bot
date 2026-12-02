"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ECONOMY_TX_LIMIT = exports.ECONOMY_LEADERBOARD_PAGE = exports.economyValues = void 0;
exports.itemValues = itemValues;
exports.shopRoleOptions = shopRoleOptions;
exports.renderEconomy = renderEconomy;
exports.economyCard = economyCard;
/** Economy page (/:guildId/economy): switch, settings, shop editor, leaderboard, transactions and balance adjustments. No inline styles or scripts. */
const pages_1 = require("../../pages");
const economyLogic_1 = require("../../../services/economyLogic");
const economySettings_1 = require("./economySettings");
Object.defineProperty(exports, "economyValues", { enumerable: true, get: function () { return economySettings_1.economyValues; } });
const economyProgress_1 = require("../../../services/economyProgress");
const layout_1 = require("./layout");
const form_1 = require("./form");
const parts_1 = require("./parts");
const moduleKit_1 = require("./moduleKit");
const economyBeta_1 = require("../../../services/economyBeta");
exports.ECONOMY_LEADERBOARD_PAGE = 25;
exports.ECONOMY_TX_LIMIT = 25;
function itemValues(i) {
    return i
        ? {
            name: i.name, description: i.description, price: String(i.price), roleId: i.roleId ?? "", stock: i.stock === null ? "" : String(i.stock),
            perUserLimit: i.perUserLimit === null ? "" : String(i.perUserLimit), roleDurationHours: i.roleDurationHours === null ? "" : String(i.roleDurationHours), useToGrant: i.useToGrant,
            effect: i.effect ?? "", effectHours: i.effectHours === null ? "" : String(i.effectHours), effectPercent: i.effectPercent === null ? "" : String(i.effectPercent),
        }
        : { name: "", description: "", price: "", roleId: "", stock: "", perUserLimit: "", roleDurationHours: "", useToGrant: false, effect: "", effectHours: "", effectPercent: "" };
}
const TX_LABELS = {
    daily: "Daily", weekly: "Weekly", work: "Work", crime: "Crime", crime_fine: "Crime fine", deposit: "Deposit", withdraw: "Withdrawal",
    gamble: "Gamble", pay_in: "Received", pay_out: "Sent", buy: "Bought", sell: "Sold", use: "Used", refund: "Refund",
    admin_give: "Staff gave", admin_take: "Staff took", admin_reset: "Staff reset",
    rob: "Robbed someone", robbed: "Was robbed", rob_fine: "Rob fine", interest: "Interest",
};
/**
 * Roles a shop item may give: only ones Aegis can assign and that sit below
 * the viewer's highest role. The item's saved role stays listed (marked) so
 * an edit never silently drops it; validation still refuses it.
 */
function shopRoleOptions(roles, current = "") {
    const opts = [{ value: "", label: "No role" }];
    for (const r of roles) {
        const ok = r.assignable && !r.aboveViewer && !r.dangerous;
        if (ok)
            opts.push({ value: r.id, label: `@${r.name}` });
        else if (r.id === current)
            opts.push({ value: r.id, label: `@${r.name} (can't be sold: ${r.dangerous ? "has staff permissions" : "above Aegis or you"})`, disabled: true });
    }
    return opts;
}
function itemFields(f, roles) {
    return `<div class="field-row two">
        ${f.text("name", "Name", economyLogic_1.SHOP_LIMITS.name, undefined, " required")}
        ${f.number("price", "Price", 1, economyLogic_1.MAX_BALANCE, undefined, " required")}
      </div>
      ${f.text("description", "Description (optional)", economyLogic_1.SHOP_LIMITS.description)}
      <div class="field-row two">
        ${f.select("roleId", "Role to give (optional)", shopRoleOptions(roles, f.str("roleId")), "Only roles below Aegis's highest role and yours are listed.")}
        ${f.number("stock", "Stock (blank = unlimited)", 0, economyLogic_1.SHOP_LIMITS.maxStock)}
      </div>
      <div class="field-row two">
        ${f.number("perUserLimit", "Per-member limit (blank = none)", 1, economyLogic_1.SHOP_LIMITS.maxPerUser, "Counts every unit a member has bought, even ones used or sold.")}
        ${f.number("roleDurationHours", "Role lasts (hours, blank = permanent)", 1, economyLogic_1.SHOP_LIMITS.maxRoleHours, "Aegis takes the role back after this long.")}
      </div>
      ${f.checkbox("useToGrant", "Give the role on /use", "The item goes to the inventory and the member picks when to use it. Without a role or effect the item is a collectible.")}
      <div class="field-row two">
        ${f.select("effect", "Effect on /use (optional, not with a role)", [
        { value: "", label: "No effect" },
        { value: "rob_shield", label: economyProgress_1.EFFECT_LABELS.rob_shield },
        { value: "work_boost", label: economyProgress_1.EFFECT_LABELS.work_boost },
    ], "A rob shield stops /rob against the member; a work boost raises /work pay. Used up on /use.")}
        ${f.number("effectHours", "Effect lasts (hours)", 1, economyProgress_1.EFFECT_LIMITS.maxHours, "Required for effect items.")}
      </div>
      ${f.number("effectPercent", "Work boost (%)", 1, economyProgress_1.EFFECT_LIMITS.maxPercent, "Work boosts only: extra /work pay while it runs. Boosts don't stack.")}`;
}
function shopTable(ctx, d, base) {
    if (!d.items.length)
        return (0, layout_1.emptyState)("The shop is empty.", "Add an item below, or with <code class=\"inline\">/shop add</code>.");
    const roleName = (id) => (id ? `@${(0, pages_1.escapeHtml)(d.roles.find(r => r.id === id)?.name ?? id)}` : "—");
    const editing = d.pageState?.form.startsWith("edit:") ? d.pageState.form.slice(5) : null;
    const kindOf = (i) => (i.effect ? "effect" : i.roleId ? "role" : "collectible");
    const count = (k) => d.items.filter(i => kindOf(i) === k).length;
    const soldOut = d.items.filter(i => i.stock === 0).length;
    return `${d.items.length > 1 ? (0, moduleKit_1.listTools)("eco-shop", {
        search: "Filter items",
        chipLabel: "Show items",
        chips: [{ value: "role", label: "Roles", count: count("role") }, { value: "effect", label: "Effects", count: count("effect") }, { value: "collectible", label: "Collectibles", count: count("collectible") }].filter(c => c.count),
        sorts: [{ value: "price:asc", label: "Cheapest first" }, { value: "price:desc", label: "Dearest first" }, { value: "name:asc", label: "Name A–Z" }, { value: "stock:asc", label: "Lowest stock" }],
    }) : ""}${soldOut ? `<p class="faint">${(0, moduleKit_1.pill)(`${soldOut} sold out`, "warn")} Raise the stock in Edit to sell more.</p>` : ""}<div class="table-wrap"><table class="case-table" id="eco-shop"${(0, moduleKit_1.pagedTable)(15)}><caption class="visually-hidden">Shop items</caption>
    <thead><tr><th scope="col">Item</th><th scope="col">Price</th><th scope="col">Role</th><th scope="col">Stock</th><th scope="col">Limit</th><th scope="col"><span class="visually-hidden">Actions</span></th></tr></thead>
    <tbody>${d.items.map(i => {
        const open = editing === i.id;
        const f = new form_1.Form(open && d.pageState ? d.pageState.state : { values: itemValues(i), errors: {} }, `eco-e${i.id.slice(-6)}-`);
        return `<tr${(0, moduleKit_1.rowAttrs)(kindOf(i), { price: i.price, name: i.name.toLowerCase(), stock: i.stock === null ? 1e15 : i.stock })}>
      <td data-label="Item"><strong>${(0, pages_1.escapeHtml)(i.name)}</strong>${i.description ? `<br><span class="faint">${(0, pages_1.escapeHtml)(i.description)}</span>` : ""}</td>
      <td data-label="Price">${(0, pages_1.escapeHtml)((0, economyLogic_1.formatCoins)(d.config, i.price))}</td>
      <td data-label="Role">${i.effect ? (0, pages_1.escapeHtml)((0, economyProgress_1.effectSummary)(i.effect, i.effectHours ?? 0, i.effectPercent)) : `${roleName(i.roleId)}${i.roleId && i.roleDurationHours ? ` · ${i.roleDurationHours}h` : ""}${i.roleId && i.useToGrant ? " · on /use" : ""}`}</td>
      <td data-label="Stock">${i.stock === null ? "Unlimited" : i.stock === 0 ? (0, moduleKit_1.pill)("Sold out", "bad") : i.stock <= 5 ? `${i.stock.toLocaleString("en-US")} ${(0, moduleKit_1.pill)("low", "warn")}` : i.stock.toLocaleString("en-US")}</td>
      <td data-label="Limit">${i.perUserLimit === null ? "—" : `${i.perUserLimit} each`}</td>
      <td data-label="Actions" class="cell-actions-td"><details class="row-edit"${open ? " open" : ""}><summary class="btn sm ghost">Edit</summary>
        ${open ? (0, parts_1.errorSummary)(d.pageState.state.errors, `f-eco-e${i.id.slice(-6)}-`) : ""}
        <form class="dash-form" method="post" action="${base}/shop/${(0, pages_1.escapeHtml)(i.id)}/edit" novalidate>${(0, layout_1.csrfField)(ctx.viewer)}
          ${itemFields(f, d.roles)}
          <button class="btn sm" type="submit" data-save-button>Save item</button>
        </form></details>
        ${(0, parts_1.actionButton)(`${base}/shop/${i.id}/remove`, ctx.viewer.csrf, "Remove", { danger: true, confirm: `Remove ${i.name} from the shop? Members who bought it keep it.` })}</td></tr>`;
    }).join("")}</tbody></table></div>${d.items.length > 1 ? (0, moduleKit_1.listFoot)("eco-shop") : ""}`;
}
function leaderboardTable(ctx, d, base) {
    const lb = d.leaderboard;
    if (!lb.rows.length)
        return (0, layout_1.emptyState)("Nobody has coins yet.", "Members earn them with <code class=\"inline\">/daily</code> and <code class=\"inline\">/work</code>.");
    const pages = Math.max(1, Math.ceil(lb.total / exports.ECONOMY_LEADERBOARD_PAGE));
    const start = (lb.page - 1) * exports.ECONOMY_LEADERBOARD_PAGE;
    return `<div class="table-wrap"><table class="case-table" id="eco-lb"><caption class="visually-hidden">Leaderboard</caption>
    <thead><tr><th scope="col">Rank</th><th scope="col">Member</th><th scope="col">Wallet</th><th scope="col">Bank</th><th scope="col">Total</th></tr></thead>
    <tbody>${lb.rows.map((r, i) => `<tr><td data-label="Rank">${start + i + 1}</td>
      <td data-label="Member"><a href="/dashboard/${(0, pages_1.escapeHtml)(ctx.guild.id)}/members/${(0, pages_1.escapeHtml)(r.userId)}">${(0, layout_1.person)(ctx, r.userId)}</a> ${(0, layout_1.copyId)(r.userId)}</td>
      <td data-label="Wallet">${(0, pages_1.escapeHtml)((0, economyLogic_1.formatCoins)(d.config, r.balance))}</td>
      <td data-label="Bank">${(0, pages_1.escapeHtml)((0, economyLogic_1.formatCoins)(d.config, r.bank))}</td>
      <td data-label="Total">${(0, pages_1.escapeHtml)((0, economyLogic_1.formatCoins)(d.config, r.total))}</td></tr>`).join("")}</tbody></table></div>
    ${(0, parts_1.pagerNav)(base, p => `?page=${p}#eco-lb-h`, lb.page, pages, lb.total, "member")}`;
}
function transactionsTable(ctx, d) {
    if (!d.transactions.length)
        return (0, layout_1.emptyState)("No transactions yet.", "Claims, payments, purchases and staff changes show up here for 90 days.");
    const dir = (t) => (t.type.startsWith("admin_") ? "staff" : t.amount >= 0 ? "in" : "out");
    return `${(0, moduleKit_1.listTools)("eco-tx", {
        search: "Filter by member, type or note",
        chipLabel: "Show transactions",
        chips: [{ value: "in", label: "Coins in", count: d.transactions.filter(t => dir(t) === "in").length }, { value: "out", label: "Coins out", count: d.transactions.filter(t => dir(t) === "out").length }, { value: "staff", label: "Staff changes", count: d.transactions.filter(t => dir(t) === "staff").length }].filter(c => c.count),
        sorts: [{ value: "amount:desc", label: "Largest gain" }, { value: "amount:asc", label: "Largest loss" }, { value: "when:asc", label: "Oldest first" }],
    })}<div class="table-wrap"><table class="case-table" id="eco-tx"${(0, moduleKit_1.pagedTable)(10)}><caption class="visually-hidden">Recent transactions</caption>
    <thead><tr><th scope="col">When</th><th scope="col">Member</th><th scope="col">Type</th><th scope="col">Amount</th><th scope="col">Balance after</th><th scope="col">Details</th></tr></thead>
    <tbody>${d.transactions.map(t => `<tr${(0, moduleKit_1.rowAttrs)(dir(t), { amount: t.amount, when: t.createdAt.getTime() })}><td data-label="When">${(0, layout_1.relTime)(t.createdAt)}</td>
      <td data-label="Member">${(0, layout_1.person)(ctx, t.userId)}</td>
      <td data-label="Type">${(0, pages_1.escapeHtml)(TX_LABELS[t.type] ?? t.type)}</td>
      <td data-label="Amount"><span class="${t.amount > 0 ? "amount-in" : t.amount < 0 ? "amount-out" : ""}">${t.amount > 0 ? "+" : ""}${t.amount.toLocaleString("en-US")}</span></td>
      <td data-label="Balance after">${t.balanceAfter.toLocaleString("en-US")}</td>
      <td data-label="Details">${[t.otherUserId ? `${t.type === "pay_in" ? "from" : "to"} ${(0, layout_1.person)(ctx, t.otherUserId)}` : "", t.actorId ? `by ${(0, layout_1.person)(ctx, t.actorId)}` : "", t.note ? (0, pages_1.escapeHtml)(t.note) : ""].filter(Boolean).join(" · ") || "—"}</td></tr>`).join("")}</tbody></table></div>${(0, moduleKit_1.listFoot)("eco-tx")}`;
}
function renderEconomy(cfg, ctx, d) {
    const base = `/dashboard/${(0, pages_1.escapeHtml)(ctx.guild.id)}/economy`;
    const c = d.config;
    const ps = d.pageState;
    const risky = [c.crimeEnabled, c.gamblingEnabled, c.robEnabled].filter(Boolean).length;
    const settings = new form_1.Form(ps?.form === "settings" ? ps.state : { values: (0, economySettings_1.economyValues)(c), errors: {} }, "eco-");
    const add = new form_1.Form(ps?.form === "add" ? ps.state : { values: itemValues(null), errors: {} }, "eco-a-");
    const adjust = new form_1.Form(ps?.form === "adjust" ? ps.state : { values: { userId: "", action: "give", amount: "", reason: "" }, errors: {} }, "eco-j-");
    return (0, parts_1.modulePage)(cfg, ctx, {
        active: "economy",
        title: "Economy",
        lead: "<span class=\"theme-beta\" data-economy-beta>Beta</span> Open beta, free for every server and on by default. Server coins: <code class=\"inline\">/daily</code>, <code class=\"inline\">/weekly</code>, <code class=\"inline\">/work</code>, <code class=\"inline\">/crime</code>, a bank, <code class=\"inline\">/pay</code>, optional gambling, a shop and a leaderboard. Same as <code class=\"inline\">/economy</code> and <code class=\"inline\">/shop</code>.",
        path: base,
        body: `${(0, layout_1.notice)(d.noticeCode)}
  ${(0, moduleKit_1.summaryStrip)([
            { label: "Status", value: c.enabled ? "On" : "Off", tone: c.enabled ? "ok" : "off", hint: c.enabled ? "Commands are open" : "Commands are closed" },
            { label: "Currency", value: `${c.currencyEmoji} ${c.currencyName}`.trim() },
            { label: "Members with coins", value: d.leaderboard.total, href: "#eco-lb-h" },
            { label: "Shop items", value: d.items.length, href: "#eco-shop-h", hint: d.items.some(i => i.stock === 0) ? "Some are sold out" : undefined, tone: d.items.some(i => i.stock === 0) ? "warn" : undefined },
            { label: "Risky games", value: `${risky} of 3 on`, hint: "Crime, gambling, rob", tone: risky ? "warn" : "off" },
        ], "Economy summary")}
  ${(0, moduleKit_1.sectionJump)([["eco-cfg-h", "Settings"], ["eco-shop-h", "Shop"], ["eco-lb-h", "Leaderboard"], ["eco-adj-h", "Adjust a balance"], ["eco-tx-h", "Transactions"]])}
  <section class="panel-card" aria-labelledby="eco-switch-h"><h2 id="eco-switch-h">Economy is ${c.enabled ? "on" : "off"}</h2>
    <p class="faint">${c.enabled ? "Members can use the economy commands." : "Members can't use the economy commands. Balances and the shop are kept while it's off."}</p>
    <p class="faint" data-economy-beta-note>${(0, pages_1.escapeHtml)((0, economyBeta_1.betaNotice)())}</p>
    ${(0, parts_1.actionButton)(`${base}/toggle`, ctx.viewer.csrf, c.enabled ? "Turn the economy off" : "Turn the economy on", { ghost: false, danger: c.enabled, fields: { enabled: c.enabled ? "off" : "on" }, ...(c.enabled ? { confirm: "Turn the economy off? Members won't be able to use it until you turn it back on. Nothing is deleted." } : {}) })}
  </section>
  ${(0, economySettings_1.settingsSection)(ctx, base, settings, ps?.form === "settings" ? ps.state.errors : {})}
  <section class="panel-card" aria-labelledby="eco-shop-h"><h2 id="eco-shop-h">Shop</h2>
    ${shopTable(ctx, d, base)}
    <h3 id="eco-add-h">Add an item</h3>
    ${(0, moduleKit_1.helpPanel)("What an item can do", [
            ["Role", "Bought items give the role straight away, or on <code class=\"inline\">/use</code> if you tick that. A duration takes it back later."],
            ["Effect", "A rob shield or work boost, started on <code class=\"inline\">/use</code>. Effects and roles can't be combined."],
            ["Collectible", "No role and no effect: it just sits in the inventory, and can be sold back if selling is on."],
            ["Stock and limits", "Blank stock is unlimited; 0 is sold out. The per-member limit counts every unit ever bought."],
        ])}
    ${(0, parts_1.errorSummary)(ps?.form === "add" ? ps.state.errors : {}, "f-eco-a-")}
    <form class="dash-form" method="post" action="${base}/shop/add" novalidate>${(0, layout_1.csrfField)(ctx.viewer)}
      ${itemFields(add, d.roles)}
      <button class="btn" type="submit" data-save-button>Add item</button>
    </form>
  </section>
  <section class="panel-card" aria-labelledby="eco-lb-h"><h2 id="eco-lb-h">Leaderboard</h2>${leaderboardTable(ctx, d, base)}</section>
  <section class="panel-card" aria-labelledby="eco-adj-h"><h2 id="eco-adj-h">Adjust a balance</h2>
    <p class="faint">Give and take change the wallet; reset clears the wallet and the bank. Recorded in the transactions below, the dashboard's Activity log and your mod log channel.</p>
    ${(0, parts_1.errorSummary)(ps?.form === "adjust" ? ps.state.errors : {}, "f-eco-j-")}
    <form class="dash-form" method="post" action="${base}/adjust" novalidate data-confirm="Change this member's balance? It is logged.">${(0, layout_1.csrfField)(ctx.viewer)}
      <div class="field-row two">
        ${adjust.text("userId", "Member's user ID", 20, undefined, ' inputmode="numeric" pattern="\\d{17,20}" spellcheck="false"')}
        ${adjust.select("action", "Action", [{ value: "give", label: "Give coins" }, { value: "take", label: "Take coins" }, { value: "reset", label: "Reset to 0" }])}
      </div>
      <div class="field-row two">
        ${adjust.number("amount", "Amount (not needed for reset)", 1, economyLogic_1.MAX_BALANCE)}
        ${adjust.text("reason", "Reason (optional)", 200)}
      </div>
      <button class="btn" type="submit" data-save-button>Apply</button>
    </form>
  </section>
  <section class="panel-card" aria-labelledby="eco-tx-h"><h2 id="eco-tx-h">Recent transactions</h2>${transactionsTable(ctx, d)}</section>`,
    });
}
/** Balance card on a member's page. */
function economyCard(guildId, config, balance, streak, bank = 0) {
    return `<section class="panel-card" aria-labelledby="eco-card-h"><h2 id="eco-card-h">Economy</h2>
    <dl class="stat-grid"><div class="stat"><dt>Wallet</dt><dd>${(0, pages_1.escapeHtml)((0, economyLogic_1.formatCoins)(config, balance))}</dd></div>
    <div class="stat"><dt>Bank</dt><dd>${(0, pages_1.escapeHtml)((0, economyLogic_1.formatCoins)(config, bank))}</dd></div>
    <div class="stat"><dt>Daily streak</dt><dd>${streak}</dd></div></dl>
    <p class="faint">${config.enabled ? "" : "The economy is off in this server. "}<a href="/dashboard/${(0, pages_1.escapeHtml)(guildId)}/economy">Economy page</a></p></section>`;
}
