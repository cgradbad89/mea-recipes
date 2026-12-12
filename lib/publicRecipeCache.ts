import { deleteApp, initializeApp } from 'firebase/app'
import { clearIndexedDbPersistence, collection, getDocs, initializeFirestore, persistentLocalCache, persistentMultipleTabManager, terminate } from 'firebase/firestore'
import { db } from './firebase'

// Only the public catalog uses this unauthenticated instance. Owner-scoped
// documents and pending writes never enter its IndexedDB database.
const cacheName = 'mea-public-recipes'
function supported() {
  return typeof window !== 'undefined' && !!window.indexedDB && !!window.navigator.locks &&
    process.env.NEXT_PUBLIC_USE_FIRESTORE_EMULATOR !== 'true'
}

function openCatalog() {
  const app = initializeApp(db.app.options, cacheName)
  const catalog = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) })
  return { app, catalog }
}

export async function readPublicRecipes() {
  if (!supported()) return getDocs(collection(db, 'recipes'))
  // The lock covers the lifetime of the short-lived connection. A second tab
  // cannot open or retain a connection while sign-out is clearing the store.
  return navigator.locks.request(cacheName, async () => {
    const { app, catalog } = openCatalog()
    try {
      return await getDocs(collection(catalog, 'recipes'))
    } finally {
      await terminate(catalog)
      await deleteApp(app)
    }
  })
}

export async function clearPublicRecipeCache() {
  if (!supported()) return
  await navigator.locks.request(cacheName, async () => {
    const { app, catalog } = openCatalog()
    try {
      await clearIndexedDbPersistence(catalog)
    } finally {
      await terminate(catalog)
      await deleteApp(app)
    }
  })
}
