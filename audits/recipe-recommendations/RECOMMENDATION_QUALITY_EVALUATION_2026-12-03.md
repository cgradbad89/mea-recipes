# MEA Recipes — Recommendation quality evaluation

Session: December 3, 2026, America/New_York. Prompt **4D only**, discovery/validation. No production UI, ranking, weight, normalization, shortlist, prompt, API, dependency, persistence or infrastructure changes.

## 1. Executive result

**Prompt 4D: PASS for the authorized offline evaluation.** Live quality remains **NOT VERIFIED**, not a passing live evaluation. Demonstrated recommendation quality is **PARTIALLY VERIFIED**: the historical shortlist supplies useful options, but ingredient ranking alone does not reliably compose a varied, practical weekly menu. Technical production deployment is **READY**; this evaluation does not establish final product readiness or close the initiative.

**Decision: Option 1 — retain `ingredient-overlap-v3` and schema 2.** No tested alternative establishes enough benefit to justify a production policy change. Recommend handoff **A: proceed to final independent validation**, with the limitations below explicit. Prompt **4D.1 is not necessary on this evidence**. No remediation is authorized by this report. A bounded metadata experiment remains a possible later owner decision, not a demonstrated fix for actual model selection.

Current versus original top-three quality in the new paired review is **3.77 versus 3.67 / 5**, a descriptive +0.10: **5 improved / 3 unchanged / 4 declined scenarios**. This is not statistical significance or measured live-AI improvement. Current top-three picks include **13/36 strong candidates (36.1%)**; its shortlist includes **47/57 strong reviewed scenario-candidates (82.5%)**, with at least one strong reviewed candidate in every scenario. Three small experimental gains are each below 0.05 overall and do not demonstrate better model output.

**IR-03: PARTIALLY VERIFIED. IR-04: PARTIALLY VERIFIED.** Specific offline defects and trade-offs are verified; neither finding is closed by a promising experimental result or by retaining the policy.

## 2. Scope and source revisions

Local HEAD, local main, tracked origin/main, and a fresh read-only `git ls-remote origin refs/heads/main` agree at **`63f3d69402cbe95bdc50f951cb41e2a463d2f4fa`**. The first sandboxed GitHub lookup failed DNS; approved network access succeeded. Work remained directly on main, with no branch/worktree, staging, commit, push or deployment.

The connected Vercel read of the production alias confirms deployment **`dpl_Dwj8T9WrjoUFA5CsaFfMV1YQAqMd`**, target production, state/readyState **READY**, matching that complete SHA. Alias: `mea-recipes.vercel.app`; immutable URL: `mea-recipes-eet1ipyab-folstromjohn-1883s-projects.vercel.app`. Deployment metadata does not establish current recipe/override equivalence.

Original implementation: **`574d685904f924afa2c00971e27b50356fb96f71`**. The six archived runtime source files used for original extraction/ranking and shortlist review match `git show` bytes, including the engine digest `a97e77b882fc96ee90cac95c960f3ce7363baa7b63957af0720ad8bb2be87a4e`. Selector behavior is identical between original and current; only its policy version constant differs. Archived source was evaluated without branch changes or edits.

Required references were reviewed: PRD.md, CLAUDE.md, ingredient-aware initiative document, AI abuse-control architecture, original validation, product-form and normalization remediation reports. The supplied AGENTS instructions apply; no repository/ancestor AGENTS.md or repository PROMPT_RULES.md was found. Files in sibling projects or dependency packages do not govern this audit. Source inspection covered all requested engine, parser/preparation/category, role/content/FlavorGraph, API/AI/abuse-control, Discover/evidence/cache/userdata/type files, requested tests/fixtures, package.json and .nvmrc. `source-manifest.json` records their hashes.

Node **24.19.0** from `/opt/homebrew/opt/node@24/bin`; npm **11.17.0** (package declaration 11.19.0). Existing dependencies only.

## 3. Data provenance, privacy and limitations

The original supporting directory `/private/tmp/mea-rec-audit-574d685` is available. Its `core.cjs`, `plan-study.cjs`, `plan-private.json`, `graded-private.json`, `rubric.tsv` and row evidence were inspected. The November 30 snapshot is `/private/tmp/mea-final-audit/catalog-private.json`, readAt **2026-11-30T11:35:48.104Z**, containing 288 shared recipe records and 134 metadata records. Effective title/content/cuisine use the existing truthy override fallback; category uses the nullish override and canonical category resolver. No missing records were reconstructed.

Recovered 4A artifacts include the actual `/private/tmp/mea-4a-plan-replay.cjs`, before/after JSON, archived baseline source and grocery-parity harness. Recovered 4B artifacts include `/private/tmp/mea-4b-replay.cjs`, `mea-4b-replay-private.json`, summary and lost-match outputs. Recovered 4C artifacts include `/private/tmp/mea-4c-performance.cjs`, catalog fixtures, browser evidence directory and focused/full/build/evaluation logs; its durable operational evidence is initiative-document §15. Prior browser/performance results are **previously reported**, not newly performed device checks.

Reproduction verifies **288 recipes, 286 positive ingredient profiles and 3,834 parsed ingredient rows**. All original full ranking arrays match saved original replay arrays; all current ranking arrays and shortlists match the saved final 4B replay exactly. This verifies the effective ingredient evidence relevant to this paired comparison, with current exact snapshot/content fingerprints below. It does not prove what production contains today. No new catalog, user-history or recipe/plan data was fetched.

H1–H8 retain the original observed historical memberships, recovered by exact ID from original evidence; C1–C4 retain the original controlled memberships. C scenarios are synthetic plan constructions over actual historical catalog recipes, not actual user history. No additional recent plans were added. Complete plan memberships, planned ingredient identity unions, effective contents and full candidate lists remain **private local artifacts only**.

Actual per-week role overrides/day assignments are unavailable in the recovered snapshot. Role measures below use stored recipe defaultRole followed by canonical category fallback, explicitly a default-role proxy, not recovered historical day/role intent. No meal preferences, freezer/pantry inventory, package remainders, prices or expiry are established.

| Fingerprint | SHA-256 |
| --- | --- |
| snapshotSha256 | `8068ce3067852ccb7d8c079c767c732d3c960d3ef2e9b5b8c6f0ee74e8bb8075` |
| membershipSha256 | `1bc395a04707db6e2bcafdebcdb5933ec98b83392ba55ae7824538a45d494fdb` |
| effectiveContentSha256 | `c8aadd15c4b0830705f00a281d6e9f56e719129d8ecfc055796f00d36d083a81` |
| procedureSha256 | `068c8711bf28c84baafef5d54f5935656ae51f86c33349a8d3776375e9922b98` |
| poolSha256 | `ca3bdc8f40792669b9b1cfb437f245bac686be9aa580f0abd737c5ccfa41a592` |

