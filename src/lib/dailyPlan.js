import { doc, getDoc, runTransaction, setDoc } from 'firebase/firestore'
import { getFirebaseServices } from './firebase'

export const MAX_DAILY_PLAN_ITEMS = 100
export const MAX_DAILY_PLAN_TITLE_LENGTH = 150

function references(userId, dayKey) {
  const { db } = getFirebaseServices()
  return {
    plan: doc(db, 'users', userId, 'plans', dayKey),
  }
}

export async function loadDailyPlan(userId, dayKey) {
  const { plan } = references(userId, dayKey)
  const snapshot = await getDoc(plan)
  return snapshot.exists() ? snapshot.data().items || [] : []
}

export async function saveDailyPlan(userId, dayKey, items) {
  if (items.length > MAX_DAILY_PLAN_ITEMS) {
    const error = new Error(`하루 계획은 최대 ${MAX_DAILY_PLAN_ITEMS}개까지 등록할 수 있습니다.`)
    error.code = 'daily-plan/limit-reached'
    throw error
  }
  const { plan } = references(userId, dayKey)
  return setDoc(plan, { items, updatedAt: new Date().toISOString() })
}

export async function moveDailyPlanItem(userId, sourceDayKey, destinationDayKey, itemId) {
  const { db } = getFirebaseServices()
  const sourcePlan = doc(db, 'users', userId, 'plans', sourceDayKey)
  const destinationPlan = doc(db, 'users', userId, 'plans', destinationDayKey)
  return runTransaction(db, async transaction => {
    const [sourceSnapshot, destinationSnapshot] = await Promise.all([
      transaction.get(sourcePlan),
      transaction.get(destinationPlan),
    ])
    const sourceItems = sourceSnapshot.data()?.items || []
    const destinationItems = destinationSnapshot.data()?.items || []
    const item = sourceItems.find(candidate => candidate.id === itemId)
    if (!item) return { moved: false, sourceItems, destinationItems }
    if (destinationItems.length >= MAX_DAILY_PLAN_ITEMS) {
      const error = new Error(`다음 날짜의 계획이 최대 ${MAX_DAILY_PLAN_ITEMS}개라 미룰 수 없어요.`)
      error.code = 'daily-plan/destination-limit'
      throw error
    }

    const nextSourceItems = sourceItems.filter(candidate => candidate.id !== itemId)
    const nextDestinationItems = [...destinationItems, item]
    transaction.set(sourcePlan, { items: nextSourceItems, updatedAt: new Date().toISOString() })
    transaction.set(destinationPlan, { items: nextDestinationItems, updatedAt: new Date().toISOString() })
    return { moved: true, sourceItems: nextSourceItems, destinationItems: nextDestinationItems }
  })
}
