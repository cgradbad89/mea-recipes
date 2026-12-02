# Ingredient-Aware Recipe Recommendations

Initiative document for improving weekly meal-plan **Suggest Recipes** (Discover →
`/api/plan-suggestions`) so suggestions reuse ingredients already in the plan, prioritizing
perishables over pantry staples.

| Prompt | Scope | Status |
|---|---|---|
| 1 | Deterministic ingredient matching and scoring engine | **Done (2026-12-02)** — not wired into production |
| 2 | Recommendation pipeline and AI integration | Not started |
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

**Current production pipeline (unchanged by Prompt 1).** `app/discover/page.tsx`
`handlePlanSuggest` posts `{ mode, plannedRecipes[{title, category, cuisine, ingredients: r.content}],
existingRecipeTitles: recipes.map(r => r.title) }`. The route truncates each planned recipe's content
to ~400 characters, gives the AI at most 200 titles, adds FlavorGraph complementary ingredients, and
asks the AI to reuse shared ingredients. It never computes actual overlap against the collection, and
it maps AI-chosen titles back to recipes by case-insensitive title.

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

## 9. Integration requirements for Prompt 2

**Affected files (expected):**
- `app/discover/page.tsx`
- `app/api/plan-suggestions/route.ts`
- `lib/planSuggestionsSchema.ts`
- `lib/recipeIngredientOverlap.ts` (additive helpers only, e.g. shortlist and fingerprint)
- `docs/architecture/ai-abuse-control.md` (bounds row)
- `PRD.md`
- tests: extend `tests/planSuggestionsCategories.test.ts` and `tests/aiAbuseCoverage.test.ts`
  expectations as needed; add a plan-suggestions route test.

1. **Effective content.** Use the established inline rule
   `metas[r.id]?.overrides?.content || r.content`, the same rule as `lib/userdata.ts` (grocery rebuild),
   `app/plan/page.tsx` and `app/recipes/[id]/page.tsx`. Use `metas[r.id]?.overrides?.title || r.title`
   for display titles. Discover already holds `recipes` and `metas` from `useAppData()`
   (`components/AppDataProvider.tsx`), so no new reads are needed. Do not add a new resolution
   mechanism. **Current gap:** `handlePlanSuggest` sends shared `r.content`, ignoring personal
   overrides. Prompt 2 should switch to effective content.
2. **Evaluate the full collection before any AI shortlist.**
   - Build profiles client-side (the module is browser-safe) for every recipe in `recipes` from
     effective content, memoized on `recipes`/`metas`.
   - Call `rankRecipesByIngredientOverlap(plannedProfiles, allProfiles)` over the **entire**
     collection.
   - Only then choose a bounded shortlist: the top-K by overlap plus a small number of lower-overlap
     candidates for variety, using a deterministic selection rule.
   - Do not truncate before ranking. Today's 200-title cut is arbitrary.
3. **Bounded, structured evidence to the API.** Replace `existingRecipeTitles` and raw 400-char
   content snippets with explicit schemas:
   - `plannedRecipes[]`: id, title, category, cuisine, and positive-weight ingredient names
   - `candidates[]`: `recipeId`, title, category, cuisine, shared ingredient names,
     `additionalIngredientCount`, `weightedOverlapScore`, `weightedCoverage`

   Every array and string must be Zod-bounded (e.g. ≤40 candidates, ≤20 names each, ≤200 chars
   each) and stay under the existing 256 KB `readBoundedJson` cap.
4. **Preserve `mode: 'existing' | 'new' | 'both'`.**
   - `existing` requires candidates.
   - `new` needs only planned ingredient evidence; send no candidates.
   - `both` sends both.
   - Keep the "MUST be an empty array" prompt rules and the server-side `wantExisting`/`wantNew`
     gating.
5. **Anchor existing suggestions by ID.**
   - Change the `existing` output item to `{ recipeId, reason }`.
   - Server-side, drop any `recipeId` that is not in the submitted candidate set or that is in the
     planned set.
   - Client-side, resolve with `recipes.find(r => r.id === recipeId)`, replacing the case-insensitive
     title map.
   - Keep the `.max(3)` output bounds.
6. **Preserve the controls:**
   - `verifyAuthToken`, then 401
   - `readBoundedJson(req, 256_000)`
   - Zod `safeParse`, then 400
   - a single `generateAIObject({ feature: 'plan-suggestions', … })` (generation class in
     `lib/aiAbuseControl.ts`)
   - `aiAbuseControlResponse` 429 passthrough
   - `safeErrorLogDetails` logging

   Update the bounds row in `docs/architecture/ai-abuse-control.md`.
7. **Cache invalidation.**
   - `planCacheKey` today keys on uid, week, mode, sorted planned IDs and `recipes.length`, so it
     does **not** change when effective content or overrides change.
   - Add a deterministic fingerprint of the planned and shortlisted profiles' identities (plus an
     engine/policy version constant) to the key. Editing an override or shared content then
     invalidates cached suggestions.
8. **No additional AI calls.** Scoring is local and synchronous. Keep exactly one AI call per explicit
   button press, with no per-candidate AI calls. FlavorGraph guidance may remain as prompt context.
9. **Verified vs hypothetical evidence.**
   - For `existing` suggestions, shared-ingredient evidence comes **only** from the deterministic
     result, re-looked-up client-side by `recipeId`. Never trust ingredient claims in the AI's
     `reason` text.
   - For `new` suggestions, ingredients are AI-hypothetical and must be labeled as such (e.g.
     "may use"), never presented as verified overlap.
   - Neither kind may claim pantry availability, leftover quantities, cost savings or expiration.
