# Prompt 4D.3 — Priority ingredient normalization

Session date December 3, 2026 (America/New_York). The owner replay now finds **two actual
priority matches**, both sharing boneless pork shoulder. There is also one recovered
same-variety cucumber relationship when the smashed cucumber bowl is the plan. The pork
plan's cucumber source includes an explicit fallback to unspecified sliced cucumbers.
Whether to use the primary variety from such a line for matching remains a product decision.

## Baseline and provenance

Local and GitHub `main` resolved to `cd5dd91563ce3b91ad8746ad49aefaa4f7dd68bc`. Vercel
returned that exact SHA, branch `main`, target `production` and state `READY` for
`dpl_EwZMh8gkCDdM4NNe1LS6SeRHFyZU`. Fresh full baseline on Node 24.19.0 and npm 11.17.0
was **2,487 passed, one intentional skip, zero failed out of 2,488**.

The effective November 30 snapshot contains 288 recipes. The archived catalog loader,
plans and review inventory came from `/private/tmp/mea-rec-audit-574d685`,
`/private/tmp/mea-4d1-2026-12-03` and its referenced review data. The browser harness
came from `/private/tmp/mea-4d2-2026-12-03`. Replay builds the baseline scoring engine
from the verified Git revision and uses the same recipes, effective text, plan scenarios
and shortlist selection in both passes. The owner replay uses only actual catalog candidates.
Private artifacts for this session are retained in `/private/tmp/mea-4d3-2026-12-03`.

## Ingredient evidence

The recipe extractor read each line from the effective INGREDIENTS section. Shared grocery
preparation kept the authored product and preparation text after parsing the leading quantity.
The first two genuine preparation misses were both priority under v4, but they compared
unequal to differently prepared versions of the same purchase. All items in this table use
weight 3 in both policies. Pork is Meat & Seafood and cucumber is Produce.

| Effective recipe | Exact source line | Shared grocery identity | Recommendation v4 | Recommendation v5 |
|---|---|---|---|---|
| `pressure-cooker-spicy-pork-shoulder` | `5 pounds boneless pork shoulder, cut into two or three pieces` | `boneless pork shoulder cut into two or three piece` | `boneless pork shoulder cut into two or three piece` | `boneless pork shoulder` |
| `smashed-cucumber-edamame-rice-bowl` | `2 Persian cucumbers, smashed and torn into rough pieces` | `persian cucumber smashed and torn into rough piece` | `persian cucumber smashed and torn into rough piece` | `persian cucumber` |
| `pressure-cooker-spicy-pork-shoulder` | `6 Persian cucumbers, thinly sliced (or about 4 cups sliced cucumbers)` | `persian cucumber thinly sliced or about 4 cup sliced cucumber` | `persian cucumber thinly sliced or about 4 cup sliced cucumber` | `persian cucumber thinly sliced or about 4 cup sliced cucumber` |

“Thinly sliced” is preparation and “Persian cucumbers” identifies the primary purchased
product. The parenthetical introduces an unspecified-cucumber alternative with a different
measurement. Both varieties remain distinct, so the complete line retains its alternative.
The documentary correction is that the “thinly sliced” line is in the **pork plan**, while
the bowl has the “smashed and torn” line.

