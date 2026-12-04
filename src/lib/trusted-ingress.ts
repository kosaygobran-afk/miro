import { isIP } from "node:net";

/** Use only the address asserted by the explicitly supported Vercel ingress. */
export function getTrustedClientIp(request: Pick<Request, "headers">): string {
  if (process.env.VERCEL !== "1") return "unknown";

  const forwarded = request.headers.get("x-vercel-forwarded-for");
  const candidate = forwarded?.split(",", 1)[0]?.trim();
  return candidate && isIP(candidate) ? candidate : "unknown";
}
