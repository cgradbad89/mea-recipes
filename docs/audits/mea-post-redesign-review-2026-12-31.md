# MEA Recipes post-redesign review · December 31, 2026

**Fix diary deletion first.** Two clicks at one location deleted two foods in two independent trials. The other immediate risk is a MyFitnessPal import that can clear prior rows and report success with zero replacements. The production cause of the August cutoff remains unverified.

Reviewed `cgradbad89/mea-recipes` on main, clean and current after fast-forward-only pull. Source lines refer to `ee11eb0`. Vercel reported that revision READY on production deployment `dpl_GK8wskW3Mn4FtNKmiaHo7FbLSosv` before this report. Reviewed CLAUDE, PRD and the R17/R18 receipts. Existing accepted limits and the four already confirmed browser findings are excluded.

Only this report was added. No application, configuration, rules, indexes, tests, PRD or production data changed. No npm dependency install, application build, full test suite, sync, cron invocation, paid generation or Calendar operation. Production checks used deployment, schedule and environment metadata with decryption off, one public recipe query and six public image resources. The production log service rejected the requested dates as outside Hobby retention. Historical incident counts and elapsed times come from the Dec 31 audit. The original request records were unavailable.

## Findings

P1 indicates data loss or important workflow failure, P2 impaired reliability or access, P3 polish or lower-impact cleanup. S, M and L estimate change scope. No P0 observed in these checks. A proposed fix is a decision for a later change.

| ID | Area | Problem | How to reproduce | Root cause (file:line) | Severity | Effort | Proposed fix |
|---|---|---|---|---|---|---|---|
| B1 | Nutrition | Double-click deletes the next food too | Put consecutive foods in one meal, double-click the first trash control, reload | `app/nutrition/page.tsx:184–190,446,566–570` removes the row immediately, moving a second live target under the pointer | P1 | S | Confirm the selected ID before deletion or hold its space through an undo window. Guard across row IDs |
| A1 | MyFitnessPal | A valid-looking page can erase two days and report success with zero inserts | Model recognized headers with changed or absent food anchors | `app/api/cron/sync-nutrition/route.ts:210–241,301–317,342–350` validates headers but treats missing anchors as empty | P1 | M | Require reliable evidence of emptiness before replacing a populated day. Report per-day counts and last successful check |
| A2 | Nutrition lookup | Seven reported 120 s terminations. Publish can give up far sooner | Model a recipe with multiple cold, unresolved ingredients | `app/api/nutrition-lookup/route.ts:8,32–36`, `lib/nutritionEngine.ts:716–734,909–919,957–964`, `lib/recipes.ts:293,328–343` stack serial work without an overall budget | P1 | M | Bound total elapsed time, stop on cancellation, deduplicate lookups and keep unresolved rows explicit |
| A3 | AI quota | Six reported release failures lack diagnostic context | Have a release transaction reject after generation in a test double | `lib/aiAbuseControl.ts:228,243–250,266–274` catches transaction rejection and records only error name | P2 | S | Log sanitized code, feature, elapsed time and correlation. Bound retry to transient errors |
| A4 | URL import | Two failures reported. Ordinary upstream HTTP errors can appear as empty input | Model a non-2xx publisher response | `lib/safeFetch.ts:235–241,282–284`, `app/api/ai-ingest/route.ts:145–160,178–181,219–229` ignores a returned non-OK response | P2 | S | Separate HTTP failure, blocked fetch, absent evidence and parse errors. Keep Paste available |
| A5 | Mapping | Caller, reviewer and function have different clocks. Single-call overrun needs evidence | Compare request, reviewer attempt and structured failure timestamps | `lib/recipes.ts:365,398`, `lib/cookingModeMappingReviewer.ts:28–29,275–290,369–371`, `app/api/mapping/generate/route.ts:43`, `lib/ai.ts:154–157,171–178` | P2 | M | Propagate one cancellation budget, time each phase and skip attempts that cannot finish |
| A6 | USDA | Two malformed searches. Even a 400 is retried unchanged | Parse the two lines in the incident notes below | `lib/nutritionEngine.ts:402–426,709–734,899–912` removes numbers and units independently of separators and qualifiers | P2 | S | Parse equivalent measures together, remove whole prep phrases and flag ambiguous alternatives. Skip deterministic 4xx retries |
| A7 | Queue | A committed recipe can outlive cleanup | Reload during held enrichment, reopen Queue | `lib/queue.ts:95–97,136–158`, `components/QueueCard.tsx:214–216,254–294` commits publication before a separate client delete | P2 | M | Attempt cleanup immediately after commit, run enrichment independently, retain a retry tied to the committed ID |
| B2 | Cooking | Rapid taps can create two identical timers | Double-click Start 10m and resume in the same tab | `components/CookingMode.tsx:311–321,528–533` appends a fresh ID per click | P3 | S | Debounce the same trigger briefly while preserving intentional concurrent timers |
| C1 | Accessibility | Plan meal, Edit Recipe, Goals and Log food leave background navigation exposed | Open each, inspect Chromium accessibility tree and focus the header link | `app/plan/page.tsx:340–353,1071`, `components/RecipeEditModal.tsx:235–243`, `components/GoalsModal.tsx:113`, `components/LogFoodSheet.tsx:1045`, `hooks/useDialogFocus.ts:13–23` only cycle Tab | P2 | M | Use native modal dialogs or inert siblings, preserve nested confirmations and focus return |
| C2 | Theme | Missing recipe heading is faint on ink. Error surfaces and some pending states fall outside the light shell | Visit a nonexistent ID, inspect pending and failure branches | `app/layout.tsx:37`, `app/recipes/layout.tsx:9–11`, `app/recipes/[id]/page.tsx:652–678`, `app/error.tsx:19–27`, `app/global-error.tsx:20–29` | P2 | S | Put the theme around route states and give the standalone boundary explicit light colors |
| C3 | Theme | Controls fade to cream on hover, fixed-sheet validation stays pale | Hover Plan days, account Cancel, editor close, draft remove. Enter zero amount | `app/globals.css:206–209,428–432,550–567,876–894,1538–1541` misses hover and opacity variants | P2 | S | Apply scoped state styles with explicit foreground/background pairs, including hover and validation |
| C4 | Nutrition Insights | Hovered and expanded diary rows darken behind dark text. Keyboard cannot expand rows | Open Insights with entries, hover, click and try Tab | `components/InsightsTab.tsx:1056–1063,1079–1086,1136`, `app/globals.css:835,844` misses opacity variants. Only the row has a click handler | P2 | S | Theme both row states and use a named disclosure button with expanded state |
| C5 | Mapping review | Legacy display face and canvas on list and detail | Open either review route, including empty and denied | `app/mapping-review/layout.tsx:10`, `app/mapping-review/page.tsx:49–83`, `app/mapping-review/[recipeId]/page.tsx:204–231,339`, `app/globals.css:150–162,822–831` | P3 | S | Adopt the secondary page wrapper and heading styles across all states |
| C6 | Photos | Empty tiles wait on remote originals | Cold list then search for unseen cards with constrained image throughput | `app/recipes/page.tsx:195,517–521`, `components/RecipeCard.tsx:323–325`, `components/RecipeImage.tsx:57–78` | P2 | M | Paint an immediate placeholder, prioritize first visible cards, use existing smaller source variants when reliable |
| D1 | Catalog | Instructions reference unlisted foods, including probable mismatched directions | Compare the step numbers below to parsed rows | Shared content consumed by `lib/recipeContent.ts:242–302`. Publication checks preservation, not ingredient coverage, in `components/QueueCard.tsx:190–209` | P1 | M | Source-check the high-confidence cases, then offer review-only warnings |
| D2 | Catalog | Missing metadata and inconsistent title casing | Run the projection below | Stored fields read by `lib/recipes.ts:37–57,487–497`. Missing times and photos are allowed | P3 | M | Review metadata individually, preserve IDs, acronyms and intentional styling |