Membership hash: JSON of sorted exact IDs. Effective-content hash: JSON of `[ID,effectiveContent]` pairs sorted by ID using the harness comparator. They were recorded in this session, not presented as a pre-existing historical freeze. Historical reproduction is additionally anchored by exact original and 4B saved-output equality.

## 4. Reproduced recommendation baseline

Public build/rank/select interfaces are unchanged. Full-catalog scoring precedes truncation. Production order is weighted score descending, weighted coverage descending, shared count descending, exact ID ascending by code unit. Score = sum of unique positive candidate weights shared with the union of positive planned identities. Coverage = score / all positive candidate weight (0 for empty denominator). Planned IDs are excluded; duplicate candidate IDs use first occurrence; zero-overlap candidates remain eligible. The selector takes the first 30 eligible ranks, then ten cuisine/category novelty allocations, and emits selected IDs in original ranking order.

The replay asserts eligible count, exactly 40 unique shortlist IDs, planned-ID exclusion, top-30 preservation, ranking invariance to reversal of unique catalog inputs, and saved baseline equality. Existing tests additionally verify duplicate-ID behavior, empty/short catalogs and zero-overlap eligibility. Full per-scenario arrays are in `outputs-private.json`: planned count/IDs/identity union; every eligible candidate's score, coverage, shared and unmatched evidence; top3/top10/top30; all 40 shortlist IDs. Representation and role/quality measures are in `summary-private.json`; `group-metrics-private.json` records exact IDs, ingredient metrics, role/cuisine/category distributions and reviewed quality/practicality for every policy at top3/top10/top30/shortlist.

The previously reported **11/12 top-three membership changes from 4A to 4B** reproduce; C2 remains unchanged. Original→4A historical ranks were unchanged, so original→current also changes membership in 11/12. There are **3,413 eligible scenario-candidate comparisons**. No higher-overlap result is automatically labeled a culinary improvement.

| Scenario | Planned count | Positive planned identities | Eligible | Current top-three candidate IDs |
| --- | --- | --- | --- | --- |
| H1 | 1 | 14 | 287 | `186`, `sheet-pan-chicken-tinga-bowls`, `hot-mustard-grilled-chicken` |
| H2 | 4 | 48 | 284 | `chicken-souvlaki-bowl-with-tzatziki`, `curry-tomatoes-and-chickpeas-with-cucumber-yogurt`, `doro-wat-ethiopianstyle-spicy-chicken` |
| H3 | 2 | 30 | 286 | `charred-corn-and-chickpea-salad-with-lime-crema`, `turkish-red-lentil-soup`, `moroccan-spiced-carrot-and-chickpea-soup` |
| H4 | 4 | 59 | 284 | `chicken-wild-rice`, `one-pot-marry-me-butter-beans`, `turkish-red-lentil-soup` |
| H5 | 3 | 62 | 285 | `italian-sausage-and-white-bean-salad`, `chicken-souvlaki-bowl-with-tzatziki`, `chilecrisp-tofu-tomatoes-and-cucumbers` |
| H6 | 2 | 24 | 286 | `tacos-al-pastor`, `charred-corn-and-chickpea-salad-with-lime-crema`, `bistec-a-la-yucateca-tacos-yucat-n-steak-tacos` |
| H7 | 8 | 73 | 280 | `178`, `mango-black-bean-quinoa-bowl`, `taco-soup` |
| H8 | 8 | 109 | 280 | `186`, `singapore-mei-fun`, `chilecrisp-tofu-tomatoes-and-cucumbers` |
| C1 | 2 | 8 | 286 | `garlic-parmesan-roasted-potatoes`, `one-pot-marry-me-butter-beans`, `one-pan-farro-with-tomatoes-and-kale` |
| C2 | 2 | 10 | 286 | `168`, `saucy-gochujang-noodles-with-chicken`, `roasted-acorn-squash-with-brown-butter` |
| C3 | 2 | 29 | 286 | `185`, `blue-corn-green-chili-chicken-enchiladas`, `mango-black-bean-quinoa-bowl` |
| C4 | 5 | 57 | 283 | `171`, `lemongrass-chicken`, `korean-bulgogi-beef-bowls` |

## 5. Assessment procedure and original versus current culinary evaluation

The procedure was written and SHA-256 frozen before running alternative outcomes. Five dimensions have equal weight: **M meaningful ingredient reuse; P perishable reuse; C culinary compatibility; V meal-plan variety; W practical weeknight suitability**. Each is 1 poor, 2 limited, 3 acceptable, 4 strong, 5 excellent. Candidate score is the mean of five dimensions; scenario score is its three candidate means; overall mean weights all 12 scenarios equally. A “strong reviewed candidate” has mean ≥4. No weights or strong threshold were tuned after results.

The original rubric definitions were preserved: isolated pantry spice or zero reuse is low; credible proteins/produce/dairy and multiple valuable matches score higher; compatibility includes core flavors and main/complementary-side fit; variety considers repetition against the plan; practicality considers listed prep/cook time, active versus passive work and extra shopping, with missing times uncertain. Reviewers used complete effective ingredient/instruction evidence offline. Their reuse judgments reflect actual recipe evidence, not mechanical reproduction of either engine's identity mistakes. Therefore original and current use the same judgments for any identical candidate within a scenario.

The pool contains original and every A–E variant's top three, rank 15, first variety allocation and first omitted candidate, plus current ranks 4–5. Exact IDs deduplicate within scenario. **235 scenario-candidates** were sorted by SHA-256 of the recorded seed `mea-4d-2026-12-03-v1` concatenated with scenario and exact candidate ID. Opaque keys hide IDs from reviewers. Presentation exposed recipe/plan evidence but no algorithm, rank, score, selection group or expected winner.

Three separately spawned read-only evaluation agents, explicitly requested by this prompt, reviewed disjoint groups H1–H4 (80), H5–H8 (80), C1–C4 (75). They started without parent conversation history and were instructed to access only assigned masked evidence, with no algorithm-source or other audit-artifact access. Each supplied five scores, five specific rationales, a duplicate classification and uncertainty. Coverage/score/rationale validation passed for every key. This provides algorithm-masked independent agent judgments, **not independent human validation**. They share a model family; no overlapping inter-rater calibration or agreement estimate was obtained. Comparisons within each scenario use the same reviewer; pooled means still have subjective calibration uncertainty. The organizing agent knew algorithm provenance but did not author or alter these ratings.

Original historical decisions were recoverable in `rubric.tsv`: the 36 original top-three rows reproduce **3.4167 → 3.42/5**, with dimensions **3.39 / 2.94 / 3.42 / 3.39 / 3.94**. The new reviewers score those same original selections differently. The following is a **newly paired review**, not “3.42→3.77 improvement.”

| Judgment set | M | P | C | V | W | Overall |
| --- | --- | --- | --- | --- | --- | --- |
| Historical original decisions | 3.39 | 2.94 | 3.42 | 3.39 | 3.94 | 3.42 |
| New paired: original | 3.36 | 3.28 | 4.50 | 3.50 | 3.69 | 3.67 |
| New paired: current | 3.56 | 3.42 | 4.56 | 3.61 | 3.69 | 3.77 |

