# Ingredient-Aware Recipe Recommendations

Initiative document for improving weekly meal-plan **Suggest Recipes** (Discover →
`/api/plan-suggestions`) so suggestions reuse ingredients already in the plan, prioritizing
perishables over pantry staples.

| Prompt | Scope | Status |
|---|---|---|
| 1 | Deterministic ingredient matching and scoring engine | **Done (2026-12-02)** |
| 2 | Recommendation pipeline and AI integration | **Done (2026-12-02)** |
| 3 | Recommendation explanations and user experience | **Done (2026-12-02)** |
| 4 | Independent end-to-end validation | **PARTIAL (2026-12-02)** |
| 4A | Frozen evaluation and canned tomato product-form correction | Implemented (2026-12-02) |
| 4B | Preparation, package notation, safe equivalence and additional-ingredient wording | Open |

PRD references: §5.27 (calculation), §6 (sharp edge), §7 (backlog).

---

## 1. Architecture and data flow

Approved direction:

```
weekly plan + available recipe collection (effective content)
        │
        ▼
deterministic ingredient extraction + matching      ← lib/recipeIngredientOverlap.ts (Prompt 1)
        │  buildRecipeIngredientProfile (per recipe)
        ▼
weighted candidate ranking                          ← rankRecipesByIngredientOverlap (Prompt 1)
        │  every candidate scored, no truncation
        ▼
bounded shortlist + structured evidence → AI culinary evaluation   (Prompt 2)
        │  one AI call; AI chooses by recipe ID
        ▼
explainable recommendations                          (Prompt 3)
```

**Ownership split.** Deterministic code owns factual ingredient matching (which recipes
list the same normalized grocery identity, and how much weight that overlap carries). AI owns
culinary compatibility, variety and recommendation judgment.

**Before Prompt 2.** Discover sent shared recipe content for the plan and a title-only catalog.
The route used roughly 400 characters of each planned recipe and the first 200 catalog titles
in its prompt. It asked the model to infer reuse, then looked up the selected title by case.

**Prompt 2 pipeline.** Discover resolves effective recipes, scores the full loaded catalog in
the browser, and submits a bounded JSON shortlist with normalized ingredient evidence. The AI
chooses from exact recipe IDs and proposes new dish ideas by mode. Discover uses the original
full overlap results for existing selections. The existing cards and actions remain in place.

## 2. Ingredient extraction pipeline

`lib/recipeIngredientOverlap.ts` reuses the shared grocery preparation pipeline and applies a
recommendation-specific projection for verified canned tomato products. Matching uses exact
recommendation identities:

1. `parseRecipeContent(content).ingredients` (`lib/recipeContent.ts`): only the ingredient span, so
   instructions, description and metadata are never read. It already drops explicit URLs, page-control
   lines and lines of 2 characters or fewer.
2. `prepareGroceryItem({ raw, rejectContentArtifacts: true })` (`lib/groceryItemPreparation.ts`) for
   **each line individually** (not `prepareRecipeGroceryItems`). This lets confidence be checked before
   deduplication. It rejects empty lines, ingredient subheaders (`isIngredientSubheader`) and explicit
   URLs, then yields `normalizedName` (`normalizeNoun`), `category` (`categorizeIngredient`),
   `unit`, display name and `confidence`.
3. The engine additionally excludes:
   - `confidence: 'low'` lines (e.g. `6 4 ears shucked corn`)
   - empty identities
   - **measurement-only** identities: every token is numeric, `to`, or a unit known to
     `isKnownUnit`, with at least one numeric token (e.g. `2 cups` → `2 cup`, which `parseIngredient`
     keeps verbatim with high confidence because it has no noun). The spice `1 tsp cloves` → `clove`
     is kept.
4. Project trusted canned tomato evidence from `can`/`cans`, explicit `canned`, or a can count
   with a recognized parenthesized measurement. The recommendation identity and display name keep
   the form. Conflicting or unrecognized tomato forms keep distinct text. See §13.
