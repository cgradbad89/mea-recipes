# MEA Recipes UI and functionality audit, December 12, 2026

Investigation baseline: `674fafd`, production alias, read-only. Browser checks used an existing signed-in Chrome profile, Chrome Incognito and a signed-out in-app browser. Desktop and phone captures used 1280 and 390 CSS pixels. Recipes, Add Recipe, detail and Cooking Mode also used 320 and 768. Screenshots remain outside the repository. Timings are individual wall-clock samples including browser navigation and automation overhead. They are not page-load percentiles.

## Browser observations

| Step | Surface | Observation |
|---|---|---|
| 1 | Recipes | The catalog rendered 293 articles at once. Search, scopes and filters have accessible labels. A distinct loading message precedes the cards. The list includes long titles and category emoji for missing images. |
| 2 | Add Recipe | Focus entered Close and Escape returned to the opener at all four widths. URL, Paste Text and Manual are exposed as tabs. The dialog uses the legacy dark palette. An anonymous first-time visitor sees an instruction to sign in again with the original account. |
| 3 | Recipe detail | The long sweet-potato-fries title wraps. Ingredients and Instructions have jump links. Loading has a named status. |
| 4 | Cooking Mode | The public fries recipe has 10 steps. Step 8 mentions mayonnaise, Sriracha, garlic and lemon juice, yet has no ingredients disclosure. The browser does not identify which mapping source produced this result. |
| 5 | Plan | The signed-in week displays its meals, day-specific Add meal links and an enabled This week control on the current week. Signed-out Plan provides two sign-in methods. |
| 6 | Grocery | Signed-in navigation to first heading and populated list took 898 ms. A second sample took 732 ms after navigation returned. The signed-out gate took 167 ms. List rendering waits for the first owner-scoped snapshot. Network latency attribution beyond this boundary is unverified. |
| 7 | Queue | The desktop bookmark setup is shown on phones. Instructions omit manual entry. Signed-out users see a message without an inline login action. Signed-in heading appeared in 263 ms. |
| 8 | Discover | Signed-out gate differs from Plan. Signed-in heading appeared in 324 ms. Generation, saving and suggestions were left untriggered. |
| 9 | Favorites | A second navigation destination and separate auth form duplicate a collection scope already available on Recipes. |
| 10 | History | Signed-in heading and recent weeks appeared in 803 ms. Recent weeks omit dates outside the latest 12 active weeks. |
| 11 | Insights | Signed-in charts and headings appeared in 918 ms. The total duplicates History and month labels use UTC parsing. |
| 12 | Nutrition | Today has a separate sign-in message and a stale-sync banner based on a two-day lookback. The first heading alone is insufficient to establish data readiness. |
| 13 | Mapping Review | Admin route eventually returned 55 recipe links. The heading appears before the results. Anonymous users see an admin-only message. |
| 14 | Account/navigation | The desktop sidebar exposes account actions directly. Mobile More includes Mapping Review as a primary destination for an admin. Desktop link names were exposed at full width. Verify the collapsed sidebar separately. |

Signed-in page samples had no measured document-level horizontal overflow at 390 or 1280. Loading and genuine data states were inspected as available. Production failure injection, provider actions, data changes, real-device assistive technology and exhaustive contrast and network checks: NOT VERIFIED. One Chrome console error, `RegisterClientLocalizationsError`, has no established attribution to application code. No errors were returned by the in-app console sample.

## Story reconciliation before changes

