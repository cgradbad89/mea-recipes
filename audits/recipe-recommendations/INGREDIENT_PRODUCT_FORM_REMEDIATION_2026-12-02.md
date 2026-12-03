# Ingredient product-form remediation verification

December 2, 2026, America/New_York. Scope is Prompt 4A. The December 2 independent audit remains **PARTIAL**, and the recommendation initiative stays open. The product-form correction passes the local evaluation gates below. The [original audit](INGREDIENT_AWARE_RECOMMENDATIONS_VALIDATION_2026-12-02.md) records the broader findings and historical results.

## IR-01 reproduction and correction

Baseline local main, tracked origin/main and GitHub main all resolved to `574d685904f924afa2c00971e27b50356fb96f71` before changes. The original synthetic fixture from the audit pairs a plan row of `2 tomatoes` with a candidate row of `1 can tomatoes`. Both directions are exercised by the protected fixture.

| Boundary | Fresh line | Canned line on baseline |
|---|---|---|
| `parseRecipeContent` | `2 tomatoes` | `1 can tomatoes` |
| `parseIngredient` | quantity `2`, empty unit, name `tomatoes`, high confidence | quantity `1`, unit `can`, name `tomatoes`, high confidence |
| `prepareGroceryItem` | empty unit, normalized name `tomato`, Produce | unit `can`, normalized name `tomato`, Produce |
| `buildRecipeIngredientProfile` | identity `tomato`, name `tomatoes`, Produce, weight 3 | identity `tomato`, name `tomatoes`, Produce, weight 3 |
| `rankRecipesByIngredientOverlap` | planned identity `tomato` | one shared ingredient, score 3, coverage 1 |

The initial recommendation builder read `normalizedName` and category and discarded the prepared unit. A separate single-test reproduction failed on the baseline with a shared count of 1 and a score of 3. After the correction, the fresh profile still has `tomato` at weight 3. The canned profile has `canned tomato`, display name `canned tomatoes`, category `Canned & Jarred` and weight 1. The original pair now yields shared count 0, score 0 and coverage 0.

The projection uses the prepared form of `can`/`cans`, an explicit `canned` name, or a source prefix with a positive can count and one known parenthesized measurement. It reuses the existing unit vocabulary and retains the verified plain, diced, crushed, whole, peeled and fire-roasted identifiers where applicable. A can with an unverified tomato noun phrase keeps its container marker in the identity. Ambiguous and compound package syntax can remain unmatched. Equivalent canned lines deduplicate on the projected identity, and fresh and canned lines can coexist in one profile. The first occurrence supplies the display name.

| Pair | Corrected result |
|---|---|
| `1 can tomatoes` / `2 fresh tomatoes` | Distinct |
| `2 cans tomatoes` / `1 can tomatoes` | Shared `canned tomato`, weight 1 |
| `1 can of tomatoes` / `canned tomatoes` | Shared `canned tomato`, weight 1 |
| `1 (14 oz) can diced tomatoes` / `canned diced tomatoes` | Shared `canned diced tomato`, weight 1 |
| `canned diced tomatoes` / `fresh diced tomatoes` | Distinct |
| `canned diced tomatoes` / `canned crushed tomatoes` | Distinct |
| `1 package chicken breasts` / `2 chicken breasts` | Shared `chicken breast`, weight 3 |

## Frozen evaluation foundation

Each tracked row contains two ingredient excerpts, a neutral case ID, a fixed expected classification and rationale, a stratum, a protection flag and a source classification. The historical rows also carry the audit's original prediction. Source recipe IDs, recipe titles, full recipe contents, owner data and meal-plan membership remain in the private local evidence. The original audit, its pair labels and its saved results were preserved.

| Version and path | Cases and strata | SHA-256 of fixture bytes before engine changes |
|---|---|---|
| [development-v1](../../tests/fixtures/ingredient-recommendations/development-v1.json), historical challenge section | 84. Repeat 24, prep 30, package 10, protected 20 | `bb0d1b868fbeca4e70cc35a7921096255908f499073750446b73c29fdbb586f8` |
| development-v1, development section | 29. Exact 3, preparation 4, staple 4, package 6, form 7, ambiguity 5 | Same fixture checksum |
| development-v1, protected section | 14. Original P1 1, canning 6, other forms 7 | Same fixture checksum |
| [holdout-v1](../../tests/fixtures/ingredient-recommendations/holdout-v1.json) | 108. Reuse, fresh/canned, fresh/frozen, fresh/dried, meat cut, product form, preparation, package and ambiguity, 12 each | `236e31e1ed8e11d4aa3bb2119f28c178f54cf7cc7282867414cf437bf04de237` |

