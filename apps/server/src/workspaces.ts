import type { Db } from "mongodb";
import { mongoStore, type Store } from "./mongo.js";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { createStorage } from "@vajra/storage";
import { createIngestionAdapter } from "@vajra/ingestion";
import { join } from "node:path";
import { createJobManager, type JobManager } from "./queue.js";
import type { ServerConfig } from "./config.js";

interface Workspace {
  storage: Store;
  jobManager: JobManager;
  config: ServerConfig;
  active: number;
  deleting?: boolean;
  hosted: boolean;
}
export type Scope = (req: FastifyRequest) => Workspace;

// Resolve only server-authenticated identities. Existing local data has no remote owner.
export function workspaces(
  app: FastifyInstance,
  base: ServerConfig,
  identity: (r: FastifyRequest) => string,
  db?: Db,
) {
  const open = new Map<string, Workspace>();
  const using = new WeakMap<FastifyRequest, Workspace>();
  app.addHook("onResponse", async (req) => {
    const w = using.get(req);
    if (w) {
      w.active--;
      using.delete(req);
    }
  });
  app.addHook("onClose", async () => {
    for (const w of open.values()) w.storage.close();
  });
  return (req: FastifyRequest) => {
    const id = identity(req);
    if (!/^(local|(github|google)-[a-f0-9]{64})$/.test(id))
      throw Error("No workspace identity");
    let w = open.get(id);
    if (!w) {
      if (open.size >= 32) {
        const idle = [...open].find(
          ([, v]) => !v.active && !v.deleting && !v.jobManager.busy(),
        );
        if (!idle) throw Object.assign(Error("Busy"), { statusCode: 503 });
        idle[1].storage.close();
        open.delete(idle[0]);
      }
      const config =
        id === "local"
          ? base
          : {
              ...base,
              dbPath: base.dbPath + "." + id,
              workspaceDir: join(base.workspaceDir, id),
              uploadDir: join(base.uploadDir, id),
            };
      const storage = db ? mongoStore(db, id) : createStorage(config.dbPath);
      const jobManager = createJobManager({
        config,
        storage,
        ingestion: createIngestionAdapter(),
        logger: app.log,
      });
      if (!db) void jobManager.recoverInterrupted();
      w = { config, storage, jobManager, active: 0, hosted: id !== "local" };
      open.set(id, w);
    }
    if (w.deleting)
      throw Object.assign(Error("Workspace busy"), { statusCode: 409 });
    if (!using.has(req)) {
      using.set(req, w);
      w.active++;
    }
    return w;
  };
}
