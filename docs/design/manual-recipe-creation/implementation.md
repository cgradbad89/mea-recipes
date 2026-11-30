# Manual recipe creation — implementation and verification

Implementation date: November 30, 2026 (America/New_York). Approval: product owner explicitly approved all 12 mockups on November 29, 2026 in the implementation request.

## Executive result

Implemented and verified Manual in the existing Add Recipe modal and reused the same structured editor in Queue. All local release gates pass for the approved supported-content/publication-preview contract. The exact subsequent commit, push and deployment evidence is recorded in the final session report; it cannot be embedded as this document’s own commit hash. No production test recipe or live AI request is part of verification.

## Design gate and discrepancy resolution

Approved Figma file: `hl35gWdFX1eMN3b9nb0uKX`; page `0:1` (historical page name: “Manual creation · Pending owner approval”). Primary populated frame: `2:149`.

| Approved view | Frame |
| --- | --- |
| Three entry options | `2:23` |
| Desktop blank / populated | `2:48` / `2:149` |
| Mobile blank / populated | `2:271` / `2:371` |
| Validation / failed save | `2:492` / `2:595` |
| Successful queue save | `2:719` |
| Ingredient bulk entry | `2:737` |
| Desktop viewport | `3:424` |
| Mobile blank / populated viewport | `3:491` / `3:557` |

The request asks both to follow the proposal exactly and to make parser corrections. The approved proposal explicitly excludes a generic parser change and instead retains exact queue arrays, warns at staging, and blocks lossy publication. This discrepancy was reported before editing and a clarification was offered. Work followed the narrower approved proposal; **the serializer, parser, historical content format, parser version and catalog hashes are unchanged**. This is a supported-content authoring feature with explicit publication validation, not unrestricted rich-text serialization.

The Figma `get_design_context` request for `2:149` returned the Starter-plan MCP call limit. No live frame or screenshot could be independently inspected in this session. Implementation used the approved local proposal, all manifest identities, actual existing form/picker components, Tailwind tokens and product fonts. No substitute design or full-UI image asset was created. The original artifacts were reviewed for secrets/unrelated material; they contain design documentation and original synthetic recipe text. Approval annotations supersede their historical pending language without renaming the actual Figma page.

## Feature behavior

- URL and Paste Text keep their existing authenticated `/api/ai-ingest` payloads and filtered-error behavior. Manual is independently selected and never activated by a filtered response.
- Manual starts with blank fields, unresolved category, one ingredient and one instruction row, no publisher nutrition, no method confirmation and no invented times or servings.
- Supported fields: title, canonical category, cuisine, servings, prep/cook, ingredient and preparation rows, cooking methods, description/source notes, original source URL and image URL. Author/cookbook/page credit and reported total time use the existing description field.
- Queue edit validates changed fields, including newly entered unsafe URLs or ambiguous servings, without applying new manual minima to unchanged legacy/import fields. Publication still requires valid final values.
- Structured row editing is shared with Queue. Add/remove/Undo and stable local identities preserve ordered rows. Optional ingredient paste previews exact trimmed newline-separated rows, blank omission and duplicates before explicit append; Undo removes only appended rows. Bulk instruction parsing remains deferred by design.
- Separate mounted drafts survive entry-method switches. Dirty Start over/Cancel/Close/Escape requires Keep editing/Discard. There is no persistent autosave. Failed saves preserve fields and methods and offer Check queue for uncertain acknowledgment.
- Saves are bound to the initiating UID; auth loss or a different UID pauses save. Same-UID reauthentication can resume. A synchronous guard prevents concurrent saves; controls are disabled while saving. A resolved save freezes the draft and offers explicit Review queue/Close without automatic publication.
- Manual authoring/staging performs zero AI, recipe-fetch, nutrition or mapping calls. Entered attribution is never fetched. Image loading requires explicit Preview image.

## Content integrity — all eight discovery probes

The new parameterized tests reproduce the exact discovery content and parser outputs, then exercise the approved publication gate. Queue arrays are retained even for unsupported content.

