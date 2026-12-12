import { createServer } from "node:http";
import { once } from "node:events";

const id = (number) =>
  `00000000-0000-4000-8000-${String(number).padStart(12, "0")}`;
const categories = [
  {
    id: id(1),
    slug: "security-cameras",
    name_en: "Fixture cameras",
    name_he: "מצלמות בדיקה",
    parent_id: null,
  },
  {
    id: id(2),
    slug: "outdoor",
    name_en: "Fixture outdoor",
    name_he: "מצלמות חוץ לבדיקה",
    parent_id: id(1),
  },
  {
    id: id(3),
    slug: "intercom-access",
    name_en: "Fixture access",
    name_he: "בקרת כניסה לבדיקה",
    parent_id: null,
  },
];
const products = [
  {
    id: id(4),
    category_id: id(1),
    subcategory_id: id(2),
    slug: "fixture-camera",
    name_en: "Fixture camera",
    name_he: "מצלמת בדיקה",
    image_url: "/images/catalog/dome-01.svg",
    model_number: "SIM-CAM",
    is_featured: true,
  },
  {
    id: id(5),
    category_id: id(3),
    subcategory_id: null,
    slug: "fixture-reader",
    name_en: "Fixture reader",
    name_he: "קורא בדיקה",
    image_url: "/images/catalog/lock-01.svg",
    model_number: "SIM-READER",
    is_featured: true,
  },
  {
    id: id(6),
    category_id: id(1),
    subcategory_id: id(2),
    slug: "fixture-outdoor-camera",
    name_en: "Fixture outdoor camera",
    name_he: "מצלמת חוץ לבדיקה",
    image_url: "/images/catalog/dome-01.svg",
    model_number: "SIM-OUTDOOR",
    is_featured: false,
  },
].map((product) => ({
  ...product,
  status: "active",
  is_active: true,
  tracking_mode: "tracked",
  short_description_en: "Synthetic product for local Safari QA.",
  short_description_he: "מוצר סינתטי לבדיקות ספארי מקומיות.",
  price: 118,
}));
const variants = products.map((product, index) => ({
  id: id(10 + index),
  product_id: product.id,
  sku: product.model_number,
  is_active: true,
  is_default: true,
  stock_qty: 5,
}));
const images = products.map((product, index) => ({
  id: id(20 + index),
  product_id: product.id,
  image_url: product.image_url,
  alt_en: product.name_en,
  alt_he: product.name_he,
  sort_order: 0,
}));
const tables = {
  categories: categories.map((category, sort_order) => ({
    ...category,
    sort_order,
    is_active: true,
  })),
  products,
  product_variants: variants,
  product_images: images,
  storefront_rail_items: products
    .filter((product) => product.is_featured)
    .map((product, sort_order) => ({ product_id: product.id, sort_order })),
  store_catalog_version: [{ id: 1, version: 1 }],
};
const rpc = {
  get_public_storefront_vat_rate: 18,
  get_public_product_optional_offers: { revision: 0, offers: [] },
  get_public_contact_config: {},
  check_rate_limit: false,
};

function cartVariantRows(params) {
  const list = (key) =>
    params
      .get(key)
      ?.match(/^in\.\((.*)\)$/)?.[1]
      .split(",") ?? [];
  const productIds = new Set(list("id"));
  const variantIds = new Set(list("variants.id"));
  return products.flatMap((product) => {
    if (!productIds.has(product.id)) return [];
    const stock = variants.filter(
      (variant) => variant.product_id === product.id,
    );
    const selected = stock.filter((variant) => variantIds.has(variant.id));
    if (!selected.length) return [];
    return [
      {
        id: product.id,
        subcategory_id: product.subcategory_id,
        root: { id: product.category_id },
        child: product.subcategory_id
          ? { parent_id: product.category_id }
          : null,
        stock: stock.map(({ stock_qty }) => ({ stock_qty })),
        variants: selected.map(({ id, sku, is_default }) => ({
          id,
          sku,
          is_default,
          barcode: null,
          color_he: null,
          color_en: null,
        })),
      },
    ];
  });
}

