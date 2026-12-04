# MEA Recipes — Final user-focused recommendation validation

Prompt 4E.1 · December 3, 2026 · America/New_York

**READY FOR CONDITIONAL ACCEPTANCE.** The historical owner scenario now surfaces two exact boneless pork shoulder matches ahead of the seasoning-heavy bowl. The bowl remains available for variety. Discover provides useful alternatives from the full positive-match ranking, with explicit ingredient evidence and no additional AI or database calls when browsing. The owner has yet to confirm the experience in their current collection, and actual live AI selection and reasons remain **unverified**. The initiative stays open pending the owner's decision. This validation identified no new material defect that warrants reopening recommendation development.

## 1. Revision and scope

| Surface | Verification |
| --- | --- |
| Local and remote | Local `main`, tracked `origin/main`, and a fresh `git ls-remote origin refs/heads/main` returned `1d12d0fcb95c1285f20702d54e2add96476b8098`. |
| Vercel production | The production alias resolved to `dpl_F3xSsB5imhBkwMzQNnYBAF8syw86`, target production, state READY, Git branch `main`, and the same full SHA, with no alias error. The public Discover shell returned HTTP 200. [Production Discover](https://mea-recipes.vercel.app/discover) |
| Policy and contracts | `ingredient-overlap-v5`, weights 3 priority / 1 supporting / 0 staple, priority-first ranking, schema 2, 30 overlap + 10 variety shortlist, ten-entry owner-scoped LRU, up to three local matches per press, and explicit-only AI generation. The selected-week path remains `users/{uid}/pantry/root/weekPlans/{weekID}`. |

Reviewed the PRD and repository workflow, initiative §§16–18, prior final audit and closure matrix, meaningful reuse remediation, Show more validation, v5 normalization, and prior culinary rubric. The session's supplied AGENTS instructions applied. The seven requested modules were inspected, including the actual Discover handler and evidence renderer, the transport and AI route, and the ranking, shortlist, paging and cache helpers. No application source, UI, tests, dependencies, infrastructure, production plans or recipes changed. Work stayed on `main` and the report is uncommitted.

## 2. Independent historical owner-scenario replay

Replayed one planned recipe, **Pressure-Cooker Spicy Pork Shoulder**, against all 288 recipes in the effective November 30 snapshot. The snapshot's archived catalog and overrides were reused. The comparison used Git-verified v4 engine and selector bytes at `cd5dd91563ce3b91ad8746ad49aefaa4f7dd68bc` and v5 at the audited SHA. Both ranked 287 unplanned recipes and took 40 shortlist entries. Every candidate came from the historical catalog. Snapshot SHA-256 was `8068ce3067852ccb7d8c079c767c732d3c960d3ef2e9b5b8c6f0ee74e8bb8075`.

| Historical candidate | v4 rank | v5 rank | v5 priority / supporting | v5 score | AI shortlist v4 → v5 |
| --- | ---: | ---: | ---: | ---: | --- |
| Pressure-Cooker Easy Pork Posole | 94 | 1 | 1 / 0 | 3 | Out → in |
| Pressure-Cooker Garlicky Cuban Pork | 222 | 2 | 1 / 0 | 3 | Out → in |
| Smashed Cucumber Edamame Rice Bowl | 1 | 3 | 0 / 5 | 5 | In → in |

The planned line is “5 pounds boneless pork shoulder, cut into two or three pieces.” Posole calls for “1/2 pound boneless pork shoulder, cubed” and Cuban pork calls for “1 4- to 5-pound boneless pork shoulder, cut into 4 pieces.” The v5 engine projects all three to the same exact `boneless pork shoulder` identity, in Meat & Seafood with weight 3. The count of distinct priority matches sorts first, followed by weighted score, coverage, shared count and recipe ID. Five supporting points therefore leave the bowl below each pork match. The pork dishes replaced Honey Butter Glazed Carrots and Slow Cooker Hot Honey Chicken in this shortlist. Two priority candidates leave the existing AI fallback guidance in effect.

Rendered the current evidence component offline from the actual replay's overlap objects. Both pork cards say “1 priority ingredient match” and retain their authored ingredient descriptions. The bowl says “No priority ingredient matches.” It shows five other shared ingredients: soy sauce, rice vinegar, sesame oil, honey and sesame seeds. The pork plan's Persian cucumber line includes an explicit fallback to sliced cucumbers of an unspecified variety. The bowl's exact Persian cucumber therefore does not match that line. Exact product matching preserves qualifiers such as bone, skin and variety where applicable. Whether another cut, cucumber variety, or product would work as a substitution is a separate cooking decision.

## 3. Owner observations and recommendation usefulness

The prior owner observation was that a cucumber-edamame bowl surfaced for a pork plan because of seasoning and pantry overlap. No new owner feedback, owner-generated results or owner screenshots were supplied in this session. The exact replay establishes an improvement in deterministic ranking and the choices available to the AI in this snapshot. Current owner-effective collection availability, actual AI selection, and the owner's preference remain unverified. This audit caused **zero paid production AI requests, zero provider attempts, zero AI usage-control writes and zero production recipe or plan writes**.

- **Meaningful reuse and practicality.** Posole is a plausible way to use a small amount of remaining raw shoulder because it calls for half a pound. Its recorded 30 minutes prep and 15 minutes cook are recipe metadata. The Cuban pork recipe calls for a four- to five-pound shoulder, making it a plausible alternative use of a large raw portion or a different meal choice. Reuse depends on how much remains after planning the original five-pound recipe. The cards establish a shared purchase identity and provide no calculation of available portions or whether already cooked pork can replace the listed ingredient.
- **Weekly variety and fit.** Mexican posole changes the format to soup. Cuban pork changes cuisine while repeating both the main protein and the pressure-cooker format. Either may be useful, and choosing both would make this three-dish set pork-heavy. The cucumber-edamame bowl, with a different protein source and meal format, is a plausible way to add variety. Its overlap is supporting-only. This qualitative reading applies the earlier rubric's reuse, compatibility, variety and weeknight practicality dimensions. Actual day and role intent, available cooking time and the owner's taste were unavailable. No numeric culinary score or balanced-menu claim is assigned to the candidates.
- **Alternatives.** The replay yields 68 positive browse candidates before excluding AI results, up from 66. Twenty-eight are beyond rank 40 and 30 are outside the actual shortlist. If the three historical leaders are treated as displayed IDs solely to illustrate filtering, 65 remain. The first three then are Korean Bulgogi Beef Bowls, Miso Glazed Eggplant and Gochujang Noodles with Crispy Tofu. The latter two offer an avenue to vary the protein or meal format even though their shared evidence is supporting-only. Positive overlap ranks the alternatives by reuse. The pool does not measure fit or balance for a full week.
- **Explanation.** The card wording separates the substantial pork match from pantry evidence and describes unmatched ingredients as comparisons with the plan. The full ingredient-type and pantry explanation sits above the existing AI cards, so someone browsing before generation sees local attribution and the card labels without that extra context. Owner comprehension of that path is unverified. This observation belongs in the owner check for the existing presentation.

## 4. Show more matches

The implementation and current focused regressions agree with the existing Chromium evidence.

| Requested behavior | Result and evidence |
| --- | --- |
| Batches and preservation of original cards | The handler reveals three additional cards per press when at least three remain and the exact remainder at exhaustion. The original AI cards stay in their own section. Existing and Both support browsing before generation, after an empty result, and after an AI error. |
| Full-catalog ranking and shortlist boundary | The current memoized full ranking drives browsing. The AI request keeps its maximum of 40. An integration fixture browses ranks 41–43. The historical replay independently exposes positive candidates outside the shortlist. |
| Eligibility and attribution | Exact IDs exclude planned and displayed AI recipes and deduplicate candidates. Missing recipes drop out of the effective ranking. Positive supporting-only matches qualify. Zero-overlap recipes stay eligible for the AI path and are excluded from browsing. The local section explicitly attributes its order to ingredient reuse and identifies the matches as deterministic. |
| Context and freshness | Active owner, selected week, mode and exact context scope the reveal count. Auth and subscription loss retire the visible evidence. Effective recipe text and metadata rebuild the ranking. Tests cover override changes and deletion outside the shortlist even when the AI cache key stays constant. Cache restoration supplies the restored AI exclusion set. |
| Request and write effects | The browse handler only changes local reveal state. Prior intercepted Chromium runs held AI POST count at 1 → 1, Firestore requests at 0 → 0, and subscriptions and writes unchanged across reveals. The integration tests also exercise browsing with zero AI requests. Explicit Add to plan is a separate action and updates existing selected-week membership. |
| Existing design gate | Reused Chromium 159.0.8154.6 at 390, 768 and 1440 px from 4D.2 and the v5 follow-up at 390 and 1440 px from 4D.3. Prior fixtures exercised the 1/2/3-column layout, 3+2 reveal, focus retention and handoff, polite announcement, ingredient disclosures, empty and exhausted states, and attribution. The v5 evidence shows the priority/supporting display. Source diffs and current integration tests were sufficient for this targeted review. The inherited desktop shared-card title/bookmark overlap remains. |

Prior browser sessions used synthetic data and intercepted AI. Physical devices, actual screen-reader speech, and the owner workflow were outside that evidence. See [4D.2 browser evidence](SHOW_MORE_MATCHES_VALIDATION_2026-12-03.md#browser-verification) and [4D.3 v5 browser evidence](PRIORITY_INGREDIENT_NORMALIZATION_2026-12-03.md#design-gate-and-browser-evidence).

## 5. Regression and build

Runtime was Node **24.19.0** from `/opt/homebrew/opt/node@24/bin`, using its installed npm **11.17.0** and existing dependencies. The package declares npm 11.19.0. No tests were added or changed. The commands follow.

```bash
VITEST_MAX_WORKERS=1 npm test -- tests/recipeIngredientOverlap.test.ts tests/recipeIngredientOverlapEvaluation.test.ts tests/planSuggestionCandidates.test.ts tests/planSuggestionsRoute.test.ts tests/additionalPlanMatches.test.ts tests/discoverRecipeCollision.test.tsx tests/planSuggestionIngredientEvidence.test.tsx tests/planSuggestionCache.test.ts
MEA_INGREDIENT_EVALUATION_REPORT=1 VITEST_MAX_WORKERS=1 npm test -- tests/recipeIngredientOverlapEvaluation.test.ts --disableConsoleIntercept
npm run typecheck
npm run lint
npm run build
VITEST_MAX_WORKERS=1 npm test
```

| Gate | Result |
| --- | --- |
| Eight requested focused suites | 449 passed, 0 skipped, 0 failed. |
| Frozen reporting suite | 63 passed, 0 skipped, 0 failed. |
| Typecheck, lint, build | Passed. ESLint reported six existing warnings and zero errors. Next.js 16.3.1/Turbopack compiled and generated 32 static pages. |
| Full suite, initial sandboxed run | 2,423 passed, 107 skipped, 1 failed test across seven failed files, 2,531 total. The environment rejected `listen 127.0.0.1` with `EPERM`; affected Firestore suites could not initialize. Retried the same command with approved demo-emulator loopback access. |
| Full suite, approved loopback run | 2,530 passed, one intentional skip, 0 failed, 2,531 total in 142 passed and one skipped test file. The skipped controlled M-04 nutrition apply is opt-in and remained disabled. |

Frozen results were historical **64/64 (100%)**, development v1 **12/13 (92.3%)**, holdout v1 **41/41 (100%)**, and holdout v2 **35/39 (89.7%)**. All six sets shared with the archived v4 reporting run retained every case's match decision. There were **zero definitive false positives, zero protected-distinction failures and zero lost previously valid matches**. The owner replay also lost zero shared identities. All 33 definitive targeted cases passed bidirectionally (11 matches and 22 protected non-matches). The three ambiguous cases PP20, PP35 and PP36 remained unmatched. D03 and V002–V005 are pre-existing misses.

| Frozen fixture | Verified SHA-256 |
| --- | --- |
| `development-v1.json` | `bb0d1b868fbeca4e70cc35a7921096255908f499073750446b73c29fdbb586f8` |
| `holdout-v1.json` | `236e31e1ed8e11d4aa3bb2119f28c178f54cf7cc7282867414cf437bf04de237` |
| `holdout-v2.json` | `6005c2f055189540f2fab6550fd97ec36c406ca5b94712996fd3504087875225` |
| `priority-preparation-v1.json` | `a1641195e70b3ede521d0887c52eb1bb2b8559a249ea460b509f75eab7f53ecf` |

Reviewed the recorded grocery differential for 288 recipes, **3,834 rows**, 3,739 non-null preparations, and identical complete ordered output digest `23949dfc8f1977eb16686b89f141ed24214839af49cc23783963602c333e98b7`. The shared ingredient parser, preparation, category classifier and recipe-content extractor have identical bytes across the compared releases. The historical input matches its recorded hash. No shared parser, classifier or recipe-content changes were made in this session, so the existing differential remains applicable and was reused. The production catalog was not fetched or modified.

## 6. Limits and finding dispositions

The previous culinary review included **47/57** strong reviewed shortlist opportunities under v3 and **43/57** under v5, with the v4→v5 change retaining the same 43. This counts retained strongly rated scenario-candidates in the reviewed pool. It gives no live success rate. Actual AI adherence, selection, reason grounding, semantic new-idea duplication, provider behavior and cost remain unverified. Catalog-wide matching accuracy and production-data equivalence remain unverified. Ingredient identities and text/category weights cannot establish substitution, pantry stock, quantities, expiration or savings. Explicit alternatives can stay unmatched. The owner scenario improves reuse opportunities while leaving weekly variety and preference to review.

The original matrix remains the baseline. Resolved findings below are technically resolved within their original scope and proposed for closure on approval. Deferred and partial findings remain recorded. [Original closure matrix](INGREDIENT_AWARE_RECOMMENDATIONS_FINAL_VALIDATION_2026-12-03.md)

| Finding | Disposition | Basis and remaining work |
| --- | --- | --- |
| IR-01 · Fresh/plain canned tomato collision | **Resolved** | Current protected results retain the distinction. Residual packaging under IR-10 remains open. |
| IR-02 · Prep misses and purchase-implying wording | **Acceptable documented limitation, proposed** | Scoped historical and targeted prep corrections pass. Cards describe unmatched evidence. D03 and V002–V005 remain. |
| IR-03 · Irrelevant and near-duplicate choices | **Partially verified** | Stronger owner-scenario shortlist and broader local browse pool. Actual AI choices and reasons, weekly role and time fit, semantic duplication and owner preference remain unverified. |
| IR-04 · Perishability proxy and staple variants | **Partially verified** | Priority-first presents both exact pork opportunities before five pantry matches. Storage and staple classification remain proxies, and the strong reviewed shortlist count remains below v3. |
| IR-05 · Cache retention and synchronous profile cost | **Partially verified** | Ten-entry owner LRU and reset pass. Current-catalog performance, production device timing and retained heap remain unmeasured. |
| IR-06 · Async announcements and keyboard focus | **Partially verified** | Current tests and prior Chromium support the verified web interaction. Physical devices, screen-reader output and owner comprehension remain open. |
| IR-07 · Arbitrary exception text in recommendation logs | **Resolved** | Specific sanitized helper defect remains resolved from 4C, with full regression coverage. Adjacent direct nutrition and lease-release paths remain separate. |
| IR-08 · Shared RecipeCard title/bookmark intersection | **Separate maintenance recommended** | Prior v5 desktop evidence reproduces it. The finding remains open for a separate design-approved shared-card change. |
| IR-09 · Failed selected-week subscription cannot retry | **Resolved** | Focused tests confirm Retry, retired callback and stale evidence protection. Production disconnect, session expiry and deployed rules remain unverified. |
| IR-10 · Legacy prep, packaging and notation | **Acceptable documented limitation, proposed** | v5 improves narrowly verified prep forms. Unsupported cans, jar form certainty, quantity-after-noun and compound or alternative wording still carry limits. Preserve grocery parity and protected distinctions. |

## 7. Separate maintenance backlog

| Work item | Prior priority and next evidence |
| --- | --- |
| Direct nutrition logging review | P2. Review bounded field minimization and authorized sink/retention evidence. Production log contents and actual exposure remain unverified. |
| AI lease-release logging review | P3. Verify the exception classification with a controlled release failure and preserve lease expiry behavior. |
| Current-catalog performance profiling | P2. Measure Discover cold start and metadata refresh on the effective current collection and representative devices. |
| Physical-device and screen-reader verification | P2. Exercise focus, announcements, Retry and both disclosures with physical mobile and desktop assistive technology. |
| Shared RecipeCard bookmark overlap | P3. Preserve IR-08 and obtain separate design approval for the shared-card fix. |
| Add Recipe timing flake | P3. Preserve the earlier navigation timing finding. Reproduce event ordering separately. |
| Residual normalization limitations | P3. Keep D03, V002–V005, legacy jar/can and source syntax controls. Require separately approved work for cross-variety or alternative ingredient handling. |

Live recommendation quality remains a separate acceptance question and requires owner-generated evidence or explicit authorization for a bounded check. The present evidence supports retaining v5 and existing application contracts. Further normalization or ranking experiments for offline metric gains are outside this recommendation.

## 8. Product-owner acceptance checklist

- [ ] Confirm whether the current collection surfaces useful pork reuse options and whether the separate ingredient evidence makes sense, including browsing before AI generation.
- [ ] Judge reuse and weekly variety separately. Confirm that the browse alternatives give enough choice when additional pork meals would repeat the week's main protein.
- [ ] Provide owner-generated results, separately authorize a bounded live evaluation, or explicitly accept that live selection, reason quality and actual adherence remain unverified.
- [ ] Decide whether the documented matching limits, reviewed shortlist trade-off, real-device checks, performance and logging work are acceptable as separate follow-up. Keep the partial and deferred IR entries visible.
- [ ] Record the owner decision and date before applying closure documentation. Preserve earlier reports, outstanding backlog and the exact product-matching boundary.

## 9. Exact documentation edits proposed after approval

### PRD.md

- Append to **§5.27**: “Prompt 4E.1 verified production revision `1d12d0fcb95c1285f20702d54e2add96476b8098` on December 3, 2026. In the frozen owner scenario, the two exact boneless pork shoulder matches rose from 94 and 222 to 1 and 2 and joined the 40-candidate AI shortlist. The cucumber bowl remained eligible at rank 3 with five supporting matches. Show more matches uses the full effective catalog ranking in batches of up to three with zero additional AI or Firestore requests. Retain policy v5, weights 3/1/0, priority-first ranking, schema 2, the 30+10 shortlist, the ten-entry owner-scoped LRU and explicit-only generation. Current collection availability, live AI output and owner experience remain unverified.” Link [Prompt 4E.1 validation](FINAL_USER_VALIDATION_2026-12-03.md) using `audits/recipe-recommendations/FINAL_USER_VALIDATION_2026-12-03.md` from the PRD.
- In **§6**, replace “Prompt 4 still needs to evaluate live reason quality.” with “Actual live recommendation selection, reason grounding and new ideas remain unverified. Prompt 4E.1 generated zero paid production requests.” Append to the priority classification bullet: “Exact product identity does not establish substitutability. Explicit alternatives may remain unmatched. The current catalog-wide match rate, actual pantry quantities and expiration are unknown.”
- In **§7**, replace the Prompt 3 row's “Prompt 4 remains open.” with “See the Prompt 4 row for end-to-end validation and the product-owner decision.” In the Prompt 4 row replace “Culinary-quality and follow-up work remain for 4D–4E.” with “Prompts 4D–4E and 4E.1 verified the historical shortlist and deterministic browse experience. Owner experience and actual live AI quality remain unverified.” Replace “Prompt 4E.1 and product-owner acceptance remain open.” with “Prompt 4E.1 validated v5 and recommends conditional acceptance. The finding matrix and separate maintenance backlog are in the final user validation report.” Append the same report link. If the owner accepts the conditions, change the status cell to “Conditionally accepted (OWNER DECISION DATE)” using the recorded date. Preserve the earlier evidence links and the separate Show more row.

### docs/ingredient-aware-recommendations.md

- Insert the status-table row `| 4D.2 | Browse the full local ingredient ranking in batches of three | Implemented (2026-12-03), see §17 |` between 4D.1 and 4D.3 and add `| 4E.1 | Final user-focused validation of policy v5 | READY FOR CONDITIONAL ACCEPTANCE (2026-12-03), see §19 |`. If the owner accepts the conditions, change the Prompt 4 status to “Conditionally accepted (OWNER DECISION DATE)” with the recorded date.
- In the closing paragraph of **§18**, replace “Prompt 4E.1 and product-owner acceptance remain open.” with “Prompt 4E.1 completed technical and offline validation. See §19 for the owner decision and unverified live experience.” Preserve the requirement for a separate product decision before matching across explicit alternatives or varieties.
- Append **§19 Prompt 4E.1 final user-focused validation (December 3, 2026)** with: “Production and GitHub main matched `1d12d0fcb95c1285f20702d54e2add96476b8098`. The 288-recipe owner replay ranked the two exact boneless pork shoulder options first and second, with the cucumber bowl third on five supporting matches. Positive local options increased from 66 to 68 before excluding AI results. The shortlist retained 43/57 strong reviewed opportunities under v5 versus 47/57 under v3. The 3,834 historical shared grocery rows have the same recorded output. Retain schema 2, the 30+10 shortlist, ten-entry owner-scoped LRU and three-recipe browsing. Actual live AI behavior, current owner experience and catalog-wide matching accuracy remain unverified. Zero paid live requests were made. The IR matrix and separate maintenance backlog remain in the final report.” Link [the final validation report](FINAL_USER_VALIDATION_2026-12-03.md) using `../audits/recipe-recommendations/FINAL_USER_VALIDATION_2026-12-03.md` from the initiative document. After owner approval, append the decision, date and explicitly accepted conditions.

Neither documentation file was edited in this session.

## 10. Session artifacts

The durable deliverable is this report. New host-local evidence is under `/private/tmp/mea-4e1-2026-12-03/`: `owner-replay.cjs`, `owner-replay.json`, `focused.log`, `evaluation.log`, `full.log` and `full-loopback.log`. The replay JSON holds historical shortlist IDs and only the relevant ingredient lines. Existing browser logs and screenshots are referenced above. Prior reports and unrelated local files were preserved. No commit, push, deployment or production data mutation was performed.

```text
Files modified: none
Files created: audits/recipe-recommendations/FINAL_USER_VALIDATION_2026-12-03.md — final validation recommendation; /private/tmp/mea-4e1-2026-12-03/ — local replay and test evidence
Tests: 0 new / 2531 total (2530 passed, 1 intentional skip, 0 failed)
Build: PASSED
Deployment: committed and pushed to main (no)
PRD.md updated: no — proposed edits await owner approval
Unverifiable items: current owner-effective collection and preferences, authenticated live AI selection and reasons, catalog-wide accuracy, pantry quantities and expiration, deployed Firestore rules and private logging, current-catalog performance, physical devices and screen readers
Anything deferred or not completed: owner decision, separate maintenance backlog, any separately authorized live evaluation, and approved closure documentation
```