| Probe | Result under approved contract |
| --- | --- |
| `normal-groups` | Passes unchanged; ingredient subsection, Unicode fraction and ordering survive. |
| `short-steps` | Flags dropped short steps; publication blocked until explicit revision. |
| `instruction-heading` | Flags changed rows and standalone instruction headings; combine an alternative label with its action. Headings cannot become executable steps through this flow. |
| `multi-paragraph-row` | Retains the complete queue row; flags runtime splitting and blocks publication. Queue editing no longer splits untouched paragraphs. |
| `footer-boundary` | Flags the storage/footer boundary and lost tail; move storage guidance into description before publishing. |
| `description-heading` | Flags ingredient loss and description display mismatch; no silent heading collision. |
| `short-attribution` | Flags the difference between stored credit and displayed description; use a preview-compatible credit paragraph. |
| `ingredient-truncation` | Flags the Notes boundary and lost tail; publication blocked. |

The existing catalog's supported formats retain their original parsing. Supported ingredient headers remain presentation rows and are excluded by existing grocery/nutrition guards. No new instruction-heading format or schema was introduced. Blank description retains the legacy parser's inferred-description behavior; the gate compares a description only when the author supplied one.

## Representative end-to-end fixture and servings

`tests/helpers/manualRecipeFixture.ts` contains an original “Orchard Paprika Pressure Braise”: four servings, 13 ingredients, six primary steps plus one actionable slow-cooker alternative, a broiler finish, author Jo Lane, source URL and reported total of 75 minutes with no prep/cook breakdown or publisher nutrition.

Actual Manual form handlers stage the complete fixture with zero AI requests. QueueCard tests forward numeric `servings: 4`, unchanged `Serves: 4`, source URL and full notes; preserve all 13/7 ordered rows and both `pressure_cooker` / `slow_cooker`; and do not infer Grill from broiling. Actual isolated Firestore SDK tests stage/read the pending Timestamp-bearing draft, atomically create/read the shared recipe, verify content and numeric servings, recognize an idempotent publication retry and reject a duplicate title without changing the existing recipe.

Blank servings omit the numeric shared field. Ranges/prose/nonpositive/nonfinite values cannot be silently converted. The shared write boundary validates an optional numeric count. A mocked existing nutrition-engine regression proves recipe-level four servings are used for per-serving calculation without the default-servings flag. Publisher nutrition remains authoritative and suppresses computed nutrition, as before. No historical backfill was performed.

## Optional enrichment and mandatory writes

`prepareCookingStepIngredientMap` now catches local parse/hash/build failure as well as its existing request failure boundary, returning an optional map. Available deterministic maps remain fallback; unavailable maps are omitted. Diagnostics contain only bounded application codes and an HTTP status where available; diagnostic sink failure cannot block publication. Filtered/limited non-OK bodies are not read, accepted or retried. No fallback model or request was added.

Queue publication's mandatory validation, owner authentication, create-only atomic transaction, duplicate handling and Firestore errors remain outside this optional boundary. Postcommit nutrition and mapping-proposal generation retain their independent `Promise.allSettled` workflows. Synthetic failures of either/both still leave the recipe published. Published cleanup retries lock editing and skip repeat preparation and enrichment. Existing AI wrapper/provider/model/prompts/filtering/abuse-control/retry policies are unchanged.

## Visual and interaction verification

A temporary localhost-only harness bundled the **actual** AddRecipeModal, RecipeDraftFields, CookingMethodPicker, validator, parser and exact existing serializer function with the repository's installed Next-bundled webpack/TypeScript/React/Tailwind. Authentication, queue persistence and import fetch were replaced at module boundaries with synthetic mocks. Existing built Cormorant Garamond and DM Sans fonts were used. No dependencies or production routes were added. This is actual-component browser evidence, not a live Firebase integration test or a live Figma comparison.

Observed at 1280×900: modal width 672px and document width 1280px. Observed at 390×844: modal width 358px, 16px outer padding and document width 390px; no horizontal document overflow. Metadata stacks on mobile. Final visible modal buttons are at least 44px high. The 193-character alternative step autosizes without internal clipping (`clientHeight == scrollHeight == 216`) after desktop/mobile width changes. One main dialog scroller and sticky heading remain in use.

