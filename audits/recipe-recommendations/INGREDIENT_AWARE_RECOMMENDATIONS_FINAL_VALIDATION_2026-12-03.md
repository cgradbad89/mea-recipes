# Ingredient-aware recommendations final independent validation

December 3, 2026, America/New_York. Prompt 4E, validation and discovery. Owner decision pending.

## 1. Executive result

**READY FOR CONDITIONAL ACCEPTANCE.** Retain `ingredient-overlap-v3`, API schema 2, and the existing 30 + 10 shortlist. The evidence does not justify Prompt 4D.1. The original plain-canned-tomato false match no longer reproduces. Focused regression, frozen matching, the production build, and the full suite passed. Chromium exercised Discover at 390, 768 and 1440 px. GitHub main, the Vercel production deployment and its assigned alias point to the audited revision.

No material release blocker was demonstrated within the verified boundaries. Product-owner acceptance is required for the unverified live AI path and device behavior, the known matching and culinary limitations, and the separately scoped performance and logging risks. The initiative remains open pending that decision. Actual live AI recommendation requests, provider attempts caused by this audit, and production AI usage-control writes were each **zero**.

## 2. Scope and evidence inventory

| Evidence | Use in this review |
|---|---|
| [PRD](../../PRD.md), [CLAUDE.md](../../CLAUDE.md), [initiative architecture](../../docs/ingredient-aware-recommendations.md), [AI abuse controls](../../docs/architecture/ai-abuse-control.md) | Product invariants, architecture, historical workflow, open backlog and acceptance boundaries. The supplied AGENTS instructions apply. No applicable filesystem AGENTS.md or PROMPT_RULES.md was found in the repository or checked ancestors. |
| [Original independent audit](INGREDIENT_AWARE_RECOMMENDATIONS_VALIDATION_2026-12-02.md), [product form](INGREDIENT_PRODUCT_FORM_REMEDIATION_2026-12-02.md), [normalization and 4B.1](INGREDIENT_NORMALIZATION_REMEDIATION_2026-12-02.md), [offline quality](RECOMMENDATION_QUALITY_EVALUATION_2026-12-03.md) | Original findings, revision and fixture provenance, prior local release verification and evaluation methodology. Previous status labels were checked against the present evidence. |
| Original evidence directory `/private/tmp/mea-rec-audit-574d685`, the existing November 30 catalog snapshot it references, and the recovered 4A/4B replay and line-level artifacts | Exact historical scenario inputs, original and intermediate comparator source, matching retention and reproducible grocery output. The historical snapshot contains 288 shared recipes and 134 projected owner metadata records. It represents November 30, 2026 11:35:48 UTC. |
| `/private/tmp/mea-4d-2026-12-03/artifact-index.json`, procedure, source verification, raw ratings, masked review pool and saved results | All 35 indexed files hash-verified. Replayed original and current ranks with the same recipe contents and plan membership, and independently aggregated the stored scores. Earlier full raw inputs remain private. |
| 4C initiative §15 and recovered local performance and browser logs | Retained cache and CPU measures. Fresh browser interaction checks used a new archived fixture. No large scalability sweep was repeated. |
| Current source and regression suites | Ingredient engine, shared parsing, grocery preparation and categorization, recipe content, shortlist, schema, FlavorGraph, route, Discover, evidence component, cache, owner-scoped userdata, Firebase auth, centralized AI and lease control. Inspected corresponding matching, API, collision, cache, evidence, week-plan, abuse/logging and grocery tests. |

The only deliverable in the repository is this dated, uncommitted report. Snapshot contents, private plan memberships and raw reviewer evidence remain outside version control.

## 3. Verified revisions and deployment

| Reference | Observed |
|---|---|
| Local HEAD, local `main`, tracked `origin/main` before and after | `63f3d69402cbe95bdc50f951cb41e2a463d2f4fa` |
| GitHub current `main` | Authenticated comparison to the full baseline SHA returned identical, 0 ahead, 0 behind, 0 changed files. Sandboxed `git ls-remote` failed DNS. GitHub connector supplied the live branch comparison. |
| Latest Vercel production deployment | `dpl_Dwj8T9WrjoUFA5CsaFfMV1YQAqMd`, `READY`, target production, Git source `main`, full matching SHA, no alias error. Immutable host `mea-recipes-eet1ipyab-folstromjohn-1883s-projects.vercel.app`. |
| Assigned production alias | Lookup by `mea-recipes.vercel.app` returned the same deployment. The deployment's alias list independently included the public alias with no redirect. |
| Public Discover | A single unauthenticated read-only GET to the production `/discover` shell returned HTTP 200. The functional, authenticated recommendation flow is evidenced locally with mocks and emulator tests. |
| Working tree | The original audit, Prompt 4D report, `docs/hub-discovery.md` and `firebase-debug 4.log` were initially untracked. Their starting fingerprints and the two tracked remediation reports were preserved. No tracked or staged changes. |

