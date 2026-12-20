/** 4.8.0: connectDatabase throws instead of calling process.exit, and main()'s catch handles it. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseConnectError, connectDatabase } from "../src/database/mongo";

test("connectDatabase: a missing MONGO_URI throws DatabaseConnectError (no exit)", async () => {
  for (const uri of [undefined, "", "   "]) {
    await assert.rejects(
      connectDatabase(uri, async () => assert.fail("must not connect")),
      (err: unknown) => {
        assert.ok(err instanceof DatabaseConnectError);
        assert.match((err as Error).message, /MONGO_URI is not set/);
        return true;
      },
    );
  }
});

test("connectDatabase: a failed connect throws with the hint and keeps the cause", async () => {
  const cause = Object.assign(new Error("querySrv ENOTFOUND _mongodb._tcp.nope.example"), {
    code: "ENOTFOUND",
  });
  await assert.rejects(
    connectDatabase("mongodb+srv://nope.example/db", async () => {
      throw cause;
    }),
    (err: unknown) => {
      assert.ok(err instanceof DatabaseConnectError);
      assert.match(
        (err as Error).message,
        /^Failed to connect to MongoDB \(The MongoDB host name in MONGO_URI could not be resolved/,
      );
      assert.equal((err as Error).cause, cause);
      return true;
    },
  );
});

test("mongo.ts never exits the process; main() catches startup errors, logs them and exits 1", () => {
  const mongo = readFileSync(join(__dirname, "..", "src", "database", "mongo.ts"), "utf8");
  assert.doesNotMatch(mongo, /process\.exit/);
  const main = readFileSync(join(__dirname, "..", "src", "main.ts"), "utf8");
  assert.match(main, /await connectDatabase\(\);/);
  assert.match(
    main,
    /main\(\)\.catch\(err => \{[\s\S]*?logger\.error\("Fatal startup error:", err\);[\s\S]*?process\.exit\(1\);/,
  );
});
