/**
 * Supabase Auth protocol double for the disposable PostgREST acceptance app.
 * REST requests run against the real local schema and signed fixture roles.
 */
import { createServer, request } from "node:http";

const testOrigin = (value) => {
  const url = new URL(value);
  if (url.protocol !== "http:" || url.hostname !== "127.0.0.1" || !url.port)
    throw new Error("The acceptance gateway requires a loopback HTTP origin");
  return url;
};

const rest = testOrigin(process.env.COMMERCE_POSTGREST_URL);
const gateway = testOrigin(process.env.COMMERCE_FIXTURE_URL);
const allowedOrigin = testOrigin(process.env.COMMERCE_TEST_ORIGIN).origin;
const actors = Object.values(JSON.parse(process.env.COMMERCE_TEST_ACTORS));
const publishable = process.env.COMMERCE_TEST_PUBLISHABLE_KEY;
const secret = process.env.COMMERCE_TEST_SECRET_KEY;
const serviceToken = process.env.COMMERCE_TEST_SERVICE_JWT;
const anonymousToken = process.env.COMMERCE_TEST_ANON_JWT;
if (!serviceToken || !anonymousToken)
  throw new Error("The isolated gateway requires signed local role tokens");

function respond(res, status, body) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

function identity(actor) {
  return {
    id: actor.id,
    email: actor.email,
    aud: "authenticated",
    role: "authenticated",
    created_at: "2026-01-01T00:00:00Z",
    app_metadata: { provider: "email", providers: ["email"] },
    user_metadata: { full_name: actor.name },
  };
}

const server = createServer(async (req, res) => {
  const origin = req.headers.origin;
  if (origin && origin !== allowedOrigin)
    return respond(res, 403, { code: "fixture_origin_required" });
  if (origin) {
    res.setHeader("access-control-allow-origin", allowedOrigin);
    res.setHeader("access-control-allow-credentials", "true");
    res.setHeader("vary", "Origin");
  }
  res.setHeader(
    "access-control-allow-headers",
    "authorization, apikey, content-type, x-client-info, x-supabase-api-version, x-vercel-forwarded-for, accept-profile, content-profile, prefer, range, range-unit, if-match, x-upsert",
  );
  res.setHeader(
    "access-control-allow-methods",
    "GET, HEAD, POST, PATCH, DELETE, OPTIONS",
  );
  if (req.method === "OPTIONS") return respond(res, 204, {});
  const url = new URL(req.url, gateway);
  if (url.pathname.startsWith("/auth/"))
    process.stdout.write(
      `synthetic auth request ${req.method} ${url.pathname}\n`,
    );
  if (url.pathname === "/fixture/health")
    return respond(res, 200, { ok: true });

  const bearer = req.headers.authorization?.replace(/^Bearer\s+/i, "");
  const actor = actors.find((entry) => entry.token === bearer);
  const service =
    req.headers.apikey === secret && (!bearer || bearer === secret);
  if (req.headers.apikey !== publishable && !service)
    return respond(res, 401, { code: "fixture_key_required" });

  if (url.pathname === "/auth/v1/token" && req.method === "POST") {
    try {
      let raw = "";
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 4096)
          return respond(res, 413, { code: "fixture_body" });
      }
      const input = JSON.parse(raw);
      const signedIn = actors.find((entry) => entry.email === input.email);
      if (!signedIn || input.password !== "Synthetic-Shopping-Only!") {
        process.stdout.write("synthetic auth rejected\n");
        return respond(res, 400, {
          code: "invalid_credentials",
          msg: "Invalid credentials",
        });
      }
      process.stdout.write("synthetic auth accepted\n");
      return respond(res, 200, {
        user: identity(signedIn),
        access_token: signedIn.token,
        refresh_token: "fixture-refresh-token",
        token_type: "bearer",
        expires_in: 3600,
      });
    } catch {
      return respond(res, 400, { code: "fixture_body" });
    }
  }
  if (url.pathname === "/auth/v1/user" && actor)
    return respond(res, 200, identity(actor));
  if (url.pathname === "/auth/v1/logout" && actor) return respond(res, 204);
  const userDirectory = "/auth/v1/admin/users";
  if (
    req.method === "GET" &&
    (url.pathname === userDirectory ||
      url.pathname.startsWith(userDirectory + "/"))
  ) {
    if (!service)
      return respond(res, 403, { code: "fixture_service_required" });
    if (url.pathname !== userDirectory) {
      const id = url.pathname.slice(userDirectory.length + 1);
      const selected = actors.find((entry) => entry.id === id);
      return selected
        ? respond(res, 200, { user: identity(selected) })
        : respond(res, 404, { code: "fixture_user_missing" });
    }
    const page = Math.max(
      1,
      Number.parseInt(url.searchParams.get("page"), 10) || 1,
    );
    const pageSize = Math.min(
      1_000,
      Math.max(1, Number.parseInt(url.searchParams.get("per_page"), 10) || 50),
    );
    const offset = (page - 1) * pageSize;
    return respond(res, 200, {
      users: actors.slice(offset, offset + pageSize).map(identity),
      aud: "authenticated",
    });
  }
  if (!url.pathname.startsWith("/rest/v1/"))
    return respond(res, 404, { code: "fixture_route" });
  if (!service && bearer && bearer !== publishable && !actor)
    return respond(res, 401, { code: "fixture_session_required" });

  const headers = { ...req.headers };
  for (const name of [
    "host",
    "authorization",
    "apikey",
    "cookie",
    "connection",
  ])
    delete headers[name];
  headers.authorization = `Bearer ${service ? serviceToken : actor ? actor.token : anonymousToken}`;
  const proxy = request(
    {
      hostname: rest.hostname,
      port: rest.port,
      method: req.method,
      path: url.pathname.slice("/rest/v1".length) + url.search,
      headers,
    },
    (upstream) => {
      const responseHeaders = Object.fromEntries(
        Object.entries(upstream.headers).filter(
          ([name]) =>
            !name.startsWith("access-control-") && name !== "connection",
        ),
      );
      res.writeHead(upstream.statusCode, responseHeaders);
      upstream.pipe(res);
    },
  );
  proxy.setTimeout(15_000, () =>
    proxy.destroy(new Error("Fixture upstream deadline")),
  );
  proxy.once("error", () => {
    if (!res.headersSent) respond(res, 503, { code: "fixture_upstream" });
    else res.destroy();
  });
  res.once("close", () => proxy.destroy());
  req.pipe(proxy);
});

server.listen(Number(gateway.port), gateway.hostname);
