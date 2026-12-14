import "server-only";

import { lookup } from "node:dns/promises";
import { request } from "node:https";
import type { IncomingMessage } from "node:http";
import { BlockList, isIP } from "node:net";
import { PRODUCT_MEDIA_MAX_BYTES } from "./image-safety";

const deniedV4 = new BlockList();
for (const [address, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 3],
] as const)
  deniedV4.addSubnet(address, prefix, "ipv4");
const globalV6 = new BlockList();
globalV6.addSubnet("2000::", 3, "ipv6");
const deniedV6 = new BlockList();
for (const [address, prefix] of [
  ["2001::", 23],
  ["2001:db8::", 32],
  ["2002::", 16],
  ["3fff::", 20],
] as const) {
  deniedV6.addSubnet(address, prefix, "ipv6");
}

export function isPublicImageAddress(address: string) {
  const family = isIP(address);
  if (family === 4) return !deniedV4.check(address, "ipv4");
  // Excludes loopback, ULA, link-local, mapped IPv4 and translation ranges.
  return (
    family === 6 &&
    globalV6.check(address, "ipv6") &&
    !deniedV6.check(address, "ipv6")
  );
}

async function requestPublicImage<T>(
  url: URL,
  signal: AbortSignal,
  read: (
    response: IncomingMessage,
    resolve: (result: T) => void,
    reject: (error: Error) => void,
  ) => void,
  headers: Record<string, string> = {
    Accept: "image/*",
    "Accept-Encoding": "identity",
  },
): Promise<T> {
  if (url.protocol !== "https:" || url.username || url.password || url.port) {
    throw new Error(
      "Use a public HTTPS image URL without credentials or a custom port",
    );
  }

  const host = url.hostname.replace(/^\[|\]$/g, "");
  signal.throwIfAborted();
  let onAbort: () => void = () => {};
  const addresses = await Promise.race([
    lookup(host, { all: true, verbatim: true }),
    new Promise<never>((_, reject) => {
      onAbort = () => reject(new Error("Image download timed out"));
      signal.addEventListener("abort", onAbort, { once: true });
    }),
  ]).finally(() => signal.removeEventListener("abort", onAbort));
  if (
    !addresses.length ||
    addresses.some(({ address }) => !isPublicImageAddress(address))
  ) {
    throw new Error("Image URL must resolve only to public internet addresses");
  }

  const pinned = addresses[0];
  return new Promise<T>((resolve, reject) => {
    const req = request(
      url,
      {
        agent: false,
        family: pinned.family,
        signal,
        headers,
        lookup: (_host, _options, callback) =>
          callback(null, pinned.address, pinned.family),
      },
      (response) => read(response, resolve, reject),
    );
    req.on("error", reject);
    req.end();
  });
}

const redirectStatuses = [301, 302, 303, 307, 308];

export async function probePublicProductImage(input: string): Promise<{
  status: number;
  image: boolean;
} | null> {
  const signal = AbortSignal.timeout(5_000);
  try {
    let url = new URL(input);
    for (let redirects = 0; redirects <= 3; redirects++) {
      const result = await requestPublicImage<
        { status: number; image: boolean } | URL
      >(
        url,
        signal,
        (response, resolve, reject) => {
          const status = response.statusCode ?? 500;
          if (redirectStatuses.includes(status) && response.headers.location) {
            response.destroy();
            try {
              resolve(new URL(response.headers.location, url));
            } catch {
              reject(new Error("Invalid image redirect"));
            }
            return;
          }
          if (
            status !== 200 ||
            !response.headers["content-type"]
              ?.toLowerCase()
              .startsWith("image/")
          ) {
            resolve({ status, image: false });
            response.destroy();
            return;
          }
          response.once("data", () => {
            resolve({ status, image: true });
            response.destroy();
          });
          response.once("end", () => resolve({ status, image: false }));
          response.once("error", reject);
        },
        // Match the installed Next image optimizer's public HTTPS request.
        {
          accept: "*/*",
          "accept-language": "*",
          "sec-fetch-mode": "cors",
          "user-agent": "node",
          "accept-encoding": "br, gzip, deflate",
        },
      );
      if (!(result instanceof URL)) return result;
      url = result;
    }
  } catch {
    // A probe reports a closed outcome and no upstream response body.
  }
  return null;
}

export async function downloadProductImage(input: string): Promise<Buffer> {
  const signal = AbortSignal.timeout(15000);
  let url = new URL(input);
  for (let redirects = 0; redirects <= 3; redirects++) {
    const result = await requestPublicImage<Buffer | URL>(
      url,
      signal,
      (response, resolve, reject) => {
        const status = response.statusCode ?? 500;
        if (redirectStatuses.includes(status) && response.headers.location) {
          response.destroy();
          try {
            resolve(new URL(response.headers.location, url));
          } catch {
            reject(new Error("Invalid image redirect"));
          }
          return;
        }
        if (
          status !== 200 ||
          !response.headers["content-type"]
            ?.toLowerCase()
            .startsWith("image/") ||
          Number(response.headers["content-length"] ?? 0) >
            PRODUCT_MEDIA_MAX_BYTES
        ) {
          response.destroy();
          reject(new Error("URL must return an image of at most 5 MB"));
          return;
        }
        let size = 0;
        const chunks: Buffer[] = [];
        response.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > PRODUCT_MEDIA_MAX_BYTES)
            response.destroy(new Error("Image exceeds 5 MB"));
          else chunks.push(chunk);
        });
        response.on("end", () => resolve(Buffer.concat(chunks)));
        response.on("error", reject);
        response.on("aborted", () =>
          reject(new Error("Image download interrupted")),
        );
      },
    );
    if (Buffer.isBuffer(result)) return result;
    url = result;
  }
  throw new Error("Too many image redirects");
}
