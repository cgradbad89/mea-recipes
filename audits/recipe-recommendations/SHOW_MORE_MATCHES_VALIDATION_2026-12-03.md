# Show More Ingredient Matches Validation

Prompt 4D.2 · December 3, 2026 · Baseline `528bb1c2a9457b28556728a405af859aeb792c1c`

## Selection and context

Discover reuses the complete memoized `ingredient-overlap-v4` ranking and reveals up to three
recipes per press in Existing and Both modes. For each exact recipe ID, keep the first eligible
ranked occurrence if it is present in the effective collection, shares at least one verified
positive-weight ingredient and is absent from the selected plan and the displayed AI results.
Supporting-only matches qualify. Keep the entire overlap object and the original ranking order.
Zero-overlap candidates remain available to the existing 30 + 10 AI shortlist. Schema 2, the
ten-entry owner-scoped AI cache and the plan write path remain unchanged.

Discover derives the pool from live catalog inputs and reuses the complete ranking on each reveal.
Only the visible count is scoped to the active owner, week, mode and canonical plan context.
It starts fresh when that context changes or becomes unavailable. In the same context, an effective
override or deletion outside the shortlist updates the visible pool even when the AI cache key
stays the same. Regeneration replaces the AI exclusions. Restoring a cached AI response restores
its exclusions with a fresh count. A successful explicit Add to plan reconciles membership
immediately and removes the added recipe from browsing.

The deterministic section shares the Warm Pantry card and ingredient disclosure components. Valid
local evidence enables browsing before generation, after empty existing results and after an AI
error. An error stays visible. The empty state requires comparable plan and catalog evidence. The
exhausted state appears with the last batch. Both use a single existing polite status region for
announcements of reveals and exhaustion. Focus stays on the button between batches with a
focus-visible outline. On removal, focus moves to the results heading, week selector or sign-in
message as available. The action invokes no scrolling API.

## Automated validation

The local commit, local tracking ref, remote GitHub main ref and Vercel production metadata all
resolved to the baseline SHA. The fresh full suite under Node 24.19.0 had **2,451 passing, one
intentional skip and one failure** out of **2,453**. The Add Recipe Modal assertion at line 304 expected
`router.push('/queue')` and received zero calls. All 23 tests in that unchanged suite passed on
an isolated rerun.

Added **35 tests**, 10 for selection and 25 for Discover. Existing tests were left in place.
The eight focused recommendation suites passed **406 tests**. The integration fixture sent
40 candidates and browsed ranks 41, 42 and 43. Exact-ID checks found zero duplicates across
planned recipes, AI results and revealed matches. Cases exercised owner, authentication, week
and mode transitions, catalog and subscription failures, cache eviction and restoration,
non-shortlisted overrides and deletion, regeneration and plan addition. With the AI fixture
ready, multiple reveals kept its request count at one, added zero plan subscriptions or reads,
and invoked zero data refreshes or writes. Browsing from local evidence also worked with zero
AI requests.

The frozen reporting command passed all **23 tests**.

| Fixture | SHA-256 |
|---|---|
| `development-v1.json` | `bb0d1b868fbeca4e70cc35a7921096255908f499073750446b73c29fdbb586f8` |
| `holdout-v1.json` | `236e31e1ed8e11d4aa3bb2119f28c178f54cf7cc7282867414cf437bf04de237` |
| `holdout-v2.json` | `6005c2f055189540f2fab6550fd97ec36c406ca5b94712996fd3504087875225` |

Historical recall stayed at **100% (64/64)** and holdout-v2 recall at **89.7% (35/39)**.
Development was 12/13 and holdout-v1 was 41/41. There were zero definitive false positives,
zero protected-distinction failures and zero lost previously valid matches. Fixtures, scoring
code and the v4 policy were held fixed.

## Browser verification

Chromium 159.0.8154.6 rendered the actual Discover component, Warm Pantry styles, RecipeCard and
evidence panel on a loopback fixture. Auth, collection and plan data were synthetic. The sole
AI response was intercepted, and the explicit plan addition used a recorded fixture write.
No browser page errors, text clipping or horizontal overflow occurred at any sampled width.

