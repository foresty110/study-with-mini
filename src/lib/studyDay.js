export const DAILY_STUDY_LIMIT_MS = 16 * 60 * 60 * 1000
const KST_OFFSET_MS = 9 * 60 * 60 * 1000

export function kstDayKey(timestamp) {
  return new Date(timestamp + KST_OFFSET_MS).toISOString().slice(0, 10)
}

export function nextKstMidnight(timestamp) {
  return (Math.floor((timestamp + KST_OFFSET_MS) / 86_400_000) + 1) * 86_400_000 - KST_OFFSET_MS
}

export function formatStudyHours(milliseconds, roundUp = false) {
  const minutes = Math.max(0, (roundUp ? Math.ceil : Math.floor)(milliseconds / 60_000))
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return hours ? `${hours}시간${rest ? ` ${rest}분` : ''}` : `${rest}분`
}

export function ddayLabel(targetDay, todayDay) {
  if (!targetDay) return ''
  const distance = Math.round((Date.parse(`${targetDay}T00:00:00Z`) - Date.parse(`${todayDay}T00:00:00Z`)) / 86_400_000)
  if (!Number.isFinite(distance)) return ''
  return distance > 0 ? `D-${distance}` : distance < 0 ? `D+${Math.abs(distance)}` : 'D-Day'
}
