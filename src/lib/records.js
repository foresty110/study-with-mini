import { collection, doc, getCountFromServer, getDocs, limit, orderBy, query, serverTimestamp, setDoc } from 'firebase/firestore'
import { getFirebaseServices } from './firebase'

export async function saveCloudStudyRecord(userId, record) {
  const { db } = getFirebaseServices()
  const { id, ...recordData } = record
  return setDoc(doc(db, 'users', userId, 'records', id), {
    ...recordData,
    createdAt: serverTimestamp(),
  })
}

export async function loadCloudStudyRecords(userId) {
  const { db } = getFirebaseServices()
  const recordsCollection = collection(db, 'users', userId, 'records')
  const recordsQuery = query(recordsCollection, orderBy('finishedAt', 'desc'), limit(3))
  const [snapshot, count] = await Promise.all([
    getDocs(recordsQuery),
    getCountFromServer(recordsCollection),
  ])
  return {
    records: snapshot.docs.map(item => ({ id: item.id, ...item.data() })),
    count: count.data().count,
  }
}