## 6. Scenario-level paired comparisons

Candidates repeat across policies; ratings are reused by exact scenario/ID rather than rescored with knowledge of policy. Differences are descriptive, without confidence/significance claims from this small purposive sample.

| Scenario | Original | Current A | A−original | B | C | D coverage | D blend | E |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| H1 | 3.80 | 4.07 | 0.27 | 4.07 | 4.07 | 4.07 | 4.07 | 4.00 |
| H2 | 4.00 | 3.93 | -0.07 | 3.93 | 3.93 | 3.60 | 4.27 | 3.93 |
| H3 | 3.53 | 3.53 | 0.00 | 3.53 | 3.53 | 3.47 | 3.53 | 3.73 |
| H4 | 3.80 | 3.87 | 0.07 | 3.87 | 3.87 | 3.87 | 3.87 | 3.87 |
| H5 | 3.53 | 4.13 | 0.60 | 4.13 | 4.13 | 4.20 | 4.13 | 4.20 |
| H6 | 3.80 | 3.67 | -0.13 | 3.67 | 3.67 | 3.13 | 3.67 | 3.67 |
| H7 | 3.00 | 3.67 | 0.67 | 3.60 | 3.67 | 3.47 | 3.40 | 3.67 |
| H8 | 4.47 | 4.00 | -0.47 | 3.73 | 4.00 | 4.00 | 4.27 | 4.00 |
| C1 | 3.40 | 3.73 | 0.33 | 3.73 | 4.27 | 3.13 | 3.73 | 3.87 |
| C2 | 3.47 | 3.47 | 0.00 | 3.60 | 3.47 | 3.47 | 3.47 | 3.47 |
| C3 | 3.73 | 3.73 | 0.00 | 3.47 | 3.73 | 3.67 | 3.73 | 3.73 |
| C4 | 3.47 | 3.40 | -0.07 | 3.40 | 3.40 | 3.47 | 3.60 | 3.47 |

Representative improvements: H5 replaces weaker chili/pressure-chicken choices with a fresh-ingredient tofu option; H7 recovers produce-linked shrimp and a quinoa bowl. These gains reflect useful evidence alignment, not merely larger numerical scores. Regressions: H8 loses some quick, strongly reusable options in favor of another chicken dish and a multi-component noodle recipe; H6 promotes two taco preparations with more advance work instead of preserving the vegetarian cauliflower option. Current H4 still leads with a second chicken/wild-rice soup. Individual scores and five rationales for every reviewed candidate are retained privately in `ratings-all-private.json`.

## 7. Near-duplicates, meal roles and model context (IR-03)

Actual role resolution was located before evaluation: `lib/userdata.ts::resolveRecipeRole` uses explicit valid `defaultRole`, else `lib/weekPlanNormalize.ts::deriveRoleFromCategory`; only canonical Sides and Sauces & Condiments default to side. Existing per-week overrides take precedence for an existing planned instance, but are not recoverable here. Salads/Bowls, Breakfast, Snacks and Drinks do not automatically mean dinner main; category-derived defaults alone are an imperfect meal-role proxy.

The weekly Discover subscription reduces planned entries to exact IDs. Schema-v2 metadata supplies only ID/title/cuisine/category plus bounded planned ingredient names and candidate shared names/counts/score/coverage. It supplies **no role, day/meal-slot need, prep/cook time, instructions, cooking method or complete candidate unmatched ingredient identities**. Offline reviewers saw more information. A model cannot be faulted for failing to read absent fields or guarantee a duration from these inputs.

Human classifications use title, protein/main ingredients, dish type, method, flavor and substantial composition overlap. Across the 235 reviewed scenario-candidates: **0 exact duplicates, 4 near-duplicates, 51 similar but useful variations, 31 complementary recipes, 149 distinct recipes**. Exact IDs are already protected; near-duplicates are a different problem. Current top-three near-duplicates versus the plan are **2/36 (5.6%)**; reviewed current-shortlist near-duplicates are **4/170 (2.4%)**. These are reviewed-pool measures, not catalog or full-shortlist prevalence. No exhaustive human comparison of every candidate-candidate pair was performed.

H5's souvlaki bowl is the second current top-three plan-near-duplicate: its Greek chicken, raw salad, feta and yogurt-cucumber core repeat an existing meal, while rice/olives provide only a modest change. This is a regression in complementary variety despite improved garlic evidence. The wild-rice soup in H4 shares the central chicken/rice/creamy-soup experience of an already represented dish; different preparation does not make it a complementary new dinner. In contrast, swapping proteins and seasoning across taco recipes can be useful variation; shared lime/garlic does not establish duplication. The original H8 cucumber/house-salad pair adds less menu variety than their different labels imply. Current H6's two taco mains concentrate format despite differing categories/proteins. H3 includes two legume soups. These sets illustrate repetition without labeling every repeated category a near-duplicate.

C1's leading roasted-potato side scores via garlic plus dried Italian herbs while a quick bean main is already second; suggesting additional sides to a side-heavy plan is a role mismatch. C2's slow-cooker pasta leads with frozen peas and minced garlic; the model has no supplied duration to distinguish its planning burden. H8/C4 coverage-first can select hard-boiled eggs: high reuse, useful component, weak standalone dinner. Long marination, overnight soaking and slow-cooker duration are offline practicality concerns, not reliably inferable API facts.

Bounded role and reliable prep/cook totals could be justified as **candidate metadata to investigate** because the offline defects depend on them. Do not infer that such context will fix actual model choices: no live selections were observed. Suppression is not justified from four reviewed near-duplicates: a cheap token/ingredient heuristic misses genuine cases and can reject useful variations. No embeddings or paid semantic service is needed to conduct this investigation.

## 8. Staple-variant audit (IR-04)

The actual normalized approved identities are exactly: `salt`, `kosher salt`, `sea salt`, `black pepper`, `ground black pepper`, `olive oil`, `extra virgin olive oil`, `vegetable oil`, `canola oil`, `water`. These are independent of Usually On Hand; they establish neither inventory nor actual availability.

Policy B uses only five verified exact equivalents: `extra-virgin olive oil`, `freshly ground black pepper`, `freshly cracked black pepper`, `salt to taste`, `black pepper to taste`. It changes weight to zero without changing identity, parser or grocery persistence. These are spelling/preparation/serving qualifiers of existing approved products, not new staple assumptions. All five occur: **60 ingredient rows, five normalized identities, 52 recipes**; direct occurrences in selected plans affect **H2, H6, H7, H8 and C2**. Profiles deduplicate some ingredient occurrences; row counts are before profile deduplication.

