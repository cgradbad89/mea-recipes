import type { QueuedRecipe } from '@/lib/queue'

// Original synthetic cookbook-style fixture; no publisher text or nutrition.
export const manualRecipeFixture: QueuedRecipe = {
  title: 'Orchard Paprika Pressure Braise', cuisine: 'american', category: 'Beef & Pork',
  servings: '4', prepTime: '', cookTime: '', imageURL: '',
  sourceURL: 'https://recipes.example/orchard-braise',
  description: 'Recipe credit: Jo Lane, Orchard Notebook, page 18. Reported total: 75 minutes; prep/cook breakdown unavailable.',
  ingredients: ['2 lb pork shoulder cubes', '1 tbsp olive oil', '1 onion, sliced', '3 cloves garlic, minced', '1 apple, diced', '1 cup chicken broth', '2 tbsp apple cider vinegar', '1 tbsp tomato paste', '2 tsp smoked paprika', '1 tsp ground cumin', '1 tsp kosher salt', '½ tsp black pepper', '2 tbsp chopped parsley'],
  instructions: [
    'Toss the pork shoulder cubes with the paprika, cumin, salt and black pepper.',
    'Heat the olive oil in a pressure cooker on sauté. Brown the pork, then transfer it to a plate.',
    'Add the onion, garlic and apple to the cooker and stir until softened.',
    'Stir in the tomato paste, broth and apple cider vinegar, scraping the bottom. Return the pork to the cooker.',
    'Seal the pressure cooker and pressure cook on high for 35 minutes. Let pressure release naturally for 15 minutes.',
    'Transfer the pork to a tray and broil for 3 minutes to brown the edges. Scatter the parsley over the pork and serve with the sauce.',
    'Alternative slow cooker: Add the browned pork and softened vegetables with the broth mixture to a slow cooker. Cover and cook on low for 6 hours, then finish under the broiler and garnish as above.',
  ],
  cookingMethods: ['pressure_cooker', 'slow_cooker'], status: 'pending',
}