| Catalog relation | Exact counterpart | Result |
|---|---|---|
| Boneless shoulder, recipe `194` (Pressure-Cooker Easy Pork Posole) | `- 1/2 pound boneless pork shoulder, cubed` | v4 already produces `boneless pork shoulder`. v5 makes the plan compare equal. |
| Boneless shoulder, `pressure-cooker-garlicky-cuban-pork` | `1 4- to 5-pound boneless pork shoulder, cut into 4 pieces` | v4 `4- to 5-pound boneless pork shoulder cut into 4 piece` → v5 `boneless pork shoulder`. |
| Persian cucumber, `tzatziki-chickpea-salad` | `1 pound Persian cucumbers, halved lengthwise and cut into ½-inch pieces` | v4 `persian cucumber halved lengthwise and cut into ½-inch piece` → v5 `persian cucumber`. Matches the bowl. |
| Unspecified bone, recipe `188` (Instant Pot BBQ Pulled Pork) | `- 4 pounds pork shoulder, cut into 3-inch chunks` | v5 `pork shoulder`, distinct from boneless. Matches the unspecified cut in controlled N2. |
| Explicit skin, `instant-pot-milk-braised-pork-maiale-al-latte` | `3 pounds boneless, skinless pork shoulder, cut into 4 large chunks` | v5 `boneless skinless pork shoulder`, distinct from the plan's unspecified skin. |
| Other cuts/forms, `tacos-al-pastor`, `dan-dan-noodles`, `pork-chile-verde` | `2-3 pound Pork Loin cut into thin slices`, `8 ounces ground pork`, `1 ½ pounds pork shoulder or butt, cut into 1-inch cubes` | All distinct from exact boneless shoulder. |
| Different variety, `orzo-salad` | `½ English cucumber, diced ½-inch (about 1½ cups)` | English remains distinct. |
| Unspecified or alternative variety, `japanese-teriyaki-salmon-bowl`, `chilecrisp-tofu-tomatoes-and-cucumbers` | `1 cucumber, thinly sliced`, `2 Persian or mini seedless cucumbers` | Both remain distinct from exact Persian cucumber. |

## Correction and protections

`lib/recipeIngredientOverlap.ts` projects a recommendation identity after shared grocery
preparation. The rule for shoulder accepts a complete comma- or semicolon-delimited “cut into”
clause ending in pieces, chunks or cubes, with optional bounded counts and sizes. A verified
count syntax admits “two or three” as a count of pieces. The leading hyphenated pound range in
the Cuban pork line is parsed as purchase size for this projection when the remaining whole
product is a recognized shoulder. Original evidence labels remain authored. Bone, cut, skin,
fat, temperature and cooking/preserving form distinctions survive, including explicit versus
unspecified characteristics.

The Persian rule checks the exact variety, with optional explicit fresh marker, and a
complete verified suffix with peeling, slicing, chopping, lengthwise halving, cutting or
“smashed and torn into rough pieces.” It allows a comma, semicolon or whitespace at the
product/preparation boundary. It preserves explicit fresh wording and uncertified product
forms. Shared storage-conflict checks run before projection. An explicit can, measured
package or countable purchase unit cannot gain a whole-product alias through these rules.
Compound and alternative products remain distinct. Candidate comparison still uses exact
identities, their first authored label and consistent category and weighting.

`ingredient-overlap-v5` invalidates the v4 recommendation cache identity. Weights remain
3/1/0. Ranking remains distinct priority match count, weighted score, coverage, shared count,
then recipe ID. The version-2 API payload, analysis instructions, priority/supporting count
derivation, 30+10 AI shortlist, ten-entry owner LRU, canonical context and AI abuse controls
use their existing contracts. Only two production modules changed.

## Actual owner ranking

Counts in parentheses are priority/supporting evidence. The first three rows give the exact
top three. In v5 both pork recipes score 3 and rank ahead of the bowl, which still scores 5.

| Rank | v4 | v5 |
|---:|---|---|
| 1 | `smashed-cucumber-edamame-rice-bowl` (0/5) | `194` (1/0) |
| 2 | `korean-bulgogi-beef-bowls` (0/5) | `pressure-cooker-garlicky-cuban-pork` (1/0) |
| 3 | `miso-glazed-eggplant` (0/4) | `smashed-cucumber-edamame-rice-bowl` (0/5) |
| 4 | `gochujang-noodles-with-crispy-tofu` (0/4) | `korean-bulgogi-beef-bowls` (0/5) |
| 5 | `japanese-cold-soba-noodle-salad` (0/4) | `miso-glazed-eggplant` (0/4) |
| 6 | `schmancy-hot-smoked-salmon` (0/3) | `gochujang-noodles-with-crispy-tofu` (0/4) |
| 7 | `taiwanese-three-cup-tofu` (0/3) | `japanese-cold-soba-noodle-salad` (0/4) |
| 8 | `197` (0/3) | `schmancy-hot-smoked-salmon` (0/3) |
| 9 | `filipino-brased-chicken-tocino` (0/3) | `taiwanese-three-cup-tofu` (0/3) |
| 10 | `sticky-pineapple-ribs` (0/3) | `197` (0/3) |

