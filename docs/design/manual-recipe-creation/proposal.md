# Manual recipe creation — product-owner review

Date: November 29, 2026 (America/New_York).

> **Approval recorded:** The product owner explicitly approved all 12 mockups and this design on
> November 29, 2026 in the subsequent implementation request. Historical pending-approval language
> below describes the original design session and is superseded by that approval. Implementation
> follows the approved round-trip warning/publication-blocking contract, includes the optional ingredient
> helper and the explicitly authorized optional-preparation hardening, and retains the historical parser.
> See `implementation.md` for implementation evidence and remaining verification limits.

## 1. Executive result

Recommend a third **Manual** option in `AddRecipeModal`, opening a fresh instance of its existing Review & Edit form. Keep structured ingredient/instruction arrays through queue review, reuse `CookingMethodPicker` / `useCookingMethodDraft`, stage with `addToQueue`, and publish only through `publishQueuedRecipe`. Manual selection, typing, validation and staging make **zero AI parsing or classification calls**. Manual is an ordinary authoring choice, never activated by a filtered import, populated from rejected output, or offered as an automatic retry.

Use the row editor as the primary experience. An optional **Paste ingredient lines…** helper can preview one newline-delimited ingredient per row before appending. Defer bulk instruction entry: current paragraph splitting cannot distinguish step boundaries from paragraphs within a step. Add a deterministic content round-trip preview and stop publication when it would lose/change authored rows. This exposes an existing limitation without changing the shared parser or historical recipe hashes.

Recommend **timing Option 1**, with no new persisted fields: leave unknown prep/cook times blank and retain reported totals in description/source-note prose. Use the same description for cookbook/author/page attribution, with explicit review of the published description. Do not add shared author or total-time fields in this feature.

Approval is requested for this complete design, validation contract, limited draft protection and the implementation scope below. No production code, rules, indexes, dependencies or PRD contracts were changed. No AI service, Firebase data operation, recipe publication, deployment, commit or push was performed.

## 2. Current experience and inspection evidence

Local `main`, `origin/main`, and a fresh read-only `git ls-remote origin refs/heads/main` all resolve to `86b44931b8040abaebbfb0ac3218a1bd0d7421e8`. Preserve unrelated untracked `docs/hub-discovery.md` and `firebase-debug 4.log`. `PRD.md` (all 2,788 lines) and `CLAUDE.md` were read. The current shell defaults to Node 26; the installed deployment-compatible runtime is `/opt/homebrew/opt/node@24/bin/node` (`v24.19.0`). No branch/worktree was created.

Verified source: all files listed in the request, plus `app/layout.tsx`, `tailwind.config.js`, `lib/admin.ts`, `lib/nutritionEngine.ts`, relevant publication/mapping/parser tests and the existing grocery provenance design packet. No Code Connect files were found. The connected Figma libraries supplied no matching MEA modal, field, button or token assets; the mockups therefore use local components bound to values extracted from the repository.

| Boundary | Actual behavior at inspected commit |
| --- | --- |
| Entry | Recipes mounts `AddRecipeModal` and restores focus to its Add button on close. URL and Paste Text both call authenticated `/api/ai-ingest` before `preview`. |
| Editor | Title, cuisine, category, prep/cook, servings, image, ingredient input rows, numbered instruction textareas and cooking methods. Source URL and description exist in state but are hidden. |
| Staging | Modal checks signed-in user and nonblank title only. `addToQueue` recomputes method evidence, validates supplied explicit methods, writes `pending` and a server timestamp. It does not validate usable recipe content, servings or URLs. |
| Save failure | Modal retains field state but changes to `error`, rendering entry controls instead of the form. A later parse can replace the retained values. There is no dirty-close protection or synchronous duplicate-submit guard. |
| Queue edit | Ingredient rows join/split on `\n`; instruction arrays join/split on `\n\n`. Only title, cuisine, category, image, ingredients/instructions and method state are editable. Timing, servings, source and description remain in `item`. |
| Publish | QueueCard checks canonical category and auth; serializes current visible fields, prepares a map, then calls atomic create-only publication. Shared fields receive source URL, content, optional prep/cook and publisher nutrition. **Queue servings are serialized as `Serves:` but not forwarded as top-level numeric `servings`.** |
| Collision/retry | Transaction reads queue and normalized-title recipe ID. Existing recipe cannot be overwritten. Success creates recipe and marks queue published in one transaction. Published retry returns `created:false`; enrichment is not repeated and failed queue deletion can be retried. |
| Catalog refresh | `onCommitted` triggers existing catalog refresh; cache invalidation is inside successful publication. Readback failure has separate retry feedback on Queue. |
| Other callers | Discover has two direct-create paths and a suggestion-to-queue path; bookmarklet ingestion also stages with `addToQueue`. Preserve those inputs, source precedence, nutrition precedence and content-filter behavior. |

