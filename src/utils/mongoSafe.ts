/**
 * Guards for values that reach MongoDB queries from outside (dashboard forms,
 * query strings, slash-command text). A query value must be a plain string,
 * number or boolean: an object such as `{ "$ne": null }` would turn an
 * equality check into an operator (NoSQL injection).
 */

/**
 * True for a key Mongo would read as an operator or a dotted path, including
 * bracket forms such as `user[$ne]` that an extended parser would nest.
 */
export function isOperatorKey(key: string): boolean {
  return key.includes("$") || key.includes(".") || key.includes("\0") || PROTOTYPE_KEYS.has(key);
}

/** Keys that would reach an object's prototype when copied with spread or assignment. */
const PROTOTYPE_KEYS = new Set(["__proto__", "constructor", "prototype"]);

/**
 * Whether a parsed input (query string, form body, JSON) contains any
 * operator-looking key at any depth, or nests deeper than `maxDepth`.
 */
export function hasOperatorKeys(value: unknown, maxDepth = 4): boolean {
  const walk = (v: unknown, depth: number): boolean => {
    if (v === null || typeof v !== "object") return false;
    if (depth > maxDepth) return true;
    if (Array.isArray(v)) return v.some((item) => walk(item, depth + 1));
    for (const [k, inner] of Object.entries(v as Record<string, unknown>)) {
      if (isOperatorKey(k) || walk(inner, depth + 1)) return true;
    }
    return false;
  };
  return walk(value, 0);
}

/**
 * The value as a query-safe string, or null when it is not a string (objects,
 * arrays, numbers smuggled through JSON) or is longer than `max`.
 */
export function safeQueryString(value: unknown, max = 200): string | null {
  if (typeof value !== "string") return null;
  if (value.length === 0 || value.length > max || value.includes("\0")) return null;
  return value;
}

/** Escape a string for use inside a Mongo `$regex` so it matches literally. */
export function escapeRegex(text: string): string {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Bounds for `plainInputProblem`. Every limit applies at any depth. */
export interface PlainInputLimits {
  maxDepth?: number;
  maxString?: number;
  maxArray?: number;
  maxKeys?: number;
}

const DEFAULT_LIMITS: Required<PlainInputLimits> = { maxDepth: 8, maxString: 10_000, maxArray: 1_000, maxKeys: 200 };

/**
 * Why a parsed input (JSON body, import file, form) is unsafe to hand to the
 * data layer, or null when it is plain data: only strings, finite numbers,
 * booleans, null, arrays and plain objects, with no operator, dotted or
 * prototype keys, and within the given size limits.
 */
export function plainInputProblem(value: unknown, limits: PlainInputLimits = {}): string | null {
  const lim = { ...DEFAULT_LIMITS, ...limits };
  const walk = (v: unknown, depth: number, path: string): string | null => {
    if (v === null || typeof v === "boolean") return null;
    if (typeof v === "string") return v.length > lim.maxString ? `${path} is longer than ${lim.maxString} characters` : null;
    if (typeof v === "number") return Number.isFinite(v) ? null : `${path} is not a finite number`;
    if (typeof v !== "object") return `${path} has an unsupported type`;
    if (depth >= lim.maxDepth) return `${path} is nested too deeply`;
    if (Array.isArray(v)) {
      if (v.length > lim.maxArray) return `${path} has more than ${lim.maxArray} items`;
      for (let i = 0; i < v.length; i++) {
        const inner = walk(v[i], depth + 1, `${path}[${i}]`);
        if (inner) return inner;
      }
      return null;
    }
    const proto = Object.getPrototypeOf(v);
    if (proto !== Object.prototype && proto !== null) return `${path} is not a plain object`;
    const keys = Object.keys(v);
    if (keys.length > lim.maxKeys) return `${path} has more than ${lim.maxKeys} keys`;
    for (const k of keys) {
      if (isOperatorKey(k)) return `${path} has a key Thalor does not accept`;
      const inner = walk((v as Record<string, unknown>)[k], depth + 1, `${path}.${k}`);
      if (inner) return inner;
    }
    return null;
  };
  return walk(value, 0, "input");
}

export class UnsafeInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnsafeInputError";
  }
}

/** Throws UnsafeInputError unless `plainInputProblem` finds nothing. */
export function assertPlain(value: unknown, limits?: PlainInputLimits): void {
  const problem = plainInputProblem(value, limits);
  if (problem) throw new UnsafeInputError(problem);
}

/** Operators that run JavaScript on the database server. Thalor never builds them. */
const SERVER_SCRIPT_OPERATORS = new Set(["$where", "$function", "$accumulator"]);

/**
 * Why a query filter or update built by the data layer must not be sent, or
 * null. Operators the code writes itself ($in, $gte, $expr) are fine; what is
 * refused is server-side JavaScript, prototype keys and NUL bytes in keys,
 * none of which Thalor produces, so finding one means input slipped through.
 */
export function unsafeQueryProblem(query: unknown, maxDepth = 20): string | null {
  const seen = new Set<unknown>();
  const walk = (v: unknown, depth: number): string | null => {
    if (v === null || typeof v !== "object" || seen.has(v)) return null;
    if (depth > maxDepth) return "query is nested too deeply";
    seen.add(v);
    if (Array.isArray(v)) {
      for (const item of v) {
        const inner = walk(item, depth + 1);
        if (inner) return inner;
      }
      return null;
    }
    const proto = Object.getPrototypeOf(v);
    if (proto !== Object.prototype && proto !== null) return null;
    for (const [k, inner] of Object.entries(v as Record<string, unknown>)) {
      if (SERVER_SCRIPT_OPERATORS.has(k)) return `query uses ${k}`;
      if (PROTOTYPE_KEYS.has(k) || k.includes("\0")) return "query has a key Thalor does not accept";
      const found = walk(inner, depth + 1);
      if (found) return found;
    }
    return null;
  };
  return walk(query, 0);
}
