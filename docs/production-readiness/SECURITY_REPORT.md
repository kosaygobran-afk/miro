# Security report

## Management requests

Management GET and HEAD accept an absent `Origin` when the request has no cross-origin signal. Every request with an explicit origin must match the browser Host and scheme exactly. `Sec-Fetch-Site: same-site` and `cross-site` are denied since sibling origins are outside the management boundary. Other Fetch Metadata fields describe the request's destination or mode. The source check works for normal API fetches, direct navigation and document preview links. [W3C Fetch Metadata](https://www.w3.org/TR/fetch-metadata/)

The origin check uses the public Host and HTTPS for hosted requests. Loopback supports HTTP and allows HTTPS when the browser supplies same-origin Fetch Metadata. The normalized request URL can rule out HTTP for loopback. The hostname and HTTPS allowance are independent of client-supplied forwarding headers. The supported Vercel ingress reports the same public host in `Host` and `X-Forwarded-Host`. A future ingress that terminates TLS differently needs a reviewed scheme and Host contract. [Vercel request headers](https://vercel.com/docs/headers/request-headers)

POST, PUT, PATCH and DELETE require a matching explicit origin. Active status and capability remain server-verified before protected data access. Management and commerce API responses remain private with `Cache-Control: private, no-store`. No CORS permission is granted to other origins.

## Actors and data

| Actor                | Account data and pricing                                                                | Management                                                                                      |
| -------------------- | --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Guest                | Browser-owned selections, public prices, public enquiries and approved request checkout | Denied                                                                                          |
| Customer             | Own permitted data, standard customer catalog price                                     | Denied                                                                                          |
| Worker               | Same customer capabilities with eligible fixed role prices                              | Denied                                                                                          |
| Admin                | Authorized management data by capability                                                | User directory read access, assigned catalog, inventory, requests, POS and finance capabilities |
| CEO                  | Authorized management data by capability                                                | Role and account administration, pricing and sensitive settings                                 |
| Suspended or blocked | Public storefront, private account reads in the new migration denied                    | Denied                                                                                          |

The database keeps profiles and role identity readable for the actor's login/status check. Orders, order items, invoices, requests and saves add active-account restrictions, and internal audit reads require active management. Variant-specific approved prices still take precedence over role overrides. A page read carries guest pricing in Product JSON-LD even if its signed-in UI shows a different price. [Account privacy migration](../../supabase/migrations/20261204010000_account_status_privacy.sql)

## Trusted ingress and rate limits

The shared client-IP helper now trusts only a syntactically valid `x-vercel-forwarded-for` address when the process has `VERCEL=1`. It ignores `x-forwarded-for` and `x-real-ip` in local/self-hosted mode and returns `unknown` when the trusted Vercel value is missing or malformed. Authenticated management routes and authenticated commerce actor checks use per-actor limiter keys, avoiding shared-NAT contention for those requests. Guest checkout/enquiry and anonymous analytics retain operation-specific IP/session limits. Limiter storage errors continue to fail closed for management/commerce and fail open for noncritical analytics as before.

Unit coverage verifies valid/malformed/missing/forged headers, actor isolation behind the same unknown IP, rate-limit storage errors, and authorization ordering. This does not establish a trusted client-IP contract for a future self-hosted proxy; anonymous requests there share the `unknown` bucket and require a reviewed ingress adapter or edge limiter before public exposure. The existing SQL limiter performs opportunistic pruning; production retention/volume still needs monitoring. IP-based records are operational data and remain subject to the privacy/retention review.

The `check_rate_limit(text, integer, interval)` RPC is an internal server
primitive. Migration `20261205020000_service_only_rate_limiter.sql` revokes
direct execution from `PUBLIC`, `anon`, and `authenticated`, retaining only
`service_role`. `supabase/tests/tax_requests.sql` verifies direct calls fail
under anonymous/authenticated roles and the service-role sliding window still
works. Enquiry and analytics handlers now call the limiter through their
private server client; the analytics route keeps event writes best-effort.
Apply this privilege change only after the matching application version is
serving, as documented in [database rollout](DATABASE_ROLLOUT.md).

Management multipart uploads for product media, category icons, website images,
and Store Design assets enforce declared and streamed byte limits before
parsing. The chunked-body regression confirms an oversized request is stopped
even without a trustworthy `Content-Length`; JSON category artwork is bounded
as well. Existing image type, pixel, animation and remote-image validation
remain in place. This is local source/test evidence only; hosted storage
policies, image-worker resource exhaustion, preserved-original EXIF handling,
and cross-account signed-link behavior still need owner-approved runtime
verification.

## Repository exposure and remaining review

- The two previously tracked `copilot-session-77797a8d-7f56-40f5-b44b-ccbbd23a20e6` exports included workstation paths and work notes. The local files are retained under ignore rules. The proposed source removes them from tracking. Repository history and any prior public copies remain in the owner's review scope.
- `scripts/scan-secrets.mjs` now screens tracked and pending non-ignored text files for private-key markers, provider token shapes, signed JWTs and credentialed PostgreSQL URLs. It skips binary files and allows specific synthetic values in their fixture paths. CI grants the checkout read-only repository access. The scan reports filenames and pattern categories without printing matched values. It is pattern-based and cannot prove the absence of every secret format or scan historical blobs; an identified exposed credential requires prompt revocation or rotation.
- Engineering still owns self-hosted ingress configuration, the complete service-role/RLS and storage-scope review, privileged session revocation checks and MFA readiness. The privacy owner owns IP retention review, hosted request permission review, historical repository exposure assessment and incident assessment. Prior permitted access is evidence about the policy. Access logs are required to determine whether a record was actually opened.

## Outbox operations and email transport

Queue health and terminal failures are readable only by active management; a CEO can requeue one quarantined job with a reason, and the database writes an audit event. The route requires a matching origin, applies the shared management rate limit and rejects non-quarantined rows. SQL tests verify permission boundaries for customers, admins, CEOs and suspended managers. They also verify lease expiration, recovery with a new token and quarantine after the last attempt.

The transactional email renderer is pure and escapes every interpolated value; the local transport is an in-memory mock, rejects invalid recipients and cannot load when `NODE_ENV=production`. No real SMTP connection, sender identity or inbox delivery exists in this pass. The user directory uses the caller’s authenticated database session and checks active management inside the SQL function. The page and API share it. It returns one ordered page and a filtered count, including when the requested page is empty. Name, phone and email search treat punctuation literally.

Password-recovery navigation uses a tab-scoped email address with a 30-minute prefill window. Successful login and choosing a different address clear the stored value. New resend requests put the address in the POST body. Recovery screens use private caching and a no-referrer policy. Earlier recovery URLs retain compatibility for open tabs. Supabase still handles recovery delivery and rate limiting.
