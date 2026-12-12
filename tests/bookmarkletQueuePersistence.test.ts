// Real browser-SDK persistence in a synthetic, localhost-only project. Allow-all
// emulator results prove merge behavior, not production security-rule access.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { startFirestoreEmulator } from './helpers/firestoreEmulator'
import { initializeApp, deleteApp, type FirebaseApp } from 'firebase/app'
import {
  connectFirestoreEmulator, doc, getDocFromServer, getFirestore,
  setDoc, terminate, Timestamp, type Firestore,
} from 'firebase/firestore'
const sdk = vi.hoisted(() => ({ db: undefined as Firestore | undefined }))
vi.mock('@/lib/firebase', () => ({ get db() { return sdk.db } }))
import { addToQueue, getQueue, updateQueueItem, publishQueuedRecipe, buildRecipeContent } from '@/lib/queue'
import { getRecipeById } from '@/lib/recipes'
import { saveRecipeMeta } from '@/lib/userdata'
import { parseRecipeContent } from '@/lib/recipeContent'
import { nachosQueue, syntheticCookNotes } from './helpers/bookmarkletFixture'

const projectID = 'demo-mea-bookmarklet-persistence'
let app: FirebaseApp | undefined
let emulator: Awaited<ReturnType<typeof startFirestoreEmulator>> | undefined

beforeAll(async () => {
  emulator = await startFirestoreEmulator(projectID)
  const { port } = emulator
  app = initializeApp({ projectId: projectID }, `bookmarklet-${randomUUID()}`)
  sdk.db = getFirestore(app)
  // Must precede every read/write; the production firebase module is never loaded.
  connectFirestoreEmulator(sdk.db, '127.0.0.1', port)
  expect(sdk.db.app.options.projectId).toBe(projectID)
}, 45_000)

afterAll(async () => {
  try {
    if (sdk.db) await terminate(sdk.db)
    if (app) await deleteApp(app)
  } finally {
    await emulator?.stop()
  }
}, 15_000)

it.each([
  ['no notes', undefined],
  ['edited notes', `${syntheticCookNotes}\n\nTaste before serving.`],
  ['cleared notes', ''],
] as const)('persists and reads all 13/7 rows and %s using the isolated Firestore SDK', async (label, cookNotes) => {
  const uid = `synthetic-${randomUUID()}`
  const { status: _status, ...capture } = nachosQueue
  const id = await addToQueue(uid, {
    ...capture, title: `${capture.title} (${label})`, ...(cookNotes !== undefined ? { cookNotes: syntheticCookNotes } : {}),
  })
  const before = await getQueue(uid)
  expect(before).toHaveLength(1)
  expect(before[0].createdAt).toBeInstanceOf(Timestamp)
  expect(before[0].ingredients).toEqual(nachosQueue.ingredients)
  expect(before[0].instructions).toEqual(nachosQueue.instructions)
  expect(before[0].cookNotes).toBe(cookNotes !== undefined ? syntheticCookNotes : undefined)
  await updateQueueItem(uid, id, { ingredients: nachosQueue.ingredients, instructions: nachosQueue.instructions })
  if (cookNotes !== undefined) {
    expect((await getQueue(uid))[0].cookNotes).toBe(syntheticCookNotes)
    await updateQueueItem(uid, id, { cookNotes })
  }
  const reviewed = (await getQueue(uid))[0]
  const content = buildRecipeContent(reviewed)
  const publication = await publishQueuedRecipe(uid, id, {
    title: reviewed.title, recipeID: '', content, category: 'Snacks', cuisine: 'mexican',
    ...(reviewed.cookNotes !== undefined ? { cookNotes: reviewed.cookNotes } : {}),
    imageURL: nachosQueue.imageURL, sourceURL: nachosQueue.sourceURL, sourceFile: '', labels: 'Recipes', hasImage: 'true', created: '', modified: '',
  }, uid)
  const stored = (await getDocFromServer(doc(sdk.db!, 'recipes', publication.recipeId))).data()!
  expect(stored.content).toBe(content)
  const loaded = await getRecipeById(publication.recipeId)
  if (cookNotes === undefined) {
    expect(stored).not.toHaveProperty('cookNotes')
    expect(loaded).not.toHaveProperty('cookNotes')
  } else {
    expect(stored.cookNotes).toBe(cookNotes)
    expect(loaded?.cookNotes).toBe(cookNotes)
  }
  expect(content).not.toContain(syntheticCookNotes)
  const parsed = parseRecipeContent(loaded!.content)
  expect(parsed.ingredients).toEqual(nachosQueue.ingredients)
  expect(parsed.instructions).toEqual(nachosQueue.instructions)
  expect(parsed.ingredients).toHaveLength(13)
  expect(parsed.instructions).toHaveLength(7)
  expect(parsed.ingredients.at(-1)).toBe('scallions')
  expect(parsed.instructions.at(-1)).toContain('Garnish with avocado, queso fresco and scallions')
  expect((await getQueue(uid))[0].status).toBe('published')
}, 15_000)