The candidate count with priority evidence increased 0 → 2. Posole moved 94 → 1 and Cuban
pork 222 → 2. Both enter the 40-entry AI shortlist, replacing Honey Butter Glazed Carrots
and Slow Cooker Hot Honey Chicken. The bowl retains shortlist membership. Its existing five
matches are soy sauce, rice vinegar, sesame oil, honey and sesame seed. Two priority recipes
leave the existing fewer-than-three fallback prompt in effect. The pool available to **Show
more matches** before any AI picks grew 66 → 68. Excluding each run's first three shortlisted
IDs as a deterministic example left 63 → 65. Actual AI selections and resulting exclusions
depend on the response.

## Prior scenario replay

Across the 12 historical/controlled and eight 4D.1 scenarios, candidates with priority
evidence in the top three increased from 37/60 to 40/60. The sum of distinct priority
matches within those candidates increased 47 → 50. The first 12 scenarios and N3–N8 keep
their full ranking, shortlist and relationship sets. N1 is the owner run above. N2 recovered
one unspecified shoulder relationship with actual recipe `188`, moving 167 → 1, replacing
Chopped Thai Shrimp Salad with Garlic Lime Dressing in that shortlist and moving its top
supporting match 1 → 2. Both replayed scenarios use the existing 40 slots. In the additional
reciprocal bowl-as-plan replay, Tzatziki Chickpea Salad moves 8 → 2, priority evidence grows
from one to two (scallion plus Persian cucumber) and weighted score grows 5 → 8. Shortlist
membership is identical in the reciprocal replay.

The reviewed shortlist retains **43/57** strong opportunities, with zero new reviewed strong
entrants or losses. The recovered candidates in N1/N2 have no archived strong review in those
scenarios. Across the 20 scenarios, summed shortlist category counts stay 202, while cuisine
counts increase 396 → 397 through Cuban representation in N1. N1's top three retain three
cuisines and three categories, with Cuban and Mexican cuisines and Soups, Stews & Chili entering.
N2 gains an American Beef & Pork top-three entrant and retains its shortlist category and
cuisine sets. The reciprocal bowl plan adds Greek to its top three, with its original shortlist
representation. Six source rows changed recommendation identity in the full catalog. The
20 scenarios expose three new relationships and the reciprocal run one more. The replays
lose zero previously shared relationships.

## Frozen evaluation and shared grocery differential

The targeted development fixture was frozen before any production source edit.
All 11 expected matches failed under v4. Under v5 all 11 match in both directions,
all 22 protected definitive pairs stay distinct, and all three ambiguous pairs abstain.
Each fixture row records classification, rationale and provenance.

| Frozen set | TP | FP | TN | FN | Ambiguous | Recall |
|---|---:|---:|---:|---:|---:|---:|
| Historical challenge | 64 | 0 | 20 | 0 | 0 | 100% |
| Development v1 | 12 | 0 | 11 | 1 | 5 | 92.3% |
| Holdout v1 | 41 | 0 | 55 | 0 | 12 | 100% |
| Protected controls (original + additional) | 0 | 0 | 26 | 0 | 0 | — |
| Holdout v2 | 35 | 0 | 58 | 4 | 23 | 89.7% |
| Targeted 4D.3 development | 11 | 0 | 22 | 0 | 3 | 100% |