Observed interactions: manual blank/populated forms; 13/7 original recipe; ingredient paste preview; validation summary focus; zero-AI suggestions and explicit confirmation; tab restoration; saving disables close/tabs/fields; success remains visible with explicit navigation; failed save preserves entries; dirty Escape focuses Keep editing; Keep editing restores focus to the Manual tab; adding a row focuses the new control. No application-origin browser errors were observed; the one captured console error came from an unrelated Chrome extension. Browser viewport override was reset.

Screenshot references (all local actual-component renders):

- [Desktop blank](screenshots/desktop-blank.jpg), [validation](screenshots/desktop-validation.jpg), [populated top](screenshots/desktop-populated-top.jpg), [publication preview](screenshots/desktop-publication-preview.jpg), [saving](screenshots/desktop-saving.jpg), [success](screenshots/desktop-success.jpg), [failed save](screenshots/desktop-failed-save.jpg), [discard confirmation](screenshots/desktop-discard-confirmation.jpg).
- [Mobile blank](screenshots/mobile-blank.jpg), [populated top](screenshots/mobile-populated-top.jpg), [methods](screenshots/mobile-populated-methods.jpg), [bulk preview](screenshots/mobile-bulk-preview.jpg), [failed save](screenshots/mobile-failed-save.jpg), [final long instruction](screenshots/mobile-long-instruction.jpg), [final desktop interaction check](screenshots/desktop-final-top.jpg).

Intended reference mapping (local implementation was checked against the documented constraints; live Figma comparison is unavailable):

| Local screenshot/state | Approved target frames |
| --- | --- |
| Desktop blank | `2:48`, `3:424` |
| Desktop populated top / preview | `2:149`, `3:424` |
| Mobile blank | `2:271`, `3:491` |
| Mobile populated top / methods | `2:371`, `3:557` |
| Desktop validation | `2:492` |
| Desktop/mobile failed save | `2:595` (mobile reflow from proposal) |
| Desktop success | `2:719` |
| Ingredient paste preview | `2:737` (mobile reflow from proposal) |
| URL / Paste Text / Manual tabs | `2:23` |

The early state screenshots precede nonvisual focus/row-identity corrections and the final capacity-help paragraph. Mobile blank and final long-instruction/desktop-interaction screenshots were recaptured after those interaction fixes. Direct pixel comparison with Figma and live device/virtual-keyboard/screen-reader verification remain unavailable; no inaccessible frame is claimed as visually verified.

Verified implementation/source identities (SHA-256):

```json
{
  "components/AddRecipeModal.tsx": "f27b9a9062352c76c72343d8c586073e6f39ea19812cb725825fd741ef767077",
  "components/RecipeDraftFields.tsx": "95824fae5600afc8fa48ee83906c18cd7b268111ed39b78726c3197792090b60",
  "components/QueueCard.tsx": "792aa692c350f32b8338d00bfea59a5be79b8e5c7456584fd6bcdafe6873de70",
  "lib/recipeDraftValidation.ts": "322b30c3ba7cc549987860d73302f1dd41ff89d1b1bf4df44111b4cf48890633",
  "lib/recipes.ts": "0681e47a6d35a14dea34460d75e4c98edb7363e1afc0211fb29a1e0a9a0f7387",
  "lib/queue.ts": "39ce6d54f46426e03d3116ba05328a65fb3e1bdb20d625ea4e2abbeca5641c78",
  "lib/recipeContent.ts": "a9ddbb6019b905411dffd2cb19c073962c523739d73711b47de35b9a19d8b212"
}
```

## Files modified