The catalog also has **9 rows in 9 recipes** containing the exact compound `salt and pepper to taste`. It is not a verified single-product equivalent; black versus unspecified pepper and compound handling remain unresolved, so B excludes it. Brand-qualified salt, oil-plus-drizzling wording, generic pepper, mixed seasonings and catalog phrases merely containing oil or salt were not promoted to zero. Garlic, onions, flour and butter remain positive-weight ingredients.

B changes **124 overlap scores, 427 coverage values and 1,783 ordinal ranks** across 3,413 scenario-candidates. It introduces **4 top-three entrants in four scenarios; 5 top-ten, 17 top-30 and 20 shortlist entrants** in total. Coverage changes in scenarios without those staples in the plan can arise from candidate denominator removal. This explains why “five affected plan scenarios” is not the total number of scenarios with some rank movement.

Culinary result **3.73 vs A 3.77**, with **1 improved / 8 unchanged / 3 declined**. H8 displaces the strongly reviewed tofu dish; C3 displaces the quinoa bowl. C2 modestly improves. Correcting staple-spelling consistency alone therefore does not establish improved recommendations. The old audit's broader 17-identity experiment reported 214 scores/two winners; that is **previously reported evidence under different rules**, not a reproduction target for this deliberately narrower B.

## 9. Category and product-form priority audit (IR-04)

Category is a grocery shelf proxy, not actual storage. Counts below are reproducible **raw-wording screens**, with all matching forms/alternatives included; they are not counts of definitively mislabeled perishability. Screens can overlap and do not sum to the catalog size. “Identities” counts only retained profile identities from screened rows; some lines are excluded. Selected-plan scenarios are listed privately.

| Wording screen | Rows | Distinct retained identities | Recipes | Selected scenarios | Retained weights |
| --- | --- | --- | --- | --- | --- |
| garlicSalt | 0 | 0 | 0 | 0 | {} |
| oregano | 45 | 15 | 44 | 6 | {'1': 31, '3': 12} |
| freshHerbs | 104 | 64 | 89 | 7 | {'3': 95} |
| driedHerbs | 60 | 17 | 46 | 6 | {'1': 51, '3': 1} |
| milkAlternative | 10 | 8 | 10 | 1 | {'1': 9} |
| frozenVegetables | 11 | 6 | 11 | 2 | {'3': 11} |
| frozenProtein | 0 | 0 | 0 | 0 | {} |
| shelfStable | 5 | 5 | 5 | 2 | {'3': 5} |
| cannedJarred | 136 | 103 | 96 | 5 | {'1': 119, '3': 10} |
| longStorage | 402 | 174 | 229 | 12 | {'1': 51, '3': 349} |
| bakery | 31 | 25 | 30 | 4 | {'1': 4, '3': 27} |

Garlic salt has **zero observed historical rows**; its Produce/3 result is an implementation-supported synthetic example, not historical frequency. Bare oregano has unspecified storage: oregano wording occurs 45 times/44 recipes, with 12 retained weight-3 occurrences among all forms. It must not automatically be treated as dried. Explicit dried herbs usually already score 1; dried chives, dried Mexican oregano and dried Italian herbs expose gaps in longest-phrase shelf classification. Fresh herbs provide legitimate perishable reuse; preparation qualifiers can still prevent exact matches.

Milk-alternative screening finds 10 rows/10 recipes including canned coconut products; actual oat milk and almond milk each occur once. Beverages/1 does not prove shelf stability: neither unspecified oat milk nor ordinary dairy implies storage history. No milk-alternative reweighting is justified here. Frozen vegetable wording appears in 11 rows/11 recipes, all retained at weight 3; no explicit frozen meat/seafood wording was observed. This absence does not validate all freezer behavior. Shelf-stable wording appears in five gnocchi rows, three explicitly offering alternative storage forms. Only two are unambiguously shelf-stable-only wording. There is no basis to choose refrigerated versus shelf-stable when a row offers both.

Canned/jarred wording screens 136 rows/96 recipes; 10 retained items still receive weight 3, including a cream-of-mushroom canned-soup phrase captured as Produce. This demonstrates category limitations, not that every canned/jarred item should be low priority: opening status and product are unknown. Bakery screening finds both fresh bread and crushed chips; 27 retained weight-3 occurrences cannot be assigned one shelf life. Long-storage vegetable/aromatic screening has 402 rows/229 recipes (including powders and compounds); common use and longer typical storage do not make them zero-weight pantry inventory.

The first frozen C predicate, explicit keyword→1, matched **24 rows/18 identities/24 recipes**, with direct selected-plan occurrences in six scenarios. Source audit revealed that it also captured ambiguous alternatives and one long descriptive paragraph parsed as an ingredient. **That broad predicate is rejected as a production proposal.** Its reported experiment is retained transparently, not silently repaired or tuned to preferred candidates.

A separate **C-source safety check** restricts the same 3→1 operation to 12 exact observed identities with unambiguous low-priority form evidence, enumerated in §10 and `storage-source-check-private.json`. It was constructed from source-form validity, before aggregating reviewer scores, not from preferred culinary winners. Its top three are identical to frozen C in all 12 scenarios, so no new top-three judgments were needed. Its shortlist differs from C in H7/C1; reviewed-pool opportunity uses the original frozen pool and makes no claims about unreviewed entrants. This is a disclosed secondary sensitivity check, not part of the original frozen policy set.

C-source affects 18 profile occurrences across 18 recipes and 12 retained identities; six source-audit keyword hits were excluded as mixed-form/prose evidence. C-source changes five overlap scores, 122 coverages and 442 ranks, with 1 top-three/2 top-ten/2 top-30/2 shortlist entrants. The only top-three change is **C1**, where downweighting dried Italian herbs removes the leading side and promotes the already-shortlisted main options: **3.73→4.27**. Overall **3.77→3.81**; no other scenario changes top-three quality. The model already has the bean main at rank 2. A good deterministic top-three shift in one controlled case is insufficient evidence of a material live recommendation gain or a need for a storage taxonomy.

## 10. Exact experimental scoring policies

Let S=weighted overlap score, C=weighted coverage, N=shared meaningful count, I=exact recipe ID. All alternatives retain exact IDs, eligible catalog membership and a 40-item shortlist. All comparisons below are offline only. No identity aliases or production normalization were changed.

