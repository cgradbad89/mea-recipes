# MEA Recipes — Product Requirements & Technical Reference (PRD)

> Single source of truth for domain knowledge, data model, business logic, and backlog.
> Bootstrapped from the codebase. Keep in sync with implementation changes.

---

## Section 1 — App Overview

**Purpose:** Personal recipe manager web app, part of the MEA ecosystem. MEA Recipes web
is the only supported product. The former iOS client is deprecated and is not a product,
schema, or grocery-category compatibility constraint. Historical Firestore values created
while both clients existed remain valid data for the web app.

**Intended user:** A single authenticated user (`folstromjohn@gmail.com`). The data model
is per-user isolated, but in practice the app is used by one person. Friends' published
week plans can be viewed via the `sharedWeekPlans` collection.

**Hosting:** Vercel · **Auth:** Firebase Auth — Google sign-in, plus an optional email/password
credential **linked to the same account** (Batch 7; same uid/data, no separate accounts) ·
**Database:** Firebase Firestore

### Tech Stack

| Layer | Technology | Version |
|---|---|---|
| Framework | Next.js (App Router) | 16.3.1 |
| Language | TypeScript | ^5 |
| Runtime | React / React DOM | 19.2.8 |
| Styling | Tailwind CSS | ^3.4.1 |
| Client SDK | firebase | 12.18.0 |
| Server SDK | firebase-admin | 14.3.0 |
| Search | fuse.js | ^7.3.0 |
| Icons | lucide-react | 0.475.0 |
| Charts | recharts | ^2.12.0 |
| Utility | clsx | ^2.1.1 |
| AI | Language: `openai/gpt-5.6-luna`; offline recipe photos: `openai/gpt-image-2`, both via centralized Vercel AI Gateway | Vercel AI SDK + `@ai-sdk/gateway` |
| Client telemetry | Vercel Analytics + Speed Insights | `@vercel/analytics` 2.x + `@vercel/speed-insights` 2.x |

### Project Identifiers

| Item | Value |
|---|---|
| GitHub repo | github.com/cgradbad89/mea-recipes |
| Firebase project ID | `malignant-metro` (from `lib/firebase.ts`) |
| Firebase auth domain | `malignant-metro.firebaseapp.com` |
| Firebase storage bucket | `malignant-metro.firebasestorage.app` |
| Vercel project ID | `prj_f5PLUXXwIhiMMddPJAa8mR2GxpbT` |
| Vercel team ID | `folstromjohn-1883s-projects` |
| Production URL | mea-recipes.vercel.app |

`vercel.json` only contains framework/build/dev/install command config — no project or team ID.

---

## Section 2 — Page Inventory

All routes live under `app/`. Every route except `/api/*` and `/` renders a client page
wrapped in a per-route `layout.tsx`.

**Release record.** R15 verified the R02–R14 redesign for single-user use. On December 22, 2026
R16 released and production-verified `6cc6665dd5c081b646543da0345859de96fb5191`
(`dpl_8JbJRzeFGzdHsWz4y1R6HB1fQCXf`). The checkpoints below belong to that release.
The [R17 audit](docs/audits/mea-post-release-audit-r17.md) covers local commit `fb9b2d2`.
On December 26, 2026 John reopened R11 and approved all three [R18 decisions](docs/audits/mea-r18-final-remediation.md)
under the existing R01C HTML exception. R18 closes the four findings locally. Keep R16 single-account
and avoid switching in production. R19 release approval and physical iPhone checks remain open.

**R02 shared shell.** The ten layouts share one primary navigation and a `mea-main` landmark.
The bar is fixed below content through 840 CSS px (including safe-area clearance) and in the
header above that width. Account stays at upper right. More contains Discover, Help me choose, Review queue,
Insights, Cooking history and Add recipe. Mapping Review stays in the checked admin account.
Design reference: `MEA-Recipes-R01C-Focus.html`, approved December 20, 2026 with a Figma waiver
for navigation and My recipes. John extended the same HTML exception on December 20, 2026
to R03 recipe detail, its assistant and the incomplete-duration correction, and to R04 Add,
import, queue review and the Generate handoff. The earlier manual-entry manifest informs
field behavior only. No new Figma source was used. The prototype supplies no production data or services.

**R03 accepted December 20, 2026.** The detail hero retains the source, effective category, methods, time
components, yield, rating, collections and private editor. Start cooking opens existing Cooking Mode.
Plan retains the five-week picker and requires an explicit Add. Ask AI opens the same conversation
from the hero or below the steps. Ingredients, Steps and Notes move focus without adding a history
entry. The desktop columns stack at narrow widths. Cook Notes, private source comments, My Notes
and nutrition remain separate. Shared role changes apply to future additions. Shared deletion
requires verified administrator access and confirmation.

**R04 accepted December 20, 2026.** My recipes and More open the same Add recipe dialog. Link and
Paste open an editable AI import. Write opens the manual editor without an AI request.
Add to review queue saves a private draft. Review opens the full preview and editor on
`/queue`. Generate with AI opens `/discover#generate` at the existing prompt or result,
with sign-in for guests. Saving a generated recipe directly requires Save to My Recipes.
Outside ideas continue through the queue. Neither path adds a meal to a plan.

**R05, R05A and R05C accepted.** The combined Discover and history isolation
checkpoint is `fa539d9fdf888b52b0e0fe96b72c7627c4626ad7`. **R06 accepted** at
`281f2324a49e2e8aef98d4ac35cf75775c6e2f67`. John extended the December 20, 2026 R01C
HTML exception through R09D. **R07/R07B accepted** at
`68022811cbc713591804351c825970984fc0c1c7`, including the planner accessible name and Grocery rebuild guards.
**R08 accepted** at `3e7394c81264ab4244784f3792fc01ed8b31f82a`. Single-recipe Cooking Mode opens over detail. A verified
same-tab Resume replaces Tonight on ordinary signed-in My recipes and is available on matching
detail. Destination and collection URLs still suppress Tonight and Resume.
**R09 through R09D accepted together** at
`6387ad1eb624079b658198f4fbdd753f7c6f1ea0`. Serve together opens on detail and uses the
existing Cooking Mode and Resume surfaces for two dishes. John continued the R01C HTML exception
for the December 21, 2026 scheduling and save recovery refinements.
**R12 accepted by John (December 22, 2026)** at `0d57310`. R10-03 and R10-04 are resolved. Accepted limitations: an unrelated concurrent
automatic grocery addition may survive a rebuild (see §6), and a transaction already
dispatched cannot be recalled after navigation or session retirement.
**R13 was accepted by John on December 22, 2026** (History freshness, cooking timer
visibility and recovery actions, private editor accessibility). R10-05, R10-06, R10-07 and R10-08
are resolved. R10-01 and R10-02 were deferred at that checkpoint.
**R14 was accepted by John and released on December 22, 2026.** It closes R10-09 to R10-14
within the scope of §5 item 31. The Plan shortcut remains deferred.
The December 20, 2026 R01C HTML exception
covers Discover, the local chooser and empty-search handoff. Figma is unchanged. Discover
requires sign-in. The default For you view uses the three provider groups, returned reasons
and separately identified favorite, rating, Want to Try and cooked-week facts when available.
Only a unique normalized shared title resolves to a recipe ID.
View recipe reaches detail and Start cooking. Plan opens the existing picker. More and For you
open the same Help me choose dialog over For you, with a single in-page trigger before
the groups. New ideas presents text cards with a small decorative motif, filters suggestions
locally, opens the provider search in a separate tab or generates a private draft for Queue.
Finish week keeps the active Monday, three modes, version 2 eligibility, evidence and local
matches. Each AI or local collection match has one Add to plan action for the selected
week, with no day assignment or second date picker. Generate and new week ideas require
explicit generation and review. Save creates a
shared recipe. Adding it to the selected week is a separate unscheduled action.

