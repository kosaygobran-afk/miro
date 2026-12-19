import { z } from "zod";

const id = z.string().uuid();
const scheduled = z.object({
  product_id: id,
  scheduled_from: z.iso.datetime({ offset: true }).nullable().optional(),
  scheduled_until: z.iso.datetime({ offset: true }).nullable().optional(),
});

function validWindow(data: Partial<z.infer<typeof scheduled>>) {
  return (
    !data.scheduled_from ||
    !data.scheduled_until ||
    Date.parse(data.scheduled_from) < Date.parse(data.scheduled_until)
  );
}
const windowError = "Scheduled end must be later than scheduled start";

// Apply creation defaults and cross-field checks after deriving the PATCH
// shape. Zod 4 rejects partial() on refined schemas and fills omitted defaults.
function hasChanges(data: { id: string }) {
  return Object.keys(data).length > 1;
}

export const railMove = z
  .object({
    order: z.array(id).min(2).max(1000),
    first: z.int32().nonnegative(),
  })
  .strict()
  .refine(
    ({ order, first }) =>
      first + 1 < order.length && new Set(order).size === order.length,
  );

const rail = scheduled.extend({
  sort_order: z.number().int(),
  is_active: z.boolean(),
});
export const railItemSchema = rail
  .extend({
    id: id.optional(),
    sort_order: rail.shape.sort_order.default(0),
    is_active: rail.shape.is_active.default(true),
  })
  .refine(validWindow, windowError);

export const railItemPatch = rail
  .partial()
  .extend({ id })
  .refine(hasChanges)
  .refine(validWindow, windowError);

const productBadge = scheduled.extend({
  badge_type_id: id,
  priority: z.number().int(),
});
export const productBadgeSchema = productBadge
  .extend({
    id: id.optional(),
    priority: productBadge.shape.priority.default(0),
  })
  .refine(validWindow, windowError);

export const productBadgePatch = productBadge
  .partial()
  .extend({ id })
  .refine(hasChanges)
  .refine(validWindow, windowError);

const promotion = scheduled.extend({
  promotion_type: z.enum(["percent", "fixed"]),
  value: z.number().positive(),
  compare_at_price: z.number().positive().nullable().optional(),
  is_active: z.boolean(),
});

function validDiscount(data: Partial<z.infer<typeof promotion>>) {
  if (data.value === undefined) return true;
  if (data.promotion_type === "percent") return data.value <= 95;
  return (
    data.promotion_type !== "fixed" ||
    data.compare_at_price == null ||
    data.compare_at_price > data.value
  );
}

export const promotionSchema = promotion
  .extend({
    id: id.optional(),
    is_active: promotion.shape.is_active.default(true),
  })
  .refine(validWindow, windowError)
  .refine(validDiscount, "Invalid promotion amount");

export const promotionPatch = promotion
  .partial()
  .extend({ id })
  .refine(hasChanges)
  .refine(validWindow, windowError)
  .refine(validDiscount, "Invalid promotion amount");

const badgeType = z.object({
  key: z
    .string()
    .min(1)
    .max(50)
    .regex(/^[a-z_]+$/),
  label_he: z.string().min(1).max(40),
  label_en: z.string().min(1).max(40),
  shape: z.enum(["tag", "burst", "ticket", "ribbon", "hex"]),
  tone: z.enum(["sale", "best", "new", "hot", "limited"]),
  icon_name: z
    .string()
    .regex(/^[a-z_-]+$/)
    .nullable()
    .optional(),
  sort_order: z.number().int(),
  is_active: z.boolean(),
});

export const badgeTypeSchema = badgeType.extend({
  id: id.optional(),
  shape: badgeType.shape.shape.default("tag"),
  tone: badgeType.shape.tone.default("sale"),
  sort_order: badgeType.shape.sort_order.default(0),
  is_active: badgeType.shape.is_active.default(true),
});
export const badgeTypePatch = badgeType
  .partial()
  .extend({ id })
  .refine(hasChanges);