| Policy | Exact rule / ordering |
| --- | --- |
| A control | Current normalization; approved ten staples at 0, existing four priority categories at 3, all other eligible items at 1. Sort −S,−C,−N,I; current 30+10 selector. |
| B | A plus exact five staple-equivalent identities in §8 at 0, applied to both plan and candidate profiles. Same rank/selector. Positive evidence/counts/denominator can shrink; no identity merge. |
| C frozen exploration | A, with weight 3→1 when identity or display has word-boundary frozen/dried/dehydrated/shelf[- ]stable; exact garlic salt→1. No other weights change. Same rank/selector. Broad rule rejected after source audit; results preserved. |
| C-source sensitivity | A, with weight 3→1 only for the exact 12 identities listed below. Same rank/selector. Source-validity refinement; not a new optimized formula. |
| D coverage | A evidence/weights. Sort −C,−S,−N,I. Same 30+10 selector. |
| D blend | A evidence/weights. Sort descending S×(0.5+0.5×C), then A comparator; multiplier lies in [0.5,1]. Same selector. Formula frozen before outcomes. |
| E | A evidence. Greedily rank every candidate by S−3×previously selected same-category count−6×title-similar selected/planned count, tie A comparator. Title similarity requires Jaccard≥0.6 of lowercase [a-z0-9]+ tokens removing a/the/and/with/of/recipe AND positive-ingredient-set Jaccard≥0.5. Then unchanged 30+10 selector on experimental order. No eligibility deletion or shortlist-size change. |
| F | Not constructed: independent component results do not justify a combined production alternative. This conditional phase is inapplicable, not a missing combined-policy measurement. |

C-source exact identities: `frozen pea optional`, `frozen pea`, `dried chive`, `dried mexican oregano`, `12- to 18-ounce package shelf-stable potato gnocchi`, `dried italian herb`, `frozen corn`, `dried shiitake mushroom halved optional`, `chopped dried fruit such as apricot raisin cranberry fig currant`, `16- to 18-ounce package shelf-stable potato gnocchi`, `1-pound package frozen sweet pea`, `frozen shelled edamame`. These are experimental exact forms, not an approved vocabulary.

B/C affect ingredient evidence weights and derived evidence counts; D/E do not alter factual evidence. E can change which candidates precede truncation and how many categories are represented, but category balance is not semantic meal variety. Its coefficients and duplicate thresholds were never tuned after scoring. No experiments invoked an AI provider, Firestore or production APIs.

## 11. Comparative policy results

Each table has 12 scenarios and 36 top-three candidate occurrences. Priority-3 matches are a **category weight proxy**, not true perishability; the P rubric is the culinary review. Representations are means of distinct nonblank normalized cuisine/category labels, not endorsement of cuisine-label consistency.

| Policy | Mean /5 | Δ A | M/P/C/V/W | Strong /36 | Near /36 | Improved/tied/declined vs A |
| --- | --- | --- | --- | --- | --- | --- |
| Original | 3.67 | -0.10 | 3.36/3.28/4.50/3.50/3.69 | 10 | 1 | 4/3/5 |
| A | 3.77 | 0.00 | 3.56/3.42/4.56/3.61/3.69 | 13 | 2 | 0/12/0 |
| B | 3.73 | -0.04 | 3.50/3.39/4.58/3.50/3.67 | 11 | 2 | 1/8/3 |
| C | 3.81 | 0.04 | 3.64/3.50/4.58/3.64/3.69 | 14 | 2 | 1/11/0 |
| Csource | 3.81 | 0.04 | 3.64/3.50/4.58/3.64/3.69 | 14 | 2 | 1/11/0 |
| Dcoverage | 3.63 | -0.14 | 3.00/2.97/4.22/3.67/4.28 | 11 | 1 | 2/4/6 |
| Dblend | 3.81 | 0.04 | 3.58/3.47/4.56/3.61/3.83 | 16 | 2 | 3/8/1 |
| E | 3.80 | 0.03 | 3.64/3.47/4.58/3.61/3.69 | 14 | 2 | 4/7/1 |

The Original row is relative to A, so its 4/3/5 counts invert the current-versus-original 5/3/4 result. C and C-source top-three scores coincide; they are not independent replications.

| Policy | Shared count | Score S | Coverage | Priority-3 shared | Unmatched count | Side /36 | Top3 cuisines/categories | Shortlist cuisines/categories |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Original | 3.19 | 6.31 | 28.3% | 1.56 | 9.56 | 5 | 2.42/2.50 | 20.58/10.17 |
| A | 3.58 | 7.92 | 31.6% | 2.17 | 9.69 | 2 | 2.33/2.50 | 21.00/9.75 |
| B | 3.47 | 7.86 | 31.0% | 2.19 | 9.61 | 3 | 2.42/2.42 | 20.92/9.75 |
| C | 3.58 | 7.86 | 31.0% | 2.14 | 9.92 | 1 | 2.33/2.50 | 20.92/9.75 |
| Csource | 3.58 | 7.86 | 31.0% | 2.14 | 9.92 | 1 | 2.33/2.50 | 21.00/9.75 |
| Dcoverage | 2.31 | 5.58 | 44.8% | 1.64 | 4.17 | 20 | 1.67/2.08 | 19.33/9.75 |
| Dblend | 3.47 | 7.75 | 35.2% | 2.14 | 8.61 | 4 | 2.33/2.50 | 21.00/9.75 |
| E | 3.47 | 7.81 | 32.4% | 2.17 | 9.50 | 2 | 2.17/3.00 | 20.92/12.00 |

| Policy | Top3 entrants | Top10 entrants | Top30 entrants | Shortlist entrants | Score changes | Coverage changes | Ordinal rank changes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Original | 20 | 63 | 180 | 225 | 1258 | 1288 | 3105 |
| A | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| B | 4 | 5 | 17 | 20 | 124 | 427 | 1783 |
| C | 1 | 2 | 3 | 3 | 5 | 160 | 586 |
| Csource | 1 | 2 | 2 | 2 | 5 | 122 | 442 |
| Dcoverage | 26 | 60 | 110 | 123 | 0 | 0 | 1563 |
| Dblend | 4 | 4 | 1 | 1 | 0 | 0 | 185 |
| E | 6 | 32 | 127 | 157 | 0 | 0 | 3335 |

Entrants count one side of each replacement, summed across scenarios. Complete exact membership and ingredient evidence at every rank remain in the private outputs, with C-source arrays in its separate file; this report does not publish historical planned memberships.

D coverage raises coverage **31.6%→44.8%** and practical score **3.69→4.28**, but reduces meaningful reuse **3.56→3.00**, perishable reuse **3.42→2.97**, overall quality **3.77→3.63**, and puts **20/36 side-default recipes** in the top three. It favors small side/component recipes and can crowd out substantial dinners. D blend has +0.044 overall, three improvements and one decline, but does not repair near-duplicate concentration and changes only one shortlist membership. H7 can promote long-cook brisket by its favorable denominator. It is not a demonstrated live gain.

E achieves three distinct canonical categories in every top three but leaves the same **2/36 plan-near-duplicate occurrences**, no improvement in mean variety dimension (3.61), and increases strong reviewed exclusions **10→14**. H6 can replace a taco with a chicken dish already close to planned poultry. Label novelty and a lexical similarity score do not establish complementary meals. Additional ranking complexity and 157 shortlist entrants are not justified by +0.033 overall. B reduces strong top-three picks 13→11. C's isolated controlled benefit is worth retaining as evidence, not adopting as policy.

## 12. Shortlist opportunity analysis