[GitHub revision](https://github.com/cgradbad89/mea-recipes/commit/63f3d69402cbe95bdc50f951cb41e2a463d2f4fa) · [Vercel deployment](https://vercel.com/folstromjohn-1883s-projects/mea-recipes/Dwj8T9WrjoUFA5CsaFfMV1YQAqMd) · [Production Discover](https://mea-recipes.vercel.app/discover)

| Phase | Revision | Scope |
|---|---|---|
| 1 | `ed5152b5bdbd2298797373e19c8a5d730493d1b9` | Deterministic engine |
| 2 | `409d5a9d7fc51c374a771a5c3def0635d9d58e53` | Version 2 transport, full-collection ranking, ID selection and cache |
| 3 | `574d685904f924afa2c00971e27b50356fb96f71` | Evidence and presentation, original audit comparator |
| 4A | `d6e69eaf92a06922ba3fc6dd7b6bd89755c26f19` | Canned tomato correction and frozen evaluation |
| 4B and 4B.1 | `bda95783d2d29d0836562130fb16c6ca644c3030` | v3 normalization, matching copy, operational release verification |
| 4C | `63f3d69402cbe95bdc50f951cb41e2a463d2f4fa` | Bounded cache, same-week retry, async status and classification-only helper |
| 4D and 4E | Same application revision | Offline evaluation and final independent validation |

There were no newer commits to assess. The deployment metadata and public GET establish release identity and public shell availability. They provide no measurement of deployed Firebase rules, current effective ingredient content, provider calls or recommendation quality.

## 4. Original versus final functionality

Before Prompt 2, the model saw the first 200 shared titles and a truncated plan summary, and the UI anchored model picks by title. The original Prompt 3 audit already had full-catalog ranking, structured schema 2, exact IDs, recommendation evidence, and explicit AI generation. The final implementation preserves those interfaces and makes the following operational and matching corrections.

| Boundary | Original audited Prompt 3 behavior | Final verified behavior |
|---|---|---|
| Form and preparation | Plain canned tomatoes could match loose tomatoes. Selected preparation and package cases regularly missed. | Canned form is visible and separate in verified families. Conservative recommendation-specific rules recover supported preparation, fruit, naming and package equivalents. Unmatched wording communicates comparison uncertainty. |
| Catalog and shortlist | Full eligible collection, 30 overlap + at most ten novelty picks, exact IDs. | Preserved in Existing and Both. Effective title, content and cuisine use the established truthy owner override fallback. Category uses nullish override then by-ID normalization. Planned and duplicate candidate IDs are removed. Zero-overlap candidates remain eligible. |
| Modes and evidence | Existing, New and Both. Local overlap separate from model reason. | Existing with no candidates completes without AI. New uses plan evidence and bounded titles with an empty candidate list. Both can still return ideas for an empty shortlist. Existing picks join exact IDs to the complete local shared/unmatched result, and reasons remain separately labeled. New ideas and generated drafts retain unverified-overlap labels. |
| Title duplicates | Normalized submitted and locally loaded titles. | Server filters submitted/plan/candidate titles and duplicate ideas. Discover checks all loaded shared and effective titles on every display, including cache hits and entries beyond the 500 sent to the API. Exact normalized-title and ID checks leave semantic duplicates possible. |
| Result lifecycle | Same-owner exact memory contexts had no cap. Failed week selection had no same-week retry. | At most ten exact owner-scoped contexts, deterministic LRU, immediate isolation and stale response guards. Explicit Retry replaces the listener for the same week and removes stale current evidence. |
| Recipe and plan actions | Generate, review, create-only publication, Add to Plan and queue staging had explicit actions. | Current mocked UI and emulator suites passed exact-ID navigation, add behavior, draft/method review, collision recovery and normal publication, plus separate enrichment after a successful create. Recommendation generation itself has no recipe persistence. |

The independent replay ranked all 288 loaded recipes before selection. For 12 historical and controlled memberships, it reproduced 3,413 eligible scenario-candidate rows, identical complete arrays when unique inputs were reversed, and 40 unique shortlisted IDs per scenario with planned IDs removed and the top 30 retained. Production order remains weighted score, coverage, shared count, then exact ID, with descending numeric measures.

## 5. Frozen ingredient evaluation

All three fixture byte fingerprints agree with the 4A/4B/4D records and the current tracked tests.

| Fixture | SHA-256 |
|---|---|
| `development-v1.json` | `bb0d1b868fbeca4e70cc35a7921096255908f499073750446b73c29fdbb586f8` |
| `holdout-v1.json` | `236e31e1ed8e11d4aa3bb2119f28c178f54cf7cc7282867414cf437bf04de237` |
| `holdout-v2.json` | `6005c2f055189540f2fab6550fd97ec36c406ca5b94712996fd3504087875225` |

| Set | Comparator TP/FP/TN/FN | Final TP/FP/TN/FN | Recall before → final | Final ambiguous | Final protected failures |
|---|---:|---:|---:|---:|---:|
| Historical challenge (Prompt 3) | 24/0/20/40 | **64/0/20/0** | **37.5% → 100%** | 0 | 0 |
| Development (Prompt 3) | 3/0/11/10 | 12/0/11/1 | 23.1% → 92.3% | 5 | 0 |
| Holdout-v1 (Prompt 3) | 26/0/55/15 | 41/0/55/0 | 63.4% → 100% | 12 | 0 |
| Original protected (Prompt 3) | 0/2/12/0 | 0/0/14/0 | Undefined | 0 | 0 |
| Holdout-v2 (4A comparator) | 5/1/57/34 | **35/0/58/4** | **12.8% → 89.7%** | **23** | 0 |
| 4B protected (4A comparator) | 0/2/10/0 | 0/0/12/0 | Undefined | 0 | 0 |

Every final case reproduced the saved 4B.1 prediction in both directions. Zero direction disagreements, zero overlaps in the 40 ambiguous evaluation pairs, and zero lost previously valid frozen matches versus the 4A predictions. A separate rerun of the existing 4A-to-current line-level retention harness also found zero lost prior shared relationships across the same 12 scenarios. Both retention statements are bounded to the evaluated records. Ambiguous labels remain outside TP/FP/TN/FN. These stratified and synthetic sets do not estimate catalog-wide accuracy.

Code review and targeted probes confirmed ingredient-span isolation, exclusion of invalid/measurement-only rows, first-occurrence display wording, identity deduplication, exact symmetric matching and stable category/weight for verified equivalents. Both directions kept fresh, canned, dried and frozen forms separate on tested controls. Bone, skin, cut and fat percentage/ratio stayed distinct, including with a leading weight quantity. Simple/recognized can measurements converge where the product whitelist supports them. Citrus aliases require explicit whole-fruit evidence. Unknown preparations, alternatives and conflicting form inputs generally keep distinct evidence or abstain within the validated families. The package probes below document a gap in that boundary. The ten approved staple identities and category weights 0/1/3 remain in force.

**Residual misses.** D03 (`2 pinches saffron` / `1 tsp saffron`) falls at the unrecognized unit boundary. V002–V005 omit real reuse for carrot peeling/slicing, cucumber halving, turnip scrubbing and zucchini cubing. These are repeatable omissions in both directions, including common produce. They can understate useful overlap and affect rank without asserting a substitute or changing the grocery list. Accept as documented limitations only with owner agreement and a fresh-case follow-up.

**Additional package probes.** Plain `1 jar roasted red peppers` and `1 cup roasted red peppers` both match at Produce/3, dropping the jar marker. The bare cup line leaves purchase form ambiguous, so the result overstates the available form evidence. This behavior also reproduces at Prompt 3. The corresponding measured-jar example yields no profile. Outside the can whitelist, `1 can cream of mushroom soup` and `canned cream of mushroom soup` retain inconsistent identities (`can …` versus `can canned …`), and both inherit Produce/3. These narrow probes establish a gap in generalized packaging and display claims. They establish neither production prevalence nor a recurrence of the explicit fresh-versus-canned tomato defect. Treat them as concrete IR-10 controls and retain the policy pending stronger source evidence. Three sample measured legacy can lines for diced tomatoes, coconut milk and black beans now recover positive canned evidence. Quantity-after-noun wording such as `Tomatoes 2` and ambiguous `3 cloves` remain limited. Two historical profiles still have no usable evidence, and the partial-plan note operates at recipe level.

## 6. Shared grocery differential

Re-ran the recovered 4A grocery preparation harness with both Git-verified original source and the current tree over the same effective snapshot. Both produced **288 recipes, 3,834 parsed ingredient rows and 3,739 non-null prepared outcomes**. The complete ordered JSON for prepared quantity, unit, name, normalized name, confidence and category produced the same SHA-256 on both sides.

`23949dfc8f1977eb16686b89f141ed24214839af49cc23783963602c333e98b7`

The shared parser, grocery preparation, classifier and recipe content extraction source have identical Git bytes across the compared revisions. Recommendation-specific transformations occur after preparation and do not rewrite grocery identity or source content. Focused grocery boundaries and persistence and the full demo-emulator suite passed. Current production grocery contents were outside the replay.

## 7. Paired offline quality and policy decision

The replay reloaded six byte-verified historical runtime modules and matched both the saved earlier original arrays and the final 4B arrays. Original and current used the same 288 effective recipes, eight previously observed scenarios and four controlled scenarios, with identical plan IDs. The independent aggregate joined raw ratings by the same opaque scenario/candidate key and validated coverage of the 235 review units and the five integer 1–5 scores. Every scenario receives equal weight across its three picks.

The frozen equal-weight rubric asks about meaningful reuse, perishable reuse, culinary compatibility, plan variety and practical weeknight suitability. This is consistent with the original audit's dimensions. Shortlist provenance and rank were masked. Three agents reviewed disjoint groups using full offline recipe detail and consistently judged both policies within each scenario. There was no independent human reviewer or overlapping calibration sample. The recipe text and time evidence seen by reviewers exceed what the actual model receives. Plan role/day intent is unavailable and default role is a proxy. The original historical 3.42/5 judgment set used a different review. Use the newly paired comparison below.

| Measure | Original Prompt 3 | Current |
|---|---:|---:|
| Paired top-three overall | **3.67/5** | **3.77/5** |
| Meaningful / perishable / compatibility / variety / practicality | 3.36 / 3.28 / 4.50 / 3.50 / 3.69 | 3.56 / 3.42 / 4.56 / 3.61 / 3.69 |
| Strong top-three occurrences | 10/36 | 13/36 |
| Strong reviewed opportunities captured | 35/57 | 47/57 |
| Scenarios with at least one strong reviewed opportunity on shortlist | 11/12 | 12/12 |
| Reviewed near-duplicates in top three | 1/36 | 2/36 |
| Mean top-three shared names / weighted score / candidate coverage | 3.19 / 6.31 / 28.3% | 3.58 / 7.92 / 31.6% |

Current versus original was five improved, three tied, four declined, with a descriptive +0.10 and no observed practicality gain. The 47/57 ratio is **the fraction of the 57 strong candidates in the reviewed pool that the current shortlist includes**. Prompt 4D's executive wording can be read as a quality rate. Of 170 reviewed current-shortlist occurrences, 47 were strong and four were near-duplicates. Neither denominator represents an exhaustive rating of the full shortlist population.

The retained comparisons support policy retention. The narrow staple variant averaged 3.73, coverage-first 3.63, storage-form sensitivity and blended coverage 3.81, and diversity rerank 3.80 versus current 3.77. The safe storage sensitivity has the same top-three outcome as the broad trial, driven by C1 alone, where the useful main was already shortlisted. The broad storage rule also catches alternative wording and prose, limiting its validity. The coverage-first trial overrepresented sides, and diversity increased category variety without improving the mean reviewer variety score or the observed top-three near-duplicate count. Blend increased strong top-three picks to 16/36 but changed one shortlist membership and left strong-opportunity inclusion at 47/57. No alternative increased that inclusion. The observed changes leave IR-03 and IR-04 **PARTIALLY VERIFIED** and do not warrant a new scoring implementation.

Useful ingredient overlap can coexist with H4's similar wild-rice soup and weak low-reuse variety picks. Visible dish labels, category novelty, exact title/ID checks and a valid prompt do not establish a complementary meal. A separate bounded role/time or duplicate-policy investigation is warranted only if independent or live evidence demonstrates recurring user harm.

## 8. Live AI authorization and evidence

**NOT VERIFIED.** Separate paid-request authorization was absent. No scenarios were submitted, no recommendation counts, selected recipe IDs or idea outputs were observed, and no production full recipe was generated or published. Live recommendation selection, culinary rubric scores, explanation grounding, semantic duplication, provider availability/retries, latency, usage/cost and production quota effects remain unmeasured. No authenticated production data session or production mutation was needed for this audit.

Source and controlled evidence confirm that AI reasons are free text bounded to 1,000 characters. The prompt treats JSON evidence as untrusted, discourages invented overlap, and forbids claims about pantry stock, leftovers, savings and expiration. The recipe comparison and model reason remain distinct in the UI. Shape checks do not substantiate an unsupported factual claim. Timing and nutrition are absent from the transport. Subjective flavor fit and variety can be judged against the recipe evidence, while claims about stock, quantities, price or expiry need independent facts. Exact title filtering cannot detect paraphrased or renamed duplicates.

If separately authorized later, use up to six logical requests inclusive of failures in authenticated Discover, choose existing scenarios in advance and prefer Both. Include sparse, high/low reuse and same-format or varied-role plans where already available. Record exact existing IDs, idea counts, rubric ratings, factual-claim evidence, semantic duplicates, elapsed time and observable provider/usage effects. Stop on an unexpected operational failure or rate limit. A small authorized sample would still have limited generalizability.

## 9. Cache, retry and design gate

Cache helpers and integration passed 10-context bounds, recency touches, deterministic oldest eviction and explicit regeneration after eviction. Exact keys include owner, week, policy/model identity, mode, request, planned effective content and complete shortlist evidence. Owner transition and sign-out replace the cache, and the new owner scope hides old entries immediately. Attempt identity and per-request abort controllers reject stale token resolution, response parsing, errors and completion cleanup. Current membership, planned content or shortlist evidence changes retire the visible result. Catalog title filtering still runs on an otherwise valid cache hit.

`lib/userdata.ts` calls the existing `onSnapshot(doc(weekPlansPath(uid), weekID))` at `users/{uid}/pantry/root/weekPlans/{weekID}`. Discover uses the active authenticated uid, and its scope and retirement guards admit one current listener. Same-week Retry creates a fresh subscription generation and removes the failed callbacks. Tests also cover synchronous failure, Strict Mode, owner changes, in-flight request abort on subscription failure, and restoration of a completed cached result only after exact recovery. A failed or loading subscription hides old plan evidence and blocks Suggest. Live rules enforcement, token expiry and network reconnect were outside this session.

Actual headless Chromium **159.0.8154.6** exercised the exact committed Discover page, evidence and RecipeCard components, layout and styles in a temporary Git archive. Auth, app data and the selected-week listener used synthetic fixtures. Root telemetry/HubBanner and the dev indicator were suppressed in the archive. Browser requests were intercepted on loopback, and external requests were blocked. The production source tree was untouched.

| Width | Warm Pantry results | Keyboard and async evidence | Shared card finding |
|---|---|---|---|
| 390 px | One column, no horizontal overflow or clipped visible evidence | Retry, status and both disclosures passed | Bookmark hidden at this width by existing styles |
| 768 px | Two columns, no horizontal overflow or clipped visible evidence | Same checks passed | No intersection in this fixture |
| 1440 px | Three columns, no horizontal overflow or clipped visible evidence | Same checks passed | Title text intersects the bookmark for the synthetic “Olive oil and sea salt” card |

One persistent Chromium AX status node retained polite, atomic semantics through loading, selected-week failure, retry and recovery, suggestion loading, success count, empty response and request error. The status stayed quiet on exact-cache restoration. Tab reached Retry with a visible 3 px focus outline, Enter resubscribed to the same week and transferred focus to the week selector. Space activated Suggest, with focus retained through loading and completion. Enter and Space opened the native shared and unmatched disclosures with both AX nodes expanded. Long labels wrapped, the card linked to its exact ID, and the UI dropped a duplicate existing ID and a catalog-title collision in the mocked response. Each width issued three intercepted recommendation POSTs for three explicit actions, with zero automatic/external requests. A second synthetic subscription failure hid ready evidence and disabled the action. No browser page errors were observed. The first harness attempt used an incorrect scoped link locator and timed out. The corrected harness and its additional geometry and failure checks passed.

This tests rendered layout, keyboard handling, DOM and Chromium AX semantics. Actual screen-reader announcements, touch behavior on physical devices and other browser engines remain unverified.

## 10. Security and privacy

| Boundary | Current evidence |
|---|---|
| Authentication and body | `verifyAuthToken` runs before the body reader. Missing/invalid auth returns 401. Strict schema 2 checks bounded strings and arrays, unique IDs, modes and consistency. Malformed, invalid and wrong-version requests return sanitized 400. The reader enforces 256,000 UTF-8 bytes including streamed bodies and returns 413 when oversized. |
| Request and response limits | At most 21 planned recipes, 40 candidates, 500 submitted titles and three results per bucket. Optional browser evidence is trimmed deterministically without changing required IDs/counts/scores. Server filters exact chosen IDs, planned IDs and duplicates. New ideas use canonical categories. |
| Processing and spend | Server consumes bounded submitted evidence and ingredient-seeded FlavorGraph, with inherited property names filtered at the route boundary. It performs no recipe/plan reads or direct recipe persistence. One centralized `generateAIObject` logical call when needed uses the server-verified uid and the existing Firestore-backed lease. Existing mode with an empty shortlist does no AI work. |
| Failure handling | Mocked requests reproduced 401, 400, 413, 429 with `Retry-After`, and fixed 500 responses. The configured generation guard allows 20 calls per ten minutes, 60 per UTC day, two concurrent leases, a 90 s deadline, 5,000 output tokens and at most one provider retry. The global daily ceiling is 500. Route tests and isolated emulator checks establish repository behavior. |
| Corrected exception helper | `safeErrorLogDetails` returns only `{type: 'Error' | 'NonError'}`. Tests include message text formatted as frames, custom names, provider-shaped errors and a throwing stack getter. Recommendation catches emit fixed log events and the classification. Centralized structured AI diagnostics use bounded and selected metadata. |

**Direct nutrition logging, P2 separate privacy maintenance.** The batch summary in `app/api/nutrition-revalidate/route.ts` logs recipe IDs, titles, macro differences and unresolved ingredient lines, including on authenticated dry-run. `lib/nutritionEngine.ts` can also emit bounded USDA query previews and canonical-lookup names. Interactive food queries can be personal information. Code proves those fields can reach a log sink when the paths run. Access scope, retention and actual production contents are unknown. This is outside recommendation request processing but merits timely field minimization. There is no evidence of actual production disclosure or of credentials emitted on the reviewed nutrition paths.

**AI lease-release logging, P3 separate maintenance with a direct recommendation dependency.** `lib/aiAbuseControl.ts` logs the caught `Error.name` on lease release failure. It omits stack/message/prompt/UID, but the name is read directly and is not allowlisted or bounded. The path is reachable only after acquisition and release failure, and the lease expires at the class deadline plus 30 seconds. It remains an avoidable exception-field exposure and a possible temporary concurrency delay. Confirm the real error shape with a controlled failure and replace raw names with a fixed classification in separate work. Treat it as a recorded acceptance condition rather than evidence of an actual production disclosure. No private production logs, rules or live usage records were accessed.

## 11. Performance

The ten-entry LRU addresses unbounded context retention. Prompt 4C's comparable data estimates 1,397,402 serialized bytes for ten historical-size entries versus 8,266,337 for 60 prior entries. At 5,000 synthetic recipes the comparable estimates are 1,611,995 versus 9,658,249 bytes. These describe serialized content volume. Browser heap retention, long-session memory and production-device timing remain unmeasured.

At 288 historical recipes, 4C measured Node profile construction at 66.87/68.67 ms median/p95 and rank plus shortlist at 0.35/0.52 ms. Chromium development measurements of profile plus title index were 61.3/62.2 ms, with cache restoration and layout 7.5/8.3 ms. At 5,000 synthetic recipes, Node profiles reached 705.67/761.30 ms and Chromium profile/index 477.3/500.8 ms. The historical profile work crosses a 50 ms desktop frame-blocking investigation threshold, with development hydration and Strict Mode included in separate startup long tasks. Profile build remains synchronous when loaded recipe or metadata inputs change. The application revision is identical to 4C, so this review checked the existing measurements and cache behavior without repeating the scale experiment. Profile present-catalog production cold start, on-device and metadata-refresh costs separately before choosing any implementation.

## 12. Build and regression gates

Runtime `Node 24.19.0` from `/opt/homebrew/opt/node@24/bin`, installed npm 11.17.0, existing dependencies. The package metadata declares npm 11.19.0.

| Gate | Actual result |
|---|---|
| `npm run typecheck` | Passed. |
| `npm run lint` | Passed. Zero errors, six inherited warnings (five image warnings and one unused ESLint suppression). |
| `npm run build` | Passed on the first attempt, Next.js 16.3.1 Turbopack, 32/32 static pages. Neither the earlier font-download error nor Turbopack binding failure recurred. |
| Frozen command below | 16 passed, zero skipped/failed, one file. |
| Focused command below, default sandbox | 420 passed, 38 skipped during setup, zero individual failures and one failed suite. Grocery persistence could not reserve a loopback port (`listen EPERM 127.0.0.1`). |
| Same focused command with approved emulator loopback | **458 passed, zero skipped/failed, 17 files.** |
| `VITEST_MAX_WORKERS=1 npm test` after build with approved emulator loopback | **2,347 passed, one intentional skip, zero failed, 2,348 total.** 141 passed files and one intentionally skipped file. The skip is the controlled M-04 nutrition apply. The known Add Recipe navigation timing failure did not recur. |
| `git diff --check` and `git diff --cached --check` | Passed. Zero new or modified application tests. |

```sh
export PATH="/opt/homebrew/opt/node@24/bin:$PATH"
MEA_INGREDIENT_EVALUATION_REPORT=1 VITEST_MAX_WORKERS=1 npm test -- \
  tests/recipeIngredientOverlapEvaluation.test.ts --disableConsoleIntercept
VITEST_MAX_WORKERS=1 npm test -- \
  tests/recipeIngredientOverlap.test.ts tests/planSuggestionCandidates.test.ts \
  tests/planSuggestionsRoute.test.ts tests/discoverRecipeCollision.test.tsx \
  tests/planSuggestionIngredientEvidence.test.tsx tests/planSuggestionCache.test.ts \
  tests/weekPlanState.test.tsx tests/apiRequest.test.ts tests/aiAbuseCoverage.test.ts \
  tests/aiBoundaryCoverage.test.ts tests/aiAbuseControl.test.ts \
  tests/groceryItemPreparation.test.ts tests/groceryCategories.test.ts \
  tests/groceryIngredientBoundary.test.ts tests/ingredientParser.test.ts \
  tests/recipeContent.test.ts tests/groceryRecipeAddOrchestration.test.tsx \
  tests/groceryPersistence.test.tsx
npm run typecheck
npm run lint
npm run build
VITEST_MAX_WORKERS=1 npm test
```

## 13. Finding-by-finding closure matrix

Original severities are retained. "Resolved" dispositions cover the recorded defect and validated scope. Separate maintenance items and residuals below stay visible for owner acceptance.

| Finding and original issue | Original severity | Remediation | Current verification | Residual risk | Classification | Closure recommendation and required follow-up |
|---|---|---|---|---|---|---|
| **IR-01** Plain can treated as fresh tomatoes | P1 | 4A `d6e69ea`, extended 4B `bda9578` | P01 and independent bidirectional probe distinguish fresh Produce/3 from canned Canned & Jarred/1. Protected suites pass. | Unverified package vocabulary remains, tracked under IR-10. | **RESOLVED** | Close the original collision on approval. Retain protected controls and separate package work. |
| **IR-02** Preparation wording hides reusable ingredients and additional copy implies another purchase | P2 | 4B `bda9578` | All 30 historical prep cases now match. New text describes unmatched comparison and packaging uncertainty. Scoped aliases and displayed first names verified. | D03 and V002–V005 miss safe reuse. Other untested wording may reduce matches. | **ACCEPTABLE DOCUMENTED LIMITATION — PROPOSED** | Accept the scoped correction and disclosed omissions. Track fresh-case normalization review with protected controls. |
| **IR-03** Overlap and label novelty allow irrelevant or near-duplicate choices | P2 | 4B evidence improvement. 4D/4E offline evaluation at `63f3d69` | Paired 3.67 → 3.77 and 47/57 strong reviewed opportunities. Near-duplicates remain 2/36 among current top-three picks. | Actual AI selection, semantic new-idea duplication, role/time fit and reasons are unverified. | **PARTIALLY VERIFIED** | Retain v3. Accept the live evidence gap explicitly or request a bounded live study. Keep the finding visible pending stronger evidence. |
| **IR-04** Category/perishability proxy and staple variants distort priority | P2 | 4D/4E offline evaluation at `63f3d69` | Approved weights and staples confirmed. Exact staple suppression and storage/rank trials did not demonstrate material gain. | Frozen/shelf-stable examples and staple spellings still affect ordering. Storage, expiry and inventory cannot be inferred. | **PARTIALLY VERIFIED** | Retain weights and ten staples. Revisit only with source-valid and independent quality evidence. |
| **IR-05** Unbounded cache and costly synchronous profile computation | P2 | 4C `63f3d69` | Ten active-owner exact contexts, LRU, eviction and owner reset pass. Historical-size desktop profile/index exceeded 50 ms. | Device responsiveness and retained heap remain unmeasured. | **PARTIALLY VERIFIED** | Close the retention defect on approval. Keep computation and actual-device traces in a standalone P2 investigation. |
| **IR-06** Missing asynchronous status announcements and inconsistent focus | P2 | 4C `63f3d69` | Stable status and keyboard behavior reproduced in Chromium at three widths. Automated integration passed. | Spoken behavior and physical-device input are unverified. | **PARTIALLY VERIFIED** | Accept the verified implementation with an explicit device/AT follow-up. |
| **IR-07** Arbitrary exception text could survive stack filtering | P2 | 4C `63f3d69` | Helper and recommendation catches tested with fabricated frames, custom names and stack getter. Classification only. | Neighboring direct nutrition logs and the shared lease-release log still warrant separate review. | **RESOLVED** | Close the specific helper defect on approval. Track both residual log paths separately. |
| **IR-08** Shared RecipeCard title and bookmark collide | P3 | Inherited. No remediation revision. | Fresh 1440 px screenshot and geometry reproduce title/control intersection. Evidence panel remains readable. | Card titles can be partly obscured at desktop widths in shared-card placements. | **SEPARATE MAINTENANCE RECOMMENDED** | Keep the defect open as shared-card maintenance with a separately approved design fix. |
| **IR-09** Reselecting a failed current week does not retry | P3 | 4C `63f3d69` | Same-week Retry, single listener, retired callback suppression and stale-evidence removal passed in tests and Chromium. | Live Firestore disconnect, token expiry and deployed rules remain unverified. | **RESOLVED** | Close the defect on approval. Retain owner/week recovery tests. |
| **IR-10** Legacy packaging and source notation omit or misstate ingredient evidence | P3 | 4A `d6e69ea` and 4B `bda9578` | Historical package set recovered 10/10. Recovered can examples and narrower remaining jar/unknown-can cases reproduced. Shared grocery output stayed identical. | Non-whitelisted form, quantity-after-noun and legacy source gaps can omit overlap or overstate form certainty. | **ACCEPTABLE DOCUMENTED LIMITATION — PROPOSED** | Accept the verified scope with explicit residuals. Track the exact jar/can controls and source defects in separate evidence-first work. |

## 14. Separate maintenance backlog

These are recommendations for owner review. No backlog status was changed.

| Priority | Standalone work item | User impact and suggested acceptance evidence |
|---|---|---|
| P2 | **Minimize direct nutrition logging** | Routine diagnostics can retain titles, unresolved ingredient text and personal lookup terms. Inventory sinks/retention with authorization, replace payload fields with bounded events/counts and verify using synthetic sensitive text. |
| P2 | **Profile Discover on the current effective catalog** | Main-thread normalization can delay first interaction or metadata refresh on slower devices. Trace production-build cold start and metadata refresh on desktop and representative mobile. If recurring, evaluate exact-content profile reuse with frozen matching and stale-context gates. |
| P2 | **Verify Discover with physical devices and screen readers** | Spoken status transitions and predictable navigation are not established by desktop Chromium AX. Exercise Retry, focus, status changes and both disclosures using a physical mobile browser with VoiceOver or TalkBack, plus a representative desktop screen reader. |
| P2, separately authorized | **Validate production recommendation quality** | Check selection, practical fit, factual reasons and semantic duplication with up to six read-only logical requests if the owner authorizes a live sample. Revisit IR-03 and IR-04 only with the resulting evidence. |
| P3 | **Sanitize AI lease-release failure logs** | Rare release failures can log arbitrary error names and temporarily hold a lease. Preserve release/expiry behavior and validate a fixed or finite allowlisted classification through an isolated failure case. |
| P3 | **Resolve Add Recipe success-navigation timing** | A historical click can precede the parent state update. This run passed. Reproduce the event order, distinguish assertion timing from a real click loss, and stabilize the inherited behavior without weakening explicit publication. |
| P3 | **Fix the shared RecipeCard bookmark intersection** | A desktop title can be partly covered. Obtain design approval for a control gutter and verify keyboard, long titles and shared card placements at representative widths. |
| P3 | **Audit residual preparation and legacy purchase forms** | Some reusable ingredients are omitted, and a narrow plain-jar case can overstate form certainty. Use D03, V002–V005, unsupported can labels, measured/ordinary jars and source syntax as seed controls, with fresh independent cases and grocery parity before considering rule changes. Keep source stubs and ambiguous composites separately tracked. |

## 15. Residual risks and unavailable evidence

- Current owner-effective production catalog, ingredient text, overrides and week assignments were not read or compared. Historical scenario membership is recoverable for the replay, but actual per-week role/day intent and unobserved older history remain unavailable.
- Actual authenticated production recommendation execution, quality, provider/model runtime availability, live errors, retries, cost and usage control enforcement remain unverified. Same applies to actual deployed Firestore rules and production sync/re-authentication.
- Targeted fixture and replay results have limited generalizability. There is no population matching estimate, independent human culinary rating or inter-rater calibration.
- Chromium viewport and AX evidence establishes local rendering and semantics. Actual spoken behavior, representative Safari/other browser behavior and physical-device latency are unverified.
- Production logging payloads, retention and actual disclosure remain unverified. The two residual direct logging paths are concrete code observations.
- The temporary evidence directory is host-local and may be removed by system cleanup. The durable records below retain redacted conclusions and reproduction anchors.

## 16. Domain verdicts and readiness

| Domain | Verdict | Basis |
|---|---|---|
| Deterministic matching correctness | **PARTIAL** | Approved frozen and protected controls pass. Reproducible preparation misses and limited package-form evidence remain outside those matrices. |
| Recommendation integration | **PASS** | Source, replay, mocked browser/API and demo-emulator regressions establish ranking, ID/mode/title behavior and adjacent write workflows. |
| Offline recommendation usefulness | **PARTIAL** | Paired shortlist opportunity improves. Quality gains vary across plans, and near-duplicates and role/time limitations persist. |
| Live AI recommendation quality | **NOT VERIFIED** | Zero logical paid requests and no live recommendation response. |
| Security and privacy | **PARTIAL** | Auth, bounds, limiter and corrected helper pass locally. Lease-release logging remains on a shared dependency, with separate direct nutrition exposure and no live rules/log evidence. |
| Operational reliability | **PASS** | Owner/cache/listener/request invariants pass source, mocks and controlled browser checks. Live network or auth recovery remains unmeasured. |
| Performance | **PARTIAL** | Bounded retention verified. Prior profiles exceed the investigation threshold at historical scale, with present-catalog device and production traces outstanding. |
| Accessibility | **PARTIAL** | Local keyboard and Chromium AX checks passed. Shared-card collision reproduced, and physical-device and assistive-technology checks remain open. |
| Deployment | **PASS** | Expected GitHub SHA, Vercel READY production deployment, alias assignment and public shell response verified. |
| Documentation completeness | **PARTIAL** | This report reconciles findings and supplies exact owner-review edits. PRD and initiative status still require owner action, and two historical reports are only local. |

**Overall recommendation: READY FOR CONDITIONAL ACCEPTANCE.** The observed feature behavior supports ongoing use of the current production implementation and policy. Live AI and the remaining platform risks require an explicit owner decision. No material release blocker was identified. Only the product owner can approve closure or require more validation first.

## 17. Product-owner acceptance checklist and proposed documentation updates

- [ ] Approve or decline conditional acceptance for `63f3d69402cbe95bdc50f951cb41e2a463d2f4fa`, with `ingredient-overlap-v3`, schema 2, the 30 + 10 allocation and existing weights.
- [ ] Record whether to accept the live AI evidence gap or separately authorize up to six logical requests before closure. Keep live quality **NOT VERIFIED** until observed.
- [ ] Accept or request further evidence for IR-02 and IR-10 normalization, IR-03 and IR-04 offline limits, IR-05 profile cost, IR-06 device/AT gap and the separate IR-08 shared-card defect.
- [ ] Accept the documented privacy conditions or request logging follow-up before closing. Assign separate work for direct nutrition and lease-release logs.
- [ ] Decide whether current-catalog and real-device measurements are preconditions or separate maintenance. Confirm owners and priorities for the work in §14.
- [ ] Approve durable retention of the earlier redacted reports and the final report. Record the acceptance date and update only the approved PRD and initiative entries below.

### PRD.md changes proposed for owner approval

- In **§5.27**, append: “Final independent validation on December 3, 2026 verified the `63f3d69402cbe95bdc50f951cb41e2a463d2f4fa` production deployment and reproduced the schema-2 integration, ten-context owner-scoped LRU and local regression gates. The historical challenge matched 64 of 64 positives and rejected all 20 negatives. Holdout-v2 recall was 89.7% with zero definitive false positives. The 3,834-row historical shared grocery differential was identical. Retain `ingredient-overlap-v3`. Live AI quality remains NOT VERIFIED.” Link [the final report](INGREDIENT_AWARE_RECOMMENDATIONS_FINAL_VALIDATION_2026-12-03.md) from PRD with its repository-relative path `audits/recipe-recommendations/INGREDIENT_AWARE_RECOMMENDATIONS_FINAL_VALIDATION_2026-12-03.md`.
- In **§6**, replace the sentence “Prompt 4 still needs to evaluate live reason quality.” with “Live recommendation reasons, selection and ideas remain NOT VERIFIED. Prompt 4E made zero paid production requests.” Expand the existing package note with “Plain jar wording can lose purchase-form information, and unsupported canned products can retain separate can-wording identities. D03 and V002–V005 still omit safe reuse. See the final validation report.” Add “Discover profile construction remains synchronous. Cold-start and metadata-refresh work on the current catalog, physical-device accessibility, shared RecipeCard bookmark layout and residual direct logging are tracked separately.”
- In **§7**, update only the Prompt 4 end-to-end validation row after the owner decision. If accepted as proposed, set status to **“Conditionally accepted (owner decision date)”** and use “Technical and offline gates verified at `63f3d69`. Retain `ingredient-overlap-v3` and schema 2. Live AI quality remains NOT VERIFIED. Residuals and separate work are recorded in the final validation report.” Keep the links to initial and remediation evidence. Add separately approved backlog rows using the work item names and P2/P3 priorities in §14 with **Backlog** status. In the Prompt 3 row, replace “Prompt 4 remains open.” with “See the Prompt 4 row for end-to-end validation and owner acceptance.” Preserve the Prompt 1–3 completion dates.

### docs/ingredient-aware-recommendations.md changes proposed for owner approval

- Add top-table rows for **4C** “Cache, retry, async status and exception log remediation” / “Implemented and verified locally at `63f3d69`”, **4D** “Paired offline culinary evaluation” / “Retain v3, live quality NOT VERIFIED”, and **4E** “Independent final validation” / “READY FOR CONDITIONAL ACCEPTANCE (December 3, 2026)”. After recorded acceptance, update the top-level Prompt 4 status to **“Conditionally accepted (owner decision date)”** if that is the decision.
- Append **§16 Prompt 4D and 4E final validation** with: “The paired original/current top-three culinary score was 3.67/5 versus 3.77/5, with five scenarios improved, three tied and four declined. The current shortlist included 47 of 57 strong reviewed opportunities and at least one in every scenario. Retain `ingredient-overlap-v3` and schema 2. Final verification reproduced 2,347 passed tests, one intentional skip, the 3,834-row grocery differential and the established frozen matching results. Chromium verification covered 390, 768 and 1440 px. Live AI quality and actual screen-reader/device behavior remain unverified. Residual work and the product-owner decision are recorded in the final validation report.” Link both the 4D and final reports from that section and retain the original phase history.
- Retain the original `INGREDIENT_AWARE_RECOMMENDATIONS_VALIDATION_2026-12-02.md` and 4D `RECOMMENDATION_QUALITY_EVALUATION_2026-12-03.md` as durable reviewed evidence, alongside the already tracked product-form and normalization reports. Preserve their original bytes. The 4D denominator clarification belongs in new documentation. Adopt the final report after review. Keep private snapshots, logs and raw ratings out of Git.

## Session record

Private validation artifacts are under `/private/tmp/mea-4e-2026-12-03/`. Gate logs are `typecheck.log`, `lint.log`, `build.log`, `frozen.log`, `focused.log`, `focused-loopback.log` and `full.log`. Reproduction evidence includes `initial-sha256.txt`, `frozen-summary.json`, `grocery-original.json`, `grocery-current.json`, `grocery-independent-match-retention.json`, `replay.cjs`, `replay-summary.json`, `matching-probes.cjs`, `matching-probes.jsonl`, `legacy-rows.cjs` and `legacy-rows.json`. Browser evidence includes the temporary `browser-app/` archive, `browser-check.cjs`, `browser.log`, `browser-server.log`, the two earlier numbered attempt logs for each, and `screens/retry-{390,768,1440}.png` and `screens/expanded-{390,768,1440}.png`. Normal build/test outputs use existing ignored locations.

Design gate: existing UI independently verified. Commit: none. Deployment and data mutation by this session: none. Zero paid live AI responses or usage effects, no production recipe, meal plan, preference or quota writes. No closure or publication action was taken.

```text
Files modified: none
Files created: audits/recipe-recommendations/INGREDIENT_AWARE_RECOMMENDATIONS_FINAL_VALIDATION_2026-12-03.md — final validation; /private/tmp/mea-4e-2026-12-03/ — local scripts, logs, checksums and synthetic screenshots
Tests: 0 new / 2348 total (2347 passed, 1 intentional skip, 0 failed; focused 458 passed, frozen evaluation 16 passed)
Build: PASSED
Deployment: committed and pushed to main (no)
PRD.md updated: no — validation only, proposed closure and backlog edits await product-owner approval
Unverifiable items: authenticated live recommendations, claims, semantic duplicates, provider/retry/latency/cost/usage behavior, current production effective data, deployed Firestore rules, private production logs, physical devices and screen readers, current-catalog production performance, population matching accuracy and human culinary agreement
Anything deferred or not completed: product-owner acceptance, live AI validation, current-catalog profiling, direct nutrition and lease-release log work, physical-device/AT checks, shared-card bookmark fix, inherited Add Recipe timing, residual normalization, and approved documentation retention/updates
```
