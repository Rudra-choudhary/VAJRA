import { it, expect } from "vitest";
import { createApp } from "../../apps/server/src/app.js";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { MongoClient } from "mongodb";
const origin = "https://test.example";
const temp = async () => {
  const dir = await mkdtemp(join(tmpdir(), "vajra-api-"));
  return {
    dir,
    env: {
      NODE_ENV: "test",
      VAJRA_MODEL: "none",
      VAJRA_DB: join(dir, "db"),
      VAJRA_UPLOADS: join(dir, "uploads"),
      VAJRA_WORKSPACE: join(dir, "work"),
    },
  };
};
it("refuses public unauthenticated configuration", async () => {
  await expect(createApp({ HOST: "0.0.0.0" })).rejects.toThrow("MONGODB_URI");
  await expect(
    createApp({ NODE_ENV: "production", MONGODB_URI: "mongodb://localhost" }),
  ).rejects.toThrow("VAJRA_ORIGIN");
});
it("serves loopback locally and rejects foreign browser origins", async () => {
  const { dir, env } = await temp();
  const app = await createApp(env);
  try {
    expect((await app.inject("/api/session")).json()).toEqual({
      provider: "local",
    });
    expect(
      (
        await app.inject({
          url: "/api/watchlist",
          headers: { origin: "https://elsewhere.test" },
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (
        await app.inject({
          method: "DELETE",
          url: "/api/account",
          payload: { confirmation: "DELETE local" },
        })
      ).statusCode,
    ).toBe(404);
    for (let i = 0; i < 3; i++) {
      const response = await app.inject({
        method: "POST",
        url: "/api/monitor/once",
      });
      expect(response.statusCode).toBe(i === 2 ? 429 : 200);
    }
  } finally {
    await app.close();
    await rm(dir, { recursive: true, force: true });
  }
});
it.skipIf(!process.env.TEST_MONGODB_URI)(
  "isolates Google and GitHub users through upload, analysis, history, export and logout",
  async () => {
    const { dir, env } = await temp();
    const dbName = "test_vajra_" + randomUUID().replaceAll("-", "");
    const uri = process.env.TEST_MONGODB_URI!;
    const database = new MongoClient(uri);
    const http: typeof fetch = async (url, opts) => {
      if (opts?.method === "POST") {
        expect(String(opts.body)).toContain("code_verifier=");
        return Response.json({ access_token: "fake" });
      }
      return Response.json(
        String(url).includes("github") ? { id: 42 } : { sub: "42" },
      );
    };
    const app = await createApp(
      {
        ...env,
        MONGODB_URI: uri,
        VAJRA_MONGO_DB: dbName,
        VAJRA_ORIGIN: origin,
        GOOGLE_CLIENT_ID: "g",
        GOOGLE_CLIENT_SECRET: "gs",
        GITHUB_CLIENT_ID: "h",
        GITHUB_CLIENT_SECRET: "hs",
      },
      http,
    );
    try {
      expect((await app.inject("/api/health")).json()).toEqual({
        status: "ok",
      });
      expect((await app.inject("/api/analyses")).statusCode).toBe(401);
      const login = async (provider: string) => {
        const start = await app.inject("/api/auth/" + provider);
        const target = new URL(start.headers.location!);
        expect(target.searchParams.get("code_challenge_method")).toBe("S256");
        const url =
          "/api/auth/" +
          provider +
          "/callback?code=abc&state=" +
          target.searchParams.get("state");
        const cookie = start.cookies[0]!;
        const result = await app.inject({
          url,
          cookies: { [cookie.name]: cookie.value },
        });
        expect(result.headers.location).toBe(origin + "/");
        expect(
          (await app.inject({ url, cookies: { [cookie.name]: cookie.value } }))
            .headers.location,
        ).toContain("failed");
        const sid = result.cookies.find((c) => c.name === "__Host-vajra")!;
        expect(sid.httpOnly && sid.secure).toBe(true);
        return { origin, cookie: sid.name + "=" + sid.value };
      };
      const a = await login("google"),
        b = await login("github");
      expect(
        (
          await app.inject({
            method: "POST",
            url: "/api/watchlist",
            headers: { ...a, origin: "https://foreign.test" },
            payload: { name: "ms" },
          })
        ).statusCode,
      ).toBe(403);
      const watch = (
        await app.inject({
          method: "POST",
          url: "/api/watchlist",
          headers: a,
          payload: { name: "ms" },
        })
      ).json();
      expect(watch.name).toBe("ms");
      expect(
        (
          await app.inject({
            method: "POST",
            headers: b,
            url: "/api/watchlist/" + watch.id + "/analyze",
          })
        ).statusCode,
      ).toBe(404);
      await app.inject({
        method: "DELETE",
        url: "/api/watchlist/" + watch.id,
        headers: b,
      });
      expect(
        (await app.inject({ url: "/api/watchlist", headers: b })).json().items,
      ).toHaveLength(0);
      expect(
        (await app.inject({ url: "/api/watchlist", headers: a })).json().items,
      ).toHaveLength(1);
      const upload = async (purpose: string) => {
        const content = await readFile(
          "test-fixtures/package-analysis/clean-math/" + purpose + ".tgz",
        );
        const payload = Buffer.concat([
          Buffer.from(
            '--test\r\nContent-Disposition: form-data; name="purpose"\r\n\r\n' +
              purpose +
              '\r\n--test\r\nContent-Disposition: form-data; name="file"; filename="test.tgz"\r\nContent-Type: application/gzip\r\n\r\n',
          ),
          content,
          Buffer.from("\r\n--test--\r\n"),
        ]);
        const res = await app.inject({
          method: "POST",
          url: "/api/uploads",
          payload,
          headers: {
            ...a,
            "content-type": "multipart/form-data; boundary=test",
          },
        });
        expect(res.statusCode, res.body).toBe(201);
        return { kind: "upload", uploadId: res.json().uploadId };
      };
      const payload = {
        artifact: await upload("package"),
        source: await upload("source"),
      };
      const submit = async (headers: typeof a) => {
        const res = await app.inject({
          method: "POST",
          url: "/api/analyses",
          headers,
          payload,
        });
        expect(res.statusCode, res.body).toBe(202);
        expect(res.json()).toMatchObject({ status: "queued", stage: "queued" });
        const url = "/api/analyses/" + res.json().id;
        for (let i = 0; i < 100; i++) {
          const job = (await app.inject({ url, headers })).json();
          if (["completed", "partial", "failed"].includes(job.status))
            return { job, url };
          await new Promise((r) => setTimeout(r, 30));
        }
        throw Error("job timed out");
      };
      const { job, url } = await submit(a);
      expect(
        job.report?.artifact?.sha256,
        JSON.stringify(job.error),
      ).toBeTruthy();
      expect(
        (await app.inject({ headers: b, url: "/api/analyses" })).json().items,
      ).toHaveLength(0);
      const exported = await app.inject({ headers: a, url: url + "/export" });
      expect(exported.json()).toEqual(job.report);
      const md = await app.inject({
        headers: a,
        url: url + "/export?format=markdown",
      });
      expect(md.headers["content-type"]).toContain("text/markdown");
      expect(md.body).toContain(job.report.artifact.name);
      for (const path of [
        url,
        url + "/export",
        url + "/export?format=markdown",
        url + "/files/" + job.report.files[0].id,
      ]) {
        expect(
          (await app.inject({ url: path, headers: a })).statusCode,
          path,
        ).toBe(200);
        expect((await app.inject({ url: path, headers: b })).statusCode).toBe(
          404,
        );
      }
      expect((await submit(b)).job.report?.artifact?.sha256).not.toBe(
        job.report.artifact.sha256,
      );
      const a2 = await login("google");
      const erase = (headers: typeof a, confirmation: string) =>
        app.inject({
          method: "DELETE",
          url: "/api/account",
          headers,
          payload: { confirmation },
        });
      expect(
        (await erase({ ...a, origin: "https://foreign.test" }, "DELETE google"))
          .statusCode,
      ).toBe(403);
      expect((await erase(a, "DELETE github")).statusCode).toBe(400);
      expect((await app.inject({ url, headers: a2 })).statusCode).toBe(200);
      expect((await erase(a, "DELETE google")).statusCode).toBe(204);
      for (const headers of [a, a2])
        expect((await app.inject({ url, headers })).statusCode).toBe(401);
      const fresh = await login("google");
      for (const route of ["/api/analyses", "/api/watchlist"])
        expect(
          (await app.inject({ url: route, headers: fresh })).json().items,
        ).toHaveLength(0);
      expect(
        (
          await app.inject({
            url: url + "/files/" + job.report.files[0].id,
            headers: fresh,
          })
        ).statusCode,
      ).toBe(404);
      expect(
        (await app.inject({ url: "/api/analyses", headers: b })).json().items,
      ).toHaveLength(1);
      const b2 = await login("github");
      expect(
        (
          await app.inject({
            method: "POST",
            url: "/api/account/sign-out-all",
            headers: b,
          })
        ).statusCode,
      ).toBe(204);
      expect(
        (await app.inject({ url: "/api/session", headers: b2 })).statusCode,
      ).toBe(401);
      expect(
        (
          await app.inject({
            method: "POST",
            url: "/api/logout",
            headers: fresh,
          })
        ).statusCode,
      ).toBe(204);
      expect((await app.inject({ url, headers: fresh })).statusCode).toBe(401);
    } finally {
      await app.close();
      await database.db(dbName).dropDatabase();
      await database.close();
      await rm(dir, { force: true, recursive: true });
    }
  },
);
