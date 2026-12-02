"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.markBeta = markBeta;
/**
 * Labels an economy command and each of its subcommands "[Beta]" in the
 * descriptions Discord shows. Kept in lib/ so the loader skips it.
 */
const discord_js_1 = require("discord.js");
const economyBeta_1 = require("../../../services/economyBeta");
function mark(node) {
    node.setDescription((0, economyBeta_1.betaDescription)(node.description));
}
function markBeta(builder) {
    mark(builder);
    for (const option of builder.options) {
        if (option instanceof discord_js_1.SlashCommandSubcommandBuilder)
            mark(option);
        if (option instanceof discord_js_1.SlashCommandSubcommandGroupBuilder) {
            mark(option);
            for (const sub of option.options)
                mark(sub);
        }
    }
    return builder;
}
