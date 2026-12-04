# Ingredient-aware recipe recommendations validation

December 2, 2026, America/New_York. Audited revision `574d685904f924afa2c00971e27b50356fb96f71`.

**Overall verdict is PARTIAL.** Continue current production use with documented limitations. Keep the initiative open for focused improvements and a separately approved AI quality check.

The production deployment matches the audited code. The local build, tests, ranking and exact-ID boundaries passed. The engine successfully builds usable profiles for 286 of 288 recipes in the owner-effective catalog snapshot. Historical-plan replay shows useful picks alongside missed reuse, low-reuse variety choices and a near-duplicate at rank 1. A local fixture also demonstrated a factual product-form error: a plain canned-tomato line can match a fresh-tomato line. No release-blocking security, privacy or data-integrity defect was found in the scope inspected. Live AI behavior and current production ingredient text remain unverified.

| Evaluation domain | Verdict | Basis |
|---|---|---|
| Functional correctness | PARTIAL | Core workflow and exact-ID transport passed. Evidence overstates absence when food names differ and can assert unsafe reuse for a container-unit form. |
| Ingredient matching quality | PARTIAL | 84 labeled historical catalog pairs show substantial misses in preparation and packaging strata. A separate synthetic product-form counterexample fails. |
| Recommendation usefulness | PARTIAL | 12 full-catalog replays and 72 reviewed candidates. Strong individual options coexist with repetitive and low-reuse picks. |
| Security | PARTIAL | Local API and usage-control gates passed. Log sanitization has a verified helper weakness, and deployed Firebase rules and quota behavior were outside direct verification. |
| Performance | PARTIAL | Local desktop timing is acceptable for the 288-recipe snapshot. Main-thread profile work crossed the 500 ms investigation trigger at 5,000 synthetic recipes. Real mobile and long-session memory remain unmeasured. |
| Accessibility | PARTIAL | Native keyboard disclosure, focus, wrapping and sampled contrast passed. Async changes lack a status announcement, and the inherited bookmark collision persists. |
| Production deployment | PASS | Vercel production alias, GitHub main, local main and tracked origin/main agree. Authenticated read-only browser paths loaded. |
| Live AI quality | NOT VERIFIED | Zero logical production recommendation requests, provider attempts and audit-induced AI usage writes. |

## 1. Scope, evidence and revisions

| Source | What was established | Limit |
|---|---|---|
| Production Vercel API | `mea-recipes.vercel.app` aliases deployment `dpl_FAUPYYgq9DaGPk7mjo5utAYwG87L`, target production, Git source main, READY, no alias error. | Environment settings and production provider configuration were outside direct verification. |
| Git and GitHub connector | Local HEAD, local main, the tracked origin/main ref and GitHub's current main all report `574d685904f924afa2c00971e27b50356fb96f71`. Direct Git remote lookup could not resolve GitHub under the terminal sandbox, so the authenticated GitHub connector supplied the remote read. | No relevant changes after Prompt 3 in the deployed Git tree. |
| Historical revisions | Prompt 1 `ed5152b5bdbd2298797373e19c8a5d730493d1b9`, Prompt 2 `409d5a9d7fc51c374a771a5c3def0635d9d58e53`, Prompt 3 `574d685904f924afa2c00971e27b50356fb96f71`. Pre-feature baseline `d83b9753169fad025527e49addb86d982c8f5537` read with `git show`. | No branch switch or historical provider calls. |
| Production Chrome, authenticated owner | Recipes showed 288 detail links with 288 distinct IDs. Browser and snapshot produced the same sorted-ID fingerprint `6c5e07eb`; this is a non-cryptographic cross-check. Plan exposed the selected historical memberships. Discover loaded the empty current week and disabled its suggestion button. | Production effective ingredient text and override contents were unavailable in bulk through the verified owner UI. Stable catalog IDs do not establish stable contents or overrides. |
| Existing approved read-only snapshot | November 30, 2026, 11:35:48 UTC. 288 shared docs and 134 projected owner metadata records. Complete available historical catalog used for all extraction, matching and replay. | Snapshot contains catalog and overrides from that date. It has no full week-history export. |
| Synthetic local browser and temporary harnesses | Route and client fixtures, parser edge cases, policy sensitivity and scale measurements. | Synthetic evidence establishes behavior for the exercised inputs. |
| Unavailable | Actual past AI results, full production effective text and metadata on audit day, independent inspection of deployed Firestore rules, live quota/provider behavior and real mobile measurements. | The observed plan window is bounded. Matching metrics below are conditional on the selected examples. |

