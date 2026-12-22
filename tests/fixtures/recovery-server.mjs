// Local Supabase protocol double. Never sends email or touches real accounts.
import { createServer } from "node:http";
import { createHash, randomUUID } from "node:crypto";

const messages = [];
const serviceRequests = [
  "new",
  "in_progress",
  "waiting_customer",
  "closed",
  "spam",
].map((status, index) => ({
  id: randomUUID(),
  status,
  created_at: new Date(Date.UTC(2026, 11, 15 - index)).toISOString(),
  name: `Sender ${index}`,
  message: `Question ${index} about delivery`,
  source: "contact",
  email: `sender-${index}@example.test`,
  assigned_to: null,
}));
let imageCheck;
const sessions = new Map();
const passwords = new Map();
const category = {
  id: "00000000-0000-4000-8000-000000000021",
  slug: "security-cameras",
  name_en: "Fixture cameras",
  name_he: "מצלמות בדיקה",
  parent_id: null,
  is_active: true,
};
const product = {
  id: "00000000-0000-4000-8000-000000000022",
  category_id: category.id,
  slug: "fixture-camera",
  name_en: "Fixture camera",
  name_he: "מצלמת בדיקה",
  status: "active",
  is_active: true,
  price: 100,
};
const variant = {
  id: "00000000-0000-4000-8000-000000000023",
  product_id: product.id,
  sku: "FIXTURE-CAM",
  is_active: true,
  is_default: true,
  stock_qty: 5,
  price_override: null,
};
const accounts = new Map(
  [
    ["customer", "customer", "active"],
    ["worker", "worker", "active"],
    ["admin", "admin", "active"],
    ["ceo", "ceo", "active"],
    ["suspended", "admin", "suspended"],
    ["blocked", "ceo", "blocked"],
    ...Array.from({ length: 25 }, (_, index) => [
      `directory-${index + 1}`,
      "customer",
      "active",
    ]),
  ].map(([name, role, status], index) => [
    `management-${name}@example.test`,
    {
      id: `00000000-0000-4000-8000-${String(index + 10).padStart(12, "0")}`,
      full_name: `Fixture ${name}`,
      phone: null,
      account_status: status,
      created_at:
        index < 6 ? "2026-02-01T00:00:00.000Z" : "2026-01-01T00:00:00.000Z",
      role,
    },
  ]),
);
const auditRows = Array.from({ length: 27 }, (_, index) => ({
  id: `90000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
  action: index === 0 ? "website_image_uploaded" : "product_updated",
  user_id:
    index === 26 ? null : accounts.get("management-admin@example.test").id,
  entity_type: index === 0 ? "website_images" : "product",
  entity_id: index === 0 ? null : product.id,
  details: {
    slug: index === 0 ? "home-gallery" : product.slug,
    revision: 27 - index,
  },
  created_at: new Date(Date.UTC(2026, 11, 18, 12, -index)).toISOString(),
}));

const user = (email) => ({
  id: accounts.get(email)?.id ?? "00000000-0000-4000-8000-000000000001",
  email,
  aud: "authenticated",
  role: "authenticated",
  app_metadata: {},
  user_metadata: {},
  created_at: new Date().toISOString(),
});
function session(email, directoryRpc) {
  const expiresAt = Math.floor(Date.now() / 1000) + 3600;
  const payload = Buffer.from(
    JSON.stringify({
      sub: user(email).id,
      exp: expiresAt,
    }),
  ).toString("base64url");
  const access_token = `eyJhbGciOiJIUzI1NiJ9.${payload}.${randomUUID()}`;
  sessions.set(access_token, { email, directoryRpc });
  return {
    access_token,
    refresh_token: randomUUID(),
    token_type: "bearer",
    expires_at: expiresAt,
    expires_in: 3600,
    user: user(email),
  };
}

createServer(async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, OPTIONS");
  res.setHeader("Content-Type", "application/json");
  const send = (body, status = 200) => {
    res.statusCode = status;
    res.end(JSON.stringify(body));
  };
  if (req.method === "OPTIONS") return send({});
  const url = new URL(req.url, "http://127.0.0.1:54331");
  let raw = "";
  for await (const chunk of req) raw += chunk;
  const body = raw ? JSON.parse(raw) : {};
  const actorSession = sessions.get(
    req.headers.authorization?.replace("Bearer ", ""),
  );
  const email = actorSession?.email;
  const account = accounts.get(email);
  const service = req.headers.apikey === "sb_secret_recovery_fixture";
  const invalid = () =>
    send({ code: "otp_expired", msg: "Invalid or expired link" }, 400);

  if (url.pathname === "/health") return send({ ok: true });
  if (url.pathname === "/test/messages")
    return send(
      messages.filter((m) => m.email === url.searchParams.get("email")),
    );
  if (url.pathname === "/test/session")
    return send(session(body.email, body.directoryRpc));
  if (url.pathname === "/auth/v1/recover") {
    if (body.email === "fixture-rate-limit@example.test")
      return send(
        {
          code: "over_email_send_rate_limit",
          msg: "Try again after 25 seconds.",
        },
        429,
      );
    messages.push({
      ...body,
      redirect: url.searchParams.get("redirect_to"),
      code: randomUUID(),
    });
    return send({});
  }
  if (url.pathname === "/auth/v1/token") {
    if (url.searchParams.get("grant_type") === "password") {
      return passwords.get(body.email) === body.password
        ? send(session(body.email))
        : invalid();
    }
    const message = messages.find((m) => m.code === body.auth_code && !m.used);
    if (!message) return invalid();
    const challenge = createHash("sha256")
      .update(body.code_verifier ?? "")
      .digest("base64url");
    if (challenge !== message.code_challenge) return invalid();
    message.used = true;
    return send(session(message.email));
  }
  if (url.pathname === "/auth/v1/verify") {
    if (body.type !== "recovery" || body.token_hash !== "valid-test-hash")
      return invalid();
    return send(session("token-hash@example.test"));
  }
  if (url.pathname === "/auth/v1/user") {
    if (!email) return send({ msg: "Not authenticated" }, 401);
    if (req.method === "PUT") passwords.set(email, body.password);
    return send(user(email));
  }
  if (
    service &&
    req.method === "GET" &&
    url.pathname.startsWith("/auth/v1/admin/users/")
  ) {
    const entry = [...accounts.keys()].find(
      (email) => user(email).id === url.pathname.split("/").at(-1),
    );
    return entry ? send(user(entry)) : send({}, 404);
  }
  if (service && url.pathname === "/auth/v1/admin/users")
    return send({ users: [...accounts.keys()].map(user) });
  if (url.pathname === "/auth/v1/logout") {
    sessions.delete(req.headers.authorization?.replace("Bearer ", ""));
    return send({});
  }
  if (service && url.pathname === "/rest/v1/rpc/check_rate_limit")
    return send(true);
  if (
    service &&
    req.method === "GET" &&
    url.pathname === "/rest/v1/audit_events"
  ) {
    const params = url.searchParams;
    const or = params.get("or");
    const term = or
      ?.match(/action\.ilike\."%(.*?)%"/)?.[1]
      ?.replaceAll("\\", "")
      .toLowerCase();
    const rows = auditRows.filter((row) => {
      if (
        !["action", "entity_type", "entity_id", "user_id"].every(
          (key) => !params.has(key) || params.get(key) === "eq." + row[key],
        )
      )
        return false;
      if (
        !params
          .getAll("created_at")
          .every((filter) =>
            filter.startsWith("gte.")
              ? row.created_at >= filter.slice(4)
              : row.created_at < filter.slice(3),
          )
      )
        return false;
      return (
        !or ||
        (term &&
          [row.action, row.entity_type, row.details.slug].some((value) =>
            value.includes(term),
          )) ||
        ["id", "entity_id", "user_id"].some(
          (key) =>
            row[key] &&
            or
              .slice(1, -1)
              .split(",")
              .includes(key + ".eq." + row[key]),
        )
      );
    });
    const offset = Number(params.get("offset"));
    const limit = Number(params.get("limit") ?? rows.length);
    res.setHeader("Content-Range", `*/${rows.length}`);
    return send(rows.slice(offset, offset + limit));
  }
  if (service && url.pathname === "/rest/v1/service_requests") {
    const status = url.searchParams.get("status");
    const rows = serviceRequests.filter((row) => {
      if (!status) return true;
      if (status.startsWith("in.("))
        return status.slice(4, -1).split(",").includes(row.status);
      return status === "eq." + row.status;
    });
    const offset = Number(url.searchParams.get("offset"));
    const limit = Number(url.searchParams.get("limit") ?? rows.length);
    res.setHeader("Content-Range", `*/${rows.length}`);
    return send(rows.slice(offset, offset + limit));
  }
  if (url.pathname === "/rest/v1/rpc/update_service_request") {
    if (
      account?.account_status !== "active" ||
      !["ceo", "admin"].includes(account.role)
    )
      return send({ code: "42501" }, 403);
    const row = serviceRequests.find((request) => request.id === body.target);
    if (!row) return send({ code: "P0002" }, 404);
    row.status = body.new_status;
    row.assigned_to = body.worker;
    return send(null);
  }
  if (service && url.pathname === "/rest/v1/rpc/catalog_image_health_claim") {
    return send(
      imageCheck
        ? []
        : [
            {
              source_key: "a".repeat(64),
              source_url: "/images/missing-fixture.jpg",
              lease_id: "fixture-lease",
            },
          ],
    );
  }
  if (
    service &&
    req.method === "PATCH" &&
    url.pathname === "/rest/v1/catalog_image_health_checks" &&
    url.searchParams.get("lease_id") === "eq.fixture-lease" &&
    url.searchParams.get("source_key") === "eq." + "a".repeat(64)
  ) {
    imageCheck = body;
    return send(null);
  }
  if (service && url.pathname === "/rest/v1/rpc/catalog_image_health_report") {
    const issues =
      imageCheck && imageCheck.outcome !== "ok"
        ? [
            {
              product_id: product.id,
              name_en: product.name_en,
              name_he: product.name_he,
              source_key: "a".repeat(64),
              gallery_position: 1,
              outcome: imageCheck.outcome,
              http_status: imageCheck.http_status,
            },
          ]
        : [];
    return send({
      issues,
      issue_count: issues.length,
      total_sources: 1,
      unchecked_sources: imageCheck ? 0 : 1,
      last_checked_at: imageCheck?.checked_at ?? null,
    });
  }
  if (url.pathname === "/rest/v1/rpc/management_user_directory") {
    if (
      account?.account_status !== "active" ||
      !["admin", "ceo"].includes(account.role) ||
      actorSession?.directoryRpc === "denied"
    )
      return send({ code: "42501", message: "Forbidden" }, 403);
    if (actorSession?.directoryRpc === "missing")
      return send(
        { code: "PGRST202", message: "Directory is not installed" },
        404,
      );
    const query = (body.p_query ?? "").toLowerCase();
    const matches = [...accounts.entries()]
      .map(([email, row]) => ({ ...row, email }))
      .filter(
        (row) =>
          (!body.p_role || row.role === body.p_role) &&
          (!body.p_status || row.account_status === body.p_status) &&
          [row.email, row.full_name, row.phone].some((value) =>
            (value ?? "").toLowerCase().includes(query),
          ),
      )
      .sort(
        (a, b) =>
          b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id),
      );
    return send({
      users: matches.slice(body.p_offset, body.p_offset + body.p_limit),
      totalCount: matches.length,
    });
  }
  if (url.pathname === "/rest/v1/rpc/manage_account") {
    if (account?.role !== "ceo" || account.account_status !== "active")
      return send({ code: "42501", message: "Forbidden" }, 403);
    const target = [...accounts.values()].find(({ id }) => id === body.target);
    if (!target) return send({ code: "22023", message: "Unknown user" }, 400);
    if (body.new_role) target.role = body.new_role;
    if (body.new_status) target.account_status = body.new_status;
    return send(null);
  }
  if (
    url.pathname === "/rest/v1/profiles" ||
    url.pathname === "/rest/v1/user_roles"
  ) {
    const readDirectory =
      service ||
      (account?.account_status === "active" &&
        ["admin", "ceo"].includes(account.role));
    const visible = readDirectory
      ? [...accounts.values()]
      : account
        ? [account]
        : [];
    const profiles = url.pathname.endsWith("/profiles");
    const filter = url.searchParams.get(profiles ? "id" : "user_id");
    const matching = visible.filter(
      ({ id }) => !filter?.startsWith("eq.") || filter === `eq.${id}`,
    );
    const rows = profiles
      ? matching.map(
          ({ id, full_name, phone, account_status, created_at }) => ({
            id,
            full_name,
            phone,
            account_status,
            created_at,
          }),
        )
      : matching.map(({ id, role }) => ({ user_id: id, role }));
    return send(
      req.headers.accept?.includes("vnd.pgrst.object")
        ? (rows[0] ?? null)
        : rows,
    );
  }
  // The public website-image seed uses an empty object for the bundled design.
  if (url.pathname === "/rest/v1/rpc/get_public_website_images")
    return send({});
  if (req.method === "GET" && url.pathname === "/rest/v1/categories")
    return send([category]);
  if (
    url.pathname === "/rest/v1/rpc/management_read_product_optional_offers" &&
    account &&
    ["admin", "ceo"].includes(account.role)
  )
    return send({ revision: 0, offers: [] });
  if (req.method === "GET" && url.pathname === "/rest/v1/products") {
    res.setHeader("Content-Range", "0-0/1");
    return send([
      {
        ...product,
        product_variants: [variant],
        product_images: [],
        product_prices: [],
        categories: category,
        updated_at: "2026-12-18T12:00:00Z",
      },
    ]);
  }
  if (req.method === "GET" && url.pathname === "/rest/v1/product_variants")
    return send([variant]);
  if (req.method === "GET" && url.pathname === "/rest/v1/product_prices")
    return send(
      account?.role === "worker" &&
        account.account_status === "active" &&
        url.searchParams.get("role") === "eq.worker"
        ? [{ product_id: product.id, price: 72 }]
        : [],
    );
  if (url.pathname.startsWith("/rest/v1/")) {
    return send(req.headers.accept?.includes("vnd.pgrst.object") ? null : []);
  }
  send({ error: "Unexpected test request" }, 404);
}).listen(54331, "127.0.0.1");
