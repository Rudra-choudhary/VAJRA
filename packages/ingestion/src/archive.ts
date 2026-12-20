import { pipeline } from "node:stream/promises";
import { createGunzip } from "node:zlib";
import { Writable, Transform, type Readable } from "node:stream";
import { Parser as TarParser } from "tar";
import { IngestionError } from "./errors.js";
import { INGESTION_LIMITS, calculateMaxHeaders } from "./limits.js";
import { validateArchivePath, normalizePathKey } from "./validate.js";

export interface ParseArchiveOptions {
  /** Maximum number of file entries permitted from context.limits.maxEntries */
  maxEntries: number;
  /** Optional cancellation signal */
  signal?: AbortSignal;
}

/**
 * Parses a compressed tar.gz (.tgz) stream in-memory without ever extracting or writing to disk.
 *
 * Enforces real-time streaming security checks and aborts at the first violation:
 * - Counts every single header (files, directories, links, etc.) against a total header limit.
 * - Rejects any entry that is not a regular file (symlinks, hardlinks, devices, fifos -> UNSAFE_ARCHIVE_ENTRY).
 * - Skips directory entries safely.
 * - Accepts legacy regular files (OldFile / '0' / 'File').
 * - Validates logical paths (no traversal, no colons, no backslashes, no control chars, max depth).
 * - Disallows duplicate entry paths, including case-folding and Unicode normalization collisions.
 * - Enforces per-entry uncompressed size limit, total expanded size limit, and expansion-ratio cap.
 * - Handles gunzip and tar stream corruption as INVALID_ARCHIVE.
 * - Destroys/aborts all streams immediately on error or AbortSignal.
 */
export async function parseTarGzStream(
  sourceStream: Readable,
  options: ParseArchiveOptions,
): Promise<Map<string, Buffer>> {
  if (options.signal?.aborted) {
    throw new IngestionError("NETWORK_ERROR", "Operation was aborted", true);
  }

  const parser = new TarParser({ strict: true });
  const entries = new Map<string, Buffer>(),
    seen = new Set<string>();
  const limit = calculateMaxHeaders(options.maxEntries);
  let count = 0,
    compressed = 0,
    expanded = 0,
    payload = 0;
  let path: string | undefined;
  let chunks: Uint8Array[] = [];
  function exceeded(reason: string): never {
    throw new IngestionError("ARCHIVE_LIMIT_EXCEEDED", reason);
  }
  function drain() {
    for (let event = parser.next(); event; event = parser.next()) {
      if (event.type === "entry") {
        const entry = event.entry;
        path = undefined;
        if (++count > limit) exceeded("Too many archive headers");
        if (entry.type === "Directory") continue;
        if (entry.ignore || !["File", "OldFile"].includes(entry.type))
          throw new IngestionError(
            "UNSAFE_ARCHIVE_ENTRY",
            "Unsupported archive entry type",
          );
        path = validateArchivePath(entry.path);
        const key = normalizePathKey(path);
        if (seen.has(key))
          throw new IngestionError(
            "UNSAFE_ARCHIVE_ENTRY",
            "Duplicate path: " + path,
          );
        seen.add(key);
        if (
          seen.size > options.maxEntries ||
          entry.size > INGESTION_LIMITS.MAX_ENTRY_BYTES
        )
          exceeded("Too many files or oversized archive entry");
        chunks = [];
      } else if (event.type === "body" && path) {
        payload += event.data.length;
        if (payload > INGESTION_LIMITS.MAX_EXPANDED_BYTES)
          exceeded("Expanded archive too large");
        chunks.push(event.data);
      } else if (event.type === "entryEnd" && path) {
        entries.set(path, Buffer.concat(chunks));
        path = undefined;
      }
    }
  }
  const counter = new Transform({
    transform(chunk: Buffer, _, done) {
      compressed += chunk.length;
      if (compressed > INGESTION_LIMITS.MAX_COMPRESSED_BYTES)
        return done(
          new IngestionError(
            "ARCHIVE_LIMIT_EXCEEDED",
            "Compressed archive too large",
          ),
        );
      done(null, chunk);
    },
  });
  const sink = new Writable({
    write(chunk: Buffer, _, done) {
      try {
        expanded += chunk.length;
        if (
          expanded >
          INGESTION_LIMITS.MAX_EXPANDED_BYTES + limit * 1024 + 1024
        )
          exceeded("Archive metadata too large");
        if (
          expanded > INGESTION_LIMITS.EXPANSION_RATIO_MIN_BYTES &&
          expanded >
            Math.max(1024, compressed) * INGESTION_LIMITS.MAX_EXPANSION_RATIO
        )
          exceeded("Expansion ratio exceeded");
        parser.push(chunk);
        drain();
        done();
      } catch (e) {
        done(e as Error);
      }
    },
    final(done) {
      try {
        parser.end();
        drain();
        done();
      } catch (e) {
        done(e as Error);
      }
    },
  });
  try {
    await pipeline(sourceStream, counter, createGunzip(), sink, {
      signal: options.signal,
    });
    return entries;
  } catch (e) {
    if (e instanceof IngestionError) throw e;
    if (options.signal?.aborted)
      throw new IngestionError("NETWORK_ERROR", "Operation was aborted", true);
    throw new IngestionError("INVALID_ARCHIVE", "Invalid gzip or tar data");
  }
}
