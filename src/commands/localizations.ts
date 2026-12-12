/**
 * Command localisation: translated names and descriptions Discord shows to
 * members whose Discord client is set to that language. Added to the
 * registration payload only (registration.ts), so every command keeps its
 * English name as the canonical one: interactions still arrive under the
 * English command and option names, existing usage and links keep working,
 * and a locale missing here simply shows English.
 *
 * To add a language: add a table under its Discord locale, translate the
 * commands you want (name, description, option descriptions), and run the
 * tests (tests/commandLocalizations.test.ts checks Discord's rules: lowercase
 * names of 1–32 letters, digits, `-` or `_`, descriptions of 1–100
 * characters, no clash with another command's name in that language).
 */
import { Locale, type RESTPostAPIChatInputApplicationCommandsJSONBody } from "discord.js";

export interface CommandTranslation {
  /** Lowercase command name in that language. Leave out to keep the English name. */
  name?: string;
  description?: string;
  /** Option (or subcommand) name -> translated description. Option names stay English. */
  options?: Readonly<Record<string, string>>;
}

export type LocaleTable = Readonly<Record<string, CommandTranslation>>;

/** Spanish, used for both Spain (es-ES) and Latin America (es-419). */
const SPANISH: LocaleTable = {
  ban: {
    name: "banear",
    description:
      "Banea a un miembro o a cualquier usuario por ID, para siempre o por un tiempo, tras confirmar.",
    options: {
      user: "El miembro (o ID de usuario) a banear; no hace falta que esté en el servidor",
      reason: "Motivo: elige uno predefinido o escribe el tuyo",
      duration: "Duración del baneo temporal, p. ej. 12h, 7d, 2 weeks (vacío = permanente)",
      silent: "No enviar ningún MD al usuario (ni aviso ni código de apelación)",
      proof: "Captura o prueba opcional, guardada con el caso",
    },
  },
  kick: {
    name: "expulsar",
    description:
      "Expulsa a un miembro del servidor (puede volver con una invitación), tras confirmar.",
    options: {
      user: "El miembro a expulsar",
      reason: "Motivo de la expulsión (con sugerencias al escribir)",
      proof: "Captura o prueba opcional, guardada con el caso",
    },
  },
  warn: {
    name: "advertir",
    description: "Da una advertencia formal a un miembro; cuenta para la escalada automática.",
    options: {
      user: "El miembro a advertir",
      reason: "Motivo: elige uno predefinido o escribe el tuyo",
      severity: "Gravedad de la advertencia (por defecto: baja)",
    },
  },
  timeout: {
    name: "aislar",
    description:
      "Impide temporalmente que un miembro escriba, reaccione o entre a voz (hasta 28 días).",
    options: {
      user: "El miembro a aislar",
      reason: "Motivo: elige uno predefinido o escribe el tuyo",
      custom_duration: "Cualquier duración hasta 28 días, p. ej. 90m, 1d 12h (anula duration)",
    },
  },
  unban: {
    name: "desbanear",
    description: "Retira un baneo: elige al usuario, revisa por qué fue baneado y confirma.",
    options: {
      user_id: "El usuario baneado: escribe su nombre o pega su ID",
      reason: "Motivo del desbaneo (con sugerencias al escribir)",
    },
  },
  help: {
    name: "ayuda",
    description: "Explora los comandos que puedes usar o busca uno.",
    options: {
      command: "Busca comandos por nombre, descripción o subcomando (p. ej. warn)",
      category: "Abre el menú en una categoría",
    },
  },
};

/** Every locale with translations. Discord locales not listed show English. */
export const COMMAND_LOCALIZATIONS: Readonly<Partial<Record<Locale, LocaleTable>>> = {
  [Locale.SpanishES]: SPANISH,
  [Locale.SpanishLATAM]: SPANISH,
};

/** Discord's rule for a localised chat-input command name. */
export const LOCALIZED_NAME = /^[-_\p{L}\p{N}\p{sc=Deva}\p{sc=Thai}]{1,32}$/u;

type Payload = RESTPostAPIChatInputApplicationCommandsJSONBody;
type PayloadOption = NonNullable<Payload["options"]>[number];

/** The payload with name, description and option description localizations added; the English fields are untouched. */
export function localizeCommand(data: Payload, table = COMMAND_LOCALIZATIONS): Payload {
  const names: Record<string, string> = {};
  const descriptions: Record<string, string> = {};
  const optionDescriptions = new Map<string, Record<string, string>>();
  for (const [locale, commands] of Object.entries(table) as Array<[Locale, LocaleTable]>) {
    const t = commands?.[data.name];
    if (!t) continue;
    if (t.name) names[locale] = t.name;
    if (t.description) descriptions[locale] = t.description;
    for (const [option, text] of Object.entries(t.options ?? {})) {
      const forOption = optionDescriptions.get(option) ?? {};
      forOption[locale] = text;
      optionDescriptions.set(option, forOption);
    }
  }
  if (!Object.keys(names).length && !Object.keys(descriptions).length && !optionDescriptions.size)
    return data;
  const options = data.options?.map((o): PayloadOption => {
    const extra = optionDescriptions.get(o.name);
    return extra
      ? ({
          ...o,
          description_localizations: { ...(o.description_localizations ?? {}), ...extra },
        } as PayloadOption)
      : o;
  });
  return {
    ...data,
    ...(Object.keys(names).length
      ? { name_localizations: { ...(data.name_localizations ?? {}), ...names } }
      : {}),
    ...(Object.keys(descriptions).length
      ? {
          description_localizations: { ...(data.description_localizations ?? {}), ...descriptions },
        }
      : {}),
    ...(options ? { options } : {}),
  };
}

/**
 * Problems with the tables against the registered commands: unknown commands
 * or options, names Discord would refuse, descriptions out of range, and two
 * commands sharing a name in one language. Empty when everything is valid.
 */
export function localizationProblems(
  registered: ReadonlyArray<{ name: string; options?: ReadonlyArray<{ name: string }> }>,
  table = COMMAND_LOCALIZATIONS,
): string[] {
  const problems: string[] = [];
  const byName = new Map(registered.map((c) => [c.name, c]));
  for (const [locale, commands] of Object.entries(table) as Array<[string, LocaleTable]>) {
    const taken = new Map<string, string>();
    for (const c of registered) taken.set(c.name, c.name);
    for (const [command, t] of Object.entries(commands ?? {})) {
      const reg = byName.get(command);
      if (!reg) {
        problems.push(`${locale}: /${command} is not a registered command`);
        continue;
      }
      if (t.name !== undefined) {
        if (t.name !== t.name.toLowerCase() || !LOCALIZED_NAME.test(t.name))
          problems.push(`${locale}: /${command} name "${t.name}" is not a valid command name`);
        const owner = taken.get(t.name);
        if (owner && owner !== command)
          problems.push(`${locale}: /${command} name "${t.name}" clashes with /${owner}`);
        taken.set(t.name, command);
      }
      if (t.description !== undefined && (t.description.length < 1 || t.description.length > 100)) {
        problems.push(
          `${locale}: /${command} description is ${t.description.length} characters (1–100)`,
        );
      }
      const optionNames = new Set((reg.options ?? []).map((o) => o.name));
      for (const [option, text] of Object.entries(t.options ?? {})) {
        if (!optionNames.has(option))
          problems.push(`${locale}: /${command} has no option "${option}"`);
        if (text.length < 1 || text.length > 100)
          problems.push(
            `${locale}: /${command} ${option} description is ${text.length} characters (1–100)`,
          );
      }
    }
  }
  return problems;
}
