# MIRO on iOS Simulator

## Run from VS Code

```sh
npm run simulator -- doctor
npm run simulator -- list
npm run simulator -- boot                    # Reuse the active phone, or boot an available iPhone
npm run simulator -- show                    # Device Hub on Xcode 27, Simulator on earlier Xcode
npm run simulator -- smoke                   # Native Safari gestures with checked results
npm run simulator -- serve                   # Leave this running in its own terminal
```

In another terminal:

```sh
npm run simulator -- storefront
npm run simulator -- open /he
npm run simulator -- open /en/store/cameras
npm run simulator -- open /he/store/cameras/fixture-camera
npm run simulator -- screenshot product-he.png
npm run --silent simulator -- inspect /he/store/cameras/fixture-camera
```

Use `boot <UDID>` or set `MIRO_SIM_UDID` to choose a specific simulator. The commands avoid starting a second device. Screenshots and smoke evidence go under ignored `test-results/ios-simulator/`. The smoke command verifies a native button tap, text entry, swipes in both directions and a link click using observed Safari state. It saves the accessibility tree, four screenshots and the checked results.

`storefront` verifies the synthetic English and Hebrew journeys in one Safari WebDriver session on the selected simulator. It checks page direction and viewport overflow, cycles all three themes, opens the navigation, searches the catalog by SKU and Hebrew name, follows the localized results, verifies the loaded product image, and follows the category and subcategory links. It writes measurements and screenshots to a fresh `test-results/ios-simulator/storefront-*/` directory. Run it in portrait and repeat in landscape for orientation coverage. The journey activates controls and enters search text through the DOM. Use `smoke` and the simulator input tools for gestures and software-keyboard checks.

`serve` copies the current app into a disposable directory, reuses installed Node dependencies and passes only a small set of inherited environment variables. The read-only synthetic backend serves anonymous catalog data, including `SIM-CAM`, `SIM-READER` and a camera subcategory. Both listeners bind to `127.0.0.1`. Next may fetch MIRO's public Heebo font during compilation, as in ordinary development. Restart `serve` after source edits so the snapshot includes them. Use `MIRO_SIM_PORT` to change port 3210. For an existing trusted local HTTPS fixture, set `MIRO_SIM_ORIGIN=https://localhost:<port>` before `open`. Keep the certificate checks and application security settings enabled.

For the browser rail regressions, use the disposable camera detail page for the related-products case and give Playwright its own output directory. Playwright clears its output directory at startup, and the default `test-results` directory also holds the running simulator snapshot.

`MIRO_SIM_SCENARIO=sale-sticker npm run simulator -- serve` puts the sale tag on both camera cards. Open `/en/store/cameras` and `/he/store/cameras`. One camera also has a Collection label. Check both labels fit on separate lines when narrow and share a row when wide. The sale tag alone should stay clear of the photo. This fixture changes no prices.

`MIRO_SIM_SCENARIO=stickers npm run simulator -- serve` assigns the five sticker presets to synthetic cameras. Check both languages for centered labels, white icons, distinct colors and clear space above each photo.

`MIRO_SIM_SCENARIO=rail-overflow npm run simulator -- serve` adds six related cameras and extra category labels to the disposable catalog. Use it when testing finite product and category rails at their normal width. Run tests that expect the standard three-product fixture against the default scenario.

Use `MIRO_SIM_SCENARIO=large-catalog npm run simulator -- serve` for `tests/catalog-load-more.spec.ts` and `tests/category-headline-rails.spec.ts`. The 51 synthetic products and extra category labels allow several 12-item batches and overflowing desktop navigation.

```sh
PLAYWRIGHT_REUSE=1 PLAYWRIGHT_BASE_URL=http://127.0.0.1:3210 \
  PRODUCT_RAIL_DETAIL_PATH=/en/store/cameras/fixture-camera \
  npx playwright test tests/product-rail-loop.spec.ts tests/product-card-sections.spec.ts \
  --workers=1 --output=test-results/playwright-rail-fixture
```

Close Safari WebDriver before sending IDB gestures. Open the test URL again in ordinary Safari and read fresh accessibility frames after scrolling or changing orientation. For a product tap, choose a visible point inside the media link’s accessibility frame. For a long press, check that the preview’s Close button appears and that Safari’s native image menu stays closed.

Stop `serve` with Ctrl-C. Run `npm run simulator -- shutdown` when the selected device can be stopped. For recordings, run `xcrun simctl io "$MIRO_SIM_UDID" recordVideo --codec=h264 test-results/ios-simulator/session.mov` and stop that process with Ctrl-C. For a short log sample, run `xcrun simctl spawn "$MIRO_SIM_UDID" log show --last 1m --predicate 'process == "MobileSafari"'`. Keep evidence local and use synthetic inputs.

## Codex MCP