Exact existing exports, unchanged by the proposed feature:

```ts
addToQueue(uid: string, recipe: Omit<QueuedRecipe, 'id' | 'status' | 'createdAt'>): Promise<string>
buildRecipeContent(recipe: QueuedRecipe): string
publishQueuedRecipe(uid: string, queueId: string, recipe: SharedRecipeWrite, addedByUid: string): Promise<{ recipeId: string; created: boolean }>
prepareCookingStepIngredientMap(content: string, token: string, timeoutMs?: number): Promise<CookingStepIngredientMap>
useCookingMethodDraft(instructions: readonly string[], initialValue?: CookingMethod[])
```

`SharedRecipeWrite = Omit<Recipe, 'id' | 'category'> & { category: RecipeCategory }`. Keep `createRecipe`, transaction helpers, category tuple, parser, time helpers, ingest schema, method IDs and picker props unchanged.

## 3. Proposed desktop and mobile experience

Keep the existing Add Recipe modal (672px maximum width, rounded 16px shell, sticky heading). URL / Paste Text / Manual remain visible while authoring. The URL/Paste request actions and error messages remain unchanged. Manual has a heading “Create a recipe,” starts with empty strings, one blank ingredient row and one blank step; category is unresolved; nutrition absent; methods unconfirmed. Imported draft state and late AI responses cannot populate a new manual draft.

The actual Add Recipe overlay is **dark**, even on light Warm Pantry pages: surface `#1A1612`, card `#221E19`, border `#2E2820`, cream `#F5F0E8`, amber `#E8A838`, modal secondary `#BDB0A0`. Retain that established scope. Cormorant Garamond Light titles and DM Sans controls come from `app/layout.tsx`; use 16px controls (avoid iOS focus zoom), existing rounded inputs and amber primary actions. Do not apply the light page palette accidentally through `.warm-page` selectors, which deliberately exclude fixed overlays.

Order: title; category/cuisine; prep/cook/servings; timing guidance; ingredients; instructions; methods; description/source notes; source URL; image URL; queue-only explanation; Cancel and Add to review queue. Desktop may pair short fields. At 390px use 16px outer/inner padding and stacked metadata; no horizontal scroll. Preserve the 92dvh scroll boundary, one main form scroller, sticky heading and visible action area with safe-area padding. Avoid the current nested 192px ingredient/instruction scrolling areas for long authoring. Autosize step textareas within the main scroller. Do not preview an entered image until an explicit “Preview image” action.

**Option A — rows (recommended):** one full raw ingredient string, one complete step string. Preserve quantities, fractions, units, repeated rows, alternatives and order. Add/remove controls have accessible row-specific names and 44px targets. Removing an occupied row offers immediate undo. Ingredient groups use existing supported labels such as `For the glaze:`. Do not invent typed instruction-section objects.

**Option B — ingredient helper (optional within approval):** normalize CRLF to LF, split on newline, trim only outer row whitespace, show blanks omitted and the complete resulting row list; preserve duplicates, numbering, bullets and internal text. Append only after confirmation, with Undo; never infer headings, quantities or step structure. Cancel leaves the draft untouched. The comparison frame shows this helper alongside the existing editor. Instruction bulk parsing is deferred; ordinary Paste Text retains its explicitly AI-based behavior.

### Content fidelity findings

The local synthetic probes in `parser-evidence.json` execute the current serializer function and pure parser without importing Firebase or AI. These are discovery probes, not new application tests.