5. Deduplication by identity within a recipe. The **first occurrence** keeps its name, category and
   weight; order follows the recipe's ingredient order.

The default recommendation identity is the prepared item's `normalizedName`. Grocery merging
continues to use that key for every ingredient.

## 3. Public interfaces (verified)

```ts
import type { GroceryCategory } from './groceryCategories'

export interface IngredientOverlapRecipeInput { recipeId: string; title: string; content: string }
export interface IngredientOverlapItem { identity: string; name: string; category: GroceryCategory; weight: 0 | 1 | 3 }
export interface IngredientOverlapProfile { recipeId: string; title: string; ingredients: IngredientOverlapItem[] }
export interface RecipeIngredientOverlapResult {
  recipeId: string
  title: string
  sharedIngredients: IngredientOverlapItem[]
  additionalIngredients: IngredientOverlapItem[]
  sharedIngredientCount: number
  weightedOverlapScore: number
  weightedCoverage: number
}

export function buildRecipeIngredientProfile(recipe: IngredientOverlapRecipeInput): IngredientOverlapProfile
export function rankRecipesByIngredientOverlap(
  planned: readonly IngredientOverlapProfile[],
  candidates: readonly IngredientOverlapProfile[],
): RecipeIngredientOverlapResult[]

// Supporting exports (policy, for tests/docs/callers):
export const PERISHABLE_PRIORITY_CATEGORIES: readonly GroceryCategory[]
export const COMMON_STAPLE_IDENTITIES: ReadonlySet<string>
export function ingredientOverlapWeight(identity: string, category: GroceryCategory): 0 | 1 | 3
```

`content` must be the caller-resolved **effective** content. The module never fetches recipes,
metadata, preferences or Firestore records. It is pure, synchronous and never throws: non-string
or malformed content yields an empty profile.

## 4. Weighting policy (initial)

| Weight | Rule |
|---|---|
| **0** | Exact normalized identity in the staple list: `salt`, `kosher salt`, `sea salt`, `black pepper`, `ground black pepper`, `olive oil`, `extra virgin olive oil`, `vegetable oil`, `canola oil`, `water` (each passed through `normalizeNoun`). Checked first, so it overrides category. |
| **3** | Grocery category `Produce`, `Meat & Seafood`, `Dairy & Eggs` or `Bakery & Bread`. This is a **proxy** for perishability, not an expiration date. |
| **1** | Every other category: `Pantry & Dry Goods`, `Canned & Jarred`, `Sauces & Condiments`, `Spices & Seasonings`, `Nuts, Seeds & Nut Butters`, `Beverages`, `Other`. |

The staple list is independent of the grocery **Usually On Hand** preference, which is not read, and
of the retired `Staples` grocery category, which is not reused. Staples never use substring matching,
and pantry items, spices, oils and sauces are not classified as staples wholesale. Zero-weight
staples stay in profiles for traceability but never count toward overlap, additional ingredients or
coverage.

## 5. Matching and scoring invariants

- **Plan identity set** = the union of positive-weight identities across all planned profiles. An
  ingredient present in several planned recipes counts once.
- Candidates whose `recipeId` is in the plan are excluded.
- Duplicate candidate `recipeId`s: the **first occurrence in input order** is scored and later
  ones are ignored.
- Per candidate, over its unique positive-weight identities:
  - `sharedIngredients`: identities in the plan set, in candidate order
  - `additionalIngredients`: identities not in the plan set, in candidate order
  - `weightedOverlapScore = Σ candidate weight of shared identities`
  - `weightedCoverage = weightedOverlapScore / Σ all positive candidate weights`, between 0 and 1;
    **0 when the denominator is 0**
  - `sharedIngredientCount = sharedIngredients.length`
- Repeated candidate lines never multiply the score.
- Zero-overlap candidates are **retained** so downstream variety selection can use them.
- Ranking: score desc, then coverage desc, then shared count desc, then `recipeId` ascending by plain
  UTF-16 code-unit comparison (`'10' < '9'`, `'B' < 'b'`). This is locale-independent.
