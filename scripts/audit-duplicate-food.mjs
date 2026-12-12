import { writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import adminTools from './_lib.js'

// The diary appends a quantity and unit after the publisher's name. Strip only
// a terminal serving expression, so distinct foods such as "2% milk" survive.
const serving = /(?:[\s,;(–—-]+)(?:\d+(?:[.,/]\d+)?(?:\s+\d+\/\d+)?|[¼½¾⅓⅔])\s*(?:servings?|cups?|cups? chopped|tablespoons?|tbsp|teaspoons?|tsp|ounces?|oz|fl oz|grams?|g|kg|ml|slices?|pieces?|bars?|containers?|bowls?|portions?)\.?\)?$/iu
const calendar = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' })

export function duplicateCandidates(entries) {
  const groups = new Map()
  for (const entry of entries) {
    const timestamp = entry.date?.toDate?.() ?? entry.date
    const date = typeof timestamp === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(timestamp)
      ? timestamp : calendar.format(new Date(timestamp))
    const name = entry.name?.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim().replace(serving, '').trim()
    const calories = entry.nutrition?.calories
    if (!name || !Number.isFinite(calories)) continue
    const key = JSON.stringify([date, name, calories])
    const group = groups.get(key) ?? { date, name, calories, candidates: [] }
    group.candidates.push({ id: entry.id, name: entry.name, source: entry.source, meal: entry.meal })
    groups.set(key, group)
  }
  return [...groups.values()].filter(group => group.candidates.length > 1)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values } = parseArgs({ options: { date: { type: 'string' }, output: { type: 'string' } } })
  if (!values.date || !/^\d{4}-\d{2}-\d{2}$/.test(values.date) || !values.output) {
    throw new Error('Supply --date YYYY-MM-DD and --output /private/path/manifest.json')
  }
  process.env.TZ = 'America/New_York'
  const start = new Date(values.date + 'T00:00:00')
  if (!Number.isFinite(+start) || calendar.format(start) !== values.date) throw new Error('Invalid diary date')
  const end = new Date(start)
  end.setDate(end.getDate() + 1)
  adminTools.loadEnv()
  const uid = process.env.MFP_SYNC_UID
  if (!uid || uid.includes('/')) throw new Error('Set MFP_SYNC_UID for the diary owner')
  const snapshot = await adminTools.getAdmin().firestore().collection('users').doc(uid)
    .collection('nutrition').doc('root').collection('log').where('date', '>=', start).where('date', '<', end).get()
  const groups = duplicateCandidates(snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id })))
  await writeFile(values.output, JSON.stringify({ dryRun: true, date: values.date, documentsRead: snapshot.size, groups }, null, 2), { flag: 'wx', mode: 0o600 })
  console.log(`Found ${groups.length} candidate groups in ${snapshot.size} entries. Review the private manifest.`)
}
