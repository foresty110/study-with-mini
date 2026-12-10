import { doc, getDoc, setDoc } from 'firebase/firestore'
import { getFirebaseServices } from './firebase'

const studioNames = ['침대', '협탁', '책장', '책 묶음', '벽 선반', '작은 책', '수납 상자', '책상 스탠드', '노트북', '메모지', '화분', '러그', '보관함', '메모 보드', '지구본', '탁상시계', '가방', '서랍장', '사진 액자']

export const roomObjectName = level => studioNames[level - 1] || `Lv.${level} 보상 오브젝트`
export function roomObjectSpriteStyle(level) {
  if (level >= 1 && level <= studioNames.length) {
    const index = level - 1
    return {
      backgroundImage: "url('/assets/library/studio-objects-atlas.png')",
      backgroundSize: '500% 400%',
      backgroundPosition: `${index % 5 * 25}% ${Math.floor(index / 5) * 100 / 3}%`,
    }
  }
  return { backgroundImage: "url('/assets/library/room-level-one-bed.png')", backgroundSize: 'contain', backgroundPosition: 'center' }
}

export function validRoomObjectLayout(value) {
  if (!value || typeof value !== 'object') return {}
  return Object.fromEntries(Object.entries(value).filter(([level, point]) =>
    Number.isInteger(Number(level)) && Number(level) >= 1 && Number(level) <= 100 &&
    Number.isFinite(point?.x) && Number.isFinite(point?.y) &&
    point.x >= 0 && point.x <= 100 && point.y >= 0 && point.y <= 100
  ).map(([level, point]) => [level, { x: point.x, y: point.y }]))
}

export async function loadRoomObjectLayout(userId) {
  const { db } = getFirebaseServices()
  const snapshot = await getDoc(doc(db, 'users', userId))
  return validRoomObjectLayout(snapshot.data()?.roomObjectLayout)
}

export async function saveRoomObjectLayout(userId, layout) {
  const { db } = getFirebaseServices()
  await setDoc(doc(db, 'users', userId), { roomObjectLayout: validRoomObjectLayout(layout) }, { merge: true })
}
