import { doc, getDocs, collection, runTransaction, serverTimestamp } from 'firebase/firestore'
import { getFirebaseServices } from './firebase'
import { kstDayKey } from './studyDay'

export const MAX_DAILY_FEEDBACK = 10
export const MAX_FEEDBACK_TITLE_LENGTH = 100
export const MAX_FEEDBACK_CONTENT_LENGTH = 1000

function dayEntries(userId, dayKey) {
  const { db } = getFirebaseServices()
  return collection(db, 'users', userId, 'feedbackDays', dayKey, 'entries')
}

export async function loadFeedbackCount(userId, dayKey = kstDayKey(Date.now())) {
  const snapshot = await getDocs(dayEntries(userId, dayKey))
  return snapshot.size
}

export async function submitFeedback(userId, title, content) {
  const cleanTitle = title.trim()
  const cleanContent = content.trim()
  if (!cleanTitle || !cleanContent || cleanTitle.length > MAX_FEEDBACK_TITLE_LENGTH || cleanContent.length > MAX_FEEDBACK_CONTENT_LENGTH) {
    throw new Error('제목과 내용을 입력해 주세요.')
  }
  const dayKey = kstDayKey(Date.now())
  const entries = dayEntries(userId, dayKey)
  const { db } = getFirebaseServices()
  return runTransaction(db, async transaction => {
    const slots = Array.from({ length: MAX_DAILY_FEEDBACK }, (_, index) => doc(entries, String(index + 1)))
    const snapshots = await Promise.all(slots.map(slot => transaction.get(slot)))
    const firstOpen = snapshots.findIndex(snapshot => !snapshot.exists())
    if (firstOpen < 0) {
      const error = new Error('오늘은 제보를 10개까지 제출할 수 있어요. 내일 다시 이용해 주세요.')
      error.code = 'feedback/daily-limit'
      throw error
    }
    transaction.set(slots[firstOpen], {
      title: cleanTitle,
      content: cleanContent,
      submittedDayKey: dayKey,
      submittedAt: serverTimestamp(),
    })
    return { dayKey, count: firstOpen + 1 }
  })
}