| ID | Baseline evidence | Disposition and planned work |
|---|---|---|
| M-1 | Four tracked debug logs, established by Git filenames only. | Reproduces. Remove tracked logs and ignore all logs. |
| CSV | app/insights/page.tsx:21 wraps raw cells in quotes. | Reproduces. Escape embedded quotes and neutralize spreadsheet prefixes. |
| M-10 | app/recipes/page.tsx:65 initializes destination once from window.location.search. | Reproduces in source. Follow client-side URL changes. |
| M-11 | app/nutrition/page.tsx:415, components/InsightsTab.tsx:631 and components/CalorieBalance.tsx:35 clamp eaten minus burned at zero. | Reproduces. Show gross intake and expenditure separately. |
| M-12 | app/nutrition/page.tsx:133 only requests recent log entries. | Reproduces. Fetch most recent MFP date with a bounded query; confirm its index before depending on it. |
| M-24 | tests/groceryUsuallyOnHandUI.test.tsx:267 and :306 cover both list modes. | Already implemented in app/grocery/page.tsx:230. Verify existing tests. |
| M-13 | app/api/cron/sync-nutrition/route.ts:318 keys writes by diary date and provider entry ID and replaces source-scoped prior rows. | Historical cause unverified. Build a read-only candidate detector with synthetic fixtures. Preserve legitimate repeat meals. |
| M-14 | app/history/page.tsx:62 updates the current streak after historical gaps; :184 filters unresolved catalog IDs while :197 counts all memberships. | Reproduces in code. Anchor current streak at local Monday and explain incomplete catalog matches. Exact June record unverified. |
| M-15 | app/insights/page.tsx:97 parses YYYY-MM-01 as UTC. | Reproduces west of UTC. Use local calendar labels. |
| M-22 | app/plan/page.tsx:1161, app/insights/page.tsx:180, components/InsightsTab.tsx:257, components/Navigation.tsx:84. | Reproduces for jump, duplicate total and YTD denominator. Test collapsed navigation names. |
| M-2 | components/AddRecipeModal.tsx:67/:100 leaves import failures on the URL tab. | Reproduces in code. Offer existing paste panel and retain both drafts. |
| M-18 | app/globals.css:242 and :480 exclude fixed dialogs from the warm palette. | Reproduces visually. Scope warm tokens to the dialog including nested controls. |
| M-20 | app/queue/page.tsx:218 and :239 name an emoji bookmark and refer to the URL bar. | Copy reproduces. Use a text-only bookmark name and describe computer setup. |
| M-3 | app/recipes/page.tsx:297 maps every filtered match. | Reproduces. Render results in batches after full filtering and sorting and restore the previous list on Back. |
| M-4 | app/grocery/page.tsx and app/plan/page.tsx use different anonymous gates. | Reproduces. Share a sign-in prompt on gated pages. |
| M-5 | components/RecipeCard.tsx:222–228 uses category-specific placeholders, omits missing time and displays raw titles. | Reproduces. Normalize card presentation only. |
| M-6 | lib/utils.ts:2 removes accented characters as separators. | Reproduces. Normalize new titles before slugification. |
| M-7 | components/AppDataProvider.tsx:195 and :282 implement browser-local collections. | Storage exists; copy implies an account is required. Label anonymous collections. |
| M-21 | app/favorites/page.tsx and components/Navigation.tsx:16 duplicate Recipes collection scope. | Reproduces. Keep a redirect for existing URLs. |
| M-8 | lib/firebase.ts:15 uses the default Firestore instance and lib/AuthContext.tsx calls SDK sign-out only. | Persistent cache absent. Require verified cross-tab and account isolation. |
| M-16 | lib/cookingModeMappingReviewQueue.ts:55 and :95 read the full header collection group and resolve every recipe. | Reproduces. Page expensive reads and relocate the admin link. |
| M-17 | components/CookingMode.tsx:188 and lib/cookingStepMapping.ts:1351 prefer a valid persisted mapping. | Symptoms observed on the fries recipe; source attribution required before modifying fallback. |
| M-19 | app/grocery/page.tsx:185 subscribes to items; components/AppDataProvider.tsx:100 also starts a full catalog read on direct entry. app/grocery/page.tsx:887 has an empty state without a Plan link. | Measure first snapshot, reduce competing work where substantiated and link to Plan. |
| M-23 | lib/bookmarklet.ts:109 excludes comments from Cook Notes; lib/queue.ts:120 has an existing private transaction boundary. | New feature. Capture bounded rendered plain text separately and keep it private through review and publication. |

## Older findings and additional findings

Owner-keyed favorite state in components/AppDataProvider.tsx:190 masks a previous user's set immediately. tests/favoritesAuthState.test.tsx covers identity changes. API input bounds and sanitized ingest failures have regression coverage in tests/aiIngestRoute.test.ts; production AI was not invoked. Transactional queue publication and per-owner retry handling already exist in lib/queue.ts:99 and components/AppDataProvider.tsx:145. No rebuild of these systems is planned. The November accessibility work is documented in design-qa.md; the current modal focus round trip reproduced across four widths.

| ID | Page | Problem and evidence | Severity | Effort | Proposed change |
|---|---|---|---|---|---|
| N-1 | Add Recipe | First-time anonymous opening shows “Sign in again with the original account” before any draft or account exists. | Low | S | Distinguish anonymous entry from an interrupted authenticated draft. |
| N-2 | Shared sign-in banner | The live banner promises iPhone sync although the PRD describes the native client as deprecated. | Low | S | Describe supported web/device behavior. |

The owner delegated the selection. Both copy fixes were selected.

## Cooking Mode source attribution

A read-only field projection of the public Air Fried Sweet Potato Fries with Rosemary and Garlic document was evaluated with the same parser and resolver used by Cooking Mode. The resolver selected its persisted deterministic-v4 map, with zero ingredient references for the eighth of ten instructions. That stored map accounts for the missing dipping-sauce ingredients. M-17 stopped here. The check used one recipe-document read.

## MyFitnessPal lookup

The source/date composite proposed during investigation is unnecessary. The original importer and its successor both prefix document IDs with the ISO diary date. The emulator rejects descending document-name scans. A descending limit-one query on the independently stored, single-field-indexed `id` reads the last imported day, including older meal-keyed records. The sync, its credentials and the shared project indexes are unchanged.
