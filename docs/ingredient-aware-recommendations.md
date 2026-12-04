# Ingredient-Aware Recipe Recommendations

Initiative document for improving weekly meal-plan **Suggest Recipes** (Discover →
`/api/plan-suggestions`) so suggestions reuse ingredients already in the plan, prioritizing
perishables over pantry staples.

**CLOSED — CONDITIONALLY ACCEPTED** in Prompt 4F on December 3, 2026. The accepted
policy is `ingredient-overlap-v5`. Live AI quality remains **NOT VERIFIED**. See
[the owner decision and remaining maintenance](#19-product-owner-conditional-acceptance-and-initiative-closure).

The status column records each completed package's historical result.

| Prompt | Scope | Historical result |
|---|---|---|
| 1 | Deterministic ingredient overlap engine | **Done (2026-12-02)** |
| 2 | Recommendation pipeline and AI integration | **Done (2026-12-02)** |
| 3 | Ingredient evidence presentation | **Done (2026-12-02)** |
| 4 | Initial independent validation | **PARTIAL (2026-12-02)**, see §12 |
| 4A | Product-form correction | Implemented and verified on targeted cases (2026-12-02), see §13 |
| 4B | Conservative preparation normalization | Implemented (2026-12-02), with residual misses, see §14 |
| 4B.1 | Release verification | **PASS** for local release gates (2026-12-03), see §14 |
| 4C | Operational remediation | Implemented and locally verified (2026-12-03), with open profiling and physical-device checks, see §15 |
| 4D | Offline recommendation-quality evaluation | **PASS** for the authorized offline evaluation. Overall recommendation usefulness **PARTIALLY VERIFIED** and live AI quality **NOT VERIFIED**. |
| 4E | Independent readiness assessment | **READY FOR CONDITIONAL ACCEPTANCE** at the then-current v3 baseline. Live AI quality **NOT VERIFIED**. |
| 4D.1 | Meaningful ingredient prioritization | Implemented (2026-12-03), see §16 for the v4 trade-off |
| 4D.2 | Show more matches | Implemented and verified with automated and Chromium fixtures (2026-12-03), see §17 |
| 4D.3 | Targeted priority ingredient normalization | Verified scoped v5 implementation (2026-12-03), see §18 |
| 4E.1 | Final user-focused validation | **READY FOR CONDITIONAL ACCEPTANCE (2026-12-03)**. Current owner experience and live AI quality **NOT VERIFIED**. |
| 4F | Product-owner conditional acceptance and documentation closure | **CLOSED — CONDITIONALLY ACCEPTED (2026-12-03)**, see §19 |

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
recommendation-specific projection for verified preparation equivalence and explicit product forms (Prompt 4B; §14). Matching uses exact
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
4. Preserve explicit product forms before removing preparation wording. Contradictory canned/fresh,
   canned/dried, canned/frozen, fresh/frozen, fresh/dried and frozen/dried descriptions abstain.
   Recognize only verified package shapes using shared quantity/unit utilities. A recognized measured
   can may be re-prepared through the same pipeline to resolve an otherwise doubled-quantity guard;
   unrelated low-confidence lines remain excluded.
5. Apply bounded preparation rules, the scallion alias and source-explicit citrus equivalence.
   Keep compounds, alternatives and unverified forms distinct. Preserve authored display wording,
   adding explicit canned evidence when the source establishes it. Canonical equivalent identities
   receive consistent recommendation categories before weighting. See §14.
6. Deduplicate complete recommendation identities. The **first occurrence** supplies the display
   name; order follows the recipe's ingredient order. Category and weight do not depend on wording order.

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

// Prompt 4D.1 (policy ingredient-overlap-v4):
export const PRIORITY_INGREDIENT_WEIGHT = 3
export const SUPPORTING_INGREDIENT_WEIGHT = 1
export interface SupportingIngredientRule { name: string; categories?: readonly GroceryCategory[]; pattern: RegExp; except?: RegExp }
export const SUPPORTING_INGREDIENT_RULES: readonly SupportingIngredientRule[]
export function supportingIngredientRule(identity: string, category: GroceryCategory): string | undefined
export function priorityIngredientCount(result: Pick<RecipeIngredientOverlapResult, 'sharedIngredients'>): number

// lib/planSuggestionCandidates.ts
export const PLAN_SUGGESTION_POLICY_VERSION = 'ingredient-overlap-v5'
export const MIN_PRIMARY_PRIORITY_CANDIDATES = 3
export function derivedIngredientPriority(c: { sharedIngredientCount: number; weightedOverlapScore: number }):
  { priorityIngredientMatches: number; supportingIngredientMatches: number } | null
export function hasPrimaryPriorityPool(candidates: readonly { sharedIngredientCount: number; weightedOverlapScore: number }[]): boolean
```

`content` must be the caller-resolved **effective** content. The module never fetches recipes,
metadata, preferences or Firestore records. It is pure, synchronous and never throws: non-string
or malformed content yields an empty profile.

## 4. Current weighting policy (introduced in v4, retained in v5)

Prompt 4D.1 replaced the initial category-only policy. Weight 3 now means a **priority**
ingredient and weight 1 a **supporting** ingredient; §16 has the rationale and evidence.

| Weight | Rule |
|---|---|
| **0** | Exact normalized identity in the staple list: `salt`, `kosher salt`, `sea salt`, `black pepper`, `ground black pepper`, `olive oil`, `extra virgin olive oil`, `vegetable oil`, `canola oil`, `water` (each passed through `normalizeNoun`). Checked first, so it overrides category. |
| **3 (priority)** | Grocery category `Produce`, `Meat & Seafood`, `Dairy & Eggs` or `Bakery & Bread` **and** no supporting rule matches the identity (table in §16). Covers fresh meat and seafood, leafy and fresh vegetables, fresh herbs, scallions/green onions, fresh dairy, cream and cheese. A **proxy** for perishability, not an expiration date. |
| **1 (supporting)** | Every other category (`Pantry & Dry Goods`, `Canned & Jarred`, `Sauces & Condiments`, `Spices & Seasonings`, `Nuts, Seeds & Nut Butters`, `Beverages`, `Other`), plus perishable-category identities demoted by a supporting rule: garlic, onions/shallots, ginger/potatoes/yams, lemons/limes, butter, broth/stock, anchovies, shelf-stable bread products, ground spices and frozen/dried/powdered/canned forms. Nothing is promoted to 3. |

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
- Ranking (v5, introduced in v4): **distinct priority-match count desc**, then score desc, then coverage desc, then
  shared count desc, then `recipeId` ascending by plain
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
- chicken thigh (Meat, 3), cilantro (3), corn tortilla (Bakery, 3); red onion (Produce, 1) and lime
  (Produce, 1) are supporting under v4
- cumin (Spices, 1)
- kosher salt (0), olive oil (0)

| Candidate | Shared | Additional | Score | Coverage | Count |
|---|---|---|---|---|---|
| *Burrito Bowl*: chicken thighs, kosher salt, rice, black beans, cilantro, lime, in two subsections | chicken thigh 3, cilantro 3, lime 1 | rice 1, black bean 1 | **7** | 7/9 ≈ **0.778** | 3 |
| *Cumin Rice*: cumin, rice | cumin 1 | rice 1 | **1** | **0.5** | 1 |
| *Aglio e Olio*: spaghetti, garlic, olive oil, salt | none | spaghetti 1, garlic 1 | **0** | **0** | 0 |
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

1. **Preparation is evidence-bound.** The verified 4B families converge (§14), while unapproved
   food families and product forms remain conservative. Bare `minced garlic` is not assumed to be
   prepared fresh cloves; unspecified basil is not fresh basil; an unspecified chicken thigh is not
   boneless/skinless chicken thigh. General cheese shredding and unmarked juice remain distinct.
2. **Hyphens are preserved.** `extra-virgin olive oil` ≠ `extra virgin olive oil`, so the hyphenated
   spelling is **weight 1, not a staple**. Likewise `freshly ground black pepper` and
   `salt and pepper to taste` are weight-1 Spices, not staples. Expanding the staple list needs
   human approval.
3. **Unresolved package shapes stay conservative.** Verified cans, measured mushroom packages,
   sharp-cheddar blocks and frozen-corn bags converge (§14). Unrecognized measurements, containers,
   products and word-number counts other than the verified `one` remain unnormalized.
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
- The 30+10 selector, retained in `ingredient-overlap-v5`, takes the first 30 eligible ranked candidates and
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
| Candidate has meaningful ingredients but zero overlap | “No shared non-staple ingredients found.” The unmatched ingredient disclosure remains available. |
| Candidate has no meaningful ingredient evidence | “No matchable non-staple ingredients found for this recipe.” |
| Plan has no meaningful ingredient evidence | “Ingredient comparison unavailable for this week’s plan.” This state takes precedence and hides ingredient comparisons. |
| Only part of the plan has meaningful evidence | One note above the collection results explains that matches use the available evidence. |

“Shared” means the same recommendation identity appears in both recipe lists. The internal
`additionalIngredients` property contains positive-weight candidate identities without an identified
plan match. Prompt 4B presents these as “unmatched ingredients,” reflecting comparison uncertainty.
The page explains recipe-list comparison, common-staple exclusions and preparation/packaging
limitations once above the collection results. The “1 unmatched ingredient” or “N unmatched
ingredients” disclosure starts collapsed and includes every name, with “No matching ingredient was
identified in your planned recipes.” A candidate with positive overlap and none unmatched shows
“All matchable non-staple ingredients have a match in your plan.”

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
verification report, and freeze new held-out pairs before tuning. At that handoff, the initiative remained open.


## 14. Prompt 4B normalization and verification (December 2, 2026)

**Status: PASS for local release verification (December 3, 2026).** Prompt 4B.1 preserved the
implementation and resolved the build and Firestore loopback restrictions. The production build
passed, the complete suite passed with 2,314 tests and one intentional skip, and Chromium verified
the existing Discover experience at 390 px and 1440 px with synthetic recipes and mocked responses.
The broader initiative remained open at that release checkpoint.
See [the complete remediation report](../audits/recipe-recommendations/INGREDIENT_NORMALIZATION_REMEDIATION_2026-12-02.md)
for fixtures, per-stratum metrics, replay, exact remaining cases and Prompt 4C scope.

### Recommendation-specific policy

- Ordinary cloves/garlic-clove spelling and explicit trailing preparation converge to `garlic`.
  Explicitly peeled/grated heads are supported. Generic `minced garlic`, jarred/paste/powder/salt,
  black/roasted garlic and compounds do not become fresh cloves.
- Explicit fresh basil leaves/chopping/tearing converge to `fresh basil`. Cilantro with an explicit
  trailing preparation keeps its original fresh/unspecified marker. Fresh is never removed globally.
- Ordinary whole/large chicken eggs and beaten/lightly beaten wording converge to `egg`. Whites,
  yolks, liquid/powder products and other species stay distinct.
- Parmesan, Parmesan cheese and ordinary grated/freshly grated preparation converge to `parmesan`.
  Pre-grated/powdered, smoked, different fat, rind and other cheese varieties stay distinct. Explicit
  halloumi cubing preserves halloumi with Dairy & Eggs priority; this is not a general cheese-form rule.
- A whole trailing preparation clause (comma/semicolon; or a verified produce suffix without comma)
  is removable only for the explicit allium/avocado/radish/potato/fennel/celery/chard/parsnip/kumquat
  families in the engine, and exact supported meat/citrus/cheese/herb products. The sole name alias
  is `green onion` → `scallion`. No fuzzy, substring, substitution or general synonym system exists.
- Supported chicken cuts, pork cuts and salmon/cod fillets retain the complete bone/skin, cut,
  fresh/frozen/raw/cooked qualifiers. Leading numeric fat percentages and ground-meat ratios are
  restored from source because the grocery quantity parser can otherwise remove them.
- `juice/zest of <positive quantity> lemon/lime`, explicit whole-fruit juicing/zesting, and fresh
  juice explicitly sourced from the same whole fruit converge to that fruit. Generic/bottled juice,
  purchased zest, extract and concentrate do not. No remaining-quantity claim is made.
- Explicit plain/measured cans of chickpeas, black beans, coconut milk and the existing 4A tomato
  products converge per product; drained/rinsed preparation may be ignored. Measurements must be
  recognized by the shared utilities. Numeric can counts and the verified word `one` are supported.
  Canned categories are Canned & Jarred/1; unknown can forms retain their form markers.
- Only measured package/button-mushroom, block/sharp-cheddar and bag/frozen-corn-kernel pairs are
  quantity-only extensions. Jar/bottle/box is not a general quantity alias. Frozen corn keeps its
  current Produce priority; no global perishability or staple policy changes.
- Contradictory storage forms are excluded from matchable profiles. Alternatives and compounds
  cannot pass the whole-product whitelist. Source ingredient text and shared grocery keys never change.
- Equivalent identities receive a fixed verified category before the existing 0/1/3 weight policy.
  The first equivalent occurrence preserves its accurate display name; canned names retain explicit
  canned wording. This prevents line order and plan/candidate direction from changing the score.

Policy version is `ingredient-overlap-v3`, invalidating old in-memory contexts through the existing
cache key. API schema remains **2**, full-catalog ranking and the 30+10 allocation are unchanged.
There are no added Firestore reads, listeners, AI calls, dependencies or persistence contracts.

### Evidence wording

The disclosure says **1 unmatched ingredient / N unmatched ingredients**, with list label
**Unmatched ingredients** and explanation **No matching ingredient was identified in your planned
recipes.** With none unmatched it says **All matchable non-staple ingredients have a match in your
plan.** Once per existing-results section: **Ingredient matches compare recipe lists, not your
available pantry stock. Common staples are excluded. Preparation and packaging differences can
affect matches.** Internal `additionalIngredients` and component props are unchanged.

### Verification and remaining work

Historical challenge TP/FN: **25/39 → 64/0**; development **6/7 → 12/1**; known holdout v1
**28/13 → 41/0**. The new author-created, frozen 120-case holdout v2 has **35 TP / 0 FP / 58 TN /
4 FN / 23 ambiguous**, recall **89.7%**. It is not blinded or a catalog-wide accuracy estimate.
No valid evaluated matches were lost. Original protected 14/14 and new protected 12/12 remain
non-matches. All ambiguous evaluation pairs are unmatched after 4B, including H103.

The same 288-recipe snapshot and 12 scenarios remain usable at 286 profiles. Unique identities
fall 2,217 → 2,111. Full replay measures score/evidence and shortlist movement; 11/12 scenarios
change top-three membership. Source checking found and repaired one punctuation-asymmetric red-onion
match; a separate line-level audit then found zero lost prior shared relationships. Shared grocery
preparation remains byte-equivalent across **3,834 rows** (3,739 non-null). No new production data
was fetched and no paid live AI was called. Deterministic changes do not establish improved live
culinary recommendations; that belongs to Prompt 4D.

D03 (unrecognized `pinches`), and held-out preparation for carrot, cucumber, turnip and zucchini
remain deferred. Prompt 4B added no grammar for these. Prompt 4C addresses IR-05, IR-06, IR-07 and
IR-09 below. IR-08 shared RecipeCard layout is separate.

## 15. Prompt 4C operational remediation (December 3, 2026)

Local HEAD, `main`, the tracked `origin/main` and GitHub `main` matched
`bda95783d2d29d0836562130fb16c6ca644c3030` at baseline. On Node 24.19.0 with one Vitest worker
and local Firestore emulator loopback, the fresh baseline passed **2,314 tests** with **one
intentional skip**. Prompt 4C covers IR-05, IR-06, IR-07 and IR-09. The ingredient-overlap policy
remains `ingredient-overlap-v3` and the plan-suggestions API remains schema v2.

- **IR-05.** Discover retains at most ten exact contexts in an in-memory least-recently-used
  cache for the current owner. A cache hit updates recency without generation. Switching owner
  or signing out clears results, and an evicted context requires an explicit Suggest recipes
  action. The key still includes full effective planned content and shortlisted overlaps.
  Cache hits still check new titles against the complete current catalog.
- **IR-06.** One mounted, polite, atomic status announces current weekly plan loading and
  recovery plus suggestion loading, displayed result counts, empty results and fixed failure
  copy. Restored cached results remain present without a generation announcement. Suggest recipes
  is `aria-disabled` and action-guarded during generation so the focused button stays in place.
- **IR-09.** Discover uses the existing `subscribeWeekPlan` on
  `users/{uid}/pantry/root/weekPlans/{weekID}`. Retry replaces one failed listener for the same
  owner and week. A failed or retired attempt cannot publish a late snapshot or error. Retry
  returns keyboard focus to the week selector if the Retry button held focus. Recovery can incur
  a new Firestore document read. The browser and integration tests used synthetic subscriptions.
- **IR-07.** `safeErrorLogDetails` classifies an unknown failure as `Error` or `NonError`.
  Its result contains one `type` property. Synthetic tests cover ordinary and multiline messages,
  fabricated frames, assigned stacks, causes, custom names, non-error and provider-shaped objects,
  and a throwing stack getter. Captured plan API logs contain just the fixed event and type.

### Shared logging caller review

The inventory covers 36 call sites in 21 production files. Each logs a fixed event and an `error`
field. The table lists additional fields, execution boundaries, existing failure responses and
associated tests. Every caller passes the helper result directly to `console.error`. Stack data has
no consumer outside the log sink. Test names are relative to `tests/`.

| Repository path | Execution boundary | Other logged fields | Existing failure responses | Associated tests |
|---|---|---|---|---|
| `app/api/plan-suggestions/route.ts` | Authenticated recommendation POST, provider and outer request catches | — | 400/401/413 validation/auth, 429 limiter, fixed 500s | `planSuggestionsRoute.test.ts` |
| `app/api/ai-ingest/route.ts` | Authenticated import/generation POST, extraction, source fetch and outer catches | `mode`, `contentLength`, `urlLength` | Bounded 400/413, 401, source or filter 422, 429, fixed 500s | `aiIngestRoute.test.ts` |
| `app/api/grocery-cleanup/route.ts` | Authenticated grocery POST, cleanup provider and outer catches | `mode`, `itemCount` | 400/401/413, filter 422, 429, fixed 500/502/503 | `groceryCleanupRoute.test.ts` |
| `app/api/cooking-step-map/route.ts` | Authenticated mapping POST, optional provider and outer catches | `contentLength`, `ingredientCount`, `instructionCount` | 400/401/413, 429, deterministic 200 fallback or fixed 500 | `cookingStepMapRoute.test.ts` |
| `app/api/new-recipe-suggestions/route.ts` | Authenticated discovery POST, provider and outer catches | `topCuisineCount`, `topCategoryCount`, `recentTitleCount` | 400/401/413, 429, fixed 500s | `newRecipeSuggestionsRoute.test.ts` |
| `app/api/recommendations/route.ts` | Authenticated discovery POST, provider and outer catches | `recipeCount`, `cookCountEntries`, `ratingEntries`, `favoriteCount` | 400/401/413, 429, fixed 500s | `recommendationsRoute.test.ts` |
| `app/api/recipe-assistant/route.ts` | Authenticated assistant POST, provider and outer catches | `messageCount`, `historyLength`, `recipeContextLength` | 400/401/413, 429, fixed 500s | `recipeAssistantRoute.test.ts` |
| `app/api/calendar/push/route.ts` | Authenticated Calendar POST, request parsing catch | — | 400/401/413, fixed parse 500, existing per-operation outcomes | `calendarPushRoute.test.ts` |
| `app/api/barcode-lookup/route.ts` | Authenticated barcode POST, outer catch | — | 400/401/413, fixed 500, existing lookup outcomes | Helper coverage in `apiRequest.test.ts`, no direct route test found |
| `app/api/nutrition-lookup/route.ts` | Authenticated nutrition lookup POST, outer catch | — | 400/401/404/413, 429, fixed 500 | `aiAbuseCoverage.test.ts`, `nutritionEngine.test.ts` |
| `app/api/nutrition-canonical-dryrun/route.ts` | Authenticated dry run or admin apply POST, per-recipe and outer catches | `recipeId` in per-recipe catch | 400/401/403, 429, fixed per-recipe report or fixed 500 | `aiAbuseCoverage.test.ts`, `nutritionEngine.test.ts` |
| `app/api/nutrition-revalidate/route.ts` | Authenticated dry run or admin apply POST, per-recipe and outer catches | `recipeId` in per-recipe catch | 400/401/403, 429, fixed per-recipe report or fixed 500 | `aiAbuseCoverage.test.ts`, `nutritionEngine.test.ts` |
| `app/api/mapping/generate/route.ts` | Admin mapping generation POST, outer catch | — | 400/401/404/409/413, 429, fixed 500 or sanitized 200 mapping outcome | `mappingGenerateRoute.test.ts` |
| `app/api/mapping-review/queue/route.ts` | Admin review queue GET | — | 401 or fixed 500 | `mappingReviewQueueRoute.test.ts` |
| `app/api/mapping-review/[recipeId]/route.ts` | Admin review detail GET | — | 401/404 or fixed 500 | `mappingReviewDetailRoute.test.ts` |
| `app/api/mapping-review/[recipeId]/candidates/[candidateId]/history/route.ts` | Admin review history GET | — | 400/401 or fixed 500 | `mappingReviewHistoryRoute.test.ts` |
| `app/api/mapping-review/[recipeId]/decisions/route.ts` | Admin review decision POST | — | 400/401/409/413 or fixed 500 | `mappingReviewDecisionsRoute.test.ts` |
| `app/api/mapping-review/[recipeId]/relationships/route.ts` | Admin relationship POST and DELETE | — | 400/401/404/409/413 or fixed 500 for add/remove | `mappingReviewRelationshipsRoute.test.ts` |
| `app/api/mapping-review/[recipeId]/attestation/route.ts` | Admin review attestation POST | — | 400/401/409/413 or fixed 500 | `mappingReviewAttestationRoute.test.ts` |
| `app/api/mapping-review/[recipeId]/approve/route.ts` | Admin review approval POST | — | 400/401/404/409/413 or fixed 500 | `mappingReviewApproveRoute.test.ts` |
| `lib/cookingModeMappingIngestion.ts` | Server mapping proposal orchestration behind admin generation | `event`, `recipeId`, and when available `recipeRevision`, `proposalId` | Fixed `FAILED` outcomes carried by generation response, 429 denial propagates | `cookingModeMappingIngestion.test.ts`, `cookingModeMappingIngestionQueueIntegration.test.ts` |

Separate existing log paths surfaced in review. `app/api/nutrition-revalidate/route.ts` logs
recipe titles, IDs and unresolved recipe ingredient lines in its batch summary. The nutrition
and mapping callers that include recipe or proposal identifiers retain their existing operational
metadata. `lib/aiAbuseControl.ts` logs `Error.name` if lease release fails. These calls sit outside
the changed helper and warrant separate log review. The code review establishes potential exposure
of these fields in logs. It provides no evidence that private data was logged in production.

### Catalog and cache measurement

Apple M5 MacBook Pro, 10 cores, 24 GiB RAM, macOS 26.6.2, Node 24.19.0. The Node harness used the
November 30 read-only owner-effective snapshot (288 recipes) and the independent audit's
synthetic catalog recipe generator (8–21 ingredient rows and seven instruction lines per recipe).
It used eight planned recipes, five warm-ups, 30 timed builds per size, and 60 distinct contexts
per cache policy. Cache restoration was measured 50 times by rebuilding the full exact key and
then looking it up and touching recency. The operation columns report milliseconds as median / p95.

| Catalog | Build profiles | Rank + shortlist | Exact key construction | Repeated context derivation | Rebuild + bounded restore | Bounded vs. prior insertion | Bounded vs. prior hit only |
|---|---:|---:|---:|---:|---:|---:|---:|
| 288 historical | 66.87 / 68.67 | 0.352 / 0.525 | 0.207 / 0.241 | 0.492 / 0.546 | 0.480 / 0.551 | 0.0008 / 0.0030 vs. 0.0013 / 0.0038 | 0.0153 / 0.0173 vs. 0.0058 / 0.0066 |
| 500 synthetic | 68.74 / 99.05 | 0.563 / 1.281 | 0.129 / 0.234 | 0.673 / 0.914 | 0.652 / 1.015 | 0.0007 / 0.0014 vs. 0.0010 / 0.0024 | 0.0090 / 0.0100 vs. 0.0034 / 0.0040 |
| 1,000 synthetic | 137.48 / 138.33 | 1.071 / 1.194 | 0.129 / 0.151 | 1.218 / 1.579 | 1.199 / 1.513 | 0.0008 / 0.0011 vs. 0.0013 / 0.0027 | 0.0093 / 0.0102 vs. 0.0035 / 0.0038 |
| 2,500 synthetic | 347.78 / 359.11 | 3.077 / 3.807 | 0.179 / 0.194 | 2.946 / 3.501 | 2.951 / 3.548 | 0.0011 / 0.0016 vs. 0.0020 / 0.0040 | 0.0100 / 0.0116 vs. 0.0035 / 0.0039 |
| 5,000 synthetic | 705.67 / 761.30 | 6.512 / 7.486 | 0.177 / 0.192 | 6.107 / 7.138 | 6.074 / 7.106 | 0.0017 / 0.0022 vs. 0.0029 / 0.0062 | 0.0105 / 0.0152 vs. 0.0037 / 0.0042 |

Results used up to three shortlisted recipe records with full overlap evidence and one synthetic
new suggestion per context. Each cache size below is the UTF-8 byte length of the JSON-encoded
entries, including escaping. Key and value medians report raw UTF-8 key size and JSON-encoded
value size. Serialized bytes estimate data volume and cannot establish retained JavaScript heap.

| Catalog | Median key bytes | Median value bytes | Bounded, 10 entries | Prior, 60 entries |
|---|---:|---:|---:|---:|
| 288 historical | 110,933 | 16,111 | 1,397,402 | 8,266,337 |
| 500 synthetic | 128,947 | 11,557 | 1,561,841 | 9,394,503 |
| 1,000 synthetic | 130,371 | 11,557 | 1,581,398 | 9,507,088 |
| 2,500 synthetic | 131,831 | 11,607 | 1,605,190 | 9,613,835 |
| 5,000 synthetic | 132,588 | 11,579 | 1,611,995 | 9,658,249 |

### Chromium verification and follow-up

Chromium 159.0.8154.6 ran the Discover page with actual Warm Pantry styles and card components,
synthetic authentication and week listeners, and intercepted suggestion responses. At 390 px and
1,440 px, the accessibility tree showed the same polite, atomic status node throughout loading,
failure, retry, recovery, displayed results, cache restore, empty results and request failure.
Keyboard Retry displayed a 3 px focus outline and returned focus to the week selector. Space
activated Suggest recipes and the same button kept focus during and after generation. Each
viewport made three suggestion calls for three explicit actions and had one current week
listener at a time. No production writes or paid AI requests were made.

Browser timing used stable fixture catalog and metadata references, seven measured reloads per
size and 12 switches in each direction between New and Both. Catalog timing covers a single
memoized profiles-and-title-index computation. Switch and restore measure from dispatching a
mode click through the observed DOM commit and forced layout. Startup long tasks include
development hydration and React Strict Mode repeat work. Values are median / p95 milliseconds.

| Catalog | Profile and title index | Startup long tasks | Switch to New + layout | Restore Both + layout |
|---|---:|---:|---:|---:|
| 288 historical | 61.3 / 62.2 | 99 / 121 | 3.6 / 4.4 | 7.5 / 8.3 |
| 500 synthetic | 56.7 / 60.0 | 104 / 117 | 3.5 / 4.4 | 8.3 / 9.2 |
| 1,000 synthetic | 103.8 / 107.0 | 100 / 211 | 3.6 / 4.4 | 8.8 / 10.0 |
| 2,500 synthetic | 247.2 / 252.1 | 107 / 495 | 3.6 / 4.5 | 11.6 / 13.2 |
| 5,000 synthetic | 477.3 / 500.8 | 98 / 987 | 3.6 / 4.3 | 17.1 / 18.9 |

Initial profile construction is the dominant CPU cost. In the historical-size sample, parsing
and normalizing 288 effective recipes synchronously exceeded 50 ms on desktop Chromium even
though warm context restoration took under 9 ms at p95. Discover's catalog memo builds profiles
and the title index together whenever its recipe or metadata inputs change. A separately scoped
performance investigation should trace production-build cold starts and actual metadata refreshes
on desktop and a representative mobile device. If the traces confirm recurring blocks at the
current catalog size, evaluate reusing profiles by exact recipe identity, effective content and
scoring inputs. Keep the frozen matching and context invalidation cases as acceptance gates.
Prompt 4C preserves the existing memoization. The fixture measurements leave production device
performance, actual screen-reader behavior, live AI quality and catalog-wide accuracy unverified.

## 16. Prompt 4D.1 meaningful ingredient reuse (December 3, 2026)

### Product-owner feedback and why v3 was insufficient

The product owner reported that weekly suggestions overweighted seasonings and pantry products.
The example: *Smashed Cucumber Edamame Rice Bowl* recommended against a pork shoulder plan for
roughly six seasoning matches. The report was reproduced offline against the November 30 snapshot
(288 recipes). With *Pressure Cooker Spicy Pork Shoulder* planned, v3 ranked the bowl **#1** with
score 5 made entirely of weight-1 matches (soy sauce, rice vinegar, sesame oil, honey, sesame
seed). v3 ordered by weighted score, so five pantry matches beat one or two fresh matches.
It also gave garlic, onions, citrus, butter and broth the same weight 3 as pork or spinach.

A synthetic candidate sharing the pork line ranked #7 under v3 and **#1** under v4. The bowl
dropped to #2. In the actual catalog, no candidate shares a priority identity with that plan:
`boneless pork shoulder cut into two or three piece` and `persian cucumber thinly sliced…` do not
normalize to shared identities. That plan therefore stays a supporting-only fallback under v4.
This is a normalization recall limit, not a scoring defect.

### Exact classification rules

Weight 0 (the 10 staples) is checked first. A non-perishable category is always supporting (1).
A perishable-category identity (Produce, Meat & Seafood, Dairy & Eggs, Bakery & Bread) is priority
(3) unless the first matching rule below demotes it to 1. No rule promotes anything to 3. Rules
apply to the recommendation identity, so equivalent spellings get the same weight.

| Rule | Categories | Pattern | Exception |
|---|---|---|---|
| `preserved-form` | any | `frozen`, `dried`, `dry`, `dehydrated`, `powder(ed)`, `shelf-stable`, `canned`, `condensed`, or a leading `can`/`jar`/`bottle`/`box` | — |
| `ground-spice` | Produce | leading `ground` | — |
| `garlic` | any | `garlic` | `garlic chive` |
| `onion` | any | `onion`, `shallot` | `green onion`, `spring onion` |
| `long-storage-produce` | any | `ginger`, `potato`, `yam` | — |
| `citrus` | any | `lemon`, `lime` | — |
| `butter` | Dairy & Eggs | `butter` | — |
| `shelf-stable-bread` | any | `chip`, `crouton`, `cracker`, `crumb`, `breadcrumb`, `panko`, `tostada shell` | — |
| `broth` | any | `broth`, `stock`, `bouillon`, `soup` | — |
| `anchovy` | any | `anchovy`, `anchovies` | — |

Across the catalog this changed **650** ingredient weights from 3 to 1 (0 promotions, 0 identity,
category or name changes). Rule hits: garlic 193, onion 153, citrus 144, long-storage produce 66,
preserved form 39, butter 37, shelf-stable bread 7, broth 6, ground spice 3, anchovy 2.

### Ranking

`priorityIngredientCount` = distinct shared identities with weight 3. Order: priority count desc
→ weighted score desc → weighted coverage desc → shared count desc → `recipeId` ascending.
A candidate with one fresh meat or vegetable match now outranks any number of seasoning matches.
Supporting-only and zero-overlap candidates are still returned and ranked below.

### Shortlist

The established 30 overlap + 10 variety selector (maximum 40) is unchanged and runs over the
priority-first ranking. A strict "primary priority pool" in the selector, which shortlists only
priority matchers when at least `MIN_PRIMARY_PRIORITY_CANDIDATES` (3) exist, was implemented and
evaluated. It was **rejected**: it cut shortlists sharply (for example H6 from 40 to 14 candidates)
and retained 39 instead of 47 of 57 strongly reviewed candidates. The primary-pool rule is
therefore applied in the AI instructions (below), not as truncation.

### AI instructions

The request contract is unchanged: schema version 2 and the same strict fields. The route
derives `priorityIngredientMatches = (score − count) / 2` and
`supportingIngredientMatches = count − priority` for prompt evidence only, when the submitted
values are consistent (an even, non-negative integer difference no larger than twice the count).
Otherwise it omits them. The system prompt:

- defines priority and supporting ingredients;
- ranks considerations as meaningful perishable reuse, then substantial shared ingredients, fresh
  reuse, culinary suitability and variety;
- states that many pantry or seasoning matches are not equivalent to a fresh match;
- names a primary pool when at least three candidates have priority matches, or else allows
  supporting-only and zero-overlap fallback on suitability and variety;
- asks reasons to name priority ingredients and not overstate supporting matches.

Prompt 4D.1 set `PLAN_SUGGESTION_POLICY_VERSION` to `ingredient-overlap-v4`, updating both the
browser cache key and server `promptVersion`. Prompt 4D.3 subsequently advanced both to v5.

### Presentation

`PlanSuggestionIngredientEvidence` groups priority matches first:

- **Priority matches:** a heading such as “2 priority ingredient matches,” up to six visible
  tags, then a “N more priority ingredients” disclosure. Supporting matches sit in an
  “N other shared ingredients” disclosure.
- **Supporting-only:** “No priority ingredient matches.” followed by “N other shared
  ingredients” and the visible names.
- **Unchanged:** the zero-overlap state, the unmatched disclosure and the unavailable states.

The Discover explanation states that recommendations favor reusing fresh and substantial
ingredients, based on ingredient type and not pantry stock. Scores, weights and ranks stay
internal.

### Comparison (v3 → v4, offline, 12 historical/controlled + 8 new scenarios)

- **Shortlist size:** 40 in every scenario. Shortlisted candidates with a priority match increased
  in H1 9→13, H2 10→15, H4 12→27, H5 5→8, H6 1→4, H7 5→11, H8 23→32, C4 10→25, N4 25→32 and N8 4→8.
- **Top 3:** supporting-only entries dropped and priority-match entries rose in H4, H6, H7, C1,
  C3, C4, N3 and N8. N1, N2, N5, N6 and N7 have no eligible priority matches and keep the
  fallback order.
- **Top-3 reviewer means** where rated, v3→v4: H2 3.93→4.20, H4 3.87→4.00, H5 4.13→4.07,
  H6 3.67→3.90, H8 4.00→4.40, C1 3.73→4.00, C2 3.47→3.60, C3 3.73→3.70, C4 3.40→3.80.
  Several v4 entrants are unrated.
- **Strongly reviewed candidates retained in the shortlist:** 47/57 → 43/57. All seven losses
  are supporting-only by engine evidence, now ranked 31–52, including the owner's cucumber bowl
  example in H8. Three candidates were gained, and every scenario keeps at least two.
- **Cuisine diversity** in the shortlist is roughly preserved (for example H6 22→18, C4 23→19,
  N4 19→22).

### Regression

- Frozen evaluation:
  - Historical recall: 100% (64 TP, 0 FP).
  - Holdout-v2 recall: 89.7% (35/39).
  - Protected-distinction failures: 0. Lost matches: 0.
- Grocery differential: identical across 288 recipes / 3,834 rows.
- Chromium (390, 768 and 1,440 px):
  - One, two and three columns, with no clipping or overflow.
  - Keyboard disclosures work with visible focus.
  - One request per action; loading and error states captured.

### Limitations

- Classification is by identity text and grocery category, not actual freshness or pantry stock.
- Normalization recall limits (long cut descriptions, prep phrases) can hide real priority
  matches, as in the owner's own pork shoulder plan.
- Citrus, garlic and onions are intentionally supporting even when fresh.
- The primary pool is advisory model guidance; live AI adherence is unverified because no paid
  requests were made.

Prompt 4D.2 implements the full-ranking browse action described in §17. Prompt 4D.3 addresses
verified long preparation clauses and records the remaining alternative in §18.

## 17. Prompt 4D.2 Show more ingredient matches (December 3, 2026)

- Discover retains the complete memoized priority-first ranking in its current plan context, introduced under v4 and retained in v5.
  The schema-2 request still carries the bounded 30 + 10 AI shortlist. The owner-scoped ten-entry
  cache still stores AI results. Browsing reuses computed profiles and ranking with zero additional
  AI requests, Firestore reads or subscriptions.
- In Existing and Both, **Show more matches** reveals up to three recipes per press, starting at
  zero. A candidate must share at least one verified positive-weight ingredient. Supporting-only
  matches qualify. The local pool preserves the full priority-first order and complete evidence. Filter out planned IDs, displayed AI
  IDs, recipes missing from the effective catalog, and repeat occurrences of exact IDs. The pool can
  include recipes past rank 40. Zero-overlap candidates stay eligible for AI selection.
- The **More ingredient matches** section uses the same `RecipeCard`, ingredient disclosures and
  **Add to plan** action as existing suggestions. Its attribution reads “Ranked by ingredient
  reuse. These matches are not AI recommendations.” Valid local evidence supports browsing before
  generation, after an empty existing response and after an AI error. The API error stays visible.
- The visible count starts over after owner, week, mode or canonical context changes, including plan
  addition, sign-out and subscription failure and recovery. On a cache hit, restored AI results
  provide the current exclusion set. Same-context regeneration can change the exclusions while
  retaining the count. Current ranking and catalog resolve overrides and deletions even when the
  bounded AI key stays identical.
- “No additional ingredient matches found.” requires comparable plan and catalog evidence and an
  empty eligible pool. “All ingredient matches shown.” marks a consumed pool. The existing polite
  status announces each reveal and exhaustion. Keyboard focus stays on the button between batches,
  moves to the matches heading at exhaustion, and returns to the week selector or sign-in message
  when a focused button is removed as evidence becomes unavailable.

See the [validation report](../audits/recipe-recommendations/SHOW_MORE_MATCHES_VALIDATION_2026-12-03.md)
for regression counts, frozen fixture checks, browser screenshots and the separate pork shoulder
and cucumber normalization handoff.

## 18. Prompt 4D.3 priority ingredient preparation (December 3, 2026)

- Recommendation profiles strip a complete, comma- or semicolon-delimited pork shoulder
  cutting instruction for pieces, chunks or cubes when the product matches the existing meat
  form rules. The clause can specify a count, size or the documented “two or three” count.
  The verified leading hyphenated pound range in the Cuban pork recipe is purchase quantity.
  Product modifiers remain in the identity, including explicit bone, skin, storage and cooking
  state. Unknown, smoked, cured or fat-qualified product wording retains its own evidence.
- Explicit Persian cucumber, including explicit fresh Persian cucumber, can carry verified
  peeling, slicing, chopping, lengthwise halving or cutting steps, or the documented “smashed
  and torn into rough pieces” instruction. Match the entire preparation suffix and the exact
  product. Other varieties, unspecified cucumber, processed or packaged products, conflicting
  forms and alternatives retain their distinctions. Authored display text is preserved.
- The pork plan's actual cucumber line is “6 Persian cucumbers, thinly sliced (or about 4 cups
  sliced cucumbers)”. The parenthetical offers an unspecified variety, so the line retains its
  alternative identity. Using the bowl as the plan independently recovers a Persian cucumber
  relationship with Tzatziki Chickpea Salad, which moves from rank 8 to 2.
- The actual November 30 owner plan gains two boneless pork shoulder matches (0 → 2 priority
  candidates). The recipes move from 94 → 1 and 222 → 2 and both enter the 40-entry shortlist.
  The cucumber bowl moves from 1 → 3 with its five supporting matches. Positive local matches
  expand from 66 to 68 before subtracting displayed AI picks. Offline replay establishes
  deterministic ranking and shortlist membership. Actual AI selection remains unmeasured.
- Across the prior 20 scenarios, top-three candidates with priority matches increase from
  37/60 to 40/60. The shortlist retains 43/57 strongly reviewed opportunities in both policies.
  The earlier 12 scenarios and six of the eight 4D.1 scenarios retain their full rank order.
  The 36-case targeted development fixture passes all 33 definitive pairs and abstains on
  three ambiguous pairs. Historical recall remains 64/64 and holdout-v2 recall 35/39.
  Frozen predictions are identical, with zero false positives, protected failures or lost
  matches. All 3,834 shared grocery preparation rows compare identically.

Policy v5 invalidates v4 recommendation cache identities. It reuses the v4 weights (3/1/0),
priority-first ordering, 30+10 shortlist, schema 2, current AI instructions and owner-scoped cache.
The existing Browse interaction uses the new evidence with the same three-recipe batches and
zero additional requests. Prompt 4E.1 completed technical and offline validation. Prompt 4F
records the owner decision in §19. Any proposed matching across explicit alternatives or
varieties requires a separate product decision.
[Detailed replay, test results and browser evidence](../audits/recipe-recommendations/PRIORITY_INGREDIENT_NORMALIZATION_2026-12-03.md).

## 19. Product-owner conditional acceptance and initiative closure

**CLOSED — CONDITIONALLY ACCEPTED.** The product owner communicated approval in Prompt 4F on
December 3, 2026 (America/New_York), for application revision
`1d12d0fcb95c1285f20702d54e2add96476b8098` and policy `ingredient-overlap-v5`.

> I approve conditional closure of the ingredient-aware recommendation initiative, retain v5, accept the documented residual risks and unverified live quality, and authorize documentation updates and separate maintenance backlog items.

Prompt 4F matched local HEAD, local main, tracked origin/main, GitHub main and the Vercel
production alias to the accepted application revision before documentation delivery. Vercel
reported production deployment `dpl_F3xSsB5imhBkwMzQNnYBAF8syw86` as READY. Prompt 4F is a
documentation closeout with standard build and test gates. Its scope excludes new
recommendation evaluation, production data changes and maintenance implementation.

### Accepted production architecture

- Discover builds profiles from the effective collection and the selected plan. The engine
  owns deterministic, factual shared-ingredient and unmatched evidence. It compares exact
  identities across the full catalog with recommendation-specific normalization. Protected
  distinctions include verified purchase form, cut, bone, skin, storage and variety. Keep the
  same shared grocery preparation and the same selected-week path
  `users/{uid}/pantry/root/weekPlans/{weekID}`.
- The accepted weights are priority **3**, supporting **1** and excluded staple **0**.
  Rank by distinct priority-match count, weighted score, weighted coverage and shared count
  descending, then exact recipe ID ascending. The bounded shortlist takes **30 overlap plus 10
  variety** candidates under API schema **2** and returns existing suggestions by exact recipe ID.
- AI generation is explicit-only. AI provides culinary judgment, reasons and suggestions from the
  bounded evidence. Deterministic results supply the displayed ingredient names and counts.
  Retain the centralized authentication, rate and cost boundary. See
  [AI abuse and cost controls](architecture/ai-abuse-control.md).
- The **ten-context owner-scoped LRU** uses the exact context and resets on owner change or
  sign-out. The selected-week subscription has same-week Retry, retired-result protection and
  accessible asynchronous status announcements.
- **Show more matches** reveals up to three deterministic positive matches per press, including
  candidates outside the AI shortlist. The original AI cards remain visible. Filter out planned,
  displayed AI, duplicate and missing IDs and use the current effective evidence. Browsing adds
  zero AI requests or Firestore reads or subscriptions.

Exact matching establishes ingredient identity for the evaluated recipe lists. Available pantry
stock, remaining quantities, actual grocery savings, expiration and substitutability are
outside its scope. Cross-variety equivalence and matching across explicit ingredient alternatives
require a separate product decision.

### Verified evidence carried forward

| Evaluated set | TP | FN | TN | FP | Ambiguous | Recall |
|---|---:|---:|---:|---:|---:|---:|
| Original historical challenge | 24 | 40 | 20 | 0 | 0 | 37.5% |
| Final historical challenge | 64 | 0 | 20 | 0 | 0 | 100% |
| Frozen holdout v2 | 35 | 4 | 58 | 0 | 23 | 89.7% |
| Targeted preparation development | 11 | 0 | 22 | 0 | 3 | 100% |

All 33 definitive preparation pairs passed and all three ambiguous pairs abstained. All four
fixture fingerprints matched, with zero protected-distinction failures and zero lost previously
valid evaluated matches. Shared grocery preparation produced identical ordered output across
**3,834 historical ingredient rows**. These findings apply to the evaluated datasets. Catalog-wide
accuracy remains unverified. See [final fixture and grocery evidence](../audits/recipe-recommendations/FINAL_USER_VALIDATION_2026-12-03.md#5-regression-and-build).

The 288-recipe historical replay used **Pressure-Cooker Spicy Pork Shoulder** as the planned dish.

| Recipe | v4 rank | v5 rank | Shared evidence |
|---|---:|---:|---|
| Pressure-Cooker Easy Pork Posole | 94 | 1 | Boneless pork shoulder, priority |
| Pressure-Cooker Garlicky Cuban Pork | 222 | 2 | Boneless pork shoulder, priority |
| Smashed Cucumber Edamame Rice Bowl | 1 | 3 | Five supporting ingredients |

Both pork recipes entered the AI shortlist, adding two priority candidates. The positive browse
pool expanded from **66 to 68** before excluding displayed AI results. These are historical
deterministic rankings and shortlist membership. Live selection remains unverified. The owner
prefers substantial reuse over numerous supporting-only matches. Weekly variety still depends on
the dishes chosen, including whether an additional pork meal suits the plan.
[Original feedback and weighting](../audits/recipe-recommendations/MEANINGFUL_INGREDIENT_REUSE_REMEDIATION_2026-12-03.md) ·
[v5 replay](../audits/recipe-recommendations/FINAL_USER_VALIDATION_2026-12-03.md#2-independent-historical-owner-scenario-replay)

The paired offline culinary review scored the original top threes **3.67/5** and v3 **3.77/5**.
Strong reviewed shortlist opportunities were **47/57 under v3** and **43/57 under v5**. In a separate
20-scenario replay, **37/60** v4 top-three candidates had priority matches, increasing to **40/60**
under v5. This records the shortlist trade-off alongside improved priority opportunities.
[Paired culinary review](../audits/recipe-recommendations/RECOMMENDATION_QUALITY_EVALUATION_2026-12-03.md) ·
[20-scenario v5 replay](../audits/recipe-recommendations/PRIORITY_INGREDIENT_NORMALIZATION_2026-12-03.md#prior-scenario-replay)

At the accepted application revision, 4E.1 recorded **2,530 passed, one intentional skip, zero
failed, 2,531 total**. It also recorded **449** focused and **63** frozen evaluation passes, a
passing typecheck, lint with six inherited warnings, and a passing build. Production was READY
and the public Discover shell responded HTTP 200. The session made zero paid live AI requests.
These are the previously verified application results. See
[4E.1 verification](../audits/recipe-recommendations/FINAL_USER_VALIDATION_2026-12-03.md).

### Final finding dispositions

| Finding | Final disposition | Remaining evidence or work |
|---|---|---|
| IR-01 — Product-form correctness | Resolved within verified scope | Fresh/plain canned tomato distinction is protected. Other package notation stays under IR-10. |
| IR-02 — Preparation normalization and evidence wording | Scoped implementation accepted | Corrected preparation cases and unmatched wording are verified. D03 and V002–V005 remain under M07. |
| IR-03 — Culinary relevance and near-duplicates | Conditionally accepted | Historical replay and browsing are verified. Actual AI selection, reasons, role/time fit, semantic duplication and current owner experience remain unverified. |
| IR-04 — Ingredient priorities | Accepted v4/v5 priority-first policy | Text and category are proxies for perishability. Preserve the shortlist trade-off and the limits on stock, expiration and staples evidence. |
| IR-05 — Cache and profile performance | Cache retention resolved | Owner-scoped ten-context cache verified. Current-catalog profiling and device timing transferred to M02. |
| IR-06 — Async accessibility | Verified within Chromium scope | Keyboard, focus and status behavior are supported by fixture evidence. Actual screen-reader speech and physical-device checks remain open in M03. |
| IR-07 — Sanitized exception logging | Shared helper defect resolved | Direct nutrition logging and the separate AI lease-release exception path transferred to M01 and M04. Production log contents and exposure remain unverified. |
| IR-08 — RecipeCard bookmark overlap | Transferred to separate maintenance | Shared title/bookmark intersection remains in M05. |
| IR-09 — Subscription recovery | Resolved within verified scope | Same-week Retry and retired-callback protection verified. Production disconnect, auth expiry and deployed rule behavior remain unverified. |
| IR-10 — Package notation | Scoped implementation accepted | Plain jars, unsupported cans, legacy quantity/preparation wording and explicit alternatives remain under M07. |

### Residual risks and separate maintenance

Live AI selection, reason accuracy, semantic duplication, provider and usage behavior remain
**NOT VERIFIED**. Current owner experience and collection availability have not been independently
verified. The owner accepted these evidence gaps and the recorded matching, variety and operational
limitations for closure. Existing tests and Chromium fixtures establish the exercised behavior.
They leave actual device responsiveness, screen-reader output, private production log contents
and deployed Firestore behavior unverified.

The [PRD backlog](../PRD.md#section-7--feature-backlog) tracks seven independent items with scope,
priority and completion criteria. M01 reviews direct nutrition logging, M02 profiles Discover on
the current catalog, M03 verifies physical devices and screen readers, M04 reviews AI lease-release
logging, M05 addresses RecipeCard title/bookmark overlap, M06 investigates Add Recipe Modal timing,
and M07 tracks residual normalization. Resolving an individual maintenance item is separate from
initiative closure.

Reconsider closure if a material regression is reproduced in factual ingredient evidence,
priority ordering, browsing or context isolation, or if separately authorized live evidence shows
repeated material selection or explanation failures. A proposal to expand matching across product
varieties or explicit alternatives requires separate owner approval and protected distinction and
grocery parity evidence. Current offline scores alone do not justify another ranking experiment.

### Durable audit history

The reports below preserve the verdict and scope of each phase at the time it ran. The four
previously local reports were reviewed and retained unchanged. References to temporary files,
screenshots, harnesses and private exports identify host-local provenance. The underlying
artifacts are outside the repository.

| Prompt | Retained report |
|---|---|
| 4 | [Initial independent validation](../audits/recipe-recommendations/INGREDIENT_AWARE_RECOMMENDATIONS_VALIDATION_2026-12-02.md) |
| 4A | [Product-form remediation](../audits/recipe-recommendations/INGREDIENT_PRODUCT_FORM_REMEDIATION_2026-12-02.md) |
| 4B, 4B.1 | [Normalization remediation and release verification](../audits/recipe-recommendations/INGREDIENT_NORMALIZATION_REMEDIATION_2026-12-02.md) |
| 4D | [Offline recommendation-quality evaluation](../audits/recipe-recommendations/RECOMMENDATION_QUALITY_EVALUATION_2026-12-03.md) |
| 4E | [Independent readiness assessment](../audits/recipe-recommendations/INGREDIENT_AWARE_RECOMMENDATIONS_FINAL_VALIDATION_2026-12-03.md) |
| 4D.1 | [Meaningful ingredient reuse remediation](../audits/recipe-recommendations/MEANINGFUL_INGREDIENT_REUSE_REMEDIATION_2026-12-03.md) |
| 4D.2 | [Show more matches validation](../audits/recipe-recommendations/SHOW_MORE_MATCHES_VALIDATION_2026-12-03.md) |
| 4D.3 | [Priority ingredient normalization](../audits/recipe-recommendations/PRIORITY_INGREDIENT_NORMALIZATION_2026-12-03.md) |
| 4E.1 | [Final user-focused validation](../audits/recipe-recommendations/FINAL_USER_VALIDATION_2026-12-03.md) |