- No truncation and no recommendation count: every eligible candidate is returned.
- Inputs and their nested items are never mutated. Result arrays and items are fresh copies.
- Matching is exact normalized identity only. Conservative false negatives are preferred to
  unsupported matches.

**Not calculated, and must not be claimed by any caller:** actual remaining ingredient quantities,
package utilization, grocery cost savings, pantry availability, actual expiration, nutritional
suitability, or culinary compatibility. A "shared ingredient" means only that both recipes list
the same recommendation identity. It does not mean the user has that ingredient left over.

## 6. Representative scoring examples

These examples are exercised by `tests/recipeIngredientOverlap.test.ts`.

**Plan:** *Chicken Tacos*
- chicken thigh (Meat, 3), red onion (Produce, 3), cilantro (3), lime (3), corn tortilla (Bakery, 3)
- cumin (Spices, 1)
- kosher salt (0), olive oil (0)

| Candidate | Shared | Additional | Score | Coverage | Count |
|---|---|---|---|---|---|
| *Burrito Bowl*: chicken thighs, kosher salt, rice, black beans, cilantro, lime, in two subsections | chicken thigh 3, cilantro 3, lime 3 | rice 1, black bean 1 | **9** | 9/11 ≈ **0.818** | 3 |
| *Cumin Rice*: cumin, rice | cumin 1 | rice 1 | **1** | **0.5** | 1 |
| *Aglio e Olio*: spaghetti, garlic, olive oil, salt | none | spaghetti 1, garlic 3 | **0** | **0** | 0 |
| *Staples only*: salt, water, olive oil | none (olive oil is a staple) | none | **0** | **0** (empty denominator) | 0 |

Rank: Burrito Bowl, then Cumin Rice, then `aglio-olio`, then `staples-only` (the last two tie and are
ordered by recipe ID).

More examples:
- **Multiple planned recipes.** Three planned recipes all contain chicken thighs, and the candidate
  is chicken thighs plus rice. Score 3 (not 9), coverage 3/4, count 1.
- **Fresh vs frozen.** Plan `1 cup peas` vs candidate `1 cup frozen peas` gives `pea` ≠ `frozen pea`,
  so there is no match. Frozen peas in both recipes does match.
- **Staple-only overlap.** A plan and a candidate that share only kosher salt, olive oil, water and
  black pepper have score 0 and no shared evidence.

## 7. Test evidence

- `tests/recipeIngredientOverlap.test.ts`: **41 tests**:
  - extraction: 12
  - identity: 6
  - weighting: 5
  - scoring: 8
  - ranking: 10, including a 600-recipe synthetic catalog → 597 results with no truncation and a
    sort-order audit
- Regression suites re-run unchanged:
  - `recipeContent`, `recipeContentContamination`, `recipeContentWave1a`
  - `ingredientParser`, `groceryItemPreparation`, `groceryCategories`
  - `groceryIngredientBoundary`, `planSuggestionsCategories`
  - Result: 193/193 together with the new file.
- Full-suite baseline before changes: 2,073 passed, 1 failed, 1 skipped (2,075). The single
  pre-existing failure, `tests/addRecipeModal.test.tsx` › "makes success navigation explicit…",
  is load-dependent: that file passes 23/23 in isolation on repeated runs.

## 8. Known limitations (inherited from existing normalization; shared parser NOT changed)

1. **Prep descriptors stay in the identity**, so these pairs do not match (false negatives):
   - `2 cloves garlic, minced` → `garlic minced` vs `garlic`
   - `chopped fresh basil` vs `fresh basil`
   - `boneless skinless chicken thigh` vs `chicken thigh`
   - `grated parmesan` vs `parmesan`
   - `large egg` vs `egg`
   - `lemon juiced` / `zest of 1 lemon` vs `lemon`
2. **Hyphens are preserved.** `extra-virgin olive oil` ≠ `extra virgin olive oil`, so the hyphenated
   spelling is **weight 1, not a staple**. Likewise `freshly ground black pepper` and
   `salt and pepper to taste` are weight-1 Spices, not staples. Expanding the staple list needs
   human approval.