it('round-trips confirmed methods and current evidence through queue, publication, and recipe reader', async () => {
  const uid = `synthetic-${randomUUID()}`
  const { status: draftStatus, ...capture } = nachosQueue
  const instructions = ['Pressure cook the black beans for 20 minutes.']
  const id = await addToQueue(uid, { ...capture, title: 'Synthetic Spiced Beans', instructions, cookingMethods: [] })
  expect((await getQueue(uid))[0]).toMatchObject({
    status: draftStatus, cookingMethods: [], suggestedCookingMethods: [{ method: 'pressure_cooker', stepIndex: 0 }],
  })
  await updateQueueItem(uid, id, { instructions: ['Grill the peppers until charred.'], cookingMethods: ['grill'] })
  await updateQueueItem(uid, id, { description: 'Metadata-only patch' })
  const reviewed = (await getQueue(uid))[0]
  expect(reviewed).toMatchObject({ cookingMethods: ['grill'], suggestedCookingMethods: [{ method: 'grill', stepIndex: 0 }] })
  const payload = {
    title: reviewed.title, recipeID: '', content: buildRecipeContent(reviewed), category: 'Sides' as const,
    cuisine: reviewed.cuisine, imageURL: reviewed.imageURL, sourceURL: reviewed.sourceURL,
    sourceFile: '', labels: 'Crockpot,Recipes', hasImage: 'true', created: '', modified: '',
    cookingMethods: reviewed.cookingMethods, suggestedCookingMethods: reviewed.suggestedCookingMethods,
  }
  const { recipeId } = await publishQueuedRecipe(uid, id, payload, uid)
  const stored = (await getDocFromServer(doc(sdk.db!, 'recipes', recipeId))).data()
  expect(stored).toMatchObject({ cookingMethods: ['grill'], labels: 'Crockpot,Recipes' })
  expect(stored).not.toHaveProperty('suggestedCookingMethods')
  expect(await getRecipeById(recipeId)).toMatchObject({ cookingMethods: ['grill'], labels: 'Crockpot,Recipes' })
  expect((await getQueue(uid))[0]).toMatchObject({ status: 'published', publishedRecipeId: recipeId })
}, 15_000)

it('does not expose malformed stored methods as an explicit empty set', async () => {
  const id = 'old-method-recipe'
  await setDoc(doc(sdk.db!, 'recipes', id), { title: 'Old Recipe', cookingMethods: ['grill', 'stove'], labels: 'Insta,Recipes' })
  expect(await getRecipeById(id)).toMatchObject({ labels: 'Insta,Recipes' })
  expect(await getRecipeById(id)).not.toHaveProperty('cookingMethods')
}, 15_000)