## Production evidence and limits

**A1 · MyFitnessPal.** Vercel's production project definition and `vercel.json:7–11` agree on `0 6 * * *` at 06:00 UTC. That establishes the schedule only. The five required production variable names were present with decryption off. The session cookie setting was last updated July 16, 2026. Its age makes expiry worth checking. The August 15 date supplied in the audit is a diary date from the latest prefixed entry (`lib/consumptionLog.ts:113–131`), not a successful-run timestamp. No live diary was queried.

- The route rejects an absent or mismatched cron bearer with 401 and missing import settings with 500 (119–148). It looks only at yesterday and today Eastern (158–163). A restored session will not backfill the intervening months.
- **An expired session can produce an error.** Non-OK responses including 401/403 become 502. A login redirect ending at a 200 without meal headers also yields 502. No recognizable nutrient header produces 502, fetch/parse exceptions 500 (188–223,277–280). Both pages are checked before replacing anything.
- **A zero import can succeed.** Even one recognized column passes (83–101). If food anchors disappear, or both days really are empty, zero rows pass the loop. The batch deletes prior source-matched rows in the two-day interval and returns 200 with `success: true` and `syncedNewItems: 0`. There is no independent authenticated-owner or food-count check. This is a destructive possibility, not evidence that it happened. Configuration, scheduling, upstream rejection and an empty parse remain distinct explanations.

**A2 · Nutrition.** Two 10 s attempts and two 300 ms sleeps can cost about 20.6 s before the optional 75 s AI budget per ingredient (`lib/aiAbuseControl.ts:24,86`). Six cold ingredients at the search limit alone can take 123.6 s. Canonical and memory hits bypass that path. The publish client abandons at 20 s, marks the recipe for manual calculation and does not propagate that deadline into the loop. Food mode takes a different path at `lib/nutritionEngine.ts:1080–1135`. The seven historical requests could not be classified by mode.

**A3 · Lease.** The finally block waits for a separate read/modify/write on one usage document per owner. A rejected release logs its error type and leaves the original operation's outcome intact. Concurrent acquisition, contention and transport failure are candidates. Missing or unparseable state returns quietly. A platform kill need not execute finally at all. Stale leases are filtered by expiry on the next normalization (147), with a 30 s grace beyond the profile deadline (30,228). The six messages cannot be paired with the seven timeouts by count.

**A4 · Import.** The audit supplied URL mode and dates, not the log stage. A thrown safe fetch (8 s default, redirect, address and size controls) yields 422. An ordinary HTTP failure can fall through to 400 “No content to parse.” Excess evidence gives 413, ungrounded rows or a content filter 422, limits 429 and generation/schema errors generally 500. Capture the stage before attributing either incident to a publisher or provider. Keep safe-fetch checks intact.

**A5 · Mapping.** Client wait is 90 s. The function requests 280 s. Two reviewers run concurrently, each with up to two sequential 120 s attempts and zero SDK retries. A route lasting 210–257 s can therefore include retries, lease work and persistence. But if the log is `[ai-structured-output-failure]`, its `elapsedMs` measures **one** generate/parse call. It excludes acquisition, release and other attempts. Retry arithmetic cannot explain a 210–257 s single-call timer. The installed SDK creates an abort signal (`node_modules/ai/dist/index.js:4544–4549`), not a separate function cutoff. Verify abort delivery, provider settlement and scheduling delay using matched timestamps before changing the limit.

