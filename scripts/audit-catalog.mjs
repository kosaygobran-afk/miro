#!/usr/bin/env node
import { stat } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createClient } from "@supabase/supabase-js";
import legacyPaths from "../src/lib/catalog/legacy-product-image-paths.json" with { type: "json" };

const PAGE_SIZE = 500;
const publicDirectory = fileURLToPath(new URL("../public", import.meta.url));
const legacyImagePaths = new Set(
  legacyPaths.map(({ hostname, pathname }) => hostname + pathname),
);
const mediaPath = "/storage/v1/object/public/product-media/";
const present = (value) => typeof value === "string" && value.trim() !== "";
const normalized = (value) =>
  present(value)
    ? value.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ")
    : "";

function groupBy(rows, key) {
  const groups = new Map();
  for (const row of rows) {
    const value = key(row);
    if (!value) continue;
    const group = groups.get(value) ?? [];
    group.push(row);
    groups.set(value, group);
  }
  return groups;
}

function suspiciousName(name) {
  const value = normalized(name);
  return (
    /^(?:test|fixture|tmp|demo|placeholder|untitled)(?:[\s_-]*\d*|[\s_-].+)$/u.test(
      value,
    ) ||
    /^בדיק(?:ה|ות)(?:[\s_-].+)?$/u.test(value) ||
    /^(\p{L})\1{1,}$/u.test(value)
  );
}

function hasSpecifications(value) {
  return (
    value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.entries(value).some(
      ([name, detail]) => present(name) && present(detail),
    )
  );
}

async function acceptedImage(source, projectHost) {
  if (!present(source)) return false;
  try {
    if (
      source.startsWith("/") &&
      !source.startsWith("//") &&
      !source.includes("\\")
    ) {
      const { pathname } = new URL(source, "https://local.invalid");
      const file = resolve(publicDirectory, "." + decodeURIComponent(pathname));
      return (
        file.startsWith(publicDirectory + sep) &&
        /\.(?:avif|gif|jpe?g|png|svg|webp|tiff?|ico|bmp)$/iu.test(file) &&
        (await stat(file)).isFile()
      );
    }
    const url = new URL(source);
    return (
      url.protocol === "https:" &&
      !url.port &&
      !url.username &&
      !url.password &&
      !/\.html?$/iu.test(url.pathname) &&
      ((url.hostname === projectHost &&
        url.pathname.startsWith(mediaPath) &&
        url.pathname.length > mediaPath.length) ||
        legacyImagePaths.has(url.hostname + url.pathname))
    );
  } catch {
    return false;
  }
}

