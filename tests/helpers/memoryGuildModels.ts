/** Memory stand-ins for the Mongo models in the guild data registry. */
import type { GuildModel } from "../../src/services/guildData/registry";
import { MONGO_GUILD_STORES } from "../../src/services/guildData/registry";

export type Row = Record<string, unknown>;

function matches(row: Row, filter: Record<string, unknown>): boolean {
  return Object.entries(filter).every(([field, want]) => {
    if (field === "$nor") return !(want as Record<string, unknown>[]).some(f => matches(row, f));
    const have = row[field];
    if (want && typeof want === "object" && !(want instanceof Date)) {
      const ops = want as Record<string, unknown>;
      if ("$lt" in ops) return have instanceof Date && have.getTime() < (ops.$lt as Date).getTime();
      if ("$ne" in ops) return have !== ops.$ne;
      if ("$lte" in ops) return have instanceof Date && have.getTime() <= (ops.$lte as Date).getTime();
      throw new Error(`Unsupported operator in ${JSON.stringify(ops)}`);
    }
    return have === want;
  });
}

export class MemoryModel implements GuildModel {
  rows: Row[] = [];
  /** Throws on the next N deleteMany calls, to simulate a failing store. */
  failNext = 0;

  insert(...rows: Row[]): this {
    this.rows.push(...rows);
    return this;
  }

  async deleteMany(filter: Record<string, unknown>): Promise<{ deletedCount: number }> {
    if (this.failNext > 0) {
      this.failNext--;
      throw new Error("injected failure");
    }
    const before = this.rows.length;
    this.rows = this.rows.filter(r => !matches(r, filter));
    return { deletedCount: before - this.rows.length };
  }

  async distinct(field: string, filter: Record<string, unknown>): Promise<unknown[]> {
    return [...new Set(this.rows.filter(r => matches(r, filter)).map(r => r[field]))];
  }

  count(filter: Record<string, unknown> = {}): number {
    return this.rows.filter(r => matches(r, filter)).length;
  }
}

/** One memory model per registry entry. */
export function memoryModels(): Record<string, MemoryModel> {
  return Object.fromEntries(MONGO_GUILD_STORES.map(s => [s.model, new MemoryModel()]));
}