“Strong” below always refers to the reviewed pool (mean ≥4). Pool construction deliberately overrepresents high ranks and experimental entrants. These ratios are **not catalog-wide recall or full-shortlist quality**. Candidate occurrences in different plans are different review units. A reviewed variety allocation is useful here only if its overall rubric mean is ≥4; this is a conservative test, not a claim that lower-scored low-overlap choices are incorrect.

| Policy | Strong top3 /36 | Strong in top30 /57 | Strong in shortlist /57 | Strong excluded /57 | Best shortlist mean | Useful reviewed variety | Near reviewed shortlist |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Original | 10/36 | 32/57 | 35/57 | 22/57 | 4.30 | 3/25 | 4/132 |
| A | 13/36 | 44/57 | 47/57 | 10/57 | 4.50 | 3/25 | 4/170 |
| B | 11/36 | 45/57 | 47/57 | 10/57 | 4.50 | 2/24 | 4/173 |
| C | 14/36 | 44/57 | 47/57 | 10/57 | 4.50 | 3/26 | 4/170 |
| Csource | 14/36 | 44/57 | 47/57 | 10/57 | 4.50 | 3/25 | 4/170 |
| Dcoverage | 11/36 | 37/57 | 43/57 | 14/57 | 4.47 | 6/27 | 1/155 |
| Dblend | 16/36 | 44/57 | 47/57 | 10/57 | 4.50 | 3/25 | 4/169 |
| E | 14/36 | 42/57 | 43/57 | 14/57 | 4.50 | 1/24 | 3/156 |

| Scenario | Reviewed pool | Strong pool | Strong top3 A | Strong top30 A | Strong shortlist A | Strong outside A | Best in A | Best outside A |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| H1 | 20 | 5 | 2 | 4 | 5 | 0 | 4.60 | 3.80 |
| H2 | 20 | 7 | 2 | 6 | 6 | 1 | 4.40 | 4.40 |
| H3 | 23 | 3 | 0 | 2 | 2 | 1 | 4.40 | 4.20 |
| H4 | 17 | 7 | 1 | 6 | 6 | 1 | 4.20 | 4.00 |
| H5 | 17 | 4 | 2 | 4 | 4 | 0 | 4.80 | 3.80 |
| H6 | 20 | 2 | 1 | 2 | 2 | 0 | 4.60 | 3.60 |
| H7 | 22 | 6 | 1 | 4 | 4 | 2 | 4.60 | 4.20 |
| H8 | 21 | 7 | 1 | 5 | 7 | 0 | 4.60 | 3.80 |
| C1 | 18 | 3 | 2 | 3 | 3 | 0 | 4.60 | 3.20 |
| C2 | 16 | 2 | 0 | 2 | 2 | 0 | 4.40 | 3.80 |
| C3 | 20 | 4 | 1 | 2 | 2 | 2 | 4.40 | 4.20 |
| C4 | 21 | 7 | 0 | 4 | 4 | 3 | 4.40 | 4.00 |

Concrete excluded opportunities include a Brussels-sprout gnocchi at H2 rank 40 (4.4/5), crispy-tofu gochujang noodles at H3 rank 37 (4.2), and a vegetarian three-cup tofu at C4 rank 109 (4.0). These are useful omitted alternatives; they do not mean the shortlist lacks other strong options.

Current shortlist contains at least one strong reviewed candidate in **12/12** scenarios; top three alone do not provide that assurance. Mean best reviewed shortlist candidate is **4.50/5**. Current excludes **10/57 strong reviewed candidates (17.5%)**, improved from original **22/57 (38.6%)** under the same review pool. No tested alternative increases strong shortlist inclusion beyond 47/57. A has 3 strong reviewed variety picks among 25 reviewed allocated candidates; this is not 3/120 total variety slots. Strong candidates outside the shortlist demonstrate missed opportunities, but this pool does not establish systematic absence of useful choices.

Root-cause attribution: (1) residual identity extraction/package misses remain, but normalization demonstrably improves evidence; (2) category priorities have specific distortions with small observed quality effects; (3) ranking is a reuse heuristic, not menu optimization; (4) label-based diversity is weakly related to reviewer variety; (5) role/time/method omissions constrain possible model reasoning; (6) actual model selection is unobserved; (7) dietary tastes, schedule and desired main/side counts are not supplied. The evidence supports enough shortlist opportunity to validate downstream behavior before changing upstream ranking.

## 13. Live authorization and actual usage

Separate product-owner authorization was **not supplied**. Actual application recommendation requests **0**, underlying provider attempts **0**, recommendation quota/lease writes caused by this audit **0**. No authenticated recommendation generation was attempted, no credentials retrieved, and no recipes or plans were generated, saved, published or mutated. Offline reviewer-agent work is not an application/provider request. Synthetic demo-project Firestore tests mutate only local emulator fixtures.

The source configuration is `openai/gpt-5.6-luna` via centralized Gateway, generation class 20 logical requests/10 minutes, 60/day, two concurrent leases, 90-second deadline, 5,000 max output tokens, and at most one provider retry per logical request. Global per-user ceiling 500/day. This is source configuration, not observed runtime provider metadata or deployed quota state. No token, latency, provider-attempt or dollar-cost estimate is invented.

## 14. Actual model selection quality

**NOT VERIFIED.** No live responses exist in this session. There is no measurement of whether the model adds value beyond deterministic top three, chooses strong low-overlap alternatives, avoids redundant roles, or uses the shortlist's opportunities. Offline reviewers' choices are not model outputs. Historical reports likewise supplied no live quality evidence.

If separately authorized during final validation, select up to six existing production plans in advance: sparse, several mains, high overlap, low overlap, cuisine repetition and diverse roles/ingredients. Prefer Both where available; use fewer if fewer existing suitable plans exist. Do not create plans, modify content, regenerate a scenario for a better result or test hypothetical policies/prompts against the provider. Use current authenticated UI controls; record logical versus directly observed provider attempts, returned exact IDs/new idea counts, observed latency and only exposed usage/side effects. Stop immediately on unexpected failure or rate limit.

## 15. Explanation accuracy — source and synthetic evidence

The actual system prompt already asks for concrete culinary/variety reasons, separates deterministic shared evidence, forbids invented shared ingredients and verified new-idea overlap, and prohibits pantry, unused/leftover quantities, savings and expiration claims. It treats all evidence strings as untrusted data. Schema bounds reasons to 1,000 characters; output filtering enforces exact sent candidate IDs, plan exclusion and deduplication. **It does not semantically verify free-text reasons.**

The temporary synthetic schema exercise accepted all 11 valid-shape examples, including clearly unsupported/contradicted reasons. These examples are fabricated failure probes, **not observed AI output**. Schema acceptance alone does not show that the live model produces them or that prompt changes would improve it.

