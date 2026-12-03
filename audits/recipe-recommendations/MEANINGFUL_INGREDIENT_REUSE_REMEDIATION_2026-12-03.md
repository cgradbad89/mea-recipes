# Meaningful Ingredient Reuse Remediation — Prompt 4D.1

Date: December 3, 2026. Base commit: `63f3d69`. Policy: `ingredient-overlap-v3` → `ingredient-overlap-v4`.
Scope: deterministic weighting, ranking, AI instructions and Discover evidence presentation.
The API schema stays version 2. No dependencies, infrastructure, Firestore rules, indexes, data
paths or production data changed. No paid AI requests were made.

## 1. Product-owner feedback

The owner reported that weekly recommendations overweighted seasonings and pantry items. The
example was *Smashed Cucumber Edamame Rice Bowl*, recommended against a pork shoulder plan for about
six seasoning matches.

## 2. Reproduction (offline, November 30 snapshot, 288 recipes)

The plan was `pressure-cooker-spicy-pork-shoulder`.

Under v3, the top 5 were all made entirely of weight-1 matches:

1. smashed-cucumber-edamame-rice-bowl: score 5 (soy sauce, rice vinegar, sesame oil, honey, sesame seed)
2. korean-bulgogi-beef-bowls: score 5
3. miso-glazed-eggplant: score 4
4. gochujang-noodles-with-crispy-tofu: score 4
5. japanese-cold-soba-noodle-salad: score 4

A synthetic candidate B shared the exact pork shoulder line and nothing else. It ranked **#7 under
v3** and **#1 under v4**, with the cucumber bowl moving to #2.

In the actual catalog, no candidate shares a priority identity with this plan. The identities
`boneless pork shoulder cut into two or three piece` and the long cucumber preparation phrase do
not normalize to shared identities. Under v4 this plan is therefore a supporting-only fallback,
and the AI is told so. This is a normalization recall limit, not a weighting defect.

## 3. Root cause

v3 ranked by weighted score alone. Weight 3 applied to every perishable-category identity,
including garlic, onions, citrus, butter and broth. Five pantry matches (score 5) therefore beat
one fresh meat match (score 3), and aromatics inflated fresh-looking scores.

## 4. Change

| Area | v4 |
|---|---|
| Weights | 0 staples (unchanged). **3 priority:** perishable category with no supporting rule. **1 supporting:** non-perishable category, or a perishable identity demoted by `SUPPORTING_INGREDIENT_RULES`. No promotions. |
| Supporting rules | preserved-form, ground-spice, garlic (not garlic chives), onion/shallot (not green/spring onion), ginger/potato/yam, lemon/lime, butter, shelf-stable bread, broth/stock, anchovy. See docs §16. |
| Ranking | Distinct priority-match count desc → score → coverage → shared count → `recipeId`. |
| Shortlist | Established 30 overlap + 10 variety, maximum 40, over the new order. |
| AI prompt | Priority/supporting definitions and derived counts `(score − count)/2`. Primary-pool sentence when ≥3 priority candidates exist, otherwise explicit fallback. Reasons name priority ingredients. `promptVersion` v4. |
| Presentation | Priority matches first. Other shared ingredients in a disclosure, or “No priority ingredient matches.” Updated section explanation. |

### Adjustment 1: strict primary pool rejected

A selector that restricted the overlap tranche to priority matchers was tried when ≥3 existed. It
shrank shortlists (H6: 40 → 14) and retained 39 instead of 47 of 57 strongly reviewed candidates.
It was reverted. The primary-pool rule lives in the AI instructions instead.

## 5. Weight-change statistics (288 recipes)

- 650 weights changed 3 → 1, 0 changed 1 → 3, and there were 0 identity, category or name differences.
- Rule hits: garlic 193, onion 153, citrus 144, long-storage produce 66, preserved form 39,
  butter 37, shelf-stable bread 7, broth 6, ground spice 3, anchovy 2.
- Snapshot SHA-256: `8068ce3067852ccb7d8c079c767c732d3c960d3ef2e9b5b8c6f0ee74e8bb8075`.

## 6. Scenario comparison (top 3; P = priority matches, S = shared)

| Scenario | v3 | v4 |
|---|---|---|
| H1 | unchanged | unchanged |
| H2 | souvlaki P1, curry chickpeas P1, doro wat P1 | souvlaki P1, chicken tinga P1, chipotle pozole P1 |
| H3 | all P0 | unchanged (no eligible priority matches in top) |
| H4 | chicken-wild-rice P1, butter beans P2, red lentil soup P0 | butter beans P2, 176 P2, ricotta meatballs P2 |
| H5 | sausage-white-bean P1, souvlaki P1, chile-crisp tofu P1 | souvlaki P1, sausage-white-bean P1, cucumber-tomato salad P1 |
| H6 | tacos al pastor P0, charred corn P1, bistec tacos P0 | charred corn P1, shrimp biryani P1, queso wrap P1 |
| H7 | 178 P1, mango black bean P1, taco soup P0 | 178 P1, mango black bean P1, red beans and rice P1 |
| H8 | 186 P1, mei fun P1, chile-crisp tofu P1 | cucumber-tomato salad P2, house salad P2, black lentil harissa bowl P2 |
| C1 | garlic-parmesan potatoes P0 first | butter beans, farro-kale, lentil-sausage soup |
| C2 | acorn squash first, all P0 | reordered, all P0 |
| C3 | — | moroccan carrot chickpea soup P1 first |
| C4 | 171 P0 first | chicken meatballs orzo P2, bulgogi P1, tocino P1 |
| N1 owner pork plan | cucumber bowl #1 | unchanged fallback (no eligible priority match) |
| N2, N5, N6, N7 | — | no eligible priority match, fallback order |
| N3 meat + veg | — | 3/3 with priority matches |
| N4 fresh herbs | — | sausage white bean, tom kha, 194 |
| N8 diverse | — | 3/3 with priority matches |

