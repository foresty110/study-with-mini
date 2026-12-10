import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  runTransaction,
  setDoc,
  updateDoc,
} from 'firebase/firestore'
import { getFirebaseServices } from './firebase'
import { kstDayKey } from './studyDay'

const CURRENT_PROJECT_ID = 'current'

function references(userId) {
  const { db } = getFirebaseServices()
  const project = doc(db, 'users', userId, 'rocketProjects', CURRENT_PROJECT_ID)
  return {
    db,
    project,
    activities: collection(project, 'activities'),
    footsteps: collection(project, 'footsteps'),
  }
}

function makeError(code, message) {
  const error = new Error(message)
  error.code = code
  return error
}

function sortByDateAndCreatedAt(items) {
  return items.sort((a, b) => b.dateKey.localeCompare(a.dateKey) || b.createdAt.localeCompare(a.createdAt))
}

export async function loadRocketProject(userId) {
  const { project, activities, footsteps } = references(userId)
  const snapshot = await getDoc(project)
  if (!snapshot.exists()) return null
  const [activitySnapshots, footstepSnapshots] = await Promise.all([getDocs(activities), getDocs(footsteps)])
  const data = snapshot.data()
  return {
    ...data,
    id: snapshot.id,
    activities: activitySnapshots.docs.map(item => ({ id: item.id, ...item.data() })),
    footsteps: sortByDateAndCreatedAt(footstepSnapshots.docs.map(item => ({ id: item.id, ...item.data() }))),
  }
}

export async function createRocketProject(userId, input) {
  const { db, project } = references(userId)
  const now = new Date().toISOString()
  const activityTypes = input.activityTypes.map(item => ({ ...item }))
  const activityCountsByType = Object.fromEntries(activityTypes.map(item => [item.id, 0]))
  const completedCountsByType = Object.fromEntries(activityTypes.map(item => [item.id, 0]))
  const data = {
    name: input.name,
    goal: input.goal,
    activityTypes,
    activityCountsByType,
    completedCountsByType,
    startedAt: kstDayKey(Date.now()),
    createdAt: now,
    updatedAt: now,
    completedAt: null,
  }
  await runTransaction(db, async transaction => {
    const snapshot = await transaction.get(project)
    if (snapshot.exists()) throw makeError('rocket-project/already-exists', '이미 프로젝트가 있어요.')
    transaction.set(project, data)
  })
  return { ...data, id: project.id, activities: [], footsteps: [] }
}

export async function addRocketActivity(userId, activity) {
  const { db, project, activities } = references(userId)
  const activityRef = doc(activities)
  const now = new Date().toISOString()
  await runTransaction(db, async transaction => {
    const projectSnapshot = await transaction.get(project)
    if (!projectSnapshot.exists()) throw makeError('rocket-project/not-found', '프로젝트를 찾을 수 없어요.')
    const data = projectSnapshot.data()
    const type = data.activityTypes.find(item => item.id === activity.typeId)
    if (!type) throw makeError('rocket-project/invalid-activity-type', '활동 종류를 확인해 주세요.')
    const count = Number(data.activityCountsByType?.[type.id]) || 0
    if (count >= type.targetCount) throw makeError('rocket-project/activity-limit', '이 활동 종류의 목표 개수에 도달했어요.')
    transaction.set(activityRef, { title: activity.title, typeId: type.id, done: false, createdAt: now, updatedAt: now })
    transaction.update(project, {
      [`activityCountsByType.${type.id}`]: count + 1,
      updatedAt: now,
    })
  })
  return { id: activityRef.id, title: activity.title, typeId: activity.typeId, done: false, createdAt: now, updatedAt: now }
}

export async function updateRocketActivity(userId, activityId, changes) {
  const { activities } = references(userId)
  const activityRef = doc(activities, activityId)
  const updatedAt = new Date().toISOString()
  if (Object.hasOwn(changes, 'done')) {
    const { db, project } = references(userId)
    await runTransaction(db, async transaction => {
      const [projectSnapshot, activitySnapshot] = await Promise.all([transaction.get(project), transaction.get(activityRef)])
      if (!projectSnapshot.exists() || !activitySnapshot.exists()) throw makeError('rocket-project/not-found', '활동을 찾을 수 없어요.')
      const activity = activitySnapshot.data()
      if (activity.done === changes.done) return
      const projectData = projectSnapshot.data()
      const completedCount = Number(projectData.completedCountsByType?.[activity.typeId]) || 0
      const nextCompletedCount = Math.max(0, completedCount + (changes.done ? 1 : -1))
      const totalCompleted = Object.entries(projectData.completedCountsByType || {}).reduce((total, [typeId, count]) =>
        total + (typeId === activity.typeId ? nextCompletedCount : Number(count) || 0), 0)
      const totalTarget = projectData.activityTypes.reduce((total, type) => total + type.targetCount, 0)
      transaction.update(activityRef, { done: changes.done, updatedAt })
      transaction.update(project, {
        [`completedCountsByType.${activity.typeId}`]: nextCompletedCount,
        completedAt: totalTarget > 0 && totalCompleted >= totalTarget ? (projectData.completedAt || updatedAt) : null,
        updatedAt,
      })
    })
    return
  }
  await updateDoc(activityRef, { ...changes, updatedAt })
}

export async function deleteRocketActivity(userId, activityId) {
  const { db, project, activities } = references(userId)
  const activityRef = doc(activities, activityId)
  const now = new Date().toISOString()
  await runTransaction(db, async transaction => {
    const [projectSnapshot, activitySnapshot] = await Promise.all([transaction.get(project), transaction.get(activityRef)])
    if (!projectSnapshot.exists() || !activitySnapshot.exists()) return
    const projectData = projectSnapshot.data()
    const activity = activitySnapshot.data()
    const activityCount = Math.max(0, (Number(projectData.activityCountsByType?.[activity.typeId]) || 0) - 1)
    const completedCount = Math.max(0, (Number(projectData.completedCountsByType?.[activity.typeId]) || 0) - (activity.done ? 1 : 0))
    const totalCompleted = Object.entries(projectData.completedCountsByType || {}).reduce((total, [typeId, count]) =>
      total + (typeId === activity.typeId ? completedCount : Number(count) || 0), 0)
    const totalTarget = projectData.activityTypes.reduce((total, type) => total + type.targetCount, 0)
    transaction.delete(activityRef)
    transaction.update(project, {
      [`activityCountsByType.${activity.typeId}`]: activityCount,
      [`completedCountsByType.${activity.typeId}`]: completedCount,
      completedAt: totalTarget > 0 && totalCompleted >= totalTarget ? (projectData.completedAt || now) : null,
      updatedAt: now,
    })
  })
}

export async function addRocketFootstep(userId, footstep) {
  const { footsteps } = references(userId)
  const footstepRef = doc(footsteps)
  const now = new Date().toISOString()
  const data = { ...footstep, createdAt: now, updatedAt: now }
  await setDoc(footstepRef, data)
  return { id: footstepRef.id, ...data }
}

export async function updateRocketFootstep(userId, footstepId, changes) {
  const { footsteps } = references(userId)
  await updateDoc(doc(footsteps, footstepId), { ...changes, updatedAt: new Date().toISOString() })
}

export async function deleteRocketFootstep(userId, footstepId) {
  const { footsteps } = references(userId)
  await deleteDoc(doc(footsteps, footstepId))
}