| Synthetic claim type | Assessment under available evidence |
| --- | --- |
| Shares a listed normalized ingredient | Supported only when deterministic shared evidence actually includes it. |
| Category/known title statement | Supported by submitted metadata if exact; does not establish full meal composition. |
| Bright flavors / complementary change | Reasonable subjective culinary judgment; evaluate relevance, not literal factual truth. |
| Already have everything in pantry | Unsupported; no inventory evidence. |
| Leftover half onion / spare package quantity | Unsupported; no remaining quantity or package-use evidence. |
| Saves $12 / expires tomorrow | Unsupported; no price, stock or expiration evidence. |
| Ready in 15 minutes | Unverifiable from current request; offline instructions may contradict it. |
| High protein / low sodium | Unverifiable from current request; no nutrition supplied. |
| Shares basil when supplied shared list has only garlic | Contradicted when complete local evidence excludes basil; absence from a truncated name sample alone would be insufficient. |

Potential unsafe reasons are a validation gap, not a verified production factual-error rate. The existing UI keeps deterministic evidence separate, labels AI text, and does not derive ingredient tags from reasons. Do not add a broad lexical reason filter that misclassifies harmless subjective language based on these probes alone.

## 16. New recipe ideas

Actual new-idea culinary relevance, practicality and categories are **NOT VERIFIED** without live responses. Current schema restricts category to the canonical enum; it cannot verify that a chosen category suits an idea. Exact title normalization is NFC/lowercase/trim/collapsed whitespace; server checks submitted titles and client checks full loaded shared/effective catalog even on cache hits. It does not perform semantic duplication detection: a renamed lemon-chicken bowl can remain a near-duplicate.

A synthetic new idea with valid category and a reason claiming “verified” leftover reuse passes shape validation. Existing prompt forbids that wording and UI correctly treats ideas/generated drafts as unverified; no complete ingredient content exists for an idea, so verified overlap cannot be established. No full recipes were generated to test ideas and none were saved or published.

## 17. Functional, security and build verification

All commands use the existing Node 24 environment. No application tests were added or modified. Standard checks ran once successfully except build, which passed on its second attempt after an evidenced Google Fonts network failure. Full suite had no inherited timing-flake recurrence in this run.

| Command | Result |
| --- | --- |
| `MEA_INGREDIENT_EVALUATION_REPORT=1 VITEST_MAX_WORKERS=1 npm test -- tests/recipeIngredientOverlapEvaluation.test.ts --disableConsoleIntercept` | 16 passed, 0 skipped, 0 failed. |
| `VITEST_MAX_WORKERS=1 npm test -- tests/recipeIngredientOverlap.test.ts tests/planSuggestionCandidates.test.ts tests/planSuggestionsRoute.test.ts tests/discoverRecipeCollision.test.tsx tests/planSuggestionIngredientEvidence.test.tsx tests/planSuggestionCache.test.ts tests/apiRequest.test.ts` | 266 passed across 7 files, 0 skipped, 0 failed. Covers matching, shortlist, API, Discover, evidence, cache and sanitized logging. |
| `npm run typecheck` | PASSED. |
| `npm run lint` | PASSED: 0 errors, same 6 pre-existing warnings (five img warnings and unused disable in scripts/reaudit-canonical.js). |
| `npm run build` attempt 1 | FAILED in restricted network: next/font failed Google Fonts fetches for Cormorant Garamond and DM Sans; full log retained. No source/config fix. |
| `npm run build` attempt 2, approved network/subprocess access | PASSED: normal Next.js 16.3.1 Turbopack production build, 32 static pages. |
| `VITEST_MAX_WORKERS=1 npm test`, approved local emulator/subprocess loopback | 2,347 passed / 1 intentionally skipped / 0 failed = 2,348 total; 141 files passed, 1 skipped; 76.30 seconds. |
| `git diff --check` | PASSED. |
| Historical grocery-parity harness | 288 recipes / 3,834 rows / 3,739 non-null outputs, digest unchanged: 23949dfc8f1977eb16686b89f141ed24214839af49cc23783963602c333e98b7. |

Frozen fixture hashes and predictions remain unchanged. These purposive ingredient-only sets cannot establish catalog-wide accuracy.

| Fixture | SHA-256 |
| --- | --- |
| development-v1 | `bb0d1b868fbeca4e70cc35a7921096255908f499073750446b73c29fdbb586f8` |
| holdout-v1 | `236e31e1ed8e11d4aa3bb2119f28c178f54cf7cc7282867414cf437bf04de237` |
| holdout-v2 | `6005c2f055189540f2fab6550fd97ec36c406ca5b94712996fd3504087875225` |

| Dataset | TP/FP/TN/FN | Ambiguous excluded | Protected failures |
| --- | --- | --- | --- |
| Historical | 64/0/20/0 | 0 | 0 |
| Development | 12/0/11/1 | 5 | 0 |
| Holdout v1 | 41/0/55/0 | 12 | 0 |
| Original protected | 0/0/14/0 | 0 | 0 |
| Holdout v2 | 35/0/58/4 | 23 | 0 |
| New protected | 0/0/12/0 | 0 | 0 |

Historical recall is 100%; holdout-v2 recall is 89.7%. No definitive false positives, protected failures or lost previously valid frozen matches were introduced. Production engine bytes are unchanged. No test configuration, dependency or build-setting bypass was used.

## 18. Prioritized findings and separate maintenance tracking

| Finding | Status | Evidence and disposition |
| --- | --- | --- |
| IR-03 culinary fit, duplication and variety | **PARTIALLY VERIFIED** | Concrete offline repetition/role/timing limitations persist. Shortlist opportunity is strong enough to test downstream selection before ranking remediation. Actual AI selection is not verified. |
| IR-04 category priority and staple spellings | **PARTIALLY VERIFIED** | Quantified source/score/rank distortions; narrow staple removal worsens paired mean, storage correction helps one controlled scenario but adds no strong shortlist opportunities. Retain current policy; no closure or policy adoption inferred. |
| Residual IR-02 normalization | **PARTIALLY VERIFIED** | Frozen D03 and V002–V005 remain missed; preparation affects exact match counts. No new matching work here. |
| Residual IR-10 content/package notation | **PARTIALLY VERIFIED** | Two unusable profiles, conservative full-fat/fractional-can variants and one >200-character prose identity remain. C's source audit demonstrates why keyword storage rules must not assume every retained line is a clean ingredient. No source/content repair here. |
| AI explanations / new ideas | **NOT VERIFIED live** | Current prompt guards meaning, schema only shape; synthetic unsupported claims pass. No observed model error rate. |
| IR-05 current-catalog computation cost | Deferred separately | 4C bounded cache at ten contexts; synchronous profile cost remains, including previously reported >50ms historical-size browser work. No new performance remediation. |
| Actual screen reader / physical device | NOT VERIFIED | 4C Chromium AX/keyboard evidence is historical synthetic evidence, not real assistive-technology/device proof. |
| Direct nutrition / lease-release logging | Deferred separately | 4C inventory identified direct paths outside sanitized helper; source still logs error.name on lease release. No production log review or changes. |
| IR-08 inherited RecipeCard bookmark overlap | Deferred separately | Prior desktop evidence preserved; no shared-card UI change. |
| Inherited Add Recipe timing flake | Deferred separately | Full suite passes this run; previous effect/click timing race remains documented, not fixed by audit. |