Owner boundaries were checked in PRD §3 and `lib/userdata.ts` before production reads. Shared documents are `recipes/{recipeId}`. Private metadata is `users/{uid}/recipes/root/meta/{recipeID}`. Private plans are `users/{uid}/pantry/root/weekPlans/{weekID}`. The audit used the application's signed-in owner session for live observations and the previously captured snapshot for catalog content. Displayed plan titles mapped uniquely to snapshot effective titles. Effective title, content and cuisine follow the existing truthy override fallback. Category uses the nullish override followed by by-ID normalization. The audit accessed no other user's private records and requested and exported no credentials, performed no database writes, and introduced no queries. Production recommendation actions were left idle. [GitHub commit](https://github.com/cgradbad89/mea-recipes/commit/574d685904f924afa2c00971e27b50356fb96f71) · [Production Recipes](https://mea-recipes.vercel.app/recipes)

## 2. Catalog extraction

The audit ran the unchanged `buildRecipeIngredientProfile` on every snapshot recipe and traced the observable lines through `parseRecipeContent` and `prepareGroceryItem`.

| Measure | Historical catalog snapshot |
|---|---:|
| Total recipes / recipes with a parsed ingredient span | 288 / 286 |
| Positive-weight profiles / empty / staple-only | 286 (99.3%) / 2 / 0 |
| Profile identity occurrences / unique normalized identities | 3,697 / 2,219 |
| Weight 0 / 1 / 3 occurrences | 294 / 1,721 / 1,682 |
| Personal content overrides / overrides changing the profile | 18 / 8 |
| Ingredient rows returned by source parser before preparation | 3,834 |
| Structural exclusions | 95 recognized subheaders across 48 recipes |
| Low-confidence exclusions | 5 lines across 4 recipes |
| Measurement-only exclusions | 2 lines across 2 recipes |
| Repeated identity occurrences removed | 35 across 26 recipes |

Recipe-content length was 7–5,586 code units (median about 1,612, p95 3,256). Parsed rows ranged from 0 to 31 (median 13, p95 23). The exclusion counts start at the parser's returned ingredient span. The audit did not count every possible source line already removed by structural filtering as an ingredient. Profile categories are occurrence counts after within-recipe deduplication and include approved staples.

| Grocery category | Occurrences | Grocery category | Occurrences |
|---|---:|---|---:|
| Produce | 1,269 | Spices & Seasonings | 835 |
| Sauces & Condiments | 517 | Pantry & Dry Goods | 358 |
| Dairy & Eggs | 207 | Meat & Seafood | 160 |
| Canned & Jarred | 139 | Beverages | 73 |
| Nuts, Seeds & Nut Butters | 59 | Bakery & Bread | 46 |
| Other | 34 | | |

| Recipe ID and title | Classification | Minimal source example | Actual / expected | Impact and proposed remediation |
|---|---|---|---|---|
| `maple-roasted-candied-pecans` Maple Roasted Candied Pecans | Missing source content | `Source:` | Empty profile, appropriate with this stub. | No evidence available. Await an attributable source, as already documented. |
| `smoothies` Smoothies | Ambiguous legacy structure | Repeated ingredient sections, one row beginning “½ frozen banana” | Empty profile. A composite of named options has no unambiguous single ingredient list. | Correctly no authoritative comparison. Preserve the product owner's existing decision to leave the source as-is. |
| `dads-chili` Dad's Chili | Ingredient-first source layout | “Tomatoes 2” | Quantity remains embedded in the identity. A safe parser would emit the tomato identity with independent quantity evidence. | Misses a common reusable item and can affect similarly formatted pantry and produce lines. Evaluate a narrow legacy corpus rule or owner correction. |
| `173` Slow Cooker Chicken Ropa Vieja | Low-confidence package syntax | “1 15 oz can diced tomatoes” | Excluded as doubled quantity. The package marker supports a canned diced-tomato identity. | Loses useful evidence for pantry reuse. Validate explicit package patterns while preserving the product form. |
| `moqueca-brazilian-fish-stew` Moqueca - Brazilian Fish Stew | Low-confidence package syntax | “1 14 ounce can coconut milk” | Excluded. Count and package size can be separated when the exact pattern is understood. | Misses canned coconut milk. Keep canned/cooking coconut milk separate from beverage formulations. |
| `queso-chicken-chili-with-roasted-corn-and-jalape-o` Queso Chicken Chili with Roasted Corn and Jalapeño | Low-confidence package syntax | “1 14 ounce can black beans” | Excludes canned beans and a similarly written corn line. | Less complete evidence for one recipe. Include both examples and explicit form protections in the normalization benchmark. |
| `mediterranean-quinoa-bowl` Mediterranean Quinoa Bowl | Low-confidence plus alternative | “1 16 ounce jar roasted red peppers” | Whole line excluded. The jarred form is explicit, with an alternative later in the line. | Potentially misses a valid listed option. Handle explicit alternatives conservatively and never infer that every option is required. |
| `toor-dal-split-yellow-pigeon-peas` Toor Dal (Split Yellow Pigeon Peas) and `tacos-al-pastor` Tacos Al Pastor | Measurement guard and ambiguous unit/food noun | “3 cloves” | Excluded as quantity plus unit. Whole spice cloves are plausible in these contexts. | Avoid inferring a missing noun until source or culinary context confirms it. Test quantity-first spice examples separately from true measurement-only inputs. |
| `crispy-gnocchi-with-sausage-and-broccoli` Crispy Gnocchi With Sausage and Broccoli | Category/perishability proxy | “12- to 18-ounce package shelf-stable potato gnocchi” | Produce, weight 3. Shelf-stable product has lower urgency. | Can overvalue pantry or shelf-stable reuse. Preserve grocery taxonomy and consider recommendation-only form signals if validated. |

## 3. Matching accuracy and risks

The audit used the real source lines from different snapshot recipes and reran each pair through the unmodified profile and ranking functions. The reference was whether the same purchased ingredient could safely serve both uses. For example, “juice of 1 lemon” explicitly refers to fresh fruit. A generic juice line can also refer to a bottle, so the audit excluded it from the fresh-fruit reference class. Explicitly different purchase forms and substitutions were labeled separate.

The challenge set used 24 repeated normalized identities covering quantity, plurality and common groceries, 30 expected-equivalent preparations, 10 same-product packaging pairs, and 20 protected or ambiguous contrasts. Within each target identity pair, the harness selected the first cross-recipe example with different raw text in sorted ID order. The reviewer read the selected raw lines and assigned culinary meaning. Targeted strata deliberately include expected successes and failures. There is no random catalog-pair baseline or independent second rater.

| Real-source stratum | Pairs | TP | FP | TN | FN | Precision | Recall | F1 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Confirmed repeated-identity controls | 24 | 24 | 0 | 0 | 0 | 100% | 100% | 100% |
| Safe preparation, size and source-explicit descriptions | 30 | 0 | 0 | 0 | 30 | Undefined | 0% | 0% |
| Explicitly equivalent packaged goods | 10 | 0 | 0 | 0 | 10 | Undefined | 0% | 0% |
| Protected forms, cuts and substitutions | 20 | 0 | 0 | 20 | 0 | Undefined | Undefined | Undefined |
| Challenge-set totals only | 84 | 24 | 0 | 20 | 40 | 100% | 37.5% | 54.5% |

F1 uses `2TP / (2TP + FP + FN)`. The combined row describes the deliberately composed challenge set. Its precision was driven by the chosen known controls and its recall by the chosen variation cases. Neither estimates catalog-wide precision, recall or F1. Eight separate staple-spelling examples compared physical equivalence. None matched or were consistently excluded under the recommendation policy, and they are outside the 84-pair metrics.

- **Verified misses in historical catalog:** Garlic with and without “minced”, bulb versus cloves when the ingredient is still fresh garlic, “chopped fresh basil” versus “fresh basil”, large versus unspecified eggs in savory uses, grated Parmesan versus plain Parmesan, juice explicitly squeezed from one lemon versus one lemon, and same boneless/skinless chicken thighs with a cube-preparation qualifier. Several equivalent canned chickpea and black bean package spellings failed every comparison in their stratum. Plurality alone often worked, including egg/eggs and avocado/avocados.
- **Protected historical controls:** Fresh and dried basil, fresh and dried oregano where explicit, breasts and thighs, skin-on bone-in and boneless skinless thighs, garlic and garlic powder, fresh cherry/ripe tomatoes and explicitly packaged diced/crushed tomatoes, pork loin and shoulder, and Parmesan flesh and rind. Frozen peas and snap peas also stayed distinct. Explicit fresh versus frozen ordinary peas and garlic versus garlic salt were verified in synthetic controls because those exact pairs were unavailable in the snapshot sample.
- **Verified synthetic false match:** “2 tomatoes” and “1 can tomatoes” each became `tomato` at weight 3 and ranked as one shared ingredient. “1 (14-ounce) can tomatoes” retained its canned identity and did not match the fresh line. No instance of the plain-can collision was established in the 84 real-source examples or across the 12 sampled plans. The same mechanism could affect analogous container-denoted products, which is a hypothesis requiring fixtures and corpus inspection.
- **Unspecified forms:** A bare “chicken thigh” and “boneless skinless chicken thighs” scored 0; the bare cut does not establish bone/skin state. Bare lemon juice and bare oregano also remain conditional. Generic product-form aliasing would introduce risk even though many preparation aliases are safe.

## 4. Weight, staples and policy sensitivity

`ingredientOverlapWeight` matches PRD §5.27. Exact approved zero-weight identities are salt, kosher salt, sea salt, black pepper, ground black pepper, olive oil, extra virgin olive oil, vegetable oil, canola oil and water. Produce, Meat & Seafood, Dairy & Eggs, and Bakery & Bread receive 3. Other categories receive 1. No policy values changed during the audit.

- The proxy promotes fresh produce and proteins, including useful repeated garlic, cucumber and fresh basil. It also gives weight 3 to 17 of 18 observed occurrences containing “frozen” before profile deduplication. Some of these are ambiguous alternatives. C2 ranks frozen peas at equal priority to fresh aromatics. Bare oregano appeared four times as Produce/3, explicit ordinary dried oregano is Spices & Seasonings/1, and at least one explicit “dried Mexican oregano” received Produce/3. “Dried Italian herbs” contributed 3 in C1. A synthetic garlic-salt line was classified Produce/3. The snapshot contained no bare exact garlic-salt match in the review data.
- Oat milk occurred once, classified Beverages/1. Its storage state was unknown. Ordinary milk matched Dairy & Eggs/3. Common canned coconut milk stayed low weight when parsed and explicitly packaged, though formatting can remove the line as evidence. The audit established no recurring shelf-stable dairy collision suitable for a catalog prevalence estimate. Tortilla chips and explicit shelf-stable gnocchi show that a bakery/produce shelf location is a weak storage-life proxy. The shelf-stability of individual breads and dairy packages cannot be inferred from a bare name.
- Seventeen selected **hypothetical exact exclusions** covered 147 extracted profile occurrences in 120 recipes. Frequently observed keys include extra-virgin olive oil (29 raw eligible occurrences), freshly ground black pepper (14) and salt and pepper to taste (9). Across 3,413 plan–candidate comparisons, removing the selected spellings changed 214 scores (6.3%), eliminated 220 shared occurrences and moved at least some rank positions in all 12 plans. Many rank shifts are downstream displacements among ties. Top-3 membership changed for 3/12 plans and the winner changed for 2/12. This is sensitivity evidence for the current finite staple policy. The audit makes no recommendation to expand the list.

Each hypothetical policy supplied transformed profiles to the same rank and shortlist functions, with unchanged recipe catalog and plan membership. Equal weighting used 1 for every currently positive item. Stronger perishability used 5 for current high-weight items absent a dry/frozen/canned/shelf-stable cue, 1 for explicit lower-urgency forms and 2 for named oat/almond beverages under uncertainty. Expanded exact staples used the 17 selected positive aliases at weight 0. Conservative normalization used anchored, food-specific patterns for garlic, fresh basil, egg, Parmesan, selected alliums/peppers, and explicit packaged beans. It retained source names and protected fresh/dried, frozen, cuts and other product forms within its evaluated scope. None of the alternatives ran in production.

| Policy | All candidates mean score / coverage | Top 3 mean score / coverage | Top 3 shared / additional | Top 3 mean cuisines / categories | Mean shortlist cuisines / categories | Winner / top-3 membership changed |
|---|---:|---:|---:|---:|---:|---:|
| Current | 0.80 / 3.60% | 6.30 / 28.29% | 3.20 / 9.56 | 2.42 / 2.50 | 20.58 / 10.17 | 0 / 0 |
| Equal positive weights | 0.53 / 4.59% | 3.61 / 28.15% | 3.61 / 9.47 | 2.58 / 2.42 | 19.67 / 10.33 | 7 / 9 |
| Stronger clear perishability | 1.07 / 3.29% | 9.30 / 27.87% | 2.97 / 9.69 | 2.33 / 2.50 | 20.50 / 10.08 | 2 / 5 |
| Expanded exact staple exclusions | 0.74 / 3.38% | 6.08 / 28.60% | 2.92 / 8.80 | 2.25 / 2.50 | 20.67 / 10.25 | 2 / 3 |
| Conservative preparation normalization | 1.89 / 8.10% | 7.58 / 31.70% | 3.53 / 9.67 | 2.50 / 2.50 | 20.75 / 9.67 | 5 / 11 |

Score scales differ between weighting policies. Coverage uses the corresponding policy's weight denominator. Cuisines use the implemented case/whitespace normalization, and labels can be noisy. The equal and stronger variants leave exact-identity false positives and negatives intact. Equal weights can elevate stored spices and sauces. Stronger weights corrected the prominence of frozen peas in C2 but did not establish overall usefulness gains. Exact staple exclusions lowered some trivial matches but mostly reshuffled tied or low-reuse candidates. Conservative normalization retained 24 control pairs, recovered 18/30 sampled preparations and 8/10 sampled package pairs, and kept the 20 sampled protected pairs distinct. This result is in-sample and the prototype does not correct the inherited plain-can collision. It supports scoping a guarded normalization initiative, plus a held-out validation gate, while preserving the current weight and staple policy.

## 5. Recommendation quality

The authenticated Plan view was sampled over 20 completed weeks, July 13 through November 23, 2026. It showed 12 nonempty weeks and eight empty ones. H1–H4 are the four most recent nonempty weeks. For H5–H8, the selection added a recent mixed three-dish menu, a poultry-and-side case, and the two observed plans with at least five dishes. Selection used plan composition and size before candidate scores. The audit matched rendered effective titles uniquely to snapshot IDs. Four controlled cases used actual snapshot recipes and stayed local. Sample labels below minimize durable disclosure of private plan history.

| Case | Design and ingredient emphasis | Recipes | Eligible / zero overlap | Zero-overlap variety picks | Added cuisine/category labels from variety slots |
|---|---|---:|---:|---:|---:|
| H1 | Recent, sparse poultry and fresh aromatics | 1 | 287 / 245 | 10 | 8 / 5 |
| H2 | Recent, poultry/pork with vegetables and yogurt | 4 | 284 / 164 | 1 | 9 / 3 |
| H3 | Recent, two vegetarian meals from different cuisines | 2 | 286 / 177 | 2 | 8 / 2 |
| H4 | Recent, soup-forward mix with legumes and greens | 4 | 284 / 158 | 0 | 10 / 4 |
| H5 | Historical mixed beef/poultry, chili, nachos and produce | 3 | 285 / 187 | 1 | 9 / 2 |
| H6 | Historical poultry and corn side | 2 | 286 / 202 | 1 | 9 / 2 |
| H7 | Historical eight-recipe mixed menu including seafood, pork and sides | 8 | 280 / 127 | 0 | 9 / 1 |
| H8 | Historical eight-recipe mixed menu including salads, cornbread and poultry | 8 | 280 / 89 | 0 | 9 / 3 |
| C1 | Caprese Salad + Grilled Zucchini and Summer Squash | 2 | 286 / 264 | 10 | 8 / 3 |
| C2 | Grilled Salmon + Buttered Peas with Mint | 2 | 286 / 250 | 9 | 9 / 2 |
| C3 | Best Black Bean Soup + Vegetarian Skillet Chili | 2 | 286 / 255 | 10 | 8 / 3 |
| C4 | Five controlled recipes spanning poultry, ribs, fish, pasta and cornbread | 5 | 283 / 120 | 0 | 10 / 2 |

Every replay ranked all 288 inputs before shortlisting, excluded planned IDs, returned the same order with the unique catalog reversed, and preserved top 30 plus ten extras with 40 unique IDs in ranked order. Existing tests independently covered duplicate input IDs, zero-overlap eligibility, vacant slots and the candidate after the old title cutoff. Across replays there were 44 zero-overlap variety allocations out of 120 extra slots. Additional labels do not establish complementary meals. The selector checks whether a label is new after including the plan and top 30. It does not see actual day, meal slot, stored role override, cooking time or preparation complexity.

**Review method.** The reviewer scored ranks 1–3, rank 15, the highest-ranked allocated variety pick and the highest-ranked omitted recipe after rank 30 for each plan. The dimensions were meaningful reuse (M), perishable reuse (P), culinary compatibility (C), variety (V) and practical weeknight suitability (W), each 1–5. An isolated pantry spice or zero reuse scores low for reuse. Proteins, produce, dairy and multiple high-value matches score higher when the ingredient/evidence is credible. Compatibility considers core flavors and whether a dish can serve as a main or complementary side. Variety considers repetition against the plan. Practicality considers listed prep/cook time, passive versus active effort and material extra shopping. Missing times are uncertain. One reviewer applied the rubric using effective snapshot evidence, titles, categories and relevant recipe details. Rank and group were visible. These results are descriptive and independently assessed from engine scores.

| Candidate group | n | M | P | C | V | W | Overall |
|---|---:|---:|---:|---:|---:|---:|---:|
| Top three | 36 | 3.39 | 2.94 | 3.42 | 3.39 | 3.94 | 3.42 |
| Rank 15 | 12 | 2.58 | 2.83 | 3.50 | 3.83 | 4.25 | 3.40 |
| Variety allocation | 12 | 1.67 | 1.58 | 2.67 | 4.42 | 3.58 | 2.78 |
| Just outside shortlist | 12 | 1.83 | 1.92 | 3.25 | 3.92 | 3.00 | 2.78 |
| Historical only | 48 | 2.94 | 2.73 | 3.27 | 3.69 | 3.79 | 3.28 |
| Controlled only | 24 | 2.25 | 2.12 | 3.29 | 3.79 | 3.75 | 3.04 |
| Overall | 72 | 2.71 | 2.53 | 3.28 | 3.72 | 3.78 | 3.20 |

**Interpretation.** H8's chile-crisp tofu ranked first with 11 weighted points, 58% coverage and four additional ingredients. It adds a quick vegetarian main. The next two picks are both salads built around cucumber and tomato, adding less variety beside an existing cucumber salad. H4's rank-1 candidate `chicken-wild-rice` is a recognizable second version of the planned Crockpot Chicken Wild Rice Soup. It shares five exact ingredients and scores 11, so exact-ID exclusion behaves as designed while near-duplicate repetition stays possible. In H4, Sautéed Garlic Green Beans at rank 4 had 60% coverage, two extras and a 15-minute listed total. It could be preferable to the rank-1 soup (55%, five extras, eight-hour cook) when the user needs a side. In H5, the quick Cucumber Tomato Salad at rank 6 covered 29%, with four extras, versus 22% and 11 extras for the rank-1 salad. Coverage-first can also overreward very small recipes. H8's Instant Pot Perfect Hard Boiled Eggs had 100% coverage at rank 68 and does not round out a dinner by itself.

C2 shows a large-list candidate leading with frozen peas and minced garlic before a short side with one genuinely perishable item. C3 surfaces another slow or legume-heavy dish while missing canned-bean matches and selecting 10 zero-overlap variety slots. C4 can count lime juice and lime wedges as separate positive identities even though both might use one fruit. Variety contributed new cuisine and category labels, while reviewed cases included sensible seafood or vegetarian alternatives and some unrelated breakfast choices. Exact spelling and preparation phrasing could favor recipes with similar editorial sources; cuisine-specific disadvantage was not measured. Frequency by cuisine, quantities, actual weeknight time and the model's eventual picks were outside the evidence. The data supports improving the evidence and checking role/fit separately while retaining the current ranking hierarchy.

### Individual rubric scores

The five scores are M / P / C / V / W. Candidate scores below are independent culinary judgments.

| Plan | Group / rank | Candidate | M/P/C/V/W | Average | Rationale |
|---|---|---|---|---:|---|
| H1 | Top 1 | Lebanese Lemon Garlic Chicken Thighs | 4/4/3/4/5 | 4.0 | exact thigh and garlic in a 40-minute switch from stew |
| H1 | Top 2 | Chicken Souvlaki Bowl with Tzatziki | 4/4/3/4/5 | 4.0 | same protein and garlic with a fresh bowl format, 18 extra items |
| H1 | Top 3 | Chicken and Pesto Rice With Peas | 3/2/2/3/4 | 2.8 | garlic and broth carry over, chicken repeats, peas vary the texture |
| H1 | Remainder 15 | Korean Sundubu Jjigae (Soft Tofu Stew) | 2/3/4/4/5 | 3.6 | garlic only, soy-based stew creates a different flavor and protein |
| H1 | Variety 50 | Overnight Oatmeal | 1/1/3/5/3 | 2.6 | no reuse, breakfast broadens the week, overnight requires advance prep |
| H1 | Outside 31 | Pressure Cooker Chicken Tagine With Butternut Squash | 3/3/3/3/2 | 2.8 | same cut, useful cuisine change, 21 extras and unstated timing |
| H2 | Top 1 | Curry Tomatoes and Chickpeas With Cucumber Yogurt | 5/5/4/5/5 | 4.8 | three high-weight overlaps including tomatoes, fast vegetarian option |
| H2 | Top 2 | One-Pot Chicken and Rice With Caramelized Lemon | 4/3/5/4/4 | 4.0 | garlic and lemon bridge the plan, repeat poultry but change format |
| H2 | Top 3 | Lebanese Lemon Garlic Chicken Thighs | 4/4/3/3/4 | 3.6 | same cut and garlic repeat earlier chicken plus warming spices |
| H2 | Remainder 15 | Chicken Stew | 3/2/3/2/3 | 2.6 | garlic and stock useful, another stew and 16 extras |
| H2 | Variety 33 | Maraq Misir (Red Lentil Soup) | 2/3/3/4/3 | 3.0 | garlic only, legume protein and Ethiopian flavor increase range |
| H2 | Outside 31 | Slow Cooker Beef Brisket with BBQ Sauce | 2/3/2/3/2 | 2.4 | garlic only, BBQ shifts flavor, 10-hour cook needs planning |
| H3 | Top 1 | Charred Corn and Chickpea Salad With Lime Crema | 3/2/4/4/5 | 3.6 | garlic and ground spices bridge a fast salad, chickpea reuse missed |
| H3 | Top 2 | Hot Mustard Grilled Chicken | 3/3/3/5/5 | 3.8 | garlic and soy link to tofu plan, fast change of protein |
| H3 | Top 3 | Roasted Tomato and White Bean Stew | 3/2/3/3/3 | 2.8 | garlic and paprika only, another bean-based dish and 65 minutes |
| H3 | Remainder 15 | Crispy Gnocchi With Sausage and Broccoli | 2/3/3/4/5 | 3.4 | garlic only, meat and pasta diversify vegetarian picks |
| H3 | Variety 41 | Blackened Chicken Breasts | 1/1/2/5/5 | 2.8 | paprika only, quick new protein with weak culinary bridge |
| H3 | Outside 31 | Slow Cooker Beef and Butternut Squash Chili | 2/1/3/4/2 | 2.4 | shelf-stable spices only, new protein and an eight-hour cook |
| H4 | Top 1 | chicken wild rice | 5/5/3/1/2 | 3.2 | strong direct ingredient overlap, repeats planned wild-rice soup format |
| H4 | Top 2 | Turkish Red Lentil Soup (Mercimek Çorbası) | 4/3/4/3/3 | 3.4 | butter and garlic plus spices, adds a vegetarian soup to a soup-heavy week |
| H4 | Top 3 | Chicken Stew | 4/3/3/2/3 | 3.0 | butter, garlic and broth, repeats poultry and stew, 15 extras |
| H4 | Remainder 15 | One-Pot Marry Me Butter Beans | 3/3/3/4/5 | 3.6 | garlic and paste, a 20-minute creamy bean main broadens format |
| H4 | Variety 37 | Maraq Misir (Red Lentil Soup) | 2/3/3/4/3 | 3.0 | garlic only, different cuisine, another stew/soup |
| H4 | Outside 31 | Garlic Parmesan Roasted Potatoes | 2/3/4/5/4 | 3.6 | garlic only as scored, practical side fills absent slot |
| H5 | Top 1 | Italian Sausage and White Bean Salad | 4/4/3/4/5 | 4.0 | red onion and cherry tomato are useful, similar format to an existing salad |
| H5 | Top 2 | Taco Soup | 3/2/2/2/3 | 2.4 | one fresh aromatic plus spices, repeats chili/nacho direction |
| H5 | Top 3 | Pressure Cooker Salsa Verde Chicken | 3/2/3/4/3 | 3.0 | garlic and spices, simple different serving form, unspecified time |
| H5 | Remainder 15 | Roasted White Bean and Tomato Pasta | 2/3/4/5/4 | 3.6 | cherry tomatoes, practical pasta broadens the week |
| H5 | Variety 31 | Lebanese Lemon Garlic Chicken Thighs | 2/1/3/4/4 | 2.8 | stored spices only, different chicken seasoning but repeats protein |
| H5 | Outside 32 | One-Pot Chicken and Lentil | 1/1/3/4/3 | 2.4 | staple spelling plus cumin, lentil format adds variety |
| H6 | Top 1 | Roasted Cauliflower Tacos with Chipotle Crema | 3/2/4/5/4 | 3.6 | lime and dry spices complement grilled corn, fast vegetarian alternative |
| H6 | Top 2 | Tacos Al Pastor | 3/2/3/3/3 | 2.8 | lime plus stored spices, 20 extras and complex taco assembly |
| H6 | Top 3 | Charred Corn and Chickpea Salad With Lime Crema | 3/4/4/4/5 | 4.0 | sour cream reuse, quick side/salad, repeats corn theme |
| H6 | Remainder 15 | Skillet Chicken and Pearl Couscous With Moroccan Spices | 2/3/4/3/3 | 3.0 | garlic only, chicken repeats but couscous and spices shift flavor |
| H6 | Variety 31 | Chicken Gyro Chopped Salad | 2/1/3/4/5 | 3.0 | shelf-stable overlap, cool salad enriches format, 17 extras |
| H6 | Outside 32 | Spicy Shrimp Tacos with Garlic Cilantro Lime Slaw | 2/1/4/5/5 | 3.4 | spices only as matched, seafood adds variety, good flavor fit |
| H7 | Top 1 | Saucy Gochujang Noodles with Chicken | 3/2/3/4/5 | 3.4 | garlic plus pantry ties support a quick noodle main |
| H7 | Top 2 | Taco Soup | 2/1/2/2/3 | 2.0 | mostly powders and staple variants, overlapping comfort-food menu |
| H7 | Top 3 | Slow Cooker Beef Brisket with BBQ Sauce | 2/1/3/2/2 | 2.0 | all shelf-stable overlaps, repeats long-cook BBQ meat slot |
| H7 | Remainder 15 | Roasted Veggie Bowl | 4/3/4/5/4 | 4.0 | avocado and tahini bridge the bowls with different textures |
| H7 | Variety 34 | Spiced Pea Stew With Yogurt | 2/3/3/4/3 | 3.0 | lemon only, yogurt and peas add a vegetable main |
| H7 | Outside 31 | Seared Broccoli and Potato Soup | 2/3/3/3/2 | 2.6 | butter only, 75 minutes and low ingredient efficiency |
| H8 | Top 1 | Chile-Crisp Tofu, Tomatoes and Cucumbers | 5/5/5/5/5 | 5.0 | four actionable produce/aromatic overlaps, quick vegetarian main |
| H8 | Top 2 | Cucumber Tomato Salad with Red Wine Vinaigrette | 5/5/5/3/5 | 4.6 | three produce matches and little extra, repeats a planned cucumber salad |
| H8 | Top 3 | Simple House Salad with Vinaigrette | 5/5/4/3/5 | 4.4 | same repeated salad pattern, slightly more shopping |
| H8 | Remainder 15 | Lebanese Lemon Garlic Chicken Thighs | 4/4/3/3/4 | 3.6 | useful cut and garlic, repeats chicken already twice |
| H8 | Variety 31 | Filipino Brased Chicken Tocino | 3/2/3/4/3 | 3.0 | egg and condiments, Filipino direction diversifies |
| H8 | Outside 33 | Chile Chicken and Bean Guisado | 3/2/3/4/4 | 3.2 | garlic and spice, still another chicken, practical if time holds |
| C1 | Top 1 | Garlic Parmesan Roasted Potatoes | 3/2/4/3/4 | 3.2 | garlic plus dry blend, easy roast but a third side |
| C1 | Top 2 | One-Pot Marry Me Butter Beans | 4/4/4/5/5 | 4.4 | fresh basil and garlic, quick vegetarian main addresses plan gap |
| C1 | Top 3 | Sautéed Garlic Green Beans | 2/3/4/3/5 | 3.4 | garlic only, excellent speed, another vegetable side |
| C1 | Remainder 15 | Italian Sausage and White Bean Salad | 2/3/4/5/5 | 3.8 | garlic only as scored, fast substantial salad complements plan |
| C1 | Variety 31 | Overnight Oatmeal | 1/1/1/5/3 | 2.2 | zero overlap and breakfast unrelated to the Italian sides, passive overnight |
| C1 | Outside 33 | Slow Cooker Garlic Butter Chicken Pasta | 1/1/4/4/2 | 2.4 | zero exact matches, compatible main idea, slow cook and eleven extras |
| C2 | Top 1 | Slow Cooker Garlic Butter Chicken Pasta | 2/2/3/3/3 | 2.6 | frozen peas and garlic, good pantry reuse but long cook |
| C2 | Top 2 | Saucy Gochujang Noodles with Chicken | 2/2/3/4/5 | 3.2 | garlic plus spice variant, quick different flavors |
| C2 | Top 3 | Roasted Acorn Squash with Brown Butter | 2/3/3/3/4 | 3.0 | butter reuse, another side, few extras |
| C2 | Remainder 15 | Chicken and Pesto Rice With Peas | 2/1/3/4/4 | 2.8 | frozen peas are usable but low urgency, quick different main |
| C2 | Variety 32 | Chicken Paprikash | 1/1/2/4/3 | 2.2 | pepper only, extra protein variety, moderate elapsed time |
| C2 | Outside 31 | Megan's wild rice & Kale Salad | 1/1/3/4/3 | 2.4 | pepper only, a grain salad could work next to fish |
| C3 | Top 1 | Moroccan Spiced Carrot and Chickpea Soup | 4/4/3/2/3 | 3.2 | carrot plus garlic, another pulse soup repeats plan structure |
| C3 | Top 2 | Tacos de Carnitas | 3/2/4/4/2 | 3.0 | garlic and bay, changes protein and serving form, 150-minute cook |
| C3 | Top 3 | Pressure-Cooker Spring-Thyme Chicken Stew | 3/2/4/3/4 | 3.2 | garlic and bay, another stew format, manageable with pressure cooker |
| C3 | Remainder 15 | Turkish Red Lentil Soup (Mercimek Çorbası) | 2/3/3/2/4 | 2.8 | garlic only, repeats pulse soup but short enough for weekday |
| C3 | Variety 42 | Overnight Oatmeal | 1/1/1/5/3 | 2.2 | zero reuse, unrelated breakfast, passive overnight |
| C3 | Outside 31 | Intsa Punjabi Chole | 1/1/3/3/3 | 2.2 | bay only as scored, Indian spices vary the plan, 19 extras |
| C4 | Top 1 | Roasted Cauliflower Tacos with Chipotle Crema | 4/3/4/5/4 | 4.0 | lime expressed twice from one fruit plus spices, vegetarian main balances meats |
| C4 | Top 2 | Slow Cooker Beef Brisket with BBQ Sauce | 2/1/3/2/2 | 2.0 | all shelf-stable overlap, repeats BBQ meat, needs long planning |
| C4 | Top 3 | Lemongrass Chicken | 4/3/3/3/5 | 3.6 | lime twice plus honey, aromatic flavor changes while chicken repeats |
| C4 | Remainder 15 | Classic BBQ Corn | 3/3/4/5/5 | 4.0 | lime plus smoke, fast side complements meats, ten extras |
| C4 | Variety 37 | Taiwanese Three Cup Tofu (San Bei Tofu) | 2/1/5/5/5 | 3.6 | pantry overlap only, quick vegetarian alternative expands range |
| C4 | Outside 31 | Garlic Parmesan Roasted Potatoes | 2/3/4/5/4 | 3.6 | garlic reuse and suitable low-complexity side |

## 6. Before and after

Identical plan membership and shared catalog population were used for both contracts. To reconstruct the old provider-facing candidate pool, the audit sorted shared titles as `getAllRecipes` did, took the first 200, and applied the old plan-title filter. The current replay used effective overrides and full deterministic ordering. The old client sent entire shared plan content in its HTTP payload, including content beyond ingredients. The route exposed a 400-character whitespace-collapsed prefix as planned summary and seeded FlavorGraph from titles and every raw planned content line. Catalog titles were the only submitted candidate evidence. The current client sends effective planned and candidate context, positive-weight identity samples and numeric summaries. Local exact-ID overlap remains attached to each displayed pick.

| Measure, 12 equivalent plans | Pre-feature | Current |
|---|---|---|
| Catalog eligible for provider's Existing suggestions | First 200 ordered titles before exclusion; 194–199 observed eligible | Whole catalog ranked (280–287 eligible after exclusion); 40 selected IDs sent |
| Current strong candidates outside old provider title window | Old window omitted 110/360 current top-30 candidates and 16/36 current top-three candidates | All top 30 present in shortlist |
| Names/overlap supplied for existing picks | No candidate ingredient identities or scores | 847 shared names across 480 candidate entries, and 547 planned ingredient names. Each case also sent candidate counts and weights. |
| Plan ingredient evidence | All 43 planned-recipe occurrences had more than 400 chars of shared content and therefore used truncated summaries | Structured effective names with explicit caps and count context. No plan instruction/description snippets sent. |
| Mean exact non-staple overlaps available per provider-listed eligible candidate | 0.54 across the old eligible pool, rescored offline | 1.76 across current shortlist. Pool sizes and selection goals differ. |
| Best eligible three by today's overlap metric, mean shared count | 2.69; counterfactual shortlist ceiling under the old title window | 3.20; actual deterministic top three under today's policy |
| Observed HTTP body size, Both | 11.2–28.2 kB, median 16.6 kB | 20.9–28.4 kB, median 24.2 kB |
| Dynamic model evidence size proxy | 7.1–10.4 kB, median 7.8 kB | 20.9–28.4 kB, median 24.2 kB |
| Anchoring and duplicates | Case-insensitive title map can overwrite coincident titles or render repeated items. Old output validation could accept a submitted title outside the first 200 even though it was invisible in that part of the prompt. | Submitted exact ID, first returned occurrence wins, planned IDs filtered. New ideas filtered by normalized submitted titles and all locally loaded shared/effective titles. |
| User-facing traceability | AI reason attached by title | Exact recipe ID, deterministic evidence and separately attributed model reason |
| Processing and expected AI cost | Smaller dynamic prompt input, one centralized generation call. FlavorGraph processes raw lines including instructions. | Browser pays profile/rank cost. Server handles bounded structured JSON and ingredient-only graph seeds. One centralized logical call when needed, with higher input-token cost likely for Both given the measured dynamic evidence sizes. |

The dynamic evidence proxy excludes static prompt instructions and FlavorGraph output for both contract reconstructions. JSON size is not token count. No coincident shared titles were present in the snapshot. Case, whitespace and NFC controls passed in local tests, while semantic duplicates remain possible. Historical AI output, actual token use and a paired provider output comparison were unavailable. The observed improvements are in deterministic capability, input grounding and traceability. **This does not establish a measured improvement in AI output quality.**

## 7. Version 2 API, security and live AI

Source review and current mocked route tests confirmed authentication before reading, strict schema version 2, the 256,000 UTF-8-byte streamed-body limit, 21 planned recipes, 40 candidates, 500 catalog titles, 40 planned or 20 shared names per entry, bounded identifiers and numeric relationships, and up to three model results per bucket. Oversize trimming preserves required IDs, counts and scores and deterministically halves optional evidence. Invalid or cross-mode requests return sanitized 400. Missing authentication returns 401, oversize returns 413, limiter denial returns 429 with Retry-After, and provider/route failures are sanitized 500s. Lower-level and boundary suites corroborate the controls.

- The route verifies and forwards only the server-derived uid to the centralized generation lease. The route performs no recipe/plan reads or persistence and has no provider bypass. Exact candidate IDs are selection keys only. Unknown, planned or repeated output IDs are filtered and mode gates drop the other bucket. Each New category must use the canonical enum. Title checks include submitted catalog, candidates and plan, and the browser repeats the catalog check on cache hits.
- The system prompt labels all supplied strings untrusted and sends them as separate JSON evidence. Local mock tests passed for hostile-looking title data and reserved object-property names, while legitimate lime/cilantro pairing evidence remained. The route prefilters tokens that resolve as Object prototype properties before the plain-object/suffix FlavorGraph lookup. The generic helper still assumes its lookup returns arrays, so own-property and array checks at that helper would be safer if reused by new untrusted callers. Prompt instructions are a constraint on the model, with no semantic verifier for reasons.
- Existing empty mode returns success with zero generation calls. A valid request needing suggestions makes one logical call to `generateAIObject`; the existing generation profile limits it to 20 logical requests/10 minutes, 60/day, two concurrent leases, 90 seconds, 5,000 output tokens and at most one provider retry. The global per-uid ceiling is 500/day. Lease and denial behavior was verified locally. Direct inspection of production rule deployment and live limiter records was outside this audit.
- Normal route errors strip the message and response body. An isolated benign multiline Error showed that `safeErrorLogDetails` can retain message content formatted like a stack frame. Browser output remained generic in the mocked tests. There is no evidence of a production log disclosure. See IR-07.
- Existing cards visibly distinguish their deterministic comparison and “AI suggestion.” New ideas and generated drafts carry unverified ingredient-overlap labels. A model can still invent ingredient, pantry, leftover, savings or expiration claims in free-text reasons and can choose low-overlap or semantically duplicate dishes. Live relevance, variety, claims, retries, latency, billed tokens and quota enforcement are all unverified. The audit made **zero** paid live logical requests, **zero** provider attempts and **zero** audit-induced AI usage changes. Local browser generation and suggestion responses were intercepted before the actual routes.

## 8. Cache, stale requests and existing behavior

Discover's selected-week subscription is scoped to the current authenticated owner and selected week. Catalog/metadata loading and errors and missing planned IDs block generation. In the passing regressions, owner, week, mode, plan addition/removal and relevant content/metadata changes retire stale results without automatically calling AI. Attempt identity and AbortController guard token resolution, late successes, late errors and spinner cleanup. Exact-context restoration includes complete overlap evidence, and the client blocks normalized duplicates against the full current title set even on cache hits. Personal overrides are considered before profiling. The separate browser and regression runs exercised existing actions including exact recipe-card links, Add to plan/popovers, new draft review, create-only publication collision handling and preserved cooking method selection with mocks or emulator. Production writes were outside scope.

- The key captures full effective planned content, candidate shortlist and complete overlap (including additional identities), request payload, owner, week, mode and policy/version. A metadata change unrelated to recommendation evidence can rebuild the memoized catalog even if the key stays equal. Changes outside this evidence can preserve a valid cache hit. The scoping can retain earlier same-owner entries in page memory, with no TTL/entry cap or per-owner eviction. Other owners cannot resolve those entries through a different owner key in the normal render path.
- Shared catalog and owner metadata arrive through existing provider fetch/refetch flows. The chosen plan's subscription is live. Cross-tab catalog and metadata edits are only seen after provider data actually refreshes. Read-only production did not validate cross-device updates or stale auth recovery. For an expired session, the guarded token call or route failure surfaces an error on the current attempt. Retry behavior on real expired Firebase sessions remains unverified.
- A subscription error blocks results and currently suggests reselecting the week or refreshing. The controlled selector does not change when reselected to the same value; choosing a different week and back or refreshing creates a new subscription. See IR-09.
- Plan-specific generation/save is a separate user action. The draft state uses owner plus title and can be reused on the same title in another week for the same owner. This does not let a prior recommendation request overwrite current results. No live generation or save was performed.

## 9. Performance and scalability

Apple M5 MacBook Pro (Mac17,2, 10 cores, 24 GB RAM), macOS 26.6.2, Node 24.19.0. Each size used 5 warm-up and 30 measured iterations and an eight-recipe plan. Synthetic content used 8–21 ingredient lines per recipe and seven preparation steps, approximately 1,389 median source characters with varying forms and 12 categories. Timing excludes network, provider, first bundle load and retained photos. Values show median / p95 in ms. Key size is UTF-8 byte length and the heap column is an approximate forced-GC delta for profiles and full rank arrays, not the consumed JavaScript string memory or retained app heap.

| Catalog size | Profile build | Rank | Shortlist incl. metadata | Serialize | Key construction | Request bytes | Key bytes | Approx. profile/rank heap |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 288 historical | 58.9 / 61.5 | 0.231 / 0.260 | 0.145 / 0.301 | 0.083 / 0.092 | 0.198 / 0.242 | 26,839 | 105,980 | 769 KiB |
| 500 synthetic | 59.4 / 59.5 | 0.361 / 0.394 | 0.153 / 0.174 | 0.074 / 0.079 | 0.116 / 0.120 | 41,583 | 130,694 | 618 KiB |
| 1,000 synthetic | 118.3 / 120.4 | 0.704 / 0.903 | 0.318 / 0.358 | 0.078 / 0.085 | 0.157 / 0.187 | 42,106 | 131,675 | 1,533 KiB |
| 2,500 synthetic | 298.1 / 304.7 | 1.796 / 2.012 | 0.868 / 0.979 | 0.078 / 0.090 | 0.163 / 0.188 | 43,001 | 134,722 | 4,588 KiB |
| 5,000 synthetic | 608.6 / 622.6 | 3.711 / 4.118 | 2.091 / 2.708 | 0.090 / 0.098 | 0.160 / 0.183 | 43,228 | 134,689 | 7,654 KiB |

Ranking plus shortlist at 5,000 was 5.85 / 6.45 ms, below the 100 ms investigation trigger. The 5,000 profile build exceeded 500 ms, and the 288-recipe profile computation by itself took roughly 59 ms even on this desktop. The computations run synchronously in Discover render/memoization on the browser's main thread. Benchmark values are Node CPU measurements and do not establish mobile rendering time. Across the 12 sampled plans, keys were 79.6–114.2 kB. One hundred different cached contexts at those lengths represent about 8–11 MB of UTF-8-equivalent key data before result objects and JS engine overhead. This is an illustrative retention exposure, with no observed browser memory leak or sustained production device measurement. Request sizes stayed below the hard limit. Existing unit tests exercised reduction and over-limit paths.

In Chromium on local rendered fixture DOM, the disclosure opened without visible delay. Over 24 alternating toggles per width after warm-up, forced layout plus a two-frame settling measurement gave median/p95 **33.3/33.4 ms at 390 px** and **33.3/34.7 ms at 1440 px**, including the two display frames. This is a rendering proxy for a small result set. It does not cover cold navigation, WebKit/Safari, or an actual iPhone.

## 10. Independent visual and accessibility validation

Chromium 159.0.8154.6 ran the current committed Discover, RecipeCard, evidence component and styles in an isolated archived copy with synthetic auth/catalog/plan fixtures and intercepted AI. The historical fixture setup was reused and executed afresh. A separate audit script recorded computed contrast, tab order, accessibility-tree disclosure state, timing and bookmark intersections. Browser viewport widths of 375, 390, 768, 1280 and 1440 px passed collapsed/expanded width checks, with the expected one, two and three columns. No clipping of long evidence strings or external requests was observed. Screenshots and accessibility results came from the new browser run. No UI changes were authorized or made.

| State or behavior | Result |
|---|---|
| Positive overlap and >6 names | Actual deterministic names visible, six in the initial list and every remaining name via native counted disclosure. |
| Single and multiple names, no additional ingredients | Existing component regressions passed for single/plural shared counts and the no-additional state; multiple and overflow also observed in Chromium. |
| Zero overlap / no candidate evidence / no plan evidence | Distinct copy, with missing plan evidence taking precedence. |
| Partial plan evidence | One qualified note rendered. Individual missed lines can leave a recipe marked as having meaningful evidence despite an incomplete parse. |
| Additional ingredients | Collapsed by default and all names exposed. Literal absence statement is too strong for exact-identity misses. |
| New ideas and generated drafts | Readable separate unverified labels and preserved review/save actions. One intercepted draft request followed explicit Generate. |
| Loading, empty and error | All three visible in mocked response flows. No live status or focus announcement for changes was identified. |
| Keyboard and accessibility tree | Real Tab navigation reached each disclosure, and Enter/Space toggled it. The Chromium tree reported an expanded DisclosureTriangle. Visible 3 px focus outline. No screen-reader app or device was exercised. |
| Sampled text contrast | 6.40:1 for comparison intro, 6.92:1 for ingredient tags/reasons, 14.67:1 for summary text, against computed backgrounds. |
| Internal scores and pantry stock | Scores/coverage absent from presentation. Comparison intro states that it concerns recipe lists, with no pantry availability claim. Arbitrary model reasons remain unverified. |
| Side effects | Opening, closing and reading evidence made zero added AI calls or database requests by mocked coverage. Existing recipe actions retained their original boundaries. |
| Inherited RecipeCard bookmark issue | At 1440 px, the synthetic “Olive oil and sea salt” title's text bounds intersected the bookmark. Screenshot corroborates the overlap. Ingredient-panel text and controls stayed clear. |

## 11. Test and build results

Node was the exact `.nvmrc` version 24.19.0. The installed npm was 11.17.0, versus the repository's package-manager declaration of 11.19.0. No dependency installation, test changes or application source changes were needed.

| Command | Fresh result |
|---|---|
| `npm run typecheck` | PASS |
| `npm run lint` | PASS, 0 errors and 6 existing warnings (five Next image warnings and one unused suppression). |
| `npm run build` | PASS, Next.js 16.3.1 Turbopack and 32 static pages generated. |
| `VITEST_MAX_WORKERS=1 npm test -- <eight requested focused files>` | 8 files, 193 passed, 0 skipped, 0 failed. |
| `VITEST_MAX_WORKERS=1 npm test -- <eight adjacent files>` | 8 files, 115 passed, 0 skipped, 0 failed. |
| `VITEST_MAX_WORKERS=1 npm test`, default shell sandbox | 2,106 passed, 107 skipped, 1 failed, 2,214 total. Six emulator suites and one emulator test were blocked by `listen EPERM 127.0.0.1`. |
| `VITEST_MAX_WORKERS=1 npm test`, local loopback allowed | **2,213 passed, 1 skipped, 0 failed, 2,214 total** across 140 files (139 passed, one skipped). The controlled M-04 nutrition apply is intentionally opt-in. |

Reproducible focused commands

```sh
VITEST_MAX_WORKERS=1 npm test -- \
  tests/recipeIngredientOverlap.test.ts tests/planSuggestionCandidates.test.ts \
  tests/planSuggestionsRoute.test.ts tests/planSuggestionsCategories.test.ts \
  tests/planSuggestionIngredientEvidence.test.tsx tests/discoverRecipeCollision.test.tsx \
  tests/aiAbuseCoverage.test.ts tests/weekPlanState.test.tsx

VITEST_MAX_WORKERS=1 npm test -- \
  tests/apiRequest.test.ts tests/aiAbuseControl.test.ts tests/aiBoundaryCoverage.test.ts \
  tests/appDataProviderMetas.test.tsx tests/groceryItemPreparation.test.ts \
  tests/groceryCategories.test.ts tests/ingredientParser.test.ts tests/recipeContent.test.ts
```

The eight requested focused files were `recipeIngredientOverlap`, `planSuggestionCandidates`, `planSuggestionsRoute`, `planSuggestionsCategories`, `planSuggestionIngredientEvidence`, `discoverRecipeCollision`, `aiAbuseCoverage` and `weekPlanState`. Adjacent checks covered `apiRequest`, `aiAbuseControl`, `aiBoundaryCoverage`, `appDataProviderMetas`, `groceryItemPreparation`, `groceryCategories`, `ingredientParser` and `recipeContent`. The complete run also covered grocery, plan transactions, recipe metadata, queue and publication. Previously reported navigation timing and grocery emulator flakes did not recur in the loopback-enabled run. The initial failure was explained by local permissions. Zero tests were added. The local browser was run against synthetic fixtures with all suggestion/draft POSTs intercepted.

## 12. Prioritized findings

Severity reflects impact in this recommendation feature. Findings marked “verified in fixture” establish reproducible behavior with the stated input. They do not establish production frequency. Opportunities and unverified effects are identified explicitly.

### P0 — Release-blocking security, privacy or data integrity

No P0 observed in the audited scope.

### P1 — Major recommendation correctness

**IR-01 · Container syntax can turn canned tomatoes into shared fresh produce.** Verified in synthetic local input. In `lib/ingredientParser.ts::parseIngredient` and `lib/recipeIngredientOverlap.ts::buildRecipeIngredientProfile`, profile a plan row “2 tomatoes” and a candidate row “1 can tomatoes.” Then rank the candidate. Both normalize to `tomato`, and the user can see one shared ingredient at Produce priority. A parenthesized can size follows another path and stays distinct. The engine treats the container as a quantity unit and uses only the noun as recommendation identity. Introduce source-aware purchase-form protection for verified container markers and preserve ambiguous forms separately. Keep release scope to recommendation identity and evidence. Regression risk is missing safe matches among cans or treating an ambiguous package as a form. Test equivalence across can size and formatting, plus fresh/canned, dried, frozen and cuts in both directions. No production occurrence was established in the sample.

### P2 — Meaningful quality, reliability or usability limitations

**IR-02 · Preparation wording hides reusable ingredients, and the disclosure can imply a second purchase.** Verified historical catalog and presentation source. Replay H4 with the snapshot and inspect candidate `180` at rank 12. The plan lists Parmesan, while “grated Parmesan” appears in its additional evidence. In C1, “fresh basil leaves, torn” is additional for the Italian Sausage and White Bean Salad even though the plan contains fresh basil. See `lib/recipeIngredientOverlap.ts::buildRecipeIngredientProfile` and `components/PlanSuggestionIngredientEvidence.tsx` at its additional-ingredient copy. Exact grocery names include meaningful and incidental qualifiers in one key. The positive-weight evidence rule detects an unmatched identity, while the text asserts the ingredient is absent from recipe lists. Validate narrow recommendation-only equivalence and, after design approval, describe unmatched names as comparison results with an uncertainty cue. Preserve accessible exact source names in evidence. Regression risk is collapsing freshness, food/product forms or ambiguous alternatives, or making the copy imply pantry stock.

**IR-03 · Raw overlap and label novelty can produce repetitive or irrelevant choices.** Verified replay; live model selection unverified. Run H4 with `rankRecipesByIngredientOverlap`: `chicken-wild-rice` leads while a near-duplicate wild rice soup is planned. Run C1 or C3 through `selectPlanSuggestionCandidates`: all ten variety slots have zero overlap, including Overnight Oatmeal. Candidate role, timing, precise meal slots, and semantic duplication are absent from deterministic selection; the AI prompt has a generic weeknight instruction. First test whether bounded role/time and culinary context let the model choose better among the same shortlist. Evaluate semantic near-duplicates as reviewer evidence, then consider a product-approved guard only with a holdout. Regression risk includes suppressing legitimate variants and narrowing dishes for sparse plans.

**IR-04 · Store category and staple spelling can outweigh actual perishability.** Verified snapshot plus separate garlic-salt fixture. Replay C2 and compare the frozen-pea match at weight 3 to C1's dried Italian herbs at 3. Exact hypothetical staple-spelling exclusions changed 214 scores and two winners. `lib/groceryCategories.ts::matchGroceryCategory` classifies the grocery shelf and `lib/recipeIngredientOverlap.ts::ingredientOverlapWeight` uses that shelf and exact staple membership. Preserve the approved list and weights now. If ingredient-form work lands, compare verified storage-form metadata with the current priority on held-out plans and seek separate policy approval for changes. Risk includes losing useful frozen-item or staple-derived culinary context and broad grocery-side effects.

**IR-05 · Main-thread profile construction scales poorly and the page cache has no ceiling.** Verified CPU measurements and source. On 5,000 synthetic recipes, warm profile construction took 609 ms median. Open distinct contexts through `DiscoverPage` and inspect `catalog` / `planContext` memoization and `setPlanSuggestionsCache`; the map retains each exact key and result until the page is disposed. Today’s measured 288-recipe case is much smaller. Add incremental per-effective-recipe caching and a bounded per-owner result cache if browser profiling confirms the need. Evaluate scheduling work off the critical render path or on a worker at larger sizes. Keep exact cache invalidation and no automatic AI. A short hash still needs canonical context and user isolation. Regression risks include stale evidence, cross-user reuse, UI flicker and extra cost after eviction.

**IR-06 · Async outcomes lack reliable screen-reader announcement.** Verified DOM and Chromium accessibility tree. Trigger Suggest in a local fixture using keyboard, hold its response, and release success/error/empty. `app/discover/page.tsx::DiscoverPage` changes a disabled button and inserts state/result text without a stable status region or focus management for the recommendation action. Visual behavior passes. Approve a small accessibility change that announces the loading and outcome text and preserves normal keyboard navigation. Test error-to-retry, context changes and duplicate announcements. Regression risk is excessive speech or moving focus away from the initiating control.

**IR-07 · Error-log filtering can retain message text resembling stack frames.** Verified with an isolated synthetic Error in `lib/apiRequest.ts::safeErrorLogDetails`; production occurrence unverified. Pass a benign multiline Error whose continuation resembles a stack frame and inspect the logged detail. The helper includes that continuation because it filters text by indentation and the frame prefix. Recommendation responses stay sanitized. Potentially sensitive provider messages should never enter route logs. Use structured classifications and a bounded correlation ID, or omit frame strings where their provenance cannot be established. Scope a shared logging review because the helper has multiple callers. Regression risk is losing diagnostic detail and alert grouping.

### P3 — Minor improvements and inherited behavior

**IR-08 · Inherited desktop RecipeCard text overlaps the bookmark.** Verified locally. At 1440 px in Discover's real three-column card grid, the right side of “Olive oil and sea salt” intersected the bookmark control. `components/RecipeCard.tsx::RecipeCard` positions the wide-screen bookmark over the metadata area. The card title remains in the accessibility tree. Give text a dedicated control gutter under the shared card design if separately approved, and check all RecipeCard contexts and widths. The recommendation evidence layout did not cause the collision.

**IR-09 · Subscription-error recovery copy advertises a same-option action that does not retry.** Verified source behavior. Cause a selected-week mock subscription error, open and select the currently selected option or refresh. Reselecting the same value leaves the subscription scope unchanged. Refreshing or selecting a different week and returning reopens it. `DiscoverPage` handles errors in the owner/week subscription effect, which depends only on the week scope. Prefer a real retry mechanism or accurate recovery copy under an approved UI change. Test a retired callback after a retry and preserve the zero-automatic-AI behavior. No production subscription failure was induced.

**IR-10 · Legacy content can be counted as usable while meaningful rows remain absent.** Verified historical records. Profile the five affected low-confidence lines reported in §2, the two ambiguous “3 cloves” rows and Dad's Chili's quantity-after-noun format. `parseRecipeContent`, `prepareGroceryItem` and the profile eligibility guards handle common formats while allowing some noncanonical phrases to reach ranking and conservatively dropping others. The existing partial-plan banner is recipe-level. A controlled candidate audit can try explicit package syntax and clarify uncertainty for ambiguous rows. Leave known source-stub and composite recipes as deferred. Regression risk is broad parsing changes affecting grocery, nutrition and Cooking Mode source hashes.

## 13. Recommended implementation sequence and product decisions

### Normalization decision

| Option | Assessment |
|---|---|
| A — Preserve current behavior | Minimal regression risk and appropriate while approval is pending. It leaves the verified canned-form false match, the 40 selected preparation/packaging misses and misleading absence copy. |
| B — Recommendation-specific normalization | **Recommended for product-owner approval.** Historical catalog evidence justifies a narrow source-aware recommendation identity with true purchase distinctions, safe preparation handling and abstention on ambiguity. The audit-only prototype recovered 26/40 targeted misses and preserved the sampled negatives, while changing top-three membership in 11/12 plans. It must pass held-out checks and explicitly fix the known canned-form false positive. |
| C — Change the shared grocery identity pipeline | Could benefit grocery parsing but affects persisted purchase identities, merge/idempotency behavior, pantry preferences and potentially nutrition/Cooking Mode consumers. Defer until a separate grocery migration and backwards-compatibility case exists. |

PRD §6 currently directs matching changes to the shared grocery parser. Option B needs an explicit product architecture decision to permit a recommendation-only projection from the existing parse/provenance. Grocery purchase keys, stored source content and exact metadata precedence should remain the authoritative shared contracts. Preserve fresh versus dried or frozen, fresh versus canned, garlic versus garlic salt, cut, bone/skin, materially different product forms, and explicit optional alternatives. Treat packaged juice or an unspecified thigh conservatively. Preserve PRD §5.27's ranking hierarchy and the ten approved staple identities in this follow-up.

### Top five follow-ups in dependency order

1. **Prompt A — Freeze reference evidence and fix product-form protection.** With owner-approved current read-only evidence, lock positive and negative catalog examples plus a held-out set. Implement the smallest recommendation-only form guard needed for IR-01 and protect ID/order/cache invariants. Reverify the actual preparation and confirmation screens. Owner approval required for the recommendation-only architecture boundary.
2. **Prompt B — Implement narrow preparation equivalence and factual copy.** After A, validate case-specific garlic, herb, egg, Parmesan and explicit equivalent-can handling, preserve protected negatives and measure candidate shifts. Require approved UI language for per-line uncertainty and additional ingredient evidence. Target IR-02 and IR-10, with no staple-list or scoring change.
3. **Prompt C — Close UX, logging and client resource follow-ups.** Apply the separately approved async announcements and retry recovery, and review shared structured logging. Use browser profiling to decide whether to bound the result cache and incrementally build profiles, then run local browser and nearby regressions. Track the inherited RecipeCard layout issue in a shared-card ticket. Covers IR-05 through IR-09.
4. **Prompt D — Evaluate culinary selection and restrained variety using a blind review.** Reuse the same catalog and plans, include more held-out scenarios, and examine role/time, duplicate dishes, shortlists with many zero-overlap candidates, and the current category/perishability proxy. Bring any requested shortlist or prompt-turn changes to the owner after the evidence review. Covers IR-03 and IR-04. Any paid live pairwise experiment requires explicit separate authorization. If authorized for a six-logical-request maximum, use representative read-only plans, record actual attempts, latency and supported claims, and stop on an abuse-control response or operational failure.
5. **Prompt E — Independent revalidation and closure decision.** Re-run focused, full, production build, Vercel source check, owner-effective corpus and held-out tests, and actual mobile/assistive technology when available. Report whether the approved corrections pass and how much of live AI quality is established. Product owner makes the closure decision before PRD status changes.

Owner decisions still needed include Option B approval under §6, whether to add a live AI validation allowance, whether to authorize UI wording and accessibility changes, and what evidence is sufficient for production closure. Weight/staple and semantic-near-duplicate policy changes require separate approval and demonstrated benefit.

### Proposed documentation after review

- **PRD §5.27:** keep the current approved weight/rank/contracts, add the audited boundaries for purchase form and additional evidence, and update the normalization section only after the approved implementation. Clarify that availability and amount cannot be inferred.
- **PRD §6:** add the verified plain-container collision, snapshot-supported false-absence examples, and async-status/cache limits. Revise the directive that any identity change belongs in the shared grocery parser only after owner approval of Option B. Record the security logging and inherited bookmark issues under their relevant existing notes.
- **PRD §7:** link this report from Prompt 4 and keep the feature open pending product-owner review and validation. After review, record only the status the owner accepts and add separately approved follow-ups.
- **`docs/ingredient-aware-recommendations.md`:** update the Prompt 4 row and §12 with the audited SHA, snapshot and production evidence distinctions, priorities and gate status. Preserve the historical Prompt 1–3 results. Record any approved normalization rationale before implementation. No data-model, Firestore rules, page-inventory or API changes were made during this audit.

## 14. Session record

The initiative had no earlier dedicated audit directory. The report uses the requested `audits/recipe-recommendations/` path. Other audits in `docs/audits/` concern separate initiatives. The pre-existing untracked `docs/hub-discovery.md` and `firebase-debug 4.log` remain in place. Code, tests, PRD, infrastructure and production records received no audit changes. The report remains uncommitted. The browser read used the existing owner session and made no recipe or plan mutations, no live AI calls, and no quota writes. No commits, pushes, deploys, rule changes or dependency installs were made.

Local supporting evidence is outside the repository at `/private/tmp/mea-rec-audit-574d685/`. It includes the profile, rank/policy, matching and benchmark scripts, local fixture source and visual/accessibility scripts, gate logs and synthetic screenshots. The prior Nov 30 snapshot remains in its original private location. The durable report contains only redacted examples and aggregate results plus the requested candidate score rows.

**Production recommendation use can continue with the documented limitations. The audit supports focused improvements before closure.** Technical operation is evidenced by the deployment, passing full suite and bounded local route behavior. Recommendation effectiveness is only partially evidenced by the historical-catalog replay. Full current catalog contents, history before the observed window, a population matching estimate, provider output, live latency/cost, deployed quota state and real mobile/assistive-technology results remain open.

```text
Files modified: none
Files created: audits/recipe-recommendations/INGREDIENT_AWARE_RECOMMENDATIONS_VALIDATION_2026-12-02.md — independent audit and follow-up plan
Tests: 0 new / 2214 total
Build: PASSED
Deployment: committed and pushed to main (no)
PRD.md updated: no — product-owner review and acceptance pending
Unverifiable items: current production effective ingredient content and override equivalence, unobserved older history, catalog-wide matching accuracy, historical and live AI outputs, live provider latency/cost and quota execution, deployed Firestore rules, real-device and screen-reader behavior
Anything deferred or not completed: remediation, held-out normalization validation, live AI validation, device retest, documentation updates and product-owner closure
```