3. **Unresolved packaging text can enter the identity.** A supported line such as
   `1 (14 oz) can diced tomatoes` produces `canned diced tomato`. Broader forms remain open.
   `1 15 oz can diced tomatoes` still hits the shared low-confidence guard, and countable units
   can still lose purchase evidence outside the tomato scope, as in `1 can black beans`.
4. **Category quirks are inherited.**
   - `garlic salt` → Produce (a one-token tie resolved by rule order), so weight 3.
   - Bare `oregano` → Produce (3), but `dried oregano` → Spices (1).
   - `oat milk` → Beverages (1).
5. **Bare `pepper`** is Spices (weight 1, not a staple), and it never matches `black pepper` or
   `bell pepper`.
6. **Content with zero, or two or more, top-level `INGREDIENTS` headings** yields no ingredient lines
   from `parseRecipeContent`, so the profile is empty: no overlap, and coverage 0. A content block
   with an ingredient heading but no recognized method heading reads at most 20 lines (an existing
   parser horizon).
7. Unparsed noun phrases (e.g. `salt and pepper to taste`) are kept verbatim as identities. They
   match only the identical phrase.

## 9. Prompt 2 implementation

### Browser scoring and shortlist

- Discover uses `useAppData()` for shared recipes and owner-scoped metadata. The effective
  values for content, title and cuisine use `metas[id]?.overrides?.field || recipe.field`.
  Category uses `normalizeRecipeCategory(overrides?.category ?? recipe.category, recipe.id)`.
  Profiles are memoized from the loaded recipes and metadata. A loading or failed catalog,
  loading or failed metadata, or a planned ID absent from the catalog disables generation.
- One subscription to the existing selected-week document replaces the one-time read and
  observes additions and removals. The snapshot belongs to the authenticated user and
  selected week. Profile building and ranking add zero Firestore queries.
- In Existing or Both, the unchanged engine ranks every available recipe against the union
  of positive-weight plan ingredients. Already-planned IDs are excluded. The first candidate
  occurrence wins when an ID repeats, and zero-overlap candidates remain eligible.
- Policy `ingredient-overlap-v2` selects the first 30 eligible ranked candidates and
  up to 10 more. Each extra candidate gains one point for a known, unrepresented cuisine and
  one for a canonical, unrepresented category. Compare cuisines by case and collapsed
  whitespace. Blank, unknown, other, unspecified, n/a, none and null provide no new variety
  credit in their respective fields. Recompute represented values after each choice. Ties and
  any remaining slots follow the original deterministic rank. Emit at most 40 unique IDs in
  that original rank order.

### Schema version 2

`POST /api/plan-suggestions` accepts `{schemaVersion: 2, mode, plannedRecipes, candidates,
existingRecipeTitles}`. Both recipe evidence arrays carry `recipeId`, `title`, `cuisine`
and a canonical `category` or `null`. The planned array also carries `ingredientNames`
and `ingredientCount`. Candidates carry `sharedIngredientNames`, `sharedIngredientCount`,
`additionalIngredientCount`, `weightedOverlapScore` and `weightedCoverage`.

| Field | Maximum |
|---|---:|
| Serialized body | 256,000 UTF-8 bytes |
| Planned recipes | 21, with a minimum of 1 |
| Candidate recipes | 40 |
| Recipe ID and title | 300 UTF-16 code units each, nonblank |
| Cuisine | 100 UTF-16 code units |
| Names per planned recipe / shared names per candidate | 40 / 20 |
| Ingredient name | 200 UTF-16 code units, nonblank |
| Catalog titles | 500 |
| Meaningful ingredients per recipe | 1,000, including shared plus additional for candidates |
| Weighted overlap score | 3,000 (maximum weight 3 per meaningful ingredient) |
| Weighted coverage | 0–1 |
| Existing picks / new ideas | 3 each |
| Reason | 1,000 UTF-16 code units |