**A6 · USDA.** Ran the pure ingredient parser in memory against both catalog lines. Olive Oil Challah's half cup followed by “/118 milliliters” leaves a slash. Removing “fresh”, “room” and “temperature” separately leaves `/ orange juice at`. Vegetarian Swedish Meatballs preserves `onion powder and/or garlic powder` as one food. Both have nonzero quantities. URL encoding preserves the query semantics. These outputs are reproduced, the provider's exact reason for a 400 is unknown. No USDA request was sent.

**A7 · Korean Beef Tacos.** The catalog pass found the public slug with 22 parsed ingredient rows and six steps. The private queue was not read in production. The transaction creates the shared document and marks its draft published together. Enrichments then run under `Promise.allSettled`. Their rejection alone does not prevent cleanup. Reload or closing the tab before completion, retiring the owner, or a rejected delete can leave a published marker. The badge also appears briefly during normal processing (`components/QueueCard.tsx:96,256–271,334`). Retry takes the committed branch, skips creation and enrichment, and deletes only the queue row. Verify the target first because that branch does not re-read the recipe.

## Flow matrix

Local `npm run dev:emulator`, Firestore 1.21.0 and Auth on loopback. Chromium desktop, synthetic member and synthetic admin claim. No production Auth. Local emulator used its existing permissive default. External calls were intercepted, except for the six allowlisted image GETs during timing. AI, recommendations, nutrition, mapping and barcode responses were simulated. Scan used typed barcode entry. No live device camera, Calendar or sync. No rules changed.

**Method.** Double-click means two pointer clicks at one location. For network faults, browser interception returned internet-disconnected failures for Firestore write channels and transaction commits while reads remained available. Compared the pending state with independent emulator reads, restored writes and reloaded. This tests a transient outage, not restart with a pending write or every possible denial. For local-only controls the relevant check is same-tab reload. Success refers to the named checks alone.

| Flow | Pass / fail / not tested | Evidence |
|---|---|---|
| Plan · add, move, role, remove | Pass | One Alpha placement on Monday moved to Tuesday and changed from side to main. Beta removed after confirmation. Fault replays kept previous placement until reconnect, then persisted one Friday add, Wednesday move, role and removal in separate runs |
| Plan · Finish my week | Pass | Mock 503 showed retry. Version 2 suggestion added Beta once, unscheduled in the selected week after reload. Repeated destination writes also recovered offline |
| Plan · publish / unpublish | Pass | Private → Published → Private after reload. With writes interrupted, independent shared snapshot stayed absent/present respectively, then flipped once on reconnect |
| Grocery · manual, check | Pass | One Milk per double submit. Oats and Cider exercised offline addition and check. Server check flipped once after reconnect |
| Grocery · Usually on hand / Need This Trip | Pass | Rice disappeared from Remaining then returned after reload. Offline Cider went from zero to one remaining, preserving Remove preference |
| Grocery · Rebuild | Pass | Double confirmation preserved Milk and added garlic, tomato and rice. Cider alone stayed during the interrupted repeat, then all four survived reload |
| Grocery · Clear checked / Clear all | Pass | Checked removal left the other three. Clear all required confirmation. Interrupted repeats retained two then one, and four then zero respectively after recovery |
| Recipe · favorite / Want to Try | Pass | Both Alpha controls said Remove after reload. With writes blocked both counts stayed at one then reached two for Beta |
| Recipe · rating / notes / edit / yield | Pass | Rating is a toggle until Save Notes. Same-star double tap cleared the draft. Saved 3.5 then 5, a note and personal title. Two plus clicks took yield 4→6 and 1,680 total to 280 per serving. Two minus clicks restored the default. Interrupted edits persisted after reconnect |
| Recipe · delete | Pass | Member had no action. Admin saw Yes/No. No retained the fixture. Double-clicking the opener alone left the document. Yes removed it, direct revisit showed missing. Blocked deletion kept a second fixture until reconnect |
| Cooking · Start / Resume / timers | Fail | One session opened. Pause, restart, six-second custom expiry and same-tab resume worked. One rapid preset double-click produced two Pause/Cancel pairs that survived reload. Later trials produced one. B2 is intermittent |
| Cooking · Finish | Pass | Double Mark cooked wrote one plan membership and one nutrition row for the fixture. Interrupted repeat added one row after reconnect and reload |
| Cooking · Serve together | Pass | Chose two recipes, hid, reloaded and resumed. Finish retained the existing first dish and added the second. Fresh interrupted pair took diary count from 9 to 11 exactly once |
| Nutrition · Saved / Search / Recipes / Manual / Scan | Pass | First run had five rows for five submissions, including two intentionally separate Pear logs. Each double save under interrupted writes added one row after reconnect and reload. Typed Scan had a mocked product hit |
| Nutrition · servings / goals | Pass | One serving at 420 became two at 840. Interrupted repeat persisted the same scaling. Goal 1,905 stayed until reconnect, then 2,001 persisted |
| Nutrition · delete | **Fail** | Five rows became three after one double-click, losing both the edited recipe and the next manual row. With transport blocked six remained on the server, then four after reconnect and reload. No confirmation or undo |
| Add recipe · Link / Paste / Write | Pass | Mock import failure preserved retry and Paste. Each mode produced one private draft per double submission. Separate interrupted saves added one each after reconnection. Reviewed preview before publishing |
| Queue · review / publish | Pass | Edited prep from 5 to 12 minutes with transport blocked. Old value persisted until recovery. Double publish of a separate draft kept it pending offline then completed once |
| Queue · cleanup | Pass | Held mocked mapping after commit and reloaded. Published marker and shared recipe coexisted. Double Retry removed only that draft, retained other drafts and made no new enrichment call. Interrupted second retry kept the marker until recovery. Shared recipe remained |
| Physical devices, real screen reader speech, actual production rule denials and external provider success | Not tested | Chromium accessibility tree and keyboard checks, simulated provider boundaries and transient write interruptions only |

