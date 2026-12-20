import type { Db } from "mongodb";
import type { Storage } from "@vajra/storage";
import type { AnalysisJob, WatchEntry, FileDetail } from "@vajra/contracts";
export type Store = {
  [K in keyof Storage]: (
    ...args: Parameters<Storage[K]>
  ) => ReturnType<Storage[K]> | Promise<ReturnType<Storage[K]>>;
};
export async function initialize(db: Db) {
  await db
    .collection("jobs")
    .createIndex({ owner: 1, id: 1 }, { unique: true });
  await db.collection("jobs").createIndex({ owner: 1, _id: -1 });
  await db
    .collection("details")
    .createIndex({ owner: 1, id: 1, file: 1 }, { unique: true });
  await db
    .collection("watch")
    .createIndex({ owner: 1, name: 1 }, { unique: true });
  // Single API worker. Interrupted tasks cannot be resumed after restart.
  await db
    .collection("jobs")
    .updateMany(
      { "job.status": { $in: ["running", "queued"] } },
      {
        $set: {
          "job.status": "failed",
          "job.error": {
            code: "INTERRUPTED",
            message: "Server restarted",
            retryable: true,
          },
        },
      },
    );
}
export function mongoStore(db: Db, owner: string): Store {
  const jobs = db.collection<{ owner: string; id: string; job: AnalysisJob }>(
    "jobs",
  );
  const watch = db.collection<{
    owner: string;
    id: string;
    name: string;
    entry: WatchEntry;
  }>("watch");
  const details = db.collection<{
    owner: string;
    id: string;
    file: string;
    detail: FileDetail;
  }>("details");
  return {
    async saveJob(job) {
      await jobs.updateOne(
        { owner, id: job.id },
        { $set: { job } },
        { upsert: true },
      );
    },
    async getJob(id) {
      return (await jobs.findOne({ owner, id }))?.job ?? null;
    },
    async listJobs(limit, cursor) {
      const prev = cursor
        ? await jobs.findOne({ owner, id: cursor }, { projection: { _id: 1 } })
        : null;
      if (cursor && !prev) return { items: [], nextCursor: null };
      const rows = await jobs
        .find({ owner, ...(prev ? { _id: { $lt: prev._id } } : {}) })
        .sort({ _id: -1 })
        .limit(limit + 1)
        .toArray();
      return {
        items: rows.slice(0, limit).map((r) => r.job),
        nextCursor: rows.length > limit ? rows[limit - 1]!.id : null,
      };
    },
    // The terminal job write persists its report atomically.
    async saveReport(report) {
      await jobs.updateOne(
        { owner, id: report.id },
        { $set: { "job.report": report } },
      );
    },
    async getReport(id) {
      return (await jobs.findOne({ owner, id }))?.job.report ?? null;
    },
    async saveFileDetail(id, file, detail) {
      await details.updateOne(
        { owner, id, file },
        { $set: { detail } },
        { upsert: true },
      );
    },
    async getFileDetail(id, file) {
      return (await details.findOne({ owner, id, file }))?.detail ?? null;
    },
    async upsertWatch(entry) {
      await watch.updateOne(
        { owner, id: entry.id },
        { $set: { entry, name: entry.name } },
        { upsert: true },
      );
      return entry;
    },
    async listWatch() {
      return (await watch.find({ owner }).toArray()).map((r) => r.entry);
    },
    async deleteWatch(id) {
      await watch.deleteOne({ owner, id });
    },
    async getWatch(id) {
      return (await watch.findOne({ owner, id }))?.entry ?? null;
    },
    close() {},
  };
}
