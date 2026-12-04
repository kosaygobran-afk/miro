function checkOrigin(request: Request, allowMissingOrigin: boolean) {
  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite === "cross-site" || fetchSite === "same-site") return false;

  const origin = request.headers.get("origin");
  if (origin === null) return allowMissingOrigin;

  const host = request.headers.get("host");
  if (!host || /[\s,/\\?#@]/.test(host)) return false;

  try {
    // Vercel serves HTTPS and preserves the public Host. Next can derive
    // request.url from forwarded headers, so use the supported ingress
    // schemes explicitly. A browser can also attest to local HTTPS.
    const httpsOrigin = new URL(`https://${host}`);
    const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(
      httpsOrigin.hostname,
    );
    if (origin === httpsOrigin.origin)
      return !loopback || fetchSite === "same-origin";
    return (
      loopback &&
      new URL(request.url).protocol === "http:" &&
      origin === new URL(`http://${host}`).origin
    );
  } catch {
    return false;
  }
}

/** Require an explicit same-origin request for protected mutations. */
export function hasSameOrigin(request: Request) {
  return checkOrigin(request, false);
}

/** Same-origin browser GET and HEAD often omit Origin. */
export function hasAllowedManagementOrigin(request: Request) {
  return checkOrigin(
    request,
    request.method === "GET" || request.method === "HEAD",
  );
}