## Interface evidence

**Signed out.** Visited all 13 App Router pages in a fresh guest context, including dynamic examples. No private records appeared. This covers page behavior only.

| Route | Observed |
|---|---|
| `/`, `/favorites` | Redirect to `/recipes` and `/recipes?collection=favorites` respectively. Empty device Favorites displayed |
| `/recipes`, `/recipes/[id]` | Public listing and detail, account prompt, device-only favorites and Want to Try. Plan action prompts sign-in. Missing ID shows Retry and Go back |
| `/plan`, `/grocery`, `/nutrition`, `/discover`, `/history`, `/insights`, `/queue` | Each showed its own sign-in message, Google and password choices |
| `/mapping-review`, `/mapping-review/[recipeId]` | Both showed the admin-only unavailable state |

**Keyboard and accessibility tree.** An explicit role selector misses native `<dialog>`. Cooking calls `showModal()` at `components/CookingMode.tsx:665–695`. Chromium matched `:modal`, exposed the named dialog and excluded background main navigation. Attempting to focus its link failed. The browser need not set an inert attribute. A first focus probe sampled one position outside the dialog without identifying a page target. Subsequent 34-key single-dish and 22-key paired traversals stayed inside. No background action was reached.

| Dialog family | Checks and scope |
|---|---|
| Cooking Mode, Ingredients, Add timer, Finish, End session, Replace session, Serve together, assistant | Native. Tested keyboard cycles or focus blocking and accessible names including nested sheets. Finish exposed the active dialog alone. Schedule and Tonight-specific confirmation reviewed in source only (`components/CookingMode.tsx:600–604`, `components/Tonight.tsx:235–241`) |
| More, Filters, listing Plan picker, Add recipe, discard warning, queue Add, Discover chooser | Native outer layers blocked header focus. Tab loops sampled including the two discard choices. Chromium exposed an extra unnamed outer dialog around Add and listing Plan alongside the named inner role. Check announcements before consolidating semantics (`app/recipes/page.tsx:526–528`, `components/RecipeCard.tsx:252,365–366`) |
| Grocery prompted actions and Plan confirmation | Native. Usually on hand and Rebuild cycled. Clear all and Remove confirmed. Other prompt variants share wrappers at `app/grocery/page.tsx:84–106` and `app/plan/page.tsx:184–189`. Individual variants were not all opened |
| Plan meal sheet, editor, Goals, Log food | Tab and reverse Tab cycled in sampled states, but all four exposed main navigation in the Chromium tree and allowed direct focus on its link. Verify actual assistive technology navigation after C1 |

**Theme.** Checked rendered styles as well as utility-name matches. The global skeleton is light (`app/globals.css:118–125`), as are list empty states, History card text on hover, listing Plan close and the Mapping Review retry. Sign-in banner uses an explicit dark strip on the listing (168). Remaining misses found in this review follow.

- Missing detail uses #6B5E50 on #0F0D0A. Detail read failure also returns before the themed wrapper. Plan’s pre-hydration status (`app/plan/page.tsx:209`) has no themed ancestor. Route and global error boundaries still use the dark palette by inspection. The latter hardcodes colors.
- Measured #F5F0E8 on #FFFEFA or #FCFAF6 for Plan day and inactive role, Account → Sign out → Cancel, Edit Recipe close and Write row remove. Check the same hover utility on Plan close, Unscheduled and destination weeks (`app/plan/page.tsx:1088,1117,1127,1143,1182`), password form Cancel (`components/PasswordLoginSettings.tsx:114`), `components/AuthButton.tsx:73`, `components/RecipeEditModal.tsx:251` and `components/RecipeDraftFields.tsx:176`. Sign out itself turns dark with cream text. Account Cancel stays light. Plan errors outside the alert override retain pale red (109,1260).
- Zero quantity in Manual produced 80% amber on ivory. Barcode validation shares the class (`components/LogFoodSheet.tsx:1457,1501`). Fixed sheets are excluded at `app/globals.css:876`. Scanner video overlays intentionally use light text. Insights row hover and expanded detail measured 60% #221E19 over ivory with #202A24 text. The “more” button shares the hover variant.
- Mapping Review has partial overrides. Its admin heading measured Cormorant on #F7F5EF with dark ink. The card, step and approval headings also use the older display style (`components/mapping-review/MappingReviewQueueCard.tsx:26`, `MappingStepReviewCard.tsx:64`, `MappingApprovalPanel.tsx:44`). Tested guest, mocked error, retry and queue empty. Populated approval states were inspected in source.

**Photo timing.** Local development Chromium at 1200×850, synthetic grid longer than 24 cards, three initially visible photos and three different ones beyond page one. One cold pass per condition with cache disabled by browser routing. Measured from navigation or search input to image load events, not full production paint. All six returned 200. Only the three public image hosts were throttled in the second pass, each at 125,000 bytes/s and 150 ms latency.

| Condition | Card image inserted | Image loaded |
|---|---:|---:|
| Normal initial | 156 ms | 233–254 ms |
| Normal search | 199 ms | 226–239 ms |
| Constrained initial | 173 ms | 433–1,431 ms |
| Constrained search | 205 ms | 1,445–3,032 ms |

The search debounce accounts for 150 ms. New search tiles received 1,500–1,600 px files for 257 px slots, transferring 134,144–331,753 bytes each. The slowest spent 2,827 ms after insertion. The wrapper defaults to lazy loading without a responsive source set. Fallback appears only on absent URL or error. The long blank is reproducible from image transfer alone. Production catalog latency and device network conditions were not measured. No new service is needed.