Zero protected failures and zero changed v4 predictions in the legacy frozen sets.
The pre-existing misses D03 and V002–V005 remain. Fingerprints verified:

- `development-v1.json` — `bb0d1b868fbeca4e70cc35a7921096255908f499073750446b73c29fdbb586f8`
- `holdout-v1.json` — `236e31e1ed8e11d4aa3bb2119f28c178f54cf7cc7282867414cf437bf04de237`
- `holdout-v2.json` — `6005c2f055189540f2fab6550fd97ec36c406ca5b94712996fd3504087875225`
- `priority-preparation-v1.json` — `a1641195e70b3ede521d0887c52eb1bb2b8559a249ea460b509f75eab7f53ecf`

Complete ordered shared grocery output matched the prior digest for all 3,834 rows, with
3,739 non-null preparations across 288 recipes. SHA-256
`23949dfc8f1977eb16686b89f141ed24214839af49cc23783963602c333e98b7`.

## Design gate and browser evidence

No UI source edits. Chromium 159.0.8154.6 exercised the existing Discover page with synthetic
catalog, auth and week data, and an intercepted schema-2 AI response. Both widths showed
corrected pork and Persian cucumber names on AI and deterministic cards, with soy sauce
behind the supporting disclosure. Three matches appeared first, two more appended, and
the displayed AI picks and zero-overlap recipes were excluded. Keyboard focus and existing
announcements passed. Add to plan recorded exactly one synthetic write to the selected
week and removed the added recipe from eligibility. The browser logged one intercepted
recommendation POST per viewport, zero additional POSTs, zero database requests and no
additional subscriptions during browsing. There were zero page errors, clipped evidence
elements or horizontal overflow. The cards used one column at 390 px and three at 1440 px.
The Discover integration suite also exercised effective overrides, owner/week isolation,
Existing and Both modes, and existing plan addition.

The 1440 px AI fixture still exposes the inherited desktop RecipeCard title/bookmark
overlap on long titles (IR-08). The ingredient evidence stayed readable and neither
viewport had clipping or horizontal overflow in the deterministic match section.

Local screenshots live in
`/Users/johnfolstrom/.codex/visualizations/2026/12/04/01a23e84-192d-7f40-a770-8b22c2e8a162/prompt-4d3/`.
For each of 390 and 1440, the folder contains `original-<width>.png`, `first-batch-<width>.png`,
`priority-and-supporting-<width>.png`, `exhausted-<width>.png` and `empty-<width>.png`.

## Automated release checks

`npm run typecheck` passed. `npm run lint` passed with six existing warnings and zero errors.
`npm run build` passed with Next.js 16.3.1 Turbopack and 32 generated static pages.
The focused suite passed 380 tests, and the frozen evaluation command passed 63.
The change adds 43 tests over the 2,488-test baseline. The first post-build full run
reported 2,529 passing tests, one intentional skip and one test failure, plus a suite
teardown failure. The two timeouts were in `groceryCleanupPersistence.test.ts` and
`groceryPersistence.test.tsx`. The second run reported 2,523 passing and eight skipped
after a Firebase CLI loopback port collision prevented the seven bookmarklet persistence
tests from running. The third full run passed with **2,530 passing, one intentional skip,
zero failures and 2,531 total**. Both retries used the original test configuration and
timeouts. The separately tracked Add Recipe Modal timing failure did not recur.

## Prompt 4E.1 handoff

Independently review whether the recovered pork suggestions are appropriate meals for the
same week and assess the distinction between availability, deterministic rank and actual
AI recommendation quality. The archive supplies no new live AI result or device and
assistive-technology observations. Ask the product owner before implementing any
primary-product inference from ingredient alternatives or any cross-variety substitution.
The Add Recipe Modal timing issue remains independently tracked in the 4D.2 report.
The broader initiative remains open pending Prompt 4E.1 and product-owner acceptance.