export async function catalogFindings(
  { products, variants, images, categories },
  projectHost,
) {
  const productsById = new Map(products.map((item) => [item.id, item]));
  const categoriesById = new Map(categories.map((item) => [item.id, item]));
  const variantsById = new Map(variants.map((item) => [item.id, item]));
  const variantsByProduct = groupBy(variants, (item) => item.product_id);
  const imagesByProduct = groupBy(images, (item) => item.product_id);
  const findingsByProduct = new Map();
  function flag(productId, code, details = {}, severity = "review") {
    const product = productsById.get(productId);
    if (!product) return;
    let row = findingsByProduct.get(productId);
    if (!row) {
      row = {
        id: productId,
        slug: product.slug,
        status: product.status,
        nameHe: product.name_he,
        nameEn: product.name_en,
        editPaths: {
          he: `/he/admin/products/${productId}`,
          en: `/en/admin/products/${productId}`,
        },
        issues: [],
      };
      findingsByProduct.set(productId, row);
    }
    row.issues.push({ code, severity, ...details });
  }

  for (const product of products) {
    const { id } = product;
    const active = product.status === "active";
    for (const locale of ["he", "en"]) {
      const name = product[`name_${locale}`];
      if (!present(name)) flag(id, `missing_name_${locale}`, {}, "critical");
      else if (suspiciousName(name)) flag(id, `suspicious_name_${locale}`);
      for (const field of ["short_description", "description", "warranty"]) {
        if (!present(product[`${field}_${locale}`]))
          flag(id, `missing_${field}_${locale}`);
      }
    }
    if (!hasSpecifications(product.specifications))
      flag(id, "missing_specifications");

    const root = categoriesById.get(product.category_id);
    const child = categoriesById.get(product.subcategory_id);
    if ((active || product.category_id) && (!root || root.parent_id)) {
      flag(id, "invalid_root_category", {}, "critical");
    } else if (active && root && !root.is_active) {
      flag(id, "inactive_root_category");
    }
    if (
      product.subcategory_id &&
      (!root || !child || child.parent_id !== root.id)
    ) {
      flag(id, "subcategory_parent_mismatch", {}, "critical");
    } else if (active && child && !child.is_active) {
      flag(id, "inactive_subcategory");
    }

    const productImages = imagesByProduct.get(id) ?? [];
    if (!present(product.image_url) && productImages.length === 0)
      flag(id, "missing_image");
    if (
      present(product.image_url) &&
      !(await acceptedImage(product.image_url, projectHost))
    ) {
      flag(id, "invalid_primary_image");
    }
    for (const image of productImages) {
      const details = { imageId: image.id, variantId: image.variant_id };
      if (!(await acceptedImage(image.image_url, projectHost)))
        flag(id, "invalid_gallery_image", details);
      if (
        image.variant_id &&
        variantsById.get(image.variant_id)?.product_id !== id
      ) {
        flag(id, "image_variant_mismatch", details, "critical");
      }
      for (const locale of ["he", "en"]) {
        if (!present(image[`alt_${locale}`]))
          flag(id, `missing_alt_${locale}`, details);
      }
    }

    const productVariants = variantsByProduct.get(id) ?? [];
    const activeVariants = productVariants.filter((item) => item.is_active);
    if (active && activeVariants.length === 0)
      flag(id, "active_without_variant");
    if (activeVariants.filter((item) => item.is_default).length > 1) {
      flag(id, "multiple_active_default_variants");
    }
    if (
      active &&
      product.price == null &&
      !activeVariants.some((item) => item.price_override != null)
    ) {
      flag(id, "active_without_price", {}, "critical");
    }
    if (
      product.price != null &&
      (!Number.isFinite(product.price) || product.price < 0)
    ) {
      flag(id, "invalid_product_price", {}, "critical");
    }
    for (const variant of productVariants) {
      const details = { variantId: variant.id };
      if (!present(variant.sku)) flag(id, "missing_sku", details);
      if (!present(variant.barcode)) flag(id, "missing_barcode", details);
      if (!Number.isInteger(variant.stock_qty) || variant.stock_qty < 0) {
        flag(id, "invalid_variant_stock", details, "critical");
      }
      const [latestMovement] = variant.stock_movements ?? [];
      if (
        latestMovement &&
        latestMovement.resulting_qty !== variant.stock_qty
      ) {
        flag(id, "stock_ledger_drift", details, "critical");
      }
      if (
        variant.price_override != null &&
        (!Number.isFinite(variant.price_override) || variant.price_override < 0)
      ) {
        flag(id, "invalid_variant_price", details, "critical");
      } else if (
        active &&
        variant.is_active &&
        product.price == null &&
        variant.price_override == null
      ) {
        flag(id, "active_variant_without_price", details);
      }
    }
  }

  for (const field of ["sku", "barcode"]) {
    for (const group of groupBy(variants, (item) =>
      normalized(item[field]),
    ).values()) {
      if (group.length < 2) continue;
      for (const variant of group) {
        flag(variant.product_id, `duplicate_${field}`, {
          variantId: variant.id,
          relatedVariantIds: group
            .filter((item) => item !== variant)
            .map(({ id }) => id),
        });
      }
    }
  }
  const duplicateProducts = groupBy(
    products,
    ({ brand, model_number: model }) =>
      present(brand) && present(model)
        ? JSON.stringify([normalized(brand), normalized(model)])
        : "",
  );
  for (const group of duplicateProducts.values()) {
    if (group.length < 2) continue;
    for (const product of group) {
      flag(product.id, "possible_duplicate_brand_model", {
        relatedProductIds: group
          .filter((item) => item !== product)
          .map(({ id }) => id),
      });
    }
  }

  const affectedProducts = Array.from(findingsByProduct.values());
  const issueCounts = {};
  for (const { issues } of affectedProducts) {
    for (const { code } of issues)
      issueCounts[code] = (issueCounts[code] ?? 0) + 1;
  }
  return { productsReviewed: products.length, issueCounts, affectedProducts };
}