## Catalog dry run

**One request, 476 returned recipe documents, 476 document reads by result count.** One unpaginated public Firestore structured query for five fields. No second pass against Firestore, join, owner data, provider call or write. All additional analysis used the in-memory projection. This is a document count, not a billing export. Step numbers are one-based positions in the app parser, which can omit short or unsupported lines. The checks describe the shared versions only.

### Ingredient review

The bounded word and phrase screen produced 335 candidate recipe/term pairs across 183 recipes. A pair can cover multiple steps. “Brown sugar” also matches “sugar.” The table separates clear textual discrepancies from optional components and uncertain equivalents. Recipe identifiers are public slugs or numeric IDs. A leading ellipsis removes a name from a recipe key. No quantities should be invented from this review.

| Recipe | Step | Missing or conflicting evidence | Assessment |
|---|---|---|---|
| Mapo Ragù | 4 | Brown sugar is added but absent from the list | Confirmed |
| Zesty Quinoa Salad | 2–3 | Roast garlic, then add shallots, wine, broth, garlic, spinach and cheese. The list instead includes limes, black beans, green onions and cilantro | Confirmed mismatch. Verify the entire method before adding anything |
| Tamales – chicken | 2 | Shredded chicken, carrots, peas, potatoes and garlic. The list mentions chicken broth, which masks the missing chicken in a simple word scan | Confirmed filling gap in parsed list. Verify source section boundaries |
| Chicken Meatballs with Peppers and Orzo | 1–2 | Olive oil to brown meatballs, then more oil | Confirmed unlisted cooking fat |
| Chickpea Curry | 2, 5–6, 8 | Olive oil vs listed avocado oil. Optional salad calls for cucumber, red onion, white vinegar and salt. Extra lime, ginger, chili crisp and cornstarch appear as options | Confirmed oil discrepancy. Other items conditional |
| Chipotle Tahini Bowls | 4 | Cornstarch in the roasting method | Confirmed nested preparation. Could list the potatoes as already prepared |
| Dad’s Chili | 2, 5 | Olive oil and salt. Optional soy marinade and black beans | Unlisted, partly optional |
| Sesame Apricot Tofu | 7 | Sesame seeds, black pepper, green onions. Sesame oil and chives appear in the list | Garnish or substitution, uncertain |
| Easy Slow Cooker Chicken Pot Pie (162) | 4–5 | Butter, parsley | Optional finishing ingredients |
| Crockpot Chicken Wild Rice Soup (152) | 6 | Pepper, sherry, bread | Optional seasoning or accompaniment |
| Creamy Thai Sweet Potato Curry | 1 | Garlic, ginger and chiles when making the paste | Uncertain component. Paste is listed |
| Fried Chicken Sandwich | 7–9 | Paprika, garlic/onion powder, butter, Dijon | Suggested seasoning, toasting and sauce components |
| Queso Chicken Chili | 2, 7 | Oil and avocado | Cooking fat and topping, uncertain |
| Kimchi Ramen | 2 | Sugar if too spicy | Conditional |
| Easy Spanish Rice | 1 | Measured salt | Unlisted pantry item |

Additional uncertain candidates below are grouped by use. Numbers follow the recipe key. These may be serving suggestions, pantry assumptions or alternatives rather than defects.

- **Seasoning** — `autumn-harvest-quinoa-bowl` salt (1, 2), pepper (1, 2) · `cheese-and-veggie-stuffed-acorn-squash` salt (1, 2), pepper (1, 2) · `chicken-ricotta-meatballs-with-angel-hair-pasta` salt (2), pepper (2) · `chicken-wild-rice` salt (4), pepper (4) · `crispy-chicken-with-rice-pilaf-and-roasted-acorn-squash` salt (1, 2, 5), pepper (1, 2, 5) · `crockpot-chicken-gnocchi-soup` pepper (4) · `fall-favorite-maple-mustard-tempeh-bowls` salt (2) · `grandma-s-italian-chicken-noodle-soup` salt (1, 2), pepper (1, 2) · `harissa-chicken-recipe` pepper (5) · `miso-glazed-eggplant` salt (1) · `one-pot-marry-me-butter-beans` salt (2), pepper (2) · `pan-seared-steak-with-cauliflower-mash` salt (1, 2, 4), pepper (1, 2, 4) · `roasted-vegetable-soup` salt (1, 3) · `slow-cooker-beef-and-butternut-squash-chili` salt (1, 3) · `smashed-cucumber-edamame-rice-bowl` salt (1) · `spanish-paella-sheet-pan-dinner` salt (2).
- **Cooking fat or finishing** — `baked-asparagus-fries` oil (1) · `best-hamburger-ever` oil (1) · `broccoli-salad` butter (2) · `chicken-chow-mein` chili oil (6) · `classic-bbq-corn` oil (1) · `crunchwrap-supreme` avocado (3), hot sauce (3) · `grilled-fish-tacos` butter (7) · `grilled-pineapple` oil (4) · `healthy-chipotle-sweet-potato-skins` cumin (2), chili powder (2) · `pho-vietnamese-noodle-soup` sesame oil (3) · `roasted-broccoli-salad` butter (2) · `taco-soup` stock (5) · `tacos-al-pastor` oil (13) · `thai-red-curry-with-vegetables` hot sauce (5).
- **Serving options** — `173` rice (8), tortilla (8) · `197` rice (5) · `aloo-gobi-recipe-indian-spiced-cauliflower-and-potatoes` rice (6) · `butternut-squash-curry-recipe` rice (9) · `butternut-squash-tikka-masala` cashew (5), rice (7), bread (7) · `chicken-tikka` rice (10) · `…-slow-cooker-jambalaya` rice (5) · `creamy-thai-sweet-potato-curry` rice (1, 5) · `filipino-brased-chicken-tocino` rice (10) · `grilled-chicken-street-tacos` rice (4) · `hawaiian-chicken-skillet-recipe` rice (3) · `intsa-punjabi-chole` rice (9) · `menemen-turkish-egg-scramble` bread (4) · `mexican-oaxacan-bowl` sour cream (9), hot sauce (9), mayo (9) · `mole-poblano` peas (17), rice (17) · `moqueca-brazilian-fish-stew` bread (8) · `sheet-pan-chicken-tinga-bowls` bean (3), rice (3), quinoa (3), tortilla (3), cauliflower (3) · `thai-chicken-panang-curry-recipe` noodle (4), rice (4), quinoa (4) · `vegetarian-swedish-meatballs` potato (3).

