import { collection, doc, getDoc, getDocs, query, runTransaction, setDoc, where } from 'firebase/firestore'
import { getFirebaseServices } from './firebase'
import { DAILY_STUDY_LIMIT_MS, kstDayKey, nextKstMidnight } from './studyDay'

function profileRef(userId) {
  const { db } = getFirebaseServices()
  return { db, reference: doc(db, 'users', userId) }
}

export async function loadStudyProfile(userId) {
  const { reference } = profileRef(userId)
  const snapshot = await getDoc(reference)
  return snapshot.exists() ? snapshot.data() : {}
}

export async function backfillHistoricalStudyTime(userId) {
  const { db, reference } = profileRef(userId)
  const records = await getDocs(collection(db, 'users', userId, 'records'))
  const recordedByDay = {}
  for (const item of records.docs) {
    const record = item.data()
    const finishedAt = typeof record.finishedAt?.toDate === 'function'
      ? record.finishedAt.toDate().getTime()
      : Date.parse(record.finishedAt)
    const milliseconds = Math.max(0, Number(record.studiedSeconds) || 0) * 1000
    if (!Number.isFinite(finishedAt) || milliseconds <= 0) continue
    const day = kstDayKey(finishedAt)
    recordedByDay[day] = Math.min(DAILY_STUDY_LIMIT_MS, (recordedByDay[day] || 0) + milliseconds)
  }
  await runTransaction(db, async transaction => {
    const snapshot = await transaction.get(reference)
    if (snapshot.data()?.historyBackfilled) return
    const existingUsage = snapshot.data()?.dailyUsage || {}
    const missingUsage = Object.fromEntries(Object.entries(recordedByDay)
      .filter(([day]) => typeof existingUsage[day] !== 'number'))
    transaction.set(reference, { dailyUsage: missingUsage, historyBackfilled: true }, { merge: true })
  })
}

export async function backfillTodayFromRecords(userId, dayKey) {
  const { db, reference } = profileRef(userId)
  const dayStart = Date.parse(`${dayKey}T00:00:00+09:00`)
  const dayEnd = nextKstMidnight(dayStart)
  const records = await getDocs(query(
    collection(db, 'users', userId, 'records'),
    where('finishedAt', '>=', new Date(dayStart).toISOString()),
    where('finishedAt', '<', new Date(dayEnd).toISOString()),
  ))
  const recordedMs = Math.min(DAILY_STUDY_LIMIT_MS, records.docs.reduce((total, item) =>
    total + Math.max(0, Number(item.data().studiedSeconds) || 0) * 1000, 0))
  if (recordedMs <= 0) return 0
  return runTransaction(db, async transaction => {
    const snapshot = await transaction.get(reference)
    const existing = snapshot.data()?.dailyUsage?.[dayKey]
    if (typeof existing === 'number') return existing
    transaction.set(reference, { dailyUsage: { [dayKey]: recordedMs } }, { merge: true })
    return recordedMs
  })
}

export async function addDailyStudyTime(userId, dayKey, milliseconds) {
  const { db, reference } = profileRef(userId)
  return runTransaction(db, async transaction => {
    const snapshot = await transaction.get(reference)
    const previous = Number(snapshot.data()?.dailyUsage?.[dayKey]) || 0
    const next = Math.min(DAILY_STUDY_LIMIT_MS, previous + milliseconds)
    transaction.set(reference, { dailyUsage: { [dayKey]: next } }, { merge: true })
    return next
  })
}

export async function savePersonalDday(userId, title, date) {
  const { reference } = profileRef(userId)
  await setDoc(reference, { dday: { title, date } }, { merge: true })
}