Counts and scores are finite nonnegative integers. The route validates count/name consistency,
unique IDs across the request, and basic score and coverage consistency. Sent names are exact
normalized identities from positive-weight profile evidence. The client orders bounded name
lists by weight descending and identity ascending. An overlong identity is omitted whole.
If the serialized request is oversized, it halves the optional planned-name, shared-name and
title caps in deterministic rounds, preserving IDs, counts and scores. If required data alone
is oversized, Discover surfaces an actionable error and skips the call.

The response body is `{existing: [{recipeId, reason}], new: [{title, cuisine, category, reason}]}`.
Successful responses carry `X-Plan-Suggestions-Version: 2`, which Discover requires. An
unsupported request version returns HTTP 400 with a refresh message. Older title-only requests
and responses have no fallback implementation.

| Mode | Candidates sent | Catalog title index | Result |
|---|---|---|---|
| Existing | Shortlist | Empty | Existing only. With zero eligible candidates, Discover shows the empty result locally and the API also short-circuits an empty request. |
| New | Empty | Bounded | New ideas only. |
| Both | Shortlist, possibly empty | Bounded | Both buckets; an empty shortlist still permits new ideas. |

The title index contains up to 500 unique normalized shared and effective titles, ordered by
normalized title. The server checks new titles against every title submitted in the index,
plan and shortlist, and deduplicates new ideas within the response. Discover also checks new
ideas against the complete locally available catalog, including both shared and effective
titles outside the index, on every display including a cache hit. Matching uses NFC, case
folding by JavaScript lowercase, and whitespace normalization. Exact normalized-title
matching can miss semantically similar dishes. The index has no effect on deterministic rank.

### AI selection and controls

The authenticated route verifies the Firebase token before parsing, keeps the bounded JSON
reader and Zod validation, and treats all browser-supplied evidence as untrusted. Recipe
IDs neither authorize actions nor trigger server recipe reads. AI receives JSON data separate
from the system instructions. FlavorGraph complements come from submitted planned ingredient
names. The route sends structured ingredients and metadata without full recipe content,
instructions, descriptions or source URLs. The model weighs culinary compatibility, reuse,
coverage and variety and supplies short reasons. Existing picks must match exact sent IDs.
The server filters unknown, already-planned and duplicate IDs in model order. New ideas
must use the canonical category taxonomy. Prompt guidance prohibits invented factual
overlap or claims about pantry availability, leftovers, cost or expiration.

A valid request that needs suggestions invokes `generateAIObject` once with the
`plan-suggestions` generation classification and the verified uid. The centrally configured
model, per-user quota transaction, lease, bounded retry policy and sanitized failure contracts
remain in place. Unauthorized, malformed, oversized, limit and provider failures retain the
401, 400, 413, 429 and 500 behavior. The client scoring path spends no AI quota.

### Cache and in-flight requests

The in-memory `aiCacheKey` uses the existing provider/model/cache identity and canonical
serialization of the owner, selected week, policy, exact mode and structured context, including
full effective planned content and full local overlap results for shortlisted recipes. It
covers metadata, shortlist order and membership, and the relevant title-index evidence.
Changes hide retired results immediately. A successful Add to plan updates membership
immediately, and the selected-week subscription supplies subsequent updates. The request
has its own abort controller and current-context guard for token resolution, response, errors
and cleanup. An old request cannot clear a newer request's spinner. Returning to an identical
context can restore its in-memory cache without automatically running AI.

## 10. Prompt 3 implementation

Discover passes cached `planSuggestions.existing[].overlap` and the selected plan’s
`planHasMeaningfulIngredients` flag to `components/PlanSuggestionIngredientEvidence.tsx`.
The component is presentation-only. It consumes the complete
`RecipeIngredientOverlapResult` with `{ overlap, planHasMeaningfulIngredients }`.
The same exact recipe IDs and model order drive the grid. Discover passes the effective
title and cuisine to the existing `RecipeCard`, which continues to receive personal
metadata for its image, category and other card behavior.

