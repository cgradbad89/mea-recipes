# Ingredient-Aware Recipe Recommendations

Initiative document for improving weekly meal-plan **Suggest Recipes** (Discover →
`/api/plan-suggestions`) so suggestions reuse ingredients already in the plan, prioritizing
perishables over pantry staples.

| Prompt | Scope | Status |
|---|---|---|
| 1 | Deterministic ingredient matching and scoring engine | **Done (2026-12-02)** |
| 2 | Recommendation pipeline and AI integration | **Done (2026-12-02)** |
| 3 | Recommendation explanations and user experience | Not started |
| 4 | Independent end-to-end validation | Not started |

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

`lib/recipeIngredientOverlap.ts` reuses the existing grocery pipeline exclusively. It adds no parser,
no unit vocabulary, and no fuzzy, substring, substitution or AI identity:

1. `parseRecipeContent(content).ingredients` (`lib/recipeContent.ts`): only the ingredient span, so
   instructions, description and metadata are never read. It already drops explicit URLs, page-control
   lines and lines of 2 characters or fewer.
2. `prepareGroceryItem({ raw, rejectContentArtifacts: true })` (`lib/groceryItemPreparation.ts`) for
   **each line individually** (not `prepareRecipeGroceryItems`). This lets confidence be checked before
   deduplication. It rejects empty lines, ingredient subheaders (`isIngredientSubheader`) and explicit
   URLs, then yields `normalizedName` (`normalizeNoun`), `category` (`categorizeIngredient`) and
   `confidence`.
3. The engine additionally excludes:
   - `confidence: 'low'` lines (e.g. `6 4 ears shucked corn`)
   - empty identities
   - **measurement-only** identities: every token is numeric, `to`, or a unit known to
     `isKnownUnit`, with at least one numeric token (e.g. `2 cups` → `2 cup`, which `parseIngredient`
     keeps verbatim with high confidence because it has no noun). The spice `1 tsp cloves` → `clove`
     is kept.
4. Deduplication by identity within a recipe. The **first occurrence** keeps its name, category and
   weight; order follows the recipe's ingredient order.

The canonical identity is the prepared item's `normalizedName`, the same key grocery merge uses.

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
the same normalized grocery identity. It does not mean the user has that ingredient left over.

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
3. **Packaging text can enter the identity.** `1 (14 oz) can diced tomatoes` → `14 oz can diced tomato`,
   which does not match `diced tomato`. Countable units are stripped only when they lead the line
   (`1 can black beans` → `black bean`).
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
- Initial policy `ingredient-overlap-v1` selects the first 30 eligible ranked candidates and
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

## 10. Prompt 3 handoff

In `app/discover/page.tsx`, the “Existing matches” grid maps
`planSuggestions.existing: { recipe: Recipe; reason: string; overlap: RecipeIngredientOverlapResult }[]`.
The existing `RecipeCard`, reason line and Add to plan button are the points to extend.

- Read verified shared names from `overlap.sharedIngredients[].name`. Each item also carries
  `identity`, grocery `category` and `weight`. Use `additionalIngredients[].name` for meaningful
  ingredients whose identities are absent from the planned recipes. These are recipe-list
  comparisons.
- Use `sharedIngredientCount` and `additionalIngredients.length`; their sum is the meaningful
  candidate ingredient count. `weightedOverlapScore` and `weightedCoverage` are available,
  with coverage defined as the share of the candidate's total positive ingredient weight
  found in the plan. Keep AI `reason` as a culinary explanation separate from these facts.
- A positive additional count with zero shared ingredients represents a candidate with zero
  overlap. If both arrays are empty, the candidate has no usable positive-weight profile.
  Planned profile availability is available from `planCurrentRecipes[].profile.ingredients`.
  An empty plan profile makes comparison evidence unavailable. Distinguish it from a recipe
  that has usable ingredients but no overlap. Treat ordinary zero-overlap picks as possible
  variety choices.
- In the “New ideas” branch, `planSuggestions.new` has `title`, `cuisine`, `category` and
  `reason`. Its ingredients are hypothetical, including those in the separately generated
  draft. Label them accordingly. Keep the generate, review, queue and save paths and avoid
  inferring stock, quantity, savings or expiration.

Prompt 3 owns evidence presentation and copy. Prompt 4 owns independent end-to-end validation.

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