Shortlisted candidates with a priority match, v3 → v4:

| H1 | H2 | H4 | H5 | H6 | H7 | H8 | C4 | N4 | N8 |
|---|---|---|---|---|---|---|---|---|---|
| 9→13 | 10→15 | 12→27 | 5→8 | 1→4 | 5→11 | 23→32 | 10→25 | 25→32 | 4→8 |

Shortlist size is 40 in every scenario.

Top-3 reviewer rubric means, where rated (v3 → v4):

| H2 | H4 | H5 | H6 | H8 | C1 | C2 | C3 | C4 |
|---|---|---|---|---|---|---|---|---|
| 3.93→4.20 | 3.87→4.00 | 4.13→4.07 | 3.67→3.90 | 4.00→4.40 | 3.73→4.00 | 3.47→3.60 | 3.73→3.70 | 3.40→3.80 |

Several v4 top-3 entrants were not reviewed in Prompt 4D. Their IDs are in the private log.

Strongly reviewed candidates (mean ≥ 4) retained in the shortlist: **47/57 → 43/57**. Every
scenario retains at least two.

- Losses (all supporting-only, now v4 ranks 31–52): H2 chicken stew, H4 chicken stew, H7 crispy
  gnocchi, H7 sautéed kale, H8 smashed cucumber bowl, C4 sautéed kale, C4 cauliflower tacos.
- Gains: C3 rice pilaf, C4 shakshuka with feta, C4 three-cup tofu.

Cuisine diversity in the shortlist is roughly preserved (H6 22→18, C4 23→19, N4 19→22).

## 7. Regression

- **Frozen evaluation** (23 tests passed):
  - historical TP 64, FP 0, FN 0 (recall 100%)
  - development 12/13
  - holdout 41/41
  - holdout-v2 35/39 = 89.74%
  - protected failures 0; lost matches 0
  - labels and fingerprints unchanged
- **Grocery differential:** 288 recipes / 3,834 rows / 3,739 prepared. Digest
  `23949dfc8f1977eb16686b89f141ed24214839af49cc23783963602c333e98b7`, identical to Prompts 4D and 4E.
- **Chromium 159.0.8154.6** on a loopback fixture (`next dev --webpack`) with intercepted AI responses:

  | Width | Columns | Clipped | Overflow |
  |---|---|---|---|
  | 390 | 1 | 0 | no |
  | 768 | 2 | 0 | no |
  | 1440 | 3 | 0 | no |

  - Space/Enter/Tab activation works, with visible focus outlines.
  - One POST per action; no blocked or external requests; no page errors.
  - Loading and error states were captured.
  - The inherited RecipeCard bookmark overlap is visible and out of scope.

## 8. Tests

Six suites were extended:

- `recipeIngredientOverlap`
- `recipeIngredientOverlapEvaluation`
- `planSuggestionCandidates`
- `planSuggestionsRoute`
- `discoverRecipeCollision`
- `planSuggestionIngredientEvidence`

Coverage includes classification lists, rule names, product-form and meat-cut distinctions,
weight consistency for equivalent spellings, no promotions, priority-first ordering, the owner
example, supporting-only fallback, derived-count validity, primary-pool prompt branches, strict
schema rejection of derived fields, the v3 → v4 cache identity change, and grouped evidence
rendering. Existing expectations that encoded v3 weights were reconciled to v4 semantics; no test
was deleted.

## 9. Limitations

- Classification is textual and category-based, not actual freshness or pantry stock.
- Normalization recall limits can hide genuine priority matches, as in N1.
- Fresh citrus, garlic and onions are intentionally supporting.
- Primary-pool adherence and reason quality from the live model are unverified.
- Strong-candidate shortlist retention fell by four.

## 10. Show-more-matches handoff (not implemented)

Reuse the full local `ranked` result for the current plan context. Exclude displayed and planned
IDs. Keep priority-first order and `PlanSuggestionIngredientEvidence`, and label the items as
deterministic matches. Scope them to the existing cache key and stale-context and owner-change
protection. Make no AI or Firestore calls. Tracked in the PRD Feature Backlog.

## 11. Private artifacts (not committed; `go-rwx`)

`/private/tmp/mea-4d1-2026-12-03/` contains:

- `v3/lib/` (HEAD sources)
- `evaluate.cjs`, `synthetic-plans.cjs`
- `outputs-*-private.json`, `evaluate-1.log` (rejected strict pool), `evaluate-final.log`
- `owner-repro.cjs/.log`
- `frozen.log`, `grocery-current.json`
- `browser-check.cjs`, `browser.log`
- gate logs
- `screens/{loading,evidence,section,error}-{390,768,1440}.png`

Reviewer ratings were reused from `/private/tmp/mea-4d-2026-12-03/`.
