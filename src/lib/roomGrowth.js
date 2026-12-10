import { doc, runTransaction } from 'firebase/firestore'
import { getFirebaseServices } from './firebase.js'

// Each space has a fixed cumulative milestone. Within a space, the time
// required for each level increases by a constant amount.
const milestones = [
  { level: 20, totalMinutes: 24 * 60 },
  { level: 40, totalMinutes: 118 * 60 },
  { level: 60, totalMinutes: 315 * 60 },
  { level: 80, totalMinutes: 619 * 60 },
  { level: 100, totalMinutes: 1040 * 60 },
]

const thresholds = [0, 0]
let previousLevel = 1
let previousTotal = 0
let previousIncrement = 30
for (const milestone of milestones) {
  const count = milestone.level - previousLevel
  const first = previousLevel === 1 ? 30 : previousIncrement + 1
  const distance = milestone.totalMinutes - previousTotal
  const step = count > 1 ? (2 * (distance - count * first)) / (count * (count - 1)) : 0
  for (let index = 0; index < count; index += 1) {
    const level = previousLevel + index + 1
    thresholds[level] = Math.round((previousTotal + (index + 1) * first + step * index * (index + 1) / 2) * 60_000)
  }
  previousIncrement = first + (count - 1) * step
  previousLevel = milestone.level
  previousTotal = milestone.totalMinutes
}

export const ROOM_NAMES = ['원룸', '다락방 서재', '개인 작업실', '복층 도서관', '연구소']
export function roomIndex(level) { return Math.min(4, Math.floor(Math.max(1, level) / 20)) }
export function nextLevelXp(level) { return thresholds[Math.min(100, Math.max(2, level + 1))] }
export function levelThreshold(level) { return thresholds[Math.min(100, Math.max(1, level))] }

function growthFrom(data) {
  return { xpMs: Math.max(0, Number(data?.roomGrowth?.xpMs) || 0), level: Math.min(100, Math.max(1, Number(data?.roomGrowth?.level) || 1)) }
}

export async function initializeRoomGrowth(userId, dailyUsage = {}) {
  const { db } = getFirebaseServices()
  const reference = doc(db, 'users', userId)
  return runTransaction(db, async transaction => {
    const snapshot = await transaction.get(reference)
    const creditedUsage = Object.values(dailyUsage).reduce((sum, value) => sum + Math.max(0, Number(value) || 0), 0)
    const existing = growthFrom(snapshot.data())
    const next = { ...existing, xpMs: Math.max(existing.xpMs, creditedUsage) }
    if (!snapshot.data()?.roomGrowth || next.xpMs !== existing.xpMs) {
      transaction.set(reference, { roomGrowth: next }, { merge: true })
    }
    return next
  })
}

export async function awardRoomGrowthXp(userId, sessionId, milliseconds) {
  if (!sessionId || milliseconds <= 0) return null
  const { db } = getFirebaseServices()
  const profile = doc(db, 'users', userId)
  const award = doc(db, 'users', userId, 'growthAwards', sessionId)
  return runTransaction(db, async transaction => {
    const [profileSnapshot, awardSnapshot] = await Promise.all([transaction.get(profile), transaction.get(award)])
    const current = growthFrom(profileSnapshot.data())
    if (awardSnapshot.exists()) return current
    const next = { ...current, xpMs: current.xpMs + Math.max(0, Math.floor(milliseconds)) }
    transaction.set(profile, { roomGrowth: next }, { merge: true })
    transaction.set(award, { xpMs: milliseconds })
    return next
  })
}

export async function applyRoomLevelUp(userId) {
  const { db } = getFirebaseServices()
  const reference = doc(db, 'users', userId)
  return runTransaction(db, async transaction => {
    const snapshot = await transaction.get(reference)
    const current = growthFrom(snapshot.data())
    if (current.level >= 100 || current.xpMs < nextLevelXp(current.level)) return current
    const next = { ...current, level: current.level + 1 }
    transaction.set(reference, { roomGrowth: next }, { merge: true })
    return next
  })
}