describe('cooking method authorization using isolated representative rules', () => {
  const ruleProject = 'demo-mea-cooking-method-rules'
  const owner = 'synthetic-owner'
  const adminEmail = 'verified-admin@example.test'
  const clients: Array<{ app: FirebaseApp; db: Firestore }> = []
  let rulesEmulator: Awaited<ReturnType<typeof startFirestoreEmulator>> | undefined
  let originalDb: Firestore | undefined

  function actor(uid: string, email?: string, emailVerified = false) {
    const client = initializeApp({ projectId: ruleProject }, `rule-${randomUUID()}`)
    const firestore = getFirestore(client)
    connectFirestoreEmulator(firestore, '127.0.0.1', rulesEmulator!.port, {
      mockUserToken: { sub: uid, email: email ?? 'regular@example.test', email_verified: emailVerified },
    })
    clients.push({ app: client, db: firestore })
    return firestore
  }

  beforeAll(async () => {
    originalDb = sdk.db
    rulesEmulator = await startFirestoreEmulator(ruleProject, `
      rules_version = '2';
      service cloud.firestore {
        match /databases/{database}/documents {
          function owner(uid) { return request.auth != null && request.auth.uid == uid; }
          match /users/{uid}/recipeQueue/{id} { allow read, write: if owner(uid); }
          match /users/{uid}/recipes/root/meta/{id} { allow read, write: if owner(uid); }
          match /recipes/{id} {
            allow read: if true;
            allow write: if request.auth != null && request.auth.token.email == "${adminEmail}"
              && request.auth.token.email_verified == true;
          }
        }
      }
    `)
  }, 45_000)

  afterAll(async () => {
    sdk.db = originalDb
    try {
      await Promise.all(clients.map(async ({ app: client, db }) => { await terminate(db); await deleteApp(client) }))
    } finally { await rulesEmulator?.stop() }
  }, 15_000)

  it('denies another user queue reads and writes under representative ownership rules', async () => {
    sdk.db = actor(owner)
    const { status: _status, ...draft } = manualRecipeFixture
    const id = await addToQueue(owner, { ...draft, title: 'Synthetic Private Manual Draft' })
    sdk.db = actor('different-user')
    await expect(getQueue(owner)).rejects.toMatchObject({ code: 'permission-denied' })
    await expect(updateQueueItem(owner, id, { title: 'Unauthorized' })).rejects.toMatchObject({ code: 'permission-denied' })
    await expect(addToQueue(owner, draft)).rejects.toMatchObject({ code: 'permission-denied' })
  }, 15_000)

  it('allows owner method overrides and rejects a cross-UID patch', async () => {
    sdk.db = actor(owner)
    await saveRecipeMeta(owner, 'fixture', { overrides: { cookingMethods: [] } })
    const snapshot = await getDocFromServer(doc(sdk.db, 'users', owner, 'recipes', 'root', 'meta', 'fixture'))
    expect(snapshot.data()?.overrides.cookingMethods).toEqual([])
    sdk.db = actor('different-user')
    await expect(saveRecipeMeta(owner, 'fixture', { overrides: { cookingMethods: ['grill'] } }))
      .rejects.toMatchObject({ code: 'permission-denied' })
  })

  it('deletes captured comments from a pending draft without removing the recipe', async () => {
    const { removeQueuedComments } = await import('@/lib/queue')
    sdk.db = actor(owner)
    const { status: _status, ...draft } = manualRecipeFixture
    const id = await addToQueue(owner, { ...draft, topComments: ['Private tip'] })
    await removeQueuedComments(owner, id)
    const item = (await getQueue(owner)).find(row => row.id === id)
    expect(item?.title).toBe(draft.title)
    expect(item).not.toHaveProperty('topComments')
  })

  it('permits owner queue staging but restricts atomic shared publication to the verified administrator', async () => {
    sdk.db = actor(owner, adminEmail)
    const { status, ...draft } = nachosQueue
    const title = 'Synthetic Authorized Beans'
    const topComments = ['Synthetic preparation tip']
    const id = await addToQueue(owner, { ...draft, title, topComments, cookingMethods: ['pressure_cooker'] })
    expect((await getQueue(owner))[0]).toMatchObject({ status, cookingMethods: ['pressure_cooker'] })
    const payload = {
      recipeID: '', title, content: 'Synthetic instructions', category: 'Sides' as const, cuisine: '', imageURL: '',
      sourceURL: '', sourceFile: '', labels: 'Recipes', hasImage: 'false', created: '', modified: '',
      cookingMethods: ['pressure_cooker'] as ['pressure_cooker'],
    }
    await expect(publishQueuedRecipe(owner, id, payload, owner)).rejects.toMatchObject({ code: 'permission-denied' })
    expect((await getQueue(owner))[0].status).toBe('pending')
    sdk.db = actor(owner, adminEmail, true)
    const publication = await publishQueuedRecipe(owner, id, payload, owner)
    expect((await getQueue(owner))[0].status).toBe('published')
    expect((await getRecipeById(publication.recipeId))?.cookingMethods).toEqual(['pressure_cooker'])
    expect((await getDocFromServer(doc(sdk.db!, 'recipes', publication.recipeId))).data()).not.toHaveProperty('topComments')
    const privatePath = ['users', owner, 'recipes', 'root', 'meta', publication.recipeId] as const
    expect((await getDocFromServer(doc(sdk.db!, ...privatePath))).data()?.topComments).toEqual(topComments)
    expect((await getQueue(owner)).find(row => row.id === id)).not.toHaveProperty('topComments')
    sdk.db = actor('different-user')
    await expect(getDocFromServer(doc(sdk.db, ...privatePath))).rejects.toMatchObject({ code: 'permission-denied' })
    sdk.db = actor(owner, adminEmail, true)
    const { removeQueuedComments } = await import('@/lib/queue')
    await removeQueuedComments(owner, id)
    expect((await getDocFromServer(doc(sdk.db, ...privatePath))).data()).not.toHaveProperty('topComments')
  }, 15_000)
})