## 19. Recommended product policy decision

Retain **Option 1** for production. The shortlist is a bounded opportunity set for AI culinary selection, not a finished meal plan. Its available strong reviewed candidates improve over the original engine, while the best tested alternatives do not improve strong-shortlist inclusion and have small, uneven top-three effects. D coverage has a clear main-versus-side regression; E substitutes category uniformity for actual variety; B can remove weak overlap yet displace a good dish. C's C1 gain is credible but already-achievable by choosing an existing rank-2 main, so it does not establish a user-visible model improvement.

Options 2/4/5 are not justified for implementation now. Option 3 is a future hypothesis: bounded role/time context is relevant to the offline errors, but no actual model selection failure has been measured. Do not claim context or prompt remediation is proven. Missing preferences may matter as much as ranking. No statistical-significance or population-accuracy claim is supported.

## 20. Exact proposed follow-up work

No Prompt 4D.1 implementation is required or started. The next work is **independent final validation under unchanged production policy**. Preserve all frozen fixtures, public interfaces, exact IDs, 30+10 allocation and current persistence/auth/AI controls. Required policy-version change: **none**; API-version change: **none**; expected immediate user impact: **none**.

If later live evidence shows the model repeatedly ignores good shortlisted options because it lacks role/time, scope a separate owner-approved proposal limited to `app/discover/page.tsx` context construction, `lib/planSuggestionsSchema.ts`, `app/api/plan-suggestions/route.ts` context/instructions and `lib/planSuggestionCandidates.ts` policy/cache identity. Use actual `resolveRecipeRole` semantics and existing parsed prep/cook time; do not infer active effort or stored per-week roles from category. A changed transport must explicitly version the API; a changed recommendation context/prompt must retire old policy/cache contexts. No exact new version is approved here.

Such a proposal should preserve zero definitive false positives/protected failures, show no loss of valid frozen matches, make zero added Firestore reads/AI calls, bound all new metadata, and demonstrate paired improvement on separately frozen plans without material practicality/variety regressions. A proposed ≥0.2/5 mean improvement and no scenario decline >0.4 could be useful review gates, **not approved requirements**. Existing auth/limits/cache/stale-response/logging/evidence integration coverage must remain; any future implementation owns its own necessary tests. Do not tune to this pool or expand the shared grocery parser for recommendation priorities.

For narrow storage/staple reconsideration, the affected function is `lib/recipeIngredientOverlap.ts::ingredientOverlapWeight` and source-aware profile projection. Preserve fresh/frozen/dried/canned identities, cut/bone/skin/fat and ambiguous-form abstention; do not zero garlic/onion/flour/butter. Require fresh source-valid controls, consistent weights for equivalent identities and grocery parity. C's broad predicate is expressly not an implementation proposal. These are possible later scopes, not recommended immediate production edits.

PRD updates: **none**. For owner review only, later record accepted 4D outcome and validation limitations in §5.27/§6/§7; do not adopt hypothetical weights, mark the initiative complete or alter the domain model.

## 21. Prompt 4E prerequisites and evidence retention

Handoff **A** is recommended because no material scoring/shortlist correction is justified. This does **not** start Prompt 4E or close IR-03/IR-04. Final validation must independently confirm source/deployment revision and effective current catalog when authorized, preserve matching/functional/security/build results, review these subjective scores and limitations, and obtain actual device/screen-reader evidence or explicitly retain those gaps. Review the separate maintenance/logging items without silently expanding scope.

Actual live recommendation quality remains an explicit prerequisite for claiming successful live quality. It may be evaluated only after separate owner authorization, through current authenticated UI and no more than six logical requests. Without that authorization, final validation must keep live quality NOT VERIFIED and seek an owner acceptance decision on the evidence limitation. A production READY flag and passing mocks cannot replace that evidence.

Private retained supporting directory: **`/private/tmp/mea-4d-2026-12-03/`**. `artifact-index.json` lists retained filenames/hashes. Principal artifacts: `procedure.txt`, `evaluate.cjs`, `provenance.json`, `original-source-verification.json`, `source-manifest.json`, `catalog-effective-private.json`, `outputs-private.json`, `ingredient-audit-private.json`, `review-pool-private.json`, `review-key-private.json`, `reviewer-1-private.json`, `reviewer-2-private.json`, `reviewer-3-private.json`, `ratings-1-private.json`, `ratings-2-private.json`, `ratings-3-private.json`, `ratings-all-private.json`, `summary-private.json`, `group-metrics-private.json`, `summarize.py`, `storage-check.cjs`, `storage-source-check-private.json`, `claims.cjs`, `synthetic-claims.json`, `grocery-parity.json`, `report.py`, gate logs and `summary.log`. Original 4A/4B/4C evidence remains at its recovered paths and was not overwritten. Temporary storage is not a durable private backup guarantee; retain approved redacted report evidence for long-term review, and arrange private retention separately if raw reproducibility must survive temporary-directory cleanup.

Only the intended dated report was created inside the tracked repository. Original uncommitted audit, `docs/hub-discovery.md` and `firebase-debug 4.log` retain their initial SHA-256 values; no unrelated staging/deletion/overwrite. Production application files and existing tests remain byte-identical. No live recipe/plan or production usage-control data was changed; tests use isolated demo emulators. No dependencies installed, commit, push, deployment or firebase deploy.

### Exact CLAUDE.md session summary

```text
Files modified: none
Files created: audits/recipe-recommendations/RECOMMENDATION_QUALITY_EVALUATION_2026-12-03.md — offline quality/policy evaluation; /private/tmp/mea-4d-2026-12-03/ — private harnesses, review evidence, metrics and verification logs
Tests: 0 new / 2348 total (2347 passed, 1 intentional skip, 0 failed; focused 266 passed, frozen evaluation 16 passed)
Build: PASSED — second standard build with approved network access; first attempt failed Google Fonts downloads
Deployment: committed and pushed to main (no)
PRD.md updated: no — evaluation only; hypothetical policies not adopted
Unverifiable items: live AI selection/explanations/new ideas/latency/cost/quota state, current production effective catalog, historical per-week role/day intent, population matching accuracy, independent human/inter-rater validation, real devices/screen readers
Anything deferred or not completed: Prompt 4E independent validation and owner acceptance; IR-03/IR-04 remain partially verified; separate performance, logging, shared-card, timing-flake and residual normalization/package work; no Prompt 4D.1 recommended
```

Design gate: **no UI changes**. Commit: **none**. Deployment/data mutation: **none by this evaluation**; production revision verified separately above. Prompt 4D offline evaluation PASS; overall recommendation quality PARTIALLY VERIFIED; technical deployment READY; live quality NOT VERIFIED; initiative remains open.
