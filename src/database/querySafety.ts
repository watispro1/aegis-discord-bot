/**
 * A global Mongoose plugin that checks every query filter and update before it
 * is sent. Input validation at the edges (dashboard forms, imports, command
 * options) is the first line; this is the net under it, so a value that slips
 * through as an object cannot turn into server-side JavaScript or a prototype
 * write. Imported for its side effect by every module that compiles a model,
 * because Mongoose applies global plugins only to models compiled after it.
 */
import mongoose, { type Query, type Schema } from "mongoose";
import { UnsafeInputError, unsafeQueryProblem } from "../utils/mongoSafe";

const QUERY_OPS = /^(countDocuments|deleteMany|deleteOne|distinct|find|findOne|findOneAndDelete|findOneAndReplace|findOneAndUpdate|replaceOne|updateMany|updateOne)$/;

/** Throws when the query's filter or update holds something Thalor never builds. */
export function checkQuery(query: Pick<Query<unknown, unknown>, "getFilter" | "getUpdate">): void {
  const problem = unsafeQueryProblem(query.getFilter()) ?? unsafeQueryProblem(query.getUpdate());
  if (problem) throw new UnsafeInputError(`Refused database query: ${problem}`);
}

export function querySafetyPlugin(schema: Schema): void {
  schema.pre(QUERY_OPS, { document: false, query: true }, function (this: Query<unknown, unknown>) {
    checkQuery(this);
  });
  schema.pre("aggregate", function () {
    const problem = unsafeQueryProblem(this.pipeline());
    if (problem) throw new UnsafeInputError(`Refused database query: ${problem}`);
  });
}

const REGISTERED = Symbol.for("aegis.querySafetyPlugin");
const flags = mongoose as unknown as Record<symbol, boolean>;
if (!flags[REGISTERED]) {
  flags[REGISTERED] = true;
  mongoose.plugin(querySafetyPlugin);
}
