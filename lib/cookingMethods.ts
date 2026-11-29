import type { Recipe } from '@/types/recipe'
import type { RecipeMeta } from './userdata'
import { parseRecipeContent } from './recipeContent'

export const COOKING_METHODS = ['pressure_cooker', 'slow_cooker', 'air_fryer', 'grill'] as const
export type CookingMethod = typeof COOKING_METHODS[number]

export const COOKING_METHOD_LABELS: Record<CookingMethod, string> = {
  pressure_cooker: 'Instant Pot / Pressure Cooker',
  slow_cooker: 'Slow Cooker',
  air_fryer: 'Air Fryer',
  grill: 'Grill',
}

export const COMPACT_COOKING_METHOD_LABELS: Record<CookingMethod, string> = {
  ...COOKING_METHOD_LABELS,
  pressure_cooker: 'Pressure Cooker',
}

export interface RecipeCookingMethods {
  cookingMethods?: CookingMethod[]
}

export interface RecipeCookingMethodOverride {
  cookingMethods?: CookingMethod[]
}

export interface CookingMethodSuggestion {
  method: CookingMethod
  stepIndex: number
}

export interface RecipeDraftCookingMethods extends RecipeCookingMethods {
  suggestedCookingMethods?: CookingMethodSuggestion[]
}

const methodIDs = new Set<unknown>(COOKING_METHODS)

export function readCookingMethods(value: unknown): CookingMethod[] | undefined {
  if (!Array.isArray(value)) return undefined
  const unique = new Set<unknown>(value)
  for (const id of unique) {
    if (!methodIDs.has(id)) return undefined
  }
  return COOKING_METHODS.filter(id => unique.has(id))
}

export function validateCookingMethods(value: unknown): CookingMethod[] {
  const methods = readCookingMethods(value)
  if (!methods) throw new Error('Choose valid cooking methods before saving.')
  return methods
}

const pressureAppliance = /\b(?:instant[ -]?pot|pressure[ -]cooker)\b/
const slowAppliance = /\b(?:slow[ -]cooker|crock[ -]?pot)\b/
const airAppliance = /\bair[ -]?fryer\b/
const grillPan = /\bgrill(?:ing)?[ -]pans?\b/g
const grillAppliance = /\b(?:grill|grates|hot coals)\b/
const actualGrill = /\b(?:the|a|your|outdoor|indoor|charcoal|gas) grill\b|\b(?:grates|hot coals)\b/
const duration = /\b(?:\d+(?:-\d+)?\s*(?:seconds?|minutes?|mins?|hours?|hrs?|h)|overnight)\b/
const cook = /\b(?:cook(?:ing)?|braise|roast|fry)\b/
const cookingOutcome = /\b(?:until|through|tender|golden|crisp|done)\b/
const slowSetting = /\b(?:high|low)(?! pressure)\s+(?:for|until|overnight|\d)/
const trailingSlowSetting = /\bon (?:the )?(?:high|low)(?: setting)?[.!?)]?$/
const slowSettingCommand = /\b(?:set|switch|turn)(?: (?:it|(?:a |the |your )?(?:slow[ -]cooker|crock[ -]?pot)))? (?:to|on) (?:the )?(?:high|low)(?![\w-]| pressure)\b(?: heat| setting)?/
const slowDestination = /\b(?:in(?:to)?|to|inside) (?:[\w-]+ ){0,6}(?:slow[ -]cooker|crock[ -]?pot)\b/
const loadSlowCooker = /\b(?:add|combine|layer|load|place|pour|put|return|set|transfer)\b/
const greaseAndLoad = /\b(?:grease|oil|spray)\b.*\band (?:add|load|place|pour|put)\b/
const sameVesselPrep = /^(?:then )?(?:add|mix|season|stir|pour in)\b/
const topLoadedIngredients = /^(?:then )?(?:arrange|distribute|lay|layer|place|pour|push|spoon)\b.*\b(?:over|around|on top|atop|below the surface)\b/
const combineBeforeAdding = /^(?:mix|whisk|combine)\b/
const pressureSetting = /\b(?:(?:high|low) pressure|under pressure)\b/
const pressureCook = /\bpressure[ -]cook\b(?!\s+(?:setting|mode|button))/
const saute = /\bsaut[eé](?:ed|ing|d)?(?!\p{L})/u
const airFry = /\bair[ -]fry\b/
const grillAction = /(?:^|\b(?:and|then|to grill,)\s+)grill\s+(?:the\b|it\b|them\b|each\b|for\b|until\b|over\b|on\b|[a-z]+\s+(?:for|until|over|directly)\b)/
const grillSetup = /^(?:preheat|heat|prepare|set up|light)\b/
const skewerPreparation = /^(?:thread|skewer)\b/
const grillingBranch = /^if grilling,\s*(?:cover and |then )?cook\b/
const optionalSide = /\b(?:optional side|serve (?:it )?with an optional)\b/
const optionalSideHeading = /^(?:for the )?optional side:?$/
const incidental = /\b(?:reheat(?:ing)?|keep warm|already (?:cooked|grilled)|pre[ -]?cooked|store[ -]bought|can be adapted|could (?:be|try)|might (?:be|work)|do not (?:use|cook|grill|air[ -]fry)|without (?:an?|the) (?:air fryer|instant pot|pressure cooker|slow cooker|crockpot|grill))\b/
const otherVessel = /\b(?:in (?:an?|the) (?:large |small |hot )?(?:skillet|saucepan|oven)|on the (?:stove|stovetop))\b/
const alternateVessel = /\b(?:in(?:to)?|to|on|using) (?:an? |the |your )?(?:oven|instant[ -]?pot|pressure[ -]cooker|air[ -]?fryer)\b/
const prepVessel = /\b(?:in(?:to)?|to|on|using) (?:an? |the )?(?:[\w-]+ ){0,4}(?:dutch oven|skillet|saucepan|bowl(?! of (?:a |the |your )?(?:slow[ -]cooker|crock[ -]?pot)\b)|baking sheet|stove(?:top)?)\b/
const separatePreparation = /\b(?:separately|meanwhile|set aside|empty (?:slow[ -]cooker|crock[ -]?pot))\b|^(?:bake|broil|air[ -]fry|pressure[ -]cook|serve)\b/
const removeFromCooker = /\b(?:lift|remove|take)\b[^,]*?\bout\b|\b(?:lift|remove|take|transfer)\b[^,]*?\bfrom (?:the |your )?(?:slow[ -]cooker|crock[ -]?pot|pot)\b/