| Input | Verified result / implication |
| --- | --- |
| `1½ tbsp olive oil`, repeated rows, supported ingredient subheaders | Normal rows preserve authored text/order through serialization. Subheaders remain in presentation arrays and are skipped by groceries/nutrition. |
| `Mix.` / `Rest.` | Disappear: instruction filtering requires more than 10 characters after Step-prefix stripping. `Serve warm.` survives (11 characters). Do not claim all nonblank steps are supported. |
| `Slow cooker:` / `Air fryer:` | First survives as an ordinary numbered cooking step; second is dropped for length. Neither is a structured instruction heading. `PREP` and `ON THE STOVE` are filtered in the ordinary headed path. |
| Paragraphs/newlines inside a step | Flat parser splits every nonblank line into a separate step. Queue edit additionally splits on blank paragraphs. Paragraph grouping is not supported. |
| `Storage: …`, review/footer markers, standalone URLs | May terminate or filter method content. An ingredient `Notes:` can terminate the ingredient span. |
| `INGREDIENTS` inside description | Creates a second top-level ingredient heading, causing an empty ingredient result. |
| `By Jo` as description | Stored verbatim in content but absent from displayed description; parser picks the first eligible line longer than 20 characters, possibly an ingredient. Multiline description displays only its first eligible line. |

Propose `inspectRecipeRoundTrip` before staging and publication. Compare complete trimmed nonblank authored arrays with `parseRecipeContent(buildRecipeContent(...))`, and check the intended displayed description. Show exactly which rows disappear, split or change; never truncate or silently rewrite. Permit queue staging with a warning if content is structurally unrepresentable, retaining exact structured rows; **block publication** until corrected. The queue editor must use the same row component so opening and saving cannot split an untouched draft. Publication preview displays the actual parsed ingredients/steps/description. Users may explicitly revise short steps, put an alternative label in the same step as its action, or move storage guidance into description. No generic parser change is included. Rich paragraphs/typed instruction headings require a separate approved content contract.

## 4. Design gate and review artifacts