| Condition | Display |
|---|---|
| Plan has a matchable ingredient and candidate has positive overlap | “1 shared ingredient” or “N shared ingredients.” Up to six literal names are visible, and a counted disclosure shows every other name. |
| Candidate has meaningful ingredients but zero overlap | “No shared non-staple ingredients found.” The additional ingredient disclosure remains available. |
| Candidate has no meaningful ingredient evidence | “No matchable non-staple ingredients found for this recipe.” |
| Plan has no meaningful ingredient evidence | “Ingredient comparison unavailable for this week’s plan.” This state takes precedence and hides ingredient comparisons. |
| Only part of the plan has meaningful evidence | One note above the collection results explains that matches use the available evidence. |

“Shared” means the same normalized identity appears in both recipe lists. “Additional”
means a positive-weight candidate identity is absent from the planned recipe lists.
The page explains the recipe-list comparison and common-staple exclusions once above the
collection results. The “1 additional ingredient” or “N additional ingredients” disclosure
starts collapsed and includes every name. A candidate with positive overlap and no additional
ingredients shows “No additional matched ingredients outside your plan.”

Ingredient tags use each item’s exact display name and stable identity as its React key.
Raw identity keys, ranking, weights, scores and weighted coverage are internal. The
coverage ratio measures weighted recipe overlap and gives no information about pantry stock.
The review uses the established Warm Pantry surfaces, font, borders and focus treatment.
The grid remains one column on phones, two from `sm`, and three from `lg`.
Tags and long names wrap. Native summaries use the browser's keyboard and expanded-state
semantics. The component adds no motion.

The reason remains attributed as “AI suggestion” below the deterministic evidence. A model
reason can still contain unsupported claims despite the route’s instructions. Discover uses
the existing reason text and derives every ingredient statement from the deterministic result.
The New Ideas card shows “AI idea — ingredient overlap not yet verified.” A generated draft
shows “Generated recipe draft — ingredient overlap not verified.” Existing draft counts,
cooking methods and save actions remain available. Comparing generated drafts is deferred.

### Verification

Node 24.19.0 baseline with `VITEST_MAX_WORKERS=1 npm test` passed 2,180 tests with one skip
(2,181 total). Prompt 3 adds 33 tests without replacing or removing coverage.
The focused run passed 228 tests across 13 files, including the evidence component,
Discover cache and publication regressions, the scoring and route boundaries, and real
`RecipeCard` plan actions in `tests/weekPlanState.test.tsx`.

Before and after screenshots were captured with Chromium using the real Discover page,
RecipeCard and styles. The loopback preview substituted synthetic authentication, catalog
and plan fixtures, and intercepted AI responses. At 375, 390, 768, 1280 and 1440 pixels,
both collapsed and expanded layouts passed the viewport and ingredient overflow checks.
Keyboard Enter and Space operated the disclosures, focus was visible, and an unbroken
ingredient name wrapped with the full text intact. The browser exercised partial and
unavailable evidence, zero overlap, new ideas, generated drafts, Both results and loading,
empty and error states. The browser made no external requests. The existing RecipeCard
bookmark can overlap long card text in a narrow desktop column, as visible in the
before captures. The evidence panels and shared RecipeCard behavior remain independent.

## 11. Prompt 2 verification

The Prompt 1 commit was verified in local `main` and tracked `origin/main`. The fresh Node
24.19.0 baseline contains 2,116 tests. The first full run with loopback access reproduced the
pre-existing Add Recipe navigation timing failure and encountered seven grocery cleanup emulator
failures. A repeat on the unchanged commit with one Vitest worker passed 2,115 tests with one
skip. Prompt 2 adds 65 tests without removing any. The post-build full run passed 2,180 with
one skip (2,181 total) using `VITEST_MAX_WORKERS=1 npm test`, the same worker configuration
as the passing baseline. Focused regressions passed 295 tests across 15 files. Typecheck,
lint and the production build passed. Lint reported six existing warnings.

Synthetic tests exercise a high-ranking candidate at catalog index 231 (zero-based), personal
plan and candidate ingredient overrides, shared and effective titles outside a 500-item
index, and late responses across user, week and mode changes. Route tests mock AI and verify
the call count, API bounds and quota handling. Production AI quality, live Firestore sync and
performance at a production catalog size were outside automated verification.