The script below emits the complete untriaged candidate list locally. Apparent matches include butter knives, cheese graters, potato mashers, broth made in the pot, citrus juice from listed fruit, lager used as beer and alternate names. Generic word matches can hide missing ingredients. The scan does not establish completeness.

Unable to compare both parsed sections for `maple-roasted-candied-pecans`, `mexican-street-corn`, `rising-sun-mazcal`, `smoothies`, `speget-with-fake-meat-meatballs`. These are coverage exceptions.

### Titles and missing fields

- **All caps (2)** — GARLIC BUTTER HERB STEAK BITES WITH POTATOES · HONEY SRIRACHA ROASTED BRUSSELS SPROUTS.
- **Mixed or sentence case (14, uncertain)** — The BEST Black Bean Chili · chicken wild rice · Crazy good Dal Adas (Spicy Red Lentil Tamarind Soup) · Grilled fish tacos · Mapo Ragù - crazy good · … wild rice & Kale Salad · Pearl Couscous With Creamy Feta and Chickpeas - meh · Peruvian Chicken w/ green sauce · Pozole Verde - WOWZA · Pulled pork · Speget with fake meat meatballs · Tamales - chicken · tomato avo salad · yogurt Dill sauce. Emphasis, informal comments, abbreviations and sentence case may be intentional.
- **No time (43)** means both canonical strings absent or blank. **No photo (49)** means absent or blank image URL. URLs were not exhaustively fetched. The table includes inventory items even when intentionally incomplete. A dash means no additional key in that column.

| No time | No photo |
|---|---|
| `berry-oatmeal-bake` | `balsamic-roasted-beets` |
| `bricklayer-style-nachos` | `braised-red-cabbage` |
| `burrito-pie` | `buttered-peas-with-mint` |
| `buttered-chicken` | `caprese-salad` |
| `butternut-squash-and-green-curry-soup` | `chicken-and-kale-hatch-chile-bowl` |
| `chicken-and-kale-hatch-chile-bowl` | `chicken-and-pesto-rice-with-peas` |
| `chicken-and-pesto-rice-with-peas` | `chickpea-picadillo` |
| `chicken-eggplant-and-basil-stir-fry` | `chile-chicken-and-bean-guisado` |
| `chickpea-picadillo` | `chopped-thai-shrimp-salad-with-garlic-lime-dressing` |
| `chile-chicken-and-bean-guisado` | `classic-bbq-corn` |
| `chinese-pepper-steak` | `crispy-halloumi-and-roasted-vegetable-couscous` |
| `gochujang-potato-stew` | `cucumber-tomato-salad-with-red-wine-vinaigrette` |
| `greek-chicken-with-cucumber-feta-salad` | `dads-chili` |
| `ham-egg-and-cheese-oatmeal` | `easy-spaghetti-with-meat-sauce` |
| `i-can-t-believe-it-s-not-chicken-super-savory-grated-tofu` | `garlic-butter-roasted-broccoli` |
| `instant-pot-milk-braised-pork-maiale-al-latte` | `garlic-herb-shrimp-with-white-beans-and-spinach` |
| `…-pressure-cooker-dal-dal-makkhani` | `garlic-parmesan-roasted-potatoes` |
| `maple-roasted-candied-pecans` | `greek-chicken-with-cucumber-feta-salad` |
| `mexican-rice` | `grilled-zucchini-and-summer-squash` |
| `miso-maple-sheet-pan-chicken-with-brussels-sprouts` | `hearthealthy-peanut-butter-protein-bars` |
| `olive-oil-challah` | `herb-roasted-cauliflower` |
| `pancetta-fried-rice` | `honey-butter-glazed-carrots` |
| `pork-chile-verde` | `honey-glazed-roasted-parsnips` |
| `pressure-cooker-black-bean-soup` | `i-can-t-believe-it-s-not-chicken-super-savory-grated-tofu` |
| `pressure-cooker-chicken-korma` | `italian-sausage-and-white-bean-salad` |
| `pressure-cooker-chicken-tagine-with-butternut-squash` | `japanese-cold-soba-noodle-salad` |
| `pressure-cooker-chicken-tortellini-tomato-soup` | `korean-bulgogi-beef-bowls` |
| `pressure-cooker-chickpea-red-pepper-and-tomato-stew` | `lebanese-lemon-garlic-chicken-thighs` |
| `pressure-cooker-chipotle-chicken-pozole` | `lemon-garlic-roasted-artichokes` |
| `pressure-cooker-chipotle-honey-chicken-tacos` | `miso-maple-sheet-pan-chicken-with-brussels-sprouts` |
| `pressure-cooker-garlicky-cuban-pork` | `mole-poblano` |
| `pressure-cooker-lentil-soup-with-sausage` | `moroccan-spiced-carrot-and-chickpea-soup` |
| `pressure-cooker-miso-chicken-ramen-with-bok-choy` | `onepot-beans-greens-and-grains` |
| `pressure-cooker-porcini-risotto` | `pulled-pork` |
| `pressure-cooker-ribollita-with-smoked-mozzarella-toasts` | `rice-pilaf` |
| `pressure-cooker-salsa-verde-chicken` | `roasted-acorn-squash-with-brown-butter` |
| `pressure-cooker-shrimp-biryani` | `roasted-asparagus-with-lemon` |
| `pressure-cooker-spicy-pork-shoulder` | `roasted-brussels-sprouts-with-bacon` |
| `pressure-cooker-white-bean-parmesan-soup` | `roasted-radishes-with-herb-butter` |
| `roasted-broccoli` | `roasted-root-vegetable-medley` |
| `slow-cooker-hot-honey-chicken` | `saut-ed-garlic-green-beans` |
| `spaghetti-carbonara` | `saut-ed-kale-with-garlic-and-lemon` |
| `the-best-sweet-potato-casserole` | `sheet-pan-kielbasa-with-cabbage-and-beans` |
| — | `simple-house-salad-with-vinaigrette` |
| — | `smashed-cucumber-edamame-rice-bowl` |
| — | `smoothies` |
| — | `suadero-tacos` |
| — | `tamales-chicken` |
| — | `traditional-southern-butter-butter-beans-recipe` |