Use Xcode with an installed runtime, Node 20+, and the Homebrew IDB companion with the isolated `fb-idb` client. If tools are missing, follow the upstream installation guide. Review the package version before changing the pin. Reuse the current install when it passes the smoke test. [iOS Simulator MCP troubleshooting](https://github.com/joshuayoes/ios-simulator-mcp/blob/main/TROUBLESHOOTING.md)

On a compatible Mac that has no registration, run these commands from the same VS Code terminal. The local paths below are resolved on that Mac.

```sh
npm exec --yes --package=ios-simulator-mcp@2.2.1 -- node --version
codex mcp add ios-simulator \
  --env "IOS_SIMULATOR_MCP_IDB_PATH=$(command -v idb)" \
  --env "PATH=$(dirname "$(command -v node)"):$(dirname "$(command -v idb_companion)"):$PATH" \
  -- "$(command -v npx)" --offline -y ios-simulator-mcp@2.2.1
codex mcp list
codex mcp get ios-simulator
```

The first command populates the npm cache. If the server exits without a handshake after an npm cache prune, rerun the first command. If Node or IDB moves, update the command or paths with the same pinned registration. Exit a running Codex CLI with `/exit` and run `codex resume --last` from the repository root to reload. Use `/mcp` and call `get_booted_sim_id` and `ui_view` to verify discovery and invocation. New sessions can select `$miro-ios-simulator` directly. [Codex MCP](https://learn.chatgpt.com/docs/extend/mcp?surface=cli)

If IDB reports a missing companion socket while the device is booted, start a local companion for the selected UDID and use the CLI’s explicit `--companion` socket option. Keep the companion running for the tool session and stop only the process you started. Safari WebDriver can verify storefront rendering independently of the IDB gesture connection.

Use `ui_view` for an inline screenshot. Use `ui_tap`, `ui_swipe` and `ui_type` for real iOS input. Safari content runs in a separate web process. If `ui_describe_all` or `ui_find_element` sees only browser chrome, run `idb ui describe-all --udid "$MIRO_SIM_UDID" --json --api axbridge`. Use these accessibility frames in points, check that they intersect the visible screen, and capture the result after the action. On Xcode 27, use the repository's `show` command in place of MCP's `open_simulator`, which looks for the older Simulator.app.

For a Hebrew search, focus the field and try MCP's paste method. If the simulator clipboard fails, use `idb ui set-value --udid "$MIRO_SIM_UDID" --api axbridge --value 'מצלמת בדיקה' X Y` with the current accessibility frame's center. Verify the search results before continuing. This sets the value through accessibility. Use a physical tap on the simulated keyboard's Search key to test keyboard submission. If Device Hub has captured the hardware keyboard, release capture or close Device Hub. On a fresh simulator, dismiss Apple's keyboard walkthrough before testing the keyplane.

## Browser debugging

`npm run --silent simulator -- inspect /he/store/cameras/fixture-camera` runs Apple's built-in WebDriver against the selected simulator and prints JSON with its device capabilities, viewport dimensions, document direction, image readiness and page timings. It opens and closes its own Safari automation session. Run it separately from a touch journey. [Apple’s Safari WebDriver documentation](https://developer.apple.com/documentation/webkit/about-webdriver-for-safari)

| Tool                    | Scope                                                                                                                                                                                                                                                                           |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `simctl` and Device Hub | Simulator lifecycle, Safari launch, URL opening, screenshots, video and device logs.                                                                                                                                                                                            |
| Simulator MCP and IDB   | Simulator screen, gestures, keyboard and accessibility. IDB's guest accessibility bridge can read web content.                                                                                                                                                                  |
| Safari Web Inspector    | Inside the actual iOS Safari tab, use Elements, Styles, Console, Network and Timelines for DOM, CSS, JavaScript, accessibility and performance. Evaluate viewport properties such as `innerWidth` and `visualViewport.width` in Console.                                        |
| Safari WebDriver        | Apple's local HTTP driver documents `platformName: "iOS"`, `safari:useSimulator: true` and `safari:deviceUDID` for remote simulator sessions. It uses a separate automation session. Check the detected device capabilities before treating a WebDriver result as iOS evidence. |
| Playwright WebKit       | Repeatable desktop WebKit runs and mobile viewport emulation. Use it for fast regression checks and verify device-specific behavior in iOS Safari.                                                                                                                              |

On macOS Safari, enable **Settings → Advanced → Show features for web developers** if the Develop menu is hidden. With the simulator booted and a local tab open, choose **Develop → [simulator] → [page]**. Apple enables Web Inspector in simulators by default. WebDriver has a separate remote-automation setting on the Mac and may require local authentication on a different machine. [Apple’s iOS inspection guide](https://developer.apple.com/documentation/safari-developer-tools/inspecting-ios) · [Apple’s WebDriver guide](https://developer.apple.com/documentation/safari-developer-tools/ios-enabling-webdriver)
