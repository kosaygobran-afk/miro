import assert from "node:assert/strict";
import test from "node:test";
import { catalogFindings } from "../../scripts/audit-catalog.mjs";

const projectHost = "fixture.supabase.co";
const goodProduct = {
  id: "good",
  slug: "camera",
  status: "active",
  name_he: "מצלמת אבטחה",
  name_en: "Outdoor camera",
  short_description_he: "מצלמה להתקנת חוץ",
  short_description_en: "An exterior camera",
  description_he: "מצלמת אבטחה להתקנה חיצונית",
  description_en: "Security camera for exterior use",
  warranty_he: "שנה",
  warranty_en: "One year",
  specifications: { Resolution: "4K" },
  category_id: "root",
  subcategory_id: "child",
  price: 100,
  image_url: "/images/catalog/bullet-02.svg",
};
const categories = [
  { id: "root", parent_id: null, is_active: true },
  { id: "child", parent_id: "root", is_active: true },
];
const goodVariant = {
  id: "variant",
  product_id: "good",
  sku: "CAM-101",
  barcode: "01234",
  is_active: true,
  is_default: true,
  stock_qty: 4,
  price_override: null,
  stock_movements: [{ resulting_qty: 4 }],
};

test("a complete product with a matching variant produces no findings", async () => {
  const report = await catalogFindings(
    {
      products: [goodProduct],
      variants: [goodVariant],
      categories,
      images: [
        {
          id: "image",
          product_id: "good",
          variant_id: "variant",
          image_url: `https://${projectHost}/storage/v1/object/public/product-media/camera.webp`,
          alt_he: "מצלמה",
          alt_en: "Exterior camera",
        },
      ],
    },
    projectHost,
  );
  assert.deepEqual(report, {
    productsReviewed: 1,
    issueCounts: {},
    affectedProducts: [],
  });
});

test("details identify both copies of exact records without publishing price, quantity or URL fields", async () => {
  const report = await catalogFindings(
    {
      products: [
        { ...goodProduct, brand: "Fixture", model_number: "Camera 1" },
        {
          ...goodProduct,
          id: "review",
          slug: "fixture",
          name_he: "",
          name_en: "TEST 123",
          brand: " FIXTURE ",
          model_number: "camera   1",
          warranty_he: null,
          description_en: " ",
          specifications: { Resolution: "" },
          category_id: "child",
          subcategory_id: "root",
          image_url: "/images/catalog/fixture-missing.svg",
          price: null,
        },
      ],
      variants: [
        goodVariant,
        {
          ...goodVariant,
          id: "review-variant",
          product_id: "review",
          sku: "cam-101",
          stock_qty: -7,
        },
      ],
      categories,
      images: [
        {
          id: "review-image",
          product_id: "review",
          variant_id: "variant",
          image_url: `https://${projectHost}/storage/v1/object/public/product-media/listing.html?private=123`,
          alt_en: "",
        },
      ],
    },
    projectHost,
  );
  const product = report.affectedProducts.find(({ id }) => id === "review");
  assert.equal(report.productsReviewed, 2);
  assert.equal(report.affectedProducts.length, 2);
  assert.deepEqual(product.editPaths, {
    he: "/he/admin/products/review",
    en: "/en/admin/products/review",
  });
  const issues = new Map(product.issues.map((item) => [item.code, item]));
  for (const code of [
    "missing_name_he",
    "suspicious_name_en",
    "missing_specifications",
    "missing_warranty_he",
    "missing_description_en",
    "duplicate_sku",
    "duplicate_barcode",
    "invalid_primary_image",
    "invalid_gallery_image",
    "image_variant_mismatch",
    "missing_alt_en",
    "invalid_root_category",
    "subcategory_parent_mismatch",
    "active_without_price",
    "invalid_variant_stock",
    "stock_ledger_drift",
    "possible_duplicate_brand_model",
  ])
    assert.ok(issues.has(code), code);
  assert.deepEqual(issues.get("duplicate_sku").relatedVariantIds, ["variant"]);
  assert.deepEqual(
    issues.get("possible_duplicate_brand_model").relatedProductIds,
    ["good"],
  );
  assert.equal(issues.get("invalid_gallery_image").imageId, "review-image");
  assert.equal(issues.get("stock_ledger_drift").variantId, "review-variant");
  assert.equal(issues.get("active_without_price").severity, "critical");
  assert.doesNotMatch(
    JSON.stringify(report),
    /price_override|stock_qty|private=123/,
  );
});
