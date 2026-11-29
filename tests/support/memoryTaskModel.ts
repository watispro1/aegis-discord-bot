/**
 * An in-memory stand-in for the scheduler's Mongo TaskModel: installs fake
 * statics (create, find, findOneAndUpdate, …) with enough of Mongo's filter
 * language for the scheduler's queries, so its restore, retry and claim logic
 * runs end to end without a database. `restore()` puts the real ones back.
 */
import { TaskModel } from "../../src/database/mongo";

export type Doc = Record<string, unknown> & { _id: string };

function same(a: unknown, b: unknown): boolean {
  if (a instanceof Date || b instanceof Date) return a != null && b != null && new Date(a as Date).getTime() === new Date(b as Date).getTime();
  if (b === null) return a === null || a === undefined;
  return String(a) === String(b);
}

const cmp = (a: unknown, b: unknown) => (a instanceof Date || b instanceof Date ? new Date(a as Date).getTime() - new Date(b as Date).getTime() : Number(a) - Number(b));

function matchValue(value: unknown, cond: unknown): boolean {
  if (cond && typeof cond === "object" && !(cond instanceof Date) && !Array.isArray(cond)) {
    return Object.entries(cond as Record<string, unknown>).every(([op, arg]) => {
      if (op === "$in") return (arg as unknown[]).some(x => same(value, x));
      if (op === "$nin") return !(arg as unknown[]).some(x => same(value, x));
      if (op === "$ne") return !same(value, arg);
      if (value === null || value === undefined) return false;
      if (op === "$gt") return cmp(value, arg) > 0;
      if (op === "$gte") return cmp(value, arg) >= 0;
      if (op === "$lt") return cmp(value, arg) < 0;
      if (op === "$lte") return cmp(value, arg) <= 0;
      throw new Error(`memoryTaskModel: unsupported operator ${op}`);
    });
  }
  return same(value, cond);
}

export function matches(doc: Doc, filter: Record<string, unknown>): boolean {
  return Object.entries(filter).every(([key, cond]) => {
    if (key === "$or") return (cond as Array<Record<string, unknown>>).some(f => matches(doc, f));
    if (key === "$and") return (cond as Array<Record<string, unknown>>).every(f => matches(doc, f));
    return matchValue(doc[key], cond);
  });
}

function chain<T>(result: () => T) {
  let sortKey: string | null = null;
  let limit: number | null = null;
  const q = {
    select: () => q,
    sort: (s: Record<string, number>) => { sortKey = Object.keys(s)[0] ?? null; return q; },
    limit: (n: number) => { limit = n; return q; },
    lean: async () => {
      let out = result() as unknown;
      if (Array.isArray(out)) {
        if (sortKey) out = [...out].sort((a, b) => cmp((a as Doc)[sortKey!], (b as Doc)[sortKey!]));
        if (limit !== null) out = (out as unknown[]).slice(0, limit);
      }
      return structuredClone(out);
    },
    then: (ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) => q.lean().then(ok, bad),
  };
  return q;
}

export interface MemoryTasks {
  docs: Map<string, Doc>;
  all(): Doc[];
  /** Calls made, by method name. */
  ops: string[];
  restore(): void;
}

export function installMemoryTaskModel(): MemoryTasks {
  const docs = new Map<string, Doc>();
  const ops: string[] = [];
  let seq = 0;
  const model = TaskModel as unknown as Record<string, unknown>;
  const names = ["create", "find", "findOne", "findOneAndUpdate", "deleteOne", "deleteMany", "countDocuments", "aggregate"];
  const own = new Map(names.map(n => [n, Object.prototype.hasOwnProperty.call(model, n) ? model[n] : undefined]));
  const list = (f: Record<string, unknown>) => [...docs.values()].filter(d => matches(d, f));

  model.create = async (input: Record<string, unknown>) => {
    ops.push("create");
    const _id = (++seq).toString(16).padStart(24, "0");
    const doc: Doc = { intervalMs: null, createdAt: new Date(), ...structuredClone(input), _id };
    docs.set(_id, doc);
    return { toObject: () => structuredClone(doc) };
  };
  model.find = (f: Record<string, unknown>) => { ops.push("find"); return chain(() => list(f)); };
  model.findOne = (f: Record<string, unknown>) => { ops.push("findOne"); return chain(() => list(f)[0] ?? null); };
  model.findOneAndUpdate = (f: Record<string, unknown>, update: { $set?: Record<string, unknown> }) => {
    ops.push("findOneAndUpdate");
    return chain(() => {
      const doc = list(f)[0];
      if (!doc) return null;
      Object.assign(doc, structuredClone(update.$set ?? {}));
      return doc;
    });
  };
  model.deleteOne = async (f: Record<string, unknown>) => {
    ops.push("deleteOne");
    const doc = list(f)[0];
    if (doc) docs.delete(doc._id);
    return { deletedCount: doc ? 1 : 0 };
  };
  model.deleteMany = async (f: Record<string, unknown>) => {
    ops.push("deleteMany");
    const hit = list(f);
    for (const d of hit) docs.delete(d._id);
    return { deletedCount: hit.length };
  };
  model.countDocuments = async (f: Record<string, unknown>) => { ops.push("countDocuments"); return list(f).length; };
  model.aggregate = async (pipeline: Array<Record<string, unknown>>) => {
    ops.push("aggregate");
    const counts = new Map<string, number>();
    for (const d of list((pipeline[0]?.$match ?? {}) as Record<string, unknown>)) counts.set(String(d.type), (counts.get(String(d.type)) ?? 0) + 1);
    return [...counts].map(([_id, n]) => ({ _id, n }));
  };

  return {
    docs,
    ops,
    all: () => [...docs.values()],
    restore() {
      for (const [n, fn] of own) {
        if (fn === undefined) delete model[n];
        else model[n] = fn;
      }
    },
  };
}