function searchRows(params) {
  // Read only the app's first quoted imatch operand. Compare characters
  // literally, with the exact tier excluding duplicates from the partial tier.
  const operand = params
    .getAll("or")
    .map((filter) => filter.match(/\.imatch\.("(?:\\.|[^"\\])*")/)?.[1])
    .find(Boolean);
  if (!operand || Number(params.get("offset")) > 0) return [];
  let pattern;
  try {
    pattern = JSON.parse(operand);
  } catch {
    return [];
  }
  const exact = pattern.startsWith("^") && pattern.endsWith("$");
  const term = (exact ? pattern.slice(1, -1) : pattern)
    .replace(/\\(.)/g, "$1")
    .toLowerCase();
  return products.flatMap((product, index) => {
    const codes = [variants[index]];
    const fields = [
      product.name_en,
      product.name_he,
      product.slug,
      product.model_number,
    ].map((value) => value.toLowerCase());
    const match = exact
      ? fields.includes(term)
      : fields.some((value) => value.includes(term)) && !fields.includes(term);
    if (!match) return [];
    return [
      {
        ...product,
        root: categories.find(({ id }) => id === product.category_id),
        child:
          categories.find(({ id }) => id === product.subcategory_id) ?? null,
        default_codes: codes,
        match_codes: [],
        stock: codes,
        product_images: [images[index]],
      },
    ];
  });
}

const smokePage = `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>MIRO simulator smoke</title>
<style>body{font:18px system-ui;margin:24px} input,button,a{font:inherit;padding:12px} input{width:85%} button{display:block;margin:16px 0} a{display:inline-block} #spacer{height:80vh}</style>
<h1>Simulator smoke form</h1>
<label for="token">Smoke input</label>
<input id="token" type="text" autocomplete="off">
<button id="confirm" type="button">Confirm smoke tap</button>
<p id="result" role="status">Waiting for tap</p>
<a href="/simulator-smoke/done">Continue smoke test</a>
<div id="spacer" aria-hidden="true"></div>
<script>
const input = document.querySelector('#token');
let clicks = 0;
let sequence = 0;
const report = () => fetch('/simulator-smoke/state', {
  method: 'POST', body: JSON.stringify({
    value: input.value, clicks, y: scrollY, width: screen.width, height: screen.height, sequence: ++sequence,
  }),
});
input.addEventListener('input', report);
document.querySelector('#confirm').onclick = () => {
  input.blur();
  document.querySelector('#result').textContent = 'Tap confirmed ' + ++clicks;
  report();
};
addEventListener('scroll', report, { passive: true });
report();
</script></html>`;

export async function startFixture({ port = 0, appOrigin } = {}) {
  let smokeState;
  let visitedDone = false;
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://127.0.0.1");
    const { pathname, searchParams } = url;
    if (pathname === "/rest/v1/store_catalog_version") {
      res.setHeader("Vary", "Origin");
      if (appOrigin && req.headers.origin === appOrigin) {
        res.setHeader("Access-Control-Allow-Origin", appOrigin);
        if (req.method === "OPTIONS") {
          res.setHeader("Access-Control-Allow-Methods", "GET");
          res.setHeader(
            "Access-Control-Allow-Headers",
            "accept-profile, apikey, authorization, x-client-info",
          );
          res.writeHead(204);
          return res.end();
        }
      }
    }
    const send = (value, status = 200, headers = {}) => {
      res.writeHead(status, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
        ...headers,
      });
      res.end(JSON.stringify(value));
    };
    const html = (body) => {
      res.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
      });
      res.end(body);
    };
    if (pathname === "/simulator-smoke/state" && req.method === "POST") {
      try {
        let raw = "";
        for await (const chunk of req) {
          raw += chunk;
          if (raw.length > 1000) return send({}, 413);
        }
        const snapshot = JSON.parse(raw);
        if (snapshot.sequence > (smokeState?.sequence ?? 0))
          smokeState = snapshot;
        return send({});
      } catch {
        return send({}, 400);
      }
    }
    if (pathname.startsWith("/rest/v1/rpc/") && req.method === "POST") {
      const name = pathname.split("/").at(-1);
      if (Object.hasOwn(rpc, name)) return send(rpc[name]);
      if (name.startsWith("get_public_")) return send(null);
      return send({ message: "Read-only fixture" }, 405);
    }
    if (req.method !== "GET")
      return send({ message: "Read-only fixture" }, 405);
    if (pathname === "/simulator-smoke") return html(smokePage);
    if (pathname === "/simulator-smoke/done") {
      visitedDone = true;
      return html(
        '<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><h1>Simulator smoke complete</h1></html>',
      );
    }
    if (pathname.startsWith("/rest/v1/")) {
      const table = pathname.split("/").at(-1);
      if (table === "products" && searchParams.has("variants.id"))
        return send(cartVariantRows(searchParams));
      const rows =
        table === "products" &&
        searchParams.get("select")?.includes("match_codes:")
          ? searchRows(searchParams)
          : Object.hasOwn(tables, table)
            ? tables[table]
            : [];
      const matches = rows.filter((entry) =>
        [...searchParams].every(
          ([key, value]) =>
            !value.startsWith("eq.") ||
            !(key in entry) ||
            String(entry[key]) === value.slice(3),
        ),
      );
      const offset = Number(searchParams.get("offset") ?? 0);
      const limit = Number(searchParams.get("limit") ?? matches.length);
      const page = matches.slice(offset, offset + limit);
      const span = page.length ? `${offset}-${offset + page.length - 1}` : "*";
      return send(
        req.headers.accept?.includes("vnd.pgrst.object")
          ? (page[0] ?? null)
          : page,
        200,
        req.headers.prefer?.includes("count=exact")
          ? { "Content-Range": `${span}/${matches.length}` }
          : {},
      );
    }
    return send({}, 404);
  });
  server.listen(port, "127.0.0.1");
  await once(server, "listening");
  return {
    origin: `http://127.0.0.1:${server.address().port}`,
    close: () => server.close(),
    smoke: () => ({ ...smokeState, visitedDone }),
  };
}