## 12. Prompt 4 independent validation

The [December 2, 2026 audit](../audits/recipe-recommendations/INGREDIENT_AWARE_RECOMMENDATIONS_VALIDATION_2026-12-02.md)
reported **PARTIAL** readiness at commit `574d685904f924afa2c00971e27b50356fb96f71`. It found
one P1, six P2 and three P3 findings and supported continued production use with the documented
limitations. The audit compared historical snapshot data and selected plans. Current effective
production content, real-device behavior and live AI quality remain open.

- **Browser and cache:** `app/discover/page.tsx` owns the user/week scope, effective catalog,
  confirmed results and in-memory context key. Validate additions, removals, content edits,
  private overrides and late responses against real catalog behavior. Check interaction and
  readability on desktop and mobile. The “Existing matches” and “New ideas” branches are the
  entry points. `PlanSuggestionIngredientEvidence` takes
  `{ overlap: RecipeIngredientOverlapResult, planHasMeaningfulIngredients: boolean }`.
- **Matching quality:** `lib/recipeIngredientOverlap.ts` builds and ranks effective profiles.
  Review exact-identity matches from the real catalog, false negatives from preparation
  descriptors, category-derived weights and the supported staple list. Use
  `lib/planSuggestionCandidates.ts` to audit selection relevance and culinary variety.
- **Live AI and authorization:** `lib/planSuggestionsSchema.ts` and
  `app/api/plan-suggestions/route.ts` own the version 2 evidence contract and exact-ID
  filtering. Independently verify live culinary reasons for relevance, variety and unsupported
  stock or ingredient claims, and verify authorization, request bounds, one logical AI call
  and abuse limits. Exact normalized-title checks can miss semantically similar dishes.
- **Production verification:** Confirm the deployed commit, test live performance and cache
  behavior at production catalog size, and review Firestore and AI usage. The synthetic
  browser run covers presentation and client behavior. Live recommendations, Firebase
  latency, real-device browsers and deployment still require independent verification.

## 13. Prompt 4A product-form remediation

The original P1 reproduced with a plan listing `2 tomatoes` and a candidate listing
`1 can tomatoes`. Shared preparation retained `unit: can` but supplied the same normalized
`tomato` noun and Produce category for both. Recommendation profiling ignored the unit,
reported a shared ingredient and awarded weight 3. Recommendation evidence now distinguishes
`canned tomato` (display `canned tomatoes`, **Canned & Jarred**, weight 1) from fresh Produce
(weight 3). `1 can diced tomatoes` and `1 (14 oz) can diced tomatoes` both match
`canned diced tomatoes`. Plain, diced, crushed and whole canned forms keep their modifiers.
Existing frozen, dried, cut, bone, ground and fat-content distinctions remain protected.

The browser key already includes the policy version, payload and complete shortlisted
evidence. The route uses the same policy version for the existing generation call.
`ingredient-overlap-v2` retires the old policy context. The version 2 API, 30 plus 10
shortlist, weighting policy and exact staple list are unchanged, and shared grocery parsing,
categorization and persistence use the same code paths.

The [verification report](../audits/recipe-recommendations/INGREDIENT_PRODUCT_FORM_REMEDIATION_2026-12-02.md)
records fixture versions, checksums, methodology and separate outcomes. The historical 84-pair
challenge increased from 24 to 25 true positives (37.5% to 39.1% recall). The 29-case development
set increased from 3 to 6 true positives and the 108-case frozen holdout from 26 to 28.
All three had zero false positives before and after. The separate 14-case product regression
set went from two false positives to zero. The same 12 scenarios ranked all 288 historical
effective recipes with no rank or shortlist movement. Additional evidence changed.

Prompt 4B owns conservative preparation equivalence, explicitly bounded package notation,
safe equivalence and additional-ingredient wording. Use the remaining cases listed in the
verification report, and freeze new held-out pairs before tuning. Keep the initiative open.
