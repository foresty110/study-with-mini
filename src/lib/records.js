import { collection, doc, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc } from 'firebase/firestore'
import { getFirebaseServices } from './firebase'

export async function saveCloudStudyRecord(userId, record) {
  const { db } = getFirebaseServices()
  const { id, ...recordData } = record
  return setDoc(doc(db, 'users', userId, 'records', id), {
    ...recordData,
    createdAt: serverTimestamp(),
  })
}

export function watchCloudStudyRecords(userId, onRecords, onError) {
  const { db } = getFirebaseServices()
  const recordsQuery = query(
    collection(db, 'users', userId, 'records'),
    orderBy('finishedAt', 'desc'),
    limit(100),
  )
  return onSnapshot(recordsQuery,
    snapshot => onRecords(snapshot.docs.map(recordDocument => ({ id: recordDocument.id, ...recordDocument.data() }))),
    onError,
  )
}