| Repository-root path | Reason |
| --- | --- |
| `components/AddRecipeModal.tsx` | Manual entry, isolated drafts, shared editor, validation and protected save/close flow. |
| `components/QueueCard.tsx` | Structured shared editor, publication gate, numeric servings and committed cleanup protection. |
| `lib/recipes.ts` | Optional preparation fallback/diagnostics and mandatory numeric-servings validation. |
| `app/queue/page.tsx` | Queue copy includes manual authoring. |
| `app/globals.css` | Scoped form help, touch targets and safe-area actions using existing tokens. |
| `PRD.md` | Document authoring/queue/content/timing/servings/enrichment contracts and backlog. |
| `tests/addRecipeModal.test.tsx` | Manual state/auth/AI/save/content fixture regressions, retaining imports. |
| `tests/recipeQueueCategories.test.tsx` | Shared rows, explicit range correction, numeric servings, content/enrichment/retry coverage. |
| `tests/cookingStepMappingPublish.test.ts` | Optional local/filtered/quota failure coverage and widened optional-map assertions. |
| `tests/bookmarkletQueuePersistence.test.ts` | Actual synthetic manual queue/publication/readback/retry and ownership tests. |
| `tests/recipeWriteBoundary.test.ts` | Valid/unknown/invalid numeric servings at the mandatory shared boundary. |
| `tests/nutritionEngine.test.ts` | Four-servings computation compatibility. |

## Files created / newly versioned

| Repository-root path | Reason |
| --- | --- |
| `components/RecipeDraftFields.tsx` | Shared authoring fields, stable rows, ingredient helper and publication preview. |
| `lib/recipeDraftValidation.ts` | Pure manual validation, safe URL syntax, strict servings/duration and round-trip inspection. |
| `tests/recipeDraftValidation.test.ts` | Validation bounds plus all eight frozen parser probes. |
| `tests/helpers/manualRecipeFixture.ts` | Original 13/7 representative cookbook fixture. |
| `docs/design/manual-recipe-creation/proposal.md` | Existing approved proposal, with explicit superseding approval annotation. |
| `docs/design/manual-recipe-creation/figma-manifest.json` | Existing 12-frame manifest, with approval reference. |
| `docs/design/manual-recipe-creation/parser-evidence.json` | Existing unchanged synthetic discovery evidence. |
| `docs/design/manual-recipe-creation/implementation.md` | This acceptance/release report. |
| `docs/design/manual-recipe-creation/screenshots/*.jpg` | Synthetic actual-component browser evidence, listed above. |

The unrelated pre-existing untracked `docs/hub-discovery.md` and `firebase-debug 4.log` are preserved and excluded. No dependencies, Firestore rules/indexes, AI configuration, routes, collections, author field or total-time field were added. `lib/queue.ts`, `lib/recipeContent.ts`, the classifier and existing ingestion contracts are unchanged.

## Tests, build, typecheck and lint

Fresh untouched Node 24 baseline: `npm test -- --maxWorkers=1` → **1,995 passed / 1 skipped / 0 failed / 1,996 total**, 134 passed + 1 skipped test files. The first sandbox-only attempt was interrupted after emulator port/process restrictions; the complete baseline ran with isolated local emulator access before source editing.

Focused affected suites: `npx vitest run` with all 18 paths below and `--maxWorkers=1` → **475 passed / 0 failed** on the final reviewed source. Isolated `tests/bookmarkletQueuePersistence.test.ts` → **7 passed / 0 failed**.

```
tests/addRecipeModal.test.tsx tests/recipeDraftValidation.test.ts
 tests/recipeQueueCategories.test.tsx tests/cookingStepMappingPublish.test.ts
 tests/recipeWriteBoundary.test.ts tests/queuePublication.test.ts
 tests/recipeContent.test.ts tests/recipeContentWave1a.test.ts
 tests/recipeContentContamination.test.ts tests/cookingMethodPicker.test.tsx
 tests/cookingMethods.test.ts tests/bookmarkletQueue.test.tsx
 tests/aiIngestRoute.test.ts tests/ai.test.ts tests/aiBoundaryCoverage.test.ts
 tests/aiAbuseCoverage.test.ts tests/cookingStepBlindReviewerAi.test.ts
 tests/nutritionEngine.test.ts
```

