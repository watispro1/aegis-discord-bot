"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.checkQuery = checkQuery;
exports.querySafetyPlugin = querySafetyPlugin;
/**
 * A global Mongoose plugin that checks every query filter and update before it
 * is sent. Input validation at the edges (dashboard forms, imports, command
 * options) is the first line; this is the net under it, so a value that slips
 * through as an object cannot turn into server-side JavaScript or a prototype
 * write. Imported for its side effect by every module that compiles a model,
 * because Mongoose applies global plugins only to models compiled after it.
 */
const mongoose_1 = __importDefault(require("mongoose"));
const mongoSafe_1 = require("../utils/mongoSafe");
const QUERY_OPS = /^(countDocuments|deleteMany|deleteOne|distinct|find|findOne|findOneAndDelete|findOneAndReplace|findOneAndUpdate|replaceOne|updateMany|updateOne)$/;
/** Throws when the query's filter or update holds something Aegis never builds. */
function checkQuery(query) {
    const problem = (0, mongoSafe_1.unsafeQueryProblem)(query.getFilter()) ?? (0, mongoSafe_1.unsafeQueryProblem)(query.getUpdate());
    if (problem)
        throw new mongoSafe_1.UnsafeInputError(`Refused database query: ${problem}`);
}
function querySafetyPlugin(schema) {
    schema.pre(QUERY_OPS, { document: false, query: true }, function () {
        checkQuery(this);
    });
    schema.pre("aggregate", function () {
        const problem = (0, mongoSafe_1.unsafeQueryProblem)(this.pipeline());
        if (problem)
            throw new mongoSafe_1.UnsafeInputError(`Refused database query: ${problem}`);
    });
}
const REGISTERED = Symbol.for("aegis.querySafetyPlugin");
const flags = mongoose_1.default;
if (!flags[REGISTERED]) {
    flags[REGISTERED] = true;
    mongoose_1.default.plugin(querySafetyPlugin);
}
