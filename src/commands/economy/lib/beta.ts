/**
 * Labels an economy command and each of its subcommands "[Beta]" in the
 * descriptions Discord shows. Kept in lib/ so the loader skips it.
 */
import { SlashCommandSubcommandBuilder, SlashCommandSubcommandGroupBuilder } from "discord.js";
import { betaDescription } from "../../../services/economyBeta";

type Described = { description: string; setDescription(text: string): unknown };

function mark(node: Described): void {
  node.setDescription(betaDescription(node.description));
}

export function markBeta<T extends { description: string; readonly options: readonly unknown[] }>(builder: T): T {
  mark(builder as unknown as Described);
  for (const option of builder.options) {
    if (option instanceof SlashCommandSubcommandBuilder) mark(option as unknown as Described);
    if (option instanceof SlashCommandSubcommandGroupBuilder) {
      mark(option as unknown as Described);
      for (const sub of option.options) mark(sub as unknown as Described);
    }
  }
  return builder;
}
