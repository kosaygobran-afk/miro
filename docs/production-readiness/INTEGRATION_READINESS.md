# Integration readiness

## Payment and fiscal gates

The storefront supports requests and staff review. The runtime exposes a payment gateway interface and currently loads PayPlus as its configured adapter. The final provider and merchant account remain owner decisions. Production collection also requires explicit public checkout and gateway settings, production approval, and a completed fiscal document process. The current production runtime stops at the document-process gate. Worker checkout remains request-only. [Commerce implementation](../commerce/IMPLEMENTATION_STATUS.md)

Before selecting a provider, confirm ILS, the required payment methods, installments, hosted checkout, signature verification, authoritative status, cancellation, partial refunds, idempotency and settlement export. Obtain a written definition if the business needs a no-obligo product. Use the selected provider's supported capabilities in the CEO Integrations screen. Sandbox configuration must be distinct from a recorded sandbox verification. Store credentials in the server environment described in the integration configuration reference. [Provider requirements](../commerce/PROVIDERS_AND_ISRAEL.md) · [Environment reference](../commerce/integration.env.example)

Accounting owns the printable business identity, numbering and retention procedures, signing and allocation requirements, approved document types, and correction/reissue acceptance. Draft templates and private previews support rehearsal. [Document layouts](../commerce/DOCUMENT_LAYOUTS.md)

## Scheduler preparation

`vercel.json` schedules `/api/commerce/jobs` once daily. The current route expires eligible intents and claims one outbox job with a 120-second lease. The cron and external-runner secrets retain their existing scope. The documented future five-minute schedule is an infrastructure change gated on owner approval.

Engineering needs bounded work per invocation, a time budget that leaves room to finish a lease, concurrency checks, queue-age and failed-job reporting, and a manual path for terminal failures. Reconciliation must use verified provider status for unknown outcomes. Include local mock cases for successful batches, duplicate delivery, worker interruption, lease recovery, temporary failure, terminal failure and timeout. [Operations](../OPERATIONS.md#temporary-daily-commerce-scheduler--2026-10-21)

## Bilingual email drafts

Use plain-text and HTML variants with the locale's direction. Allowlist HTTPS destination origins and escape translated values. Render names, links and references using the application's verified values. Use synthetic inboxes until the owner approves the SMTP provider, sender and DNS checks for SPF, DKIM and DMARC. QA owns real inbox delivery, redirect allowlists, token reuse and expiry checks.

| Message                | English draft                                                                                                                                   | Hebrew draft                                                                                                                                  |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Registration           | **Confirm your MIRO account.** Open `{{confirmation_link}}` to verify your email address and finish creating your account.                      | **אימות חשבון MIRO.** יש לפתוח את `{{confirmation_link}}` כדי לאמת את כתובת הדוא״ל ולהשלים את ההרשמה.                                         |
| Password reset         | **Reset your MIRO password.** Open `{{reset_link}}` to choose a new password. If you did not request a reset, you can ignore this email.        | **איפוס סיסמה לחשבון MIRO.** יש לפתוח את `{{reset_link}}` כדי לבחור סיסמה חדשה. אם לא ביקשת לאפס סיסמה, אפשר להתעלם מההודעה.                  |
| Checkout request       | **We received your request `{{reference}}`.** Our team will confirm availability, price and fulfillment. No payment was collected.              | **קיבלנו את בקשתך `{{reference}}`.** הצוות יאשר את הזמינות, את המחיר ואת פרטי האיסוף או המשלוח. לא נגבה תשלום.                                |
| Request update         | **An update to request `{{reference}}`.** The status is now `{{public_status}}`. Open `{{account_link}}` to see your request or reply for help. | **עדכון לבקשה `{{reference}}`.** סטטוס הבקשה כעת הוא `{{public_status}}`. אפשר לצפות בבקשה דרך `{{account_link}}` או להשיב להודעה לקבלת עזרה. |
| Customer support reply | **Reply about your MIRO enquiry `{{reference}}`.** `{{public_reply}}` You can reply to this email with any follow-up.                           | **מענה לפנייה שלך ל-MIRO `{{reference}}`.** `{{public_reply}}` אפשר להשיב להודעה אם יש שאלות נוספות.                                          |

Use the account link for attached requests with verified ownership. For an unattached guest request, offer a reply channel and use the public reference. Keep staff notes and other customers' contact details out of email render data.
