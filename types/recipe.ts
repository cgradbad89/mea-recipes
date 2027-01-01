import type { RecipeCategory } from '@/lib/recipeCategories'
import type { RecipeCookingMethods, RecipeCookingMethodOverride } from '@/lib/cookingMethods'

export type CookingMappingConfidence = 'high'

export type CookingMappingProvenance = 'deterministic' | 'ai'

export type CookingIngredientUsageKind = 'all' | 'partial' | 'remaining'

export interface CookingIngredientUsage {
  kind: CookingIngredientUsageKind
  quantityText?: string
}

export interface CookingStepIngredientReference {
  ingredientIndex: number
  confidence: CookingMappingConfidence
  provenance: CookingMappingProvenance
  usage?: CookingIngredientUsage
}

export interface CookingPreparedComponentReference {
  label: string
  confidence: 'high'
  provenance: 'ai'
}

export interface CookingStepMapping {
  instructionIndex: number
  ingredients: CookingStepIngredientReference[]
  preparedComponents?: CookingPreparedComponentReference[]
  unresolvedReason?: 'ambiguous' | 'implicit-reference' | 'prepared-component' | 'no-ingredient-use' | 'non-actionable'
}

export interface CookingStepIngredientMap {
  schemaVersion: 1
  parserVersion: string
  engineVersion: string
  sourceHash: string
  steps: CookingStepMapping[]
}

export interface CookingStepMapApiResponse {
  mapping: CookingStepIngredientMap
  ai: {
    attempted: boolean
    status: 'not_needed' | 'completed' | 'failed'
    resolvedIngredientReferences: number
    resolvedPreparedComponents: number
  }
}

export interface Recipe extends RecipeCookingMethods {
  id: string
  recipeID: string
  title: string
  content: string
  cookNotes?: string
  // Production Firestore still contains legacy category strings. Keep the read
  // model tolerant; canonical runtime values and shared writes use RecipeCategory.
  category: string
  cuisine: string
  imageURL: string
  sourceURL: string
  sourceFile: string
  labels: string
  hasImage: string
  created: string
  modified: string
  addedBy?: string  // uid of user who added this recipe via web
  prepTime?: string
  cookTime?: string
  cookingStepIngredientMap?: CookingStepIngredientMap
  servings?: number          // recipe-level servings, if stored top-level on the doc
  // Explicit main/side default for meal planning (Batch 5.1). Lives on the SHARED
  // recipe doc (main/side is a property of the dish). When unset, the plan falls
  // back to category-derived role. Add-time precedence: per-week entry override >
  // defaultRole > category-derived. Editing it never rewrites existing plan entries.
  defaultRole?: 'main' | 'side'
}

export interface RecipeOverrides extends RecipeCookingMethodOverride {
  title?: string
  cuisine?: string
  // Legacy personal overrides remain in Firestore until the later migration.
  category?: string
  content?: string
}

export type Category = RecipeCategory