import { manualRecipeFixture } from './helpers/manualRecipeFixture'
import { numericServings } from '@/lib/recipeDraftValidation'
it('round-trips an original manual cookbook fixture through actual queue, atomic publication, reader and retry', async () => {
  sdk.db = getFirestore(app!)
  const uid = `manual-${randomUUID()}`
  const { status: _status, ...draft } = manualRecipeFixture
  const id = await addToQueue(uid, draft)
  const reviewed = (await getQueue(uid))[0]
  expect(reviewed.createdAt).toBeInstanceOf(Timestamp)
  expect(reviewed.status).toBe('pending')
  expect(reviewed).not.toHaveProperty('sourceNutrition')
  const write = { recipeID: '', title: reviewed.title, content: buildRecipeContent(reviewed), category: 'Beef & Pork' as const, cuisine: reviewed.cuisine, imageURL: '', sourceURL: reviewed.sourceURL, sourceFile: '', labels: 'Recipes', hasImage: 'false', created: '', modified: '', servings: numericServings(reviewed.servings), cookingMethods: reviewed.cookingMethods }
  const first = await publishQueuedRecipe(uid, id, write, uid)
  expect(first.created).toBe(true)
  const loaded = await getRecipeById(first.recipeId)
  expect(loaded!.servings).toBe(4)
  expect(loaded!.cookingMethods).toEqual(['pressure_cooker', 'slow_cooker'])
  expect(loaded!.prepTime).toBeUndefined(); expect(loaded!.cookTime).toBeUndefined()
  const parsed = parseRecipeContent(loaded!.content)
  expect(parsed.ingredients).toEqual(manualRecipeFixture.ingredients)
  expect(parsed.instructions).toEqual(manualRecipeFixture.instructions)
  expect(parsed.description).toBe(manualRecipeFixture.description)
  expect(loaded!.sourceURL).toBe(manualRecipeFixture.sourceURL)
  expect(loaded).not.toHaveProperty('cookNotes')
  expect(await publishQueuedRecipe(uid, id, write, uid)).toEqual({ recipeId: first.recipeId, created: false })
  const collision = await addToQueue(uid, draft)
  await expect(publishQueuedRecipe(uid, collision, write, uid)).rejects.toMatchObject({ code: 'recipe-already-exists' })
  expect((await getRecipeById(first.recipeId))!.content).toBe(write.content)
  expect((await getQueue(uid)).find(row => row.id === collision)!.status).toBe('pending')
}, 15_000)
