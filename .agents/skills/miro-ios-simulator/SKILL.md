---
name: miro-ios-simulator
description: Test MIRO on Apple's iPhone or iPad Simulator when investigating mobile Safari, touch, RTL or LTR, keyboard, or responsive layout behavior.
---

# Test MIRO in iOS Safari

Run commands from the repository root. Read [the simulator runbook](../../../docs/tooling/IOS_SIMULATOR.md) for setup, diagnostics and Apple tools.

1. Run `npm run simulator -- list`. Reuse the sole booted simulator or select an available iPhone with `npm run simulator -- boot <UDID>`. Run `npm run simulator -- smoke` to diagnose simulator input or loopback problems.
2. Run `npm run simulator -- serve` in a separate terminal. It snapshots the current working files, reuses installed dependencies, and starts Next.js and a synthetic, loopback-only catalog. It excludes repository environment files and production credentials. Restart this command after editing source. Run `npm run simulator -- storefront` to check the bilingual journey, or open a specific page with `npm run simulator -- open /he` and the corresponding route.
3. Use `ui_view` to inspect the full simulator screen. Use `ui_tap`, `ui_swipe` and `ui_type` for native input and verify the resulting state. Use Safari’s guest accessibility tree when selecting controls:

   ```sh
   idb ui describe-all --udid "$MIRO_SIM_UDID" --json --api axbridge
   ```

   Set `MIRO_SIM_UDID` to the selected booted device. Use accessibility frames in logical screen points and confirm the target is visible. Raw PNGs are usually larger than the touch coordinate space. Tap the actual input before typing. If MCP paste stalls, set the Hebrew field value with IDB's guest bridge as shown in the runbook. Verify that the page handles the value. To test keyboard behavior, tap the actual software keys and check the result.

4. Reproduce from a known route, theme and orientation. Check viewport overflow, clipped or overlapping UI, RTL and LTR alignment, swipes, and the active field with the software keyboard open. Use `idb rotation LANDSCAPE_LEFT --udid "$MIRO_SIM_UDID"` and restore `PORTRAIT`. Run `npm run --silent simulator -- inspect /he` for DOM and viewport measurements in a separate Safari WebDriver session. Use the Web Inspector route in the runbook for live console and network details. Keep engine and device claims tied to the tools used.
5. Save before/after screenshots with `npm run simulator -- screenshot name.png` and inspect them using the local image tool. Include routes, locale, theme, orientation, actions and observed outcomes in the report. Keep evidence under ignored `test-results/ios-simulator/`. Use synthetic values and avoid real enquiries, transactions, hosted databases and deployments.
6. Stop the fixture process when finished. Run `npm run simulator -- shutdown` if you booted the device for the task. Preserve a simulator or server that the user was already using.
