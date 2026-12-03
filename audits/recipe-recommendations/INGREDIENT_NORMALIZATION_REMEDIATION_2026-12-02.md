# Prompt 4B — Conservative ingredient normalization remediation

December 2–3, 2026 (America/New_York). Work type: Implementation / Validation / Release verification.

**Prompt 4B readiness: PASS.** Prompt 4B.1 passed the production build, complete emulator-backed
suite, frozen evaluations, grocery differential and browser checks at 390 px and 1440 px. The
December 2 implementation and its original session evidence are retained below. [Section 10](#10-prompt-4b1-release-verification--december-3-2026)
records the December 3 verification. The broader ingredient-aware recommendation initiative
remains open.

## 1. Baseline, scope and integrity

Local `main`, `HEAD` and tracked `origin/main` initially resolved to
`d6e69eaf92a06922ba3fc6dd7b6bd89755c26f19`. Work stayed on main. Live `git ls-remote` could not
resolve github.com; remote state beyond the local tracking ref is unverified. The original
uncommitted independent audit, `docs/hub-discovery.md` and the unrelated debug log remain untouched
and unstaged. The 4A report is unchanged. There are no new dependencies, infrastructure changes,
Firestore paths/rules/indexes, persisted contracts, production fetches/writes or paid live AI calls.

Node is **24.19.0**, selected using `/opt/homebrew/opt/node@24/bin` ahead of the default Node 26.
Installed npm is 11.17.0 versus the declared 11.19.0; dependencies were not changed.
The fresh full-suite baseline discovered **2,255 tests**, matching the reported total, but emulator
loopback is prohibited here: **2,147 passed / 107 skipped / 1 failed**, with six failed suite setups
and the one emulator allocation test failing on `listen EPERM: operation not permitted 127.0.0.1`.
Of the skips, 106 are the blocked emulator cases; one is the intentional opt-in nutrition apply.
The same worker configuration is used in all full runs. No normalization code was changed before
baseline metrics and the new fixture fingerprint were established. Existing matching metrics
exactly reproduce Prompt 4A. The environment failure was investigated in
`tests/helpers/firestoreEmulator.ts::allocatePorts`; it is port reservation, before Firebase data work.

### Frozen fixtures

| Fixture | Cases | SHA-256 |
|---|---:|---|
| development-v1 (84 historical, 29 development, 14 protected) | 127 | `bb0d1b868fbeca4e70cc35a7921096255908f499073750446b73c29fdbb586f8` |
| holdout-v1 (known regression evidence for 4B) | 108 | `236e31e1ed8e11d4aa3bb2119f28c178f54cf7cc7282867414cf437bf04de237` |
| holdout-v2 | 120 | `6005c2f055189540f2fab6550fd97ec36c406ca5b94712996fd3504087875225` |

Original fixture bytes, labels, rationale, source classifications and historical predictions are
unchanged. The evaluator asserts their checksums and adds the v2 checksum/contract/uniqueness gate.
The new set was authored before implementation: 10 ingredient-only synthetic cases in each of 12
strata (preparation, whole-product, naming, citrus, cheese, storage-form, package-size, canned, meat,
compound, alternatives, contradiction). It has **39 match / 58 no-match / 23 ambiguous** labels.
Each case retains the established ID/left/right/expected/stratum/rationale/protection/source fields.
No complete recipes, raw exports, owner identifiers, credentials or historical plan membership
are committed. Reserved families include carrot/cucumber/turnip/zucchini preparations and
edamame/marjoram/apricot/cod/lamb controls. One pre-freeze duplicate check replaced the left syntax
of V055 with its bullet variant; it is formatting coverage of a known negative, not an independent
new food-family observation. Exact and reversed text duplicates across fixture versions are absent.

This is **author-created, not blinded or independently rated**. The implementing agent authored
and inspected the set; no separate reviewer was available. Labels were never changed after
freezing. The baseline was recorded before normalization; the first candidate evaluation took
place only after development checks passed. Four held-out misses were deferred, not tuned. Later,
a historical replay found a separate red-onion punctuation asymmetry; the narrow repair used the
historical raw lines and its own regression. Rechecking v2 produced **byte-identical predictions
and metrics**, including the same four misses. This is not iterative tuning against fresh-set
failures. Selected challenge sets cannot estimate catalog-wide accuracy.

## 2. Implemented rules and boundaries

The public profile/result interfaces and builder/ranker signatures are unchanged. The private
projection keeps its `raw, prepared` inputs and now returns a nullable projected item for abstention.
The engine remains pure, synchronous, deterministic, browser-safe, Firebase-free and AI-free.

1. Existing content extraction and grocery preparation run first. Artifact, measurement-only and
   confidence exclusions remain. A doubled-quantity line is recovered only when it has a verified
   measured-can shape/product, by reusing `prepareGroceryItem` on explicit can contents. Other
   ambiguous quantities remain excluded. Quantity validity and unit meaning use existing utilities.
2. Product-form evidence precedes equivalence. Explicit can/fresh, can/frozen, can/dry/dried/powdered,
   fresh/frozen, fresh/dried and frozen/dried contradictions abstain; H103 cannot match fresh or
   unambiguously canned corn. Alternatives/compounds cannot enter a whole-product whitelist.
3. Garlic clove order/spelling and explicit trailing preparation converge to `garlic`. Peeled/grated
   heads are supported. Generic prefix `minced garlic`, jarred garlic, paste, powder, salt, black or
   distinct roasted products do not become fresh-clove evidence.
4. Fresh basil, fresh leaves, chopped/torn fresh basil and the verified serving syntax converge to
   `fresh basil`. Cilantro trailing preparation preserves its fresh/unspecified marker. No global
   fresh removal or inference exists; dried/frozen/preserved herbs and blends stay distinct.
5. Ordinary whole/large eggs and explicit beaten/lightly beaten preparation converge to `egg`.
   Whites, yolks, liquid/powder products, other species and distinct prepared foods remain distinct.
6. Parmesan/Parmesan cheese and ordinary grated/freshly grated preparation converge to `parmesan`.
   Pre-grated/powdered, smoked, reduced-fat, rind and different varieties remain distinct. Explicit
   halloumi cubing is supported with consistent Dairy & Eggs/3. No general cheese-form stripping.
7. Full trailing preparation clauses are removable for explicitly whitelisted alliums, avocado,
   radish, potato, fennel, celery, Swiss chard, parsnip and kumquat products. Comma/semicolon clauses
   support the documented chop/dice/slice/mince/peel/cube/rinse/scrub/halve vocabulary; the exact
   verified produce-name suffix also supports omitted punctuation. Prefix stripping is limited to
   verified fresh basil. The sole naming alias is `green onion` → `scallion`.
8. Supported complete chicken/pork cuts and salmon/cod fillets can lose an explicit preparation
   clause while retaining cut, bone, skin, raw/cooked and fresh/frozen qualifiers. Leading numeric
   percentages and ground-meat fat ratios are retained from original source where quantity parsing
   otherwise removes them. No general parser or grocery identity changes were made.
9. Lemon/lime parts map to whole fruit only with explicit positive whole-fruit source wording:
   juice/zest of a count, whole fruit juiced/zested, or fresh juice from the same named whole fruit.
   Generic/bottled juice, purchased zest, extract, concentrate and other species stay distinct.
   No remaining-juice/zest quantities are inferred.
10. Explicit cans of chickpea, black bean, coconut milk and all existing supported tomato products
    converge by exact product. Numeric counts, optional `of`, recognized parenthesized/unparenthesized
    size and the verified word `one` are accepted. Shared unit recognition and quantity utilities
    remain authoritative. Drained/rinsed suffixes are preparation of those exact canned products;
    diced/crushed/whole tomatoes stay distinct. Category is Canned & Jarred/1.
11. Measured package/button-mushroom, block/sharp-cheddar and bag/frozen-corn-kernel pairs are the only
    new non-can quantity-only container rules. Unknown containers, sizes and products remain
    conservative. Jar/bottle/box evidence for protected fresh product families keeps its form;
    the inherited same-product mustard jar match is retained. Containers are not all shelf-stable.
12. Category is canonical for verified equivalent identities before the unchanged 0/1/3 weighting
    policy and deduplication. Frozen corn keeps the current Produce/3 policy; halloumi is explicitly
    Dairy & Eggs/3. Staples and perishability lists are unchanged. The first occurrence supplies an
    accurate display name. Can evidence remains visible, e.g. `canned black beans, rinsed`.

No fuzzy matching, substring matching, AI synonyms, ingredient substitution, general quantity
parser, global cheese-preparation rules or broadened staple policy was added.

| Before (4A identity mismatch) | After (4B shared identity) | Protected nearby boundary |
|---|---|---|
| `4 cloves garlic` / `2 garlic cloves, minced` | `garlic` | minced garlic product, powder, jarred/paste |
| `fresh basil` / `fresh basil leaves, torn` | `fresh basil` | unspecified/dried/frozen basil |
| `1 egg` / `2 eggs, lightly beaten` | `egg` | whites/yolks/liquid/species |
| `Parmesan` / `freshly grated Parmesan cheese` | `parmesan` | pre-grated/powdered/smoked/rind |
| `1 lemon` / `juice of 1 lemon` | `lemon` | generic juice/extract/concentrate |
| `scallions` / `green onions, thinly sliced` | `scallion` | chives/onion powder |
| `canned black beans` / `1 15 oz can black beans, rinsed` | `canned black bean` | dried/refried/fresh beans |
| `200 g button mushrooms` / `1 (250 g) package button mushrooms` | `button mushroom` | unverified jar product |
| `90% lean ground beef` / `80% lean ground beef` previously collide | distinct full percentages | fat ratio/cut remains distinct |
| `1 can fresh sweet corn` / `fresh sweet corn` previously overlap | unresolved line excluded | no confident fresh/canned interpretation |

D03 remains `pinch saffron` versus `saffron`. `pinches` is not recognized by existing unit utilities;
a correction would require new grammar/vocabulary. It is deliberately deferred without altering the
shared parser. Unknown preparation families and package shapes remain limitations.

## 3. Evaluation results

Every pair is evaluated through normal profile construction and positive-weight ranking in both
directions. Directional results agree for every case. Ambiguous pairs remain outside all binary
matrices. “—” means an undefined denominator; no unlike datasets are combined.

| Dataset | Engine | TP | FP | TN | FN | Precision | Recall | F1 | Protected failures | Ambiguous |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| historical | 4A | 25 | 0 | 20 | 39 | 100.0% | 39.1% | 56.2% | 0 | 0 |
| historical | 4B | 64 | 0 | 20 | 0 | 100.0% | 100.0% | 100.0% | 0 | 0 |
| development | 4A | 6 | 0 | 11 | 7 | 100.0% | 46.2% | 63.2% | 0 | 5 |
| development | 4B | 12 | 0 | 11 | 1 | 100.0% | 92.3% | 96.0% | 0 | 5 |
| holdout | 4A | 28 | 0 | 55 | 13 | 100.0% | 68.3% | 81.2% | 0 | 12 |
| holdout | 4B | 41 | 0 | 55 | 0 | 100.0% | 100.0% | 100.0% | 0 | 12 |
| protected | 4A | 0 | 0 | 14 | 0 | — | — | — | 0 | 0 |
| protected | 4B | 0 | 0 | 14 | 0 | — | — | — | 0 | 0 |
| holdoutV2 | 4A | 5 | 1 | 57 | 34 | 83.3% | 12.8% | 22.2% | 1 | 23 |
| holdoutV2 | 4B | 35 | 0 | 58 | 4 | 100.0% | 89.7% | 94.6% | 0 | 23 |
| newProtected | 4A | 0 | 2 | 10 | 0 | 0.0% | — | 0.0% | 2 | 0 |
| newProtected | 4B | 0 | 0 | 12 | 0 | — | — | — | 0 | 0 |

The historical 80% recall improvement goal is exceeded safely on its selected examples. The fresh
set improves 12.8% → 89.7% recall, with baseline FP 1 → 0; V086 demonstrates the inherited leading
fat-percentage collision. Original protected regressions remain 14/14 non-matches, and the 12 new
protected comparisons remain 12/12. No definitive false positives, protected-form failures or
unexplained losses of valid evaluated matches occur.

### Changed case IDs

- **historical:** changed A25, A26, A27, A28, A29, A30, A31, A32, A33, A34, A35, A36, A37, A38, A39, A40, A41, A42, A43, A44, A45, A46, A47, A48, A49, A50, A51, A52, A53, A54, A55, A56, A57, A58, A59, A60, A61, A62, A63. Recovered valid matches: 39. Lost valid matches: none. Remaining misses: none.
- **development:** changed D04, D05, D06, D07, D13, D14. Recovered valid matches: 6. Lost valid matches: none. Remaining misses: D03.
- **holdout:** changed H73, H74, H75, H76, H77, H78, H79, H80, H81, H82, H87, H93, H94, H103. Recovered valid matches: 13. Lost valid matches: none. Remaining misses: none.
- **protected:** changed none. Recovered valid matches: 0. Lost valid matches: none. Remaining misses: none.
- **holdoutV2:** changed V001, V011, V012, V013, V014, V015, V021, V022, V023, V024, V025, V031, V032, V033, V034, V035, V041, V042, V043, V061, V062, V063, V065, V071, V072, V073, V075, V081, V082, V083, V086, V111, V112, V114. Recovered valid matches: 30. Lost valid matches: none. Remaining misses: V002, V003, V004, V005.
- **newProtected:** changed B04, B07. Recovered valid matches: 0. Lost valid matches: none. Remaining misses: none.

V002–V005 are respectively carrot peeling/slicing, cucumber halving, turnip scrubbing and zucchini
cubing. They were not added to the implementation after seeing held-out results. A separate
normalization follow-up would need fresh independent examples, negative controls and validation.

### Ambiguous behavior

- Development D25–D29: 0/5 matches before and after.
- Known v1 H97–H108: H103 alone matched before; 0/12 match after. This deliberately removes the
  unsafe canned/fresh inference while keeping its original ambiguous label.
- Fresh v2: V111, V112 and V114 matched before (contradictory can/fresh corn, can/dried chickpeas,
  can/frozen peas); 0/23 match after. All 10 contradiction cases abstain. Other alternatives,
  unidentified juice/cheese purchase sources and unknown package sizing remain unmatched.

### Results by stratum

Each entry is `TP / FP / TN / FN / ambiguous`. The original fixtures' strata are preserved.

| Dataset | Stratum | 4A | 4B |
|---|---|---|---|
| historical | repeat | 24 / 0 / 0 / 0 / 0 | 24 / 0 / 0 / 0 / 0 |
| historical | prep | 0 / 0 / 0 / 30 / 0 | 30 / 0 / 0 / 0 / 0 |
| historical | package | 1 / 0 / 0 / 9 / 0 | 10 / 0 / 0 / 0 / 0 |
| historical | protected | 0 / 0 / 20 / 0 / 0 | 0 / 0 / 20 / 0 / 0 |
| development | exact | 2 / 0 / 0 / 1 / 0 | 2 / 0 / 0 / 1 / 0 |
| development | preparation | 0 / 0 / 0 / 4 / 0 | 4 / 0 / 0 / 0 / 0 |
| development | staple | 0 / 0 / 4 / 0 / 0 | 0 / 0 / 4 / 0 / 0 |
| development | package | 4 / 0 / 0 / 2 / 0 | 6 / 0 / 0 / 0 / 0 |
| development | form | 0 / 0 / 7 / 0 / 0 | 0 / 0 / 7 / 0 / 0 |
| development | ambiguity | 0 / 0 / 0 / 0 / 5 | 0 / 0 / 0 / 0 / 5 |
| holdout | reuse | 12 / 0 / 0 / 0 / 0 | 12 / 0 / 0 / 0 / 0 |
| holdout | fresh-canned | 0 / 0 / 12 / 0 / 0 | 0 / 0 / 12 / 0 / 0 |
| holdout | fresh-frozen | 3 / 0 / 9 / 0 / 0 | 3 / 0 / 9 / 0 / 0 |
| holdout | fresh-dried | 2 / 0 / 10 / 0 / 0 | 2 / 0 / 10 / 0 / 0 |
| holdout | meat-cut | 2 / 0 / 10 / 0 / 0 | 2 / 0 / 10 / 0 / 0 |
| holdout | product-form | 2 / 0 / 10 / 0 / 0 | 2 / 0 / 10 / 0 / 0 |
| holdout | preparation | 0 / 0 / 2 / 10 / 0 | 10 / 0 / 2 / 0 / 0 |
| holdout | package | 7 / 0 / 2 / 3 / 0 | 10 / 0 / 2 / 0 / 0 |
| holdout | ambiguity | 0 / 0 / 0 / 0 / 12 | 0 / 0 / 0 / 0 / 12 |
| protected | p1 | 0 / 0 / 1 / 0 / 0 | 0 / 0 / 1 / 0 / 0 |
| protected | canning | 0 / 0 / 6 / 0 / 0 | 0 / 0 / 6 / 0 / 0 |
| protected | form | 0 / 0 / 7 / 0 / 0 | 0 / 0 / 7 / 0 / 0 |
| holdoutV2 | preparation | 0 / 0 / 5 / 5 / 0 | 1 / 0 / 5 / 4 / 0 |
| holdoutV2 | whole-product | 0 / 0 / 5 / 5 / 0 | 5 / 0 / 5 / 0 / 0 |
| holdoutV2 | naming | 0 / 0 / 5 / 5 / 0 | 5 / 0 / 5 / 0 / 0 |
| holdoutV2 | citrus | 0 / 0 / 4 / 5 / 1 | 5 / 0 / 4 / 0 / 1 |
| holdoutV2 | cheese | 0 / 0 / 6 / 3 / 1 | 3 / 0 / 6 / 0 / 1 |
| holdoutV2 | storage-form | 3 / 0 / 7 / 0 / 0 | 3 / 0 / 7 / 0 / 0 |
| holdoutV2 | package-size | 1 / 0 / 4 / 4 / 1 | 5 / 0 / 4 / 0 / 1 |
| holdoutV2 | canned | 1 / 0 / 5 / 4 / 0 | 5 / 0 / 5 / 0 / 0 |
| holdoutV2 | meat | 0 / 1 / 6 / 3 / 0 | 3 / 0 / 7 / 0 / 0 |
| holdoutV2 | compound | 0 / 0 / 10 / 0 / 0 | 0 / 0 / 10 / 0 / 0 |
| holdoutV2 | alternatives | 0 / 0 / 0 / 0 / 10 | 0 / 0 / 0 / 0 / 10 |
| holdoutV2 | contradiction | 0 / 0 / 0 / 0 / 10 | 0 / 0 / 0 / 0 / 10 |
| newProtected | normalization-protection | 0 / 2 / 10 / 0 / 0 | 0 / 0 / 12 / 0 / 0 |

## 4. Historical scenario replay

The original evidence remains accessible under `/private/tmp/mea-rec-audit-574d685`; the 4A
report identified `/private/tmp/mea-4a-plan-replay.cjs`, its saved before/after outputs and
`/private/tmp/mea-4a-grocery-parity.cjs`. Those actual files were inspected rather than assuming
names. The original Nov 30 snapshot is `/private/tmp/mea-final-audit/catalog-private.json`.
No new production records were fetched. Source revisions were loaded from archived local Git
snapshots: original `574d685904f924afa2c00971e27b50356fb96f71`, 4A `d6e69eaf...`, and local 4B.
The temporary 4B replay and line-level lost-match harnesses remain outside the tracked repository.

Eight observed scenario labels H1–H8 and four controlled labels C1–C4 reuse exactly the prior
memberships, with no private membership lists committed. Every run profiles all 288 effective
recipes, ranks every eligible candidate, excludes planned IDs, and asserts 40 unique exact IDs,
unchanged top-30 inclusion/order, and the existing version-2 request schema/serialization.

| Engine | Usable profiles | Unique identities | Positive unique | Profile occurrences | Warm profile median (ms) |
|---|---:|---:|---:|---:|---:|
| original | 286 | 2219 | 2209 | 3697 | 69.54 |
| prompt4A | 286 | 2217 | 2207 | 3697 | 71.28 |
| prompt4B | 286 | 2111 | 2101 | 3678 | 78.39 |

Timings use the same process, one warmup and seven measured repetitions, Node 24 on this host;
profile time covers all 288 recipes. These are local CPU observations, not browser-frame or live
provider latency. Normalization adds modest profile work; rank timings stay sub-millisecond in
these measured scenarios. IR-05 remains deferred rather than claiming scalability is solved.

Original → 4A had zero rank/score/coverage/top-three/top-30/shortlist membership changes across
3,413 comparisons, with 107 form/display evidence changes, reproducing the 4A replay. The next
columns compare **4A → 4B**. “Top-N/shortlist” counts entrants, not both sides of each swap.

| Scenario | Eligible | Planned union | Rank changed | Shared count | Score | Coverage | Unmatched count | Top 3 entrants | Top 30 entrants | Shortlist entrants |
|---|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|
| H1 | 287 | 14 → 14 | 287 | 104 | 104 | 106 | 111 | 3 | 17 | 22 |
| H2 | 284 | 49 → 48 | 281 | 102 | 102 | 105 | 108 | 2 | 12 | 17 |
| H3 | 286 | 32 → 30 | 282 | 115 | 115 | 119 | 123 | 2 | 21 | 23 |
| H4 | 284 | 62 → 59 | 283 | 97 | 97 | 101 | 105 | 1 | 17 | 20 |
| H5 | 285 | 62 → 62 | 281 | 116 | 116 | 119 | 123 | 2 | 18 | 22 |
| H6 | 286 | 24 → 24 | 286 | 123 | 123 | 126 | 129 | 1 | 18 | 21 |
| H7 | 280 | 73 → 73 | 275 | 144 | 144 | 145 | 148 | 2 | 12 | 18 |
| H8 | 280 | 111 → 109 | 278 | 112 | 112 | 116 | 117 | 2 | 11 | 15 |
| C1 | 286 | 9 → 8 | 283 | 105 | 105 | 106 | 111 | 1 | 15 | 20 |
| C2 | 286 | 10 → 10 | 0 | 0 | 0 | 0 | 20 | 0 | 0 | 0 |
| C3 | 286 | 29 → 29 | 286 | 118 | 118 | 120 | 125 | 3 | 20 | 25 |
| C4 | 283 | 57 → 57 | 283 | 122 | 122 | 125 | 127 | 1 | 19 | 22 |

Eleven of 12 scenarios change top-three, top-30 and shortlist membership. C2 preserves ranking
while 20 candidates' unmatched counts change through local deduplication. Planned unions lose
only duplicate-equivalent wording where their counts shrink. A source-line relationship audit
checked every formerly shared candidate row against the corrected planned union: initially one
historical onion punctuation relationship was lost; after its focused repair **zero prior shared
relationships are lost**. The repair is demonstrated by the real lines `½ red onion, thinly sliced`
and `1/4 cup red onion thinly sliced`, now both `red onion`. No score decrease remains in the replay.

| Scenario | Shortlist cuisine/category counts, 4A → 4B | Ranking median ms, 4A → 4B |
|---|---|---|
| H1 | 23/10 → 20/9 | 0.218 → 0.214 |
| H2 | 24/9 → 23/10 | 0.230 → 0.252 |
| H3 | 24/10 → 24/9 | 0.172 → 0.148 |
| H4 | 20/9 → 19/10 | 0.170 → 0.168 |
| H5 | 17/11 → 22/10 | 0.178 → 0.160 |
| H6 | 19/10 → 22/10 | 0.175 → 0.149 |
| H7 | 19/10 → 20/10 | 0.146 → 0.174 |
| H8 | 21/10 → 21/10 | 0.157 → 0.151 |
| C1 | 18/11 → 21/9 | 0.153 → 0.153 |
| C2 | 17/11 → 17/11 | 0.173 → 0.145 |
| C3 | 24/11 → 20/10 | 0.175 → 0.158 |
| C4 | 21/10 → 23/9 | 0.163 → 0.169 |

Cuisine sets here count nonblank normalized labels, including inherited “unknown” labels where
present; they are descriptive representation counts, not semantic variety or the selector's
novelty credits. Category sets use the existing canonical categories. Deterministic ranking gains
do not establish better live AI or culinary recommendations; Prompt 4D owns that question.

### Source-reviewed improved comparisons

The following comparisons were reviewed against the actual planned and candidate ingredient
excerpts in the private snapshot. Each gain preserves the same purchased product. These are
beneficial **evidence corrections**; meal suitability and variety remain unproven. At least ten
comparisons are shown; candidate identifiers are the existing catalog IDs, not plan membership.

| Scenario | Candidate | Rank | Score | Newly aligned ingredient evidence | Assessment |
|---|---|---|---|---|---|
| H1 | `186` | 7 → 1 | 3 → 6 | garlic | Beneficial factual match; culinary effect unverified. |
| H1 | `sheet-pan-chicken-tinga-bowls` | 8 → 2 | 3 → 6 | garlic | Beneficial factual match; culinary effect unverified. |
| H2 | `doro-wat-ethiopianstyle-spicy-chicken` | 41 → 3 | 3 → 9 | lemon; garlic | Beneficial factual match; culinary effect unverified. |
| H2 | `saut-ed-kale-with-garlic-and-lemon` | 261 → 11 | 0 → 6 | garlic; lemon | Beneficial factual match; culinary effect unverified. |
| H3 | `chickpea-curry` | 45 → 4 | 1 → 5 | garlic; canned chickpea | Beneficial factual match; culinary effect unverified. |
| H3 | `air-fryer-falafel` | 100 → 10 | 1 → 5 | canned chickpea; garlic | Beneficial factual match; culinary effect unverified. |
| H4 | `176` | 133 → 4 | 0 → 9 | garlic; fresh basil; parmesan | Beneficial factual match; culinary effect unverified. |
| H4 | `one-pot-marry-me-butter-beans` | 15 → 2 | 4 → 10 | garlic; parmesan; fresh basil | Beneficial factual match; culinary effect unverified. |
| H5 | `italian-sausage-and-white-bean-salad` | 1 → 1 | 6 → 9 | garlic | Beneficial factual match; culinary effect unverified. |
| H5 | `chicken-souvlaki-bowl-with-tzatziki` | 5 → 2 | 5 → 8 | garlic | Beneficial factual match; culinary effect unverified. |
| H6 | `tacos-al-pastor` | 2 → 1 | 5 → 8 | garlic | Beneficial factual match; culinary effect unverified. |
| H6 | `charred-corn-and-chickpea-salad-with-lime-crema` | 3 → 2 | 4 → 7 | garlic | Beneficial factual match; culinary effect unverified. |
| H7 | `mango-black-bean-quinoa-bowl` | 128 → 2 | 1 → 10 | avocado; lime; garlic | Beneficial factual match; culinary effect unverified. |
| H7 | `178` | 6 → 1 | 5 → 11 | garlic; lime | Beneficial factual match; culinary effect unverified. |
| H8 | `singapore-mei-fun` | 100 → 2 | 3 → 12 | egg; garlic; red onion | Beneficial factual match; culinary effect unverified. |
| H8 | `pozole-verde-wowza` | 67 → 9 | 4 → 10 | white onion; garlic | Beneficial factual match; culinary effect unverified. |

Representative raw evidence: garlic-clove minced order versus `cloves garlic, minced`; sliced
cloves versus finely grated cloves; whole lemon versus `Juice of 1 lemon`; peeled garlic head
versus cloves; measured chickpea cans with drained/rinsed wording versus `one 14-ounce can`;
fresh basil versus fresh basil leaves; Parmesan versus grated Parmesan cheese; avocado versus
avocado sliced; whole egg versus lightly beaten eggs. Source clauses and meaningful forms were
inspected; no full recipes or planned recipe IDs appear here.

### Representative ranking declines

| Scenario | Candidate | Rank | Score | Assessment |
|---|---|---|---|---|
| H1 | `tamales-chicken` | 33 → 130 | 1 → 1 | Neutral factual evidence; displaced by recovered higher-weight matches. Potential diversity effect requires 4D review. |
| H2 | `miso-maple-sheet-pan-chicken-with-brussels-sprouts` | 47 → 138 | 2 → 2 | Neutral factual evidence; displaced by recovered higher-weight matches. Potential diversity effect requires 4D review. |
| H3 | `schmancy-hot-smoked-salmon` | 19 → 127 | 2 → 2 | Neutral factual evidence; displaced by recovered higher-weight matches. Potential diversity effect requires 4D review. |
| H4 | `blackened-chicken-breasts` | 64 → 146 | 2 → 2 | Neutral factual evidence; displaced by recovered higher-weight matches. Potential diversity effect requires 4D review. |
| H5 | `herb-roasted-cauliflower` | 25 → 136 | 2 → 2 | Neutral factual evidence; displaced by recovered higher-weight matches. Potential diversity effect requires 4D review. |
| H6 | `blackened-chicken-breasts` | 19 → 137 | 2 → 2 | Neutral factual evidence; displaced by recovered higher-weight matches. Potential diversity effect requires 4D review. |
| H7 | `schmancy-hot-smoked-salmon` | 39 → 163 | 2 → 2 | Neutral factual evidence; displaced by recovered higher-weight matches. Potential diversity effect requires 4D review. |
| H8 | `spicy-coconut-lentil-soup` | 95 → 171 | 3 → 3 | Neutral factual evidence; displaced by recovered higher-weight matches. Potential diversity effect requires 4D review. |

The sizable drops above preserve each candidate's actual score. They follow the approved score /
coverage / count / ID hierarchy as other candidates gain valid evidence. This can still be
potentially harmful to culinary variety; no claim of improved meal choices follows from the scores.
The inherited near-duplicate soup/role/timing issues IR-03 and perishability proxy IR-04 remain open.

## 5. Shared grocery and integration verification

The 4A differential harness was run on the unchanged 4A snapshot and final implementation. Across
**288 recipes / 3,834 extracted ingredient rows / 3,739 non-null prepared outputs**, the complete
ordered `prepareGroceryItem` JSON is identical, including quantity, unit, display name, normalized
name, confidence and category. SHA-256 of that JSON:
`23949dfc8f1977eb16686b89f141ed24214839af49cc23783963602c333e98b7` before and after.
This checks actual output rather than relying only on unchanged shared source files.

The only production integration edits outside the engine are the policy constant and exact copy.
No schema/route/AI prompt/provider or Firestore code changed. Version-2 payload bounds, one logical
route AI call when needed, zero-call empty route, authentication/quota handling, full collection
ranking, 30+10 shortlist, exact IDs, modes, zero-overlap candidates, overrides, stale-response
retirement and existing publication/plan operations retain their regression coverage. New mocked
Discover tests verify normalized effective content in payloads/cards, one explicit fetch, a single
week subscription, zero recipe refetches, and no automatic requests. Existing policy-key tests now
assert v3; a new test proves v3 and v2 form different keys without changing schema 2/allocation.

## 6. December 2 design gate and visual limits

Production UI changes are limited to the exact authorized four copy replacements and accessible
“Unmatched ingredients” list labels. The internal `additionalIngredients` property and component
props are unchanged. Six initial tags, native details/summary, unavailable/partial/zero-overlap
precedence, new/draft AI labels, focus classes, responsive grid and Warm Pantry tokens are unchanged.
No score, coverage percentage, pantry availability or purchase requirement is displayed.

Automated React/DOM tests verify the exact copy, singular/plural disclosures, six-tag limit,
long-name wrapping classes, native summary focus semantics and precedence. CSS compilation succeeds.
A temporary static preview renders the actual evidence component and production CSS with synthetic
profiles and the actual disclaimer/grid at `/tmp/mea-4b-visual.html`. This is preparation for visual
review, **not proof of rendered geometry or keyboard behavior**.

The required actual 390px and 1440px browser checks and screenshots are **NOT VERIFIED**. Local
HTTP serving/build is blocked by port binding restrictions. Opening the non-network static preview
in the available browser was also rejected: file protocol is not allowed; only HTTP/HTTPS is
accepted. No alternate protocol/surface or policy workaround was attempted. Thus wrapping and
actual focus appearance at these widths remain release verification work, despite unchanged classes.
No production data or paid AI was used for UI checks.

## 7. December 2 tests, build and delivery gates

Sixty new tests: 51 engine cases (24 positive-family comparisons, 18 negative controls, eight
invariants, one historical punctuation regression), five additive evaluator cases, two Discover
integration cases, one cache-version case and one evidence-copy case. No tests were removed.
Existing assertion updates are explicit: the former garlic false-negative is now a verified match;
two expected black-bean identities now retain canned form; the contradictory fresh-can tomato test
now accepts explicit abstention instead of demanding an unresolved item. Existing UI copy/version
assertions change only to the approved copy and v3 policy. All original protected tomato comparisons
remain present. Evaluation coverage is data-driven through all six datasets, with no label edits.

| Command | Result |
|---|---|
| `VITEST_MAX_WORKERS=1 npm test` (fresh baseline) | 2,147 passed / 107 skipped / 1 failed = 2,255; six emulator setups blocked. |
| `MEA_INGREDIENT_EVALUATION_REPORT=1 VITEST_MAX_WORKERS=1 npm test -- tests/recipeIngredientOverlapEvaluation.test.ts --disableConsoleIntercept` | 16 passed; matrices and IDs above. |
| Focused recommendation, API, grocery, parser, nutrition and authorization regressions (16 files) | Final 435 tests passed; no skipped/failing focused cases. |
| `npm run typecheck` | PASS on final code. |
| `npm run lint` | PASS; 0 errors and the same six existing warnings. |
| `npm run build` | BLOCKED/FAILED: Turbopack CSS transformation needs a prohibited local port. Two attempts; no speculative application fixes. |
| `VITEST_MAX_WORKERS=1 npm test` (final) | 2,207 passed / 107 skipped / 1 failed = 2,315; same environment-blocked emulator suites/test. |
| `git diff --check` | PASS. |

The baseline count reconciles exactly: **2,255 + 60 = 2,315**. Reported passing baseline 4A had
2,254 + one skip; this session cannot reproduce the 106 emulator cases due to restricted loopback.
These are not treated as passing tests. Required focused command:

```sh
VITEST_MAX_WORKERS=1 npm test --   tests/recipeIngredientOverlap.test.ts tests/recipeIngredientOverlapEvaluation.test.ts   tests/planSuggestionCandidates.test.ts tests/planSuggestionsRoute.test.ts   tests/planSuggestionsCategories.test.ts tests/discoverRecipeCollision.test.tsx   tests/planSuggestionIngredientEvidence.test.tsx tests/groceryItemPreparation.test.ts   tests/ingredientParser.test.ts tests/groceryCategories.test.ts   tests/recipeContent.test.ts tests/recipeContentContamination.test.ts   tests/recipeContentWave1a.test.ts tests/nutritionEngine.test.ts   tests/aiAbuseCoverage.test.ts tests/aiBoundaryCoverage.test.ts
```

The first development run found three expected policy/assertion transitions (can identity and
contradiction abstention). The second found the real inherited fat-percentage collision; the
source-preserving correction fixed it. The next development gate passed. The historical punctuation
issue was then reproduced and corrected independently. No normalization family exceeded three
attempts. New holdout failures were never used for rule expansion.

Complete relevant final build error (bug-report URL and duplicate progress output omitted):

```text

Error [TurbopackInternalError]: Failed to write app endpoint /page

Caused by:
- [project]/app/globals.css [app-client] (css)
- creating new process
- binding to a port
- Operation not permitted (os error 1)

Debug info:
- Execution of get_all_written_entrypoints_with_issues_operation failed
- Execution of EntrypointsOperation::new failed
- Execution of all_entrypoints_write_to_disk_operation failed
- Execution of output_assets_operation failed
- Execution of <AppEndpoint as Endpoint>::output failed
- Failed to write app endpoint /page
- Execution of AppEndpoint::output failed
- Execution of whole_app_module_graph_operation failed
- Execution of *Project::get_all_additional_entries failed
- Execution of ModuleGraph::from_graphs failed
- Execution of ModuleGraph::from_graphs_inner failed
- Execution of SingleModuleGraph::new_with_entries failed
- [project]/app/globals.css [app-client] (css)
- Execution of primary_chunkable_referenced_modules failed
- Execution of <CssModule as Module>::references failed
- Execution of parse_css failed
- Execution of <PostCssTransformedAsset as Asset>::content failed
- Execution of PostCssTransformedAsset::process failed
- Execution of evaluate_webpack_loader failed
- creating new process
- binding to a port
- Operation not permitted (os error 1)
    at <unknown> (TurbopackInternalError: Failed to write app endpoint /page) {
  type: 'TurbopackInternalError',
  location: undefined
}

```

Full-suite relevant error, repeated for six setups and one allocation test:

```text
Error: listen EPERM: operation not permitted 127.0.0.1
```

No changes were staged because the required build/full-suite gates do not pass in this environment.
No commit or push was attempted; final base SHA remains `d6e69eaf92a06922ba3fc6dd7b6bd89755c26f19`.
The requested automatic Vercel verification after a successful push does not apply: no push or
manual deployment occurred. Current production deployment was not changed or newly validated.

## 8. Prompt 4C handoff — scoped, not implemented

| Original finding | Affected path and verified reproduction | Recommended 4C scope and safeguards |
|---|---|---|
| **IR-05** CPU/profile cost and unbounded context cache | `app/discover/page.tsx`: `catalog`/`planContext` memoization, `planSuggestionsCache` initialized as a Map and cloned on each cache insertion. Open distinct exact contexts; results persist until page disposal. Original 5,000-recipe synthetic measurement was 609ms median warm profile construction; the actual 288-recipe snapshot is much smaller. | Profile browser render cost first. Consider incremental per-effective-recipe profiles and a bounded per-owner result cache. Preserve canonical exact-context invalidation, user isolation, stale-result guards and explicit-only AI. Evaluate eviction behavior and cost, not just memory size. No hash-only identity or cross-user cache. |
| **IR-06** missing async screen-reader announcements | `app/discover/page.tsx`: `handlePlanSuggest`, `planAttempt`/`planSuggesting`/`planError`, result/empty rendering. Original synthetic keyboard fixture held then released loading/success/error/empty; DOM and Chromium AX tree lacked a stable status region/focus strategy. | Design a small stable loading/outcome announcement region. Verify error-to-retry, context retirement and no duplicate announcements. Keep focus/navigation predictable; do not auto-generate or change card layout. Actual assistive-technology verification remains needed. |
| **IR-07** message-shaped stack frames can enter logs | `lib/apiRequest.ts::safeErrorLogDetails` retains any `error.stack` continuation matching `/^\s*at\s/`, up to 12 lines. A synthetic multiline Error continuation mimicking a frame survives. `app/api/plan-suggestions/route.ts` calls this shared helper; production occurrence unverified. | Review shared callers and use bounded structured classifications/correlation metadata or omit unverifiable frame text. Never log ingredient/provider bodies, arbitrary messages, tokens or private content. Preserve sanitized responses and diagnostics without weakening quota/auth boundaries. |
| **IR-09** recovery copy suggests a non-retrying action | `app/discover/page.tsx`: selected owner/week effect calls `subscribeWeekPlan`; error says “Select the week again or refresh Discover.” Reselecting the current week keeps the same effect scope. Refresh or a different week and back resubscribes. | Implement an actual explicit subscription retry or accurate recovery copy under the approved design. Retire old callbacks after retry; retain owner/week scoping and zero automatic AI. Test current-week retry, late callbacks, auth changes and failed retries. |
| **IR-08** inherited card bookmark overlap (separate shared-card work) | `components/RecipeCard.tsx`: at 1440px in real three-column Discover grid, “Olive oil and sea salt” text intersected its bookmark. Original screenshot/DOM bounds corroborate. Evidence panel is not the cause. | Track a separately approved shared-card gutter/layout correction across all card contexts; no bookmark/layout correction is part of 4B. |

IR-02 preparation/wording and the verified package subset of IR-10 are addressed locally here;
legacy source stubs, composites and broader parse uncertainty remain separate. IR-03 culinary
relevance/near-duplicates and IR-04 weights/staple spelling belong to **Prompt 4D**; independent
release/device verification and closure belong to **4E**. No paid AI allowance is implied.

D03 and V002–V005 remain deferred. Any future normalization expansion requires fresh evidence and
controls. Broader perishability and staple policy and shared-card layout each require their own scope.
Section 10 records completion of Prompt 4B's local operational verification.

## 9. Files and exact December 2 session summary

Files modified:

- `lib/recipeIngredientOverlap.ts` — private source-aware normalization, protected forms and abstention.
- `lib/planSuggestionCandidates.ts` — policy v3 only; schema/allocation unchanged.
- `components/PlanSuggestionIngredientEvidence.tsx` — exact unmatched copy/list labels.
- `app/discover/page.tsx` — exact preparation/packaging section disclaimer.
- `tests/recipeIngredientOverlap.test.ts` — normalization families, negative controls and invariants.
- `tests/recipeIngredientOverlapEvaluation.test.ts` — additive v2/protected evaluation and fingerprints.
- `tests/planSuggestionCandidates.test.ts` — policy assertion and cache-key invalidation regression.
- `tests/discoverRecipeCollision.test.tsx` — effective normalized payload/card coverage and exact copy.
- `tests/planSuggestionIngredientEvidence.test.tsx` — exact terminology and complete-match explanation.
- `docs/ingredient-aware-recommendations.md` — policy, evidence, results, limits and open phases.
- `PRD.md` — Page Inventory wording, §5.27 policy, §6 limitations and §7 open verification status.

Files created:

- `tests/fixtures/ingredient-recommendations/holdout-v2.json` — frozen 120-case sanitized evaluation set.
- `audits/recipe-recommendations/INGREDIENT_NORMALIZATION_REMEDIATION_2026-12-02.md` — this report/handoff.

```text
Files modified: lib/recipeIngredientOverlap.ts — normalization; lib/planSuggestionCandidates.ts — policy v3; components/PlanSuggestionIngredientEvidence.tsx — exact unmatched wording; app/discover/page.tsx — exact disclaimer; tests/recipeIngredientOverlap.test.ts — family/protection regressions; tests/recipeIngredientOverlapEvaluation.test.ts — frozen evaluation; tests/planSuggestionCandidates.test.ts — version/cache; tests/discoverRecipeCollision.test.tsx — effective payload/cards; tests/planSuggestionIngredientEvidence.test.tsx — terminology; docs/ingredient-aware-recommendations.md — policy/results; PRD.md — rules/limits/status
Files created: tests/fixtures/ingredient-recommendations/holdout-v2.json — frozen sanitized cases; audits/recipe-recommendations/INGREDIENT_NORMALIZATION_REMEDIATION_2026-12-02.md — verification/handoff
Tests: 60 new / 2315 total
Build: FAILED — Turbopack CSS subprocess cannot bind a port (Operation not permitted, os error 1)
Deployment: committed and pushed to main (no)
PRD.md updated: yes — Page Inventory wording, §5.27, §6, §7
Unverifiable items: complete emulator suite, production build, actual 390/1440 browser geometry/screenshots/keyboard appearance, live remote main/deployment, live AI recommendation quality and real devices/assistive technology
Anything deferred or not completed: commit/push/deployment pending required verification; D03 and four new-set preparation misses; Prompt 4C operational fixes, 4D culinary evaluation, 4E independent closure remain open
```

## 10. Prompt 4B.1 release verification — December 3, 2026

**Local acceptance gates: PASS.** The original 4B implementation and test/fixture files were
preserved byte-for-byte during 4B.1. The live GitHub main ref at the start of verification agreed
with local HEAD at `d6e69eaf92a06922ba3fc6dd7b6bd89755c26f19`. The release includes the
11 modified and two newly tracked Prompt 4B files listed above. The independent audit and the
two unrelated local files are outside that set. Prompt 4B.1 adds zero functional tests.

### Environment and commands

Used Node **24.19.0**, npm **11.17.0**, and the same single Vitest worker configuration as
Prompt 4A. Each local process used the existing dependencies. The commands below assume
`export PATH=/opt/homebrew/opt/node@24/bin:$PATH`.

| Command | 4B.1 verification |
|---|---|
| `npm run typecheck` | PASS. |
| `npm run lint` | PASS, 0 errors and 6 pre-existing warnings. |
| `npm run build` | PASS with Next.js 16.3.1 Turbopack. All 32 static pages generated. |
| `VITEST_MAX_WORKERS=1 npm test` with Firestore loopback, first run | 2,313 passed / 1 skipped / 1 failed, 2,315 total. The Firestore helper test and all emulator-backed suites passed. The known Add Recipe navigation timing failure recurred. |
| `VITEST_MAX_WORKERS=1 npm test` with Firestore loopback, full retry | 2,314 passed / 1 skipped / 0 failed, 2,315 total. The Firestore helper and Add Recipe navigation tests both passed in this complete run. |
| Focused command in §7 | 435 passed / 0 skipped / 0 failed across 16 files. |
| `MEA_INGREDIENT_EVALUATION_REPORT=1 VITEST_MAX_WORKERS=1 npm test -- tests/recipeIngredientOverlapEvaluation.test.ts --disableConsoleIntercept` | 16 passed / 0 skipped / 0 failed. |
| `git diff --check` | PASS. |

The original Turbopack error came from the CSS/PostCSS loader subprocess trying to bind a local
port. Approved local subprocess and port access resolved it using the normal build command. The
Firestore helper failed earlier, at its `listen(0, '127.0.0.1')` reservation for ephemeral
ports. Six suite setups failed before running 106 tests and the direct concurrent-emulator test
failed at the same reservation. Approved loopback let the test harness start and stop its
local CLI/Java emulators for synthetic `demo-*` projects. The remaining intentional skip is
the opt-in controlled nutrition apply in `tests/m04FinalNutritionApply.test.ts`.

The first loopback-enabled 4B.1 run instead reproduced the documented timing failure in
`tests/addRecipeModal.test.tsx`, “makes success navigation explicit and never publishes
automatically.” The test clicks when the success heading appears and asserts navigation
immediately. The modal reports the child’s settled state to the parent through an effect, so
the click can reach the parent close handler before its busy/dirty state catches up. Both
the component and test predate this change. The full-suite retry passed without edits, test
filters or configuration changes. The timing sensitivity remains outside 4B scope.

### Frozen and historical evidence

All three SHA-256 values in §1 match the rerun. Both v1 fixtures match the Git base bytes,
and v2 matches its recorded freeze. Candidate predictions match the original 4B final log
case for case across all six datasets. The 4A historical baseline was 25/64 (39.1%) and 4B
matched 64/64 (100%). Holdout v2 matched 35/39 definitive positives (89.7%). Across all
datasets, definitive false positives, protected failures, and losses of previously valid
frozen matches were each zero. D03 and V002–V005 remain deferred.

The archived 4A and current 4B grocery harness runs each produced 288 recipes, 3,834 rows,
3,739 non-null outputs, and the identical complete ordered output digest in §5. Re-running
the archived line-level comparison also found zero lost prior shared relationships across
the same 12 scenarios. Both use the existing offline snapshot. No live catalog was fetched.

### Discover visual and keyboard verification

Chromium **159.0.8154.6** exercised the actual `/discover` route, evidence component,
RecipeCard and Warm Pantry CSS at **390 px** and **1440 px**. The local fixture used archived
source with the current Prompt 4B implementation copied in byte-for-byte, synthetic auth,
catalog and week data, and the existing local fixture approach for telemetry and HTTP
interception. The server was bound to `127.0.0.1:4328`. No environment credentials were
copied. The browser made one intercepted schema-v2 recommendation POST per scenario, zero
requests before the explicit click, zero external requests and zero page errors.

- At both widths the main result showed nine shared ingredients: six initial names plus three
  behind the shared disclosure. The unmatched heading, expanded explanation and the revised
  preparation/packaging disclaimer matched the approved copy. The fixture also covered all
  matchable ingredients shared, zero overlap with an operable unmatched list, unavailable
  candidate evidence, and an unavailable plan comparison.
- Tab reached each tested disclosure. Enter and Space toggled it with a visible 3 px outline.
  Long shared and unmatched names wrapped over two rendered lines on mobile and four on
  desktop. The page and results had no horizontal overflow in the collapsed or expanded
  states. The results used one column at 390 px and three at 1440 px, with the existing
  palette, card layout and 16 px grid gap.
- The desktop image still shows the inherited RecipeCard title/bookmark overlap (IR-08).
  The ingredient evidence itself stayed readable. Real devices and assistive technology
  remain outside this browser check.

Screenshots are retained outside the repository in
`/Users/johnfolstrom/.codex/visualizations/2026/12/03/01a23c8e-6798-7722-b633-e69a17ef5a8a/prompt-4b1/`.
The following are the exact filenames in that directory.

| State | 390 px | 1440 px |
|---|---|---|
| Collapsed results and disclaimer | `390-results-collapsed.png` | `1440-results-collapsed.png` |
| Expanded results and keyboard focus | `390-results-expanded-keyboard-focus.png` | `1440-results-expanded-keyboard-focus.png` |
| Ingredient panel and keyboard focus | `390-ingredient-panel-keyboard-focus.png` | `1440-ingredient-panel-keyboard-focus.png` |
| Zero overlap, unmatched list expanded | `390-zero-overlap-expanded.png` | `1440-zero-overlap-expanded.png` |
| All matchable ingredients shared | `390-all-matchable-ingredients-shared.png` | `1440-all-matchable-ingredients-shared.png` |
| Plan evidence unavailable | `390-plan-evidence-unavailable.png` | `1440-plan-evidence-unavailable.png` |

### Release scope

The candidate passed the local acceptance gates for release. The GitHub main SHA and the
automatic Vercel production deployment for that SHA are verified separately after the
commit. No manual deployment, production data mutation, paid AI call or Prompt 4C work is
part of this verification. Frozen results and the synthetic browser exercise do not measure
live culinary quality or catalog-wide accuracy. The recommendation initiative remains open.