async function readPages(table, query) {
  const rows = [];
  for (let start = 0; ; start += PAGE_SIZE) {
    const { data, error } = await query()
      .order("id")
      .range(start, start + PAGE_SIZE - 1);
    if (error) throw new Error(`${table}: ${error.code ?? "unknown"}`);
    rows.push(...data);
    if (data.length < PAGE_SIZE) return rows;
  }
}

async function readDetails(client, projectHost) {
  const [products, variants, images, categories] = await Promise.all([
    readPages("products", () =>
      client
        .from("products")
        .select(
          "id, slug, status, name_he, name_en, brand, model_number, specifications, short_description_he, short_description_en, description_he, description_en, warranty_he, warranty_en, category_id, subcategory_id, price, image_url",
        ),
    ),
    readPages("product_variants", () =>
      client
        .from("product_variants")
        .select(
          "id, product_id, sku, barcode, is_active, is_default, stock_qty, price_override, stock_movements!stock_movements_variant_id_fkey(resulting_qty)",
        )
        .order("created_at", {
          referencedTable: "stock_movements",
          ascending: false,
        })
        .order("id", { referencedTable: "stock_movements", ascending: false })
        .limit(1, { referencedTable: "stock_movements" }),
    ),
    readPages("product_images", () =>
      client
        .from("product_images")
        .select("id, product_id, variant_id, image_url, alt_he, alt_en"),
    ),
    readPages("categories", () =>
      client.from("categories").select("id, parent_id, is_active"),
    ),
  ]);
  return catalogFindings(
    { products, variants, images, categories },
    projectHost,
  );
}

function criticalSummary(data) {
  return [
    data?.products?.missing_name_he,
    data?.products?.missing_name_en,
    data?.products?.active_without_price,
    data?.variants?.negative_stock,
    data?.variants?.stock_ledger_drift,
    data?.categories?.subcategory_parent_mismatch,
  ].some((value) => Number(value) > 0);
}

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) {
    console.error(
      "Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY (for example with --env-file=.env.local).",
    );
    return 2;
  }

  const client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const details = process.argv.includes("--details");
  const { data, error } = await client.rpc("catalog_quality_report");
  if (error && !(details && error.code === "PGRST202")) {
    console.error(`Catalog report failed: ${error.code ?? "unknown"}`);
    return 1;
  }

  let critical = criticalSummary(data);
  if (details) {
    const findings = await readDetails(client, new URL(url).hostname);
    console.log(
      JSON.stringify(
        { summaryAvailable: !error, summary: data, ...findings },
        null,
        2,
      ),
    );
    critical ||= findings.affectedProducts.some(({ issues }) =>
      issues.some(({ severity }) => severity === "critical"),
    );
  } else {
    console.log(JSON.stringify(data, null, 2));
  }
  return critical && process.argv.includes("--fail-on-findings") ? 1 : 0;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  try {
    process.exitCode = await main();
  } catch (error) {
    console.error(`Catalog report failed: ${error.message}`);
    process.exitCode = 1;
  }
}