The 84 historical pairs came from the audit's selected normalized-identity strata and first qualifying cross-recipe lines in sorted ID order. An audit reviewer labeled the excerpts for safe ingredient reuse. The audit's eight ancillary staple-spelling examples were outside the 84-pair sample. The development references use audit themes, representative catalog-derived wording and synthetic controls. The holdout uses separately composed synthetic ingredient-only pairs with wider food families. It reserves most non-tomato forms for evaluation and intentionally keeps a few tomato forms to cover IR-01. The fixture test verifies unique IDs and rejects exact or reversed duplicate pair text across the holdout and reference sets.

The comparison question was whether one purchased ingredient can safely serve both listed uses, with approved zero-weight staples excluded from meaningful evidence. The author classified the new pairs by reading the two texts and recorded a rationale before running the revised engine. Explicit forms, cuts, bone state and fat content that change the purchased product were kept distinct. Plausible alternatives and unspecified forms were marked ambiguous. The same agent authored the new sets, implemented the rules and ran the evaluation. The holdout was frozen and hashed before the implementation and was evaluated after the rules were written, without rule tuning from holdout failures. It is a frozen evaluation set without a blinded second rater. These selected samples do not estimate catalog-wide accuracy.

## Before-and-after matching

Every pair went through normal profile construction and positive-weight ranking in both directions at the original revision and through the corrected engine. Both directions agreed for every pair. Ambiguous cases remain outside the binary matrix. Precision, recall and F1 use the corresponding binary denominators. An em dash indicates an undefined denominator.

| Dataset | Revision | TP | FP | TN | FN | Precision | Recall | F1 | Protected failures | Excluded |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Historical challenge | Baseline | 24 | 0 | 20 | 40 | 100% | 37.5% | 54.5% | 0 / 20 | 0 |
| Historical challenge | 4A | 25 | 0 | 20 | 39 | 100% | 39.1% | 56.2% | 0 / 20 | 0 |
| Development | Baseline | 3 | 0 | 11 | 10 | 100% | 23.1% | 37.5% | 0 / 7 | 5 |
| Development | 4A | 6 | 0 | 11 | 7 | 100% | 46.2% | 63.2% | 0 / 7 | 5 |
| Holdout | Baseline | 26 | 0 | 55 | 15 | 100% | 63.4% | 77.6% | 0 / 55 | 12 |
| Holdout | 4A | 28 | 0 | 55 | 13 | 100% | 68.3% | 81.2% | 0 / 55 | 12 |
| Protected regression | Baseline | 0 | 2 | 12 | 0 | 0% | — | 0% | 2 / 14 | 0 |
| Protected regression | 4A | 0 | 0 | 14 | 0 | — | — | — | 0 / 14 | 0 |

- **Historical:** A64 changed from FN to TP. The 15-ounce and 28-ounce cans of crushed tomatoes now share the same identity. All original true positives and true negatives were retained.
- **Development:** D15, D16 and D17 changed from FN to TP. They cover explicit plain canned wording, measured diced tomatoes and equivalent whole canned tomatoes. D25–D29 remain excluded.
- **Holdout:** H85 and H86 changed from FN to TP. They cover measured whole peeled tomatoes and measured crushed tomatoes. H97–H108 remain excluded. H103, where `1 can fresh sweet corn` conflicts with explicit fresh language, receives overlap with fresh corn in both engines. It is unresolved evidence outside the tomato correction and is tracked for 4B.
- **Protected:** P01 (original `2 tomatoes` versus `1 can tomatoes`) and P06 (fresh tomatoes versus the contradictory `1 can fresh tomatoes`) changed from FP to TN. All 14 protected cases pass. No definitively valid prior match was lost across the evaluations and no new FP appeared.

To reproduce the tables, use Node 24.19.0 and run the following command. For the baseline, archive the verified revision into a temporary directory, use the same installed dependencies, copy the two fixture files and evaluation test into it, and run the same command with Vitest's `-t measures` filter. This evaluates both revisions and prints matched case IDs without applying the corrected non-match assertions to the baseline.

```sh
MEA_INGREDIENT_EVALUATION_REPORT=1 VITEST_MAX_WORKERS=1 npm test -- \
  tests/recipeIngredientOverlapEvaluation.test.ts --disableConsoleIntercept
```

## Candidate ranking and integration

Replayed the audit's eight previously observed scenarios H1–H8 and four controlled scenarios C1–C4 on the same November 30 historical snapshot. The audit harness resolved the same 288 owner-effective recipes and used the original scenario memberships. The baseline replay reproduced the original top three candidate IDs and the planned and shared name counts for every scenario. Both replays passed the version 2 request schema and preserved every eligible candidate until the top 30 plus ten variety choice stage. Each final shortlist had 40 unique exact IDs.

