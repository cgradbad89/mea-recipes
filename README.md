# MEA Recipes — Web App

A Next.js web app for your personal recipe collection, powered by Firebase Firestore and Vercel AI Gateway.

## Tech Stack

- **Next.js 16** (App Router) + **React 19**
- **Firebase** (Firestore + Google Auth)
- **Vercel AI Gateway** + **Vercel AI SDK** (`openai/gpt-5.6-luna`)
- **Tailwind CSS**
- **TypeScript**
- **Vercel** (deployment)

## Features

- Browse & search your full recipe collection
- Filter by cuisine and category
- Full recipe detail with ingredients + instructions
- Favorites (synced via Firestore when signed in)
- Weekly meal planner
- Grocery list with deterministic store-category grouping
- Add recipes via URL (auto-parses structured recipe sites) or paste
- AI recipe generation, recommendations, meal-plan suggestions, grocery cleanup, and cooking assistant
- Notes + ratings per recipe
- Mobile responsive

## Firebase Collections Used

MEA Recipes web is the supported client for this data. The former iOS client is deprecated:

- `recipes/{id}` — shared recipe catalog
- `users/{uid}/recipes/root/favorites/{recipeID}` — favorites
- `users/{uid}/recipes/root/meta/{recipeID}` — notes + ratings
- `users/{uid}/pantry/root/weekPlans/{weekID}` — meal plans
- `users/{uid}/pantry/root/groceryItems/{id}` — grocery list

## Setup

This project is pinned to Node.js 24.x and npm 11.19.0. Use the committed
`.nvmrc` (for example, `nvm use`) before installing dependencies. The Node
range is intentionally limited to the 24.x major so installs and Vercel builds
do not silently move to a future Node major.

Run the build/test/typecheck/lint gates under this Node 24 runtime. Firestore
integration tests require the existing Firebase CLI and Java installation; they
allocate their own localhost suite ports and clean up temporary processes/logs.
No emulator needs to be started manually. Node 26 is not the verification runtime:
its native storage global can shadow jsdom's browser storage in Vitest 4.

### 1. Clone and install

```bash
git clone <your-repo>
cd mea-recipes
npm install
```

### 2. Firebase setup

The Firebase config is already embedded in `lib/firebase.ts`.

You need to add your web domain to Firebase Auth authorized domains:
1. Go to [Firebase Console](https://console.firebase.google.com/project/malignant-metro/authentication/settings)
2. Under **Authorized domains**, add your Vercel domain (e.g. `mea-recipes.vercel.app`)

### 3. Firestore security rules

Make sure your Firestore rules allow web reads. In Firebase Console → Firestore → Rules:

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    // Recipes catalog — public read
    match /recipes/{recipeId} {
      allow read: if true;
      allow write: if request.auth != null;
    }

    // User data — owner only
    match /users/{userId}/{document=**} {
      allow read, write: if request.auth != null && request.auth.uid == userId;
    }
  }
}
```

### 4. Run locally

Copy `.env.example` to `.env.local` and configure the server credentials needed by
the features you use. AI features require `AI_GATEWAY_API_KEY` outside Vercel OIDC. Firebase Admin API routes require
`FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, and `FIREBASE_PRIVATE_KEY`.

**Option A: Run against Production** (Default)
```bash
npm run dev
```

**Option B: Run against Local Firebase Emulators**
To avoid affecting production data during local development, you can start the Firebase emulator suite alongside Next.js:

```bash
npm run dev:emulator
```
This uses the `NEXT_PUBLIC_USE_FIRESTORE_EMULATOR=true` environment flag to tell the app to connect to `127.0.0.1:8080` (Firestore) and `127.0.0.1:9099` (Auth).

> **Note:** The emulator starts **empty** by default (no recipes, no user data). To test with realistic data, you must manually export from production and import into the emulator. You can export production data using `firebase emulators:export ./emulator-data` (requires Firebase CLI logged into the production project).

> **Vercel Warning:** Never set `NEXT_PUBLIC_USE_FIRESTORE_EMULATOR=true` in Vercel production environments, otherwise the live app will attempt to connect to localhost emulators and fail.

> **🚨 DEPLOYMENT DANGER:** `firebase.json` in this repo must **never** have a `"firestore"` key added to it (which would define rules/indexes deploy targets). Firestore security rules and indexes for the `malignant-metro` project are shared across multiple apps and are managed exclusively via a manual paste into the Firebase Console. Running `firebase deploy` (unscoped, or with `--only firestore`) from this repo could overwrite and clobber rules/indexes relied on by other apps.

Open [http://localhost:3000](http://localhost:3000)

## Deploy to Vercel

### Option A — Vercel CLI


```bash
npm install -g vercel
vercel
```

### Option B — GitHub + Vercel dashboard

1. Push this folder to a GitHub repo
2. Go to [vercel.com](https://vercel.com) → New Project
3. Import your repo
4. Configure the environment variables documented in `.env.example`, then deploy

### After deploying

Add your Vercel URL to Firebase Auth authorized domains:
- Firebase Console → Authentication → Settings → Authorized domains
- Add: `your-app.vercel.app`

## Project Structure

```
app/
  recipes/          # Recipe library + detail
    [id]/           # Recipe detail page
  plan/             # Weekly meal planner
  grocery/          # Grocery list
  favorites/        # Saved recipes
  api/
    fetch-recipe/   # Firebase-authenticated server-side URL fetcher
components/
  Navigation.tsx    # Sidebar + mobile nav
  RecipeCard.tsx    # Recipe grid card
  RecipeFilters.tsx # Search + filter bar
  AddRecipeModal.tsx # Add recipe flow
  AuthButton.tsx    # Google sign in/out
lib/
  ai.ts             # Server-only Vercel AI SDK helpers
  aiConfig.ts       # Gateway model, versioning, cache identity, provenance
  firebase.ts       # Firebase init
  AuthContext.tsx   # Auth provider
  recipes.ts        # Firestore recipe queries
  userdata.ts       # User Firestore operations
hooks/
  useFavorites.ts   # Favorites state
types/
  recipe.ts         # TypeScript types
```

## AI architecture

All repository-owned model invocation goes through the server-only helpers in
`lib/ai.ts`; provider/model identity is owned by `lib/aiConfig.ts`. Language and
structured output use `openai/gpt-5.6-luna` through Vercel AI Gateway. The offline/manual
`scripts/generate-photos.js` tooling uses `generateAIImage` with `openai/gpt-image-2`
through the same Gateway boundary. Image generation is not a production browser-app
feature; the script remains unrun and blocked until the owner explicitly provisions
Firebase Storage.

Structured routes use AI SDK schema outputs, model-dependent client caches include
the language provider/model/version identity. Images have separate `recipe-photo-v1`
provenance and no cache contract. Image calls default to the finite admin-batch deadline,
at most one provider retry, one 1024×1024 image, and centralized safe usage logging.
There is no direct-provider fallback or direct OpenAI/Anthropic/Gemini client.
`tests/aiBoundaryCoverage.test.ts` scans repository runtime source to prevent routes,
helpers, and scripts from invoking providers independently; the separate eight-route
`tests/aiAbuseCoverage.test.ts` inventory protects authentication and limiter propagation.