| Page | Route | Status | Summary |
|---|---|---|---|
| Home (redirect) | `/` (`app/page.tsx`) | Done | Redirects to `/recipes`; no landing page |
| Recipe list | `/recipes` (`app/recipes/page.tsx`) | Released R06, R08 and R09–R09D | Signed-in Tonight or Resume above browsing controls. My recipes photo grid and compact list with remembered layout, detail return position, Fastest sort, one result pipeline, live count and persisted filters including Cooking Method; mutually exclusive All/Favorites/Want to Try scopes; per-user **Want to Try** bookmark toggle |
| Recipe detail | `/recipes/[id]` (`app/recipes/[id]/page.tsx`) | Released R03, R08 and R09–R09D | Serve together setup and schedule, one-use `#cook` and verified `#resume`. Photo hero, transient portions, ingredient checks, contextual assistant, parsed ingredients and instructions, effective cooking method labels, private editing, notes and rating, **Favorites**, **Want to Try**, meal-plan default role, bulk grocery addition, and full-screen Cooking Mode with timers and validated ingredient mappings |
| Discover | `/discover` (`app/discover/page.tsx`) | R06 released | For you, New ideas, Finish week and Generate at `#for-you`, `#new-ideas`, `#finish-week` and `#generate`. Queue link and `#choose` for local ingredient and time lookup. |
| Grocery | `/grocery` (`app/grocery/page.tsx`) | Released R07/R07B and R12 | Current-week grocery replacement (§5.11). One live account list. Remaining and All, quick entry and saved items, Usually on hand, cleanup preview, Review plan and separate current-week rebuild. Used In column from 1024px and disclosure inside More on smaller screens. |
| Plan | `/plan` (`app/plan/page.tsx`) | Released R06 and R12 | Selected-week grocery replacement (§5.11). Monday–Sunday agenda and Unscheduled, main-day progress, role and cooked state, day picker, drag, move, remove, servings and rating. Add meal opens a validated destination. Finish my week carries the selected Monday to Discover. Review groceries opens the general list. Explicit grocery, sharing, friends and idempotent Calendar actions remain separate. |
| Queue | `/queue` (`app/queue/page.tsx`) | R04 released | Private drafts in queue order, Review, Save draft, confirmed Discard, explicit Publish to collection, cleanup retry, Add recipe and browser bookmarklet setup |
| Mapping Review (queue) | `/mapping-review` (`app/mapping-review/page.tsx`) | Done | **Admin-only** (recipe-admin identity gate). Recipe-level queue for the Cooking Mode human mapping-review workflow — one card per recipe with a persisted mapping proposal, showing derived status (**Needs review / In progress / Ready for final approval / Approved / Stale / Blocked**) and `{resolved}/{total}` progress. Reads cursor pages via `loadMappingReviewQueuePage` in `lib/cookingModeMappingReviewQueue.ts` behind the admin-gated `GET /api/mapping-review/queue` route. Nav entry in `components/Navigation is provided by the admin Account menu. |
| Mapping Review (recipe detail) | `/mapping-review/[recipeId]` (`app/mapping-review/[recipeId]/page.tsx`) | Done | **Admin-only.** Implements the approved hybrid step-centric review design (`docs/design/cooking-mode-mapping-review-experience-2026-08-28.md`): step-by-step Include/Exclude review of `REVIEW_REQUIRED` candidates (reviewer-vote display, human-readable risk chips from `lib/mappingReviewRiskCopy.ts`, decision correction, on-demand history), an explicit "review complete" milestone (never an implicit auto-advance), a completeness-review screen (`MappingCompletenessPreview` — every accepted relationship incl. `AUTO_ACCEPT`, organized by step, optional desktop grid view), a human-added-missing-relationship picker (`MappingAddRelationshipPicker` — existing ingredient/step rows only, no free text), mandatory map-level completeness attestation, and map approval. All mutations go through admin-verified API routes (below); the page never talks to Firestore directly. Approval alone does not alter Cooking Mode: a separate trusted selective-promotion operation must materialize that exact current approved map into `cookingStepIngredientMap`. |
| Favorites | `/favorites` | Done | Redirects to `/recipes?collection=favorites` with shared list preferences. |
| History | `/history` (`app/history/page.tsx`) | R13/R14 released, R18 local | Cooking history: 52-week heatmap, streaks, recent cooked weeks. R18 opens an overflowing heatmap at the newest week and restores manual scrolling on return (§5.32). Refreshes without a reload after each acknowledged cook from recipe detail or Serve together |
| Insights | `/insights` (`app/insights/page.tsx`) | Done; R14 shared page frame | Analytics: cooked totals, avg rating, cuisine breakdown, spreadsheet-safe CSV export |
| Nutrition | `/nutrition` (`app/nutrition/page.tsx`) | R18 local refinements | Goals and Log food retire on account change. Failed Insights loads offer Retry for the same range (§5.32). Two tabs: **Today** (six countdown goal rings w/ floor/ceiling colour logic, meal-grouped log w/ inline edit-servings + delete, **day navigation** — back/forward arrows + "Today" jump on a `viewedDate`; back unbounded, forward past today allowed; logging while viewing another day writes to THAT day (noon-anchored via `LogFoodSheet` `logDate`); pace markers apply only to the actual current day (past=fully elapsed, future=not started); unknown/missing `meal` renders in a distinct **Uncategorized** section, never filed under Dinner) and **Insights** (`components/InsightsTab.tsx` — range selector week/month/YTD/custom, compounding goal attainment pro-rated to elapsed days via reused `GoalRing`, recharts macro-composition donut + persistent six-nutrient list, **two independent multi-select filters** (`selectedMacros: Set<'protein_g'|'carbs_g'|'fat_g'|'fiber_g'|'sugar_g'>` via donut slice / nutrient row, `selectedMeals: Set<Meal>` via Breakfast/Lunch/Dinner/Snack chips; both reset on period change, cleared together by "Clear filters") — meal selection RECOMPUTES the donut, centre calories, grams and %-of-calories from matching entries only; macro selection is highlight-only there. **Sortable all-entries table** below the chart (Name/Meal/Date + six macros) HARD-FILTERS on both: meals OR'd within the set, macros AND'd across selections (row must carry every selected macro > 0g); default sort date-desc, or sum-of-selected-macros desc while any macro is selected; all selected macro columns highlight; distinct "no entries match the selected filters" state; inline row expand w/ recipe link, 50-row pages via Show more — derived from the already-fetched `entries`, no new query. Top-level goal rings stay on the FULL period regardless of filters. **Nutrient-trend stacked bar chart** between the composition tile and the table (recharts `BarChart`): sums from the meal-filtered entries — `selectedMacros` picks the SERIES, never the entries, so the macro AND-filter does NOT apply here (deliberately unlike the table); Mode A (no macro selected) stacks protein/carbs/fat as kcal, Mode B stacks only the selected macros as grams in canonical order; bucket size from the range's actual span (≤14d daily, 15–90d weekly Mon-start, >90d monthly), every bucket in range rendered including empty ones; separate `CHART_COLORS` map (fiber lime, sugar violet) kept out of `MACRO_COLORS` because that map doubles as the energy-macro test in the nutrient list. Empty/sparse states). Last imported MyFitnessPal diary date and a dismissible warning after three Eastern diary days without a new entry. Header hosts persistent "＋ Log food" (`LogFoodSheet`) + "Goals" (`GoalsModal`). Hand-built SVG rings (`components/GoalRing.tsx`); recharts powers the Insights donut |

### API Routes (`app/api/`)

| Route | Method | Auth | Summary |
|---|---|---|---|
| `/api/hub/summary` | GET | Firebase Bearer token (required) | Read-only Recipes hub summary for the verified caller's current Monday–Sunday week in `America/New_York`. Admin reads `users/{uid}/pantry/root/weekPlans/{monday}` and batches distinct recipe document reads. Includes cooked meals and unscheduled legacy entries; omits out-of-week or missing/untitled recipes with counts-only logging. All responses use `Cache-Control: no-store`; no CORS headers. Pure helpers shared with the UI preserve existing planner behavior. |
| `/api/ai-ingest` | POST | Bearer token (required) | Parse a recipe from exactly one of URL/HTML/text, **or** generate a full recipe from a dish name (`generate` mode). HTML/browser-capture imports carry separate `sourceURL` attribution without re-fetching. Before script removal, one unambiguous Recipe JSON-LD entity supplies complete, ordered ingredient/method arrays that override AI output; image and complete publisher nutrition retain their existing precedence. Complete recipe-relevant model evidence is capped at 64,000 characters with explicit rejection, never prefix slicing. The route validates known fields, caps the raw JSON body at 2,000,000 bytes, applies per-mode text/metadata bounds, and returns sanitized failures. URL imports still use the shared SSRF-safe fetch boundary (public HTTP(S), per-hop DNS/IP validation, 3 redirects, 8s deadline, 2 MB fetched-content cap). Calls the centrally configured Vercel AI Gateway model only for recipe parsing. |
| `/api/fetch-recipe` | GET | Bearer token (required) | Server-side fetch of a page's raw HTML + `<title>` (CORS workaround for URL import), restricted to authenticated users and the shared SSRF-safe public-URL boundary. |
| `/api/grocery-cleanup` | POST | Bearer token (required) | AI dedup/normalize/categorize a grocery list, plus the existing manual-add `parse-line` fallback. The raw body is capped at 256 KB; each cleanup request has ≤100 bounded items and `parse-line` is ≤1,000 characters. The client reviews only unchecked items in sequential requests, then reconciles duplicates globally before preview/apply; oversized requests and unsafe responses receive actionable sanitized errors. Confirmed whole-list filtering returns a fixed HTTP 422 error; filtered manual parsing retains the original trimmed-line fallback. |
| `/api/calendar/push` | POST | Bearer token (required) | **Google Calendar push executor (Batch 6).** Body carries a **client-obtained** Google OAuth access token (`calendar.events` scope), `weekID`, and explicit per-day `create`/`update`/`delete` operations. It is restricted to the user's **primary** calendar and one validated operation per in-week day (maximum seven), has no list/search capability, and never stores the token. New creates receive an opaque SHA-256 application ID derived server-side from verified uid + week + day; a 409 reconciles by PATCHing that exact ID. |
| `/api/cooking-step-map` | POST | Bearer token (required) | Publish-time hybrid cooking-step mapping for exact final `{content}`. Auth and bounded parsing precede work; parsed source is capped at 64,000 content characters, 200 ingredients, 150 instructions, and 4,000 characters/line. Fully deterministic recipes make no AI call; eligible unresolved semantics make at most one centralized Gateway call. AI failure returns HTTP 200 with the valid deterministic map and sanitized status. |
| `/api/new-recipe-suggestions` | POST | Bearer token (required) | AI suggests 6 new recipes from the validated `{topCuisines,topCategories,recentTitles}` taste profile. Raw JSON is capped at 256,000 bytes; each collection is capped at 500 strings and each string at 2,000 characters; internal failures are sanitized. |
| `/api/plan-suggestions` | POST | Bearer token (required) | Schema v2 accepts structured ingredient evidence for up to 21 planned and 40 candidate recipes plus up to 500 catalog titles in 256,000 UTF-8 bytes. Returns up to three exact-ID picks and three new ideas using FlavorGraph and one centralized generation call when needed. |
| `/api/recommendations` | POST | Bearer token (required) | AI 3-bucket recommendations from validated recipe, cook-count, rating, and favorite collections. Raw JSON is capped at 256,000 bytes; each collection/map is capped at 500 entries and client recipe text at 2,000 characters; scoring/bucket semantics are unchanged and internal failures are sanitized. |
| `/api/recipe-assistant` | POST | Bearer token (required) | Conversational cooking assistant for a validated single-recipe context (substitutions, scaling, dietary swaps, technique). Stateless; conversation history is passed per request and capped at 40 messages, 8,000 characters/message, and 64,000 aggregate characters; recipe context is capped at 16,000 characters and raw JSON at 256,000 bytes. Calls the centrally configured Vercel AI Gateway model and returns sanitized failures. |
| `/api/nutrition-lookup` | POST | Bearer token (required) | Shared nutrition engine (`lib/nutritionEngine.ts`). `{type:"recipe",recipeId}` computes a full `nutrition` object from the recipe's ingredients (parser → **canonical staples table (Batch 4)** → USDA with match validation → AI Gateway fallback); `{type:"food",name}` resolves a bounded food name via USDA/AI. Read-only. |
| `/api/nutrition-revalidate` | POST | Bearer token (required; admin for apply) | Re-validate low-confidence recipe nutrition by re-running the shared engine (`computeRecipeNutrition`). **DRY-RUN by default** — diffs old vs proposed per-serving/total macros, matched tier, new confidence, **without** writing; `?apply=true` requires `verifyAdminToken` and persists. Filters recipes whose estimate is low-confidence / AI-derived / assumed-servings (`servingsAssumed` OR source contains `ai`). Apply persists **only** recomputes that are no longer `low` confidence (still-low → left untouched). Bounded batches: `?limit` (default 25, max 50) + `?offset`. Engine-reuse only — no parallel estimator. |
| `/api/nutrition-canonical-dryrun` | POST | Bearer token (required; admin for apply) | Canonical-staples recompute is dry-run by default, not dry-run-only. Explicit `?apply=true` requires `verifyAdminToken` and uses the conservative canonical-hit/material-change/no-confidence-downgrade write gate, preserving `nutrition_prev`; this apply path was used for the documented Batch 4 apply. `?scope=low` restricts to `confidence==='low'`; `?recipeId=<id>` targets one; bounded `?limit`(≤50)/`?offset`. |
| `/api/mapping/generate` | POST | Bearer token (**admin required**, `verifyAdminToken`) | **Implementation 6.** Trusted Cooking Mode mapping-generation trigger — `{recipeId, expectedRecipeRevision?}`. Loads the recipe, optionally 409s if `expectedRecipeRevision` no longer matches the live revision, then calls `generateAndPersistCookingModeMappingProposal` (`lib/cookingModeMappingIngestion.ts`) and returns its sanitized outcome (`GENERATED`\|`REUSED_EXISTING`\|`BLOCKED`\|`FAILED`, revision/proposal ids, candidate/routing counts) as HTTP 200 — ordinary mapping failure/blocked outcomes remain best-effort, while centralized quota/concurrency denial is preserved as the stable 429. `export const maxDuration = 280` (reviewer execution can run substantially longer than ordinary persistence). Called after all three create-only publication paths via `triggerCookingModeMappingGeneration` (`lib/recipes.ts`), concurrently with nutrition, never blocking publish. |
| `/api/mapping-review/queue` | GET | Bearer token (**admin required**, `verifyAdminToken`) | Recipe-level mapping-review queue (`loadMappingReviewQueue`). |
| `/api/mapping-review/[recipeId]` | GET | Bearer token (admin required) | Joined mapping-review state for one recipe (`loadMappingReviewRecipe`) — live revision, current/stale proposal, full candidate population, completion, attestation status, approved-map pointer. |
| `/api/mapping-review/[recipeId]/decisions` | POST | Bearer token (admin required) | Include/Exclude (and correction) for one candidate. `decidedBy` is always the server-verified admin uid — never a client-supplied field. Wraps `appendMappingReviewDecision`. |
| `/api/mapping-review/[recipeId]/relationships` | POST / DELETE | Bearer token (admin required) | Human-added-relationship add/remove. The recipe's current parsed source is always re-derived server-side from the live recipe document, never trusted from the client. Wraps `addHumanMappingRelationship`/`removeHumanMappingRelationship`. |
| `/api/mapping-review/[recipeId]/candidates/[candidateId]/history` | GET | Bearer token (admin required) | On-demand decision history for one candidate (`getMappingReviewHistory`) — default-hidden in the UI, fetched only when a reviewer opens the disclosure. |
| `/api/mapping-review/[recipeId]/attestation` | POST | Bearer token (admin required) | Map-level completeness attestation (`recordMappingCompletenessAttestation`) — a distinct, explicit act; never inferred from the last candidate decision. |
| `/api/mapping-review/[recipeId]/approve` | POST | Bearer token (admin required) | Map approval. Revalidates the caller-supplied `proposalId`/`recipeRevision` against the live server state before building (a stale browser can't approve an outdated map), then `buildApprovedMapping` → `persistApprovedMapping` → `updateCurrentApprovedMappingPointer`. No AI re-run, no candidate recomputation. |
| `/api/barcode-lookup` | POST | Bearer token (required) | Packaged-product nutrition by barcode. `{barcode:"<UPC/EAN>"}` → cascade Open Food Facts (`source:"openfoodfacts"`, confidence medium\|low) → USDA branded by GTIN (`source:"usda_branded"`, confidence medium) → miss. Hit returns `{found,name,nutrition,serving_size,serving_grams?,servings_per_container?,source,confidence,basis}` where `basis` is `per_serving`\|`per_100g` (OFF often gives per-100g). `serving_grams?` (numeric grams in one declared serving) and `servings_per_container?` (≈ servings/pack, derived from OFF `product_quantity`/`serving_quantity` or USDA `packageWeight`) are present when derivable — they drive the servings/grams toggle and the serving-context lines in Scan. Server-side fetch sets OFF's courtesy User-Agent. Read-only. Fed by the **Scan** mode in `LogFoodSheet.tsx` (camera → BarcodeDetector or zxing fallback). |

Every active route that can reach the paid AI Gateway—directly or through nutrition or
Cooking Mode helpers—derives the uid from its verified Firebase token and passes it to
`lib/ai.ts`. That helper acquires a distributed quota/concurrency lease before provider
invocation, applies finite retry/deadline/output bounds, and releases the lease in `finally`.
The complete route/fan-out inventory and exact profiles are in
`docs/architecture/ai-abuse-control.md`.

---

## Section 3 — Data Model

Firestore collections (paths defined in `lib/userdata.ts`, `lib/queue.ts`, `lib/recipes.ts`).
All user data is keyed under `users/{uid}/…`. Some paths originated when an iOS client
shared this Firestore project, but MEA Recipes web now owns the supported data behavior.

### `recipes/{id}` — shared recipe catalog (`lib/recipes.ts`)
Doc ID = slugified title. Fields (see `types/recipe.ts` → `Recipe`):
`recipeID, title, content, cookNotes?, category, cuisine, imageURL, sourceURL, sourceFile, labels,
hasImage, created, modified, addedBy?, prepTime?, cookTime?, cookingMethods?, cookingStepIngredientMap?, servings?, nutrition?, nutritionStatus?, defaultRole?`.
- Existing document IDs and `/recipes/[id]` URLs remain title slugs for backward compatibility.
  New-recipe creation uses `createRecipe` and a Firestore transaction that requires the slug ID to
  be absent; a normalized-title collision returns an explicit conflict and cannot replace the
  existing document. Existing-document mutations remain exact-ID operations through dedicated
  merge/update/delete helpers.
- `prepTime` and `cookTime` are the only canonical recipe-time fields. `totalTime` is never
  persisted; `getTotalTime` derives it at read time (§5.8). The 2026-08-24 catalog audit populated
  both fields for all 234 usable production recipes (including explicit `cookTime: '0 min'` for
  true no-cook recipes). Two incomplete documents remain intentionally unfilled because one is only
  a `Source:` placeholder and the other explicitly has no instructions; see
  `docs/audits/recipe-time-audit-2026-08-24.md`.
- `content` is a single freeform string; ingredients/instructions are **parsed at runtime**
  (`parseRecipeContent`), not stored as arrays.
- `cookingMethods?` is an optional, ordered, deduplicated array of `pressure_cooker`
  (Instant Pot / Pressure Cooker), `slow_cooker` (Slow Cooker), `air_fryer` (Air Fryer),
  and `grill` (Grill). Missing means unclassified and an empty array means a confirmed
  empty selection. Read boundaries tolerate malformed arrays as unresolved. Write
  boundaries validate canonical IDs. The legacy `labels` string retains its existing
  values and meaning. Unclassified shared recipes receive methods through reviewed
  publication or a separately approved backfill.
- `cookingStepIngredientMap?` is the embedded schema-v1 publish-time map for newly created recipes
  and, where eligible, the approved existing production corpus.
  It stores parser/engine versions, the SHA-256 `sourceHash`, one result per instruction, high-confidence
  ingredient references (`ingredientIndex`, `confidence`, `provenance`, optional textual usage), and
  optional AI-validated prepared-component labels. Deterministic provenance is `deterministic`; validated
  AI provenance is `ai`. The hash binds the map to the exact ordered ingredient/instruction arrays parsed
  from the same stored `content`; it is not a substitute for the flat canonical content. `docToRecipe`
  explicitly whitelists the field. On 2026-08-26 the exact SHA-locked v4 backfill persisted this
  field on 187 originally source-eligible recipes, and the later exact SHA-locked recovered-v5 apply
  persisted approved source-bound v5 candidates on all 41 recipes repaired through Waves 1A–3.
  At the 2026-08-26 recovery checkpoint production contained 228 mapped recipes: the original 187 retained their reviewed v4 maps,
  the recovered 41 use deterministic-v5/hybrid-v5 maps, and the remaining eight unresolved Wave 4/5
  documents remain valid without a persisted map and use the runtime fallback. On 2026-08-29 the
  final Cooking Mode closeout selectively replaced this field for exactly Steak Bites, Caprese, and
  Grilled Zucchini with current approved-map-derived schema-v1 values; exact old values remain in the
  SHA-locked rollback manifest. No other recipe map was changed and there is no corpus-wide backfill.
- `category` has one canonical ordered 12-value write contract (`RECIPE_CATEGORIES` in
  `lib/recipeCategories.ts`): `Chicken & Poultry`, `Beef & Pork`, `Seafood`,
  `Vegetarian Mains`, `Pasta, Noodles & Rice`, `Salads & Bowls`, `Soups, Stews & Chili`,
  `Breakfast`, `Snacks`, `Drinks`, `Sauces & Condiments`, `Sides`. Every new shared
  recipe write must use one of these exact values. The approved 2026-08-25 exact-manifest
  migration normalized 66 records; all 236/236 production shared documents now store a
  canonical value. Readers retain deterministic aliases plus a small exact-recipe-ID map as
  defensive historical compatibility and never write normalization back.
- `addedBy` = uid of the web user who added it (used by the "Added by me" filter).
- `defaultRole?` (`'main' | 'side'`, Batch 5.1) is the recipe's explicit meal-plan role, shared on
  the dish doc. Set from the recipe-detail "Meal-plan default" control via `setRecipeDefaultRole`
  (single-field merge). On add-to-plan, `resolveRecipeRole` (`lib/userdata.ts`) resolves
  `defaultRole ?? deriveRoleFromCategory(category)`. `docToRecipe` whitelists it (else it would be
  dropped). Editing it never rewrites existing plan entries (§5.20).
- Read with an in-memory module cache (`_recipesCache`), invalidated on save/delete.
- `nutrition` (written by the nutrition backfill; see `nutrition-tracker-spec.md`) is an embedded
  object: per-serving macros `calories, protein_g, carbs_g, fat_g, fiber_g, sugar_g`, plus
  `serving_size, servings, total{…}, source, confidence, computed_at`. `total` (whole-recipe) is
  the durable basis; per-serving = `total / servings`. Editing the **shared default** servings
  re-derives per-serving via `updateRecipeServings` (`lib/recipes.ts`) — a **deep-merge** write
  that never alters `total`. A **per-user** servings override (`meta.overrides.servings`) instead
  derives per-serving live at render as `total ÷ effectiveServings` (`effectiveServings` =
  override ?? `nutrition.servings`) **without** writing the shared doc (§5.17). `docToRecipe` must
  explicitly pass `nutrition`/`servings` through (it whitelists fields).

### `recipes/{recipeId}/mappingProposals/{proposalId}` — Cooking Mode mapping proposals (generation/review live; selectively promotable)
Added 2026-08-28 (Implementation 3) as the durable-persistence layer for the AI-at-ingestion
review architecture in `docs/architecture/cooking-mode-review-routing-contract.md`. **The
`/mapping-review` admin UI (Implementation 5, 2026-08-29) reads and writes these paths** via
admin-verified `/api/mapping-review/**` API routes, and **as of Implementation 6 (2026-08-29) a
proposal is generated and persisted automatically whenever a new shared recipe is published**
(Queue publish, Discover generate-and-save, Discover plan-suggestion save), via the trusted
`POST /api/mapping/generate` route — see the API Routes table and §7 Feature Backlog. But
**Cooking Mode production runtime does not read these subcollections directly**: `components/CookingMode.tsx`
continues to read only the validated embedded `cookingStepIngredientMap`. A trusted selective-promotion
operation may verify a current approved pointer/map and materialize that map into the existing runtime
field; unpromoted recipes retain their prior v4/v5 map unchanged. All writes remain admin-only (same trusted boundary as other shared-recipe
writes), via the Admin SDK only — see **Firestore rules** below.

- `recipes/{recipeId}/mappingProposals/{proposalId}` — proposal header
  (`PersistedMappingProposalV1`, `types/cookingModeMappingPersistence.ts`). `proposalId` is the
  existing frozen `mp1:` deterministic identity (recipeId + recipeRevision + contract versions).
  Carries `persistenceStatus: 'WRITING' | 'READY' | 'FAILED'` — a reader must never observe `READY`
  with an incomplete candidate population; see `saveMappingProposal`
  (`lib/cookingModeMappingProposalPersistence.ts`).
- `recipes/{recipeId}/mappingProposals/{proposalId}/candidates/{candidateId}` — one document per
  candidate (`PersistedMappingCandidateV1`), `candidateId` = the existing frozen `mc1:` identity
  (`recipeId`/`recipeRevision`/`ingredientRowIndex`/`stepIndex` — identity is origin-independent).
  `provenance.candidateOrigin` (`'REVIEWER_UNION' | 'HUMAN_ADDED'`, Implementation 4B, 2026-08-29)
  distinguishes an AI-discovered candidate (full reviewer votes, deterministic evidence, routing
  decision/reasons — stored so a later review UI can render/decide without re-running AI) from one a
  human created directly during completeness review for a relationship neither blind reviewer
  proposed (`reviewerA`/`reviewerB: null` — never a fabricated vote; `routingDecision: 'HUMAN_ADDED'`,
  a fourth value alongside the three routing-table outcomes, never produced by the router). The
  materialized `finalDecision`/`decisionSource`/`reviewStatus`/`effectiveReviewEventId` reflect the
  latest effective decision (AUTO at generation time, or the current human decision — including a
  `HUMAN_ADDED` candidate's own initial ACCEPT); the append-only event log below remains the
  authoritative history. See `addHumanMappingRelationship`/`removeHumanMappingRelationship`/
  `listHumanAddedMappingRelationships` (`lib/cookingModeMappingHumanRelationship.ts`).
- `recipes/{recipeId}/mappingProposals/{proposalId}/reviewEvents/{decisionId}` — append-only human
  review decisions (`PersistedMappingReviewDecisionV1`, reusing the architecture contract's §14
  `MappingReviewDecisionV1` field names exactly). `decisionId` is the new deterministic `mr1:`
  identity (proposal + candidate + decision + reason + note + actor + supersession target), so an
  exact-replay submission is idempotent and a correction always appends a new event referencing
  `supersedesDecisionId` rather than editing history. See `appendMappingReviewDecision`
  (`lib/cookingModeMappingReviewPersistence.ts`) — this exact mechanism also records a `HUMAN_ADDED`
  candidate's creation (a first ACCEPT decision on a freshly created candidate) and its
  correction/removal (a superseding REJECT) or restore (a further superseding ACCEPT); Implementation
  4B introduces no second, parallel event-type system.
- `recipes/{recipeId}/mappingProposals/{proposalId}/completenessAttestations/{attestationId}`
  (Implementation 4B) — immutable map-level completeness attestations
  (`PersistedMappingCompletenessAttestationV1`), new `ma1:` identity prefix, deterministic over
  `(proposalId, reviewStateHash)`. `reviewStateHash` is a hash of every candidate's
  `(candidateId, finalDecision, decisionSource, candidateOrigin)`, so any later candidate addition or
  decision change makes a previously-recorded attestation stop matching the live state — invalidation
  is a pure read-time recomputation, not a tracked event. Required (non-null and current) before
  `buildApprovedMapping` will build a map, for every proposal, unconditionally — resolving the final
  candidate decision never implicitly attests completeness. See
  `recordMappingCompletenessAttestation`/`getMappingCompletenessAttestationStatus`
  (`lib/cookingModeMappingCompletenessAttestation.ts`).
- `recipes/{recipeId}/approvedMappings/{mapId}` — immutable approved maps
  (`PersistedApprovedCookingStepMapV1`, reusing architecture contract §15 `ApprovedCookingStepMapV1`
  exactly, plus a diagnostic-only `provenance` field). `mapId` is the new `am1:` prefix over a
  canonical content hash (`mapHash`) that covers recipe/proposal/contract identity and the sorted,
  deduplicated accepted-relationship set — explicitly excluding server timestamps and `provenance`,
  so exact-replay writes and reruns of the same accepted set always hash identically. Each accepted
  relationship carries `provenanceClass: 'AUTO_ACCEPT' | 'HUMAN_REVIEW_ACCEPT' | 'HUMAN_ADDED'`
  (Implementation 4B, included in `mapHash`), answering "why is this ingredient on this step?" without
  rerunning AI. Never mutated in place; a source revision creates a new proposal, while an append-only
  same-revision decision correction invalidates completeness and produces a new superseding approved
  map without overwriting the historical map. See
  `buildApprovedMapping` (pure) and `persistApprovedMapping`
  (`lib/cookingModeMappingApprovedPersistence.ts`).
- `recipes/{recipeId}/cookingModeMappingPointer/current` — the single small current-approved
  pointer (`CurrentApprovedMappingPointerV1`: `recipeId`, `recipeRevision`, `mapId`, `mapHash`).
  Only ever written after the referenced approved map is persisted and its hash re-verified on
  readback. `getCurrentApprovedMappingPointer` classifies it as `CURRENT`/`STALE`/`NOT_FOUND` by
  comparing `recipeRevision` against the recipe's live mapping revision — staleness is a read-time
  classification, never written onto the immutable map itself.

No composite index is required anywhere in this design: every query is either a full read of one
small, bounded subcollection (observed union sizes are tens of relationships per recipe) or a
get-by-known-id; see the rationale comment in `lib/cookingModeMappingFirestore.ts`.

### `users/{uid}/recipes/root/favorites/{recipeID}` — favorites
Doc per favorited recipe; body `{ updatedAt }`. Existence = favorited.

### `users/{uid}/recipes/root/wantToTry/{recipeID}` — Want to Try
Doc per personally saved recipe; body `{ updatedAt }`. Existence = Want to Try. Authenticated
state syncs through Firestore; signed-out use is retained only in browser localStorage
(`mea-want-to-try`), matching the existing Favorites interaction pattern.

### `users/{uid}/recipes/root/meta/{recipeID}` — notes, ratings, overrides (`RecipeMeta`)
Fields: `recipeID, note?, rating?, updatedAt?, overrides?`. `overrides` may contain
`title, cuisine, category, content, imageURL, prepTime, cookTime` (strings) and
`servings` (number), and `cookingMethods` (optional canonical array) — per-user edits that shadow the shared catalog recipe without
mutating it. Doc ID is sanitized (`/`→`_`, spaces→`-`). **`overrides.servings`** is the
per-user servings override (Batch 3): when set, this user's per-serving macros derive from
the shared `nutrition.total ÷ servings`; written/cleared by `setServingsOverride` via a
deep-merge that touches only that nested field (other overrides + the shared doc untouched).
See §5.17.
**Private metadata patch contract:** `saveRecipeMeta` atomically merges only supplied
fields in this document. Omitted `note`, `rating`, or `overrides` preserve stored values.
A supplied nonempty override object patches only its own fields; an own nested
`undefined` value explicitly deletes that field via Firestore `deleteField()`, preserving
all omitted siblings, including unknown stored fields and personal servings. An empty
patch or `overrides: {}` is non-destructive; no empty override map or raw undefined value
is sent to Firestore. An own top-level `overrides: undefined` (or legacy runtime `null`)
explicitly removes the entire override map, **including personal servings**, while
preserving notes and ratings. Null is reset intent only, never a persisted override type.
Valid falsy values remain values. Every write derives `recipeID` from the function
argument and `updatedAt` from `serverTimestamp()`, regardless of caller snapshots.
The helper resolves only after write completion and rejects on write failure.
Ordinary editor saves patch only changed string controls; returning one to its shared
value clears it individually. They never replay snapshot notes, ratings, or servings.
The separate `onSaved` object is clean metadata without persistence sentinels. Full
reset sends only whole-map removal intent. Shared-default servings remain a separate
explicit operation; private string changes never write to the shared catalog.
**Metadata state and completion:** Provider data, loading, and errors are bound to
the authenticated uid. Only the latest active request may publish; superseded,
previous-owner, signed-out, and retired-instance reads cannot restore metadata.
Imperative metadata refresh rejects failed or obsolete readback, while passive
loads expose an error/retry state. Detail/Plan and editor success requires the
requested readback to complete. A persisted edit or reset followed by failed
readback remains saved and can retry the read without repeating the write.
Private metadata and shared-default servings are separate completion boundaries:
if shared servings fails after private edits persist, show partial completion and
retry the unfinished boundary, sending only any newly intended private deltas.
The private Cooking Method editor writes the changed nested field. An explicit
empty array suppresses inheritance. Its field-level reset removes only that field.
Explicit selections survive instruction edits, with a prompt to review them when
the effective instructions change. The resolver prefers the explicit owner selection,
then shared methods when parsed instructions are equivalent, then deterministic
evidence from materially different private instructions. Inconclusive evidence leaves
the recipe unclassified. Shared method correction has no editor control.
Historical `overrides.category` strings remain tolerated and are canonicalized at read time
after override precedence is applied. The approved 2026-08-25 migration removed only the nested
category field from 24 redundant/legacy overrides, preserving all sibling metadata. The sole
remaining production category override is the intentional recipe `182` classification
(`Salads & Bowls` over shared `Vegetarian Mains`).

### `users/{uid}/pantry/root/weekPlans/{weekID}` — meal plans (`WeekPlan`)
`weekID` = the **local-calendar Monday**, encoded `YYYY-MM-DD` (`weekIDFromDate`,
re-exported by `lib/userdata.ts` from `lib/weekDates.ts`). UTC conversion must not determine
document identity. Per-user (keyed per uid). Historical non-Monday Firestore documents are
not automatically recovered, merged, or migrated.
Fields: `weekID, weekStartISO, plannedRecipeIDs[], cookedRecipeIDs[], calendarEventIds?, updatedAt?`.
**`plannedRecipeIDs[]` element shape (Batch 5):** each element is a `PlannedEntry`
`{ recipeID, day: string | null, role: 'main' | 'side', slot?: string | null }`. `day` is an ISO
date inside the week, or `null` = **Unscheduled**; `role` is auto-defaulted from the recipe's
category on add and user-overridable per entry (see §5.20); `slot` is **reserved** (dinners-only —
never written today, present so a future meal-slot dimension needs no second migration). **A day may
hold multiple recipes** (e.g. a main + a side); a `recipeID` is unique within a week.
**Read-time migration (lossless, no bulk wipe):** legacy docs stored `plannedRecipeIDs` as a bare
`string[]`. `normalizePlanned`/`normalizePlannedEntry` (`lib/userdata.ts`) coerce any element — legacy
string OR object — to a full `PlannedEntry`; a legacy string becomes `{ recipeID, day: null, role: <derived
from category> }`. Old docs keep loading; each entry upgrades to the object form only when a writer
touches *that* recipe (untouched elements are left exactly as stored). **Writers are read-modify-write**
(`arrayUnion`/`arrayRemove` no longer work on object elements): `addRecipeToWeekPlan(uid,week,recipeID,role?)`,
`removeRecipeFromWeekPlan`, `moveRecipeToWeek(...,fallbackRole?)` (resets `day→null` in the target week),
`markRecipeCooked` (touches only `cookedRecipeIDs[]`), plus new `assignRecipeToDay(uid,week,recipeID,day,fallbackRole?)`
and `setPlannedRecipeRole(uid,week,recipeID,role)`. `cookedRecipeIDs[]` stays a plain `string[]` (cooked
items need neither day nor role).
**`calendarEventIds?` (Batch 6):** optional `{ [dayISO: string]: googleEventId }` map — the Google
Calendar event the app created for each pushed day. Drives idempotent re-push (present → UPDATE that
event, absent → CREATE, a stored key whose day has no recipes → DELETE then drop the key). Written
ONLY by `saveCalendarEventIds` (`lib/userdata.ts`, an `updateDoc` that replaces the whole field so
removed day-keys disappear) after an **explicit** push; the app only ever updates/deletes IDs stored
here — never a calendar search. Existing server-generated IDs remain valid and are updated/deleted
in place. A missing legacy update heals into the new deterministic event identity. New creates use
the route-derived `mea{sha256(uid,week,day)}` Google event ID, so a remote success followed by local
persistence failure converges on retry without exposing the uid or creating another event. Survives
reads because WeekPlan is read as raw `snap.data()` (no field
whitelist; `normalizePlanned` only touches `plannedRecipeIDs[]`). See §5.21.

### `users/{uid}/pantry/root/groceryItems/{docId}` — grocery list (`GroceryItem`)
Fields: `id, name, quantity, unit, isChecked, isManual, sourceRecipeIDs[], manualSection?, needThisTrip?,
createdAt?, updatedAt?`. Per-user isolated (explicit comment in `userdata.ts`). `quantity`/`unit`/
`name` are populated by the shared parser at add time (see §5.16) — `name` holds the bare noun
phrase, not the whole line. Auto-added (recipe) items normally use `sanitize(normalizedNoun)` so the
same ingredient across recipes lands on one doc (legacy `sanitize(recipeID-ingredient)` ids are
still read/merged). Occupied manual or different-identity IDs use deterministic `-recipe`,
`-recipe-2`, etc. suffixes retained within the ID length limit; recipe writes cannot overwrite
manual documents. Manual items are keyed `sanitize(name)-<timestamp>`. Existing items are never
re-parsed — parsing is additive, on the add path only. New `manualSection` writes use only the
current 11-category grocery contract. Historical `Staples` and `Canned / Jarred / Sauces` values
may remain in stored documents; they are deterministically reclassified from `name` at read time
without writing the normalized category back.

`sourceRecipeIDs[]` records all contributing recipe document IDs; one grocery can reference
multiple recipes. It is an association list, not a per-recipe quantity allocation. Cleanup merges
retain the unique union; historical duplicates, empty arrays, and absent arrays can still be read.
Desktop provenance deduplicates only its display and does not backfill or migrate documents.
An empty array does not establish manual origin; `isManual` remains authoritative for that fact.

### `users/{uid}/pantry/root/savedGroceryItems/{itemId}` — remembered grocery items (`SavedGroceryItem`)
Fields: `id, name, defaultCategory, timesUsed, lastUsed, usuallyOnHand?`. Frequency-ranked memory of
manually-added items + their chosen category, for faster re-entry, plus the optional persistent
per-grocery-identity `usuallyOnHand` preference. Missing/false means not usually on hand; no
backfill is required. New writes use only the current 11-category contract. Legacy `Staples` and
`Canned / Jarred / Sauces` defaults normalize from the saved item name on read and are not
automatically migrated in Firestore.

### `users/{uid}/nutrition/root/log/{entryId}` — consumption log (`ConsumptionEntry`, `lib/consumptionLog.ts`)
One doc per consumed item (ordinary food logs use auto-IDs; cook events use deterministic
`cook-{localDate}-{recipeId}` IDs; MFP-synced docs retain deterministic
`mfp-{date}-{foodEntryId}` IDs). Fields: `date (Timestamp eaten), meal('breakfast'|'lunch'|'snack'|'dinner'), type('recipe'|'quick_food'|'manual'), is_cook_event, cook_event_key?, cook_event_week_id?, recipe_id|null, name, servings_eaten, amount_label?, nutrition{6 macros — SNAPSHOT totals = per-serving × servings_eaten}, source('recipe'|'usda'|'ai_estimate'|'manual'|'openfoodfacts'|'usda_branded'|'mfp'), created_at, userId`.
`servings_eaten` is always the multiplier on the per-basis nutrition (per serving, or per 100 g for grams-entered items); `amount_label?` (optional) records the human-readable amount as entered — e.g. `"45 g"` or `"1.5 servings"` — for the Today view. The recursive console rule `users/{uid}/nutrition/{document=**}` already covers it (no rules change).
Snapshot semantics: editing a recipe later never rewrites past entries. `is_cook_event: true`
entries (written only via `logCookEvent` — Cooking Mode finish or plan checkmark) are the only
ones tied to the plan. `logCookEvent` transactionally updates the plan and creates the deterministic
log document, so retries converge and a failed commit cannot expose only one side. Missing nutrition
fails before either write instead of storing zero macros. Plan Undo atomically unmarks cooked state
and deletes the associated deterministic/legacy cook-event documents it can resolve. A manual log dialog uses one document ID per submission and retry. Opening a new dialog creates a separate entry even for the same food. Leftover/quick
logs are `false` and never touch the plan.
Note: the spec drafted this as a top-level `consumption_log` collection; implementation follows
the existing `users/{uid}/{area}/root/*` convention instead.

### `users/{uid}/nutrition/root/goals/daily` — daily nutrition goals (`NutritionGoals`)
Single doc: the six macro targets, optional user-entered `calorie_baseline` (natural
calories burned per day before active movement), and `updated_at`. (Spec drafted
`goals/{userId}`; same convention-following relocation as the log.)

### `users/{uid}/healthMetrics/{YYYY-MM-DD}` — Apple Health daily metrics (`HealthMetric`)
Read by the nutrition app and written by the Training app/iOS sync. The nutrition app
uses the optional `move_calories` field as user-owned active calories burned; `date` is
the local-calendar `YYYY-MM-DD` key and `syncedAt` records the source sync time. The
nutrition app treats missing `move_calories` as unavailable rather than as confirmed
zero and does not write this collection.

### `users/{uid}/nutrition/root/savedFoods/{foodId}` — starred quick-foods (`SavedFood`)
Doc ID = sanitized lowercased name. Fields: `id, name, nutrition{6 macros per serving},
source('usda'|'ai_estimate'|'manual'), created_at`.

### `users/{uid}/recipeQueue/{id}` — recipe review queue (`QueuedRecipe`, `lib/queue.ts`)
Staging area for manual and AI-parsed/generated recipes before publishing into `recipes`. Fields:
`title, cuisine, category, ingredients[], instructions[], imageURL, sourceURL, description, cookNotes?,
servings, prepTime, cookTime, sourceNutrition?, cookingMethods?, suggestedCookingMethods?,
status('pending'|'published'), publishedRecipeId?, publishedAt?, createdAt?`.
`suggestedCookingMethods` holds `{method, stepIndex}` evidence, with zero-based
indices in the final instruction array. Queue writes recompute evidence when the
instructions change. `cookingMethods` records an explicit selection, including an
empty array. Publish captures the visible reviewed selection and persists only the
canonical method array on the shared recipe.
`buildRecipeContent()` serializes the structured fields back into the unchanged flat `content` format.
Queue editing uses the same structured row editor as Add Recipe; it never joins/splits untouched
instruction rows. Changed fields are validated before a queue edit is saved; unchanged legacy/import
values are retained for review rather than subjected to new manual minima. Description/source notes, Cook Notes, source URL, prep/cook and servings are editable.
`QueuedRecipe.servings` stores a decimal string. Ingest and draft validation prefer a count attached
to a servings label and use the low end of ranges. Fractions and dozens are supported. JSON-LD yield
arrays supply the first parseable entry. Unparseable imports stage with a blank yield. Typed values
must be blank or resolve to a positive count. Queue publishes the same count in `Serves:` and numeric
`Recipe.servings`. The shared write boundary rejects nonfinite and nonpositive numeric counts.
Publisher-provided nutrition remains authoritative; otherwise the existing engine uses recipe-level
servings before existing nutrition/default behavior. Publisher nutrition still requires a trusted
scalar yield to derive totals. Ranges and yield arrays are ineligible.
Queue category strings intentionally remain tolerant (`blank`/legacy/invalid) because this is
the review boundary, but publishing to `recipes/{id}` requires an explicit canonical category.
**`createdAt` must be a real Firestore Timestamp** (`serverTimestamp()`): `getQueue` reads with
`orderBy('createdAt', 'desc')`, so a doc written with a string — or with the field omitted — sorts
wrong or is **invisible in the queue UI entirely**. Bulk writers may add an extra `generatedBatch`
tag (a string the app ignores) so a batch can be found and deleted as a unit; see
`scripts/write-sides-batch.js`, which wrote the `sides-american-veg-2026-08` batch of 24 side dishes.
Publication transactionally creates `recipes/{slug}` and changes the queue record from `pending` to
`published`, recording `publishedRecipeId`. A collision leaves the queue item pending and editable.
If later enrichment or queue cleanup is interrupted, retry recognizes the persisted publication,
does not recreate or re-enrich the recipe, and resumes cleanup.

### `sharedWeekPlans/{weekID}/users/{uid}` — friends' published plans (`SharedPlanEntry`)
Fields: `uid, displayName, photoURL, plannedRecipeIDs[], updatedAt?`. The Plan page can
explicitly publish/update the current user's week, unpublish only that caller's mirror document,
and subscribe to other users' entries for the same week. Private plan edits never auto-publish;
the UI shows persisted publication status and identifies private changes that have not been shared.
**`plannedRecipeIDs[]` here stays a flat `string[]`** (Batch 5): `publishSharedPlan` maps the
owner's `PlannedEntry[]` down to bare IDs via `plannedRecipeIDList`, so friends see *which* recipes
were planned but never the owner's private day/role assignments.

### `_internalAiUsage/{namespaced-sha256(uid)}` — server-only AI quota state (`lib/aiAbuseControl.ts`)
One bounded document per authenticated user. The document ID is an opaque namespaced SHA-256 digest,
never the raw uid. Fields: `version, dayKey, totalDailyCount, classes{className:
{windowStartMs,windowCount,dailyCount}}, leases{randomLeaseId:{usageClass,expiresAtMs}}, updatedAtMs`.
Only Firebase Admin code reads or writes this root collection; it is never exposed through a client
API and no request body can select its uid. Firestore transactions serialize quota acquisition
across server instances. Completed leases are removed; crash-or-timeout leases are ignored after
their deadline plus a 30-second grace period. The document stays constant-size (five classes and
only bounded active leases), resets counters logically at the next UTC day/window, and needs no
TTL migration or composite index. This repository does not deploy Firestore rules or indexes.

### `stravaActivities/{id}` — historical/legacy synced Strava activities
One doc per Strava activity, historically synced by an external process/webhook.
Fields: `id, name, type, start_date_local (Timestamp), calories, moving_time_s`.
This root collection is not queried by active MEA Recipes code. Nutrition Today and Insights use
owner-scoped `users/{uid}/healthMetrics/{YYYY-MM-DD}.move_calories`; legacy production documents are
retained as historical data and are not modified or deleted by this app.

---

## Section 4 — Domain Invariants

1. **Shared recipe-admin identity.** `lib/admin.ts` owns `ADMIN_EMAIL` and accepts either an
   `admin === true` custom claim or the configured email with `email_verified === true`.
   `verifyAdminToken` enforces that policy on Admin-SDK global writes; the recipe-detail delete
   affordance mirrors it client-side. `HubBanner` reuses the same email constant for navigation.
2. **API authentication required.** Every normal application API route requires a valid Firebase
   Bearer token before meaningful work. Nutrition dry-runs require ordinary auth; their `apply=true`
   global-write paths require `verifyAdminToken`. Cron routes require their exact non-empty
   `CRON_SECRET`. Client Firestore writes always pass `user.uid` from `useAuth()`.
3. **Shared recipe writes require a manual Console rule.** Firestore rules are managed manually in
   the shared `malignant-metro` Firebase Console (never deployed from this repo). The required
   `recipes/{recipeId}` rule restricts writes to the verified admin email; see **Firestore rules**
   below. Admin-SDK routes bypass rules and are therefore protected separately in application code.
4. **Week identity = local-calendar Monday.** All ordinary application-generated week-plan
   IDs encode the local Monday as `YYYY-MM-DD`; serialize local year/month/day, never UTC
   (`weekIDFromDate`, re-exported by `lib/userdata.ts`). Plan subscription data renders only
   for the displayed authenticated owner/week; obsolete subscription callbacks are ignored.
5. **Per-user data isolation.** Grocery, favorites, Want to Try, meta, week plans, saved items, and the
   recipe queue are all scoped to `users/{uid}/…`; users never read each other's subcollections
   (the sole cross-user surface is the opt-in `sharedWeekPlans`).
6. **Shared catalog, private edits.** Recipe documents in `recipes` are shared/global; a user's
   personal changes live in `meta.overrides` and shadow the catalog at render time — the catalog
   doc is never mutated by an override. As of Batch 3 this includes **servings**: the recipe-detail
   "Your serving size" control writes `meta.overrides.servings` (per-user), while the edit modal's
   "Recipe default servings · shared" still corrects the shared `recipes/{id}.nutrition` for
   everyone (the only servings write that crosses users — kept deliberate + clearly labelled).
7. **Password login is account LINKING, never a second account (Batch 7).** A user signs in with
   Google first; "Set up password login" (`PasswordLoginSettings`, in the `AuthButton` account area)
   calls `linkWithCredential` with an `EmailAuthProvider` credential built from the user's **own
   existing email** — attaching password sign-in to the **same uid**. There is **no**
   `createUserWithEmailAndPassword` anywhere and no signup screen, so a password can only ever exist
   on an already-authorized Google account; all per-uid data (nutrition, plans, meta, favorites,
   `addedBy`, `calendarEventIds`) is preserved untouched. The login screen's email/password form does
   `signInWithEmailAndPassword` only. The "already linked" check is `user.providerData` containing the
   `'password'` provider (surfaced as `AuthContext.hasPassword`). `auth/requires-recent-login` on
   linking/changing is handled by a Google `reauthenticateWithPopup` + one retry. **Console
   prerequisite:** the Email/Password provider must be enabled in Firebase Auth or these calls throw
   `auth/operation-not-allowed` (see §6, §8).
8. **Authenticated AI request boundaries are distributed, bounded, and fail closed.** Every active
   AI-capable route verifies a Firebase Bearer token before model work and charges the resulting uid
   through `lib/aiAbuseControl.ts`; admin mapping/apply routes additionally use `verifyAdminToken`.
   Firestore transactions enforce generous finite short-window, per-class daily, global daily, and
   concurrent-lease ceilings across Vercel instances. The centralized helper denies before model
   invocation, clamps provider retries to one, applies a finite class deadline/output ceiling, and
   releases concurrency after success or exception (with expiring leases for crashed invocations).
   Route schemas bound raw body, strings, arrays, history, recipes, ingredients, and batch size.
   Denial is a sanitized HTTP 429 with `code:'ai-request-limited'` and `Retry-After`; quota document
   paths, uid, provider errors, secrets, and stack traces are never returned. Exact profiles and the
   active-route inventory live in `docs/architecture/ai-abuse-control.md`.
9. **Canonical recipe categories on new shared writes.** All new `recipes/{id}` writes use the
   single ordered 12-category contract in `lib/recipeCategories.ts`. Legacy stored recipe and
   personal-override strings are compatibility inputs only, never valid new shared outputs;
   missing, combined, arbitrary, or unknown values fail before the Firestore write.
10. **Shared-recipe creation is create-only.** A normalized title still determines the document ID
    for URL compatibility, but `createRecipe` transactionally requires that ID to be absent. A title
    collision is explicit and recoverable; it cannot become an update. Existing shared-recipe
    mutations receive the intended document ID and use dedicated merge/update/delete helpers.
11. **Cooked capture is one atomic logical action.** One recipe on one local calendar day maps to a
    deterministic cook-log ID. `logCookEvent` writes the plan membership/cooked flag and nutrition
    snapshot in one transaction; retry is idempotent, a later local day remains a distinct cook,
    and missing nutrition cannot be zero-filled. The Plan Undo action transactionally reconciles the
    cooked flag and associated log rather than silently changing only one side.
12. **Recipe grocery contributions are complete and isolated.** All legitimate ingredient lines
    within one recipe request aggregate by normalized identity before persisted source idempotency
    is applied. A repeated Add does not double an already-contributed identity; a missing identity
    can still be added. Direct Add remains additive, while rebuild replaces from current effective
    personal content (override when present, otherwise shared). Direct Add transactionally reads
    and writes its destination documents, so overlapping callers preserve both contributions.
    Recipe-derived writes never merge into or overwrite persisted manual grocery documents.
13. **Private metadata state and save completion are explicit.** RecipeMeta results
    render only for their current authenticated owner and latest valid request.
    Required readback failure and a separate shared-servings write failure must not
    appear as complete success or erase already-persisted private edits. Retrying an
    unfinished read/write preserves fresh notes, ratings, personal servings, and
    sibling overrides rather than replaying a stale metadata snapshot.

---

## Section 5 — Key Calculations & Business Logic

1. **Recipe list filtering & live count** — `app/recipes/page.tsx`. A `filtered` `useMemo`
   recomputes on cuisine, category, min-rating, source, time filter, sort, and a 150 ms debounced
   search term; the input itself remains immediate. Search uses fuse.js starting at one character.
   Recipes and Favorites expose the same exact 12 canonical category filters. Category matching
   applies the already-loaded personal override before the shared value, then uses
   `normalizeRecipeCategory(raw, recipeID)`, so deterministic legacy aliases and mixed legacy
   recipe IDs land under their canonical filter without N+1 reads. Unknown values remain unresolved.
2. **Filter persistence** — `app/recipes/page.tsx` writes filter state to `localStorage` keys:
   `mea_recipes_search`, `mea_recipes_cuisine`, `mea_recipes_category`, `mea_recipes_minRating`,
   `mea_recipes_source`, `mea_recipes_sort`, `mea_recipes_filter`, `mea_recipes_timeFilter`.
   Favorites and Want to Try use the same listing. Signed-out saves are labeled “Saved on this device”.
   The grid renders 24 matches at a time after catalog-wide sorting and filtering. Opening a card records the visible count and scroll offset on the current browser history entry.
   Cards share one missing-photo placeholder and an unavailable-time label. Title casing is display-only. New recipe IDs fold decomposable accents before slugging. Creating a title whose old slug differs adds one transactional read to detect an existing legacy document.
   Gated pages share Google and email sign-in controls.
   **Cooking Method:** Recipes and Favorites run the same in-memory predicate after
   their other filters. Selected methods match any selected value and combine with
   every other active filter. Method option counts use the active scope and all other
   filters, with one count per recipe per method. Selections stay visible with
   individual and group clearing, join the existing reset, and can be cleared from
   the no-matches state. The listing persists validated selections
   under `mea_recipes_cookingMethods`. Invalid
   stored preferences resolve to an empty selection. Cards show the first canonical
   badge (shortened to Pressure Cooker where applicable) and `+N` for overflow, with
   all names available to assistive technology. Detail displays every effective
   method. Existing elapsed-time filters keep their current behavior.
3. **Default recipe source filter** — defaults to `all`; the user's explicit source selection
   persists in `mea_recipes_source`. Sign-in does not auto-switch the list to "Added by me".
4. **AI recipe generation flow** — Discover page: free-text dish name → `POST /api/ai-ingest`
   with `{ generate }` → AI Gateway returns schema-validated structured data → user reviews/edits → `createRecipe`
   into `recipes`. Generation is **FlavorGraph-informed**: `getComplementaryIngredients` seeds
   the prompt with scientifically complementary ingredients (`lib/flavorPairings.ts` +
   `lib/flavor-pairings.json`).
   All recipe-category-producing AI prompts are built from `RECIPE_CATEGORIES`, and generated
   category fields use a Zod enum derived from that same tuple. Noncanonical output fails the
   route's existing safe validation/error path; it is never replaced with the first category.
   A title collision keeps the generated draft visible for correction, reports that the title
   already exists, and does not start nutrition or mapping-proposal enrichment against the existing
   catalog document.
   Both Discover direct-save surfaces show deterministic suggestions and allow review
   before saving. Discover's new-suggestion queue path stages evidence for review.
   Successful direct creation and committed queue publication each refresh the
   mounted catalog provider once. A readback failure remains independently retryable
   and does not reclassify a committed publish as a failed write.
5. **AI recipe import flow** — Add modal / Queue: public URL or pasted text → authenticated
   `POST /api/ai-ingest` → structured recipe → `recipeQueue` (`status: 'pending'`) → existing
   `/queue` review/edit → publication into `recipes`. Exactly one content mode (`url`, `html`,
   `text`, `generate`) remains required; `url + html` is invalid. Public URL imports, including
   the Add Recipe URL tab, continue through the unchanged SSRF-safe server fetch boundary.

   **Browser Bookmarklet capture V1 (2026-10-04):** the self-contained production generator in
   `lib/bookmarklet.ts` captures allowlisted Recipe JSON-LD plus safe rendered text from the
   currently authenticated source browser. It prefers a unique generic Recipe scope, then a
   unique main/article, then visible body text for ingredient and instruction evidence. Scripts,
   application-state properties, forms, hidden text, cookies, storage and authentication tokens
   are excluded, with the narrow NYT Cooking tips exception below. Captured attribution/image URLs omit queries/fragments and disallow embedded
   credentials. Capture opens `/queue?capture=1&nonce=<128-bit random hex>` and sends the body only
   by `postMessage` to the explicit `https://mea-recipes.vercel.app` origin. Queue validates V1,
   nonce, `event.source === window.opener`, HTTP(S) attribution and matching message origin,
   allowlisted shape/metadata, and a 1,500,000-byte serialized payload ceiling. Its listener mounts
   before MEA auth completes, acknowledges once, retains evidence only in memory, and clears the
   marker from history. Source retries every 500ms for at most 60 seconds; Queue also times out
   after 60 seconds. Capture errors, missing opener, and timeout use the existing Queue error
   state. Popup blocking reports a source-browser error. Old URL-only bookmarklets report that
   their code must be replaced. Capture failure never downgrades to server URL fetching.

   After MEA authentication, Queue sends `{html: capturedHtml, sourceURL, imageURL?, prepTime?,
   cookTime?, cookNotes?}` to the existing route. Nutrition travels in allowlisted Recipe JSON-LD (optional
   complete nutrition metadata is also validated). `sourceURL` is attribution only in HTML/text
   mode, never a fetch instruction. The 2,000,000-byte raw request cap remains unchanged.

   The bookmarklet separately captures Cook Notes from a labeled Notes or Tips section inside one
   Recipe microdata scope, or the notes block of a single WP Recipe Maker or Tasty Recipes card.
   With a single Recipe JSON-LD entity and no supported card, capture reads visible notes and tips
   by heading until the next heading at the same or higher level, stopping earlier at recipe rows
   or reader/private notes. Tip labels include Recipe Tips, Cook's Tips, Chef's Tips, Pro Tips and
   Expert Tips. On `cooking.nytimes.com`, the sole embedded app data exception is publisher tip
   text under `#__NEXT_DATA__` → `props.pageProps.scoopRecipe.tips[].details.doc`. Capture checks
   that the embedded recipe URL matches the current origin and path before reading its tips.
   Stale or missing NYT tips use the visible heading rules.
   Notes preserve publisher wording, visible line and paragraph breaks, and list markers as plain
   text. The bookmarklet excludes hidden content, comment/review blocks, controls, and marked private
   annotations. Recognized note blocks are excluded
   from visible ingredient and instruction evidence. A wrapper containing recognizable recipe rows
   stays in the evidence and is skipped for note capture. The ingest route returns the bounded
   field directly, independent of model output. Cook Notes can be edited or cleared in Queue and
   previewed before publication. The optional `recipes/{id}.cookNotes` string displays immediately
   after Instructions and is hidden when blank. An absent field stays absent through publication.
   Cook Notes have the same 4,000-character limit as the description and remain outside flat `content`,
   manual attribution, personal notes and Cooking Mode. Invalid or oversized notes are omitted whole.
   If optional extraction fails, the bookmarklet retains the original fallback evidence. The recipe
   can still import, with a notice to add the notes in Queue review. A successful capture with no notes
   or omission shows “No tips or notes found on this page.” Saved V1 bookmarklets continue to send
   captures. Recopy the bookmarklet on a computer for the new tips extraction. If URL import fails
   in Add Recipe, Use Paste Text opens its existing draft and preserves the URL.

   **Source precedence:** a single Recipe entity's fully valid nonempty ingredient array and
   instruction tree are authoritative independently. Rows retain text apart from surrounding
   whitespace, duplicates, alternatives and order; string/HowToStep/HowToSection/nested ListItem
   methods flatten in authored order. Multiple Recipe nodes never cross-combine arrays; malformed
   arrays are not filtered into apparent completeness. Otherwise AI extracts from complete
   fallback evidence under import-only fidelity rules, and every returned row must be nonempty
   and literally grounded in the evidence (Unicode/whitespace comparison); unsupported or
   insufficient evidence fails visibly. This grounding gate cannot prove semantic completeness
   of arbitrary visible prose. Explicit generation retains its original prompt/schema semantics.

   Complete structured recipes can replace unrelated page chrome in model input; otherwise all
   cleaned fallback text is retained. The model representation is capped at 64,000 characters;
   ingredients are limited to 200 × 2,000 characters, instructions to 150 × 4,000. Unsupported
   recipes/captures reject whole inputs with no silent tail slicing. Image precedence remains
   valid client metadata → Recipe JSON-LD → recipe microdata → Open Graph → valid AI image.
   Time precedence is supplied browser metadata → single structured Recipe prep/cook → AI.
   Complete supplied publisher nutrition precedes extracted publisher nutrition and carries
   `source:'source_site'` plus durable totals through the existing queue/publication pipeline;
   incomplete/ambiguous nutrition retains the unchanged engine fallback. No Firestore schema,
   parser, renderer, rules, or collections change is required. Historical imports predating
   this repair are not automatically classified as correct or incorrect.
   The Add Recipe staging handler forwards validated publisher nutrition from the
   route, consistent with Bookmarklet Queue staging. `suggestCookingMethods` runs
   on the final validated instructions after source precedence and grounding, with
   zero extra AI calls. A cooking instruction for the dish or a defining component
   supports a suggestion. Actionable authored alternatives may qualify. Appliance
   mentions, optional reheating, already-cooked ingredients, BBQ sauce, grill pans
   alone, broiling, and pressure-cooker sauté alone supply no method evidence.
   Editable previews recompute suggestions after instruction changes, preserve
   explicit sets, and flag those sets for review when the instructions change.
   **Manual authoring (approved November 29, 2026; implemented November 30):** Recipes →
   Add Recipe → **Manual** opens an empty editor alongside URL and Paste Text. All three entry
   modes retain separate mounted drafts, method confirmations, import nutrition and errors. Manual
   initializes with one blank ingredient/step, no category/time/servings defaults, no source nutrition,
   and makes zero parsing, classification, mapping or nutrition calls while authoring/staging.
   The shared `RecipeDraftFields` editor is reused in Queue. Ingredient lines may be previewed and
   explicitly appended (CRLF normalized; blank lines omitted, duplicates/bullets preserved), with
   Undo. Bulk instructions remain deferred; one complete step belongs in each row. Row removal
   has Undo and stable local identities/focus; no row IDs enter storage.

   Manual queue validation requires a usable title, one non-header ingredient and one preparation
   action; a blank category may stage but a supplied value must be canonical. Publication requires
   a canonical category. Optional servings accept a positive count or a parseable yield; times accept strict
   parser-compatible nonnegative durations, including `0 min`. Limits: title 300, cuisine 100,
   description 4,000, servings/prep/cook 100, URLs 2,048 characters; ingredients 200 × 2,000 and
   instructions 150 × 4,000; serialized content 64,000 characters and draft payload 900,000 UTF-8
   bytes. Invalid fields retain the draft and show an associated error summary. URL/Paste ingestion
   payloads and AI filtering remain unchanged; stricter manual queue minima are not imposed on
   their staging. Queue publication validates final fields and content before optional preparation.

   Description/source notes use the existing description/content representation for author,
   cookbook/page attribution and source-reported total time. Original source URL is optional
   attribution, never a fetch instruction. Source/image URL syntax is restricted to absolute public
   HTTP(S), without credentials, control characters, localhost/private IP literals; this check
   performs no DNS/fetch. Image loading requires explicit Preview image. When only reported total
   is known, leave prep/cook blank and state, for example, `Reported total: 75 minutes; prep/cook
   breakdown unavailable.` No independent total-time or author schema field is introduced.

   Drafts live only in the open modal. Tab switching preserves them; Start over, Cancel, Close and
   Escape protect dirty drafts with Keep editing/Discard. No persistent autosave is provided.
   Saves use the initiating authenticated UID, a synchronous submission guard and disabled controls;
   auth loss/different-UID sessions pause saving and same-UID reauth can resume. A failed save
   retains fields/methods with an explicit Check queue option for uncertain acknowledgment. A
   resolved save freezes the draft and shows **Added to review queue**, with explicit Review queue
   and Close actions; it never auto-publishes or forces dismissal. Existing `addToQueue` still writes
   `pending` plus `serverTimestamp()`. Publication/cleanup retries lock the committed identity,
   disable editing, skip repeated preparation/enrichment and retain create-only atomic semantics.

   Approved design: Figma `hl35gWdFX1eMN3b9nb0uKX`, page `0:1`, primary frame `2:149`;
   all 12 frame references are in `docs/design/manual-recipe-creation/figma-manifest.json`.
   The approved proposal's round-trip gate governs unsupported content; no generic parser rewrite
   or historical content/hash change is part of this feature. See the implementation report there.
6. **Ingredient/instruction parsing** — `parseRecipeContent` (`lib/recipeContent.ts`, re-exported by
   `lib/recipes.ts`) splits the flat `content` string into ingredients/instructions by exact,
   case-insensitive header keywords (`INGREDIENTS`, `INSTRUCTIONS`, etc.) and strips `Step N`
   prefixes. Instructions apply six evidence-bound Wave 1A controls: complete standalone absolute
   HTTP(S) lines are filtered; exact review/comment chrome and the audited bounded author/date shape
   terminate the method; exact storage/nutrition footer labels terminate while the exact nutritional-
   information note and `Recipe Source: <absolute URL>` line are filtered; exact known page controls
   (`Make the recipe with us`, `On Off`) are filtered; an exact `PREP` section followed by `ON THE
   STOVE` can start a method only when no ordinary instruction heading exists and both phases contain
   method content; and a no-heading fallback accepts an exact standalone `Step 1` only when followed by
   at least `Step 2` in a complete sequential run, taking the single content line after each standalone
   step label. Ordinary instruction headings always take precedence. `Prep: 20 minutes`, isolated Step
   text, embedded/actionable URL prose, and broad human-language inference do not activate these rules.
   Generic NOTES termination, generic Tip termination, and generic first-person termination are
   prohibited: the corpus audit showed that NOTES and Tip would remove useful mapped cooking guidance
   and invalidate 9 and 4 persisted source hashes, while first-person prose is not reliable review
   evidence. Both the normal two-heading path and the capped ingredient-heading-only fallback apply
   the same conservative content controls: anchored audited metadata values/labels, bare HTTP(S)
   URLs, exact page controls, bounded rating-to-yield preambles, and exact terminal blocks (`Notes:`,
   `PREP`, `ON THE STOVE`, and the audited newsletter/guide markers). These are deliberately not a
   generic prose filter; no-quantity ingredients, category `Other`, alternatives, and optional foods
   remain valid. For section-label comparison only, a heading may have up to four
   leading pictographic decorations; the original content line is not rewritten. Ingredient headings
   may carry one nonempty, non-nested parenthetical qualifier of at most 80 characters, optionally
   followed by a colon. Multiple top-level ingredient sections are rejected as ambiguous under the
   single-recipe content model; arbitrary prose containing heading words is not accepted.
   **Authoring publication guard:** `inspectRecipeRoundTrip` compares complete trimmed nonblank
   authored arrays and a supplied description with the actual parser output. The editor displays
   exact flagged rows and the actual published preview. Unsupported short steps, standalone method
   headings, multiline step splitting, footer/metadata-like rows and short/multiline description
   display mismatch may stage intact with a warning, but **cannot publish** until explicitly revised.
   No text is silently truncated or rewritten. Existing supported ingredient headings remain structural
   for groceries/nutrition; standalone instruction headings must be combined with their actionable
   alternative. All eight original discovery probes retain byte-identical parser behavior.
7. **Ingredient sub-header detection** — `isIngredientSubheader(line): boolean` in the pure,
   Firebase-free `lib/recipeContent.ts` module is authoritative for ingredient-group identity. It
   preserves colon-ending, markdown-bold, and known group-keyword semantics and adds only the 36
   exact audited labels, including the evidence-backed `Green Chile Sauce!` effective-override
   variant, covering the 39 formerly missed corpus occurrences. `detectIngredientHeader`
   remains a compatibility wrapper for recipe detail/Cooking Mode presentation; subheaders remain
   in the presentation-oriented ingredient array so grouping is preserved. Grocery addition and
   nutrition parsing use the same predicate and skip recognized subheaders, so all 94 audited true
   corpus subheaders are structural labels rather than purchase or nutrition inputs. Broad short-line,
   capitalization, missing-quantity, and generic `for` heuristics are intentionally excluded.
8. **Cook/prep time normalization** — `parseTimeToMinutes` parses ISO-8601 (`PT30M`), `1 hr 15 min`,
   `1h30m`, and bare numbers into minutes; `formatMinutes` renders back; `getTotalTime` sums
   prep + cook. Drives the time filter and time badges. No-cook recipes may store the explicit,
   parse-compatible string `0 min`; a positive prep value still gives them a meaningful derived
   total. Because there is no independent total field, imported pressure-cooker times must account
   for pressure build/release and similar elapsed overhead within prep or cook when a source's
   displayed prep + pressure setting would otherwise contradict its stated total.
9. **Grocery categorization** — `categorizeIngredient` (`lib/groceryCategories.ts`) maps an
   ingredient name to the web-owned, store-oriented 11-category contract, in display order:
   `Produce`, `Meat & Seafood`, `Dairy & Eggs`, `Bakery & Bread`, `Pantry & Dry Goods`,
   `Canned & Jarred`, `Sauces & Condiments`, `Spices & Seasonings`,
   `Nuts, Seeds & Nut Butters`, `Beverages`, `Other`. Matching is deterministic and
   token/phrase-aware: punctuation and hyphens form boundaries, ordinary alphabetic keywords
   never match inside a larger word, and the longest matching purchase-identity phrase wins
   before the original ordered-rule tie-breaker. Explicit processed forms (for example garlic
   powder, dried herbs, tomato paste, plant/coconut milk, fish/oyster sauce, and broth/stock)
   therefore outrank generic produce, dairy, or protein component words. All 11 categories are
   manually selectable, and a current `GroceryItem.manualSection` remains authoritative over
   automatic classification. `Staples` is retired because usually-on-hand status is independent
   from store location; a future staple-status feature must model that separately. The single
   `normalizePersistedGroceryCategory` boundary preserves valid current values and reclassifies
   either retired value (`Staples`, `Canned / Jarred / Sauces`) or an invalid stored string from
   the item name. Grocery-item and saved-default readers use that boundary without a Firestore
   write or background migration. The deprecated iOS client is not a compatibility constraint.
10. **AI grocery cleanup** — The existing review/reject/apply interaction captures only items
    with `isChecked === false`. Checked documents are excluded from AI input, duplicate matching,
    and writes. Zero eligible items makes no request and displays “No items need cleanup.”
    `requestGroceryCleanup` in `lib/groceryCleanup.ts` sends sequential `POST /api/grocery-cleanup`
    requests of at most 100 items, with no automatic AI retries or unrestricted second AI pass.
    Every response must validate before any preview or mutation plan is returned. A confirmed
    `AIContentFilteredError` in whole-list cleanup returns HTTP 422 with only
    `{error:"The AI provider blocked this grocery cleanup request. Your grocery list was not changed."}`.
    The existing grocery error display uses that fixed application message for HTTP 422, never
    arbitrary response text. A failed first or later batch stops subsequent requests, discards
    all earlier proposals, leaves groceries and the last-cleaned timestamp unchanged, and cannot
    produce a partial preview or mutation plan. Manual `parse-line` filtering instead preserves
    HTTP 200 with `{quantity:'',unit:'',name:trimmed}` from the user's original input, without
    reading filtered output or calling AI again. Quota denial still takes precedence in both modes.
    Omitted items
    mean keep; supported modification actions remain `merge` / `normalize` / `remove`.
    Batch-local indices map to the captured eligible snapshot; Firestore document IDs, never
    current display positions or stored legacy `id` values, identify mutations.

    Global deterministic reconciliation considers original purchase identities across all batches,
    reusing `areLikelySameGroceryItem`. Normalized tokens must match except for the established
    narrow count/container-unit allowance; freshness/state, form, meat cut, percentages, and fat
    ratios such as 80/20 remain distinct. Arbitrary parenthetical/comma qualifiers must agree;
    only known preparation words can be ignored. Every member must be compatible with every peer.
    Manual and recipe-derived items stay separate; conflicting categories or otherwise-unmergeable
    metadata keep separate documents. The route imports `GROCERY_CATEGORIES`; off-list model
    categories fall back to `categorizeIngredient`, and legacy input categories normalize at read
    time without migration. Model-proposed quantities cannot erase or invent amounts: normalization
    preserves stored measurements (or extracts embedded amounts with the existing high-confidence
    ingredient parser), and merges use the shared `mergeQuantities` logic on originals, retaining
    incompatible amounts side by side. Ambiguous embedded amounts retain their original names.
    Merge survivors union `sourceRecipeIDs`, preserve `needThisTrip` when any peer needs it,
    and retain unrelated metadata. Removal remains limited
    to clearly non-grocery instruction/section lines. Rejected preview groups stay untouched.

    `applyGroceryCleanup(uid, plan, rejectedIndices?)` in `lib/userdata.ts` validates the complete
    unchecked snapshot against server state before saving, then rechecks affected documents in
    Firestore transactions to reject concurrent edits, deletion, or checked-state changes.
    Survivor updates and associated deletions form indivisible groups packed into at most 450
    writes per transaction. Duplicate groups larger than that, or whose combined quantity would
    exceed the existing 100-character request-field bound, remain split into safe subgroups.
    Multiple commits are **not** globally atomic: a later failure reports partial saving with
    committed counts and discards the stale preview, requiring a fresh review. A failed AI batch
    or invalid response produces no writes. The existing inline feedback distinguishes no-op,
    successful save, invalid requests/responses, expired authentication, usage limits, temporary
    service failures, conflicts, and partial saves. Last-run is tracked in `localStorage`
    `mea-grocery-last-cleaned` after successful apply or a successful review with no changes;
    failed/partial saves do not advance it. `parse-line`, authentication, Gateway configuration,
    ownership paths, and Firestore rules are unchanged.

    **R07 shopping and review.** Derive the 11 effective category sections and pantry
    from the complete active snapshot and exact saved preferences. Remaining counts each
    unchecked active document once unless Usually On Hand applies without Need This Trip.
    All counts every active document. Saved suggestions, collapsed sections and recent
    checked rows never affect these totals. Recent checks stay reversible until a view reset.
    The collapsed pantry section lives in All. The pantry dialog includes active manual items.
    Until preferences resolve, show unchecked rows and withhold completion. Offer retry on failure.
    Quick entry keeps Other as the manual default. Explicit quantities, units and category win.
    Numeric edit steps affect the draft only. Compound quantities remain editable as text.

    Review plan links to `/plan`, preserving the remembered selection. Plan links back to
    `/grocery` without filtering or writing. Use Plan for explicit single or bulk additions.
    Grocery List options previews the current **local** Monday through Sunday, independent of
    that selection. Include cooked, legacy and unscheduled entries and effective personal content.
    Recheck the plan at confirmation and invalidate changed list, recipe, week or session inputs.
    Empty replacement can remove every recipe item. Rebuilding replaces recipe rows from any
    week and resets their checks. Manual documents survive. Only the existing rebuild helper
    writes. Clearing active rows leaves saved data alone.

    **Desktop recipe provenance:** At the existing `lg` breakpoint (1024px), Grocery widens to
    `max-w-5xl` and adds a Used In column within the existing category cards. The page memoizes
    one lookup from the existing AppData `recipes` and `metas`, keyed by authoritative `Recipe.id`
    (legacy `recipeID` can differ), and resolves stored source IDs in deterministic first-seen order.
    Personal title overrides use the existing effective-title fallback. `GroceryRecipeSources`
    renders the first two valid recipe links and a native `+N more` / `Show less` inline disclosure
    for remaining valid references. Links use same-origin `/recipes/<id>` with the document ID encoded as one path
    segment, `target="_blank"`, and `rel="noopener noreferrer"`. Complete titles remain accessible
    and wrap on hover/focus. Source controls do not mutate groceries or trigger row actions; checked
    groceries retain legible desktop links. Below 1024px the new column/header/status is hidden,
    and More offers a separate Used in disclosure for rows with sources using the same in-memory data.

    Manual items without sources say “Added manually”; recipe-derived items without sources say
    “No recipe linked.” Unavailable catalog matches show neutral unavailable text/counts without
    links or raw IDs; available matches remain linked. Unusual manual rows with sources show both
    facts. Catalog loading/error never blocks grocery controls or triggers per-source reads; cached
    matches remain usable. The display adds no Firestore reads/writes, AI calls, subscriptions,
    dependencies, source inference, or quantity recalculation. All cleanup source-union, checked,
    quantity, identity, conflict, pool-separation, and partial-commit safeguards remain unchanged.
11. **Rebuild grocery from plan (R12, released).** Plan reviews its explicitly selected
    local Monday, including future weeks. Grocery reviews the current Monday independently
    of Plan navigation. Plan offers this action for populated weeks. Grocery warns explicitly
    before an empty replacement. Both include cooked, unscheduled and legacy entries. Add all
    uncooked meals remains a separate additive action.

    `lib/groceryRebuild.ts` captures owner, source, week, normalized placement and cooked
    entries, effective titles and full bodies by document ID, and grocery rows. Grocery
    retains the detailed preview, cold direct reads and observed catalog/list checks.
    `rebuildGroceryFromPlan` in `lib/userdata.ts` requires a review and synchronous guard.
    Each transaction attempt checks the original intent against server inventory and
    transactional reads of the week, shared recipes, personal metadata, reviewed grocery
    IDs and every proposed destination, including absent IDs. Equivalent effective values
    remain eligible, including shared fields masked by overrides. Each page checks the
    initiating auth object, mounted attempt, route and week through callback handoff.
    Only the owning operation may report completion. Changed inputs require fresh review.
    Reconcile uncertain outcomes against server rows before another replacement.

    Parse and aggregate all usable ingredient lines, excluding subsection headings.
    Merge by normalized noun and union source IDs. Preserve manual documents, allocating
    distinct automatic IDs on collision. Reapply true automatic Need This Trip only for
    exact recreated identities. Reset purchased automatic rows and leave saved preferences
    alone. Missing or unusable recipes, parse failures and proposals over 450 writes abort
    before mutation. Delete stale reviewed automatic rows and set desired rows atomically.
    Repeating from source never doubles quantities. Independent clear operations can still
    use sequential batches of up to 450 writes. See §6 for transaction limits.
12. **Flavor pairing scoring** — `getComplementaryIngredients` normalizes input ingredients
    (strips quantities/units/prep words), looks up pairings (exact → suffix → last word), and
    scores candidates by rank-weighted frequency, returning the top N not already present.
13. **AI recommendations / suggestions** — `/api/recommendations` (3 buckets from cook counts +
    ratings), `/api/new-recipe-suggestions` (6 new recipes from taste profile),
    and `/api/plan-suggestions` (complete a week plan with ingredient-aware suggestions, §5.27).
    The first two use `localStorage` (`mea-recommendations-cache-v2`, `mea-new-suggestions-cache-v2`, see §6).
    Weekly plan suggestions keep up to ten exact contexts in memory for the current owner. All three run on explicit button
    presses to control AI usage.
14. **Week navigation memory** — A single real ISO Monday in `/plan?week=YYYY-MM-DD`
    takes precedence over memory. Plan pins its selection in the address, pushes manual
    choices and restores them on history traversal. The Plan page remembers the last-viewed week in `sessionStorage`
    `mea_plan_last_week`. Valid calendar-date values are canonicalized locally to Monday and
    persisted; malformed/impossible dates are ignored. No historical Firestore document is
    recovered by this browser normalization. Without a remembered week, select next week only
    when current is empty and next is populated; a pending automatic decision cannot supersede
    explicit week navigation. Owner/week changes hide prior subscription data immediately and
    show the existing loading treatment until the first snapshot, rather than a false empty plan.
15. **Auto-nutrition on publish** — `computeAndStoreNutrition(recipeId, token, timeoutMs)`
    (`lib/recipes.ts`) runs only after create-only publication succeeds at every recipe-create site (queue
    publish + Discover direct-save). It POSTs `{type:"recipe",recipeId}` to `/api/nutrition-lookup`,
    then merges the returned `nutrition` (stamping a fresh `computed_at` Timestamp) onto the doc and
    sets `nutritionStatus:'computed'`. The call is wrapped in `AbortSignal.timeout` (~20s at publish,
    45s for the manual retry) and **never throws** — on slowness/error it flags
    `nutritionStatus:'needs_calc'` and returns null so the recipe still saves. A newly imported
    recipe with complete, validated publisher nutrition instead persists that nutrition directly
    (`source:'source_site'`, `confidence:'high'`, source per-serving values × published serving
    count as `total`) and skips this fallback call; incomplete or ambiguous source nutrition always
    invokes this unchanged engine path. Servings defaulting
    (→4, `+default_servings`, low confidence, durable `total`) happens inside the engine. The
    detail-page empty state offers a "Calculate nutrition" retry for flagged/uncomputed recipes.
    **(Implementation 6, 2026-08-29)** All three sites now also fire `triggerCookingModeMappingGeneration(recipeId, token)`
    (same file) concurrently with this call via `Promise.allSettled` — see item 22 below. The two
    enrichments are fully independent: either can fail without affecting the other or the recipe's
    own already-completed save.
16. **Unit-aware grocery ingredient parsing & add-merge** — `lib/ingredientParser.ts` is the
    pure, deterministic, firebase-free **single source** of measurement/unit vocabulary and the
    parser used at the grocery-ADD boundary (recipe storage is untouched). `parseIngredient(line)`
    → `{quantity, unit, name, confidence}`: it reads a leading quantity (integers, decimals,
    `1/2`, unicode fractions `½`, mixed `1 1/2`, ranges `1-2`/`1 to 2`), then a unit word, then the
    noun phrase. **MEASUREMENT** units (cup, tbsp, g, lb…) are distinguished from **COUNTABLE**
    units (can, jar, bunch, head, clove, ear…) so `"1 can black beans"` keeps `can` as the unit
    (never renders `"1 black beans"`) and `"4 ears shucked corn"` keeps `ears`. It returns
    `confidence:'low'` only on genuinely ambiguous structure (a doubled quantity like
    `"6 4 ears…"`); otherwise plain noun phrases are stored verbatim with no AI call. On the
    **manual-add** path only, a low-confidence line triggers a per-item AI fallback
    (`POST /api/grocery-cleanup {mode:'parse-line'}`, unit validated against the shared vocab,
    falls back to whole-line `name` if junk). **Add-merge** (decision: conservative): a new item
    merges into an existing one only on an **exact normalized-noun** match (`normalizeNoun` =
    lowercase + strip punctuation/articles + conservative food singularization with uncountable
    exceptions, so `"tomatoes"` = `"tomato"` but `"red onion"` ≠ `"onion"`). **Compatible-unit
    quantity merge** (2026-08-23): exact normalized grocery identities may combine numeric
    quantities across explicitly compatible measurement units, not only identical ones. Every
    measurement unit belongs to an explicit dimension — **volume** (teaspoon, tablespoon, cup,
    milliliter, liter, pint, quart, gallon) or **mass** (milligram, gram, kilogram, ounce,
    pound) — modeled internally in `ingredientParser.ts` as one base-unit conversion factor per
    dimension (mL for volume, g for mass; no pairwise table). `mergeQuantities(existing, incoming)`:
    (a) same canonical unit (or both unitless) + both numeric → **sum**, unchanged from before
    (`"2 cups"+"1 cup"="3 cups"`); (b) different but same-dimension measurement units + both
    numeric → the pure helper `convertQuantity(qty, fromUnit, toUnit)` converts the **incoming**
    quantity into the **existing item's unit**, then sums (`"1 cup"+"8 tbsp"="1.5 cups"`,
    `"1 kg"+"500 g"="1.5 kg"`) — intentionally **directional/asymmetric**: `"8 tbsp"+"1 cup"="24
    tbsp"` is the same pair merged in the other order, because the existing item's unit is always
    authoritative (keeps the list stable instead of reformatting on every add); (c) anything else
    (cross-dimension — weight↔volume, volume↔count, weight↔count; different countable units;
    ranges; non-numeric quantities) → **unchanged conservative behavior**, both listed side by side
    without dropping either (`"1 cup + 200 g"`, `"1 can + 8 oz"`, `"1–2 cups + 1 cup"`). Countable
    units (can, jar, bag, box, package, bunch, head, clove, ear, stalk, slice, piece, sprig, stick,
    bottle, loaf) only ever sum on an exact same-unit match — never converted, even to another
    countable unit. No food-density conversion exists or is planned (weight↔volume is not
    computable without it). US↔metric volume uses the exact US customary constants (1 US cup =
    236.5882365 mL, etc.), not a `1 cup ≈ 250 mL` approximation. `formatNumber` rounds once, at
    the final formatted-quantity step, to at most 2 decimals (`1.50000000000002` never reaches the
    UI). This merge upgrade required no change to `normalizeNoun`/grocery-identity matching — unit
    compatibility only affects how an already-identity-matched pair's quantities combine. Manual
    adds merge only into manual items and recipe adds only into recipe items (the pools stay
    separate to preserve the rebuild invariant in §5.11); both paths call the same
    `mergeQuantities`, so this upgrade applies identically to both. `SavedGroceryItem` has no
    quantity/unit fields and does not participate in quantity merging. "AI Clean Up List" (§5.10)
    also uses this deterministic quantity logic when reconciling compatible original purchase
    identities; model-proposed combined amounts are not authoritative. Existing
    Firestore grocery documents (including any historic `"1 cup + 8 tbsp"`-style compound
    quantities from before this change) are **not migrated or re-parsed** — this merge behavior
    only applies to future additions. As a final recipe-add defense, recognized shared subheaders,
    empty parsed names, and complete explicit HTTP(S) URLs are skipped before a write/merge.
    Missing quantity and category `Other` are not rejection criteria; plain real-food noun phrases
    remain accepted. **Shared preparation pipeline** (2026-08-23, behavior-preserving
    consolidation): recipe-derived and manually entered grocery candidates pass through one shared
    deterministic grocery-item preparation pipeline, `prepareGroceryItem` in
    `lib/groceryItemPreparation.ts`, before identity lookup, quantity merging, and persistence. It
    is pure/Firebase-free/AI-free and owns: calling `parseIngredient`, resolving the surface name
    (with the historic confidence-gated raw-text fallback), computing `normalizedName` via
    `normalizeNoun`, and assigning `category` (default `categorizeIngredient(name)`, or an explicit
    `categoryOverride` when supplied — always authoritative). It does **not** own Firestore reads/
    writes, the existing-item identity lookup, `mergeQuantities`/`convertQuantity`, `sourceRecipeIDs`,
    timestamps, UI, or AI calls. `addRecipeIngredientsToGrocery` calls it with
    `rejectContentArtifacts: true` (reproducing the subheader/URL/empty-name rejection exactly);
    its computed `category` is intentionally unused there — recipe items still never store
    `manualSection` at write time. `handleAddItem` (manual add) calls it with the caller's own
    parse result passed via `parsedOverride` (so the async per-item AI fallback for an ambiguous
    line, which must stay outside a pure function, is never re-parsed) plus the typed
    quantity/unit/category fields as overrides — `rejectContentArtifacts` stays unset, preserving
    manual add's historic behavior of never rejecting a typed line on subheader/URL/empty-name
    grounds (a manually typed line is not scraped recipe content). Saved-item defaults
    (`SavedGroceryItem`) become an active grocery item through this same `handleAddItem` call —
    no separate preparation path. Verified behavior-preserving via a corpus equivalence audit
    (0 differences across 3,071 grocery-eligible occurrences in 216 recipes) and manual-fixture/
    component regression tests; see `docs/audits/shared-grocery-preparation-pipeline-2026-08-23.md`.
    **Recipe-request accounting:** `prepareRecipeGroceryItems` composes this preparation boundary
    with `mergeQuantities`, folding every legitimate same-identity ingredient line within a recipe
    in source order. Both direct Add and rebuild use that aggregate before checking recipe source
    membership; each contributing recipe appears once in `sourceRecipeIDs`. Direct Add skips only
    identities already carrying that recipe ID and adds missing ones. It does not replace earlier
    contributions after a recipe edit. Plan bulk Add sends every eligible uncooked recipe through
    this boundary, even if another identity already references that recipe. Direct Add discovers
    legacy matching document IDs, then re-reads their values and any deterministic collision
    candidates in a Firestore transaction before all writes. Missing destination reads protect
    concurrent creates; changed destination reads cause retries that recompute quantity/source
    merges. Manual documents and unrelated colliding identities are never recipe destinations.
    Existing checked state, category, and Need This Trip fields survive quantity-only merge patches;
    no new collection, schema, or migration is required.
17. **Per-user servings override & effective-servings derivation** (Batch 3) — each viewer can set
    their own serving size on the recipe detail page (`NutritionSection` stepper/input), stored at
    `meta.overrides.servings` via `setServingsOverride` (`lib/userdata.ts`). Per-serving macros are
    **recomputed live** as shared `nutrition.total ÷ effectiveServings`, where
    `effectiveServings = override ?? nutrition.servings` (`effectiveServings`/`perServingForViewer`
    in `lib/nutrition.ts`). The shared `nutrition.total`/`servings` are **never** mutated by an
    override — it is pure render-time derivation. The "servings were assumed" caveat is suppressed
    once a viewer sets their own count. Override-aware cooked-capture: both `logCookEvent` call
    sites (recipe detail Cooking Mode + plan-page checkmark) snapshot `perServingForViewer(...)` so
    a logged cook reflects the macros the user actually saw. Missing nutrition blocks the combined
    log-and-mark action; the separate “Just mark cooked” control remains an explicit plan-only choice.
    The **edit modal** keeps a separate
    "Recipe default servings · shared" control that writes the shared doc via `updateRecipeServings`
    (correcting a genuinely-wrong default for everyone) and preserves `overrides.servings` on save.
18. **Low-confidence macro gating (display-only)** (Batch 3) — `nutrition.confidence` is
    **per-recipe** (`high|medium|low`), not per-field, so gating is section-level: when
    `confidence === 'low'` **and** the viewer has not set a personal servings override,
    `NutritionSection` dims the whole macro grid (`opacity-50`) and shows one caution caption
    ("Low-confidence estimate — may be inaccurate."). Values are never hidden or replaced with "—".
    For recipe nutrition, `low` is produced by the engine **only** when servings were defaulted, so
    a viewer-supplied serving count clears the dim. Reuses the existing `trustBadge`/`servingsAssumed`
    helpers — no parallel confidence concept. Display-only: stored nutrition + engine are untouched.
19. **Low-confidence nutrition re-validation** (Batch 3) — `/api/nutrition-revalidate` re-runs the
    shared engine on the low-confidence population to repair bad estimates. **Dry-run by default**
    (diff only); `?apply=true` persists, and only for recompiles that are no longer `low`
    confidence. Servings are recovered from the stored `nutrition.servings` on re-run, so
    assumed-servings recipes lift `low → medium/high` legitimately. Caveat (see §6): the engine's
    confidence reflects servings + AI usage + kcal-band validation, **not** macro plausibility, so a
    USDA semantic mis-match (e.g. Easy Spaghetti's high sugar) lifts in confidence without the macro
    changing — review the dry-run diff before applying.
20. **Day-based meal plan + main/side role** (Batch 5) — planned recipes carry a `day` (ISO date in
    the week, or `null` = Unscheduled) and a `role` (`main`/`side`). **Role defaulting** is auto-derived
    from the recipe's category via `deriveRoleFromCategory` (`lib/userdata.ts`), after read-time
    normalization: canonical **Sides** and **Sauces & Condiments** → `side`; every other canonical
    category (including Breakfast, Snacks, and Drinks) → `main`; unknown/empty → `main` (a missing
    side is less wrong than a missing main). Recipe-specific legacy compatibility is used when the
    recipe ID is already available. Cook-event adds pass the caller's already-resolved role; the
    cook transaction reads only the target plan and deterministic log documents.
    The role used on `addRecipeToWeekPlan` is `resolveRecipeRole(recipe)` at every add site (recipe
    detail, RecipeCard, Discover, Friends' "add to my plan"). A user can override per entry via the
    card's Main/Side toggle (`setPlannedRecipeRole`); the override is **persisted on the entry**, so the
    read-time derivation never clobbers a manual choice. The R06 agenda groups rows by local calendar day at all widths with a shared **Unscheduled** area and **mains sorted before sides**
    within each day. Day/role are display/organization only — they **never** affect grocery
    (`rebuildGroceryFromPlan` pulls all planned recipes regardless) or cooked tracking.
    **Add-time role precedence (Batch 5.1):** per-week entry override (`setPlannedRecipeRole`) >
    recipe `defaultRole` > category-derived (`resolveRecipeRole` = `defaultRole ?? deriveRoleFromCategory`).
    Setting a recipe's `defaultRole` (recipe-detail control, §3) applies to **future adds only** — it
    **never** rewrites the stored role on entries already in any week plan; existing object entries keep
    their stored role and legacy-string entries stay category-derived (frozen, independent of `defaultRole`).
    **R06 agenda.** In R07 the meal action's accessible name starts with the exact visible
    effective title, followed by cooked state where applicable and open-actions context. This
    private display choice never changes the shared recipe or published plan. Count distinct displayed dates with a main, including cooked placements.
    Exclude sides, legacy strings and stale or invalid days. Those without a valid assignment
    appear in Unscheduled. Each target links to `/recipes?week=<Monday>&day=<date or unscheduled>`.
    Explicit add uses the existing transaction. A conflicting placement needs a reviewed move.
    Review groceries opens `/grocery`. Single ingredients, bulk uncooked additions and confirmed
    rebuild remain separate. Shared status requires the owner's resolved publication snapshot.
    Finish my week opens `/discover?week=<Monday>#finish-week`. The same single-Monday rule
    applies before subscribing. Preserve an out-of-range option with its year, push dropdown
    selections and return to `/plan?week=<Monday>`. Navigation never requests suggestions.
    Existing picks and saved ideas require an explicit unscheduled add. The v2 body is unchanged.

    **Tonight.** Ordinary signed-in My recipes uses the current local Monday and exact local
    day, independent of browser memory. Recheck at midnight and on foreground return. Omit
    on destination and collection links. Count placements before resolving the catalog. Only a
    sole, uncooked, available recipe with effective ingredients or instructions gets Start.
    Several placements show a count and link to today's plan. Cooked or unresolved placements
    link to Plan without claiming dinner was eaten. A resolved empty day offers `/discover#choose`.
    The detail page consumes `#cook` once for a matching eligible recipe, preserving the query.
    Opening Cooking Mode performs no cook write. Only the current week offers direct shortcuts.

    **Meal actions.** A tap or keyboard activation opens the sheet. Its header shows the
    thumbnail + name and whose body holds every action that used to be inline, each calling its existing
    writer: **View recipe** (link, first), **Assign to day** (`assignRecipeToDay`, closes), **Main/Side**
    (`setPlannedRecipeRole`, stays open), **Add to grocery** (`addRecipeIngredientsToGrocery`, stays open
    w/ feedback), **Mark cooked** (closes → `handleMarkCooked` servings/rating flow), **Move to week**
    (`moveRecipeToWeek`, closes), **Remove** (de-emphasized red, separated; closes → reuses the existing
    confirm-remove modal). **Tap vs drag:** the tile is both `onClick` (→ sheet) and HTML5 `draggable`
    (→ `assignRecipeToDay` via agenda drop); the browser suppresses `click` after a drag and HTML5
    drag never fires on touch, so a tap opens the sheet and a drag moves the tile with no conflict —
    touch is tap-only (the day picker lives in the sheet). Drag-and-drop and the day picker are unchanged
    behaviorally; only the picker's location moved (tile dropdown → sheet).
21. **Push meal plan to Google Calendar** (Batch 6) — a manual **"Add this week to Calendar"** button on
    the Plan page (controls row, next to *Rebuild grocery list*) opens a confirm/time step (time picker
    defaulting to **6:30 PM each open**, a count of day-events to create/update, and any emptied-day events
    to remove); confirm runs the push and shows a summary toast (*Created N · Updated M · Removed K*, plus
    *Failed: <days>* on partial failure). **One event per DAY** that has ≥1 day-assigned recipe (cooked
    included — a cooked meal still happened that day; Unscheduled `day=null`/out-of-week entries are never
    pushed). Title `🍽 Dinner: <first main, else first side>`; description groups main-then-side, each line
    `Name — <recipeUrl(id)>` (`lib/recipes.ts` `recipeUrl` reuses the `/recipes/[id]` route + the recipe's
    slug id — never re-slugified), with a group header only when non-empty. Default start 6:30 PM local,
    **60-min** duration; the picked time applies to all days in that push. **Idempotency** uses both
    `weekPlans.calendarEventIds` (§3) and an externally stable create ID: the client builds explicit
    per-day ops from the stored map —
    `calendarEventIds[day]` present → `update` that event id, absent → `create`; a stored key whose day no
    longer has recipes → `delete` then drop the key — and `saveCalendarEventIds` persists the recomputed map
    after the push. For a new create, the server hashes its verified Firebase uid + week + day into an
    opaque lowercase-hex Google event ID. Google 409 “already exists” is reconciled by PATCHing that exact
    owned ID; no alternate ID is generated. Thus a remote create whose Firestore map save fails can be
    retried safely. Existing legacy IDs continue to update/delete unchanged; a missing legacy update
    recreates only at the deterministic ID. Delete 404/410 is converged success. **Auth (Option B, no server Google creds):** the client mints a `calendar.events` OAuth
    access token via a Firebase Google **re-auth popup** (`lib/googleCalendar.ts`, scope requested only here,
    never on normal sign-in) and passes it to the auth-gated `/api/calendar/push` executor (§2), which calls
    the Calendar REST API. **Safety:** all writes happen ONLY on the button press (no effect triggers one);
    the route has no list/search, so the app can only ever update/delete stored IDs or the single
    deterministic ID it owns for uid/week/day — never a
    search-and-delete; partial failures keep prior truth (failed create never recorded, failed update/delete
    keeps its old id) and report the failed days. The route rejects malformed IDs, duplicate/out-of-week
    days, invalid time ranges/time zones, oversized text/body, and more than seven operations before
    provider work. Day/role/cooked semantics, grocery, and nutrition are
    untouched. Requires the Calendar API enabled + the scope on the OAuth consent screen (see §6).
22. **Canonical staples ingredient resolution** (Batch 4) — a curated, **live-verified** lookup
    (`lib/canonicalStaples.ts`, 122 entries) maps common cooking staples → the exact correct USDA
    FoodData Central entry (fdcId + description + dataType + per-100g macros, SR Legacy/Foundation
    plain base forms; generated + verified by `scripts/verify-canonical-staples.js`). It is the **new
    first tier** of ingredient resolution in `computeRecipeNutrition`: **canonical table → existing
    USDA search+validation → AI estimate**. On a canonical hit the engine uses the verified per-100g
    macros directly and skips the fuzzy matcher (the kcal-band check still runs as a *signal* — logged,
    not rejected). On no hit it falls through to the **existing matcher, unchanged** for non-staples.
    **USDA operational observability (M-07):** search and selected-food detail failures emit structured
    server logs with the stable `[nutrition-usda]` prefix, an operation, and a bounded failure code
    (`http_error`, `network_error`, `timeout`, `invalid_json`, or `invalid_response`) plus safe context such
    as status, data type, a ≤120-character query preview, or fdcId. A missing server key is distinguished as
    `invalid_response` with `MissingUsdaApiKey`. Logs never contain the USDA key, a credential-bearing URL,
    response body, bearer token, complete recipe, or ingredient array. A valid zero-result response and a
    semantic candidate rejection remain normal no-match outcomes and produce no failure event. Resolution
    order, retry behavior, confidence, and canonical → USDA → AI fallback semantics are unchanged.
    **Matching rule (conservative, in `matchCanonicalStaple`):** tokenize the name with `keyTokens`;
    an entry matches when one of its aliases' tokens are a subset of the ingredient's tokens; the
    most-specific (most-tokens) entry wins; **ties between different entries → no match (fall through)**;
    per-entry `guard` regexes veto homographs (e.g. "butter beans"/"butternut" never → dairy butter,
    "sugar snap peas" never → granulated sugar). A *missed* canonical match is just status-quo; a
    *wrong* one is the thing avoided. Recipes resolved via the table carry a `+canonical` source suffix
    (still `startsWith('usda')`, so `sourceLabel`/`servingsAssumed`/revalidation predicates are
    unaffected). **Recompute tool:** `/api/nutrition-canonical-dryrun` — **DRY-RUN by default**;
    `?apply=true` persists (auth-gated, batched). The Batch-4 dry-run (`batch4-canonical-dryrun.md`)
    was reviewed before any write; **Batch 4-apply has now written the corrections** (see below).
    **Batch 4-fix (matcher hardening):** an independent re-audit (`batch4-canonical-reaudit.md`) found
    the table data sound but the alias layer had a systemic flaw — aliases/guards whose distinguishing
    word is a stripped `DESCRIPTOR_WORD` (e.g. "minced beef"→`{beef}`, "half and half"→`{half}`,
    "whole peeled tomatoes"→`{tomato}`; guards on `fresh`/`whole`) collapse to a bare catch-all and
    hijacked ~16 recipes (whole beef/pork cuts → ground meat; "…cut in half" → cream; cream-of-mushroom
    soup → raw mushroom). Fix: dropped the degenerate aliases, removed the `half and half` entry,
    re-based guards on **surviving** tokens (`wheat` not `whole wheat`; added `mushroom`/`oats`/`banana`
    guards), and added a **generator lint** in `scripts/verify-canonical-staples.js` that fails on any
    alias collapsing to a bare token or any guard term that is a `DESCRIPTOR_WORD`. Re-verified by a v2
    dry-run (`batch4-canonical-dryrun-v2.md`): all 16 regressions gone, **zero new regressions**, Easy
    Spaghetti preserved.
    **Batch 4-apply (data WRITTEN):** ran `?apply=true` on Vercel (full three-tier engine, **AI on**) so
    the persisted values are real, not the local AI-off dry-run numbers. **136 recipes written**, under a
    conservative gate: write only when the change is **attributable to the canonical table** (proposed vs
    canonical-off baseline is material — not mere engine drift), the result differs from stored, confidence
    is **not downgraded** (`rank(new) ≥ rank(old)`), and the recompute is valid. Skipped: 49 would-downgrade
    (kept as-is), 15 parse-error, 7 no-canonical-effect, 3 no-canonical. Easy Spaghetti stored sugar
    **73.2→14.8 g** total (per-serving 18.3→3.7), confidence low→high. **Revert:** every written doc has a
    `nutrition_prev` field = its exact pre-apply nutrition (read-only to the app — `docToRecipe` drops it),
    plus a backup manifest `batch4-apply-revert-manifest.json` (136 entries). See `batch4-apply-report.md`.
    **M-04 remediation (partial; engine fix required before nutrition apply):** the narrow heading-recognition repair is
    complete. Prompt 4B repaired 10 data-defective recipes (9 in-place updates plus one canonical-ID
    migration) with exact backups and read-back validation, then completed a non-persistent nutrition
    dry-run for those 10 plus the three code-only recoveries. `maple-roasted-candied-pecans` remains
    blocked because its stored body is only `Source:` and no attributable source exists. The legacy
    `smoothies` composite also remains: its three named ingredient lists contain no instructions, and the
    current product-owner decision is to leave that record as-is—do not split, replace, or delete it.
    Prompt 4C traced all 13 eligible recipes ingredient-by-ingredient and classified **1 ready / 1 review /
    11 blocked**. Prompt 4D fixed broad parser/query/canonical defects. Prompt 4D.1 fixed four residual
    defects: USDA candidates must contain every food-identity token (with known contradiction guards),
    dried chickpeas cannot use the canned canonical record, quantity qualifiers before units are parsed,
    and comma-separated seasoning clauses cannot replace the food noun. The exact 13-recipe read-only
    rerun classified **5 ready / 0 review / 8 blocked**. Prompt 4E then backed up the exact five-ID
    allowlist and safely applied two recipes with read-back verification; three were skipped when fresh
    pre-write gates exposed new material unresolved ingredients or a material macro change. M-04 is
    resolved for the safely remediable population; source/data-deficient recipes are explicitly deferred.
    See `docs/audits/m04-final-nutrition-apply-2026-08-22.md`.

23. **Usually On Hand grocery preference (Phase 1)** — `SavedGroceryItem.usuallyOnHand?` is a
    durable, owner-scoped preference for one exact `normalizeNoun` grocery identity. It is
    independent of category: an active preferred item renders in the separate derived
    `Usually On Hand` section while retaining its effective shopping category and any authoritative
    `manualSection` override. The section is after the 11 normal shopping sections, hidden when
    empty, shows a count, and is collapsed by default. Mark/unmark updates only saved identity
    memory; it never changes/recreates/deletes the active grocery document, checks an item, or
    changes quantity/unit/source-recipe data. Missing/false is the historical-compatible default,
    there are no automatic staple defaults, and matching is exact normalized identity only (no
    fuzzy/substrings). Recipe/manual additions and quantity merging are unchanged; they inherit the
    preference at render time after the active item exists. Phase 1 intentionally has no temporary
    `Need This Trip` override. See
    `docs/audits/usually-on-hand-foundation-2026-08-24.md`.

24. **Need This Trip temporary override (Usually On Hand Phase 2)** —
    `GroceryItem.needThisTrip?: boolean` is transient active-list metadata and is never copied to
    `SavedGroceryItem`. Historical absence and false are equivalent. The authoritative display rule
    in `deriveGrocerySections` is `usuallyOnHand === true && needThisTrip !== true` → derived
    `Usually On Hand`; every other combination → the item's effective normal category (including an
    authoritative `manualSection`). Preferred items expose **Need This Trip**; overridden items expose
    **Usually Have This** to clear the exception. The toggle changes no category, identity, quantity,
    unit, sources, persistent preference, or checked state. Recipe and manual quantity merges retain a
    true override. Plan rebuild preserves it only for recreated exact `normalizeNoun` identities as
    described in §5.11; clearing/deleting the active item expires it naturally. Marking an ordinary
    item Usually On Hand explicitly clears trip intent before enabling the preference. Removing the
    durable preference clears the now-inert trip marker after the preference write, so partial cleanup
    failure cannot place the item in the wrong visible section. No migration or production backfill is
    required. See `docs/audits/usually-on-hand-need-this-trip-2026-08-24.md`.

25. **Deterministic cooking-step ingredient mapping foundation** —
    `lib/cookingStepMapping.ts` defines the pure first tier of the planned Cooking Mode mapping
    architecture. Flat recipe `content` remains canonical; the engine receives its effective parsed
    `ingredients[]` and `instructions[]`, preserves original ingredient indexes and explicit
    subheader/group context, and emits only high-confidence deterministic references. It matches
    normalized food phrases and a bounded set of safe semantic forms, never the legacy final-token
    heuristic. Distinct food identities remain distinct, duplicate evidence is unresolved rather
    than guessed, and explicit group language is required to disambiguate grouped duplicates.
    Explicit `half`/partial quantities and `remaining`/`rest` qualifiers are preserved as source
    metadata without quantity arithmetic. V5 requires both safely grounded identity and positive
    evidence that the ingredient is actively used now. Action grounding is clause-local: contextual
    nouns (`sauce for the chicken`), negative/deferred clauses, headings/labels, and explanatory
    supplemental notes do not become ingredient references merely because another clause contains an
    action. V4 preserves shared head nouns in alternatives, keeps
    identity-defining modifiers, normalizes chile/chili spelling without collapsing distinct chile
    ingredients, and suppresses clear local negative/deferred/removal/incidental/additional-quantity
    contexts. Duplicate or identity-equivalent rows require row-specific positive evidence: an explicit
    group/component, an exact uniquely matching quantity, or an unambiguous group cue in the same
    bounded clause. Quantity evidence is compared with the selected row using the existing ingredient
    quantity/unit parser; mismatches abstain and no remaining-quantity arithmetic is inferred. Prepared-
    component phrases take precedence over constituent words, so `garlic sauce` cannot independently
    map raw garlic. Unscoped collective references and prepared components remain unresolved; obvious URL/review/nutrition/storage/paywall
    contamination is retained in source but classified `non-actionable` and never sent to mapping AI.
    Steps confidently requiring no ingredient may be classified separately.
    The governing safety invariant is **a missing mapping is preferable to an incorrect confident
    mapping**.

    `canonicalizeCookingMappingSource` losslessly serializes only the exact ingredient and
    instruction arrays (including order, text, and subheaders), and
    `computeCookingMappingSourceHash` produces their lowercase SHA-256 fingerprint. A future stored
    mapping is valid only when that fingerprint matches the current effective parsed source. The
    contract is schema v1 with parser `recipe-content-v1`; newly generated deterministic-only results
    use engine `deterministic-v5`, while a result containing accepted AI associations uses `hybrid-v5`.
    Runtime continues to accept the 187 already-audited source-bound `deterministic-v4`/`hybrid-v4`
    maps as well as v5 maps; persisted v1/v2/v3 maps fail closed to deterministic-v5 fallback.

    **Deterministic-v5 listed-row availability and lifecycle:** during one deterministic step traversal, each
    confidently mapped row is marked used, including rows resolved through a bounded collective such
    as `all sauce ingredients`. A used row cannot satisfy a later ordinary noun or quantity match.
    Reuse requires uniquely grounded `remaining`/`rest`/`reserved` language, an explicitly divided row
    with grounded partial-use evidence, or genuine direct continuing manipulation of the already
    introduced ingredient. Identity or quantity evidence never overrides an incompatible lifecycle.
    The engine does not calculate inventory, remainder arithmetic, mass balance, substitutions, or
    yield; uncertainty abstains. Fresh or separately quantified process material and other unlisted
    uses cannot borrow a similar listed row. Ingredient form, group, and purpose markers such as `for
    garnish`, `for topping`, `for the sauce`, and `for the slaw` remain row evidence rather than being
    stripped into a global identity. Optional ingredients are not excluded when an actionable
    instruction addresses their correct purpose. V5 additionally requires positive current component/
    group/purpose compatibility, protects compound ingredient names from finished-dish noun collisions,
    rejects measured recipe rows for unmeasured fresh boiling/ice-bath process material, preserves the
    complete grounded mixed-number quantity, and prevents prepared oil/sauce/dressing constituent words
    from escaping their component. Context such as `to hold the salmon`, `for the
    salmon`, or a before/while clause remains non-active unless its local clause directs action on the
    row.

    **Prompt 2 publish-time hybrid pipeline:** Queue publish and both Discover creation/save flows
    finalize the exact flat content, parse and hash it locally, and persist
    `cookingStepIngredientMap` in the same initial recipe write. Fully deterministic recipes skip the
    mapping API. Only steps unresolved as `ambiguous`, `implicit-reference`, or
    `prepared-component` are eligible for one server-side structured Gateway call; `no-ingredient-use`
    and `non-actionable` are never eligible. Cooking mapping prompt `v2` lives in `lib/aiConfig.ts`, uses
    the unchanged centrally configured `openai/gpt-5.6-luna` Gateway model, and requests temperature 0
    only for this feature. Its precision-first contract treats abstention as correct. Shared pure
    validation rejects noneligible/out-of-range/header indexes, uncertain associations, unsupported
    duplicate groups, unbounded collective expansion, negative context, nonlocal usage metadata, and
    noncanonical prepared labels while preserving every deterministic reference. Invalid usage is
    dropped only when the base association is independently grounded; otherwise the association is
    rejected. Hybrid-v5 invokes the same row-availability gate with all prior accepted deterministic/AI
    steps, so high-confidence AI cannot reopen a consumed row, cross group/purpose, borrow fresh process
    material, or override quantity incompatibility. Prepared components require an exact canonical ingredient-group or earlier actionable
    antecedent. AI timeout, provider failure, invalid
    response, or source-hash mismatch falls back to the local deterministic map, so recipe publishing
    proceeds. Manual authoring hardening extends the optional helper boundary to local parse/hash/build
    failures: `prepareCookingStepIngredientMap` returns `CookingStepIngredientMap | undefined`, with
    unavailable maps omitted by existing Queue/Discover callers. Sanitized bounded diagnostic codes
    distinguish local/request/HTTP/invalid-response failures; no raw source/provider bodies/tokens are
    logged. Non-OK filtered/limited responses are not read or retried. An available deterministic map
    remains the fallback. This catch does not cover the mandatory authenticated publication transaction,
    validation, duplicate conflicts or data integrity failures. Postcommit nutrition and mapping proposal
    generation retain their independent best-effort workflows. Prompt 2 changes new-recipe persistence only: it does not backfill existing recipes.

    **Local whole-recipe completeness v6 candidate (2026-08-27; not release-authorized):** A dedicated
    server-only completeness layer and independently versioned prompt `v1` were implemented in the
    working tree as deterministic-v5 → targeted AI v2 when eligible → blind whole-recipe completeness
    AI on every valid map creation → additive deterministic safety validation → `hybrid-v6`. The blind
    request contains only numbered ingredients, group/header metadata, and numbered instructions; it
    never receives candidate or persisted mappings. Existing candidate associations are not removed.
    Normal requests make at most two model calls. A complete successful review stamps `hybrid-v6` even
    when it adds nothing; completeness failure retains the pre-review `deterministic-v5`/`hybrid-v5`
    candidate and never falsely stamps v6. The shared publish helper always calls the route, while
    runtime remains AI-free and v4/v5 compatible. This code must not be released or pushed until the
    focused precision and CRITICAL-recall gates pass; the 2026-08-27 focused validation below failed.

    **Local source-grounded semantic-map v7 candidate (2026-08-27; failed and not release-authorized):**
    The failed v6 list contract was replaced locally with one blind whole-recipe structured call that
    receives only title, numbered ingredients/group headers, and numbered instructions. Prompt
    `cookingStepSemanticMapPromptVersion = v1` returns typed ingredient actions with exact source
    evidence plus a first-class prepared-component graph (unique IDs, establishment step, constituent
    indexes, evidence, and later component uses). Deterministic-v5 remains the immutable additive
    baseline and safety layer; accepted plans stamp `hybrid-v7`, while provider, transport, coverage,
    or structure failure returns deterministic-v5. The normal candidate pipeline makes exactly one
    model call and never invokes targeted mapping AI. Runtime remains AI-free and locally recognizes
    v4, v5, and v7; the never-persisted hybrid-v6 engine remains unsupported. The shared publish helper
    requests semantic review for every valid recipe, including deterministic-looking recipes. This
    implementation fixed all six named omissions but failed every focused release gate and therefore
    must remain uncommitted/unpushed and cannot replace production behavior. See the focused evidence
    described in §6.

    **Local exhaustive ingredient×step matrix v8 candidate (2026-08-27; failed and not
    release-authorized):** A dedicated server-only prompt `cookingStepUsageMatrixPromptVersion = v1`
    forces exactly one `USE_NOW` / `NOT_THIS_STEP` / `UNCERTAIN` decision for every non-header
    ingredient row in every instruction. A structural gate rejects the whole response for any missing,
    duplicate, header, invalid, or ungrounded-use cell before a separate semantic gate validates only
    `USE_NOW`, usage metadata, component establishment, and component use. Components require an exact
    source header/instruction label and expose a generic tail alias only when unique. The candidate path
    is deterministic-v5 → one blind matrix call → additive validated merge → `hybrid-v8`; failure keeps
    deterministic-v5. It does not invoke targeted-v2, completeness-v6, or semantic-v7 generation, and
    the publish helper still requests review for every valid recipe. Runtime remains AI-free and the
    local v8 validator accepts persisted v4/v5/v8 while never-persisted v6/v7 fail closed. The exact
    394-row v8 design input preserves all v7 169 raw misses, 52 correct validator rejections, nine
    accepted ingredient false positives, 148 component failures, and all 16 v6 false positives. The
    focused run failed, so this architecture remains local/uncommitted and production stays on v4/v5.

    **Local dual-blind consensus v9 candidate (2026-08-28; failed and not release-authorized):** V9
    reproduced the successful audit's two identical candidate-blind whole-recipe reviews, unioned both
    complete expected maps with deterministic-v5, and sent every candidate relationship to one
    source-grounded binary arbiter before a narrow hard-safety pass. A complete success requires exactly
    three ingestion calls (Reviewer A, Reviewer B, Arbiter), stamps `hybrid-v9`, and falls back as a whole
    to `deterministic-v5` on any review/arbitration failure; Cooking Mode runtime remains AI-free. The same
    36-recipe focused benchmark completed with matching source hashes, but failed. Reviewer union found
    833/868 expected relationships (95.97%; 35 missed by both), below the required 99.5%. One recipe's
    arbiter repeatedly failed structured output and correctly fell back to deterministic-v5. Across the
    candidate pool, the arbiter accepted 721/833 correct candidates (86.55%), rejected 108 correct
    candidates, left four unavailable with the failed response, and accepted nine incorrect candidates.
    The hard-safety layer then retained 656 correct accepts, rejected 65 correct accepts (9.02%), and
    blocked none of the nine incorrect accepts. Final output was TP 657 / FP 9 / FN 211, 98.65% precision,
    75.69% recall, 85.80% explicit-active-use recall, 83.69% CRITICAL recall, 68.55% HIGH recall, 74.55%
    seasoning/herb recall, and 31.52% prepared-component recall with 16
    component false positives. All six named UI omissions passed, but only 66/72 unique historical
    ingredient false-positive cases were rejected and only 44/52 formerly over-rejected correct V7
    relationships were both arbiter-accepted and safety-retained. Per the hard gate, stability/full 228,
    migration manifest/SHA/prompt, activation, commit, and push were not run. Production remains on the
    committed v4/v5 architecture.

    **Frozen-candidate arbiter V10A experiment (2026-08-28; failed and audit-only):** V10A reconstructed
    the exact V9 arbiter population without new reviewer calls: 863 ingredient relationships (833
    adjudicated correct, 30 incorrect), including two deterministic-only false candidates and four
    correct recipe-190 candidates whose V9 decisions were unavailable. This resolves the historical
    shorthand discrepancy: 833/28 described reviewer union, not the deterministic-augmented arbiter
    pool. A flat candidate-centric binary arbiter used maximum-15 micro-batches, exact candidate-ID
    coverage, one bounded retry, provenance as context, and no hard-safety layer in its primary metric.
    All 107 logical ingredient/component batches succeeded with zero parse/schema failures; recipe 190
    independently succeeded 4/4. The ingredient arbiter recovered 107/108 prior correct rejections and
    accepted 828/833 correct candidates (99.40%), but also accepted 20/30 incorrect candidates (66.67%)
    and rejected 0/9 prior V9 false accepts. Disagreement-only arbitration was the best measured F1/call
    tradeoff (831 TP / 20 FP / 2 candidate FN; 91 candidates arbitrated), but it did not meet zero false
    acceptance. Exact current-hard-safety execution reduced the result to 755 correct accepts while
    retaining all 20 incorrect accepts. Exact-canonical component arbitration remained a separate failure
    (66/75 correct accepted, 97/121 incorrect accepted; 40.49% precision). Verdict: **MORE ARBITER WORK
    REQUIRED**. No V10 production architecture, reviewer rerun, full-228 run, migration, production write,
    commit, or push was performed. See `docs/audits/cooking-mode-arbiter-v10a-analysis-2026-08-28.md`.

    **Frozen-candidate ingredient precision V10B experiment (2026-08-28; failed and audit-only):**
    V10B preserved the same 863 ingredient candidates and reproduced the 831 TP / 20 FP / 2 FN V10A
    disagreement-only result. The remaining 20 false accepts comprise nine 2/2 reviewer votes, ten 1/2
    votes, and one deterministic-only candidate, so automatic 2/2 acceptance cannot reach zero FP. A
    truth-blind source-risk extractor routed all 30 incorrect candidates plus 447/833 correct candidates;
    deterministic process-material rejection alone measured 829 TP / 19 FP / 4 FN. The bounded
    state-aware arbiter then measured 748 TP / 9 FP / 85 FN, rejected only 13/20 target false accepts,
    and rejected 47/82 locked historical adversarial cases. Transport was reliable: 68 primary+historical
    logical batches and four recipe-190 controls produced 72/72 successful Gateway calls with zero
    retries, parse/schema failures, or local rejections. The unresolved semantic boundary is passive
    carried-forward constituents versus rows actively targeted by continuing cooking/manipulation; the
    prompt used `VALID_CONTINUING_USE` on both sides of that boundary. The experiment also exposed a
    source-fact defect: decimal/fraction punctuation loss and unscoped instruction quantities generated
    nine invalid `QUANTITY_CONFLICT` false rejections. Verdict: **MORE INGREDIENT PRECISION WORK
    REQUIRED**. Repair row-scoped quantity extraction and define active-target/component-membership state
    before another arbiter experiment. Do not rerun reviewers, run the full corpus, activate production
    behavior, or begin prepared-component output modeling yet. See
    `docs/audits/cooking-mode-v10b-ingredient-precision-analysis-2026-08-28.md`.

    **Frozen-candidate active-target V10C experiment (2026-08-28; failed and audit-only):** V10C first
    reproduced the exact V10B 748 TP / 9 FP / 85 FN baseline, then repaired the audit-only quantity
    extractor at row scope. Raw decimal, ASCII fraction, Unicode fraction, adjacent Unicode mixed-number,
    mixed-number, and range syntax is preserved; current quantities bind only inside the candidate row's
    local mention clause. All nine V10B quantity-conflict false rejections became positive regressions
    (9/9 repaired, zero independent semantic rejections). Truth-blind state then distinguished
    `DIRECT_INGREDIENT`, `COMPONENT`, `BOTH`, `NEITHER`, and `AMBIGUOUS` targets; conservative audit-only
    component membership; and continuing manipulation, divided/reserved use, passive carry, possible
    consumption, and unknown lifecycle. The corrected bounded run used 392 frozen risk candidates plus
    all 82 historical cases. Its 67 logical batches and four recipe-190 controls completed as 71/71
    successful Gateway calls with zero retries, parse/schema failures, local rejections, or unrecovered
    transport failures. V10C rejected 18/20 V10A target false accepts and 5/7 false accepts that survived
    V10B, but finished at 669 TP / 2 FP / 164 FN, 99.70% precision, and 80.31% candidate recall; only 9/12
    historical `LOCKED_TRUTH` cases were rejected. The two remaining false accepts are the ratatouille salt
    and pepper rows under generic “taste and adjust seasoning.” Conversely, the arbiter rejected 116 valid
    candidates as passive constituents, showing that unnamed principal/category continuations remain
    under-specified. Verdict: **MORE INGREDIENT PRECISION WORK REQUIRED**. No production map, recipe,
    Firestore, route, reviewer, or full-corpus mutation occurred. See
    `docs/audits/cooking-mode-v10c-active-target-analysis-2026-08-28.md`.

    **V6–V10 repository checkpoint (2026-08-28; evidence only):** Durable audit evidence, frozen
    benchmarks, diagnostic runners, pure evaluation helpers, and regression tests are preserved in the
    repository. Failed hybrid-v9 activation was removed from the route, Queue/Discover callers,
    `lib/recipes.ts`, engine validation, and active production tests. Those production-path files match the
    approved committed state: deterministic-v5/hybrid-v5 creates new maps, persisted v4 remains compatible,
    and hybrid-v6 through hybrid-v10 fail closed as unsupported. V9/V10 helper modules retained for audit
    reproduction have no production route/runtime import. This checkpoint does not mutate or repair any
    persisted Cooking Mode map.

    **Frozen-candidate principal-target/generic-seasoning V10D experiment (2026-08-28; failed and
    audit-only):** V10D reproduced the exact V10C 669 TP / 2 FP / 164 FN baseline (18/20 target
    rejections, 9/9 quantity repairs), then investigated the two remaining semantic classes named in
    the V10C boundary. Source inspection of the ratatouille salt/pepper case showed V10C's two false
    accepts were themselves benchmark-consistent, not a labeling error: salt/pepper's sole `CORRECT`
    link is the instruction where they are first combined, and the later generic “taste and adjust
    seasoning” correctly does not re-trigger them even though the row itself reads “more to taste.”
    Every bare generic-seasoning instruction in the frozen population (only two exist) was checked;
    verdict **BENCHMARK REVIEW NOT REQUIRED**. V10D added a truth-blind principal-target extractor
    (source-evidence-gated: title match or two-plus actively-manipulated mentions), conservative
    category aliases, an active-object timeline, and a generic-seasoning-eligibility contract that
    requires a seasoning row have no earlier established use. An unguarded first pass over-accepted
    four new false positives via principal continuation — all four already had a pre-existing
    established component membership (e.g. pork chops laid over an established rice mixture before
    “cover and cook”) — so continuation eligibility was tightened to require zero prior component
    membership, which repaired all four with no new regressions. The corrected bounded run (392 risk
    candidates plus 82 historical, 71/71 successful Gateway calls across both passes, zero retries or
    failures) reached 642 TP / 0 FP / 191 FN, 100% precision, 77.07% candidate recall, and 20/20
    target-FP protection (better than V10C's 18/20), but historical `LOCKED_TRUTH` protection fell to
    4/12 (from V10C's 9/12) and candidate recall remained far below the 99.5% gate. The 164-FN
    taxonomy shows why: only 11 were `PRINCIPAL_TARGET_CONTINUATION` and 3 `DIVIDED_OR_RESERVED_USE`;
    the bulk (49 `COLLECTIVE_CONTINUATION`, 87 `OTHER`, 13 misclassified passive-carry) sit outside
    this phase's two named categories. Verdict: **MORE INGREDIENT PRECISION WORK REQUIRED**. No
    production map, recipe, Firestore, route, reviewer, or full-corpus mutation occurred. See
    `docs/audits/cooking-mode-v10d-principal-target-analysis-2026-08-28.md`.

    **V10E remaining-FN semantic taxonomy discovery (2026-08-28; read-only, no new experiment):**
    Reconstructed all 191 V10D false negatives (`finalErrors.falseRejects` joined against the V10A
    frozen-candidate evidence by `candidateId`, zero misses) and replaced the broad
    `COLLECTIVE_CONTINUATION`/`OTHER` buckets with a 10-class source-grounded taxonomy (plus two
    empty fallback classes). Every row classified; none required the `OTHER_SPECIFIC` or
    `SOURCE_PARSER_ADJUDICATION_EDGE` fallback. Dominant classes: `DISH_STATE_CONTINUATION` (58/191,
    30%, e.g. "Cover and cook on low for 6 hours" after a slow-cooker "load X, Y, Z" step),
    `PRONOUN_OR_DEICTIC_REFERENCE` (55/191, 29%, concentrated in 5 pronoun-heavy recipes), and
    `SERVING_OR_GARNISH_ACTION` (20/191, 10%). Key finding: 31/58 (53%) of the dominant class already
    carry non-empty V10C `componentMembership` at the moment V10D rejected them, and 14 componentKey
    labels (e.g. "sauce", "chicken skewer", "slaw", "spice mix") recur on **both** the FN population
    (should stay active) and the locked `historicalRegression` false-positive-risk population (should
    not) — so V10D's implemented "continuation requires zero prior component membership" gate
    over-corrected: component-membership *existence* is not the discriminator; component-membership
    *kind* (generic bulk/mixture tag vs. a truly isolated, separately-manipulated sub-component) is.
    Benchmark truth itself is consistent (an ingredient stays active through whole-dish continuation
    until isolated into a named sub-component or consumed) — the inconsistency is in V10D's detection
    heuristic, not the benchmark. Verdict **REMAINING_SEMANTIC_CLASS_ISOLATED**; recommended next
    subsystem is a per-recipe-instance active-object graph (not a broader collective-reference
    resolver, not a benchmark correction). Zero production/Firestore/map/mapping-code mutation; zero
    AI calls (fully deterministic/source-grounded). See
    `docs/audits/cooking-mode-v10e-remaining-fn-taxonomy-2026-08-28.md`.

    **V10F-Lite active-object rescue go/no-go (2026-08-28; small bounded experiment, audit-only):**
    Tested the smallest possible version of V10E's recommended active-object concept — not the full
    graph, a single narrow rule: an ingredient combined into a shared vessel by an earlier
    same-recipe instruction may be rescued at a later instruction that continues manipulating that
    object (a bare whole-dish verb, a collective/category word, or an unambiguous pronoun), unless
    the later instruction names a separately established sub-component (e.g. "the dressing") or is
    bare generic seasoning language. Against a deterministic 51-case challenge set (20 positives —
    10 `DISH_STATE_CONTINUATION` + 10 `PRONOUN_OR_DEICTIC_REFERENCE` from the V10E population; 11
    negative leakage cases; 20 locked V10A target false positives) drawn entirely from
    already-adjudicated evidence: 90.00% DISH_STATE_CONTINUATION recovery, 100.00%
    PRONOUN_OR_DEICTIC_REFERENCE recovery, 100% precision (0/31 false accepts across negative +
    locked-target-FP cases), all 20/20 target false positives stayed rejected. Verdict **GO — SIMPLE
    ACTIVE-OBJECT RESCUE WARRANTS FULL FROZEN VALIDATION**. The rule needed 6 flat, generalizable
    signal checks and 0 recipe/ingredient-specific exceptions (Phase 6 complexity check passed
    cleanly). Diagnostic-only: no production import, no runtime integration, no Firestore access, no
    AI calls, zero production/Firestore/map mutation. The only authorized next step is running this
    same unexpanded rule against the complete existing frozen candidate benchmark — not expanding the
    rule and not starting V10G. See §6,
    `docs/audits/cooking-mode-v10f-lite-active-object-go-no-go-2026-08-28.md`.

    **V10G full frozen-benchmark validation (2026-08-28; final, audit-only):** Ran the exact,
    byte-identical V10F-Lite rule (SHA-256 verified unchanged before/after) rescue-only against all
    863 frozen ingredient candidates, reconstructing the V10D baseline (642 TP / 0 FP / 191 FN,
    100% precision, 77.07% recall) directly from V10D's own recorded outcomes with no recomputation.
    Full-population result: 773 TP / 0 FP / 60 FN — 100% precision held, recall rose to 92.80% (+15.7
    points), 0 new false positives across all 30 frozen incorrect candidates (not just the 20 curated
    in the V10F-Lite challenge set), 20/20 target-FP protection, 9/9 quantity regressions still
    repaired, ratatouille generic-seasoning policy held. `DISH_STATE_CONTINUATION` recovered 96.55%
    (56/58, exceeding the 90% preferred bar) but `PRONOUN_OR_DEICTIC_REFERENCE` recovered only 83.64%
    (46/55) on the full population versus 100% on the 10-case challenge subset — the narrow
    challenge set did not generalize on this dominant class. Root cause (diagnosed, not fixed): the
    rule's establishing-instruction check requires an earlier instruction to literally name the
    ingredient's own key token, which fails when a recipe collapses several distinct ingredients
    under one generic collective word (e.g. an instruction says "spices" without naming cumin/basil/
    thyme/oregano individually) — a genuine limitation of literal-token matching, not a
    benchmark-labeling or reconstruction defect. Per the pre-committed gate (both dominant classes
    must clear 85%), verdict **FAIL — ACTIVE-OBJECT RESCUE DOES NOT GENERALIZE**; architecture
    recommendation **STOP ACTIVE-OBJECT DETERMINISTIC REFINEMENT — REASSESS AI-AT-INGESTION
    ARCHITECTURE**. The rule was not modified, expanded, or tuned to the full benchmark at any point
    (SHA-256 identical throughout). Zero production/Firestore/AI/mapping-code mutation. Production
    remains approved v4/v5. See §6,
    `docs/audits/cooking-mode-v10g-active-object-full-frozen-validation-2026-08-28.md`.

    **2026-08-29 pragmatic product-quality standard (current product decision):** Near-perfect
    mapping is no longer the required product gate. The practical automatic-mapping target is
    **precision ≥90% and recall ≥80%**, with precision weighted somewhat more heavily because a
    wrong ingredient displayed on a step is generally more confusing than an occasional omission.
    Isolated mapping errors are acceptable. Exhaustive candidate-level human review should not be
    required if a held-out automatic-union validation passes those thresholds with no systemic
    semantic failure. The earlier 100% precision / 99%+ recall / severity-specific targets remain
    aspirational diagnostics only and must not be reapplied as the shipping gate. Precision ≥90%
    with recall ≥70% but <80% can support only a **conditional** product-owner acceptance when the
    original visible defects improve and no systemic false-positive pattern appears; it is never an
    automatic approval. Both the first raw-union validation and the subsequent additive validation
    failed (see §6), so this policy change does not authorize runtime migration or automatic corpus
    rollout.

    **2026-08-28 mapping architecture reassessment (decision; no implementation):** The selected
    future architecture is **AI-at-ingestion with review**: two independent blind whole-recipe
    reviewers produce a high-recall candidate union; a narrow, versioned deterministic support layer
    attaches source/lifecycle/component/quantity risk evidence and may auto-accept only a separately
    frozen zero-FP subset; every disagreement, risk flag, component relation, or unsupported semantic
    class receives human review; and only an immutable, source-hash-bound approved map becomes
    canonical. Reviewer agreement is a routing signal, not truth: the frozen intersection still had
    9 FP, and the recomputed full-228 intersection had 19 FP. Broad deterministic vetoes remain
    prohibited because V9–V10D repeatedly removed correct relationships. V10G remains useful as
    safe-accept/review-prioritization evidence, not as authorization for another deterministic mapper
    subsystem; its 773-accept frontier is not yet a standalone deterministic router because the V10D
    baseline included bounded arbiter decisions. Existing-corpus remediation should use stricter
    complete human review, then an immutable-manifest/SHA-locked, zero-AI, zero-recomputation apply.
    Cooking Mode runtime remains 0-AI and production stays on approved v4/v5 until a separate
    implementation passes the final precision/recall gates. The only next task is **DESIGN
    REVIEW-ROUTING CONTRACT**. See
    `docs/audits/cooking-mode-mapping-architecture-reassessment-2026-08-28.md`.

    **2026-08-28 review-routing contract (defined; no implementation):** The normative V1 contract
    is `cooking-review-routing-v1`. Ingredient-step candidates use deterministic IDs bound to
    `recipe-content-v1:sha256:<mappingSourceHash>` revisions; reviewer A/B votes normalize to
    `ACCEPT`/`REJECT`/`UNPARSEABLE`/`MISSING`; human decisions are candidate-level append-only events;
    and approval is a separate map-level, immutable, exact-readback act. The only semantic
    `AUTO_ACCEPT` class is: both complete blind reviewers accept, the exact V1 truth-blind evidence
    extractor completes, and all nine finite V10B risk classes are absent. On the frozen 861-member
    reviewer union this resolves 382 TP / 0 FP (100% observed precision), leaving 479 review items
    across 34/36 recipes. Any disagreement, risk, unsupported class, missing reviewer, or evidence
    failure requires review/blocks approval. `AUTO_REJECT` is structural invalidity only; semantic
    uncertainty and V10G rejection never auto-reject. V10G remains review-priority/diagnostic evidence
    in V1 because its 773-accept combined frontier includes V10D AI-arbiter decisions; prepared
    components are deferred to a separate contract. Same-revision retries are idempotent, approved
    maps never mutate in place, and a parser/source-array change creates a new revision. This contract
    does not authorize activation: the frozen reviewer union still misses 35/868 truth relationships,
    so the complete recall/severity and map-completeness gates remain mandatory. Next implementation
    task: contract types, deterministic identity helpers, frozen evidence adapter, and pure router
    tests only—no Firestore, AI, UI, runtime integration, or activation. See
    `docs/architecture/cooking-mode-review-routing-contract.md` and
    `docs/audits/cooking-mode-review-routing-contract-analysis-2026-08-28.md`.

    **2026-08-28 review-routing core implementation (production domain code; not activated):**
    The canonical V1 TypeScript contracts now live in `types/cookingModeMapping.ts`. Pure,
    provider-neutral modules implement exact source/revision and `mc1:` candidate identity plus
    structural validation (`lib/cookingModeMappingIdentity.ts`), the frozen V10B-facts-to-nine-risk
    adapter (`lib/cookingModeMappingEvidence.ts`), and the three-state precedence table plus canonical
    serialization (`lib/cookingModeMappingRouter.ts`). `computeMappingRecipeRevision` reuses the
    existing exact `JSON.stringify({ ingredients, instructions })` SHA-256 source identity and returns
    `${parserVersion}:sha256:${mappingSourceHash}`; `computeMappingCandidateId` hashes the fixed V1
    identity tuple. The production router reproduces the frozen selected 382 `AUTO_ACCEPT` / 479
    `REVIEW_REQUIRED` result and reserves `AUTO_REJECT` for structural invalidity. V10G evidence/tags
    remain non-authoritative. This slice adds no reviewer execution, AI call, Firestore path/read/write,
    persistence, review UI, approved-map storage, Cooking Mode runtime integration, migration, or
    activation. Those remain separate backlog work.

    **2026-08-28 blind review execution and proposal orchestration (production-capable,
    in-memory, not activated):** Reviewer contract `cooking-mapping-reviewer-v1` and prompt
    `cooking-mapping-reviewer-prompt-v1` now define a flat strict response containing exact
    contract/prompt/revision values, whole-grid coverage counts, and a bounded array of accepted
    `{ingredientRowIndex, stepIndex}` relationships. `lib/cookingModeMappingReviewer.ts` sends two
    concurrent blind calls through the existing `lib/ai.ts` `generateAIObject` Gateway helper and
    current `AI_MODEL`; both receive the same copied `MappingRevisionSource`, system prompt, user
    prompt, and schema, while slot identity exists only in safe feature/provenance metadata. Neither
    receives the other's output. Exact duplicate relationships normalize before a fixed-order
    SHA-256 output hash. Invalid JSON/schema, revision, coverage, header, or index output is
    `UNPARSEABLE`; timeout/unavailability is `MISSING`. Omission becomes `REJECT` only for a complete
    valid whole-grid result.

    Each slot has at most two attempts for retry-eligible execution, timeout, schema, parse, or
    missing-coverage failure. A confirmed `AIContentFilteredError` is terminal for that slot:
    the existing attempt structure records `NO_RESULT`, failure `AI_EXECUTION_FAILURE`, bounded
    diagnostic `CONTENT_FILTERED`, and a null output hash. Earlier failed-attempt relationships,
    coverage and output hashes are cleared; attempt history is retained. The other already-started
    blind reviewer finishes independently, with no substitution, extra reviewer or partial consensus.
    Either incomplete reviewer remains approval-blocking. This changes neither failure enums nor
    schema versions, revision-bound identity, persistence paths or approved/promoted maps.
    Attempt histories remain in-memory execution results (`diagnosticCode: string | null`);
    existing Firestore headers store proposal readiness and candidates store reviewer vote summaries,
    not full attempt histories. Every attempt has distinct run/attempt IDs, timing, parse status, output hash when
    available, and a bounded diagnostic code. The central call disables hidden AI SDK retries so
    every model attempt has visible orchestration provenance, and the input is bounded to 200 ingredient
    rows, 150 steps, and 4,000 characters per line. A valid empty semantic result is not retried. Retry
    exhaustion never falls back to one reviewer. `lib/cookingModeMappingOrchestrator.ts` owns the
    execution-to-build handoff, while `lib/cookingModeMappingProposal.ts` remains AI-free and
    separates AI execution from the deterministic proposal build: it deduplicates the A/B union,
    computes existing `mc1` candidate IDs and source snapshots, ports the frozen V10B source-risk facts through the
    existing V1 evidence adapter, validates structure, and invokes the unchanged router. Evidence
    failure, either incomplete reviewer, any review-required candidate, structural invalidity, or
    source-identity mismatch sets `approvalBlocked`; no failure is interpreted as no risk or semantic
    rejection. `reviewCompleteWithoutHuman` is diagnostic readiness only and creates no approved map.

    Logical proposal identity is the normative `mp1:` SHA-256 of
    `['mapping-proposal', 1, recipeId, recipeRevision, reviewerContractVersion,
    evidenceContractVersion, routingContractVersion]`. It excludes timestamps and attempt metadata,
    so retries cannot duplicate logical proposals or candidates. `generateMappingProposal` detects a
    caller-side source/revision change across execution and fails closed at proposal readiness. This
    slice adds no route, Firestore read/write/path, persistence, recipe-publish/edit trigger, review
    UI, approved-map creation, Cooking Mode change, corpus run, migration, or activation. Live reviewer
    behavior and the complete recall/activation gates remain unverified; tests use mocked AI only.

    **Prompt 3 Cooking Mode consumption:** runtime precedence is the effective recipe content
    (`meta.overrides.content || recipe.content`) → parse the exact displayed ingredients and
    instructions → synchronously build the conservative deterministic mapping → compute the
    canonical source hash and validate any persisted map's schema, parser version, supported engine,
    exact source hash, and complete structure → use the persisted deterministic/hybrid map only when
    every check passes; otherwise keep the deterministic mapping. A persisted map is never displayed
    before asynchronous hashing completes, and stale async results are source/object guarded. Missing,
    stale, unsupported, or malformed maps fail closed as a whole without technical fallback UI.
    Cooking Mode performs no mapping API/AI request and no mapping write.

    **2026-08-25 mapping remediation:** The production-audit deterministic/AI/validator failures are
    fixed in deterministic-v2/hybrid-v2/prompt-v2 and locked by corpus-derived final-map regressions.
    A bounded read-only 27-recipe live validation reviewed 59 accepted relationships across two final
    passes: 59 correct, 0 ambiguous, 0 incorrect; the prior stability subset improved from 10/20 to
    1/20 material differences (safe omission versus a correct association). This authorizes a fresh
    full production dry run only. It does not authorize backfill. See
    `docs/audits/cooking-step-mapping-remediation-validation-2026-08-25.md`.

    **2026-08-26 deterministic-v3 active-use remediation:** All nine deterministic-v2 false-positive
    recipes were reproduced from the semantic evidence and fixed or safely unresolved. A read-only
    deterministic-v3 audit covered all 236 shared recipes (187 source-eligible, 49 source/parser
    exclusions), and an expanded 80-recipe review classified 544 references as safe mappings, 242
    fully unmapped instructions as safe omissions, and 0 recipes with a confirmed false positive.
    A bounded read-only 25-recipe prompt-v2 compatibility run reviewed all 22 accepted additions as
    correct (0 ambiguous, 0 incorrect); its 20-recipe repeat was 20 `EXACT_STABLE` with zero unsafe
    disagreement. Prompt v2, `openai/gpt-5.6-luna`, and temperature 0 are unchanged. This passes the
    gate for a completely fresh full production hybrid-v3 dry run only; it does not authorize either
    historical manifest or any backfill. See
    `docs/audits/cooking-step-mapping-v3-remediation-validation-2026-08-26.md`.

    **2026-08-26 deterministic-v4 precision remediation:** The subsequent fresh full hybrid-v3 audit
    found five deterministic false positives in four recipes: Mexican Oaxacan Bowl, Creamy Kale
    Pasta, Schmancy Hot Smoked Salmon (two independent failures), and Chili Lime Fish. The v3
    manifest is therefore historical evidence and is not apply-authorized. Deterministic-v4 fixes
    consumed-row reuse, unlisted/fresh-process material borrowing, contextual use, and purpose/form/
    garnish leakage. A new read-only deterministic pass covered all 236 shared recipes and an
    exhaustive review adjudicated every one of the 187 source-eligible recipes and all 1,040 mapped
    references: 1,040 safe, 0 false positives; all 518 unmapped instructions were safe omissions. A
    bounded 25-recipe prompt-v2 compatibility run reviewed 28/28 accepted additions as correct (0
    ambiguous, 0 incorrect), with 19/20 exact stability, one safe-omission difference, and zero unsafe
    material differences. Prompt v2, `openai/gpt-5.6-luna`, temperature 0, and validator semantics are
    unchanged. This authorizes only a separate completely fresh full production hybrid-v4 dry run; it
    does not authorize backfill. See
    `docs/audits/cooking-step-mapping-v4-remediation-validation-2026-08-26.md` and
    `docs/audits/cooking-step-mapping-deterministic-v4-review-2026-08-26.json`.

    **2026-08-26 immutable-manifest production backfill:** The apply workflow accepted only
    `docs/audits/cooking-step-mapping-dryrun-v4-2026-08-26.json` at exact SHA-256
    `b07208384369183e70782f2e017fcea141d9436d43d7ea523133c72cd6435a88`. A complete live dry run
    classified all 187 READY rows as READY_TO_WRITE with zero skips or unexpected errors. One
    update-time-preconditioned Firestore batch then committed 187 field-only
    `cookingStepIngredientMap` updates. Full readback proved 187/187 exact manifest candidates,
    source-hash matches, and validator passes; raw document comparison excluding only the map found
    zero other field differences, and all 49 EXCLUDED recipes were unchanged. A separate post-apply
    dry run produced zero write candidates and 187 `MAP_ALREADY_PRESENT` skips. The apply made zero
    AI calls, invoked neither deterministic nor hybrid mapping generation, and made zero candidate
    substitutions. See `docs/audits/cooking-step-mapping-v4-apply-2026-08-26.md`.

    **2026-08-26 recovered-recipe deterministic-v5 remediation:** The recovered-41 hybrid-v4 audit
    exposed seven deterministic false positives and one repeated AI relationship: consumed/wrong-group
    salt, chile, garlic, and onion rows; fresh egg-boiling water; a finished-dish `chili` collision;
    truncated mixed-number usage; and AI reuse of consumed vinaigrette salt. V5 centralizes exact-row
    availability across deterministic and AI validation without recipe-ID exceptions. A fresh live
    read-only pass reviewed all 41 repaired recipes, all 295 deterministic references, and all 111
    fully unmapped instructions: 295 safe mappings, 111 safe omissions, 0 false positives, and 0
    invalid candidates. All 187 persisted v4 maps retained matching hashes, structural validity, and
    runtime selection with zero fallbacks. A fixed 26-recipe bounded prompt-v2 run reviewed all 25
    accepted primary/repeat relationships as correct (0 ambiguous/incorrect); stability was 23 exact,
    3 safe-omission differences, and 0 unsafe differences. Prompt v2, model, and temperature remain
    unchanged. Recipe/map/Firestore writes were zero. This passes remediation and authorizes only a
    completely fresh 41-recipe hybrid-v5 audit; it does not authorize apply. See
    `docs/audits/recovered-recipes-mapping-v5-remediation-validation-2026-08-26.md` and
    `docs/audits/recovered-recipes-mapping-v5-semantic-review-2026-08-26.json`.

    **2026-08-26 recovered-v5 immutable-manifest production apply:** The recovered-specific writer
    accepted only `docs/audits/recovered-recipes-mapping-v5-dryrun-2026-08-26.json` at SHA-256
    `5d4ddaa10c788f9192ae74a5887859bc2847496706461b655752d86e62741170`. Its complete production
    dry run evaluated 41 READY rows as 41 READY_TO_WRITE with zero skips/errors. One update-time-
    preconditioned Firestore batch committed 41 field-only `cookingStepIngredientMap` updates using
    the exact manifest candidates. Readback proved 41/41 exact candidate matches, source hashes, and
    validator passes with zero raw non-map differences. The original 187 v4-map documents and eight
    unresolved documents were unchanged; the unresolved eight remain map-free. A separate dry run
    then returned zero write candidates and 41 `MAP_ALREADY_PRESENT` skips. AI calls, deterministic/
    hybrid mapping generations, and candidate substitutions were all zero. Production now has 228
    mapped and eight unmapped recipes, with reviewed v4 and v5 maps intentionally coexisting. See
    `docs/audits/recovered-recipes-mapping-v5-apply-2026-08-26.md`.

    Personal content overrides are mapped from their effective parsed source. A changed ingredient,
    instruction, or ordering normally invalidates the shared stored map and uses the deterministic
    fallback; a canonically source-equivalent override may safely retain it. Override-specific maps
    are not persisted. Validated persisted prepared components render as subordinate, non-checkable
    `Prepared: …` context and never enter All Ingredients. `remaining` and explicit partial
    `quantityText` usage render as subtle qualifiers without changing raw ingredient text or doing
    quantity arithmetic. Ingredient check state is keyed by original ingredient index, so duplicate
    identical rows remain distinct while the step and All Ingredients views share state.
26. **Cooking Mode mapping generation on ingestion (Implementation 6, 2026-08-29)** —
    `generateAndPersistCookingModeMappingProposal` (`lib/cookingModeMappingIngestion.ts`) is the
    single production entry point from a finalized recipe source to a persisted mapping proposal
    under item 25's proposal/candidate persistence layer. It has no "new recipe vs. edited recipe"
    branch: `recipeRevision` (parser version + SHA-256 of the parsed ingredient/instruction arrays,
    architecture-contract §3) is recomputed from the recipe's *current* `content` every call, so an
    unchanged revision (including a metadata-only "edit," and any exact resubmission) deterministically
    reproduces the same `proposalId` and is durably reused — zero AI calls, `outcome: 'REUSED_EXISTING'`
    — while a changed revision always generates fresh, `outcome: 'GENERATED'`, and never touches the
    prior revision's proposal/candidates/approved map (both remain immutable historical evidence).
    `outcome: 'BLOCKED'` means the proposal generated but has a *non-review* blocking reason (a
    reviewer slot failed, deterministic evidence was unavailable, a structural/source problem) —
    deliberately distinct from the routine "some candidates need human review" case, which is a
    successful `'GENERATED'` outcome that simply needs review next (the same `nonReviewBlockers`
    filter `lib/cookingModeMappingReviewQueue.ts` and `lib/cookingModeMappingStatus.ts` already use).
    `outcome: 'FAILED'` (recipe not found, an exception, an unreconciled persistence readback) never
    throws — every failure mode is reported in the return value. This function never writes
    `cookingModeMappingPointer/current`; that pointer only moves via explicit map approval
    (`app/api/mapping-review/[recipeId]/approve/route.ts`), so an edit can never silently repoint an
    already-approved recipe to an unreviewed proposal — a stale approved pointer simply reads as
    `STALE` (§3) until the new revision is separately reviewed and approved.

    Wired behind the trusted `POST /api/mapping/generate` route (admin-only, `verifyAdminToken`) and
    called from all three successful creation sites (Queue publish, Discover generate-and-save, Discover
    plan-suggestion save) via `triggerCookingModeMappingGeneration` (`lib/recipes.ts`) — a
    never-throwing, `AbortSignal.timeout`-bounded client helper mirroring item 15's
    `computeAndStoreNutrition` exactly, run concurrently with it via `Promise.allSettled` so neither
    blocks the other or delays the recipe's own already-completed save. See §3
    `mappingProposals`, §6, and §7 Feature Backlog for the full picture, including the current
    absence of any production recipe-edit UI that would exercise the edit branch of this wiring.

    `getMappingStatusForRecipe` (`lib/cookingModeMappingStatus.ts`) adds a single-recipe read
    (`NO_PROPOSAL | NEEDS_REVIEW | IN_PROGRESS | READY_FOR_FINAL_REVIEW | APPROVED | STALE | BLOCKED`)
    for tests/observability, reusing the existing `loadMappingReviewRecipe` join and the exact
    `MappingReviewQueueStatus` vocabulary the `/mapping-review` queue already renders — not a second
    lifecycle model.
27. **Ingredient-aware recommendation scoring engine (Prompt 1 of 4, 2026-12-02)** —
    `lib/recipeIngredientOverlap.ts` is the pure, synchronous, Firebase-free, AI-free engine that
    Discover uses to score weekly plan candidates in the browser.
    **Approved architecture:** weekly plan + full available collection (effective content) →
    deterministic ingredient extraction/matching → weighted candidate ranking → AI culinary
    evaluation → explainable recommendations. Deterministic code owns factual ingredient matching;
    AI owns culinary compatibility, variety and recommendation judgment.
    `buildRecipeIngredientProfile({recipeId,title,content})` reads only `parseRecipeContent`'s
    ingredient span and runs each line through `prepareGroceryItem({rejectContentArtifacts:true})`.
    The prepared `normalizedName` is the default recommendation identity. Prompt 4A uses the
    prepared unit and a bounded source-line pattern to preserve explicitly canned tomato forms
    in recommendation identities and displayed names. Plain, diced, crushed and whole products
    keep their respective identities, including recognized whole peeled and fire-roasted forms.
    Equivalent can counts, optional “of,” and a single recognized parenthesized measurement
    deduplicate per recipe. Confirmed canned tomato products use `Canned & Jarred` (weight 1).
    Fresh tomatoes retain their Produce priority (weight 3). The parser, category rules and
    persisted grocery keys continue to use the existing grocery contract. Excluded:
    subheaders, URLs, empty lines and identities, instructions/description text, `low`-confidence
    lines, and measurement-only lines such as `2 cups`. Identities are deduplicated per recipe,
    first occurrence wins, and nothing is inferred from titles.
    **Prompt 4B (December 2, 2026; release verification December 3):** the recommendation-only
    projection recognizes verified garlic, fresh basil/cilantro, whole-egg, Parmesan, explicit
    vegetable/meat preparation, green-onion/scallion and whole-source lemon/lime equivalence.
    Explicit cans extend to chickpeas, black beans and coconut milk; measured package/button
    mushrooms, block/sharp cheddar and bag/frozen corn are quantity-only whitelist pairs.
    Product/cut/bone/skin/fat and fresh/frozen/dried/preserved distinctions remain protected;
    leading percentages/ground-meat ratios are retained from source. Contradictory explicit storage
    forms abstain, and compounds/alternatives do not gain unsupported aliases. Unknown forms keep
    conservative identities. Equivalent categories/weights are consistent before deduplication,
    while accurate first-occurrence display wording survives. Shared grocery preparation and
    persistence identities are unchanged. Policy version advances to `ingredient-overlap-v3`
    through the existing context key; API schema stays 2, shortlist stays 30+10.
    UI terminology is “unmatched ingredients,” not purchase requirements; the section note
    explicitly mentions preparation/packaging uncertainty and excludes pantry-stock claims.
    Historical recall is 100%; new frozen author-created holdout recall is 89.7%, with zero
    definitive FP/protected failures. Shared grocery output is unchanged across 3,834 historical
    rows. Prompt 4B.1 cleared the local release gates: production build, 2,314 passing tests with
    one intentional skip, and Discover browser checks at 390 px and 1440 px.
    Full rules, evidence and deferred operational scope: `docs/ingredient-aware-recommendations.md`
    §14 and `audits/recipe-recommendations/INGREDIENT_NORMALIZATION_REMEDIATION_2026-12-02.md`.
    **Prompt 4D.3 (December 3, 2026):** `ingredient-overlap-v5` recognizes complete verified
    pork shoulder cutting clauses and Persian cucumber preparation clauses in recommendations.
    Product modifiers, varieties, purchase forms and explicit alternatives remain distinct.
    Two actual boneless pork shoulder recipes enter the owner plan's priority pool at ranks 1
    and 2. The cucumber bowl moves from 1 to 3 with its existing supporting evidence. As a plan
    itself, the bowl gains Persian cucumber evidence with Tzatziki Chickpea Salad. The original
    pork plan's cucumber line still explicitly permits unspecified sliced cucumbers.
    API schema 2, v4 weighting and priority-first ranking, the 30+10 shortlist and local browsing
    behavior continue. Historical recall is 100%, holdout-v2 recall is 89.7%, definitive false
    positives and protected failures are zero, and shared grocery output is identical across
    3,834 rows. See `docs/ingredient-aware-recommendations.md` §18 and the
    [4D.3 replay](audits/recipe-recommendations/PRIORITY_INGREDIENT_NORMALIZATION_2026-12-03.md).
    **Prompt 4E.1 validation and Prompt 4F closure (December 3, 2026).** The product owner
    conditionally accepted `ingredient-overlap-v5` at application revision
    `1d12d0fcb95c1285f20702d54e2add96476b8098`. In the 288-recipe owner replay, two exact
    boneless pork shoulder matches rose from 94 and 222 to 1 and 2 and joined the AI shortlist.
    The cucumber bowl remained eligible at rank 3 with five supporting matches. Show more matches
    uses the full effective catalog ranking in batches of up to three with zero additional AI
    or Firestore requests. Retain weights 3/1/0, priority-first ranking, schema 2, the 30+10 shortlist,
    exact IDs, the ten-context owner-scoped LRU, same-week Retry, accessible status announcements
    and explicit-only AI generation. Deterministic comparison supplies factual ingredient evidence.
    AI supplies culinary suggestions and reasons. Current collection availability, actual live AI
    output and current owner experience remain unverified. See the
    [final user validation](audits/recipe-recommendations/FINAL_USER_VALIDATION_2026-12-03.md)
    and [acceptance record](docs/ingredient-aware-recommendations.md#19-product-owner-conditional-acceptance-and-initiative-closure).

    **Weights:**
    - **0:** an exact normalized identity in the 10-item staple list (salt, kosher salt, sea salt,
      black pepper, ground black pepper, olive oil, extra virgin olive oil, vegetable oil, canola
      oil, water). Independent of Usually On Hand and the retired Staples category.
    - **3 (priority):** Produce, Meat & Seafood, Dairy & Eggs, Bakery & Bread, unless a supporting
      rule demotes the identity. A perishability proxy, not an expiration date.
    - **1 (supporting):** everything else, plus perishable-category identities matched by the
      Prompt 4D.1 supporting rules: garlic, onions/shallots (not green/spring onions),
      ginger/potato/yam, lemon/lime, butter, broth/stock, anchovies, shelf-stable bread products,
      ground spices and frozen/dried/powdered/canned forms. Nothing is promoted.

    **Prompt 4D.1 (December 3, 2026) — meaningful ingredient reuse.** Product-owner feedback showed
    seasoning-heavy matches outranking fresh reuse. Policy `ingredient-overlap-v4` adds the
    supporting rules above (`SUPPORTING_INGREDIENT_RULES`, 650 catalog weights 3→1, none promoted)
    and ranks by **distinct priority-match count first** (`priorityIngredientCount`). The 30+10
    shortlist is unchanged and runs over that order. A strict priority-only shortlist was
    evaluated and rejected because it starved the AI of options. The route derives
    priority/supporting counts as `(score − count) / 2` for prompt evidence only. It instructs the
    model to prefer meaningful perishable reuse, to treat candidates with priority matches as the
    primary pool when at least three exist, and to avoid overstating seasoning matches. Schema
    stays version 2. Discover shows priority matches first and other shared ingredients in a
    disclosure, or “No priority ingredient matches.” Evidence:
    `docs/ingredient-aware-recommendations.md` §16 and
    `audits/recipe-recommendations/MEANINGFUL_INGREDIENT_REUSE_REMEDIATION_2026-12-03.md`.

    `rankRecipesByIngredientOverlap(planned, candidates)`:
    - plan set = union of positive-weight planned identities (counted once)
    - excludes planned IDs; for duplicate candidate IDs, the first occurrence wins
    - `weightedOverlapScore = Σ candidate weights of unique shared identities`
    - `weightedCoverage = score / Σ positive candidate weights`, or 0 when that sum is 0
    - `sharedIngredientCount` = number of unique shared identities; staples never contribute
    - zero-overlap candidates are retained, with no truncation
    - accepted v5 order (introduced in v4): distinct priority-match count desc, score desc, coverage desc, count desc,
      `recipeId` ascending by code unit
    - inputs are never mutated

    **Overlap is not availability:** the engine does not compute remaining quantities, package
    use, cost savings, pantry availability, expiration, nutrition or culinary fit. Matching is
    exact-identity only: no fuzzy or substring matching, substitution or AI identity. Conservative
    false negatives are preferred (see §6).

    **Recommendation integration (Prompt 2 of 4).** Discover memoizes profiles from the available
    catalog and owner-scoped metadata. Personal content, title and cuisine use the existing truthy
    fallback to the shared value. Category uses the nullish personal override before normalization
    by recipe ID. In Existing and Both modes the entire collection is ranked before taking the
    top 30 plus up to 10 additional variety choices. Each variety choice prioritizes newly
    represented cuisines and categories, updated after each choice, with overlap rank breaking
    ties. The selected candidates are emitted in overlap order, including eligible zero scores.
    New mode sends planned evidence and the bounded title index. Existing mode with no eligible
    candidates completes locally with an empty result.

    The version 2 contract sends bounded normalized names, full counts and scores, and exact recipe
    IDs. Browser-side UTF-8 sizing reduces optional evidence within 256,000 bytes. The authenticated
    server treats evidence as untrusted data and makes one centralized generation call when ideas are
    requested. The model weighs culinary fit and variety and uses FlavorGraph seeded by planned
    ingredient names. The route checks candidate membership and deduplicates new titles against
    submitted titles, the plan and candidates. Discover additionally checks all available shared
    and effective titles and retains the full deterministic result for each selected exact ID.
    The complete contract and presentation rules are in `docs/ingredient-aware-recommendations.md`.

    The in-memory key includes owner, week, mode, planned effective content and metadata, the
    shortlist and its complete overlap evidence, the relevant title index, policy version and
    centralized model/cache identity. The accepted policy `ingredient-overlap-v5` also versions
    the existing server generation call. The API schema stays at version 2.
    Exact cache hits update recency. An owner change or sign-out clears the cache. A single
    selected-week listener watches `users/{uid}/pantry/root/weekPlans/{weekID}`. Additions and
    removals change the recommendation context. On failure, **Retry** replaces the listener for
    that owner and week. Discover ignores retired listener callbacks and aborts or ignores retired
    suggestion requests. One polite status region announces weekly plan recovery and suggestion
    progress and outcomes. A valid plan, recipe catalog and metadata must load before the button
    can request suggestions.

    **Recommendation presentation (Prompt 3 of 4).** Discover renders the complete local
    overlap below each existing `RecipeCard` using `PlanSuggestionIngredientEvidence`.
    Shared names and counts come from the deterministic result. The first six names are visible,
    with every other shared name and every unmatched ingredient available in keyboard-operable
    disclosures. The internal additional ingredients are candidate identities without an identified
    plan match; Prompt 4B uses uncertainty-aware unmatched wording.
    The section disclaimer explains that preparation and packaging differences can affect
    matches. The comparison excludes common staples and gives no information about pantry stock. Dedicated states
    distinguish zero overlap, unavailable candidate evidence, and unavailable plan evidence.
    The plan-unavailable state takes precedence. A single note explains partial plan evidence.
    The section uses the existing Warm Pantry styles and one-, two-, and three-column grid.

    Model reasons appear under “AI suggestion,” separate from the deterministic evidence.
    New ideas and generated drafts show unverified-overlap labels. Weighted scores, coverage,
    ranks and identities stay internal because they are ranking inputs. The presentation
    consumes the existing cached exact-ID results without additional AI or Firestore access.
    Recipe actions and publication use their established flows.

    **Show more matches (Prompt 4D.2, December 3, 2026).** Existing and Both modes reveal up to
    three more recipes at a time from the full local priority-first ranking, including matches outside the
    AI shortlist. Each match requires a verified positive-weight shared ingredient. Supporting-only
    matches qualify. Exclude planned, displayed AI, missing and duplicate recipe IDs. Resolve
    visible cards and evidence from the current effective catalog. Reveal counts reset with owner,
    week, mode or canonical plan context and whenever evidence becomes unavailable. Regeneration
    updates the AI exclusion list in the current context. Browsing uses zero additional AI or
    database calls. The deterministic section is attributed to ingredient reuse and has distinct
    empty and exhausted states. See `docs/ingredient-aware-recommendations.md` §17 and the
    [validation report](audits/recipe-recommendations/SHOW_MORE_MATCHES_VALIDATION_2026-12-03.md).

28. **R08 single-recipe Cooking Mode (released).** The shell provider holds one signed-in
    session per tab. Only `sessionStorage["mea-cooking-session-v1"]` holds recovery data. Store
    version, opaque session ID, UID, recipe document ID, canonical parsed-source SHA-256, step
    and unique original ingredient indices, text size, timers and update time. Check identity,
    effective content, bounds and header exclusions before Resume. Loading or failed reads retain
    progress for retry. Changed content requires explicit discard or restart. Hide retains progress.
    Confirmed End, replacement or finish clears the prior session. Sign-out or owner change retires it.
    No midnight expiry, automatic resume, remote session, or tab synchronization. Duplication can
    copy browser storage. Guests cook in memory without logging. Blocked storage loses recovery
    on reload. Without hashing, a new standalone cook lasts only until close.

    Original parsed amounts stay independent of the detail preview. Step Ask AI reuses the authenticated
    recipe assistant with a visible step number and count in the user turn. Only an explicit send or
    retry makes a request. All existing recipe, message and UTF-8 body limits include context. No
    automatic notes or action, model-based mapping, or conversation persistence. Finish opens review.
    Only explicit Mark cooked with positive finite servings calls `logCookEvent`, using the viewer's
    effective macros, role and local occurrence date. Retry uses the same occurrence in the live
    session. Finish without saving makes no plan or nutrition change. No automatic retry on reload.

29. **R09–R09D Serve together (released).** Choose two distinct accessible recipes
    with instructions. Resolve local Serve at to a future instant, reject skipped times and keep the
    chosen day and instant. Show the serving date, compact local times, day changes, Past markers,
    offsets where the clock repeats or changes, and full accessible timestamps. Work backward per dish,
    ordering ties by slot and step. Group missing estimates by dish before waiting steps and timed steps.
    Waiting steps already have a duration and depend on a later blank in their own dish. Setup keeps fields
    in place while editing, updates starts immediately, and retains edits by recipe and step across dish
    changes. The active schedule shows the same groups with read-only durations.

    Only a clearly timed single action produces an instruction estimate. Ranges, cadence, repetitions,
    conditional durations, per-side durations and untimed work around a timed action remain unknown.
    Manual inputs accept 0–180 whole minutes. Blank inputs permit a partial schedule. Check overlapping
    tasks and equipment yourself. A ten-minute delay adds 600,000 ms to the target and leaves progress,
    running deadlines and paused timers intact. Tap-to-start timer suggestions use their existing parser.

    The same tab key accepts v1 or v2. A v2 record holds session ID, owner UID, active slot, serve
    instant, text size, update time and exactly two dishes. Each holds document ID, parsed source
    hash, step, checklist indices, absolute or paused timers, minutes and origins, occurrence instant
    or null, and a saved flag. Validate both effective documents and overrides before Resume.
    Limits per dish are 500 steps, 1,000 checklist positions and 64 timers. No automatic midnight
    expiry. Same-tab recovery excludes recipes, notes, assistant content and reviewed serving inputs.
    Guests and unverifiable new pairs last until close. Ask AI and explicit private note append
    use the displayed dish. No assistant scheduling or mapping request.

    Mark cooked submits selected dishes sequentially. Each uses the existing logCookEvent transaction
    with its own role, viewer nutrition, positive finite servings and original confirmation instant.
    Preserve local Monday plans, existing placements, recipe/day deduplication, legacy checks,
    existing servings and server timestamps. Each dish has a separate outcome. Lock known successes and
    offer Retry unsaved dish when the only selected unresolved dish already has an attempt or recovery
    record. A previously omitted dish uses Mark cooked. Done is available once both saves are confirmed.
    An occurrence without acknowledgement after reopening shows its original timestamp and requires
    review and re-entry of servings. Ending stops timers and leaves submitted writes in flight.
    No new route, database schema, history writer, independent log, finish note or API contract.

30. **R13 History freshness, cooking usability and editor labels (released December 22, 2026).** R13 changes no route, collection, rule, index, dependency or persisted type.
    - *History freshness (R10-05).* `AppDataProvider` reads `weekPlans` once per auth session. Plan
      already called `refetchCookingHistory` after its own writes. Recipe detail now calls it after an
      acknowledged `logCookEvent`: single-recipe `markCooked` and each Serve together dish in
      `saveDish`, including a retry or a duplicate acknowledgement. A failed or unconfirmed save
      throws first and never refreshes. A partial session therefore shows only dishes the server
      confirmed. The refresh is not awaited and its failure is published by the provider; it never turns a
      saved cook into a failed one. The existing session and request guards still discard a refresh
      started under a retired account. A save already dispatched cannot be recalled and persists for
      its owner only. Deterministic cook IDs keep repeats and retries from creating second entries.
    - *Countdowns (R10-06).* Every timer renders in a `.cook-timers` tray between the step scroller and
      the footer, so long titles and enlarged text cannot push a deadline off screen. Each row keeps its
      full group name (`Dish N · title · label`), a clamped visible name, dish title and clock, plus
      Pause or Resume and Cancel or Dismiss. The tray caps at the smaller of 38% of the viewport height
      and 18rem and scrolls internally, in two columns from 600px. No timer feature, alarm or
      background execution changed. Countdowns still carry no live-region announcement.
    - *Finish and recovery sheets (R10-07).* In Dinner’s ready, `.cook-sheet-body` scrolls and
      `.cook-actions` stays pinned. At heights of 420px or less the whole sheet scrolls and the action row
      sticks to its bottom edge. Serve together
      states one outcome once an attempt settles: both saved, one of two saved, or nothing saved. It is not
      shown while saving. Each dish error and the single-dish error are tied to the servings field and
      the retry action by `aria-describedby`. Focus returns to the retry or Done action after an attempt.
      Retry still submits only unsaved dishes. Close, resume and ownership checks are unchanged.
    - *Private editor labels (R10-08).* Every `RecipeEditModal` field has a native `label for` bound
      through `useId`, so two instances never share IDs. Personal fields are described by the personal
      scope line, and the shared default servings field by its own help text. A non-positive servings entry
      shows a message tied to the field. Saving still ignores it. `RecipeDraftFields` is unchanged.
    - *Verification.* Nine real-emulator tests (`tests/historyFreshnessPersistence.test.tsx`) cover single
      and Serve together completion, failure, partial save, retry, Undo, duplicate clicks, account
      isolation and a late dispatched save, with independent server readback. Connected Chromium and
      Firefox runs against a disposable emulator checked detail to Cook to History, Serve together, partial
      save, retry and History, long-title timers and the private editor at 320, 390, 768, 840, 841 and 1440
      CSS pixels, two short landscape sizes and 200% root text. These are desktop engines at CSS widths, not
      a physical device or a phone engine. At 568x320 with four timers the tray shows one row at a time and
      scrolls; every timer stays reachable and the step controls stay on screen.

31. **R14 final design and usability refinements (released December 22, 2026).** R14 changes no route, collection, rule, index, dependency or persisted type, and no Nutrition account handling, logging, calculation or goal behavior (Nutrition edits are presentational only).
    - *Chart containment (R10-09).* `.recharts-wrapper` is `max-width:100%; overflow:hidden`, and
      `.recharts-responsive-container` has `min-width:0`. A tooltip wrapper left translated far to the
      right by a desktop hover can no longer widen the document after the window narrows. Tooltips still
      render and stay inside the chart.
    - *First use (R10-10).* An empty catalog renders one state on My recipes: "Start your recipe
      collection" with **Add your first recipe** (the existing Add recipe dialog) and **Find new ideas**
      (`/discover#new-ideas`). In plan-destination mode the add button is omitted and the text says there
      are no recipes to add. `Tonight` renders nothing for an empty catalog, so the page no longer shows
      "No recipes available", "No recipes found" and a "Show all recipes" reset together. A failed catalog
      load keeps the "Recipe details unavailable" banner. "Show all recipes" appears only when filters
      hide existing recipes. An empty History puts its guidance and **Open meal plan** action before the
      zero metrics.
    - *Ingredient chooser memory (R10-11).* The Help me choose dialog keeps its ingredient and time limit
      in the current history entry (`window.history.state.discoverChooser`, scoped to the signed-in uid),
      written 250 ms after a change and immediately when a match is opened. Back from a match restores
      both, with the caret after the text. Opening the chooser fresh starts blank at "Under 30 min". It
      shows "Showing N of M saved recipes for …" and a Clear filters action, and the no-match message
      suggests a different ingredient or a longer limit. No new storage key, field or database write.
    - *Consistency (R10-12).* History, Insights and Nutrition share a `.secondary-page` frame (pantry
      serif h1, subtitle, pantry-green buttons and tabs, 17px cards, lining numerals). The private recipe
      editor is a pantry sheet like Add recipe: light surface, a single max width of 42rem (the earlier
      two competing `max-w` classes made it full width on desktop), a pinned header and a pinned footer
      holding the discard warning, any save error, Save and Cancel, and a bottom sheet under 650px. Only
      the fields scroll, so Save stays visible at 390x844 and in 844x390 landscape. Field labels and
      semantics are unchanged. Nutrition goals and Log food dialogs are re-themed with CSS only.
    - *Accessibility (R10-13).* The first Tab stop is a "Skip to main content" link that focuses the
      `main` landmark without changing the URL hash (Discover uses the hash). Brand, Account, Add recipe,
      Filters, Discover, cuisine chips, search and Nutrition row actions are at least 44px in their touch
      layouts. The rating row wraps, so 200% root text at 320px has no horizontal overflow on My recipes.
      Wrapping rules also remove the document overflow of History, Insights and Nutrition at 390px and 200%
      text. The R14 release retained a 2px overflow on Nutrition at 320px and 200% (see §6).
    - *Serve together discovery (R10-14).* On a recipe with steps, **Serve together** now sits beside
      **Start cooking** (same row, same visual weight tier) with a one-line hint that explains the
      difference, linked by `aria-describedby`. The hint is hidden while that recipe is being cooked. When
      exactly two dishes are planned for today, `Tonight` adds a one-line pointer to Serve together. The
      Plan page pair shortcut that R10 suggested is not implemented: it would be a new interaction needing
      owner approval.
    - *Verification.* Twenty new Vitest tests (`tests/r14Refinements.test.tsx` and additions to the
      Tonight, listing, Discover and Serve together suites) cover these behaviors. Before and after
      Chromium and Firefox runs against a disposable emulator measured each audited defect at its failing
      size at 320, 390, 768, 840, 841 and 1440 CSS pixels, short landscape and 200% root text. These are
      desktop engines at CSS widths, not a physical device or a phone engine.

32. **R18 Nutrition and History (December 26, 2026, local).**
    - **R11, R10-01/02 and R17-01/02.** Only a resolved, signed-in user can open Goals or Log food.
      Each opening gets a new instance. A change of UID, sign-out, unresolved auth or route exit closes
      it and discards drafts, selections and private results. A same-UID token refresh preserves edits.
      A missing goals document opens blank. A pending or denied read blocks Save. Log food retains all
      five modes and one ID per submission and retry. Another day uses local noon. Only a live instance
      can start a lookup, write or follow-up read, report success, close or refresh the owning diary view.
      Retirement releases the camera, including tracks returned after a permission delay.
    - **R17-10.** Week, Month, YTD and Custom stay available while loading or after failure. A denied
      food query displays “Couldn’t load nutrition for this range. Please try again.” Retry reloads that
      exact owner and range once. Only the current successful attempt supplies totals, logged days,
      filters, charts and rows. A valid empty result retains the no-food message. Invalid dates request
      nothing. Missing or denied supplemental activity remains unavailable and does not hide food.
    - **R17-12.** Once the 52-week strip has measurable width, a fresh History entry opens at its
      right edge if it overflows. A fitting strip stays at zero. Preserve native scrolling, chronology,
      focus and vertical position. Preserve manual positions across refresh, resize and Back/Forward
      within the available width. Store only `{ uid, scrollLeft }` under `history.state.historyHeatmap`,
      preserving other state. Ignore foreign, negative, nonfinite or inaccessible values.

---

## Section 6 — Known Sharp Edges

- **R13 History refresh is explicit.** The provider does not subscribe to `weekPlans`. Any new path that
  changes cooked state must call `refetchCookingHistory` only after the write is acknowledged. A tab that
  completes a cook elsewhere stays stale until its own refresh or reload. Four or more simultaneous
  timers at 200% text scroll inside the tray rather than all appearing at once. The tray and pinned
  actions were measured in desktop engines at CSS widths only, not on physical devices.
- **R14 chooser memory lives in the history entry.** `discoverChooser` in `window.history.state` is
  uid-scoped, survives Back, forward and reload of that entry, and is not shared across tabs or new
  visits. Any code that calls `history.replaceState` or `pushState` for the Discover page must pass the
  existing state through (Next.js already does). A reset of that state discards the memory harmlessly.
- **R14 chart tooltips stay clipped to their chart.** Do not remove the `.recharts-wrapper` containment:
  Recharts keeps its tooltip wrapper translated at its last hover position, and without containment a
  narrower window leaves a wide document. A tooltip near a chart edge may be clipped by design.
- **Navigation and search.** R17 locally extends the 44px minimum to the Plan link above
  840px and the search field above 650px. The navigation breakpoint is unchanged.
- **Cooking links.** R17 locally consumes a native `#cook` or `#resume` change on an
  already open detail page using the same owner, query and source checks as first arrival.
  Hiding Cooking Mode and navigating Back must not replay a consumed fragment.
  Within the timer tray, R17 also scrolls a partially clipped keyboard control into view.
- **Nutrition isolation.** The released diary could refresh a retired user's data after a late
  failure and use stale daily targets in Insights. R17 locally scopes day results and mutation
  callbacks to the current owner and date. R18 also retires both dialogs. A dispatched write
  may finish under the initiating UID. Check that account before repeating an uncertain save.
  These local checks do not establish deployed isolation. R16 still has the known account-switch risks.
- **Nutrition presentation.** At 320px and 200% root text the R14 MyFitnessPal warning's
  Dismiss button widened the page by 2px. R17 locally wraps the warning and diary controls
  and labels the serving count. R18 separates range failures from empty results and wraps date
  fields and sheet controls at narrow widths. A failed supplemental read still yields no activity rows.
- **History entry memory.** The offset belongs to one browser entry. Blocked history access can
  prevent restoration. Opening a fresh route or changing users starts at the newest week (§5.32).
- **R16 popup sign-in.** The production smoke test logged two Cross-Origin-Opener-Policy
  `window.closed` messages during a successful Google sign-in. Check the actual result before
  treating those messages alone as a failed sign-in.
- **R14 fixture builds need the emulator flag.** `lib/publicRecipeCache.ts` uses its persistent cache
  only when `NEXT_PUBLIC_USE_FIRESTORE_EMULATOR` is not `true`. A verification build against an emulator
  must set it, otherwise recipes do not load and first-use states appear spuriously.

- **R09/R09A partial schedules and saves.** A denied read or source change can block the pair. Keep
  progress for retry or explicit discard. Check equipment and hands-on overlap independently of the
  schedule. Multi-action instructions may need a manual whole-step estimate.
  Closing a tab or blocked storage can lose retry facts. Verify existing logs before repeating
  an uncertain confirmation without its original occurrence. Native dialog focus, text zoom,
  keyboard, safe areas, physical Firefox, alerts and wake lock still require device checks.

- **R02A listing.** Browser preferences are shared. Store explicit grid/list choices as raw
  `mea_recipes_layout` values, defaulting to grid. Restore layout, expanded count and focused
  recipe position from matching history only after owner and results settle. Ignore stale contexts
  and use a bounded scroll offset when the card is gone.
  Default sort shows Title A–Z for browsing and Best match for search. Explicit A–Z stays
  alphabetical across searches. `mea_recipes_sort` also accepts `fastest`. Sort before paging
  using effective prep and cook minutes, both positive and finite. Preserve order for ties and
  put unavailable durations last. R03 corrects the partial-duration filter described in R02A.
  R17 locally compares Cooked recently against the local date 28 days ago and persists search
  changes separately from other filter writes. A planner URL takes precedence over the card week chooser.
  A move requires the exact reviewed placement. Discard the picker when owner or destination changes.
  Cooking history has no owner-qualified current-meal selection or resumable cooking session.
  Never infer Tonight or Resume from weekly cooked IDs or pick one of several meals arbitrarily.

- **R03 browsing time supersedes the listing behavior in §5.** Cards, detail totals, Fastest and
  Under 30/45/60 use `getCompleteRecipeTime`. Apply each existing personal override first.
  Parsed prep, cook and their sum must all be positive and finite. Detail can show individual
  components, including zero. A missing, zero or unusable component means Time unavailable.
  Any time keeps those recipes, Fastest sorts them last with stable ties and active time filters
  exclude them. Thresholds are strictly less than the selected minutes. Other consumers retain
  `getTotalTime` and its partial sum. There is no stored total or backfill.

- **R03 portions and sections.** Checklist entries use the effective line index. Content changes
  reset them and the preview. Only a positive integer catalog yield within 1–20 and unambiguous
  leading amounts enable Cook for. Recompute from original lines using exact fractions. For
  ranges, package sizes, unquantified items and unsupported notation keep the entire original
  batch and point to Scale the servings. Never infer portions from nutrition. The preview changes
  no grocery lines, Cooking Mode input, nutrition divisor, consumed servings or persisted data.
  Presentation headings do not change the parser, mapping indices or assistant arrays.

- **R03 assistant.** Only explicit questions call the existing authenticated endpoint. The in-memory
  thread survives closing the dialog and resets with owner, recipe or effective recipe context.
  Send title, category, cuisine, parsed ingredients and instructions plus ordered turns. Keep private
  notes, source comments and identity out of the body. Explain limits without clipping input.
  Failed turns remain editable. Save to my notes explicitly appends the reply through the existing
  private note and rating save, including the current draft. Retry a failed readback without another
  append. Advice never initiates recipe, nutrition, planning or grocery changes.

- **R05 Discover.** My recipes offers Generate from this search only for a settled nonblank
  zero-result query. A client navigation carries trimmed text once in memory for the same
  signed-in UID. Cancellation, another destination, blocked consumption, sign-out, reload or
  identity change drops the handoff. The URL has only a fragment. Existing listing filter
  persistence is unchanged. A typed prompt or preview takes precedence. Opening a view,
  returning from Add, filtering ideas and using Help me choose never request AI.
  The chooser checks effective ingredient profiles and complete personal times. Under 30
  and Under 45 are strict. Any time includes unknown durations. Favorite adds two points,
  Want to Try adds one, and catalog order breaks ties for the top three. This has no effect
  on Finish week ranking. Unparsed lines can miss matches. Weekly counts supply no exact
  cooking dates.
  An AI reason is model text and may be inaccurate. Blocked browser storage
  can prevent cache updates across reloads. A failed follow-up does not undo a created recipe.

- **R07/R07B accepted.** The grocery listener, drafts, pending dialogs and follow-up work
  belong to the mounted account session. The existing numeric last-cleaned value has no UID.
  Redisplay it only when witnessed with the same authenticated user object in this runtime.
  A fresh load cannot attribute an older stamp. Cleanup includes every unchecked item, even
  staples hidden from Remaining. A reorder preserves captured indices, a changed unchecked
  snapshot requires fresh review. Separate batches can partially succeed.

- **R12 grocery replacement.** Web SDK transactions read document references. The
  server collection scan does not lock membership. A new unrelated ID appearing after
  the scan may survive, including an automatic item. Never delete an unreviewed row.
  Exact collection replacement would need a common revision protocol enforced across
  every writer or a backend with equivalent isolation. Read-only verification operations
  and service limits can reject a large transaction even below the 450 mutation cap.
  A handed-off commit cannot be recalled on navigation or sign-out. Its own snapshot
  can precede acknowledgement. Production permissions and ambiguous network outcomes
  require independent verification.
  Purchase amounts and per-recipe allocations cannot be recovered from checkmarks or source IDs.

- **R06 local calendar.** Never truncate UTC timestamps to construct agenda keys. A local day
  can differ from UTC, and a local week can cross a daylight saving boundary. Tonight retires
  its listener on owner, Monday or retry changes. An unresolved catalog or denied plan cannot
  establish an empty day. Weekly cooked IDs cannot identify a running session or a dinner date.
  Consult the selected week before starting from a plan. Detail completion still uses today.

- **R05C cooking history and Discover caches.** R05B reproduced a late week-plan read
  replacing another user's history in the retained provider with synthetic accounts.
  Both Discover requests could then use the wrong profile and cache the results under
  the current UID. No live disclosure was established. AppDataProvider now masks rows
  and errors during owner changes and accepts only the latest read in the active session,
  including on sign-out and return to the same UID. Refresh resolves on failure and
  exposes the error for retry. Discover withholds weekly facts and blocks both initial
  requests and refreshes during loading or error. A successful empty read is valid.
  Current weeks become available without leaving Discover. The two versioned bases in
  §5.13 retain UID and AI identity scoping. Older entries remain untouched and are never
  read or migrated. Users with only old entries must explicitly request new suggestions.
  Finish week uses its separate, unchanged in-memory cache.

- **R04 entry and review.** Unsubmitted tabs live only in the open dialog. Leaving via
  Generate or Review queue checks all tabs. Start over clears just the selected tab.
  The demo’s Save for later and Resume are unsupported. A failed link can be retried,
  pasted manually or captured with the desktop bookmarklet. Retain the actual source
  and check missing facts. Live extraction, including NYT Tips, remains unverified.
  Cook Notes publish with the recipe. Source comments stay private. A title conflict
  leaves the draft pending until the owner corrects and explicitly retries it. After
  a confirmed publication, Retry cleanup removes only the queue entry. No second
  publication, mapping, nutrition or catalog refresh runs during that retry.

- **Manual drafts preserve the historical flat-content limits.** Queue arrays can retain text that
  the runtime parser cannot faithfully display. Publication preview blocks that loss rather than
  changing historical parsing/hashes: revise short steps into complete actions; keep alternative labels
  with their actions; put storage/credit/total-time notes into a single preview-compatible description
  paragraph. A source-reported total in notes has no derived time badge/filter support. No bulk
  instruction parser, rich paragraphs/typed instruction sections, persistent draft resume or exactly-once
  cross-reload queue staging was added. In-memory duplicate guards prevent concurrent clicks only;
  an uncertain queue write must be checked before explicit retry. Approved design and visual-verification
  limitations are recorded in `docs/design/manual-recipe-creation/implementation.md`.

- **Structured AI output can fail after token usage is recorded.** In installed
  `ai@6.0.260`, `generateText` parses object/array JSON and validates the schema
  before returning only when the normalized finish reason is `stop`. Other finish
  reasons can return a result whose `output` getter throws `NoOutputGeneratedError`.
  The November 29, 2026 production diagnosis confirmed a `recipe-ingest` completion
  with normalized `content-filter`, 1,420 input / 154 output tokens and 2,688 ms
  elapsed against unchanged 5,000-token / 90-second limits. Usage was recorded,
  then `result.output` threw; the route returned a generic HTTP 500 before grounding.
  The precise provider filter trigger remains unknown; filtering behavior has not
  been corrected, and the blocked ribs recipe remains unimported.

- **Ingredient-overlap matching inherits grocery-identity limitations.**
  `lib/recipeIngredientOverlap.ts` (§5.27) projects bounded purchase-form evidence from shared
  preparation. The December 2 audit found that `1 can tomatoes` and `2 tomatoes` both matched the
  default `tomato` identity because the recommendation builder discarded the prepared unit.
  Prompt 4A fixes that collision. Current limitations include:
  - **Preparation equivalence is conservative.** Verified 4B families converge (§5.27); unknown
    families and ambiguous purchase wording remain distinct. Bare minced garlic, unspecified
    versus fresh herbs, unmarked juice, and unspecified versus boneless/skinless meat are not
    automatically equivalent. The new held-out carrot/cucumber/turnip/zucchini preparation misses
    and `pinches saffron` unit boundary are deferred.
  - **Hyphens are preserved**, so `extra-virgin olive oil` is a weight-1 ingredient, not a staple.
    The same applies to `freshly ground black pepper` and `salt and pepper to taste`.
  - **Unverified packaging text can still enter an identity.** Supported 4B cans and three
    exact non-can package/product pairs converge; unknown measurements, containers and products
    remain conservative. Explicit contradictory canned/fresh (H103), canned/dried/frozen and
    conflicting storage forms abstain from matching. Grocery parsing is unchanged.
  - **Category quirks carry into categories:** `garlic salt` → Produce, and bare `oregano`
    → Produce (weight 3). Prompt 4D.1's garlic rule demotes `garlic salt` to 1. Bare `oregano`
    remains priority because nothing marks it as dried.
  - **Priority classification is textual (Prompt 4D.1).** Fresh citrus, garlic and onions are
    intentionally supporting. Prompt 4D.3 recovered two priority candidates for the owner's
    pork shoulder plan. The pork plan's explicit cucumber alternative still prevents
    deterministic Persian-cucumber reuse with the bowl. Matching across explicit alternatives
    or varieties requires a product-owner decision. The AI “primary pool” is prompt guidance,
    and live adherence is unverified. Exact product identity does not establish substitutability.
    Explicit alternatives may remain unmatched. The current catalog-wide match rate, actual pantry
    quantities and expiration are unknown.
  - **Content with zero, or two or more, top-level INGREDIENTS headings** yields an empty profile.

  Recommendation-only form handling belongs in the scoring engine and requires protected
  distinction and grocery regression checks. Matching continues to use exact identities.
  The shared grocery parser keeps the purchase and persistence contract. Expanding the staple
  list needs approval.

- **An AI suggestion can include an unsupported claim.** Discover attributes the reason
  to AI and uses deterministic results for every shared or additional ingredient name and
  count. Actual live recommendation selection, reason grounding and new ideas remain **NOT VERIFIED**.
  Prompt 4E.1 and documentation closure used zero paid production recommendation requests. Generated
  recipe drafts carry an unverified label until a separate comparison is implemented.

- **Plan suggestion duplicate checks use exact normalized titles.** Case, Unicode composition and
  whitespace are normalized. Semantically similar dishes with different titles can still appear.
  The browser checks the complete loaded catalog, including personal and shared titles, even
  when the request sends a reduced title index. Older Discover tabs should refresh after a
  request or response contract version change.

- **Current structured AI output handling.** The shared object/array boundary attempts usage
  accounting once, checks only the normalized SDK finish reason, and throws the fixed-message
  `AIContentFilteredError` for exactly `content-filter` before accessing output,
  even if apparent structured output exists. Recipe import returns HTTP 422 with
  `{error:"The AI provider blocked processing of this recipe. No recipe was imported."}`;
  generation returns HTTP 422 with
  `{error:"The AI provider blocked this recipe generation request. No recipe was generated."}`.
  The existing Add Recipe error state displays this message; Bookmarklet Queue
  rejects the non-success response before staging. Filtered output cannot reach
  grounding, method suggestions, nutrition enrichment, persistence or publication.
  Missing, unknown or inaccessible normalized reasons retain existing handling;
  provider messages and raw fields never establish filtering.

  `lib/ai.ts` emits best-effort `[ai-structured-output-failure]` diagnostics for
  both generation and structured-output rejection/access, shared by object and array helpers.
  Events contain internal feature/configuration, allowlisted finish/error categories,
  available numeric usage, text length only, elapsed time, unchanged controlled
  limits, an opaque call ID and an optional hashed response ID. Missing/unrecognized
  metadata is explicit; raw content, provider messages/bodies, identity and arbitrary
  provider metadata are excluded. Existing usage logs remain once per returned
  result, with intentional filtered rejection categorized as `content_filtered`.
  Diagnostic sink failures cannot mask the typed rejection. All other original
  exceptions and route responses remain unchanged. Authentication, abuse-control
  precedence, quota accounting, `finally` lease release, schema validation, source
  grounding, model/provider, limits and SDK retry settings are preserved. The
  wrapper and recipe-ingestion route perform no automatic retry, fallback AI call
  or raw response recovery for a filtered completion.

  Mapping-reviewer filtering is now terminal per slot with `CONTENT_FILTERED` /
  `NO_RESULT`; incomplete evidence still blocks approval and the other blind
  reviewer finishes independently. Other execution/timeout/parse/schema failures
  retain bounded retries, and reviewer SDK calls retain `maxRetries: 0`.
  Whole-list grocery filtering now returns the fixed HTTP 422 error documented
  in §5.10, displayed through the existing error state. A failed cleanup batch
  discards the complete pending plan without grocery writes or completion marking;
  manual `parse-line` retains its deterministic original-input fallback. Generic
  provider outages remain HTTP 503 and malformed/unsafe cleanup remains HTTP 502.
  Other consumers retain their existing handling. These are error-handling repairs,
  not changes to provider filtering; its precise trigger remains unknown and the
  ribs recipe remains unimported.

- **Cooking method fields are additive.** An explicit empty array and a missing
  field have distinct meanings. Shared recipes without methods are left unclassified
  unless materially different private instructions provide reliable method evidence.
  The current catalog, owner metadata and queue paths cover the optional fields
  without a new Firestore query, rule or index. Any future backfill must preserve
  recipe IDs, legacy labels and explicit classifications.

  The November 29, 2026 production backfill updated only `cookingMethods` on 51
  shared recipes. All 269 shared recipe documents and all 218 excluded recipes
  were preserved. Readback verified zero non-method field differences and the
  idempotency check produced zero additional writes. The approved manifest
  SHA-256 was `26a8b0f1ea0f1589acfd34a57b809133027b0e57928f830457eb00f56aa69dfa`.
  The batch included both Pressure Cooker and Slow Cooker for the approved
  `queso-chicken-chili-with-roasted-corn-and-jalape-o` and `suadero-tacos` after
  verifying both alternatives in their shared instructions. Signed-out and signed-in browser
  verification passed, including filter counts and both methods on each detail page.

  | November 29 backfill verification | Shared | Owner effective |
  |---|---:|---:|
  | Pressure Cooker | 18 | 18 |
  | Slow Cooker | 22 | 21 |
  | Air Fryer | 2 | 2 |
  | Grill | 11 | 11 |
  | Unique classified | 51 | 50 |
  | Multi-method | 2 | 2 |
  | Unclassified | 218 | 219 |

  The original classifier missed nine Slow Cooker pairs and one Grill pair. The
  shared backfill included all ten after manual review. A subsequent classifier
  correction recovered all 53 reviewed method pairs across the frozen 269-recipe
  corpus without false positives. It restored the effective Slow Cooker method
  for `slow-cooker-chipotle-honey-chicken-tacos` in a read-only replay and kept the
  first qualifying cook as the evidence step. Slow-cooker context follows a loaded
  vessel through supported preparation and ends when the instructions switch to
  another vessel or component. Explicit private selections and the approved
  shared classifications retain their existing precedence.

- **Grocery recipe sources are associations, not quantity allocations.** Empty or absent legacy
  source arrays cannot be reconstructed from ingredient names, and merged totals do not retain
  exact per-recipe contributions. “Recipe unavailable” means missing from the successfully loaded
  catalog, not confirmed deletion: the existing catalog cache has no TTL/realtime deletion feed,
  excludes titleless records, and can temporarily retain a subsequently deleted recipe. No new
  per-source fetch or migration is performed. Grocery uses same-origin recipe links. Desktop source columns appear from 1024px; long ingredient text
  may wrap more at that width. Approved design and validation records are in
  `docs/design/grocery-recipe-provenance-2026-10-17-*.md`.

- **Large grocery cleanup is bounded and snapshot-based (remediated 2026-10-17).** The former
  page sent checked and unchecked items together, so 70 unchecked + 33 checked items exceeded the
  API's 100-item limit before AI processing. Only unchecked items now enter sequential bounded
  requests, with global deterministic duplicate reconciliation and document-ID-based application.
  AI failures abort the entire proposal. Firestore changes beyond 450 writes require separate
  transactions, each preserving complete merge groups; a later failure can leave earlier groups
  committed and is explicitly reported. Concurrent edits invalidate affected proposals rather
  than overwriting newer data. A fresh cleanup review is required after a save failure. No
  production-data migration or recovery of previously lost quantities/associations is performed.

- **Private metadata omission and explicit clears have distinct meanings (remediated
  2026-10-04).** Previously, ordinary detail/Plan note/rating patches deleted the entire
  override map because the writer translated omitted overrides into `deleteField()`.
  The editor also stripped nested undefined values, so Firestore deep merge retained
  reverted personal fields. The writer now preserves omission, translates explicit
  nested clears, and omits empty maps; the editor sends only intended changes and an
  explicit whole-map reset. Ordinary saves preserve personal servings; full reset
  intentionally removes them while preserving notes/ratings. Synthetic emulator
  regressions cover actual SDK persistence and actual detail/Plan handler payloads.
  This prevents future destructive patches; it does not recover previously deleted
  data or establish the chronology of historical incidents. Metadata state/error and
  readback boundaries are now guarded as described in §3 and §4.13; grocery and
  week-plan work remain separate slices.

- **Recipe total time is derived, so source labels cannot be copied blindly.** Firestore stores only
  `prepTime` and `cookTime`; `getTotalTime` sums whatever `parseTimeToMinutes` extracts. Range/prose
  strings can therefore produce surprising values — for example the former Chicken Tikka
  `20 minutes (plus 2-6 hours marinating)` prep string parsed as 6 hr 20 min — and pressure-cooker
  sources often omit pressure build/release from their displayed “cook time” even when it is included
  in their total. Store parser-compatible expected elapsed values, keep passive caveats in recipe
  content, and verify the resulting derived total. The manifest-driven `update-recipe-times.js` is
  dry-run by default, requires live preconditions/fingerprints for apply, and can write only
  `prepTime`/`cookTime`; see `docs/audits/recipe-time-audit-2026-08-24.md`.

- **Firebase Storage is not provisioned for `malignant-metro`.** `lib/firebase.ts` declares
  `storageBucket: "malignant-metro.firebasestorage.app"`, but as of 2026-08-21 that bucket does
  not exist (`bucket.exists()` via the Admin SDK returns `false`), and neither does the legacy
  `malignant-metro.appspot.com` naming. No code in the repo has ever successfully uploaded to
  Storage — grep for `getStorage`/`getDownloadURL` turns up only `scripts/_lib.js`'s unused
  `storage()` accessor (added for the AI-photo-generation script below) and its own existence
  check. Enabling Storage requires a console/project-level step (Firebase Console → Storage →
  Get started) and may have billing implications on this project, which is **shared across
  multiple apps** — do not enable it from a script or CLI without the user's explicit go-ahead.
  `scripts/generate-photos.js` (AI-generated fallback photos for the 18 recipes with no good
  real-photo match — see the imageURL sharp edge above) is written and ready but has never been
  run because of this. It now calls the centralized `lib/ai.ts` `generateAIImage` helper
  through the established offline Vite SSR loader, using the `lib/aiConfig.ts` image model.
  Its sequential one-image-per-recipe upload/write contract remains unchanged; future results
  report written URL/storage path or failure, without provider-attempt counts. The owner must
  explicitly provision Storage before execution; Storage remains unprovisioned.

- **Firestore rules are console-only — do not version them here.** A `firestore.rules` file was
  briefly committed with the auto-nutrition-on-publish work and then removed: the `malignant-metro`
  database is **shared across multiple apps**, so a `firebase deploy` of rules from this repo would
  overwrite the other apps' rulesets. The authoritative ruleset lives exclusively in the Firebase
  console for `malignant-metro` (it includes the `users/{uid}/nutrition/{document=**}` rule added
  after the earlier silent-write incident). See **Firestore rules** below; when adding a collection,
  update the rule in the console, not in this repo.
- **`weekPlans.plannedRecipeIDs[]` holds mixed shapes — always normalize, never `arrayUnion`.**
  After Batch 5 elements are `PlannedEntry` objects, but legacy docs still hold bare `string`s until a
  writer upgrades them. Any reader MUST go through `normalizePlanned`/`plannedRecipeIDList`
  (`lib/userdata.ts`) — a raw `.includes(recipeID)` or `.map(id => …)` over the array will break on
  object elements. Writers must be read-modify-write: `arrayUnion`/`arrayRemove` compare by deep value
  and silently fail to dedupe/remove object elements. `cookedRecipeIDs[]` is unaffected (still `string[]`).
- **All repository-owned model invocation is centralized.** Routes, helpers and offline/manual
  scripts call the server-only helpers in `lib/ai.ts`; only that file invokes AI SDK model
  primitives and imports Gateway at runtime. Provider, models, prompt versions, cache version,
  and provenance live in `lib/aiConfig.ts`. Language/structured output uses
  `openai/gpt-5.6-luna`; offline recipe-photo generation uses `openai/gpt-image-2` via
  `generateAIImage`, with separate `recipe-photo-v1` provenance and no image cache contract.
  Both use Vercel AI Gateway exclusively; callers cannot select a provider or model.
  Repository-wide `tests/aiBoundaryCoverage.test.ts` enforcement covers routes/helpers/scripts,
  direct-provider dependencies/endpoints/credentials and the photo-script regression.
  The separate existing 11-route `tests/aiAbuseCoverage.test.ts` inventory still protects
  production auth/uid/limiter propagation. Before each authenticated provider call,
  `lib/aiAbuseControl.ts` transactionally acquires a
  per-verified-uid Firestore lease in `_internalAiUsage`, with short-window, daily, global-daily,
  concurrency, deadline, retry, and output ceilings. A denied acquisition throws the stable
  `AIAbuseControlError`; nested nutrition/mapping fallbacks must rethrow it so the route returns
  sanitized HTTP 429 rather than hiding it as an optional-AI failure. Leases expire after the class
  deadline + 30 seconds, preventing crash-created permanent lockout. Production uses Vercel AI
  Gateway authentication (`AI_GATEWAY_API_KEY`, with Vercel OIDC supported by the provider).
  There is no direct-provider fallback. Trusted offline maintenance may omit `userId`,
  consuming no Firestore quota lease while retaining centralized finite profile defaults.
  Image generation defaults to `admin-batch`, one 1024×1024 image, an aborting deadline
  bounded by that profile, at most one retry, and safe metadata-only `[ai-image-usage]`
  logging. It is not a production browser-app feature. See `docs/architecture/ai-abuse-control.md`.
- **Local verification uses the deployment-compatible Node 24 runtime.** `.nvmrc`
  pins 24.19.0, matching the existing `package.json`/lockfile `24.x` engine decision;
  npm remains 11.19.0. Node 26's native `localStorage` shadows jsdom storage under
  Vitest 4, so browser persistence tests assert the real jsdom storage contract.
  Emulator-backed suites share `tests/helpers/firestoreEmulator.ts`: synthetic
  demo projects, dynamic Firestore/Hub/logging/WebSocket ports, isolated temporary
  config/log/locator directories, and awaited CLI plus detached-Java teardown.
  Tests never regenerate committed audit evidence merely by importing a driver.
- **The required test gate is repository-owned and clean-checkout safe.** The Cooking Mode arbiter
  regression test reconstructs its accepted/rejected state from immutable repository audit evidence;
  it never reads `/tmp/cooking-step-arbiter-v10a-2026-08-28-state.json` or any other machine-local
  generated state. Do not reintroduce external scratch artifacts into `npm test`.
- **Firebase web config is hardcoded** in `lib/firebase.ts` (apiKey, project, appId). This is
  normal for Firebase web apps but means the client config is committed, not env-driven.
- **MFP nutrition sync is HTML scraping, not an API — validate before wiping.** `app/api/cron/sync-nutrition`
  fetches the classic diary page and parses it with `cheerio`; food rows are selected by
  `a[data-food-entry-id]`, nutrients by **header name, never position**: MFP's diary columns are
  **user-configurable** (the stock default has Sodium where this account shows Fiber), so the route
  reads the first `tr.meal_header` row's label cells and maps columns to the six macro fields by
  case-insensitive name (`resolveColumnMapping`). A macro whose column is absent writes **0** (values
  are never shifted sideways); an unrecognisable header row **hard-aborts the sync** (502, no
  positional fallback, nothing written); the resolved per-date mapping is echoed in the response
  (`columnMapping`) so a manual trigger shows what matched. It is inherently fragile to MFP markup
  changes. Guard rail: an expired session redirects to login (a page with **no `tr.meal_header`**),
  so the route treats "zero meal_header rows" as a hard error and returns **before** the Firestore
  wipe-and-replace — a broken fetch must never look like an empty day. Both target dates are fetched +
  validated before any delete. The old v2-JSON-API path and `MFP_CSRF_TOKEN`/`mfp-client-id` header
  were the wrong endpoint (registered-partner OAuth API) and are gone. Client-side status uses the automatic single-field index on
  `id`, which both importer generations populate with `mfp-YYYY-MM-DD-…`. A descending, owner-scoped
  limit-one lookup costs one read per Nutrition mount, retry, or deletion of an imported entry.
  The page displays the latest diary date and warns after three Eastern calendar days without
  another entry. Day navigation reads only the selected day. Errors, empty history and a stale
  date have distinct states. No composite index is required.
- **Password login needs the Email/Password provider enabled in the Firebase console (Batch 7).**
  The linking flow, the login-screen email/password sign-in, and password reset all throw
  `auth/operation-not-allowed` until **Authentication → Sign-in method → Email/Password** is enabled
  for `malignant-metro`. This is a one-time manual console step — it cannot be done from code. The
  re-auth needed for `auth/requires-recent-login` (and the calendar push, Batch 6) uses
  `reauthenticateWithPopup`, so like the calendar push it can be blocked in popup-blocked /
  standalone-PWA contexts; setting up a password from a desktop browser avoids this. Password reset
  only does anything for accounts that actually linked a password — a Google-only account has nothing
  to reset, which the neutral "if an account with a password exists…" confirmation covers without
  leaking which emails are registered.
- **Paywall/browser capture depends on the source browser (remediated 2026-10-04).** Ordinary
  public URL imports still cannot use source-browser authentication. The new V1 bookmarklet
  transmits the authenticated browser's recipe evidence into the existing Queue; attribution is
  not re-fetched. Existing installed bookmarklets must be replaced with the current copied code.
  Browsers/sites that block bookmarklets, popups, opener access (including COOP), or the handshake
  fail clearly; they never silently fetch an unauthenticated copy. The embedded NYT Cooking publisher
  tips above are the sole exception for hidden or application-state data. Source/image query strings and fragments are omitted for privacy,
  so query-dependent attribution/image URLs may need manual correction during existing review.
  Actual authenticated NYT markup and production model behavior were not exercised by the
  synthetic regression suite. The fixed current capture omission, JSON-LD row loss, and
  15,000-character prefix loss do not prove which mechanism caused the historical
  Bricklayer-Style Nachos import: its original bookmarklet/payload/HTML/model response are absent.
  Historical corpus auditing and repair of the existing recipe remain separate, deferred work.
- **Ingredient source-contamination cleanup is only at Phase 1.** The content parser now removes
  the evidence-backed metadata/control/boundary classes and shared subheaders cannot become grocery
  or nutrition inputs, while all 173 reviewed legitimate occurrences remain. The read-only Phase 1
  corpus still contains 23 ingredient-parser artifacts plus the explicitly deferred `sasy-notes`,
  `mole-poblano`, and `chipotle-tahini-bowls` source-data defects. Authenticated bookmarklet evidence capture and import grounding now protect new imports;
  broader semantic quarantine and historical corpus repair remain separate; parser defenses reduce downstream
  impact but do not make noisy persisted input impossible.
- **Image display precedence.** Cards and detail prefer `meta.overrides.imageURL` over the
  catalog `recipe.imageURL` (`RecipeCard.tsx`, `RecipeEditModal.tsx`). A stale override will
  win over a corrected catalog image.
- **"Add to Plan" popover** on `RecipeCard` lets you pick a week (current +0…+4), writes via
  `addRecipeToWeekPlan`, shows an "Added!" confirmation, and auto-closes after ~1.5s. It is
  rendered at `z-[100]`; the recipes-page time-filter dropdown is `z-50` — keep popover layers
  above page chrome to avoid the historical z-index overlap.
- **Recipe doc IDs are slugified titles, with create-only collision handling.** Existing IDs and
  `/recipes/[id]` URLs remain stable. A new recipe whose normalized title targets an existing
  `recipes/{slug}` document fails explicitly inside a Firestore transaction; the existing document
  is untouched, and the generated/queued draft remains available for correction.
- **Some `imageURL`s are hotlinked to external hosts, not Firebase Storage.** The Aug 2026 photo
  backfill (`scripts/audit-missing-photos.js` + `scripts/apply-photo-matches.js`) filled 13 recipes'
  missing `imageURL` with Wikimedia Commons/Openverse URLs (`upload.wikimedia.org`,
  `live.staticflickr.com`) written as-is — no re-upload to Storage. If the source file is ever moved
  or deleted, that recipe's image breaks with no local fallback. 18 recipes were left with no
  `imageURL` at all (audit found 34 missing; 3 non-recipe/malformed docs — `sasy-notes`, `smoothies`,
  a URL-titled doc — were skipped by request; of the remaining 31, only 13 had a candidate that was
  both correctly licensed and, on actual visual inspection, depicted the right dish — text-only
  Commons/Openverse search alone had a high false-positive rate, e.g. matching tandoori chicken for a
  Lebanese chicken recipe or an unrelated museum-artifact photo for "beans, greens and grains").
- **`docToRecipe` whitelists fields.** `lib/recipes.ts` maps an explicit field list — any new
  recipe-doc field (e.g. `nutrition`, `servings`) is silently dropped on read until added to the
  mapper. Backfilled data won't reach the UI otherwise.
- **Two servings controls — know which writes where (Batch 3).** The recipe-detail "Your serving
  size" stepper (`NutritionSection`) writes the **per-user** `meta.overrides.servings` and only
  changes that viewer's per-serving derivation (`total ÷ effectiveServings`, computed live — §5.17).
  The edit modal's "Recipe default servings · shared" input still mutates the **shared**
  `recipes/{id}.nutrition` for everyone via `updateRecipeServings` (it corrects a genuinely-wrong
  stored default; `nutrition.total` only lives on the shared doc). This shared write is the **one**
  servings path that crosses users — keep its label explicit. The edit modal preserves
  `overrides.servings` when saving other edits so a personal serving size isn't clobbered.
- **Confidence ≠ macro plausibility (re-validation gotcha, Batch 3).** The engine's
  `nutrition.confidence` is driven by servings-defaulting, AI-tier usage, and kcal-band validation —
  **not** by whether a macro is realistic. A USDA match that passes the kcal band but is
  semantically wrong (e.g. a sweet sauce inflating "Easy Spaghetti" sugar) reads as `medium`/`high`.
  `/api/nutrition-revalidate` re-running the same engine recovers servings and can lift such a
  recipe `low → high` **without** changing the bad macro — so always review the dry-run diff (it
  shows confidence jumping while the macro is unchanged) before `?apply=true`. A real fix is an
  engine-level ingredient-resolution correction (canonical staples), not the re-run tool — **Batch 4
  builds exactly that** (§5 #22, `lib/canonicalStaples.ts`). Its DRY-RUN diff
  (`batch4-canonical-dryrun.md`) showed the true root cause of Easy Spaghetti: the line "spaghetti,
  pappardelle or other long pasta" was fuzzy-matched to **"Frozen yogurts, flavors other than
  chocolate"** (19.9 g sugar/100 g); the canonical table routes it to "Pasta, dry, enriched", dropping
  per-serving sugar **18.3 → 3.7 g**. Those corrected macros were **applied** in Batch 4-apply (136
  recipes written on Vercel with the full AI-on engine; revert via each doc's `nutrition_prev` field
  + `batch4-apply-revert-manifest.json`). Easy Spaghetti is now stored at per-serving sugar 3.7 g.
- **Canonical staples table is AUTO-GENERATED — don't hand-edit (Batch 4).** `lib/canonicalStaples.ts`
  is emitted by `scripts/verify-canonical-staples.js` (curated seeds → live USDA search → detail-endpoint
  per-100g macros → kcal-band check). To change/add an entry, edit the **seed list in the script** and
  re-run it (it re-verifies every entry live and overwrites the file), not the `.ts` directly. The
  generated entries are SR Legacy/Foundation only; `rice vinegar` is intentionally **excluded** (no plain
  USDA entry) and falls through to the fuzzy matcher. The script also runs a **lint** (Batch 4-fix) that
  fails generation if any alias collapses to a bare single token (a catch-all — the "minced beef"→`{beef}`
  / "half and half"→`{half}` class) or any `guard` term is itself a `DESCRIPTOR_WORD` (stripped before the
  guard runs → defanged). When adding a seed: never let an alias's only distinguishing word be a descriptor
  (`minced`, `fresh`, `whole`, `and`, `peeled`…), and guard on a token that survives `keyTokens`. The dry-run tool runs locally **without
  AI Gateway authentication**, so it computes baseline (canonical-off) and proposed (canonical-on) in the same
  AI-less runtime — the `canonicalΔ` is exact, but absolute totals for AI-dependent recipes read lower
  than the stored `old`, and the high/medium confidence split is a local lower bound. **The locally generated
  Batch-4 diff is review-only and performs no writes. The route's explicit authenticated/admin-gated
  `?apply=true` path is the separate apply step; it conservatively writes only canonical-attributable,
  material, non-confidence-downgrade results and was used for the documented Batch 4 apply.**
- **Legacy recipe category compatibility is now defensive historical support.** The 2026-08-25
  exact-manifest transaction normalized 66 shared categories and removed 24 redundant/legacy
  `overrides.category` fields; post-apply verification found 236/236 shared values canonical and
  only the intentional recipe `182` override (`Salads & Bowls`) remaining. Keep the deterministic
  aliases and exact recipe-ID compatibility in `lib/recipeCategories.ts` for historical inputs and
  restored/old data; they do not indicate a current production normalization dependency and still
  never infer unknown records or persist read-time normalization.
- **Cooking Mode wake lock is best-effort.** `components/CookingMode.tsx` uses the Screen Wake
  Lock API (`navigator.wakeLock.request('screen')`), re-acquiring on `visibilitychange`. Browsers
  without the API (notably iOS Safari historically) silently no-op — the screen may still sleep.
  The full-screen modal releases the lock on hide or exit. R08 provides same-tab recovery
  in place of launch-time reset for signed-in cooks. Timer starts require a tap. Ranges use
  the longer duration, fractions are supported and cadence, temperatures and counts are excluded.
  Custom timers accept 0.1–240 minutes in tenths. Running timers use absolute deadlines and paused
  timers keep their remaining milliseconds. Timers continue while hidden in the mounted tab.
  Recheck on visibility, focus and restore. Elapsed timers restore as Done without replaying alerts.
  Audio and vibration are best effort. Sleep, mute or closing the tab can prevent delivery.
  Browser geometry, keyboard clearance and real device alerts remain pre-release checks.
- **Cooking-step mapping still has override and recall limitations.** Production Cooking Mode rejects
  stale/unsupported/malformed persisted maps and uses the conservative deterministic engine; the legacy
  terminal-token mapper has no production use. The shared corpus now has persisted maps on 228/236
  recipes (187 v4 plus 41 v5). Personal content overrides do not persist override-specific maps, so a
  source-hash-changing override falls back to deterministic-v5 even when the shared recipe has a valid
  hybrid map. Parser-defective legacy recipe content remains outside mapping correctness and must be
  remediated separately. The full completeness audit below proves that a valid persisted map is not by
  itself evidence of adequate recall.
- **The 2026-08-25 existing-corpus hybrid dry run is not safe to backfill.** The read-only audit
  inspected all 236 shared recipes (zero persisted maps), classified 187 as source-eligible and 49
  as parser/content exclusions, and reviewed every one of 214 validator-accepted AI additions.
  Eight AI additions were semantically incorrect, including prepared-component labels for unspecified
  toppings, a previously used oil selected by "remaining ingredients," associations derived from
  copied reader-review prose, and overreaching `all` usage metadata. The stratified 20-recipe repeat
  pass was only 9 exact / 1 semantically stable / 10 materially different. Separately, the 40-recipe
  deterministic review found obvious false positives in 9 recipes: alternative aliases matched
  `coconut milk/broth` to an oil row, generic `chicken` selected chicken broth, negative/header context
  selected wrong ingredient groups, and distinct chile forms collided. The immutable manifest contains
  168 `READY`, 7 `REVIEW`, 61 `EXCLUDED`, and 0 `ERROR` rows, but its executive verdict is
  **NOT READY FOR BACKFILL** because these are systemic engine/prompt/validator limitations. No recipe
  was mutated and production still has zero persisted maps. See
  `docs/audits/cooking-step-mapping-dryrun-2026-08-25.md`.
- **The historical 2026-08-25 cooking-step manifest is permanently invalid for apply after v2
  remediation.** Deterministic-v2 preserves alternative head nouns/modifiers, guards negative and
  non-actionable context, and requires bounded collective/group scope. Hybrid-v2 shares stricter local
  ingredient/usage/component grounding between merge and runtime validation; prompt-v2 is
  precision-first and temperature 0. The bounded 27-recipe final validation found 59/59 accepted
  relationships correct and improved the prior stability subset to 19 exact / 0 semantically stable /
  1 material omission difference / 0 errors. This remediates the known mapping failures but does not
  make the old 168 `READY` rows current: every old candidate was produced by stale engine/prompt/
  validator semantics. A fresh full production hybrid dry run and new immutable manifest/hash are
  required before backfill can be reconsidered. See
  `docs/audits/cooking-step-mapping-remediation-validation-2026-08-25.md`.
- **The fresh 2026-08-26 full production v2 dry run is NOT READY FOR BACKFILL.** The read-only
  run independently regenerated all 236 current shared recipes from live `content` under schema 1,
  parser `recipe-content-v1`, deterministic-v2/hybrid-v2, prompt v2, `openai/gpt-5.6-luna`, and
  temperature 0. Production still had zero persisted cooking-step maps; 187 recipes were source-
  eligible and 49 retained source/parser exclusions. All 84 accepted AI relationships across the
  primary and 30-recipe stability runs were reviewed as correct (0 ambiguous, 0 incorrect), and the
  hardened validator rejected or stripped 591 unsafe/unsupported suggestions or metadata. However,
  the 60-recipe deterministic review found confident false positives in 9 recipes: wrong-group
  salt/garlic, instruction-heading and supplemental-note matches, contextual rather than active use,
  prepared-component leakage to a raw ingredient, unlisted water reuse, a bare ingredient-section
  label treated as food, and mismatched partial-use quantity metadata. The stability rerun was 26/30
  exact and 4/30 materially different (all safe omission versus correct association), exceeding the
  5% automatic-backfill target. The immutable v2 manifest contains 176 `READY`, 2 `REVIEW`, 58
  `EXCLUDED`, 0 `ERROR`, and 0 `EXISTING_MAP` rows, with SHA-256
  `69a13a5c2a2366d372d747035a85df38bb702bbadc84df6f8a450d91ee0a73a0`, but its corpus verdict
  blocks every apply because the deterministic defects are systemic. No existing recipe was
  backfilled. See `docs/audits/cooking-step-mapping-dryrun-v2-2026-08-26.md`.
- **Deterministic-v3 remediates the v2 active-use precision failures but does not authorize
  backfill.** The v2 false positives were identity mentions without sufficient evidence of active use:
  contextual protein nouns, wrong duplicate salt/garlic/oil rows, mismatched quantity evidence,
  prepared-component constituent leakage, headings/labels, supplemental prose, and clause-local
  negative/deferred or incidental material context. Deterministic-v3 now requires clause-local action
  binding and row-specific evidence, and safely abstains when that evidence is absent. Its read-only
  full-corpus metrics are 509 mapped / 468 unmapped instructions and 1,134 ingredient references across
  187 source-eligible recipes, compared with v2's 592 / 385 and 1,300; reduced coverage is the intended
  precision tradeoff. The expanded 80-recipe review found 0 confirmed false-positive recipes, and the
  bounded prompt-v2 compatibility check found 22/22 accepted additions correct with 20/20 exact-stable
  repeats. Both the v1 manifest (SHA-256
  `03cccba16232237f2ffb8b0c1971ec3a66732da8a0f1480717769ac5f25093ae`) and v2 manifest (SHA-256
  `69a13a5c2a2366d372d747035a85df38bb702bbadc84df6f8a450d91ee0a73a0`) are historical, stale under
  v3, and **NOT AUTHORIZED**. A fresh full hybrid-v3 dry run must generate a new immutable manifest and
  hash before backfill can be reconsidered. Production writes remained zero. See
  `docs/audits/cooking-step-mapping-v3-remediation-validation-2026-08-26.md`.
- **The fresh 2026-08-26 full production hybrid-v3 dry run is NOT READY FOR BACKFILL.** The
  read-only audit regenerated all 236 current shared recipes from live `content` at audited SHA
  `cfdf9c245ad882a0ef422bd429aca16ec97bf196` under schema 1, parser `recipe-content-v1`,
  deterministic-v3/hybrid-v3, prompt v2, `openai/gpt-5.6-luna`, and temperature 0. Production
  still had zero persisted cooking-step maps; 187 recipes were source-eligible and the same 49
  current source/parser defects remained excluded (they were not repaired). The full deterministic
  baseline remained 509 mapped / 468 unmapped instructions and 1,134 ingredient references. All
  109 accepted AI relationships across the primary and 40-recipe stability runs were reviewed as
  correct (0 ambiguous, 0 incorrect), while the unchanged validator rejected or stripped 658
  suggestions or metadata. Stability was 37/40 exact, 3/40 reviewed safe-omission differences, and
  0 unsafe material differences. However, the expanded 100-recipe deterministic review found five
  confident false positives in four recipes: a slaw oil mapped into a sheet-pan component, consumed
  sauce salt reused as unlisted finishing salt, a contextual salmon mention plus measured brine water
  reused as fresh rinse water, and a garnish chile selected for a sauce instruction. These span
  systemic wrong-group, consumed-row, contextual-use, and unlisted-use precision classes, so neither
  unrestricted nor restricted apply is authorized. The immutable v3 manifest contains 181 `READY`,
  2 `REVIEW`, 53 `EXCLUDED`, 0 `ERROR`, and 0 `EXISTING_MAP` rows, with SHA-256
  `d4e381889e903016b57bd5c0ae7e6922035d3fb946858e04cfd6be15b98f396b`; it is evidence for
  remediation, not authorization to apply. Production writes remained zero. See
  `docs/audits/cooking-step-mapping-dryrun-v3-2026-08-26.md`.
- **Deterministic-v4 passes its exhaustive precision gate, but backfill remains blocked.** The five
  hybrid-v3 audit failures were lifecycle and row-identity defects: unlisted sheet-pan oil borrowed a
  slaw row, consumed sauce salt was reused for unlisted finishing salt, a contextual salmon mention
  was treated as use, measured brine water was reused as fresh rinse water, and optional fresh garnish
  chile leaked into sauce aromatics. V4 tracks private per-build row use, requires explicit grounded
  reuse, preserves purpose/form/group evidence, and abstains for unlisted/fresh process material. Its
  read-only production baseline is intentionally more conservative than v3: 459 mapped / 518 unmapped
  instructions and 1,040 ingredient references across the same 187 eligible recipes. Every eligible
  recipe, all 1,040 references, and all 518 safe omissions were reviewed; false-positive mappings and
  recipes were both zero. Bounded unchanged prompt-v2 validation found 28/28 accepted additions
  correct, with 19 exact repeats, one safe-omission difference, and zero unsafe differences. Runtime
  now accepts only deterministic-v4/hybrid-v4 maps; v1/v2/v3 maps fail closed. All three historical
  manifests are **NOT AUTHORIZED**. No v4 manifest exists, and the next full hybrid-v4 audit remains a
  separate read-only session. See
  `docs/audits/cooking-step-mapping-v4-remediation-validation-2026-08-26.md`.
- **The fresh 2026-08-26 full production hybrid-v4 dry run is READY FOR BACKFILL APPLY, but no
  backfill occurred.** The immutable read-only audit ran at Git SHA
  `abd3e82e8d64ca4dd5dde6ca754f5d4260411525` with behavior fingerprint
  `d0580cf952d58595b4eb8dc0c81212900357e928817f07a18fddff72d4d02ced`, schema 1, parser
  `recipe-content-v1`, deterministic-v4/hybrid-v4, prompt v2, `openai/gpt-5.6-luna`, and
  temperature 0. A final live reread confirmed the same source hashes and frozen behavior.
  Production still contained 236 shared recipes, zero persisted cooking-step maps, 187 eligible
  recipes, and the same 49 source/parser exclusions. Exact byte-equivalent exhaustive v4 evidence
  remained valid for all 187 eligible recipes and all 1,040 deterministic references: 1,040 safe
  mappings, 518 safe omissions, and zero false-positive mappings or recipes. The full primary pass
  made 94 Gateway requests (zero retries/failures), accepting 45 ingredient associations, 26
  prepared components, and 2 usage qualifiers. Across the primary pass and 50 stability reruns,
  all 134 accepted semantic relationships were manually reviewed: 134 correct, zero ambiguous,
  zero incorrect. Reviewed stability was 46 exact, 1 semantically stable, 3 safe-omission
  differences whose primary candidates were explicitly approved, zero unsafe material differences,
  and zero errors. Final classification is 187 READY / 0 REVIEW / 49 EXCLUDED / 0 ERROR / 0
  EXISTING_MAP. The immutable manifest is
  `docs/audits/cooking-step-mapping-dryrun-v4-2026-08-26.json`, SHA-256
  `b07208384369183e70782f2e017fcea141d9436d43d7ea523133c72cd6435a88`.
  This audit authorizes only creation of a separate manifest-SHA-locked apply workflow. That future
  workflow must make zero AI calls, perform zero mapping recomputation, fail closed on live
  existence/map-absence/source-hash/validator preconditions, and write only the exact approved
  `cookingStepIngredientMap` candidate. Firestore remained read-only throughout this audit. See
  `docs/audits/cooking-step-mapping-dryrun-v4-2026-08-26.md` and
  `docs/audits/cooking-step-mapping-semantic-review-v4-2026-08-26.json`.
- **The exact v4 existing-corpus backfill was applied on 2026-08-26; maps remain source-bound.** The
  immutable manifest SHA-256 was
  `b07208384369183e70782f2e017fcea141d9436d43d7ea523133c72cd6435a88`; 187 maps were written and
  zero READY rows were skipped. The 49 source/parser-excluded recipes received no writes and remain
  deterministic-v4 runtime fallback only. Any later effective content change that alters the parsed
  source hash invalidates a persisted map at runtime. Personal content overrides likewise keep the
  shared persisted map only when canonically source-equivalent and otherwise safely fall back to
  deterministic-v4; override-specific maps remain pending. See
  `docs/audits/cooking-step-mapping-v4-apply-2026-08-26.md`.
- **Wave 1A repaired the zero-collateral parser subset; remaining source/data defects are still
  excluded.** The 2026-08-26 implementation was simulated against all 236 live recipes by comparing
  the immutable pre-change parser with the new parser on one production snapshot: 200 `NO_CHANGE`, 36
  expected excluded-recipe improvements, and 0 unexpected changes. All 187 persisted-map recipes kept
  byte-identical ingredient arrays, instruction arrays, and canonical source hashes, with 0 stored-hash
  mismatches or map invalidations; `recipe-content-v1` therefore remains valid. The 28 parser-only rows
  are parse-clean. Twenty-one recipes remain excluded: the six mixed parser/data rows, seven data-only
  rows, five reimports, Maple Pecans manual-source recovery, and two product decisions. No recipe or map
  was written, and newly parse-clean recipes still require fresh sourceHash-bound mapping generation,
  semantic review, and a later separately authorized apply. Generic NOTES, Tip, and first-person
  terminators remain prohibited. See
  `docs/audits/excluded-recipe-parser-wave1a-validation-2026-08-26.md`.
- **Wave 2 repaired all six mixed parser/data recipes with content-only, source-derived writes.**
  `chicken-enchiladas`, `chicken-stew`, `couscous-salad-with-lime-basil-vinaigrette`,
  `creamy-cauliflower-soup-with-rosemary-olive-oil`, `pepper-steak`, and `pork-fried-rice` were
  reserialized from their exact existing production text after a 6 READY / 0 SKIP immutable dry run
  (manifest SHA-256 `04108a7264db428862c7d5c52da0c3191f005ad138edb5bf290dba7ec292b151`).
  Audit-proven chrome/metadata was removed, useful storage/tip/note text was moved outside the
  Cooking Mode ingredient/instruction spans, and no ingredient, quantity, method, or other recipe
  fact was invented. One preconditioned batch updated only `recipes/{id}.content`; exact readback
  confirmed 6/6 content and parse matches, zero non-content field changes, zero persisted-map
  changes, zero mapped-recipe changes, and zero writes outside the six authorized IDs. All six still
  have no `cookingStepIngredientMap`, and the post-apply planner returned zero write candidates.
  Fifteen recipes remain source/data-excluded. Fresh mapping generation, semantic review, and apply
  remain explicitly deferred to the later consolidated mapping tranche. See
  `docs/audits/excluded-recipe-wave2-apply-2026-08-26.md`.
- **Wave 3 repaired all seven recoverable data-only recipes from stored evidence only.**
  `chana-masala`, `dads-chili`, `easy-chicken-ramen`,
  `lemon-herb-pasta-salad-with-marinated-chickpeas`, `lemongrass-chicken`, `mole-poblano`,
  and `tuscan-bean-soup` were mechanically reserialized after a 7 READY / 0 SKIP immutable
  dry run (manifest SHA-256 `7e3cfeef142e9d42d4e751b5f3c7051ec920e28d44ba61b6665fa57ecce61c0b`).
  Every substantive proposed line has line-level provenance to exact live source fragments; no
  ingredient, quantity, instruction, or other recipe fact was invented. The pasta salad's exact
  existing `one 14 ounce can chickpeas, drained and rinsed (DeLallo)` line was restored to the
  ingredient span. One update-time-preconditioned batch changed only `recipes/{id}.content`.
  Readback confirmed 7/7 exact content and parse matches, zero non-content changes, zero unexpected
  maps, and zero writes outside the authorized set. All 187 previously mapped recipes retained
  identical ingredient arrays, instruction arrays, source hashes, and persisted maps. No AI or
  cooking-map generation/persistence ran, and the post-apply immutable planner returned zero write
  candidates. Eight recipes remain excluded: five reimports, Maple Pecans manual-source recovery,
  and two product decisions. The 41 recipes made clean by Waves 1A–3 require one later consolidated,
  fresh-live-source mapping audit/review/apply tranche. See
  `docs/audits/excluded-recipe-wave3-apply-2026-08-26.md`.
- **The recovered 41-recipe hybrid-v4 mapping dry run is NOT READY FOR MAPPING APPLY.** The
  read-only 2026-08-26 audit used exact live content for the 28 Wave 1A, six Wave 2, and seven
  Wave 3 repairs at Git SHA `8cee451f5a82256f302cae869cd16f6e910c8336` and behavior fingerprint
  `57e7f102127ac3401e976e62e94f4f9923975d6a53da34eb360d6b0bfdeb83fd`. All 41 sources
  matched their completed repair evidence, were map-free, and produced structurally valid fresh
  source-bound candidates. Exhaustive review of 267 deterministic references and 114 omissions
  found 260 safe mappings but seven false positives in seven recipes: wrong-group or consumed-row
  salt/chile/garlic/onion reuse, unlisted egg-boiling water, a generic finished-dish `chili`
  collision, and incorrect soy-sauce partial-use text. The 27 AI-eligible recipes received one
  primary prompt-v2 request and one stability rerun each. Of 34 accepted relationships across both
  runs, 32 were correct and two were incorrect: both selected the already-consumed vinaigrette salt
  for final salad seasoning. Stability was 25 exact, two manually approved safe-omission
  differences, and zero unsafe material differences. The immutable 41-row manifest contains 34
  `READY`, seven `EXCLUDED`, and zero `REVIEW`/`ERROR`/`EXISTING_MAP` rows, SHA-256
  `289759234b88c4d29b18fe42a7f67f2e18473cc9285dd5df4ef9ced798ca1716`; its executive
  verdict blocks every apply because the deterministic and AI semantic gates failed systemically.
  A final live reread passed 34/34 structural/sourceHash preconditions for the independently safe
  rows, and all 187 existing persisted maps remained valid and unchanged. Recipe writes, map writes,
  and Firestore mutations were zero. Remediate and revalidate mapping behavior separately, then rerun
  the complete 41-recipe audit from fresh live content; do not use this manifest for apply. See
  `docs/audits/recovered-recipes-mapping-v4-dryrun-2026-08-26.md` and
  `docs/audits/recovered-recipes-mapping-v4-semantic-review-2026-08-26.json`.
- **Recovered-recipe mapping v5 remediation passed, but apply remains blocked pending a fresh full
  audit.** The seven deterministic failures and repeated AI vinaigrette-salt failure were reproduced
  before editing and resolved with general row-availability, group/component, process-material,
  compound-name, and exact mixed-quantity rules. The final fresh live deterministic-v5 pass reviewed
  41/41 recipes, 295/295 references, and 111/111 fully unmapped instructions with zero false-positive
  mappings or recipes. The authoritative hybrid-v5 validator rejected consumed vinaigrette salt in
  focused primary/repeat tests and both bounded live runs. The 26-recipe prompt-v2 validation reviewed
  25 accepted relationships as correct, with 23 exact stability, three safe omission differences, and
  zero unsafe differences. All 187 persisted v4 maps still match live hashes, validate structurally,
  and resolve as persisted with zero fallback; they were not rewritten or migrated. The historical
  recovered-v4 manifest remains failed evidence only. No new manifest was created and recipe, map, and
  Firestore writes were zero. See
  `docs/audits/recovered-recipes-mapping-v5-remediation-validation-2026-08-26.md`.
- **Recovered 41-recipe mapping v5 dry run is done and READY FOR MAPPING APPLY.** The final
  read-only audit regenerated every candidate from fresh live content at Git SHA
  `52157d937b78a1cef41e95c0882285c1234150cd` and behavior fingerprint
  `33b4cf11faa559c8c5f7e291d152f6675031984ff8897da92c5cab30f5a7374b`. All 41 Wave
  1A–3 recipes were source-clean, map-free, and source-bound. Exhaustive deterministic-v5 review
  confirmed 295/295 mappings and 111/111 fully unmapped instructions safe, including all seven
  former failures, with zero false positives. All 26 AI-eligible recipes received one fresh
  prompt-v2 primary request and one complete stability rerun; 25/25 accepted relationships across
  both runs were correct, the consumed vinaigrette-salt relationship was rejected twice, and
  stability was 23 exact plus three manually confirmed safe-omission differences with zero unsafe
  differences. Final live reread passed 41/41 candidates. The immutable sorted 41-READY-row v5
  manifest is `docs/audits/recovered-recipes-mapping-v5-dryrun-2026-08-26.json`, SHA-256
  `5d4ddaa10c788f9192ae74a5887859bc2847496706461b655752d86e62741170`; its semantic evidence is
  `docs/audits/recovered-recipes-mapping-v5-semantic-review-final-2026-08-26.json`. All 187 persisted
  v4 maps still match live hashes, validate, and resolve without fallback. Recipe writes, map writes,
  and Firestore mutations were zero. Recovered map apply is ready only through a separate immutable-
  manifest-SHA-locked, zero-AI, zero-recomputation workflow; the failed recovered-v4 manifest remains
  historical and unauthorized.
- **Recovered 41-recipe v5 map apply is complete.** The exact manifest SHA
  `5d4ddaa10c788f9192ae74a5887859bc2847496706461b655752d86e62741170` wrote all 41 candidates
  in one field-only batch. Readback found 41 exact maps, 41 matching source hashes, 41 validator
  passes, zero non-map differences, zero changes to the original 187 v4-map documents, and zero
  changes to the eight unresolved recipes. The post-apply dry run planned zero writes and classified
  all 41 rows as `MAP_ALREADY_PRESENT`. Production intentionally contains 187 reviewed v4 maps plus
  41 reviewed v5 maps; runtime supports both, and the remaining eight recipes have no persisted map.
  No AI or mapping generation ran. See
  `docs/audits/recovered-recipes-mapping-v5-apply-2026-08-26.md`.
- **The full 228-recipe Cooking Mode completeness audit requires recall remediation.** Prior mapping
  audits exhaustively protected precision of accepted references and reviewed "safe omissions," but
  they did not independently construct a per-step expected map and therefore did not adequately measure
  recall. The 2026-08-26 read-only audit reproduced the exact effective runtime path (shared recipe +
  owner content override -> canonical parser -> runtime persisted-map validation/fallback -> rendered
  ingredient indexes), browser-verified the three reported recipes, ran two independent blind
  `openai/gpt-5.6-luna` reviews for every mapped recipe, and adjudicated every discrepancy. All 228
  recipes had at least one discrepancy, so the no-discrepancy control population was empty and all 228
  instead received full adjudication. Results: **TP 1,375 / FP 12 / FN 2,677; precision 99.13%; recall
  33.93%; F1 50.56%**. Explicit-active-use recall is 1,355/3,528 (38.41%); CRITICAL-ingredient recall
  244/980 (24.90%); seasoning/herb recall 529/1,445 (36.61%); prepared-component recall 27/663
  (4.07%). Every mapped recipe has a confirmed omission; 736 missing associations are CRITICAL and 801
  HIGH. The reported failures reproduce exactly: Steak Bites Step 1 omits potatoes and Step 2 omits
  steak; Caprese Step 1 omits mozzarella; Grilled Zucchini/Squash Step 2 omits Italian herbs and pepper
  (and also yellow summer squash). Persisted v4 runtime rows measured TP 1,051 / FP 9 / FN 2,019
  (99.15% precision, 34.23% recall); persisted v5 rows TP 298 / FP 1 / FN 624 (99.67%, 32.32%); four
  override-driven deterministic-v5 fallbacks TP 26 / FP 2 / FN 34 (92.86%, 43.33%). Of the 2,677
  omissions, 1,965 were on steps not eligible for the current AI pass; current deterministic-v5 would
  recover only 23 and still miss 2,654. Dominant causes are persisted-map false negatives (2,643),
  deterministic steps classified resolved too early / AI never eligible (1,965 each), active-use misses
  (464), seasoning misses (372), prepared-component overrestriction (320), and group-scope
  overrestriction (227). Either blind reviewer found 2,675/2,677 confirmed omissions and both found
  2,575, supporting a future whole-recipe AI completeness pass followed by deterministic safety
  validation; regeneration/manual cleanup alone is insufficient. Firestore, recipe, map, parser, and UI
  mutations were zero. See `docs/audits/cooking-mode-completeness-audit-2026-08-26.md`, the per-recipe
  JSON evidence, and the review-only remediation candidates.
- **The 2026-08-27 whole-recipe completeness v6 focused validation failed the release gate.** The live
  read-only corpus had advanced to 237 shared / 229 mapped / eight unmapped recipes (187 v4 plus 42 v5);
  the post-audit `5-ingredient-hot-honey-chicken` map was excluded from the 228-recipe adjudicated
  benchmark rather than assigned invented truth. A source-hash-matching 36-recipe sample exercised four
  bounded one-call completeness prompt/validator variants. The final candidate measured TP 729 / FP 16 /
  FN 139, 97.85% precision, 83.99% recall, 94.60% explicit-active-use recall, 89.36% CRITICAL recall,
  77.42% HIGH recall, 82.18% seasoning/herb recall, and 1.82% prepared-component recall. All six named
  regression associations were present, but every release gate failed; 116 remaining omissions were AI
  misses and 23 were correct proposals rejected by validation. Across all bounded iterations, 246 model
  calls used 556,278 tokens. Therefore the full 228-recipe run, immutable manifest, migration prompt,
  production activation, commit, and push were not authorized. Production mutations were zero. See
  `docs/audits/cooking-mode-completeness-v6-focused-validation-2026-08-27.md`.
- **The 2026-08-27 source-grounded semantic-map v7 focused validation also failed the release gate.**
  The exact same 36-recipe, source-hash-matching focus population was reconstructed from the
  authoritative adjudicated benchmark, and every v6 FP/FN/validator rejection/component miss was
  preserved in `docs/audits/cooking-mode-v7-focused-failure-matrix-2026-08-27.md`. Two bounded fresh
  one-call prompt passes were run read-only. The final pass measured TP 649 / FP 10 / FN 219, 98.48%
  precision, 74.77% recall, 85.00% F1, 87.35% explicit-active-use recall, 80.14% CRITICAL recall,
  69.76% HIGH recall, 72.00% seasoning/herb recall, and 38.18% prepared-component recall with 46
  incorrect component labels. The raw semantic plan found 699/868 expected ingredient relationships,
  missed 169, had 647 correct proposals accepted and 52 correct proposals rejected, and still had nine
  incorrect proposals accepted. All six reported omissions were fixed. One plan failed full-step
  coverage and correctly used deterministic-v5 fallback. Across the two complete passes, 72 successful
  model calls consumed 112,492 input and 240,217 output tokens (352,709 total); one additional request
  failed at strict structured-schema transport before generation. Firestore recipe/map writes were zero.
  Per the hard gate, stability, the full 228 run, post-audit recipe adjudication, manifest/SHA, migration
  prompt, production activation, commit, and push were not authorized. See
  `docs/audits/cooking-mode-semantic-v7-focused-validation-2026-08-27.md`.
- **The 2026-08-27 exhaustive ingredient×step matrix v8 focused validation failed the release gate.**
  Exact V6/V7 failures were reconstructed into the machine-readable
  `docs/audits/cooking-mode-usage-matrix-v8-design-input-2026-08-27.json` before implementation. One
  fresh blind matrix call ran for each of the same 36 source-hash-matching recipes; all 36 calls
  completed and used 55,814 input / 145,659 output / 201,473 total tokens. Raw matrices classified
  758/868 expected ingredient relationships `USE_NOW`, incorrectly classified 110 expected uses as
  `NOT_THIS_STEP`, proposed 55 incorrect uses, and abstained on zero. The validator accepted 380/758
  correct uses, rejected 378/758 correct uses, rejected all 55 incorrect uses, and preserved all 25 v6/v7
  ingredient false-positive regressions. Five whole matrices correctly failed structural validation.
  The additive candidate measured TP 383 / FP 1 / FN 485, 99.74% precision, 44.12% recall, 61.18% F1,
  58.64% explicit-active-use recall, 42.55% CRITICAL recall, 42.34% HIGH recall, 44.00%
  seasoning/herb recall, and 2.42% prepared-component recall with one component false positive. All six
  named regressions passed, but every release-quality metric failed. The primary blocker is AI
  classification recall: even perfect validation of the raw decisions could reach only 87.33% overall
  ingredient recall; component modeling and validator overrejection are additional blockers. Firestore
  recipe/map writes were zero. Per the hard gate, stability, the full 228 run, manifest/SHA, migration
  prompt, production activation, commit, and push were not authorized. See
  `docs/audits/cooking-mode-usage-matrix-v8-focused-validation-2026-08-27.md`.
- **The 2026-08-28 dual-blind consensus v9 focused validation failed the release gate.** The exact audit
  reviewer architecture did not reproduce at the required focused level: reviewer union recall was
  833/868 (95.97%) versus the 99.5% gate, with 35 relationships missed by both. One four-relation recipe
  repeatedly failed arbiter structured output and fell back safely. The larger blocker was downstream
  adjudication: 108 correct candidates were rejected, four were unavailable, and nine incorrect candidates
  were accepted. The narrow hard-safety implementation was also still overbroad, rejecting 65 correct
  arbiter accepts (32 negative/deferred-evidence, 13 quantity, six consumed-row, six component-leakage,
  four fresh-process, and four compound-name classifications) while blocking zero incorrect accepts.
  Final metrics were TP 657 / FP 9 / FN 211, 98.65% precision, 75.69% recall, 85.80%
  explicit-active-use recall, 83.69% CRITICAL recall, 68.55% HIGH recall, 74.55% seasoning/herb recall,
  and 31.52% prepared-component recall with 16 component false positives. All six
  named UI omissions passed; historical ingredient false-positive coverage was 66/72 unique cases and
  the 52 positive validator regressions passed only 44/52. Focused validation used 113 successful model
  requests and 459,934 tokens including structured-output retries; normal production code remains capped
  at exactly three calls and was not committed. Do not iterate another architecture until reviewer misses,
  arbiter false decisions, and each overbroad safety family are analyzed independently. See
  `docs/audits/cooking-mode-consensus-v9-focused-validation-2026-08-28.md` and
  `docs/audits/cooking-mode-consensus-v9-regression-input-2026-08-28.json`.
- **The 2026-08-28 V9 recall root-cause investigation isolated multiple independent bottlenecks.** All
  35 fresh reviewer-union misses were found by at least one stored original audit reviewer (32 by both),
  even though the reviewer system and user prompts are byte-identical and the ingredient schema/model/
  temperature/timeout are unchanged. In a bounded exact-contract repeat over ten recipes, 30/35 target
  relationships returned 4/4, one returned 1/4, and four returned 0/4, proving both temperature-zero
  nondeterminism and a smaller stable interpretation tail. Review voting alone measured A 780 TP / 20 FP,
  B 816/17, intersection 763/9, and union 833/28. The arbiter independently reduced the executable
  candidate result to 722 TP / 9 FP (including recipe 190 deterministic fallback), while current hard
  safety alone reduced the complete deterministic+reviewer pool to 714 TP / 28 FP; the full stack remained
  657/9. The arbiter false-rejected 64/763 correct 2/2 relationships and 44/70 correct single-reviewer
  relationships. Every one of its nine false accepts passed all hard-safety checks; all were relationships
  deterministic-v5 had conservatively avoided. The 65 safety false rejections came from lexical rules that
  lack grammatical-scope, quantity-allocation, lifecycle, and component-establishment state. Prepared
  components independently finished at 52/165 recall with 16 false positives. Recipe 190 is not a size
  limit: its 2,143-byte/four-decision arbiter request succeeded once and failed structured parsing three
  times in four bounded repeats after the original two failures. No model revision metadata or raw failed
  response is exposed, so no provider model change is provable. Redesign the arbiter subsystem next, define
  lifecycle/component state before rewriting hard safety, and harden structured transport independently;
  this diagnosis does not authorize V10 or production behavior changes. Firestore/map/recipe writes were
  zero. See `docs/audits/cooking-mode-recall-root-cause-analysis-2026-08-28.md` and its JSON evidence.
- **The 2026-08-28 V10A frozen-candidate arbiter improved recall but did not protect precision.** The exact
  deterministic-augmented V9 pool is 863 ingredient candidates, not the 861-member reviewer union:
  833 correct and 30 incorrect. Candidate-centric micro-batching eliminated observed structured-output
  failures across 107 logical batches and recipe 190 succeeded 4/4, but the minimal arbiter accepted
  828/833 correct and 20/30 incorrect candidates. It recovered 107/108 prior false rejections while
  rejecting none of the nine prior false accepts. Disagreement-only arbitration reached 831 TP / 20 FP /
  2 candidate FN and used 91 AI decisions; it is not dominated by the no-AI vote strategies, but it fails
  the zero-FP requirement. Current hard safety then removes 73 correct arbiter accepts and none of the 20
  false accepts. Prepared-component identity remains separate and poor. Continue isolated arbiter error
  analysis; do not activate V10 or carry current safety forward. See
  `docs/audits/cooking-mode-arbiter-v10a-analysis-2026-08-28.md`.
- **The 2026-08-28 V10B risk facts still cannot separate passive constituents from active continuing
  use.** Risk routing covered all 30 frozen incorrect candidates, but the state-aware arbiter accepted
  passive salt/oil/seasoning constituents during later roast/simmer/serve operations for the same reason
  it correctly accepted principal ingredients during continuing cooking. It rejected 13/20 target false
  accepts but also rejected 85 correct candidates. Before another prompt experiment, represent the
  instruction's active target and conservative component membership at ingredient-row granularity. Also
  keep quantity facts row-scoped: punctuation-stripping turned `1.5`, `3/4`, and Unicode fractions into
  false quantities, while a generic current-instruction quantity could attach to the wrong row. See
  `docs/audits/cooking-mode-v10b-ingredient-precision-analysis-2026-08-28.md`.
- **The 2026-08-28 V10C active-target state repaired quantity facts but still failed the ingredient
  gate.** All nine known quantity regressions passed, including raw decimal/fraction and row-local
  instruction-quantity scope. V10C rejected 18/20 target false positives, but its final 669 TP / 2 FP /
  164 FN result missed both zero-FP and 99.5%-recall requirements. Generic “taste and adjust seasoning”
  still falsely activates the already-listed salt/pepper rows, while valid unnamed continuation is
  over-classified as passive carry (116 correct rejections used `PASSIVE_COMPONENT_CONSTITUENT`). See
  `docs/audits/cooking-mode-v10c-active-target-analysis-2026-08-28.md`.
- **The 2026-08-28 V10D principal-target/generic-seasoning pass reached zero-FP but recall is capped
  far below gate by categories outside its scope.** The V10C ratatouille salt/pepper false accepts are
  benchmark-consistent (salt/pepper's `CORRECT` link is only the row's first-combination instruction;
  generic seasoning language afterward correctly does not re-trigger it) — confirmed by checking every
  generic-seasoning instruction in the frozen population (there are only two). A truth-blind
  principal-target/alias/timeline/generic-seasoning contract, with continuation eligibility requiring
  zero prior established component membership, reached 642 TP / 0 FP / 191 FN, 100% precision, 20/20
  target-FP protection, and kept 9/9 quantity repairs — but only 77.07% candidate recall (gate is
  99.5%) and historical `LOCKED_TRUTH` protection fell to 4/12 (from V10C's 9/12). The 164-FN taxonomy
  shows only 11 were `PRINCIPAL_TARGET_CONTINUATION`; the bulk (49 `COLLECTIVE_CONTINUATION`, 87
  `OTHER`, 13 misclassified passive-carry) need a different semantic layer before further architecture
  work. Prepared-component establishment/reuse, final production architecture, and persisted-map
  migration remain pending and separate. Production stays on v4/v5; V6–V10 are nonproduction. See
  `docs/audits/cooking-mode-v10d-principal-target-analysis-2026-08-28.md`.
- **V10D's "zero prior component membership" continuation gate is the actual recall blocker, not a
  missing semantic category.** The 2026-08-28 V10E read-only taxonomy pass reclassified all 191 V10D
  false negatives into 10 source-grounded classes (dominant: `DISH_STATE_CONTINUATION` 58/191 30%,
  `PRONOUN_OR_DEICTIC_REFERENCE` 55/191 29%, `SERVING_OR_GARNISH_ACTION` 20/191 10%; zero rows needed
  an `OTHER`-style fallback). 31/58 (53%) of the dominant class already carry non-empty V10C
  `componentMembership` at rejection time, and 14 componentKey labels (e.g. "sauce", "chicken
  skewer", "slaw", "spice mix") recur on both the FN population (benchmark says stay active) and the
  locked `historicalRegression` false-positive-risk population (should not) — so component-membership
  *existence* cannot discriminate; component-membership *kind* (generic bulk/mixture tag vs. a truly
  isolated sub-component) can. Benchmark truth is consistent; the heuristic is not. Recommended next
  subsystem: a per-recipe-instance active-object graph, not another row-level boolean heuristic. See
  `docs/audits/cooking-mode-v10e-remaining-fn-taxonomy-2026-08-28.md`.
- **A narrow, deliberately small active-object rescue rule cleared its own bounded go/no-go gate
  (V10F-Lite, 2026-08-28).** Against a 51-case deterministic challenge set drawn from
  already-adjudicated V10A/V10D/V10E evidence (20 positives, 11 negative leakage cases, 20 locked
  target false positives), the narrow rule reached 90.00% `DISH_STATE_CONTINUATION` recovery,
  100.00% `PRONOUN_OR_DEICTIC_REFERENCE` recovery, 100% precision (0/31 false accepts), and 20/20
  target-FP protection, with 6 flat signal checks and 0 recipe-specific exceptions. Verdict **GO —
  SIMPLE ACTIVE-OBJECT RESCUE WARRANTS FULL FROZEN VALIDATION**. This authorizes only running the
  same unexpanded rule against the complete existing frozen candidate benchmark next — not
  expanding the rule, not a new taxonomy pass, not production integration. Diagnostic-only: zero
  production/Firestore/AI/mapping-code mutation. See
  `docs/audits/cooking-mode-v10f-lite-active-object-go-no-go-2026-08-28.md`.
- **The V10F-Lite active-object rescue rule did not generalize from its 51-case challenge set to the
  full 863-candidate frozen benchmark (V10G, 2026-08-28; final).** Applied rescue-only, byte-identical
  (SHA-256 verified), to every V10D REJECT: 773 TP / 0 FP / 60 FN, 100% precision held, recall
  77.07% → 92.80%, 0 new false positives across all 30 frozen incorrect candidates, 20/20 target-FP
  and 9/9 quantity-regression protection held. `DISH_STATE_CONTINUATION` cleared its bar at 96.55%
  (56/58), but `PRONOUN_OR_DEICTIC_REFERENCE` fell short at 83.64% (46/55) against the required 85% —
  the 10-case challenge subset (100% recovery) did not represent the full 55-case population. Cause:
  the rule's establishing-instruction check needs an earlier instruction to literally name an
  ingredient's own key token, which fails whenever a recipe narrates several distinct ingredients
  under one generic collective word (e.g. "spices" standing in for cumin/basil/thyme/oregano) rather
  than naming each one. This is a token-matching ceiling, not a mislabeled benchmark. Verdict **FAIL —
  ACTIVE-OBJECT RESCUE DOES NOT GENERALIZE**; recommendation **STOP ACTIVE-OBJECT DETERMINISTIC
  REFINEMENT — REASSESS AI-AT-INGESTION ARCHITECTURE** (the original two-reviewer union recovered
  ~99.93% of confirmed omissions, for scale). The rule was never modified after seeing full-benchmark
  results. Zero production/Firestore/AI/mapping-code mutation; production remains v4/v5. See
  `docs/audits/cooking-mode-v10g-active-object-full-frozen-validation-2026-08-28.md`.
- **Cooking Mode's next architecture is reviewed AI-at-ingestion, not another deterministic
  semantic mapper.** The 2026-08-28 reassessment selected two blind reviewer proposals → union →
  versioned deterministic evidence/risk routing → human review of uncertainty → immutable approved
  source-bound map. Agreement alone is unsafe (9 frozen and 19 full-corpus intersection false
  positives); disagreement and semantic risk must route to review, not automatic rejection. V10G's
  zero-FP behavior remains useful only as candidate safe-accept/prioritization evidence until an exact
  standalone routing contract is frozen and validated. For the existing 228-recipe corpus, use a
  stricter one-time complete map/source review before the established manifest-SHA-locked apply
  workflow. Do not call AI, recompute candidates, or substitute values during production apply. See
  `docs/audits/cooking-mode-mapping-architecture-reassessment-2026-08-28.md`.
- **The V1 Cooking Mode review-routing contract favors measured precision over the earlier low-review
  projection.** The selected standalone class is both reviewers accepting with complete V1 evidence
  and no V10B risk: 382/861 auto-accepted, 382 TP / 0 FP, while 479/861 require review across 34/36
  frozen recipes (14.09 items per affected recipe). Agreement-only is unsafe (nine FP); allowing
  single-reviewer low-risk candidates gains only four items; and the recorded 773/0 V10G frontier is
  not deployable routing because its V10D baseline used AI arbitration. Also keep precision and
  discovery completeness separate: both reviewers missed 35/868 frozen truth relationships, so
  candidate routing alone does not authorize activation. `AUTO_REJECT` remains structural-only,
  missing reviewers/evidence fail closed, and prepared components remain separately gated. See
  `docs/architecture/cooking-mode-review-routing-contract.md`.
- **Cooking Mode mapping generation is now wired into recipe ingestion, but no production edit path
  exists to actually trigger the edit branch (2026-08-29, Implementation 6).** `createRecipe()`
  (`lib/recipes.ts`) is a transactionally create-only write used by the two Discover finalization
  paths; Queue reuses the same transaction helper while atomically recording publication. These are
  the three new-recipe finalization call sites (Queue publish, Discover "Generate a recipe" save, Discover "Save to my collection"
  from a plan suggestion) — **there is no current UI path that mutates an already-published shared
  recipe's `content`.** `RecipeEditModal.tsx`'s "Save changes" writes only `meta.overrides` (a
  per-user shadow of the shared recipe, §4 domain invariant 6) and the shared `nutrition`/servings
  fields; it never touches the shared `content` field the mapping source is parsed from. The new
  ingestion trigger (`generateAndPersistCookingModeMappingProposal`,
  `lib/cookingModeMappingIngestion.ts`) is therefore exercised today only by the three new-recipe
  sites — its edit-safety (Phase 9-11 of the task: same-revision no-op, different-revision new
  proposal, old approved map/pointer left untouched) is real and tested (`tests/cookingModeMappingIngestion.test.ts`)
  but has no current production caller for the edit case. When a future task adds a shared-content
  edit surface, call the same trigger after that save — do not build a second orchestration path.
  Do not add an edit UI/route as part of resolving this note; it is documentation, not a backlog item.
  See §3 `mappingProposals`, §7 Feature Backlog, and architecture-contract §27.
- **Mapping generation runs concurrently with nutrition on publish, not sequentially, and neither
  blocks the other or the recipe save.** All three new-recipe call sites now fire
  `computeAndStoreNutrition` and the new `triggerCookingModeMappingGeneration` (`lib/recipes.ts`)
  via `Promise.allSettled` right after create-only publication succeeds. Both helpers already never throw
  (nutrition flags `needs_calc`; mapping returns `null` and logs) — publish completion never waits
  on mapping generation succeeding, and a slow/failed mapping call never delays or fails nutrition
  or the recipe's own already-completed save. The mapping call uses a 90s client-side timeout
  (`MAPPING_GENERATION_TIMEOUT_MS`) — shorter than the route's own `maxDuration = 280` on
  `/api/mapping/generate` — so the publish flow gives up waiting well before the platform would;
  because Vercel serverless functions are not killed by a client disconnect, the server-side
  generation still runs to completion and persists the proposal even if the browser stopped
  waiting for it, so a later `/mapping-review` visit can still discover it. No new UI state was
  added — the existing "Computing nutrition…" publish-stage indicator simply covers a slightly
  longer window when mapping happens to be the slower of the two.
- **`/api/mapping/generate` reuses `verifyAdminToken`, matching every other Cooking-Mode-mapping-
  writing route.** This is a stricter boundary than ordinary recipe publication (`createRecipe` itself
  has no admin check) — deliberate per the task brief, since mapping generation performs paid AI
  calls and writes shared catalog workflow state. In practice this app has exactly one user who is
  also the sole admin (§1), so this is not currently observable as a restriction, but a future
  second non-admin account could publish a recipe whose mapping never gets generated (client-side
  the trigger call simply 401s, is caught, logged, and ignored — the recipe still publishes fine).
- **Mapping-proposal idempotency is revision-keyed, not "new vs. edit"-branched.** `recipeRevision`
  (and therefore `proposalId`) is a pure function of the recipe's current parsed ingredients/
  instructions/parser version (architecture-contract §3/§16) — `generateAndPersistCookingModeMappingProposal`
  has no "is this a create or an edit" conditional at all. A metadata-only change (or, currently,
  any resubmission of literally unchanged content) reproduces the exact same `proposalId`, so it is
  read back and reused (`REUSED_EXISTING`, zero AI calls) rather than regenerated; only a change to
  the parsed ingredient/instruction arrays or the parser version yields a new `proposalId`, which
  always generates fresh and never touches the prior revision's proposal/candidates/approved map. A
  `WRITING`/`FAILED` header at that exact identity (an interrupted prior attempt) is not trusted and
  falls through to a fresh generation attempt; `saveMappingProposal`'s existing conflict detection
  still protects against two attempts disagreeing on immutable generation content.
- **Pilot corpus remediation is NO-GO because completeness review cannot correct an `AUTO_ACCEPT`
  false positive and the observed review burden is operationally excessive (2026-08-29).** The exact
  8-recipe pilot generated all five fresh same-revision proposals successfully (11 visible reviewer
  attempts, including one recovered Reviewer-B retry), but routed 352/447 reviewer-union candidates
  to human review (78.75%; 50.29 items per affected recipe versus the 14.09 benchmark). Mole Poblano
  alone produced 206 review-required candidates and one authoritative known-truth false positive in
  the `AUTO_ACCEPT` set: ingredient row 14 (`¼ Teaspoonanises seeds`) on instruction index 7, whose
  text acts only on sesame seeds. `/mapping-review` completeness review displays auto-resolved rows
  but exposes only Add, not an override/remove action, and an already-approved recipe has no reopen
  controls; the append-decision service also intentionally accepts only `REVIEW_REQUIRED` or
  `HUMAN_ADDED` candidates. The reused Steak Bites approved map independently contains one known
  false positive (human-added `salt and pepper` on Step 3) that the approved-state UI cannot correct.
  Old v4/v5 maps remained byte-equivalent by audit hash and runtime remained on the old path. Do not
  start remaining-corpus batches. The smallest follow-up is a separately designed, tested successor-
  map correction workflow that can explicitly exclude an `AUTO_ACCEPT` relationship and reopen an
  approved same-revision map without mutating prior immutable artifacts; then rerun this exact pilot
  from its preserved proposals. See
  `docs/audits/cooking-mode-pilot-remediation-2026-08-29.md`.
- **The raw two-reviewer union is below the pragmatic automatic-quality floor (2026-08-29).** A
  precommitted 10-recipe held-out sample excluded the eight pilot recipes, all 36 frozen-benchmark
  recipes, and identifiable V10F-Lite challenge recipes; its 294 adjudicated true relationships were
  source-compatible with current live parsed content before any AI call. Twenty production blind-
  reviewer calls completed on attempt 1. Their raw union scored **294 TP / 342 FP / 0 FN: 46.23%
  precision, 100% recall, 63.23% F1**. CRITICAL, HIGH, and seasoning/herb recall were each 100%, but
  every recipe had false positives and per-recipe precision ranged from 36.49% to 68.42%. The error
  pattern was systemic rather than isolated: 147 component-leakage, 111 lifecycle, and 58 overbroad
  collective-reference false positives dominated the sample. Existing exact-revision reviewer
  evidence did discover all six required original-visible-defect relationships, but that does not
  offset the precision failure. Therefore direct automatic-union persistence is **not** authorized;
  production remains on old mappings and runtime migration remains pending. Do not restart the prior
  perfection-oriented deterministic research series automatically. The next product task is
  **REASSESS PRACTICAL MAPPING QUALITY FLOOR**—decide whether materially lower precision is acceptable
  or the feature should remain on old mappings. See
  `docs/audits/cooking-mode-pragmatic-automatic-quality-validation-2026-08-29.{md,json}`.
- **Additive v4/v5 + V1 `AUTO_ACCEPT` also fails the practical floor (2026-08-29).** The exact same
  frozen 10-recipe reviewer outputs were replayed through the already-implemented V1 evidence adapter
  and router, then unioned by canonical ingredient-step identity with the exact source-current old
  v4/v5 maps. Existing maps scored **103 TP / 0 FP / 191 FN** (100.00% precision, 35.03% recall);
  `AUTO_ACCEPT` alone scored **118 / 15 / 176** (88.72%, 40.14%); the additive candidate scored
  **161 / 15 / 133** (**91.48% precision, 54.76% recall, 68.51% F1**). Although aggregate precision
  clears the 90% floor and all six original visible defects become fixed, recall is below both the
  80% pass floor and 70% conditional floor. More importantly, the 73-relationship augmentation was
  only **79.45% precise** (58 TP / 15 FP): 13 collective-reference errors repeated across Pozole and
  Masala, plus one component-leakage and one lifecycle error, so the no-systemic-error gate also
  fails. CRITICAL/HIGH/seasoning recall all improved additively but remained incomplete. No AI or
  production mutation occurred. Do not roll this strategy across the existing corpus; keep v4/v5 as
  production truth and retain the new workflow only for future recipes, manual corrections, and spot
  checks unless the product owner explicitly chooses more mapping investment. Next product decision:
  **DECIDE WHETHER TO STOP COOKING MODE MAPPING REMEDIATION**. See
  `docs/audits/cooking-mode-additive-practical-quality-validation-2026-08-29.{md,json}`.
- **Cooking Mode ingredient-mapping remediation is closed; promotion is selective/on-demand only
  (2026-08-29).** Corpus-wide remediation and further mapper research are **STOPPED**. The failed
  held-out raw-union/additive results reject automatic bulk rollout, not the review infrastructure.
  New recipes continue to receive mapping proposals; a future recipe or an existing recipe with a
  concrete visible problem may be reviewed/corrected, approved, and then explicitly promoted into
  the existing `cookingStepIngredientMap` runtime field. Every other old recipe remains on its
  current v4/v5 value. Never infer approval as runtime activation, schedule a bulk backfill, or
  resume V11/V12/perfection-threshold research without a new concrete user-visible problem and
  explicit product authorization. The three original defects were fixed and production-verified
  via the exact manifest SHA `eb804ad43b50c42c72f02ab54136ef8d2a5f10a1c84301e4ab7d34a86c512a26`;
  rollback remains exact and hash-guarded. Prepared components remain deferred/separate. See
  `docs/audits/cooking-mode-mapping-remediation-closeout-2026-08-29.md`.
- **USDA search API rejects parenthesized dataType values.** Sending
  `dataType=Survey (FNDDS)` in the querystring intermittently returns nginx HTTP 400
  (~60% observed, load-balancer dependent). `lib/nutritionEngine.ts` therefore never sends a
  parenthesized dataType: ingredient lookups use `SR Legacy,Foundation`; food-name lookups omit
  the param and post-filter results by dataType. Don't "simplify" this back.
- **USDA ingredient search has an intermittent HTML-404 edge response, and malformed ingredient names can
  trigger nginx 400s (M-04 Prompt 4C).** Repeating an identical valid `foods/search` GET can alternate
  between an HTML app-shell 404 and JSON 200; the engine's single retry sometimes recovers, so a 404 is not
  evidence of a stale FDC record. Separately, flat parenthetical removal can leave an unmatched `)` from a
  nested ingredient alternative; those malformed names returned 400 whenever they reached the API backend.
  Fix/sanitize the ingredient name before retrying deterministic 400s. The same investigation confirmed
  that weak token overlap and alias-subset matching can accept nutritionally material semantic mismatches
  (plant-based beef → real beef, edamame/orzo → teff, marinara → cheese ravioli). Do not apply affected
  recomputes merely because confidence is medium or fallback produced a number; see
  `docs/audits/m04-nutrition-apply-readiness-2026-08-22.md`.
- **USDA candidate semantic validation is identity-complete.** Token overlap alone is unsafe: validated
  candidates must contain all non-qualifier food identity tokens, and known contradictions (e.g. chocolate
  for almond milk, teff for orzo, emu/beet greens for chili/green chiles) are rejected. Dried ingredients
  must not use a canned/drained canonical record. Quantity qualifiers before units and comma-separated prep
  clauses are normalized so they do not hide the core noun.
- **Barcode results carry a `basis`; never treat per-100g as a serving.** `/api/barcode-lookup`
  (`lib/nutritionEngine.ts` `lookupFoodByBarcode`) returns `basis: "per_serving" | "per_100g"`.
  Open Food Facts frequently provides only per-100g `nutriments`, and USDA branded `foodNutrients`
  are always per-100g — both come back tagged `per_100g`. The amount entry in `LogFoodSheet.tsx`
  now switches on basis: `per_100g` items take **grams directly** (macros × grams/100), labelled
  "Macros shown per 100 g" — this retired the old ⚠ "1 serving = 100 g" footgun. `per_serving`
  items with a numeric serving size (`serving_grams`, or grams parsed from the `serving_size`
  string) get a **Servings ⇄ Grams** toggle; without one they stay servings-only. The same model
  applies to USDA name search via its `servingGrams` (a fresh `usda` lookup with `servingGrams:null`
  is per-100g; an AI estimate or a re-logged favorite stays per-serving — `null` vs `undefined`
  distinguishes them).
- **No composite Firestore indexes — keep log queries single-field.** `lib/consumptionLog.ts`
  range-filters and orders on the same field (`date`) and does recipe/cook-event filtering
  client-side. A `where(recipe_id)+where(date>=)` query would demand a composite index, which
  this repo doesn't manage (no firestore.indexes.json).
- **Firestore rules block non-Google-auth writes — even admin-minted custom tokens.** Writes to
  `users/{uid}/**` fail PERMISSION_DENIED for custom-token sessions (with or without email
  claims), so client-SDK smoke tests of user-data writes can't run headless. Verify those flows
  in the live app; the admin SDK (API routes) bypasses rules as usual.
- **Compatible-unit grocery merge is direction-asymmetric by design.** `mergeQuantities` always
  converts the *incoming* quantity into the *existing* grocery item's unit before summing, so
  `"1 cup"+"8 tbsp"="1.5 cups"` but the same two lines added in the other order give
  `"8 tbsp"+"1 cup"="24 tbsp"` — whichever unit reached Firestore first wins and stays stable as
  more recipes are added. This is intentional (§5.16), not a bug; do not "fix" it by picking a
  canonical/prettier unit. Historic compound quantities already stored from before 2026-08-23
  (e.g. a legacy `quantity: "1 cup + 8 tbsp"`, `unit: ""` row) are never re-parsed or migrated —
  only new merges get the compatible-unit conversion.
- **`.env.local` private key was paste-mangled once.** `FIREBASE_PRIVATE_KEY` had smart quotes
  (`“…”`) and clipped PEM dashes, making `verifyAuthToken` silently 401 ALL auth-gated routes in
  local dev (prod unaffected — Vercel env was clean). Fixed 2026-06-11. If local API routes 401
  with a valid sign-in, check the key formatting first.
- **Calendar push uses a client-only OAuth token (Batch 6, Option B).** The app holds **no** server-side
  Google credentials. `/api/calendar/push` is a dumb executor; the `calendar.events` access token is minted
  on the client via a Firebase Google **re-auth popup** (`lib/googleCalendar.ts`) on **each** push — Firebase
  keeps no Google refresh token client-side, so a push needs an interactive popup every time and **will fail
  in popup-blocked / standalone-PWA contexts** (normal sign-in uses `signInWithRedirect` there, but the
  calendar token path is popup-only by design for this option). **Prerequisites for it to work at all:** the
  **Google Calendar API enabled** and the **`calendar.events` scope added to the OAuth consent screen** in the
  `malignant-metro` GCP project (the single user is the test user) — these are Google Cloud Console config, not
  in this repo. The scope is requested only on the push, never on browse/sign-in. The app only ever
  updates/deletes event IDs it stored in `weekPlans.calendarEventIds` — **never** a calendar search-and-delete.

- **`scripts/_lib.js` `getAdmin()`/`mintIdToken()` were broken under firebase-admin v14 (fixed).** They
  used the legacy namespaced API (`admin.apps`, `admin.credential`, `admin.auth()`), which v14's CJS
  root export no longer provides. `getAdmin()` now initialises via the modular subpaths
  (`firebase-admin/app`, `firebase-admin/firestore`, `firebase-admin/auth`) — same as
  `scripts/write-sides-batch.js` already did — and returns an object exposing `.firestore()`/`.auth()`,
  preserving the call shape every caller (`_verify-apply.js`, `run-canonical-{apply,dryrun}.js`) already
  used, so no consumer needed changes. `loadEnv()` was unaffected throughout. New scripts should still
  prefer the modular subpaths directly rather than the legacy `require('firebase-admin')` root.

---

## Section 7 — Feature Backlog

Derived from in-code affordances and comments. No `TODO`/`FIXME` markers exist in app code.

| Feature | Priority | Status | Notes |
|---|---|---|---|
| R02 shared navigation and My recipes | — | Released 2026-12-22 | Responsive shell and grid/list. Tonight was accepted in R06. R08 provides same-tab Resume. |
| R02A My recipes refinements | — | Released 2026-12-22 (checkpoint `72e5a10`) | Remember layout and return position, clarify sort, add Fastest and improve mobile spacing and touch targets. |
| R03 Recipe detail and contextual AI | — | Released 2026-12-22 (checkpoint `8db5e52`) | HTML exception extended December 20, 2026. Includes complete-duration filtering. R08 provides same-tab Resume and step questions. R09 includes paired cooking. |
| R05/R05A Discover, recommendations and generation | — | Released 2026-12-22 | R01C HTML exception extended to R05A. Four views, early local chooser, personal facts, private queue path, explicit recipe and week actions, one-use search handoff. R05C isolates history and versions the two affected caches. Owner deferred the independent physical Firefox keyboard check. |
| R06 Meal planning, Tonight and Finish my week | — | Released 2026-12-22 | Checkpoint `281f2324a49e2e8aef98d4ac35cf75775c6e2f67`. Agenda, Tonight and one-use Cooking Mode entry. R08 provides single-recipe Resume. R09 includes paired cooking. |
| R07 Grocery review and shopping | — | Released 2026-12-22 (checkpoint `6802281`) | R01C HTML exception. Trip counts, quick add, pantry, sources, cleanup and explicit rebuild preview. Includes the private planner title accessibility correction and R07B grocery rebuild safeguards. Genuine mobile keyboard and owner-deferred physical Firefox verification remain open. |
| R08 Single-recipe Cooking Mode | — | Released 2026-12-22 | `3e7394c81264ab4244784f3792fc01ed8b31f82a`. Steps, checks, contextual assistant, independent timers, same-tab recovery and explicit coupled completion. |
| R09–R09D Serve together | — | Released 2026-12-22 | R01C HTML exception. Two-dish schedule with missing and waiting steps, compact local times, switching, timers, Resume and explicit retry. Keep native mobile keyboard behavior, physical Firefox, wake locks, background timer alarms, physical device checks open. Independent logging and finish notes remain deferred. |
| R10 comprehensive redesign audit | — | Completed locally | R10-03 and R10-04 resolved by R12. R13 resolved R10-05 through R10-08. R14 closed R10-09 through R10-14 within approved scope. R18 closes R10-01 and R10-02 locally. |
| R11 Nutrition isolation | — | Done locally in R18 | Reopened December 26. Both account-bound dialogs verified with synthetic users. The R16 production restriction remains. |
| R12 Plan and Grocery rebuild integrity | — | Released 2026-12-22 | Continuing R01C HTML exception. Shared review, lifecycle and transaction checks in §5.11. See §6 for collection membership and dispatch limits. Accepted limitations: unrelated concurrent automatic additions, and dispatched transactions cannot be recalled. |
| R13 History freshness, cooking usability and editor accessibility | — | Released 2026-12-22 | Continuing R01C HTML exception. R10-05, R10-06, R10-07 (cooking recovery visibility) and R10-08 each addressed and verified as described in §5 item 30. |
| R14 Final design and usability refinements | — | Released 2026-12-22 | Continuing R01C HTML exception. R10-09, R10-10, R10-11, R10-12, R10-13 and R10-14 addressed as described in §5 item 31. The Plan shortcut remains deferred. Physical device checks remain open. R11 was deferred at release. |
| R15 Independent release audit | — | Completed 2026-12-22 | Verified 12 closures and reproduced both deferred Nutrition defects. |
| R16 Production release | — | Released 2026-12-22 | `6cc6665` verified in production for single-user use. Physical iPhone checks pending. |
| R17 Post-release audit | — | Local candidate only | Diary isolation and day recovery, narrow layouts, recent cooking cutoff, search writes and same-page cooking links. [Audit and decisions](docs/audits/mea-post-release-audit-r17.md). |
| R18 Final remediation | — | Verified local candidate | R17-01, 02, 10 and 12 closed locally. See [verification and release checks](docs/audits/mea-r18-final-remediation.md). R19 release requires a separate decision. |
| Grocery reconciliation decisions | — | Deferred | Decide selective per-recipe inclusion and per-change plan application separately from partial purchase tracking and purchase-preserving reconciliation. These require product rules and a persistence contract. |
| R04 Add recipe, import and review queue | — | Released 2026-12-22 | R01C HTML exception December 20, 2026. Includes Generate handoff, private draft review and cleanup-only retry. No persistence or parser changes. |
| Manual recipe creation | High | Done for approved supported-content contract | Third Add Recipe entry method, shared queue row editor, deterministic methods, content-loss publication gate, numeric servings forwarding and optional preparation fallback. Approved November 29, 2026; see `docs/design/manual-recipe-creation/implementation.md`. |
| Canonical recipe category code contract | High | Done | One 12-value tuple drives types, UI, filters, icons, AI schemas/prompts, shared-write validation, defensive read compatibility, and meal-plan role derivation. |
| Existing recipe category data migration | High | Done | Applied the approved exact 2026-08-25 manifest in one transaction: 66 shared categories normalized; post-apply readback verified 236/236 shared documents canonical with the approved 12-category distribution. See `docs/audits/recipe-category-migration-apply-2026-08-25.md`. |
| Legacy personal category override cleanup | Medium | Done | Removed only `overrides.category` from 24 exact redundant/legacy rows; post-apply readback found zero legacy/redundant category overrides and preserved the sole intentional Spicy Quinoa (`182`) → `Salads & Bowls` override. |
| Bookmarklet for paywalled sites (NYT Cooking, etc.) | High | Done (V1 capture, 2026-10-04) | Authenticated-browser allowlisted recipe evidence → bounded nonce/opener/origin-validated postMessage → existing Queue → HTML + sourceURL attribution without re-fetch. Trusted complete structured rows override AI; oversized/insufficient capture fails without truncation or URL fallback. Recopy installed bookmarklets. Synthetic 13/7 capture/route/SDK-publication/parser regressions pass; actual authenticated NYT markup and historical import attribution remain unverified. |
| AI grocery cleanup / dedup | High | Done | Unchecked-only snapshots, ≤100-item AI requests, global conservative duplicate reconciliation, deterministic quantities/source preservation, guarded ≤450-write transactions, and explicit partial-save errors; `mea-grocery-last-cleaned` tracks successful completion. |
| Desktop grocery recipe provenance | Medium | Done | Approved Used In column from 1024px; existing catalog/metadata resolves authoritative source IDs in memory, with two links plus accessible inline overflow, neutral missing/manual states, canonical new-tab navigation, and unchanged mobile layout. Existing cleanup union/safety behavior retained; 24 focused regressions added and desktop/mobile synthetic browser checks passed. No new reads/writes/AI, schema migration, or per-recipe quantity allocation. See `docs/design/grocery-recipe-provenance-2026-10-17-implementation.md`. |
| Grocery classifier collision remediation | High | Done | Phase 1: token/phrase boundaries + specific-identity precedence under the unchanged nine categories; manual overrides remain authoritative. |
| Grocery 11-category store taxonomy | Medium | Done | Phase 2: exact 11-category store taxonomy, classifier mappings, all-category manual picker, UI order/emojis, centralized AI cleanup contract, and read-time compatibility for retired manual/saved strings; no Firestore migration. |
| Grocery Usually On Hand preference | Medium | Done (Phase 1) | Persistent exact-identity preference on `SavedGroceryItem`; derived collapsed section; category, checked state, and quantities remain independent. |
| Usually On Hand — temporary Need This Trip override | Medium | Done (Phase 2) | Transient `GroceryItem.needThisTrip?`; normal-category/reverse controls, merge safety, exact-identity rebuild preservation, and clear-list expiry shipped 2026-08-24. |
| Grocery corpus/source-content contamination cleanup | Medium | Partial (Phase 1 complete) | Phase 1 adds shared header handling, evidence-backed content boundaries/filters, and narrow grocery/nutrition defenses; all 173 reviewed legitimate occurrences remain and 84/84 audited subheaders are blocked from grocery purchase output. See `docs/audits/ingredient-source-contamination-phase1-remediation-2026-08-22.md`. Wave 3 completed the separately approved `mole-poblano` repair. Remaining: 23 fixture-driven ingredient-parser artifacts, separately approved repairs for `sasy-notes`/`chipotle-tahini-bowls`, broader AI-ingest semantic quarantine and historical corpus repair. V1 bookmarklet capture is complete (see its row); do not encode taxonomy exceptions. |
| Cooking-step ingredient mapping | High | **Done for supported runtime; excluded-source/personal work is separate** | Full production hybrid-v3 dry run — **Done / failed precision gate**: five false positives in four recipes; its manifest is historical only. Deterministic-v4 remediation — **Done**. Exhaustive deterministic-v4 review — **Done**: 187/187 eligible recipes, 1,040/1,040 references, 0 false-positive mappings/recipes. Full production hybrid-v4 dry run — **Done**: 134/134 accepted semantic relationships correct, 0 ambiguous/incorrect, 0 unsafe stability differences. Existing eligible-recipe cooking-map backfill — **Done**: exact manifest SHA `b07208384369183e70782f2e017fcea141d9436d43d7ea523133c72cd6435a88`, 187 written, 0 skipped, exact readback and zero non-map differences. Excluded-source discovery — **Done**: 49/49 audited. **Wave 1A parser remediation — Done**: 28 parser-only rows parse-clean, 36 excluded rows improved, 0/187 mapped parses or hashes changed. **Wave 2 mixed parser/data repair — Done**: six exact content-only repairs, zero skips, zero non-content/map/mapped-recipe changes. **Wave 3 data-only repair — Done**: seven exact source-evidence-only repairs, zero skips, 7/7 exact readback, zero non-content/map/mapped-recipe changes. **Recovered 41-recipe v4 mapping audit — Failed / historical**: its immutable manifest is never reusable. **Mapping v5 remediation/apply — Done / PASS**: 41 exact field-only writes, exact readback/validation, zero non-map changes, zero apply-time AI/recomputation, original v4 maps unchanged. The former Wave 4/5 mapping-remediation phases and personal-override backfill are not pending mapping work: corpus remediation is stopped. Any future source re-import or personal-override behavior requires its own concrete product problem and separate authorization. Broad NOTES/Tip/first-person termination remains prohibited. See §5.25, §6, `docs/audits/cooking-step-mapping-v4-apply-2026-08-26.md`, `docs/audits/recovered-recipes-mapping-v5-apply-2026-08-26.md`, and the final Cooking Mode closeout. |
| Cooking Mode completeness audit | High | Done | Full 228-recipe actual-runtime precision + recall audit: two blind reviews per recipe, every discrepancy adjudicated, mandatory UI regressions reproduced, TP 1,375 / FP 12 / FN 2,677, precision 99.13%, recall 33.93%, production mutations 0. See §6 and `docs/audits/cooking-mode-completeness-audit-2026-08-26.md`. |
| Cooking Mode recall remediation | High | **Done — corpus remediation stopped; selective promotion shipped** | Held-out raw-union and additive strategies failed the practical automatic-rollout gate, so no corpus backfill is planned. The review/approval system remains for new recipes and concrete targeted corrections. The original Steak, Caprese, and Zucchini defects were corrected, frozen in manifest SHA `eb804ad43b50c42c72f02ab54136ef8d2a5f10a1c84301e4ab7d34a86c512a26`, atomically promoted into the existing runtime field, exact-readback verified, and production-UI verified with 0 runtime AI calls and 0 unauthorized recipe writes. Old values are retained for hash-guarded rollback. Prepared components are deferred/separate. **STOP Cooking Mode ingredient-mapping remediation**; do not create V11/V12, another quality-threshold experiment, or a scheduled/bulk corpus rollout. See §5.25, §6, `docs/audits/cooking-mode-selective-promotion-apply-2026-08-29.{md,json}`, and `docs/audits/cooking-mode-mapping-remediation-closeout-2026-08-29.md`. |
| Shared `prepareGroceryItem` pipeline | Medium | Done | Behavior-preserving consolidation shipped 2026-08-23; see §5.16 and `docs/audits/shared-grocery-preparation-pipeline-2026-08-23.md` (0 corpus differences across 3,071 occurrences). |
| Grocery unit conversion | Low | Done | Compatible-unit quantity merge (volume↔volume, mass↔mass) shipped 2026-08-23 in `mergeQuantities`/`convertQuantity`; see §5.16 and `docs/audits/grocery-unit-conversion-2026-08-23.md`. No density/cross-dimension conversion; no data migration. |
| Dietary tags/filtering | Low | Backlog | Separate product feature; not part of grocery taxonomy. |
| Cooking method tags and filters | High | Done for web and shared backfill | Optional canonical methods, Recipes and Favorites facets, cards, detail, private editing and reviewed deterministic suggestions. The approved shared backfill completed November 29, 2026. Selected NYT Cooking imports, additional methods, general-purpose tags and shared-catalog method editing remain deferred. |
| Cooking method classifier accuracy | High | Done | Recovered all 53 reviewed method pairs with zero false positives in the frozen 269-recipe corpus. Corrected the first evidence step and the owner-effective slow-cooker miss. Existing shared classifications were preserved. |
| Recommendations trigger button (avoid charges) | Medium | Done | Recommendations/suggestions only fire on explicit button + are cached |
| Distributed AI abuse/cost controls | High | Done | All authenticated AI routes use the Firestore-transactional per-uid guard in `lib/aiAbuseControl.ts`: class-based 10-minute and daily limits, a global 500/day ceiling, expiring concurrency leases, finite model deadlines/retries/output, bounded route fan-out, and sanitized 429 denial before model invocation. See `docs/architecture/ai-abuse-control.md`. |
| Manual grocery category assignment | Medium | Done | `GroceryItem.manualSection` + the exact current 11-value `MANUAL_CATEGORIES`; retired values normalize on read and never appear as picker choices. |
| Saved/remembered grocery items | Medium | Done | `savedGroceryItems` ranks by `timesUsed` for fast re-entry |
| FlavorGraph-informed generation | Medium | Done | `getComplementaryIngredients` seeds Discover + plan-suggestions prompts |
| Ingredient-aware plan suggestions — deterministic scoring foundation (Prompt 1/4) | High | Done (2026-12-02) | `lib/recipeIngredientOverlap.ts` plus 41 tests; pure engine used by the weekly recommendation pipeline. See §5.27, §6 and `docs/ingredient-aware-recommendations.md`. This row covers the scoring foundation only, not the full feature. |
| Ingredient-aware plan suggestions — pipeline + AI integration (Prompt 2/4) | High | Done (2026-12-02) | Full-collection scoring on effective content, a bounded version-2 structured shortlist, exact-ID picks, context-scoped caching, and centralized authorization and AI controls. See §5.27. |
| Ingredient-aware plan suggestions — explanations + UX (Prompt 3/4) | High | Done (2026-12-02) | See §5.27 for shared and additional evidence, missing and partial states, AI attribution, and unverified draft labels. See the Prompt 4 row for end-to-end validation and the product-owner decision. |
| Ingredient-aware plan suggestions — end-to-end validation (Prompt 4/4) | High | Done — Conditionally accepted | The owner approved conditional closure on December 3, 2026, retaining policy `ingredient-overlap-v5` at `1d12d0f`. Historical recall reached 100% and holdout-v2 reached 89.7%, with zero definitive false positives or protected failures and identical historical grocery output across 3,834 rows. 4C verified the bounded cache, Retry, status announcements and exception helper. Prompts 4D–4E and 4E.1 evaluated historical shortlist quality and verified deterministic browsing. Current owner experience and actual live AI quality remain unverified. See [final user validation](audits/recipe-recommendations/FINAL_USER_VALIDATION_2026-12-03.md), [meaningful reuse](audits/recipe-recommendations/MEANINGFUL_INGREDIENT_REUSE_REMEDIATION_2026-12-03.md), [Show more validation](audits/recipe-recommendations/SHOW_MORE_MATCHES_VALIDATION_2026-12-03.md), [priority normalization](audits/recipe-recommendations/PRIORITY_INGREDIENT_NORMALIZATION_2026-12-03.md), [4C verification](docs/ingredient-aware-recommendations.md#15-prompt-4c-operational-remediation-december-3-2026), [preparation remediation](audits/recipe-recommendations/INGREDIENT_NORMALIZATION_REMEDIATION_2026-12-02.md), and [product-form verification](audits/recipe-recommendations/INGREDIENT_PRODUCT_FORM_REMEDIATION_2026-12-02.md). The seven separate maintenance items below remain in Backlog. |
| Discover “Show more matches” for weekly plan suggestions | Medium | Done (2026-12-03) | Browse the full local priority-first ranking in batches of three, including matches beyond the AI shortlist. Current plan membership, AI picks and effective catalog determine eligibility. See `docs/ingredient-aware-recommendations.md` §17. |
| M01 — Direct nutrition logging privacy review | Medium (P2) | Backlog | Recipe identifiers, titles and unresolved lines can enter direct diagnostics via `app/api/nutrition-revalidate/route.ts` and `lib/nutritionEngine.ts`. Review exposure boundaries without assuming production disclosure. Complete when fields, sinks, access and retention are inventoried, a minimum logging policy is recorded, and synthetic sensitive fields are shown to be omitted under that policy. [4E logging evidence](audits/recipe-recommendations/INGREDIENT_AWARE_RECOMMENDATIONS_FINAL_VALIDATION_2026-12-03.md#10-security-and-privacy) |
| M02 — Discover current-catalog performance profiling | Medium (P2) | Backlog | Synchronous profile construction can delay interaction or metadata refresh. Trace cold start and refresh using the current effective catalog and representative desktop and mobile conditions in `app/discover/page.tsx` and `lib/recipeIngredientOverlap.ts`. Record timings, long tasks and catalog size, then document whether incremental reuse or another bounded optimization is justified. The ten-context cache retention fix is complete. [4E measurements](audits/recipe-recommendations/INGREDIENT_AWARE_RECOMMENDATIONS_FINAL_VALIDATION_2026-12-03.md#11-performance) |
| M03 — Physical-device and screen-reader verification | Medium (P2) | Backlog | Users relying on assistive technology need predictable focus and spoken status. Record results on physical mobile with VoiceOver or TalkBack and on a representative desktop screen reader for generation status, Retry, both ingredient disclosures, Show more matches and focus handoff. Reuse the existing Chromium evidence as a baseline. [4E.1 browse checks](audits/recipe-recommendations/FINAL_USER_VALIDATION_2026-12-03.md#4-show-more-matches) |
| M04 — AI lease-release logging | Low (P3) | Backlog | `lib/aiAbuseControl.ts` can log an exception name when lease release fails. Reproduce the failure in isolation and record whether fixed or allowlisted classification preserves diagnosability and omits arbitrary names while release and expiry behavior pass. [4E lease evidence](audits/recipe-recommendations/INGREDIENT_AWARE_RECOMMENDATIONS_FINAL_VALIDATION_2026-12-03.md#10-security-and-privacy) |
| M05 — RecipeCard title and bookmark overlap | Low (P3) | Backlog | Long titles can intersect the bookmark in shared card layouts. Investigate `components/RecipeCard.tsx` and obtain design approval. Complete when long titles and the bookmark control are separately readable and operable across affected desktop, tablet and mobile card layouts. [4D.3 browser evidence](audits/recipe-recommendations/PRIORITY_INGREDIENT_NORMALIZATION_2026-12-03.md#design-gate-and-browser-evidence) |
| M06 — Add Recipe Modal timing flake | Low (P3) | Done | The modal updates its navigation guard before the success button can receive input. The original immediate-click regression test covers explicit navigation to Queue. |
| M07 — Residual ingredient normalization | Low (P3) | Backlog | Track missed reuse and purchase-form ambiguity in D03, V002–V005, unsupported package notation, plain jars, unsupported cans, legacy preparation and explicit alternatives. For any approved change, record outcomes on these and fresh independent cases, retain protected distinctions, and demonstrate shared grocery parity. Retain conservative matching. Cross-variety equivalence or interpreting explicit alternatives requires separate owner approval. [4E.1 residuals](audits/recipe-recommendations/FINAL_USER_VALIDATION_2026-12-03.md#6-limits-and-finding-dispositions) |
| Shared week plans (view friends' plans) | Low | Done | `sharedWeekPlans/{weekID}/users/{uid}` |
| Auth / PWA improvements | Medium | Partial | Standalone-mode detection uses `signInWithRedirect` vs popup (`AuthContext`) |
| Commit Firestore rules to repo | Medium | Won't do | Reverted — the `malignant-metro` DB is shared across apps, so rules are managed manually in the Firebase Console only (a deploy from here would overwrite other apps' rules). See **Firestore rules** + Sharp Edges |
| Export utilities | Low | Done (scripts) | `export-recipes.js`; `update-recipe-times.js` is now a manifest-driven, dry-run-default, atomic/preconditioned recipe-time audit/apply tool. Production audit applied 2026-08-24: 98 backfills + 9 conservative corrections, 234/234 usable recipes covered, zero `totalTime` fields. See `docs/audits/recipe-time-audit-2026-08-24.md`. |
| Nutrition tracker (per-recipe macros + consumption log + insights) | High | Done | 5-surface design in `nutrition-tracker-spec.md`. Surface 1 (recipe detail display + editable servings) **Done**; backfill **Done** (202/205); shared lookup engine (`lib/nutritionEngine.ts` + `/api/nutrition-lookup`) **Done**; Surface 2 cooked capture (Cooking Mode finish + plan checkmark → `logCookEvent`, dedupe-guarded) **Done**; Surface 3 log-food sheet (`LogFoodSheet.tsx`) **Done**; Surface 4 Today view **Done**; Surface 5 Insights tab **Done**; **auto-nutrition-on-publish Done** (Surface 1b — see below) — all surfaces complete |
| Canonical staples ingredient resolution (nutrition accuracy fix) | High | **Done (applied — 136 recipes)** | Batch 4 + 4-fix + 4-apply. Root-cause fix for implausible macros from USDA fuzzy mis-matches (e.g. Easy Spaghetti pasta → "Frozen yogurts"). `lib/canonicalStaples.ts` (122 live-verified entries, generated + linted by `scripts/verify-canonical-staples.js`) is the new first tier in `computeRecipeNutrition` (canonical → USDA validation → AI). Re-audit (`batch4-canonical-reaudit.md`) → matcher hardening + lint → v2 dry-run (16 regressions fixed, zero new) → **Batch 4-apply: 136 recipes WRITTEN** via `/api/nutrition-canonical-dryrun?apply=true` on Vercel (AI on), conservatively gated (canonical-attributable change, no confidence downgrade). Revert: `nutrition_prev` per doc + `batch4-apply-revert-manifest.json`. See §5 #22, §6, `batch4-apply-report.md`. |
| Barcode-based packaged-food lookup | Medium | Done | Server-side lookup: `/api/barcode-lookup` + `lib/nutritionEngine.ts` `lookupFoodByBarcode` (Open Food Facts → USDA branded GTIN → miss), client helper `lookupBarcode` (`lib/nutrition.ts`), returns `basis` per_serving\|per_100g. Camera UI: **Scan** mode (4th tab) in `LogFoodSheet.tsx` — native `BarcodeDetector` where supported, lazy-loaded `@zxing/browser` fallback; EAN/UPC only; rear camera via getUserMedia; graceful permission-denied and not-found fallbacks route to Search. Dev panel (`BarcodeTestPanel.tsx`) removed. Reuses `saved_foods`/`consumption_log` — no new collection. Serving/grams amount entry **Done**: per-100g hits take grams directly, per-serving hits with a numeric serving size get a Servings⇄Grams toggle (engine now returns `serving_grams`/`servings_per_container`; entry records `amount_label`). |
| Push meal plan to Google Calendar | Medium | Done | Manual **"Add this week to Calendar"** on the Plan page → one event per planned day, idempotent re-push via `weekPlans.calendarEventIds`. **Option B auth:** client mints a `calendar.events` OAuth token via a Firebase Google re-auth popup and passes it to the auth-gated `/api/calendar/push` executor (no server-side Google creds; route has no list/search). Requires the Calendar API enabled + the scope on the OAuth consent screen (see §6). |
| Password login (email/password via account linking) | Medium | Done | Batch 7. Google-signed-in user adds a password in settings (`PasswordLoginSettings` → `linkWithCredential`, same uid/data, no new account); login screen (`SignInOptions`, used in the `/favorites` + `/plan` gates) keeps Google and adds email/password **sign-in only** (no signup) + "Forgot password?" (`sendPasswordResetEmail`, neutral confirmation). Requires the Email/Password provider enabled in the Firebase console (see §4 #7, §6, §8). |
| Auto-nutrition on recipe create/publish | High | Done | New recipes land with `nutrition` populated. `computeAndStoreNutrition()` (`lib/recipes.ts`) is called only after create-only Queue/Discover publication succeeds, with a "Calculating nutrition…" loading state. A title collision never invokes it against the existing recipe. Timeout-guarded (~20s) — never blocks the save; on failure the recipe is flagged `nutritionStatus:'needs_calc'`. Manual retry: "Calculate nutrition" button in the Surface 1 empty state (`components/NutritionSection.tsx`, 45s window). **(Implementation 6, 2026-08-29)** Runs concurrently with `triggerCookingModeMappingGeneration()` at all three sites via `Promise.allSettled` — see the Cooking Mode recall remediation row below; the two enrichments are fully independent. |
| AI Gateway cost and cache observability | Low | Backlog | Evaluate provider-supported context caching and cost reporting beyond the token usage metadata logged by `lib/ai.ts`. |
| Activity calories in nutrition views | Medium | Done | Nutrition Today and Insights now read user-scoped `healthMetrics.move_calories`, combine it with the user-entered `NutritionGoals.calorie_baseline`, and no longer use the unowned Strava collection. |

**Activity calories in nutrition views — resolved (2026-08-16)**

Today and Nutrition Insights display food calories eaten independently of baseline and active calories burned. Meal filters apply only to intake. The day-specific recipe picker follows client-side URL changes.

The nutrition pages previously attempted to read `stravaActivities`, a root collection
with no owner field. That source was unsuitable for a multi-user nutrition tracker and
could overlap with Apple Health workout calories. The implementation now reads
`users/{uid}/healthMetrics` using the same inclusive date-string range query as Training
Web. Active calories are summed only from records that contain a numeric
`move_calories` value; missing daily values are surfaced as incomplete coverage.

The existing `stravaActivities` data remains documented for historical context but is
not part of nutrition calculations. No Firestore rules or indexes were changed; the
existing owner-scoped `healthMetrics` rule is the required access path.

---

### Private source comments

The desktop bookmarklet copies up to five rendered comment bodies, each capped at 500 Unicode characters. Visible vote counts, then ratings, determine order. Unscored ties use page order. Marked author and link content is excluded. Recipe evidence and Cook Notes have first claim on the capture budget. A dropped-comment notice appears in Queue or on the source page if the notice itself exceeds the budget.
Comments bypass AI ingest and are saved directly in the owner’s queue item. Publication merges them into the existing owner recipe metadata document in the same transaction, with zero added reads and one private write when present. The publication update removes the original queue copy, including when later queue cleanup fails. Both review and detail can delete the group. Queue deletion costs one transactional queue read per attempt. Detail deletion reloads the owner’s existing metadata collection (one read per returned document, minimum one). Previously installed bookmarklets need to be recopied.

### Browser cache and first loads

The browser caches the public recipe catalog in a separate unauthenticated Firestore instance with persistent multi-tab support. A Web Lock coordinates connections and sign-out deletion. Server, emulator and browsers without IndexedDB or Web Locks use the ordinary memory instance. Private records use memory throughout. No extra read is needed to clear the cache.
On direct Grocery entry the catalog waits for the first populated grocery snapshot or navigation to another page. An empty list links to Plan.
Mapping Review is in the admin Account menu. Pages read at most 13 proposal headers initially, then resolve only the complete recipe groups on that page. Boundary headers can be reread (up to 12); a single recipe spanning the whole window adds a query for its full proposal history. Results are ordered by document path between pages and title within each page.

### Cooking-history count limitation

Current streak requires a cooked membership in the current local Monday-start week. Weeks with missing catalog recipes retain their historical counts. Insights labels each month by its local calendar month. History owns the total cooked statistic. YTD nutrition goals multiply the daily goal by distinct local dates with logged food. Expenditure estimates still use elapsed days.

Week-plan `cookedRecipeIDs` records at most one membership per recipe per week,
while newer `is_cook_event` nutrition records use recipe-and-day identity and may
overlap those week records. Historical week membership cannot be decomposed into
individual cooking events or reliably reconciled with those logs. A per-event
“Most cooked” ranking therefore requires an explicit data contract before it can
be accurate; the current Insights/Discover count measures cooked weeks instead.

---

## Section 8 — External Services & Keys

Credential **names only** — never commit values. Local `.env.local` is gitignored.

| Service | Purpose | Credential(s) (env var names) |
|---|---|---|
| Firebase Auth | User identity — **Google sign-in** + optional **email/password linked to the same account** (Batch 7) | Web config hardcoded in `lib/firebase.ts` (apiKey, authDomain, projectId, …). **Console prerequisite:** the **Email/Password** provider must be enabled under Authentication → Sign-in method, or the link/sign-in/reset calls throw `auth/operation-not-allowed`. |
| Firebase Firestore (client) | Recipe catalog + per-user data | Same hardcoded web config |
| Firebase Admin | Server-side ID-token verification in API routes | `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` |
| Vercel AI Gateway | Language (`openai/gpt-5.6-luna`): recipe generation, parsing, grocery cleanup, recommendations, assistant, cooking-step unresolved-semantic resolution, nutrition fallback. Offline/manual recipe photos (`openai/gpt-image-2`) use the same centralized boundary and remain blocked on Storage. | `AI_GATEWAY_API_KEY` in non-Vercel runtimes; Vercel OIDC is also supported. Central config: `lib/aiConfig.ts`; all invocation: `lib/ai.ts`. |
| Google Calendar API | Push meal-plan days as calendar events (Batch 6) | **No stored credential.** Client-obtained OAuth access token (`calendar.events` scope) via Firebase Google sign-in re-auth popup. Requires the Calendar API **enabled** + the scope on the **OAuth consent screen** in the `malignant-metro` GCP project. |
| MyFitnessPal (nutrition sync) | Nightly-capable import of the food diary into `users/{uid}/nutrition/root/log` (`source: 'mfp'`). **No API** — `app/api/cron/sync-nutrition` scrapes the classic diary page HTML (`/food/diary/{MFP_USERNAME}?date=…`) with `cheerio`. | `MFP_SYNC_UID`, `MFP_SESSION_COOKIE`, `MFP_USER_AGENT`, `MFP_USERNAME`, `CRON_SECRET`; optional `MFP_DEBUG`. Session cookie expires periodically → refresh manually in Vercel. (`MFP_CSRF_TOKEN` is no longer used by code.) |
| Vercel | Hosting / deployment | Project/team IDs not stored in repo |

### API security boundaries

Normal application APIs verify a Firebase Bearer token before request parsing, provider
calls, model invocation, Admin SDK work, or outbound fetches. Global nutrition applies
additionally require `verifyAdminToken`; the scheduler route instead requires an exact,
non-empty `CRON_SECRET`. Paid AI calls additionally use the application-owned Firestore Admin
quota/lease boundary described above; it returns sanitized 429 denials and does not depend on
Vercel Firewall SDK rules. Vercel's platform-level DDoS mitigation remains separate.

Public URL fetches are restricted to authenticated users and retain HTTP(S)-only URLs,
no credentials, DNS/IP validation and address pinning for every redirect hop, redirect,
timeout, and 2 MB response bounds. Calendar requests are capped at seven operations;
nutrition pagination only accepts bounded whole integers.

Language model across production routes: `openai/gpt-5.6-luna` via Vercel AI Gateway.
Offline/manual recipe photo generation: `openai/gpt-image-2` via the same centralized
`lib/ai.ts` Gateway boundary, with model identity owned by `lib/aiConfig.ts`.
There is no direct-provider fallback or direct OpenAI/Anthropic/Gemini SDK or credential.
The photo script remains unrun until Firebase Storage is explicitly provisioned by the owner.

---

## Firestore rules

Firestore security rules for the shared malignant-metro database are managed manually in the
Firebase Console, NOT in this repo. Do not add a deployable firestore.rules file or run firebase
deploy for rules — the database is shared across multiple apps and a deploy from here would
overwrite the others' rules. When adding a new collection, update the rules in the console.

Required recipe-catalog rule (paste manually after reviewing sibling-app impact):

```firestore
function isRecipeAdmin() {
  return request.auth != null
    && request.auth.token.email == "folstromjohn@gmail.com"
    && request.auth.token.email_verified == true;
}

match /recipes/{recipeId} {
  allow read: if true;
  allow write: if isRecipeAdmin();
}
```

Required Want to Try rule (**manual Firebase Console update only; not versioned or deployed from this repository**):

```firestore
match /users/{userId}/recipes/root/wantToTry/{recipeId} {
  allow read, write: if isOwner(userId);
}
```

This covers the signed-in implementation path. Signed-out bookmarks remain browser-local only and never reach Firestore.

Required Cooking Mode mapping-persistence rules (added 2026-08-28, Implementation 3, extended
2026-08-29 Implementation 4B with `completenessAttestations` — **not yet deployed to the console**;
paste manually after reviewing sibling-app impact). These paths are internal review-workflow/audit
artifacts with no runtime or UI reader yet, so read is scoped to the same admin identity as write
rather than left public:

```firestore
match /recipes/{recipeId}/mappingProposals/{proposalId} {
  allow read, write: if isRecipeAdmin();

  match /candidates/{candidateId} {
    allow read, write: if isRecipeAdmin();
  }
  match /reviewEvents/{decisionId} {
    allow read, write: if isRecipeAdmin();
  }
  match /completenessAttestations/{attestationId} {
    allow read, write: if isRecipeAdmin();
  }
}

match /recipes/{recipeId}/approvedMappings/{mapId} {
  allow read, write: if isRecipeAdmin();
}

match /recipes/{recipeId}/cookingModeMappingPointer/{docId} {
  allow read, write: if isRecipeAdmin();
}
```

All current mapping-persistence writes go through the Firebase Admin SDK
(`lib/firebaseAdmin.ts` → `getAdminDb()`), which bypasses these rules entirely — the console rules
above are the defense-in-depth boundary for any future client-side or misconfigured access path,
not what today's code path actually relies on. **Manual deployment status: not yet applied** (see
`docs/audits/cooking-mode-mapping-persistence-2026-08-28.md` for why emulator rules-testing was not
attempted in this task: the repo has no `firestore.rules` file and is contractually forbidden from
adding a deployable one, so genuine security-rules testing requires this manual Console step first
before it could even be exercised against an emulator).

**Implementation 5 (2026-08-29) confirms this section needs no change.** The `/mapping-review`
admin UI never reads or writes these Firestore paths from the browser — every mutation and read
goes through an admin-verified `/api/mapping-review/**` route using the Admin SDK, the exact trust
boundary these rules already assume. The rules above remain the correct (still undeployed)
defense-in-depth boundary; no new path, no client-side access pattern, and no rules-file/deploy
action were introduced.