**Partial time (22)** — `cauliflower-hash-browns`, `easy-sushi-rolls`, `green-goddess-feta-dip`, `instant-pot-applesauce`, `instant-pot-carnitas`, `instant-pot-chili`, `…-fresh-and-spicy-salsa`, `low-carb-breakfast-hash`, `mexican-bean-salad`, `peachy-oat-smoothie`, `pepper-egg-in-a-hole`, `pressure-cooker-punjabi-rajma-indian-spiced-kidney-beans`, `pressure-cooker-red-beans-and-rice`, `roasted-red-pepper-sauce`, `skinny-oatmeal-cookie-smoothie`, `slow-cooker-chipotle-honey-chicken-tacos`, `slow-cooker-quinoa-risotto-with-carrots-and-asparagus`, `spicy-shrimp-with-creamy-polenta`, `strawberry-spinach-salad`, `summer-quinoa-salad-jars-with-lemon-dill-dressing`, `tacos-de-carnitas`, `tropical-oatmeal-smoothie`.

Explicit zero durations are recorded values and excluded from “no time.” For browsing, `getCompleteRecipeTime` requires both fields to be positive. This inventory does not propose changing that contract.

## Needs owner verification

1. Check the next scheduled 06:00 UTC invocation promptly in Vercel Cron Jobs and runtime logs. Check whether the schedule is enabled, whether a request arrived and its status. Do not manually invoke it. For 401 verify bearer configuration. For 500 check configuration, fetch failures and the Firestore query or commit. For 502 check upstream status and diary structure.
2. Privately verify the intended account, target UID, diary username, cookie validity and matching user agent. Check a populated Eastern diary day in the classic view for meal headers, recognized labels and food links. A present setting does not prove a valid value. Avoid verbose production debugging that logs personal fields.
3. If a scheduled 200 has no new rows, compare expected diary days and destination first. Review the replacement safeguard before any historical recovery. A backfill would need separate authorization.
4. If available, use retained private logs or capture the next natural failure promptly. Match request path, timestamp, status and request ID to nutrition mode, lease error code, URL fetch vs AI parse stage, reviewer slot/attempt and single-call vs function time. Keep tokens, page content, identifiers and raw logs out of public issues.
5. Confirm the pending queue row points to the intended complete shared recipe. If correct, use Retry cleanup once and refresh. No production action was taken here. Verify source directions for D1, especially quinoa, tamales and brown sugar.
6. On a device, use VoiceOver to navigate beyond each open sheet and back, including nested confirmation. Check the image waterfall on a typical connection if actual production delays need attribution.

## Proposed fix order

1. **B1, B2 · low–medium risk.** Prevent accidental adjacent deletes and rapid duplicate timers. Preserve intentional concurrent timers and test delayed writes.
2. **A1 · high risk.** Add run evidence and a per-day guard before changing import behavior. Avoid suppressing legitimate deletions. No automatic backfill.
3. **A6, A2 · medium–high risk.** Clean up equivalent measures and alternatives, bound retries and total work. Compare quantities and nutrition on fixtures before rollout.
4. **A3, A4, A5, A7 · medium risk.** Add correlation first, then align cancellation and separate cleanup from enrichment. Keep quota enforcement, safe fetching and idempotent publication.
5. **C1, C4 then C2, C3, C5 · medium risk.** Fix modal ownership and keyboard disclosure before scoping palette changes. Test multiple widths, return focus, nested dismissals and hover.
6. **C6 · low–medium risk.** Placeholder and selective priority first. Compare cold and search transfer size without preloading the entire grid.
7. **D1 then D2 · high risk for content, low for display-only changes.** Verify against sources before any edits. Preserve stable slugs, recompute dependent evidence only under separate approval and avoid a bulk rewrite.

## Reproducible dry-run script

This self-contained Node snippet uses the repository parser from the checkout root. The query and analysis are shown together for reproducibility. In this audit the query ran once, then the in-memory result was analyzed and the classifier replayed locally. Running the entire snippet again would consume another catalog read. Its only network operation is Firestore's read-only `runQuery`. Keep the raw output private.