[Editable Figma proposal](https://www.figma.com/design/hl35gWdFX1eMN3b9nb0uKX). File key `hl35gWdFX1eMN3b9nb0uKX`. Page and frame IDs, structural checks and visual QA are recorded in `figma-manifest.json` alongside this proposal. Figma uses editable auto-layout containers, local field/button instances, text and a Lucide X vector; no complete-UI raster layers or generated imagery. All recipe content is original synthetic material. No live catalog data was loaded for mockups.

Full-scroll specimens show all fields; viewport frames show the actual 1280px/390px width constraints and scrolling/footer concept. Static Figma frames cannot prove browser keyboard, scrolling or screen-reader behavior. Those are implementation acceptance checks, not claims made by this design session.

| Review view | Frame/node ID | Direct Figma reference |
| --- | --- | --- |
| Desktop three-option entry | `2:23` | [Open](https://www.figma.com/design/hl35gWdFX1eMN3b9nb0uKX?node-id=2-23) |
| Desktop blank manual form | `2:48` | [Open](https://www.figma.com/design/hl35gWdFX1eMN3b9nb0uKX?node-id=2-48) |
| Desktop populated manual form | `2:149` | [Open](https://www.figma.com/design/hl35gWdFX1eMN3b9nb0uKX?node-id=2-149) |
| Mobile blank manual form | `2:271` | [Open](https://www.figma.com/design/hl35gWdFX1eMN3b9nb0uKX?node-id=2-271) |
| Mobile populated manual form | `2:371` | [Open](https://www.figma.com/design/hl35gWdFX1eMN3b9nb0uKX?node-id=2-371) |
| Validation errors | `2:492` | [Open](https://www.figma.com/design/hl35gWdFX1eMN3b9nb0uKX?node-id=2-492) |
| Failed queue save | `2:595` | [Open](https://www.figma.com/design/hl35gWdFX1eMN3b9nb0uKX?node-id=2-595) |
| Successful queue save | `2:719` | [Open](https://www.figma.com/design/hl35gWdFX1eMN3b9nb0uKX?node-id=2-719) |
| Ingredient bulk-entry comparison | `2:737` | [Open](https://www.figma.com/design/hl35gWdFX1eMN3b9nb0uKX?node-id=2-737) |
| Desktop 1280×900 viewport | `3:424` | [Open](https://www.figma.com/design/hl35gWdFX1eMN3b9nb0uKX?node-id=3-424) |
| Mobile 390×844 blank viewport | `3:491` | [Open](https://www.figma.com/design/hl35gWdFX1eMN3b9nb0uKX?node-id=3-491) |
| Mobile 390×844 populated viewport | `3:557` | [Open](https://www.figma.com/design/hl35gWdFX1eMN3b9nb0uKX?node-id=3-557) |

**Approval status: PENDING.** Creating the Figma file does not approve the design. Product-owner review must explicitly approve the layout, content limitations/round-trip gate, field requirements, ingredient helper, description-based attribution, timing Option 1, draft retention and the separate enrichment hardening before production work. This gate comes directly from the user’s request; no implementation is authorized by this document.

## 5. Data model and contract decisions

| Field | Existing contract | Proposed decision needing approval |
| --- | --- | --- |
| Title | Modal requires nonblank; publication slug must be usable | Required to stage; reject empty normalized slug, max 300 characters. |
| Category | Queue deliberately tolerant; shared write requires one of 12 canonical categories | Remains optional in queue; visibly “required to publish.” No default or inferred category. Reject supplied unknown value in new manual UI; preserve legacy queue review support. |
| Ingredients / instructions | String arrays; no queue minimum | At least one nonblank non-header ingredient and one nonblank preparation step to stage. Blank extra rows omitted with a visible count/preview. No arbitrary quantity requirement. Round-trip compatibility is a separate publication gate. |
| Cuisine | Optional lowercase string at staging | Optional, max 100 characters. |
| Servings | Queue string; shared numeric type already exists | Optional finite positive decimal count (e.g. 2.5), reject zero, negative, range/prose, NaN/Infinity; max 100 input characters. Forward valid supplied value to existing numeric `Recipe.servings` at publish so the nutrition engine uses it. No default invented in the form. |
| Prep / cook | Optional strings, total derived | Optional strict parser-compatible nonnegative durations, with explicit `0 min` valid; max 100 characters. Distinguish invalid text from zero; do not trust permissive `parseTimeToMinutes` as a validator. |
| Description / source notes | Queue field serialized ahead of headings; not a shared top-level field | Optional max 4,000 characters. Help text includes author, cookbook/page and reported total. For reliable display use a single paragraph and explicit preview; flag parser-incompatible notes. No silent minimum length requirement. |
| Source URL / image URL | Existing strings, no modal validation | Optional absolute HTTP(S), max 2,048 characters; reject credentials, control characters, javascript/data/file schemes, localhost/private IP literals. Validate without DNS/fetch; never treat attribution as import evidence. Image preview is explicit and browser-only, with no new server fetcher. |
| Cooking methods | Four optional canonical IDs | Reuse `pressure_cooker`, `slow_cooker`, `air_fryer`, `grill`; no new methods. |

These proposed validation bounds reuse ingest capacity where practical but are **new manual validation decisions**, not existing universal queue guarantees. Do not apply a blanket new minimum/strict schema to historical/import queue records. Proposed manual caps: 200 ingredient rows × 2,000 characters, 150 instruction rows × 4,000 characters, 64,000 serialized content characters and 900,000 UTF-8 bytes for the proposed queue payload (conservative room under Firestore document capacity). Show limits and counts before save, with full draft retained and no prefix slicing. A recipe exceeding optional mapping bounds should not fail merely because AI cannot enrich it; product approval may later relax manual capacity separately.

### Timing options

**Option 1 recommended:** existing `prepTime` / `cookTime` and `getTotalTime(prepTime, cookTime)` remain unchanged. When only total is known, both stay blank and description includes, for example, `Reported total: 45 minutes; prep/cook breakdown unavailable.` No invented breakdown. Such a recipe has no time badge or time-sort/filter support for that reported total; existing unknown-time semantics remain. If only one component is known, current helper still displays its sum as total: show this limitation in preview; do not label the note as a calculated total.

**Option 2, separate unapproved alternative:** `reportedTotalTimeMinutes?: number` on `Recipe` and `QueuedRecipe`, plus `RecipeOverrides` if personal control is offered. Validate finite positive whole minutes; absent is unknown. Read-only zero-cook totals remain representable through positive prep. Precedence: a valid explicit reported total is authoritative over prep+cook, with “Source-reported total” labeling and both components retained; otherwise derive from supplied components. Warn on disagreement, never rewrite components. Overrides would use the same omitted/present/field-clear semantics as existing metadata. Introduce a separate `getEffectiveRecipeTime(recipe, overrides?)` helper rather than silently altering the exported `getTotalTime` signature.

Option 2 requires: type additions; queue add/read/update forwarding; `docToRecipe` whitelist; publication serializer note (optional display text, numeric field canonical); QueueCard editing/publish forwarding; detail and RecipeCard labels; Recipes/Favorites time filters, counts and sort consistency; `RecipeEditModal`/metadata override/reset rules; tests for existing missing-field recipes and partial timings. AI ingestion must omit the new field until separately approved (current Zod schema has no reported total); do not change its prompt/model in this feature. No migration is required for optional absence, but introducing the field would be a PRD contract change. This is substantially larger than manual entry, so defer.

### Attribution

Keep `sourceURL` independently persisted, and use one visible `Description / source notes` field with helper text “Include author, cookbook and page here.” Example: `Recipe credit: Jo Lane, Family Notebook, page 18. Reported total: 45 minutes.` This is reliably stored in raw canonical content and, when preview-compatible, displayed as the description. A distinct author input that is later concatenated is unnecessary and would complicate reverse editing. Never use `addedBy` for source authorship: it is the authenticated uploader UID.

The current parser’s first-line heuristic means arbitrary author-only or multiline notes are **not reliably displayed**. The proposed publication preview flags that exact limitation; it cannot claim full note rendering. If unconstrained multiline description and standalone short author names are a requirement, that requires a separate parser/renderer contract review (prefer a bounded authored-preamble parser fix with historical equivalence evidence before adding a new author field). No shared author schema addition is recommended here.

## 6. Queue integration, validation and draft protection

Workflow: **Manual → local validation → pending review queue → explicit publication → existing enrichment.** No alternate catalog writer or collection.

| State / event | Proposed behavior |
| --- | --- |
| Select Manual | Fresh draft; key the editor by draft identity so hook confirmation/review history cannot leak. No network call. |
| Switch tabs | Keep separate manual/import drafts in modal memory. Switching does not discard; returning restores that draft. Disable import-tab switching during a request or explicitly abort/ignore the retired request by request identity. Never transfer filtered output. |
| Missing/invalid fields | Inline associated errors plus focusable summary; category blank may stage, cannot publish. Do not clear valid controls. |
| Row changes | Stable local row IDs for focus/undo, no persisted row-schema change. Remove blank rows only from submitted snapshot, with preview. Heading-only ingredient sets do not satisfy the minimum. |
| Methods | Hook recomputes suggestions from final instruction rows deterministically. `undefined` stays unconfirmed, `[]` stays explicit empty; instruction changes retain explicit set and show existing review prompt. Explicit “Confirm current choices” may call existing `picker.onChange(picker.value)` so accepting a suggested/empty set is possible without toggling. Publication captures the visible reviewed set as today. |
| Dirty close / Escape / Cancel | Same “Discard unsaved recipe?” confirmation; Keep editing gets initial focus. Restore origin focus after final dismissal; backdrop never silently discards. Add beforeunload only while dirty; no claim of guaranteed mobile browser protection. |
| Saving | Snapshot draft and initiating UID, synchronous ref guard before awaiting, disable mutation/tab/close controls, aria-busy/live status. No second enqueue request. |
| Failed queue write | Stay in editor with full snapshot and method state; inline “Couldn’t save… Your entries are still here.” Retry only after explicit user action. No transition to import error screen. |
| Auth loss | Retain draft in mounted memory bound to its initiating UID, pause save, ask to sign in again. Different-UID login cannot resume/save it. Same-UID reauth may resume. Do not store recipes in unscoped localStorage. Reload/session-resume persistence is outside this smallest design; disclose it in the close/auth copy. |
| Success | Mark saved once a queue ID resolves; freeze that snapshot. “Added to review queue” with Review queue / Close, no automatic publication and no 1.2s forced dismissal. Queue navigation failure is separate from successful save. |
| Queue edit / publish | Reuse rows and validation; allow correction of description, source URL, prep/cook and servings. Block lossy round trip, invalid category, bad URLs/servings before map preparation/write. Collision leaves pending item editable. |
| Published cleanup retry | Use persisted publishedRecipeId and original committed identity; disable editing while cleanup is pending. Do not reconstruct a different title for retry or re-enrich. |

**Duplicate guarantee:** the modal ref guard covers concurrent clicks in one mounted draft. Current `addToQueue` uses `addDoc` and cannot guarantee cross-reload or ambiguous-acknowledgment staging idempotency. Do not claim otherwise. For this smallest design, lock a resolved save, retain its ID, and rely on normalized-title create-only publication so duplicate pending drafts cannot create multiple same-title shared recipes. A failed save with uncertain acknowledgment should offer “Check queue” before retry, with no automatic second write. Durable exactly-once staging would require a separately approved optional stable draft ID argument/transaction in the existing queue path; it is deliberately outside the unchanged-signature proposal. Different titles are intentionally different recipes.

Ownership stays `users/{auth.uid}/recipeQueue/{id}`. Creation remains `pending` with `serverTimestamp()`, shared publication is atomic with `publishedAt`/`publishedRecipeId`, and cleanup remains separately retryable. Shared write authorization still relies on the existing Console rules; this client helper is not an authorization boundary. Preserve publisher nutrition when supplied by imports; manual drafts initialize it absent and cannot inherit it. Forward manual numeric servings via the existing type, not a new nutrition object.

## 7. AI boundaries and exact optional-enrichment gap

Manual entry/staging calls no `/api/ai-ingest`, `/api/cooking-step-map`, `/api/mapping/generate` or nutrition endpoint. Suggestions call only `suggestCookingMethods(instructionRows)`. Attribution URLs do not invoke fetch-recipe, public URL fetching, bookmarklet or ingestion routes.

After the user clicks Publish, current behavior is:

1. `QueueCard.tsx:88–93` serializes and obtains an auth token, then **awaits** `prepareCookingStepIngredientMap` before committing the shared recipe. This is deterministic for fully resolved recipes, otherwise may call `/api/cooking-step-map` (15-second client timeout). Non-OK responses (including filtered/unavailable responses), malformed output, timeout and network exceptions fall back to the local source-bound deterministic map.
2. `lib/recipes.ts:186–188` parses and hashes/builds that deterministic map **outside its try/catch**. Local hashing/build failure can throw and abort publication; this is the exact gap in a blanket “optional enrichment never blocks creation” guarantee. Existing optional AI failure itself is caught. Do not weaken filter handling to fix it.
3. After transaction success, `onCommitted` refreshes catalog; nutrition (unless publisher nutrition exists) and mapping-proposal generation run concurrently with `Promise.allSettled`. Helpers catch failure; nutrition attempts `needs_calc`; mapping returns null/blocked status. Both are optional for recipe persistence. Current UI awaits them before queue deletion, so a slow mapping call can keep publication controls busy for up to its 90s client bound even though the recipe exists. Approval of a proposal remains separate from runtime promotion; no mapping corpus work is proposed.

**Separate correction proposed, not performed:** protect the full optional preparation at its existing helper boundary, with return type `Promise<CookingStepIngredientMap | undefined>` on unrecoverable local failure, and omit the map when undefined. All three callers already conditionally spread a truthy map. Test local hash/build failure, 422/429/network/timeout failure, and a valid recipe committed without an embedded map; runtime already supports absent maps. Keep deterministic fallback when available and preserve the API's abuse-control/filter responses. This is an explicit exported return-type change requiring approval and all caller typechecks. Do not implement it incidentally as part of UI extraction.

No provider/model/prompt/retry/safety/quota changes. The recent `AIContentFilteredError` behavior remains terminal for recipe ingestion and per mapping reviewer slot. No filtered response data is read, recovered, reused or retried. No AI tests were run in this design session.

## 8. Implementation plan — only after explicit approval

### Production file inventory

| File | Proposed change |
| --- | --- |
| `components/AddRecipeModal.tsx` | Manual tab; isolated drafts/editor state; local validation; visible source/description; save/dirty/auth/async guards; explicit success navigation; reuse extracted form. Preserve `onClose` prop and existing import payload/filtered errors. |
| `components/RecipeDraftFields.tsx` (new) | Reusable row editor and existing picker composition, shared by Add modal and queue edit; visible labels, row add/remove/undo, optional ingredient bulk disclosure and publish preview. No fetch or persistence. |
| `lib/recipeDraftValidation.ts` (new) | Pure manual validation, URL syntax policy, serialized size and round-trip inspection. Import type-only queue shape; no Firebase or AI runtime import. Take serializer callback if needed to preserve that boundary. |
| `components/QueueCard.tsx` | Replace join/split textareas with same array editor; expose previously uneditable source/notes/timing/servings; stage versus publish validation; forward existing numeric servings; preserve methods, source nutrition and transaction/enrichment/cleanup sequence. Lock committed cleanup identity. |
| `app/queue/page.tsx` | Replace “AI-parsed recipes” copy with “Review recipes before adding to your collection.” Keep bookmarklet pipeline and catalog-refresh callbacks. |
| `app/globals.css` | Narrowly scoped modal form labels/error/scroll/44px-control layout, 390px reflow, 16px input type; preserve all page/overlay token scopes. |
| `PRD.md` (future implementation only) | Queue purpose, entry behavior, manual validation and known serialization/duplicate limitations; record approved optional-preparation correction if included. No new route/page/model field for recommended option. |
| `lib/recipes.ts` (separate approved correction) | Broaden only optional map-preparation fallback and return type described above; no time/schema/AI configuration changes. |

No required production edits to `lib/queue.ts`, `lib/recipeContent.ts`, `lib/recipeCategories.ts`, `lib/cookingMethods.ts`, `lib/aiIngestContract.ts`, `app/api/ai-ingest/route.ts`, `types/recipe.ts`, Recipes/detail/Discover pages or rules/indexes for the recommended schema-preserving design. Inspect/typecheck all existing callers if the separate helper correction is approved. Do not create a new route, Firestore collection, shared author field or reported-total field.

### Proposed private interfaces

These are design contracts, not exported application code in this session. Keep them module-private unless extraction genuinely requires an export between the two proposed files.

```ts
type EntryMode = 'url' | 'paste' | 'manual'
type EditorPhase = 'editing' | 'saving' | 'saved'
type DraftFields = Pick<QueuedRecipe,
  'title' | 'cuisine' | 'category' | 'ingredients' | 'instructions' |
  'imageURL' | 'sourceURL' | 'description' | 'servings' | 'prepTime' | 'cookTime'>
type DraftField = keyof DraftFields
type DraftIssue = { field: DraftField; rowIndex?: number; message: string }
type DraftValidation = { errors: DraftIssue[]; warnings: DraftIssue[]; value: DraftFields }
type RoundTripIssue = { field: 'ingredients' | 'instructions' | 'description'; rowIndex?: number; before: string; after: string[] }
type RecipeDraftFieldsProps = {
  value: DraftFields
  onChange: (next: DraftFields) => void
  errors: readonly DraftIssue[]
  disabled: boolean
  methods: CookingMethodPickerProps
  methodsNeedReview: boolean
}
function createBlankManualDraft(): DraftFields
function splitIngredientLines(text: string): string[]
function validateManualDraft(draft: DraftFields, boundary: 'queue' | 'publish'): DraftValidation
function inspectRecipeRoundTrip(draft: DraftFields, serialize: (draft: DraftFields) => string): RoundTripIssue[]
```

A parent-owned mode-specific editor holds explicit method confirmation and reviewed instruction snapshot, source nutrition for imports only, initiating UID, dirty baseline, request generation and savedQueueId. Transitions: URL/Paste idle → requesting → imported editing or existing import error; Manual selection → manual editing; editing → validation error or saving; saving → editing with save error or saved; saved → explicit queue navigation/close. No filtered-error → manual transition. Draft tab switching restores a separate instance; Start over and close route through dirty confirmation. No new persistence state enum.

### Regression plan

Require a **fresh full baseline before future implementation**. Historical report is 1,996 total / 1,995 passed / 1 skipped, not a verified count for this session. Estimate **48 new tests** (exact count to settle after implementation), plus existing regressions:

| Path | Estimated additions / acceptance coverage |
| --- | --- |
| `tests/addRecipeModal.test.tsx` | 16: Manual makes zero AI calls; URL/Paste unchanged; blank init; sourceNutrition/import fields excluded; mode isolation; stale response ignored; invalid fields; row edits; methods/suggestions/empty selections; failed save visible; rapid duplicate clicks; same/different UID; saved state; dirty Escape/cancel/tab behavior. |
| `tests/recipeDraftValidation.test.ts` (new) | 12: usable minimums excluding headers; blank rows; category stage/publish distinction; strict servings and zero/invalid time; safe URL schemes/credentials/private literals; length/byte caps; quantities/repeats/group headings; short-step loss; multiline row splitting; footer truncation; description heading collision; short-credit display mismatch. |
| `tests/recipeQueueCategories.test.tsx` | 5: shared row editing without boundary loss; editable source/timing/notes; numeric servings forwarded; source attribution survives publication; round-trip mismatch prevents publish and preserves queue. |
| `tests/queuePublication.test.ts` and `tests/recipeWriteBoundary.test.ts` | 4: duplicate normalized-title collision leaves original unchanged; simultaneous/repeated publication; cleanup retry never re-enriches; committed identity locked. |
| `tests/bookmarkletQueuePersistence.test.ts` | 4: real synthetic queue Timestamp/notes/source round trip; explicit empty methods; imported publisher nutrition unchanged; representative-rule owner/non-admin publication denial. Existing tests already cover cross-UID writes. These rules are representative fixtures, not proof of current Console configuration. |
| `tests/cookingStepMappingPublish.test.ts` | 4, if separate correction approved: local hash/build failure; filtered non-OK response; optional absence successfully publishes; independent postcommit failures do not invalidate save. |
| `tests/manualRecipeAccessibility.test.tsx` (new) | 3: associated labels/errors and focus summary; keyboard trap/dirty confirmation/restore; stable row focus and accessible add/remove controls. |

Also rerun `tests/recipeContent.test.ts`, `tests/recipeContentWave1a.test.ts`, `tests/recipeContentContamination.test.ts`, `tests/cookingMethodPicker.test.tsx`, `tests/cookingMethods.test.ts`, `tests/bookmarkletQueue.test.tsx`, `tests/aiIngestRoute.test.ts`, `tests/ai.test.ts`, `tests/aiBoundaryCoverage.test.ts`, `tests/aiAbuseCoverage.test.ts` and `tests/cookingStepBlindReviewerAi.test.ts`. Keep the same normalized content hashes for historical fixtures. Use synthetic fixtures/mocks and existing dynamically isolated demo emulator support only; no production auth/data writes or live AI tests. Verify the actual Console rules read-only if separately authorized; never change them to make a test pass.

Browser acceptance at **390×844 and 1280×900** after approval: tab navigation/arrow-key tablist semantics; visible labels; 44px touch areas; no overflow at 200% zoom; long recipe scroll; keyboard-visible footer; focus trap/restoration and error summary; confirmation; offline failure retaining draft; double-click and Enter save; auth loss; explicit source/image behavior; saved versus published distinction. Figma geometry/font checks do not replace these tests.

### Commands, deployment and rollback

```bash
export PATH="/opt/homebrew/opt/node@24/bin:$PATH"
node --version
npm run typecheck
npm run lint
npm run build
npm test -- --maxWorkers=1
```

Run those on untouched approved starting commit for baseline, then after implementation; no dependency upgrades. Focused `npx vitest run <existing-or-new-test-paths> --maxWorkers=1` is useful while editing. Check `git status --short` and explicit file diffs, then review the complete implementation before any separately authorized production release. Keep build failure logs; stop after three consecutive failures per CLAUDE. No live AI tests required.

Future release: after product approval, implementation checks and release authorization, stage exact files, commit and push main through the existing Vercel deployment flow. Review preview with synthetic data and no real saves before production verification. No Firebase CLI deploy. Roll back by reverting the feature commit on main through the same pipeline or restoring the prior Vercel deployment; existing manual queue records remain readable structured drafts, with optional source/description fields already supported. Rollback does not delete published recipes, queues or mappings. No migration/data rollback is necessary for recommended timing/attribution choices.

## 9. Required follow-up and limits

1. Product owner reviews the Figma frames and approves or revises the proposed contracts. Production work remains stopped at this gate.
2. Before implementation, run fresh Node 24 baseline and confirm no intervening source changes. The historical baseline is not a current result.
3. Decide whether to include optional ingredient bulk entry and the separately scoped map-preparation hardening. Unconstrained multiline notes/steps, typed instruction sections, durable draft resume, exactly-once queue staging and reported-total schema remain separate decisions.
4. Current Console authorization and live optional enrichment behavior were not exercised. Representative emulator tests do not establish deployed rules. This design uses no production data, no recipe/queue writes and no AI service calls.

## 10. Design-session verification

- `npm run build` **PASSED** using Node `v24.19.0` from `/opt/homebrew/opt/node@24/bin`; compilation, TypeScript, page-data collection and generation of all 32 static pages completed. No deployment was performed.
- Eight synthetic serializer/parser probes recorded exact raw content and parsed results. They establish the reported limitations on this commit; they are not a full app test baseline.
- Figma readback confirms 12 review frames, editable text/component/vector hierarchy, no image-filled nodes, the two actual product font families and zero detected horizontal text overflow at 390px and 1280px. Full form and viewport screenshots were visually inspected; button sizing was corrected to 44px. Static geometry is verified; browser interaction remains future work.
- Only three files were created in `docs/design/manual-recipe-creation/`: this proposal, `parser-evidence.json` (local synthetic discovery evidence) and `figma-manifest.json` (exact file/page/frame IDs and structural QA). No tracked application file changed. The two pre-existing unrelated untracked files remain untouched.
- Full tests, lint and a separate typecheck command were not run in this design session. A fresh complete baseline remains required before any implementation; the successful build includes TypeScript checking.
