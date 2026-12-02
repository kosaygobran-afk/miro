import legacyPaths from "./legacy-product-image-paths.json";

const legacyImagePaths = new Set(
  legacyPaths.map(({ hostname, pathname }) => hostname + pathname),
);
const DEFAULT_SUPABASE_HOST = "ffzemicpwwxmxptuwevo.supabase.co";
const PRODUCT_MEDIA_PATH = "/storage/v1/object/public/product-media/";

export function isAllowedProductImageSource(
  source: string | null | undefined,
): source is string {
  if (!source) return false;
  if (
    source.startsWith("/") &&
    !source.startsWith("//") &&
    !source.includes("\\")
  ) {
    return true;
  }

  try {
    const url = new URL(source);
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseHost = supabaseUrl
      ? new URL(supabaseUrl).hostname
      : DEFAULT_SUPABASE_HOST;
    return (
      url.protocol === "https:" &&
      url.port === "" &&
      !url.username &&
      !url.password &&
      ((url.hostname === supabaseHost &&
        url.pathname.startsWith(PRODUCT_MEDIA_PATH)) ||
        legacyImagePaths.has(url.hostname + url.pathname))
    );
  } catch {
    return false;
  }
}