| Scenario | Eligible | Rank, score or coverage changes | Top three, top 30 or shortlist changes | Candidate evidence changes |
|---|---:|---:|---:|---:|
| H1 | 287 | 0 | 0 | 9 |
| H2 | 284 | 0 | 0 | 9 |
| H3 | 286 | 0 | 0 | 9 |
| H4 | 284 | 0 | 0 | 8 |
| H5 | 285 | 0 | 0 | 9 |
| H6 | 286 | 0 | 0 | 9 |
| H7 | 280 | 0 | 0 | 9 |
| H8 | 280 | 0 | 0 | 9 |
| C1 | 286 | 0 | 0 | 9 |
| C2 | 286 | 0 | 0 | 9 |
| C3 | 286 | 0 | 0 | 9 |
| C4 | 283 | 0 | 0 | 9 |
| Total | 3,413 plan–candidate comparisons | 0 | 0 | 107 |

A controlled canned plan demonstrates the ranking effect. With `1 can tomatoes` planned, the loose-tomato candidate was first at score 3 and the explicitly canned candidate was second at score 0. The corrected rank reverses those entries. The canned candidate scores 1 with full coverage and the loose-tomato candidate scores 0. The historical scenarios contain no observed ranking effect from IR-01.

Discover sends the corrected normalized identity, score and counts in the existing version 2 payload and renders the corrected name from its complete local exact-ID evidence. `ingredient-overlap-v2` participates in the existing owner, week, request and full-evidence cache key, which changed for all replayed contexts. The route uses the same policy constant for the existing centralized generation call. Mocked Discover coverage confirms that effective overrides feed the corrected payload and cards, an identical context reuses cached evidence, and a form edit retires evidence without automatically requesting suggestions. The selected-week listener remains a single subscription. Existing, New and Both modes, stale-response protections, publication, request limits, API schema and the zero-or-one logical AI call boundary retain their existing behavior. The client introduces no queries and the route has no recipe lookups.

The design gate permitted corrected names and classifications as existing evidence values. No UI source changed. Grocery parser, preparation, classifier and persistence code are unchanged. Focused verification passed 403 tests across 16 suites, including shared grocery parsing and preparation, categorization, nutrition and recipe-content extraction, and 11 further frozen evaluation tests passed. The fresh Node 24.19.0 base suite passed 2,213 tests with one intentional skip and zero failures using `VITEST_MAX_WORKERS=1 npm test` with local emulator loopback. The correction makes no production data changes and made no paid AI requests. Live provider output, current effective ingredient text, current override contents and actual device behavior were outside this verification. The replay and fixtures cannot establish live recommendation quality.

## Prompt 4B handoff

1. Start with A25–A54 and D04–D07. Prove narrow pairs such as explicit garlic preparation, fresh basil preparation, whole eggs after beating and grated Parmesan intended for the same purchase. Preserve exact source display, specified bone and skin state, ground versus whole, fat content and all P and H protected controls. For citrus, require source-explicit expressions such as “juice of 1 lemon” before treating an extracted part as coming from a whole fruit. Keep generic juice and optional alternative recipes unresolved.
2. Test the remaining A55–A63 and D13–D14 bean package examples and historical IR-10 lines such as `1 15 oz can diced tomatoes`, `1 14 ounce can coconut milk` and `1 14 ounce can black beans`. Require an explicit recognized package shape and verified product, keep bottle/jar/bag semantics conservative, and retain drained/rinsed descriptors until the rule is validated. H103 points to the risk of contradictory canned/fresh language outside tomato products. Resolve or abstain with explicit product-form evidence.
3. Treat holdout misses H73–H82 (preparation) and H87, H93, H94 (package examples) as handoff evidence. Create a fresh holdout before tuning those rules. D03 (`pinches saffron`) is a unit-word boundary miss and needs its own evidence before extending support. Keep staple-spelling and general perishability changes outside 4B's equivalence rules unless separately approved.
4. With a design-approved copy change, say “No matching ingredient name in your planned recipes” or equivalent match-based wording for additional ingredients. Qualify that preparation and packaging can affect comparisons. Preserve the factual boundary between recipe-list evidence and pantry stock.
5. Re-run historical, development and protected comparisons, and report fresh holdout results and shortlist movement. Gate on improved recall and no unexplained false positives. Keep the broader qualitative, accessibility, logging and live validation findings assigned to later remediation prompts.

Private source files and the local replay wrapper remain outside version control. The historical audit remains uncommitted.
