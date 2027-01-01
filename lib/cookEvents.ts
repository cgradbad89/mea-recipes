import { doc, runTransaction, serverTimestamp } from 'firebase/firestore'
import { db } from './firebase'
import { plannedRecipeIDList, weekIDFromDate, weekPlansPath, type PlannedRole, type WeekPlan } from './userdata'

interface CookEvent {
  recipeId: string
  role?: PlannedRole
  weekID?: string
  occurredAt?: Date
}

// A cook belongs to a recipe and a week. Replays preserve day, role and other dishes.
export async function logCookEvent(uid: string, { recipeId, role = 'main', weekID, occurredAt }: CookEvent) {
  const week = weekID ?? weekIDFromDate(occurredAt ?? new Date())
  const ref = doc(weekPlansPath(uid), week)
  await runTransaction(db, async tx => {
    const snapshot = await tx.get(ref)
    const plan = snapshot.exists() ? snapshot.data() as WeekPlan : undefined
    const planned = plan?.plannedRecipeIDs ?? []
    const cooked = plan?.cookedRecipeIDs ?? []
    const addToPlan = !plannedRecipeIDList(planned).includes(recipeId)
    const mark = !cooked.includes(recipeId)
    if (!addToPlan && !mark) return

    tx.set(ref, {
      ...(!plan && { weekID: week, weekStartISO: week }),
      ...(addToPlan && { plannedRecipeIDs: [...planned, { recipeID: recipeId, day: null, role }] }),
      ...(mark && { cookedRecipeIDs: [...cooked, recipeId] }),
      updatedAt: serverTimestamp(),
    }, { merge: true })
  })
}

export async function undoCookEvent(uid: string, { recipeId, weekID }: { recipeId: string; weekID: string }) {
  const ref = doc(weekPlansPath(uid), weekID)
  await runTransaction(db, async tx => {
    const snapshot = await tx.get(ref)
    if (!snapshot.exists()) return
    const cooked = (snapshot.data() as WeekPlan).cookedRecipeIDs ?? []
    if (!cooked.includes(recipeId)) return
    tx.update(ref, {
      cookedRecipeIDs: cooked.filter(id => id !== recipeId),
      updatedAt: serverTimestamp(),
    })
  })
}
