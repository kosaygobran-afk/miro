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

## Repository exposure and open work

- The two previously tracked `copilot-session-77797a8d-7f56-40f5-b44b-ccbbd23a20e6` exports included workstation paths and work notes. The local files are retained under ignore rules. The proposed source removes them from tracking. Repository history and any prior public copies remain in the owner's review scope.
- A redacted scan tested recognizable tokens, private-key markers, role JWTs and authenticated database URLs across 1,019 tracked text files. No matches met those credential patterns. It did not scan every historical blob or establish the absence of all sensitive data. The owner should decide whether public source and historic artifacts are intended. An identified exposed credential requires prompt revocation or rotation.
- Engineering still owns rate-limit ingress validation, remaining storage scopes and upload review, privileged session revocation checks and MFA readiness. The privacy owner owns the hosted request permission review and incident assessment. Prior permitted access is evidence about the policy. Access logs are required to determine whether a record was actually opened.
