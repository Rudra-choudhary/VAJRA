import { createHash, randomBytes } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
const providers = {
  google: {
    authorization: "https://accounts.google.com/o/oauth2/v2/auth",
    token: "https://oauth2.googleapis.com/token",
    user: "https://openidconnect.googleapis.com/v1/userinfo",
    scope: "openid",
  },
  github: {
    authorization: "https://github.com/login/oauth/authorize",
    token: "https://github.com/login/oauth/access_token",
    user: "https://api.github.com/user",
    scope: "",
  },
};
type Provider = keyof typeof providers;
const random = () => randomBytes(32).toString("base64url");
const hash = (s: string) => createHash("sha256").update(s);
const sessionCookie = "__Host-vajra";
const stateCookie = "__Host-vajra-login";
const options = {
  httpOnly: true,
  sameSite: "lax",
  secure: true,
  path: "/",
} as const;
export function authentication(
  app: FastifyInstance,
  env: NodeJS.ProcessEnv,
  local: boolean,
  http: typeof fetch,
) {
  const origin = env.VAJRA_ORIGIN || "";
  const pending = new Map<
    string,
    { provider: Provider; state: string; verifier: string; expires: number }
  >();
  const sessions = new Map<
    string,
    { owner: string; provider: Provider; expires: number }
  >();
  const users = new WeakMap<FastifyRequest, string>();
  const credentials = (provider: Provider) => {
    const prefix = provider.toUpperCase();
    const client_id = env[prefix + "_CLIENT_ID"],
      client_secret = env[prefix + "_CLIENT_SECRET"];
    if (!client_id || !client_secret)
      throw Error("Missing " + provider + " OAuth credentials");
    return {
      client_id,
      client_secret,
      redirect_uri: origin + "/api/auth/" + provider + "/callback",
    };
  };
  if (!local) {
    if (!origin.startsWith("https://") || new URL(origin).origin !== origin)
      throw Error("Set VAJRA_ORIGIN to the exact HTTPS site origin");
    credentials("github");
    credentials("google");
  }
  const sweep = setInterval(() => {
    for (const [id, s] of pending)
      if (s.expires <= Date.now()) pending.delete(id);
    for (const [id, s] of sessions)
      if (s.expires <= Date.now()) sessions.delete(id);
  }, 60000).unref();
  app.addHook("onClose", async () => {
    clearInterval(sweep);
  });
  app.addHook("onRequest", async (req, reply) => {
    reply
      .header("Cache-Control", "private, no-store")
      .header("X-Content-Type-Options", "nosniff")
      .header("Referrer-Policy", "no-referrer");
    const path = req.routeOptions.url;
    if (path === "/api/health" || path === "/live") return;
    if (local) {
      if (
        !["127.0.0.1", "localhost", "[::1]", "::1"].includes(req.hostname) ||
        (req.headers.origin &&
          !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(
            req.headers.origin,
          ))
      )
        return reply.code(403).send({ error: "Local requests only" });
      users.set(req, "local");
      return;
    }
    if (
      req.method !== "GET" &&
      req.method !== "HEAD" &&
      req.headers.origin !== origin
    )
      return reply.code(403).send({ error: "Invalid origin" });
    if (path?.startsWith("/api/auth/")) return;
    const session = sessions.get(req.cookies[sessionCookie] ?? "");
    if (!session || session.expires <= Date.now())
      return reply.code(401).send({
        error: {
          code: "SIGN_IN",
          message: "Sign in to continue",
          retryable: false,
        },
      });
    users.set(req, session.owner);
  });
  app.get("/api/session", async (req) => ({
    provider: local
      ? "local"
      : sessions.get(req.cookies[sessionCookie]!)!.provider,
  }));
  app.post("/api/logout", async (req, reply) => {
    sessions.delete(req.cookies[sessionCookie] ?? "");
    return reply.clearCookie(sessionCookie, options).code(204).send();
  });
  if (!local)
    for (const provider of ["github", "google"] as const) {
      const config = providers[provider],
        creds = credentials(provider);
      app.get("/api/auth/" + provider, async (req, reply) => {
        if (pending.size >= 2000) return reply.code(429).send();
        const key = random(),
          state = random(),
          verifier = random();
        pending.set(key, {
          state,
          provider,
          verifier,
          expires: Date.now() + 600000,
        });
        const query = new URLSearchParams({
          client_id: creds.client_id,
          redirect_uri: creds.redirect_uri,
          response_type: "code",
          scope: config.scope,
          state,
          code_challenge: hash(verifier).digest("base64url"),
          code_challenge_method: "S256",
        });
        return reply
          .setCookie(stateCookie, key, { ...options, maxAge: 600 })
          .redirect(config.authorization + "?" + query);
      });
      app.get<{ Querystring: { code?: string; state?: string } }>(
        "/api/auth/" + provider + "/callback",
        async (req, reply) => {
          const key = req.cookies[stateCookie] ?? "",
            login = pending.get(key);
          pending.delete(key);
          reply.clearCookie(stateCookie, options);
          const fail = () => reply.redirect(origin + "/?signin=failed");
          if (
            !login ||
            login.expires <= Date.now() ||
            login.provider !== provider ||
            req.query.state !== login.state ||
            typeof req.query.code !== "string" ||
            !req.query.code
          )
            return fail();
          try {
            const token = await http(config.token, {
              method: "POST",
              redirect: "error",
              signal: AbortSignal.timeout(10000),
              headers: { Accept: "application/json" },
              body: new URLSearchParams({
                ...creds,
                code: req.query.code,
                grant_type: "authorization_code",
                code_verifier: login.verifier,
              }),
            });
            if (!token.ok) return fail();
            const { access_token } = (await token.json()) as {
              access_token?: string;
            };
            if (typeof access_token !== "string" || !access_token)
              return fail();
            const response = await http(config.user, {
              redirect: "error",
              signal: AbortSignal.timeout(10000),
              headers: {
                Authorization: "Bearer " + access_token,
                Accept: "application/json",
                "User-Agent": "VAJRA",
              },
            });
            if (!response.ok) return fail();
            const user = (await response.json()) as {
              id?: number;
              sub?: string;
            };
            const id =
              provider === "github" && Number.isSafeInteger(user.id)
                ? String(user.id)
                : provider === "google"
                  ? user.sub
                  : undefined;
            if (typeof id !== "string" || !id || sessions.size >= 10000)
              return fail();
            sessions.delete(req.cookies[sessionCookie] ?? "");
            const sid = random();
            sessions.set(sid, {
              owner: provider + "-" + hash(id).digest("hex"),
              provider,
              expires: Date.now() + 28800000,
            });
            return reply
              .setCookie(sessionCookie, sid, { ...options, maxAge: 28800 })
              .redirect(origin + "/");
          } catch {
            return fail();
          }
        },
      );
    }
  return {
    identity: (req: FastifyRequest) => users.get(req) ?? "",
    revoke: (owner: string) => {
      for (const [key, session] of sessions)
        if (session.owner === owner) sessions.delete(key);
    },
    clear: (reply: import("fastify").FastifyReply) =>
      reply.clearCookie(sessionCookie, options),
  };
}
