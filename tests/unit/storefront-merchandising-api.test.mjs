import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { z } from "zod";

function load(file, imports) {
  const exports = {};
  const source = readFileSync(
    `src/app/api/management/storefront/${file}.ts`,
    "utf8",
  );
  const output = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  runInNewContext(output, { exports, require: (name) => imports[name] });
  return exports;
}

const schemas = load("_schemas", { zod: { z } });
const id = "10000000-0000-4000-8000-000000000001";
const product_id = "10000000-0000-4000-8000-000000000002";

test("new merchandising entries keep the creation defaults", () => {
  const rail = schemas.railItemSchema.parse({ product_id });
  assert.equal(rail.is_active, true);
  assert.equal(rail.sort_order, 0);
  assert.equal(
    schemas.productBadgeSchema.parse({ product_id, badge_type_id: id })
      .priority,
    0,
  );
  assert.equal(
    schemas.promotionSchema.parse({
      product_id,
      promotion_type: "percent",
      value: 20,
    }).is_active,
    true,
  );
  const badge = schemas.badgeTypeSchema.parse({
    key: "sale",
    label_he: "מבצע",
    label_en: "Sale",
  });
  assert.equal(badge.shape, "tag");
  assert.equal(badge.tone, "sale");
  assert.equal(badge.is_active, true);
});

for (const [name, table, patches] of [
  ["rail", "storefront_rail_items", [{ is_active: false }, { sort_order: 9 }]],
  ["product-badges", "product_promo_badges", [{ priority: 4 }]],
  [
    "promotions",
    "product_public_promotions",
    [{ promotion_type: "percent", value: 15 }],
  ],
  ["badges", "promo_badge_types", [{ label_en: "Updated" }]],
]) {
  test(`${name} PATCH updates only supplied fields and rejects invalid changes`, async () => {
    const changes = [],
      audits = [];
    const admin = {
      from(target) {
        if (target === "audit_events")
          return { insert: (entry) => audits.push(entry) };
        assert.equal(target, table);
        return {
          update(fields) {
            changes.push(JSON.parse(JSON.stringify(fields)));
            return this;
          },
          eq(key, value) {
            assert.equal(key, "id");
            assert.equal(value, id);
            return this;
          },
          select() {
            return this;
          },
          single: async () => ({ data: { id, product_id }, error: null }),
        };
      },
    };
    const route = load(`${name}/route`, {
      "../_schemas": schemas,
      "next/server": { NextResponse: Response },
      "next/cache": { revalidatePath() {} },
      "@/app/api/management/_shared": {
        withManagementAuth: async () => ({
          ok: true,
          admin,
          actor: { user: { id } },
        }),
        errorResponse: (_, status) => ({ status }),
      },
    });
    const patch = (fields) =>
      route.PATCH({ json: async () => ({ id, ...fields }) });
    assert.equal((await patch({})).status, 400);
    if (name !== "badges") {
      const scheduled_from = "2026-12-18T10:00:00+02:00";
      assert.equal(
        (
          await patch({
            scheduled_from,
            scheduled_until: "2026-12-18T07:00:00Z",
          })
        ).status,
        400,
      );
      patches.push({ scheduled_from, scheduled_until: "2026-12-18T09:00:00Z" });
    }
    if (name === "promotions") {
      assert.equal(
        (await patch({ promotion_type: "percent", value: 96 })).status,
        400,
      );
      assert.equal(
        (
          await patch({
            promotion_type: "fixed",
            value: 10,
            compare_at_price: 9,
          })
        ).status,
        400,
      );
    }
    for (const fields of patches)
      assert.equal((await patch(fields)).status, 200);
    assert.deepEqual(changes, patches);
    assert.equal(audits.length, patches.length);
  });
}

test("a rail move is a single checked operation and conflicts are never retried", async () => {
  const calls = [];
  const route = load("rail/route", {
    "../_schemas": schemas,
    "next/server": { NextResponse: Response },
    "next/cache": { revalidatePath() {} },
    "@/app/api/management/_shared": {
      withManagementAuth: async () => ({
        ok: true,
        admin: {
          rpc: async (name, args) => {
            calls.push([name, JSON.parse(JSON.stringify(args))]);
            return calls.length === 1
              ? { data: true }
              : { error: { code: "PT409" } };
          },
        },
        actor: { user: { id } },
      }),
      errorResponse: (_, status) => ({ status }),
    },
  });
  const order = [id, product_id];
  const patch = (first, ids = order) =>
    route.PATCH({ json: async () => ({ order: ids, first }) });
  assert.equal((await patch(1)).status, 400);
  assert.equal((await patch(0, [id, id])).status, 400);
  assert.equal((await patch(0)).status, 200);
  assert.deepEqual(calls, [
    ["move_storefront_rail_item", { p_actor: id, p_order: order, p_first: 0 }],
  ]);
  assert.equal((await patch(0)).status, 409);
  assert.equal(calls.length, 2);
});
