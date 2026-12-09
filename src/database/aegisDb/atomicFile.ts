/** Small durable-file helpers shared by the AegisDB WAL and snapshots. */
import fs from "node:fs";
import path from "node:path";

export function fsyncDir(dir: string): void {
  let fd: number | null = null;
  try {
    fd = fs.openSync(dir, "r");
    fs.fsyncSync(fd);
  } catch {
    // Not supported on every platform (e.g. Windows); the rename is still atomic.
  } finally {
    if (fd !== null) fs.closeSync(fd);
  }
}

/** Writes `content` to `file` atomically: temp file, fsync, rename, fsync the directory. */
export function writeFileAtomic(file: string, content: string): void {
  writeChunksAtomic(file, [content]);
}

/** Pieces are gathered into writes of about this size. */
const WRITE_BATCH_CHARS = 256 * 1024;

/**
 * Like writeFileAtomic, but takes the content as pieces and writes them in
 * batches, so a large file never has to exist as one string in memory. A throw
 * from the iterable leaves the target untouched (only the temp file is removed).
 */
export function writeChunksAtomic(file: string, chunks: Iterable<string>): void {
  const tmp = `${file}.tmp`;
  const fd = fs.openSync(tmp, "w");
  try {
    let batch: string[] = [];
    let size = 0;
    for (const chunk of chunks) {
      batch.push(chunk);
      size += chunk.length;
      if (size >= WRITE_BATCH_CHARS) {
        fs.writeSync(fd, batch.join(""));
        batch = [];
        size = 0;
      }
    }
    if (batch.length) fs.writeSync(fd, batch.join(""));
    fs.fsyncSync(fd);
  } catch (err) {
    fs.closeSync(fd);
    fs.rmSync(tmp, { force: true });
    throw err;
  }
  fs.closeSync(fd);
  fs.renameSync(tmp, file);
  fsyncDir(path.dirname(file));
}