/** Detect an actionable cooking step and keep the first source step for each method. */
export function suggestCookingMethods(instructions: readonly string[]): CookingMethodSuggestion[] {
  const firstStep = new Map<CookingMethod, number>()
  const applianceStep = new Map<CookingMethod, number>()
  let grillPanStep = -Infinity
  let preparedGrillBranch = false
  let optionalSideHeadingStep = -Infinity
  let slowCooker: { step: number; setting: boolean } | undefined
  const record = (method: CookingMethod, index: number) => {
    if (!firstStep.has(method)) firstStep.set(method, index)
  }
  for (const [index, instruction] of instructions.entries()) {
    const clauses = instruction.normalize('NFKC').toLowerCase()
      .replace(/[‐‑‒–—]/g, '-').split(/(?<=[.!?])\s+|[;\n]+/)
      .map(clause => clause.trim().replace(/^\d+\.\s*/, '')).filter(Boolean)
    let preparingSide = index - optionalSideHeadingStep === 1
    for (const [clauseIndex, clause] of clauses.entries()) {
      if (incidental.test(clause)) {
        slowCooker = undefined
        preparedGrillBranch = false
        continue
      }
      const grillClause = clause.replace(grillPan, '')
      const hasGrillPan = grillClause !== clause
      const pressure = pressureAppliance.test(clause)
      const slow = slowAppliance.test(clause)
      const air = airAppliance.test(clause)
      if (optionalSideHeading.test(clause)) optionalSideHeadingStep = index
      preparingSide ||= optionalSide.test(clause)
      const explicitGrill = actualGrill.test(grillClause) && !/\b(?:bbq|barbecue) sauce\b/.test(grillClause)
      if (hasGrillPan && !explicitGrill) grillPanStep = index
      const grill = explicitGrill || grillAppliance.test(grillClause) && !hasGrillPan && index - grillPanStep > 1
      if (pressure) applianceStep.set('pressure_cooker', index)
      if (air) applianceStep.set('air_fryer', index)
      if (grill && !preparingSide) applianceStep.set('grill', index)

      const hasCook = cook.test(clause)
      const hasDuration = duration.test(clause)
      const hasOutcome = hasDuration || cookingOutcome.test(clause)
      const isOtherVessel = otherVessel.test(clause)
      const recentlyUsed = (method: CookingMethod) => index - (applianceStep.get(method) ?? -Infinity) <= 1
      const startsCooking = /^(?:cover and |then )?(?:cook|roast|fry)\b/.test(clause)
      const hasSlowSetting = slowSetting.test(clause) || trailingSlowSetting.test(clause)

      if (pressureCook.test(clause) && (hasOutcome || /\bpressure[ -]cook (?:the|it|them)\b/.test(clause)) ||
          pressureSetting.test(clause) && (hasCook || hasDuration && /\b(?:set|select|manual)\b/.test(clause)) ||
          pressure && hasCook && hasDuration && !isOtherVessel && !hasSlowSetting && !slow && !saute.test(clause) ||
          recentlyUsed('pressure_cooker') && hasDuration && /\b(?:poultry\/manual|manual mode|pressure cook\/manual)\b/.test(clause)) {
        record('pressure_cooker', index)
      }
      const loadsSlowCooker = slow && (slowDestination.test(clause) && loadSlowCooker.test(clause) || greaseAndLoad.test(clause))
      // A parenthetical alternative can name a different vessel from the main instruction.
      const primaryClause = clause.split(/\s+\(or\b/, 1)[0]
      const leavesSlowCooker = otherVessel.test(primaryClause) || alternateVessel.test(primaryClause) ||
        prepVessel.test(primaryClause) || separatePreparation.test(primaryClause) || removeFromCooker.test(primaryClause)
      // Refresh a loaded vessel only when the next clause still prepares or cooks those ingredients.
      if (leavesSlowCooker || preparingSide || slowCooker && index - slowCooker.step > 1) slowCooker = undefined
      const settingCommand = slow || slowCooker ? slowSettingCommand.exec(clause) : null
      const cooksInSlowCooker = hasCook && hasOutcome && (
        slow && slowDestination.test(clause) && !pressureSetting.test(clause) ||
        slowCooker !== undefined && (hasSlowSetting || slowCooker.setting && startsCooking && hasDuration)
      )
      const settingDuration = settingCommand && clause.slice(settingCommand.index + settingCommand[0].length).match(/^\s+for\b(.*)/)
      const timesLoadedCooker = (loadsSlowCooker || slowCooker !== undefined) && settingDuration && duration.test(settingDuration[1])
      const continuesPreparation = sameVesselPrep.test(clause) || topLoadedIngredients.test(clause) ||
        combineBeforeAdding.test(clause) && topLoadedIngredients.test(clauses[clauseIndex + 1] ?? '')
      if (!preparingSide && !leavesSlowCooker && (cooksInSlowCooker || timesLoadedCooker)) {
        record('slow_cooker', index)
        slowCooker = undefined
      } else if (!preparingSide && (loadsSlowCooker && !leavesSlowCooker || slowCooker && (settingCommand || continuesPreparation))) {
        slowCooker = { step: index, setting: settingCommand !== null || slowCooker?.setting === true }
      } else {
        slowCooker = undefined
      }
      if (airFry.test(clause) && (hasOutcome || /\bair[ -]fry (?:the|it|them)\b/.test(clause)) ||
          (air || recentlyUsed('air_fryer') && startsCooking) && hasCook && hasOutcome && !isOtherVessel) {
        record('air_fryer', index)
      }
      const cooksOnGrill = grill && grillAction.test(grillClause) ||
        (grill || recentlyUsed('grill') && startsCooking) && cook.test(grillClause) && hasOutcome && !isOtherVessel
      const cooksOnGrillBranch = preparedGrillBranch && grillingBranch.test(clause) && hasDuration && !hasGrillPan &&
        !isOtherVessel && !alternateVessel.test(clause) && !prepVessel.test(clause)
      if (!preparingSide && (cooksOnGrill || cooksOnGrillBranch)) {
        record('grill', index)
      }
      preparedGrillBranch = !preparingSide && (
        grill && grillSetup.test(grillClause) || preparedGrillBranch && skewerPreparation.test(clause)
      )
    }
  }
  return COOKING_METHODS.flatMap(method => {
    const stepIndex = firstStep.get(method)
    return stepIndex === undefined ? [] : [{ method, stepIndex }]
  })
}

const normalizeInstruction = (text: string) => text.normalize('NFKC').trim().replace(/\s+/g, ' ')

export function sameCookingMethodInstructions(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length &&
    left.every((step, index) => normalizeInstruction(step) === normalizeInstruction(right[index]))
}

export function resolveCookingMethods(
  recipe: Pick<Recipe, 'content' | 'cookingMethods'>,
  overrides?: Pick<NonNullable<RecipeMeta['overrides']>, 'content' | 'cookingMethods'>,
): CookingMethod[] | undefined {
  const manual = readCookingMethods(overrides?.cookingMethods)
  if (manual !== undefined) return manual
  const shared = readCookingMethods(recipe.cookingMethods)
  if (!overrides?.content || overrides.content === recipe.content) return shared
  const effective = parseRecipeContent(overrides.content).instructions
  if (sameCookingMethodInstructions(effective, parseRecipeContent(recipe.content).instructions)) return shared
  const suggestions = suggestCookingMethods(effective)
  return suggestions.length ? suggestions.map(({ method }) => method) : undefined
}

export function matchesCookingMethods(
  methods: readonly CookingMethod[] | undefined,
  selected: readonly CookingMethod[],
): boolean {
  return selected.length === 0 || selected.some(method => methods?.includes(method))
}

/** Counts use the same candidates that passed every other active facet. */
export function facetCookingMethods(
  candidates: readonly Recipe[],
  metas: Readonly<Record<string, RecipeMeta>>,
  selected: readonly CookingMethod[],
): { recipes: Recipe[]; counts: Partial<Record<CookingMethod, number>> } {
  const counts: Partial<Record<CookingMethod, number>> = {}
  const recipes = candidates.filter(recipe => {
    const methods = resolveCookingMethods(recipe, metas[recipe.id]?.overrides)
    for (const method of methods ?? []) counts[method] = (counts[method] ?? 0) + 1
    return matchesCookingMethods(methods, selected)
  })
  return { recipes, counts }
}