```js
(async()=>{
const {parseRecipeContent}=require('./lib/recipeContent.ts');
const url='https://firestore.googleapis.com/v1/projects/malignant-metro/databases/(default)/documents:runQuery';
const fields=['title','content','prepTime','cookTime','imageURL'];
const structuredQuery={from:[{collectionId:'recipes'}],select:{fields:fields.map(fieldPath=>({fieldPath}))}};
const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({structuredQuery}),signal:AbortSignal.timeout(20000)});
if(!response.ok)throw Error(response.status);
const docs=(await response.json()).filter(x=>x.document).map(({document:d})=>{const [title,content,prep,cook,img]=fields.map(k=>d.fields[k]?.stringValue||'');return {id:d.name.split('/').pop(),title,prep,cook,img,...parseRecipeContent(content)}});
const norm=s=>s.normalize("NFD").replace(/\p{M}/gu,"").toLowerCase().replace(/[^\da-z]+/g," ").trim();
const foods=[
  'brown sugar','sugar','soy sauce','fish sauce','worcestershire','sesame oil','olive oil',
  'butter','cinnamon','cardamom','cloves','turmeric','honey','molasses','cocoa','vanilla',
  'chocolate','nutmeg','baking powder','baking soda','flour','yeast','oats','maple syrup',
  'cornstarch','egg','rice vinegar','vinegar','milk','coconut milk','cream','yogurt',
  'sour cream','mayonnaise','mustard','ketchup','miso','tahini','cumin','paprika',
  'oregano','coriander','cayenne','chili powder','saffron','thyme','rosemary','garlic',
  'shallot','onion','scallion','ginger','chive','basil','parsley','cilantro','mint','dill',
  'lemon','lime','orange','zest','wine','broth','stock','tomato','tomato paste','pecan',
  'almond','walnut','cashew','peanut','sesame seed','spinach','kale','mushroom','celery',
  'carrot','potato','peas','zucchini','avocado','asparagus','cucumber','cabbage','bean',
  'broccoli','corn','cheese','parmesan','feta','mozzarella','cheddar','bacon','sausage',
  'shrimp','pork','chicken','beef','tofu','chickpea','pasta','noodle','rice','quinoa',
  'bread','tortilla','breadcrumb','capers','raisin','jalapeno','gochujang','sriracha',
  'harissa','pesto','bay leaf','bay leaves','lentil','hummus','apple','pineapple','banana',
  'curry powder','red pepper flakes','anchovy','coconut','pumpkin','peach','salsa',
  'pine nuts','hot sauce','fennel','arugula','radish','leek','dijon','oyster sauce',
  'hoisin','mirin','white pepper','garlic powder','onion powder','allspice','sumac',
  'tarragon','pepper flakes','cream cheese','milk powder','tomato sauce','lime juice',
  'lemon juice','orange juice','white sugar','brown rice','bread crumbs','ginger paste',
  'garam masala','pizza dough','chorizo','wine vinegar','balsamic','chili oil',
  'chile powder','chili paste','red pepper','clove','crumbs','panko','mayo','oil','syrup',
  'flax','ricotta','chili flakes','caper','watermelon','caraway','lard','ghee',
  'beansprouts','bell pepper','dried cherries','black beans','sunflower seed',
  'pumpkin seed','sherry','tortilla chips','tortilla strips','chipotle','pistachio',
  'salmon','dates','cauliflower','chili','cheddar cheese','romaine','flour tortillas',
  'basil leaves','broccolini','mango','pomegranate','chives','cashews','mandarin',
  'bread flour','tuna','curry paste','coconut oil','ranch','nuts','peanut butter',
  'corn flour','chipotle powder','curry','lemon zest','sweet potato','chai','green onion',
  'soy','almond milk','chili sauce','star anise','sambal','sourdough','seaweed',
  'hot pepper','tomato puree','brown butter','bean sprouts','bourbon','vodka',
  'orange zest','baking chocolate','shortening','cream of tartar','rice flour','cornmeal',
  'chocolate chips','vanilla extract','whipping cream','heavy cream','tumeric','grapes',
  'beets','feta cheese','pickle','pineapple juice','truffle oil','sesame seeds',
  'fish stock','beer','salt','pepper',
];
const lower=/^(a|an|the|and|or|but|to|in|of|on|with|for|from|at|by|as|la|al|de|del|di|aux|en|à|el|alla|y|et|au|con|e|o|della|da|le|du|per|over|without|into|up|àla|s|n|no|w|v|las|los)$/i;
const missing=[],caps=[],mixed=[],noTime=[],noPhoto=[],unparsed=[];
for(const r of docs){
 const {id,title,ingredients,instructions}=r;
 if(!r.img.trim())noPhoto.push(id);
 if(!(r.prep+r.cook).trim())noTime.push(id);
 if(title===title.toUpperCase())caps.push(id);
 else if(title.split(/[^\p{L}’']+/u).some((w,i)=>/^[\p{Ll}]/u.test(w)&&(!i||!lower.test(w))||/^[A-Z]{3,}$/.test(w)&&!['BBQ','BLT','NYT','DIY','BLTs'].includes(w)))mixed.push(id);
 if(!instructions.length||!ingredients.length){unparsed.push(id);continue}
 const ing=norm(ingredients.join(' ')), steps=instructions.map(norm);
 for(const food of foods){
  const pattern=new RegExp('\\b'+food+'(?:s|es)?\\b');
  if(pattern.test(ing))continue;
  const hits=steps.flatMap((s,i)=>pattern.test(s)?[i+1]:[]);
  if(hits.length)missing.push([id,food,hits]);
 }
}
console.log(JSON.stringify({readCount:docs.length,missing,caps,mixed,noTime,noPhoto,unparsed},null,2));
})().catch(e=>{console.error(e.message);process.exitCode=1})
```
