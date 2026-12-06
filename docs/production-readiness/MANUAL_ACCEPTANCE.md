# Manual acceptance

## Device and accessibility session

The December 4 iPhone 17 / iOS 26.2 simulator run covered read-only bilingual storefront navigation/search and auth/recovery basics. It did not cover the disposable guest/customer/worker checkout, management workspaces or POS flows below. No physical-device acceptance is claimed. Collect the device, OS version, browser, locale and build for each run. Use synthetic users and catalog fixtures.

| Surface                     | Verify in Hebrew and English                                                                                                                                                                  |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| iPhone and iPhone simulator | Safe areas in portrait and landscape, dynamic browser bars, software keyboard and autofill, pinch zoom, checkout recovery, store search and modal scroll                                      |
| Android                     | Chrome touch interactions, app and browser back, keyboard occlusion, checkout resume, slow network recovery and native fullscreen availability                                                |
| Tablet                      | Rotation and split-screen, shopping drawers, long management tables, purchase controls, external keyboard and POS overlay layout                                                              |
| Screen readers and keyboard | VoiceOver, TalkBack and a desktop screen reader. Follow skip links, category navigation, controls and focus return. Verify price and stock announcements, labels, errors and all three themes |
| Motion and rails            | Keyboard and touch in both reading directions, rail pause while interacting, resumed position, reduced motion and card activation                                                             |

## Hardware and external services

- POS QA verifies keyboard-wedge scanner input, printer settings and receipt output, cash drawer, viewport and native fullscreen behavior, focus restoration, offline recovery and correct tender records. [POS acceptance matrix](../commerce/POS_AND_ACCEPTANCE.md)
- Authentication QA verifies delivery to the approved inboxes, locale, expiry, replay, invalid tokens and password reset recovery. Email owners verify sender identity and deliverability.
- Provider QA runs a separately authorized sandbox with synthetic customers. Cover declines, cancellation, delayed status, duplicate notifications, partial refund and idempotent reconciliation.
- Release operations verifies approved commercial hosting, the customer domain, production-like schema and backups, queue alerts, protected response headers and recovery on the approved schedule.
- The catalog owner approves product photos and rights, descriptions, variant specifications, pricing, VAT and stock before public merchandising. The business and legal owners approve the public terms, privacy and accessibility content. Accounting approves fiscal operations separately.