| Viewport | Columns | Original AI cards | Additional batches | Browse AI requests | Browse Firestore reads |
|---|---:|---:|---|---:|---:|
| 390 px | 1 | 3 | 3, then 2 | 0 | 0 |
| 768 px | 2 | 3 | 3, then 2 | 0 | 0 |
| 1440 px | 3 | 3 | 3, then 2 | 0 | 0 |

At every width, the cumulative intercepted AI POST count was **1 → 1** and Firestore
network requests were **0 → 0** across both clicks. Other API requests, outbound requests and
plan writes were also **0 → 0**. Strict Mode had started two subscriptions with one active before
browsing, and both counts stayed fixed. An explicit Add to plan then recorded one synthetic
write against the selected week, updated the plan banner and excluded the added recipe on a fresh
reveal. Changing to a valid week with no positive overlaps displayed the empty state.

Tab and Shift+Tab reached the button with a 3 px focus outline. Space revealed three cards and
retained focus. Enter appended the final two, announced both progress and exhaustion through the
single polite status, and moved focus to the results heading. Native ingredient disclosures
responded to Space and Enter. Long ingredient names wrapped at every width. The browser's scroll
anchoring adjusted the viewport as content entered or left the layout, with zero scripted scroll
calls. The inherited RecipeCard bookmark overlap remains visible at some widths.

Screenshots and the browser log are local synthetic verification artifacts.

| Width | Original cards and control | First batch | Exhausted | Empty |
|---|---|---|---|---|
| 390 | `/private/tmp/mea-4d2-2026-12-03/screens/original-390.png` | `/private/tmp/mea-4d2-2026-12-03/screens/first-batch-390.png` | `/private/tmp/mea-4d2-2026-12-03/screens/exhausted-390.png` | `/private/tmp/mea-4d2-2026-12-03/screens/empty-390.png` |
| 768 | `/private/tmp/mea-4d2-2026-12-03/screens/original-768.png` | `/private/tmp/mea-4d2-2026-12-03/screens/first-batch-768.png` | `/private/tmp/mea-4d2-2026-12-03/screens/exhausted-768.png` | `/private/tmp/mea-4d2-2026-12-03/screens/empty-768.png` |
| 1440 | `/private/tmp/mea-4d2-2026-12-03/screens/original-1440.png` | `/private/tmp/mea-4d2-2026-12-03/screens/first-batch-1440.png` | `/private/tmp/mea-4d2-2026-12-03/screens/exhausted-1440.png` | `/private/tmp/mea-4d2-2026-12-03/screens/empty-1440.png` |

Browser log: `/private/tmp/mea-4d2-2026-12-03/browser.log`.

## Release gates

Under Node 24.19.0, `npm run typecheck`, `npm run lint` and `npm run build` passed. Lint reported
six existing warnings in untouched files. The first post-build `VITEST_MAX_WORKERS=1 npm test`
ran the complete 2,488-test inventory with **2,486 passing, one intentional skip and one
failure**, the same Add Recipe Modal navigation assertion observed before implementation. A fresh
build and full run under Node 24.19.0 and the package-pinned npm 11.19.0 passed with **2,487 passing,
one intentional skip and zero failures**. The full inventory increased by 35 without replacements.

## Separate normalization handoff

Reproduce the 4D.1 case offline against the November 30 snapshot of 288 recipes. Start with
`pressure-cooker-spicy-pork-shoulder` and `smashed-cucumber-edamame-rice-bowl`. Trace the
source line “5 pounds boneless pork shoulder, cut into two or three pieces” through
`prepareGroceryItem` into the recommendation identity
`boneless pork shoulder cut into two or three piece`. Trace the bowl's long Persian-cucumber
prep line, beginning `persian cucumber thinly sliced`, through the same pipeline. Identify
which descriptions are preparation text, which qualifiers encode distinct products, and which
real catalog pairs should match. Compare ranks and evidence before and after any proposed
recommendation-only normalization change.

Add explicit equivalent and protected counter-pairs before tuning. Preserve pork cut,
bone, skin, fat and storage distinctions, cucumber product and preservation distinctions,
and grocery identity and output. Rerun the frozen evaluation, grocery differential and
offline catalog scenario with priority and supporting evidence before considering release.
See the [4D.1 reproduction and artifact paths](MEANINGFUL_INGREDIENT_REUSE_REMEDIATION_2026-12-03.md).
Live model adherence remains a separate verification task. The broader ingredient-aware
recommendation initiative stays open.