Build: two `npm run build` attempts failed at Turbopack's local CSS worker with `binding to a port — Operation not permitted`, including the elevated attempt. Final permitted alternative `npm run build -- --webpack` **PASSED** compilation, TypeScript and prerendering; it was repeated successfully after the final reviewed queue-edit guard. No build script or deployment configuration was changed. This environmental failure is not represented as a successful default Turbopack local build.

`npm run typecheck`: passed. `npm run lint`: passed with zero errors / six warnings (existing image/unused-disable warnings, with explicit browser-only image preview replacing the old modal img warning). Intermediate React ref-access findings were corrected to state-backed row IDs and effect-updated authentication refs; no rules were disabled.

**Final required full suite:** `npm test -- --maxWorkers=1` → **2,074 passed / 1 skipped / 0 failed / 2,075 total**, 135 passed + 1 skipped test files; **79 new tests**, no removed tests. Duration 75.80 seconds. It ran after the repeated successful build on the exact release source. An earlier final pass before the last two queue-edit regressions was 2,072 passed / 1 skipped / 2,073 total.

## Commit, deployment and data mutation

Starting local `main`, `origin/main`, fresh `git ls-remote` and production commit all matched `86b44931b8040abaebbfb0ac3218a1bd0d7421e8`. Production baseline: Vercel `READY`, deployment `dpl_6ecbqdmMVTe1p6E7Y19uj61bvY4r`, project `prj_f5PLUXXwIhiMMddPJAa8mR2GxpbT`, target production, alias `mea-recipes.vercel.app`.

All local release gates passed before staging. The final session report records the subsequent exact release SHA, push and deployed commit/READY status; no deployment is inferred in this pre-release document. No production recipe, queue, nutrition, map, rules or index write occurred during verification. No live AI request or Firebase deployment was made. Synthetic writes were confined to mocked handlers and isolated `demo-*` emulators; the authorized Git-triggered application deployment is a separate release action.

## PRD sections updated

Section 2 Page Inventory (Queue); Section 3 Data Model (queue purpose and numeric servings forwarding); Section 5.5 import/manual authoring; Section 5.6 parser/publication gate; Section 5.25 optional mapping preparation; Section 6 Known Sharp Edges; Section 7 Feature Backlog. Existing timing and attribution representation is described in these authoring sections; canonical schema remains unchanged.

## Unverifiable / deferred

- Figma frames inaccessible due connector plan limit; exact live visual fidelity cannot be independently claimed.
- Production authoring/publication writes and live AI enrichments intentionally not exercised. Emulator rules are representative fixtures, not proof of the current Firebase Console rules.
- Live-device virtual keyboard, screen reader and 200% zoom remain outside observed browser evidence.
- Rich instruction paragraphs, standalone typed instruction headings, bulk instruction parsing, persistent autosave, cross-reload exactly-once staging, independent reported-total/author schema and historical backfill remain deferred by the approved proposal.
- The unrelated blocked PDF/NYT ingestion and actual remaining recipe were not retried or imported.

## User instructions after verified deployment

1. Sign in at MEA Recipes, open Recipes → Add Recipe → Manual.
2. Enter title, ingredients and one complete preparation step per row. Add rows or use Paste ingredient lines… and review before appending.
3. Select a canonical category before publication; enter a single numeric servings count if known. Leave unknown prep/cook blank; put source-reported total and author/cookbook/page in one Description / source notes paragraph. Add optional source/image URLs; image preview is explicit.
4. Review suggested cooking methods and Confirm current choices, including an empty set if appropriate. Keep alternative method labels with their cooking action.
5. Inspect Publication preview. Revise any flagged rows/notes before publishing; exact unsupported rows can remain saved in Queue for correction.
6. Click Add to review queue, then Review queue. Edit/review as needed and explicitly click Publish to collection. Success in the modal alone does not publish.
7. If saving fails, entries remain in the open modal; use Check queue before retrying an uncertain save. A title collision leaves the queue draft editable; choose a distinct title or intentionally open the existing recipe. Closing/reloading does not persist an unsaved draft.
