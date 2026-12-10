<script setup>
import { trackStudyEvent } from './lib/firebase'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import StudySetupDialog from './components/StudySetupDialog.vue'
import { signInWithGoogle, signOutUser, watchAuth } from './lib/auth'
import { bgmTracks, createBgmPlayer } from './lib/bgm'
import { DAILY_STUDY_LIMIT_MS, formatStudyHours, kstDayKey, nextKstMidnight } from './lib/studyDay'
import { addDailyStudyTime, backfillHistoricalStudyTime, backfillTodayFromRecords, loadStudyProfile, saveHomeProfile } from './lib/studyProfile'
import { ROOM_NAMES, applyRoomLevelUp, awardRoomGrowthXp, initializeRoomGrowth, levelThreshold, nextLevelXp, roomIndex } from './lib/roomGrowth'
import { loadDailyPlan, moveDailyPlanItem, saveDailyPlan, MAX_DAILY_PLAN_ITEMS, MAX_DAILY_PLAN_TITLE_LENGTH } from './lib/dailyPlan'
import RocketProjectDialog from './components/RocketProjectDialog.vue'
import { saveRoomObjectLayout, validRoomObjectLayout, roomObjectSpriteStyle, roomObjectName } from './lib/roomObjects'
import FeedbackDialog from './components/FeedbackDialog.vue'

const setupDialog = ref(null)
const awayDialog = ref(null)
const profileEditDialog = ref(null)
const characterDialog = ref(null)
const rocketProjectDialog = ref(null)
const feedbackDialog = ref(null)
const dailyPlanDialog = ref(null)
const planConfirmDialog = ref(null)
const guestbookDialog = ref(null)
const rocketProject = ref(null)
const showGuestbookPanel = false
const characterOptions = [
  { id: 'default', label: '캐릭터 1', spriteIndex: 0 },
  { id: 'student', label: '캐릭터 2', spriteIndex: 1 },
  { id: 'encouraging', label: '캐릭터 3', spriteIndex: 2 },
  { id: 'success', label: '캐릭터 4', spriteIndex: 3 },
  { id: 'character-5', label: '캐릭터 5', spriteIndex: 4 },
  { id: 'character-6', label: '캐릭터 6', spriteIndex: 5 },
  { id: 'character-7', label: '캐릭터 7', spriteIndex: 6 },
  { id: 'character-8', label: '캐릭터 8', spriteIndex: 7 },
]
const guestGreeting = '안녕하세요! 개발자로 취업하기 위해 하루하루 성장 중이에요. 잘 부탁드려요 :)'
const homeProfile = ref({ nickname: '', greeting: '', characterId: 'default' })
const nicknameDraft = ref('')
const greetingDraft = ref('')
const profileEditError = ref('')
const characterError = ref('')
const profileSaving = ref(false)
const characterSaving = ref(false)
const displayNickname = computed(() => currentUser.value ? (homeProfile.value.nickname || currentUser.value.displayName || '사용자') : '')
const workspaceName = computed(() => currentUser.value ? `${displayNickname.value}님의 작업공간` : '나의 작업공간')
const displayGreeting = computed(() => currentUser.value ? (homeProfile.value.greeting || '인사말을 입력해 주세요.') : guestGreeting)
const profileCharacter = computed(() => characterOptions.find(option => option.id === homeProfile.value.characterId) || characterOptions[0])
const characterSpriteStyle = (spriteIndex) => {
  const column = spriteIndex % 4
  const row = Math.floor(spriteIndex / 4)
  return { backgroundPosition: `${column * 100 / 3}% ${row * 100}%` }
}
const phase = ref('entrance')
const session = ref({ goal: '', minutes: 15, reward: '' })
const planItems = ref([])
const detailPlanItems = ref([])
const selectedPlanDayKey = ref('')
const planCalendarOpen = ref(false)
const planCalendarMonth = ref('')
const guestbookPreview = ref(null)
const planLoading = ref(false)
const planError = ref('')
const detailPlanLoading = ref(false)
const detailPlanError = ref('')
const planSavingCounts = ref({})
const planFormMessage = ref('')
const newPlanLabel = ref('')
const editingPlanId = ref(null)
const editPlanLabel = ref('')
const planConfirmation = ref(null)
const guestPlansByDay = ref({})
const planDayVersions = ref({})
let planRequest = 0
let detailPlanRequest = 0
let planSaveQueue = Promise.resolve()
let detailPlanSaveQueue = Promise.resolve()
const isLoggingIn = ref(false)
const currentUser = ref(null)
const authReady = ref(false)
const loginMessage = ref('')
const loginErrorCode = ref('')
const localhostLoginUrl = computed(() => {
  if (window.location.hostname !== '127.0.0.1') return ''
  const url = new URL(window.location.href)
  url.hostname = 'localhost'
  return url.href
})
function formatPlanDate(dayKey) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dayKey || '')) return ''
  const [year, month, day] = dayKey.split('-')
  return `${year}년 ${month}월 ${day}일`
}
const awayDurationMs = ref(0)
const isAtDesk = computed(() => phase.value === 'studying')
const isCafeScene = computed(() => phase.value === 'home' || phase.value === 'studying')
const roomGrowth = ref({ xpMs: 0, level: 1 })
const savedRoomLayout = ref({})
const draftRoomLayout = ref({})
const roomEditMode = ref(false)
const roomLayoutSaving = ref(false)
const roomLayoutError = ref('')
const roomStageElement = ref(null)
const roomTrayElement = ref(null)
const draggingRoomObject = ref(null)
const roomArtBounds = ref({ left: 0, top: 0, size: 0 })
let roomStageObserver = null
function updateRoomArtBounds() {
  const stage = roomStageElement.value
  if (!stage) return
  const size = Math.min(stage.clientWidth, stage.clientHeight)
  roomArtBounds.value = { left: (stage.clientWidth - size) / 2, top: (stage.clientHeight - size) / 2, size }
}
const roomLayout = computed(() => roomEditMode.value ? draftRoomLayout.value : savedRoomLayout.value)
const unplacedRoomLevels = computed(() => Array.from({ length: roomGrowth.value.level }, (_, index) => index + 1)
  .filter(level => level > 1 && roomIndex(level) === roomIndex(roomGrowth.value.level) && !roomLayout.value[level]))
const nextRoomObjectLevel = computed(() => unplacedRoomLevels.value[0] || null)
const placedRoomLevels = computed(() => [1, ...Object.keys(roomLayout.value).map(Number)]
  .filter((level, index, levels) => levels.indexOf(level) === index && level <= roomGrowth.value.level && roomIndex(level) === roomIndex(roomGrowth.value.level)))
const guestGrowthXp = ref(0)
const roomGrowthBusy = ref(false)
const roomGrowthError = ref('')
const roomGrowthErrorKind = ref('')
const guestGrowthTransferId = `guest-${globalThis.crypto?.randomUUID?.() || Date.now()}`
const clockNow = ref(Date.now())
const sceneTime = computed(() => {
  const koreaHour = new Date(clockNow.value + 9 * 60 * 60 * 1000).getUTCHours()
  return koreaHour >= 6 && koreaHour < 18 ? 'morning' : 'night'
})
const studySceneImage = computed(() => {
  const names = ['studio', 'loft', 'workshop', 'library', 'lab']
  const room = names[roomIndex(roomGrowth.value.level)]
  return `/assets/library/growth-${room}-${sceneTime.value}-pixel.png`
})
const roomName = computed(() => ROOM_NAMES[roomIndex(roomGrowth.value.level)])
const roomCanLevelUp = computed(() => roomGrowth.value.level < 100 && roomGrowth.value.xpMs >= nextLevelXp(roomGrowth.value.level))
const roomProgress = computed(() => roomGrowth.value.level >= 100 ? 100 : Math.max(0, Math.min(100,
  Math.round((roomGrowth.value.xpMs - levelThreshold(roomGrowth.value.level)) /
    (nextLevelXp(roomGrowth.value.level) - levelThreshold(roomGrowth.value.level)) * 100))))
const roomProgressLabel = computed(() => {
  const level = roomGrowth.value.level
  const start = levelThreshold(level >= 100 ? 99 : level)
  const required = nextLevelXp(level >= 100 ? 99 : level) - start
  const studied = level >= 100 ? required : Math.min(required, Math.max(0, roomGrowth.value.xpMs - start))
  return `${formatStudyHours(studied)} / ${formatStudyHours(required)}`
})
const paused = ref(false)
const selectedBgmId = ref(bgmTracks[0].id)
const bgmEnabled = ref(false)
const bgmAudible = ref(false)
const pageVisible = ref(!document.hidden)
const bgmError = ref('')
const bgmMenuOpen = ref(false)
const bgmMenuToggle = ref(null)
const bgmPopover = ref(null)
const selectedBgmTrack = computed(() => bgmTracks.find(track => track.id === selectedBgmId.value) || bgmTracks[0])
const bgmPlayer = createBgmPlayer()
const remainingMs = ref(0)
const cloudUsageByDay = ref({})
const localUsageByDay = ref({})
const pendingUsageByDay = ref({})
const profileLoading = ref(false)
const profileError = ref('')
const sessionUsedMs = ref(0)
const todayKey = computed(() => kstDayKey(clockNow.value))
const completedSelectedPlanCount = computed(() => detailPlanItems.value.filter(item => item.done).length)
const selectedPlanDateLabel = computed(() => formatPlanDate(selectedPlanDayKey.value))
const planCalendarMonthLabel = computed(() => {
  const [year, month] = planCalendarMonth.value.split('-')
  return year && month ? `${year}년 ${Number(month)}월` : ''
})
const planCalendarDays = computed(() => {
  if (!/^\d{4}-\d{2}$/.test(planCalendarMonth.value)) return []
  const [year, month] = planCalendarMonth.value.split('-').map(Number)
  const offset = new Date(Date.UTC(year, month - 1, 1)).getUTCDay()
  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(Date.UTC(year, month - 1, index - offset + 1))
    const dayKey = date.toISOString().slice(0, 10)
    return { dayKey, day: date.getUTCDate(), inMonth: date.getUTCMonth() === month - 1 }
  })
})
const isTodayPlanSaving = computed(() => Boolean(planSavingCounts.value[todayKey.value]))
const isSelectedPlanSaving = computed(() => Boolean(planSavingCounts.value[selectedPlanDayKey.value]))
const todayUsedMs = computed(() => Math.min(DAILY_STUDY_LIMIT_MS,
  (Number(cloudUsageByDay.value[todayKey.value]) || 0) +
  (Number(localUsageByDay.value[todayKey.value]) || 0) +
  (Number(pendingUsageByDay.value[todayKey.value]) || 0)))
const staminaRemainingMs = computed(() => Math.max(0, DAILY_STUDY_LIMIT_MS - todayUsedMs.value))
const maxStudyMinutes = computed(() => staminaRemainingMs.value > 0 ? Math.max(1, Math.floor(staminaRemainingMs.value / 60_000)) : 0)
const selectedQuickSeconds = ref(15 * 60)
const editingMinutes = ref(false)
const minutesDraft = ref('15:00')
const minutesInput = ref(null)
const selectedQuickTimeLabel = computed(() => `${String(Math.floor(selectedQuickSeconds.value / 60)).padStart(2, '0')}:${String(selectedQuickSeconds.value % 60).padStart(2, '0')}`)
watch(maxStudyMinutes, maximum => {
  if (maximum > 0) selectedQuickSeconds.value = Math.min(selectedQuickSeconds.value, maximum * 60)
})
const guestNeedsLogin = computed(() => !currentUser.value && guestGrowthXp.value >= nextLevelXp(1))
const canStartStudy = computed(() => authReady.value && !profileLoading.value && !profileError.value && !roomGrowthBusy.value && !roomEditMode.value && roomGrowthErrorKind.value !== 'award' && maxStudyMinutes.value >= 1 && !guestNeedsLogin.value)
const todayDateLabel = computed(() => new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', weekday: 'short' }).format(clockNow.value))
const koreaTimeLabel = computed(() => new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hour12: false }).format(clockNow.value))
const remainingSeconds = computed(() => Math.max(0, Math.ceil((paused.value ? remainingMs.value : deadline - clockNow.value) / 1000)))
const timeLabel = computed(() => `${String(Math.floor(remainingSeconds.value / 60)).padStart(2, '0')}:${String(remainingSeconds.value % 60).padStart(2, '0')}`)
const timerProgress = computed(() => !isAtDesk.value
  ? 0
  : Math.min(100, Math.max(0, Math.round((1 - remainingSeconds.value / (session.value.minutes * 60)) * 100))))
const awayDurationLabel = computed(() => {
  const seconds = Math.max(1, Math.floor(awayDurationMs.value / 1000))
  const minutes = Math.floor(seconds / 60)
  const remaining = seconds % 60
  if (!minutes) return `${seconds}초`
  return remaining ? `${minutes}분 ${remaining}초` : `${minutes}분`
})
let teleportTimeout
let clockInterval
let wallClockInterval
let deadline = 0
let lastActiveAt = null
let lastFlushAt = Date.now()
let flushPromise = null
let profileRequest = 0
let studyRecordId = ''
let roomGrowthAwarded = false
let roomGrowthAwardRequest = null
let stopWatchingAuth
let awayStartedAt = null
let awayReturnInterval = null
let awayAudioContext = null
let bgmMenuTimeout = null
let baseDocumentTitle = 'Study with Mini'
let awayFaviconLink = null
let originalFaviconHref = ''
let createdAwayFavicon = false
const awayFavicon = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect x="4" y="4" width="56" height="56" rx="16" fill="#b9473f"/><path d="M32 14v23" stroke="#fff8e8" stroke-width="7" stroke-linecap="round"/><circle cx="32" cy="48" r="4" fill="#fff8e8"/></svg>')}`

function attemptBgmPlayback(trackId = selectedBgmId.value) {
  bgmPlayer.play(trackId).then(() => {
    if (bgmEnabled.value && pageVisible.value && !(isAtDesk.value && paused.value) && selectedBgmId.value === trackId) {
      bgmAudible.value = true
      bgmError.value = ''
    }
  }).catch(error => {
    console.error('배경 음악을 재생하지 못했습니다.', error)
    bgmError.value = '음악을 재생하지 못했어요.'
    bgmEnabled.value = false
  })
}

watch([selectedBgmId, bgmEnabled, pageVisible, isAtDesk, paused], ([trackId, enabled, visible, atDesk, isPaused]) => {
  if (!enabled || !visible || (atDesk && isPaused)) {
    bgmPlayer.stop()
    bgmAudible.value = false
    return
  }
  bgmAudible.value = false
  attemptBgmPlayback(trackId)
}, { flush: 'sync' })

function scheduleBgmMenuClose() {
  window.clearTimeout(bgmMenuTimeout)
  bgmMenuTimeout = window.setTimeout(() => {
    if (bgmPopover.value?.contains(document.activeElement)) bgmMenuToggle.value?.focus()
    bgmMenuOpen.value = false
  }, 3000)
}

function toggleBgmMenu() {
  if (bgmMenuOpen.value) {
    bgmMenuOpen.value = false
    window.clearTimeout(bgmMenuTimeout)
    return
  }
  bgmMenuOpen.value = true
  scheduleBgmMenuClose()
}

function playBgm() {
  bgmError.value = ''
  const wasEnabled = bgmEnabled.value
  bgmEnabled.value = true
  if (wasEnabled && !bgmAudible.value) attemptBgmPlayback()
  scheduleBgmMenuClose()
}

function stopBgm() {
  bgmError.value = ''
  bgmEnabled.value = false
  scheduleBgmMenuClose()
}

function changeBgmTrack(direction = 1) {
  bgmError.value = ''
  const currentIndex = bgmTracks.findIndex(track => track.id === selectedBgmId.value)
  selectedBgmId.value = bgmTracks[(currentIndex + direction + bgmTracks.length) % bgmTracks.length].id
  scheduleBgmMenuClose()
}

function beginStudySetup() {
  bgmError.value = ''
  if (!bgmEnabled.value) bgmEnabled.value = true
  else if (!bgmAudible.value) attemptBgmPlayback()
  if (phase.value === 'entrance') {
    phase.value = 'home'
    trackStudyEvent('home_open')
  }
}

function startQuickStudy() {
  if (!canStartStudy.value) return
  previewStudy({ goal: '', minutes: Math.min(selectedQuickSeconds.value, maxStudyMinutes.value * 60) / 60, reward: '' })
}
function chooseQuickMinutes(minutes) {
  selectedQuickSeconds.value = Math.min(minutes * 60, maxStudyMinutes.value * 60)
}
function adjustQuickMinutes(amount) {
  if (phase.value !== 'home' || !maxStudyMinutes.value) return
  selectedQuickSeconds.value = Math.min(maxStudyMinutes.value * 60, Math.max(60, selectedQuickSeconds.value + amount * 60))
}
async function editQuickMinutes() {
  if (phase.value !== 'home' || !maxStudyMinutes.value) return
  minutesDraft.value = selectedQuickTimeLabel.value
  editingMinutes.value = true
  await nextTick()
  minutesInput.value?.focus()
  minutesInput.value?.select()
}
function commitQuickMinutes() {
  if (!editingMinutes.value) return
  const value = minutesDraft.value.trim()
  const match = /^(\d{1,4}):([0-5]\d)$/.exec(value)
  if (match) selectedQuickSeconds.value = Math.min(maxStudyMinutes.value * 60, Math.max(60, Number(match[1]) * 60 + Number(match[2])))
  editingMinutes.value = false
}
function cancelQuickMinutes() {
  editingMinutes.value = false
}

function usedOnDay(dayKey) {
  return (Number(cloudUsageByDay.value[dayKey]) || 0) +
    (Number(localUsageByDay.value[dayKey]) || 0) +
    (Number(pendingUsageByDay.value[dayKey]) || 0)
}

function creditStudyInterval(start, end) {
  let cursor = start
  let credited = 0
  while (cursor < end) {
    const day = kstDayKey(cursor)
    const midnight = nextKstMidnight(cursor)
    const segment = Math.min(end, midnight) - cursor
    const available = Math.max(0, DAILY_STUDY_LIMIT_MS - usedOnDay(day))
    const amount = Math.min(segment, available)
    if (amount > 0) {
      localUsageByDay.value = { ...localUsageByDay.value, [day]: (localUsageByDay.value[day] || 0) + amount }
      sessionUsedMs.value += amount
      credited += amount
    }
    cursor += segment
    if (amount < segment || (amount === available && cursor < end && cursor < midnight)) return { credited, capped: true }
  }
  return { credited, capped: false }
}

function creditActiveTime(end) {
  if (lastActiveAt === null) return { credited: 0, capped: false }
  const result = creditStudyInterval(lastActiveAt, Math.max(lastActiveAt, end))
  lastActiveAt = end
  return result
}

async function flushDailyUsage() {
  if (!currentUser.value || profileLoading.value) return
  if (flushPromise) return flushPromise
  const userId = currentUser.value.uid
  const entries = Object.entries(localUsageByDay.value).filter(([, milliseconds]) => milliseconds >= 1000)
  if (!entries.length) return
  for (const [day, milliseconds] of entries) {
    localUsageByDay.value = { ...localUsageByDay.value, [day]: localUsageByDay.value[day] - milliseconds }
    pendingUsageByDay.value = { ...pendingUsageByDay.value, [day]: (pendingUsageByDay.value[day] || 0) + milliseconds }
  }
  flushPromise = (async () => {
    for (const [day, milliseconds] of entries) {
      try {
        const stored = await addDailyStudyTime(userId, day, milliseconds)
        pendingUsageByDay.value = { ...pendingUsageByDay.value, [day]: Math.max(0, (pendingUsageByDay.value[day] || 0) - milliseconds) }
        cloudUsageByDay.value = { ...cloudUsageByDay.value, [day]: stored }
        profileError.value = ''
      } catch (error) {
        console.error('오늘의 공부 시간을 저장하지 못했습니다.', error)
        pendingUsageByDay.value = { ...pendingUsageByDay.value, [day]: Math.max(0, (pendingUsageByDay.value[day] || 0) - milliseconds) }
        localUsageByDay.value = { ...localUsageByDay.value, [day]: (localUsageByDay.value[day] || 0) + milliseconds }
        profileError.value = '공부 시간을 계정에 저장하지 못했어요.'
      }
    }
  })().finally(() => {
    flushPromise = null
    lastFlushAt = Date.now()
  })
  return flushPromise
}

async function loadProfileForUser(user) {
  const request = ++profileRequest
  profileLoading.value = true
  profileError.value = ''
  try {
    let profile = await loadStudyProfile(user.uid)
    if (!profile.historyBackfilled) {
      await backfillHistoricalStudyTime(user.uid)
      profile = await loadStudyProfile(user.uid)
    }
    if (request !== profileRequest || currentUser.value?.uid !== user.uid) return
    const usage = { ...(profile.dailyUsage || {}) }
    const day = kstDayKey(Date.now())
    if (typeof usage[day] !== 'number') usage[day] = await backfillTodayFromRecords(user.uid, day)
    if (request !== profileRequest || currentUser.value?.uid !== user.uid) return
    cloudUsageByDay.value = usage
    homeProfile.value = {
      nickname: typeof profile.homeProfile?.nickname === 'string' ? profile.homeProfile.nickname : '',
      greeting: typeof profile.homeProfile?.greeting === 'string' ? profile.homeProfile.greeting : '',
      characterId: characterOptions.some(option => option.id === profile.homeProfile?.characterId) ? profile.homeProfile.characterId : 'default',
    }
    savedRoomLayout.value = validRoomObjectLayout(profile.roomObjectLayout)
    draftRoomLayout.value = { ...savedRoomLayout.value }
    const loadedGrowth = await initializeRoomGrowth(user.uid, isAtDesk.value ? {} : usage)
    if (request !== profileRequest || currentUser.value?.uid !== user.uid) return
    roomGrowth.value = loadedGrowth
    if (guestGrowthXp.value > 0) {
      const transferred = await awardRoomGrowthXp(user.uid, guestGrowthTransferId, guestGrowthXp.value)
      if (request !== profileRequest || currentUser.value?.uid !== user.uid) return
      if (transferred) roomGrowth.value = transferred
      guestGrowthXp.value = 0
    }
  } catch (error) {
    console.error('공부 현황을 불러오지 못했습니다.', error)
    profileError.value = '공부 현황을 불러오지 못했어요.'
  } finally {
    if (request === profileRequest) {
      profileLoading.value = false
      void flushDailyUsage()
      if (isAtDesk.value && staminaRemainingMs.value <= 0) completeStudy('stamina')
    }
  }
}

async function loadPlanForToday() {
  const request = ++planRequest
  const dayKey = todayKey.value
  const userId = currentUser.value?.uid
  const dataVersion = getPlanDayVersion(dayKey, userId)
  planError.value = ''
  if (dailyPlanDialog.value?.open && selectedPlanDayKey.value === dayKey) {
    detailPlanItems.value = []
    detailPlanLoading.value = true
    detailPlanError.value = ''
  }
  if (!userId) {
    planItems.value = [...(guestPlansByDay.value[dayKey] || [])]
    planLoading.value = false
    if (dailyPlanDialog.value?.open && selectedPlanDayKey.value === dayKey) {
      detailPlanItems.value = [...planItems.value]
      detailPlanLoading.value = false
      detailPlanError.value = ''
    }
    return
  }
  planLoading.value = true
  planItems.value = []
  try {
    const items = await loadDailyPlan(userId, dayKey)
    if (request !== planRequest || currentUser.value?.uid !== userId || todayKey.value !== dayKey || getPlanDayVersion(dayKey, userId) !== dataVersion) return
    planItems.value = items
    if (dailyPlanDialog.value?.open && selectedPlanDayKey.value === dayKey) detailPlanItems.value = [...items]
  } catch (error) {
    console.error('오늘의 계획을 불러오지 못했습니다.', error)
    if (request === planRequest) {
      planError.value = '오류가 발생했습니다. 새로고침해주세요'
      if (dailyPlanDialog.value?.open && selectedPlanDayKey.value === dayKey) detailPlanError.value = planError.value
    }
  } finally {
    if (request === planRequest) {
      planLoading.value = false
      if (dailyPlanDialog.value?.open && selectedPlanDayKey.value === dayKey) detailPlanLoading.value = false
    }
  }
}

function getPlanDayVersion(dayKey, userId = currentUser.value?.uid) {
  return planDayVersions.value[`${userId || 'guest'}:${dayKey}`] || 0
}

function bumpPlanDayVersion(dayKey, userId = currentUser.value?.uid) {
  const versionKey = `${userId || 'guest'}:${dayKey}`
  planDayVersions.value = { ...planDayVersions.value, [versionKey]: (planDayVersions.value[versionKey] || 0) + 1 }
}

function applyPlanItems(dayKey, items, userId = currentUser.value?.uid) {
  const snapshot = items.map(item => ({ ...item }))
  bumpPlanDayVersion(dayKey, userId)
  if (dayKey === todayKey.value) planItems.value = snapshot
  if (dayKey === selectedPlanDayKey.value) detailPlanItems.value = snapshot
  return snapshot
}

function setPlanSaveError(dayKey, userId) {
  const message = '오류가 발생했습니다. 새로고침해주세요'
  if (currentUser.value?.uid !== userId) return
  if (dayKey === todayKey.value) planError.value = message
  if (dayKey === selectedPlanDayKey.value) detailPlanError.value = message
}

function queuePlanSave(dayKey, userId, operation) {
  planSavingCounts.value = { ...planSavingCounts.value, [dayKey]: (planSavingCounts.value[dayKey] || 0) + 1 }
  if (dayKey === todayKey.value) planError.value = ''
  if (dayKey === selectedPlanDayKey.value) detailPlanError.value = ''
  planSaveQueue = planSaveQueue.catch(() => {}).then(operation).catch(error => {
    if (error?.code === 'daily-plan/destination-limit') {
      if (selectedPlanDayKey.value === dayKey) planFormMessage.value = error.message
    } else {
      console.error('오늘의 계획 저장에 실패했습니다.', error)
      setPlanSaveError(dayKey, userId)
    }
  }).finally(() => {
    const remaining = Math.max(0, (planSavingCounts.value[dayKey] || 1) - 1)
    const nextCounts = { ...planSavingCounts.value }
    if (remaining) nextCounts[dayKey] = remaining
    else delete nextCounts[dayKey]
    planSavingCounts.value = nextCounts
  })
  return planSaveQueue
}

function persistPlan(dayKey, items) {
  const userId = currentUser.value?.uid
  const snapshot = items.map(item => ({ ...item }))
  if (!userId) {
    guestPlansByDay.value = { ...guestPlansByDay.value, [dayKey]: snapshot }
    return Promise.resolve()
  }
  return queuePlanSave(dayKey, userId, async () => {
    await saveDailyPlan(userId, dayKey, snapshot)
    bumpPlanDayVersion(dayKey, userId)
  })
}

async function loadSelectedPlan(dayKey) {
  const request = ++detailPlanRequest
  const userId = currentUser.value?.uid
  const dataVersion = getPlanDayVersion(dayKey, userId)
  selectedPlanDayKey.value = dayKey
  detailPlanError.value = ''
  planFormMessage.value = ''
  editingPlanId.value = null
  if (dayKey === todayKey.value && planLoading.value) {
    detailPlanItems.value = []
    detailPlanLoading.value = true
    return
  }
  if (dayKey === todayKey.value) {
    detailPlanItems.value = [...planItems.value]
    detailPlanLoading.value = false
    detailPlanError.value = planError.value
    return
  }
  if (!userId) {
    detailPlanItems.value = [...(guestPlansByDay.value[dayKey] || [])]
    detailPlanLoading.value = false
    return
  }
  detailPlanLoading.value = true
  detailPlanItems.value = []
  try {
    const items = await loadDailyPlan(userId, dayKey)
    if (request !== detailPlanRequest || currentUser.value?.uid !== userId || selectedPlanDayKey.value !== dayKey || getPlanDayVersion(dayKey, userId) !== dataVersion) return
    detailPlanItems.value = items
    if (dayKey === todayKey.value) planItems.value = [...items]
  } catch (error) {
    console.error('선택한 날짜의 계획을 불러오지 못했습니다.', error)
    if (request === detailPlanRequest) detailPlanError.value = '오류가 발생했습니다. 새로고침해주세요'
  } finally {
    if (request === detailPlanRequest) detailPlanLoading.value = false
  }
}

function openDailyPlanDialog() {
  selectedPlanDayKey.value = todayKey.value
  detailPlanItems.value = [...planItems.value]
  detailPlanLoading.value = planLoading.value
  detailPlanError.value = planError.value
  planCalendarMonth.value = todayKey.value.slice(0, 7)
  planCalendarOpen.value = false
  planFormMessage.value = ''
  newPlanLabel.value = ''
  dailyPlanDialog.value?.showModal()
}

function togglePlanCalendar() {
  if (planCalendarOpen.value) {
    planCalendarOpen.value = false
    return
  }
  planCalendarMonth.value = selectedPlanDayKey.value.slice(0, 7)
  planCalendarOpen.value = true
}

function shiftPlanCalendarMonth(amount) {
  const [year, month] = planCalendarMonth.value.split('-').map(Number)
  planCalendarMonth.value = new Date(Date.UTC(year, month - 1 + amount, 1)).toISOString().slice(0, 7)
}

function choosePlanDate(dayKey) {
  planCalendarOpen.value = false
  if (dayKey !== selectedPlanDayKey.value) void loadSelectedPlan(dayKey)
}

function planDateInputId(itemId) {
  return `plan-edit-${String(itemId).replace(/[^a-zA-Z0-9_-]/g, '-')}`
}

function changePlanItemDone(dayKey, items, id) {
  const nextItems = items.map(item => item.id === id ? { ...item, done: !item.done } : item)
  const snapshot = applyPlanItems(dayKey, nextItems)
  void persistPlan(dayKey, snapshot)
}

function addPlanItem() {
  const label = newPlanLabel.value.trim()
  planFormMessage.value = ''
  if (!label || detailPlanLoading.value || detailPlanError.value) return
  if (detailPlanItems.value.length >= MAX_DAILY_PLAN_ITEMS) {
    planFormMessage.value = `하루 최대 ${MAX_DAILY_PLAN_ITEMS}개까지 등록할 수 있어요.`
    return
  }
  const item = { id: globalThis.crypto?.randomUUID?.() || `plan-${Date.now()}-${Math.random().toString(36).slice(2)}`, label: label.slice(0, MAX_DAILY_PLAN_TITLE_LENGTH), done: false }
  const nextItems = applyPlanItems(selectedPlanDayKey.value, [...detailPlanItems.value, item])
  newPlanLabel.value = ''
  void persistPlan(selectedPlanDayKey.value, nextItems)
}

function beginPlanEdit(item) {
  editingPlanId.value = item.id
  editPlanLabel.value = item.label
  planFormMessage.value = ''
}

function savePlanEdit(item) {
  const label = editPlanLabel.value.trim()
  if (!label) {
    planFormMessage.value = '할 일 제목을 입력해 주세요.'
    return
  }
  const nextItems = detailPlanItems.value.map(current => current.id === item.id
    ? { ...current, label: label.slice(0, MAX_DAILY_PLAN_TITLE_LENGTH) }
    : current)
  const snapshot = applyPlanItems(selectedPlanDayKey.value, nextItems)
  editingPlanId.value = null
  editPlanLabel.value = ''
  planFormMessage.value = ''
  void persistPlan(selectedPlanDayKey.value, snapshot)
}

function cancelPlanEdit() {
  editingPlanId.value = null
  editPlanLabel.value = ''
  planFormMessage.value = ''
}

function requestPlanConfirmation(action, item) {
  planConfirmation.value = { action, itemId: item.id, label: item.label }
  planConfirmDialog.value?.showModal()
}

function closePlanConfirmation() {
  planConfirmDialog.value?.close()
  planConfirmation.value = null
}

function nextPlanDayKey(dayKey) {
  const [year, month, day] = dayKey.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10)
}

function confirmPlanAction() {
  const confirmation = planConfirmation.value
  if (!confirmation) return
  closePlanConfirmation()
  const sourceDayKey = selectedPlanDayKey.value
  const sourceItems = detailPlanItems.value
  if (confirmation.action === 'delete') {
    const nextItems = applyPlanItems(sourceDayKey, sourceItems.filter(item => item.id !== confirmation.itemId))
    void persistPlan(sourceDayKey, nextItems)
    return
  }

  const destinationDayKey = nextPlanDayKey(sourceDayKey)
  const userId = currentUser.value?.uid
  if (!userId) {
    const destinationItems = destinationDayKey === todayKey.value
      ? planItems.value
      : guestPlansByDay.value[destinationDayKey] || []
    if (destinationItems.length >= MAX_DAILY_PLAN_ITEMS) {
      planFormMessage.value = `다음 날짜의 계획이 최대 ${MAX_DAILY_PLAN_ITEMS}개라 미룰 수 없어요.`
      return
    }
    const item = sourceItems.find(candidate => candidate.id === confirmation.itemId)
    if (!item) return
    const nextSourceItems = sourceItems.filter(candidate => candidate.id !== confirmation.itemId)
    const nextDestinationItems = [...destinationItems, item]
    guestPlansByDay.value = { ...guestPlansByDay.value, [sourceDayKey]: nextSourceItems, [destinationDayKey]: nextDestinationItems }
    applyPlanItems(sourceDayKey, nextSourceItems)
    if (destinationDayKey === todayKey.value) planItems.value = nextDestinationItems
    planFormMessage.value = ''
    return
  }

  queuePlanSave(sourceDayKey, userId, async () => {
    const result = await moveDailyPlanItem(userId, sourceDayKey, destinationDayKey, confirmation.itemId)
    if (currentUser.value?.uid !== userId) return
    applyPlanItems(sourceDayKey, result.sourceItems, userId)
    applyPlanItems(destinationDayKey, result.destinationItems, userId)
    if (selectedPlanDayKey.value === sourceDayKey) planFormMessage.value = ''
  })
}

watch([todayKey, () => currentUser.value?.uid], () => {
  void loadPlanForToday()
  if (dailyPlanDialog.value?.open && selectedPlanDayKey.value !== todayKey.value) {
    void loadSelectedPlan(selectedPlanDayKey.value)
  }
}, { flush: 'sync' })

async function awardCurrentSessionGrowth() {
  if (roomGrowthAwarded || roomGrowthAwardRequest || sessionUsedMs.value <= 0) return roomGrowthAwardRequest
  const milliseconds = sessionUsedMs.value
  const sessionId = studyRecordId
  const userId = currentUser.value?.uid
  if (!userId) {
    guestGrowthXp.value += milliseconds
    roomGrowth.value = { ...roomGrowth.value, xpMs: roomGrowth.value.xpMs + milliseconds }
    roomGrowthAwarded = true
    return
  }
  roomGrowthBusy.value = true
  roomGrowthError.value = ''
  roomGrowthErrorKind.value = ''
  roomGrowthAwardRequest = awardRoomGrowthXp(userId, sessionId, milliseconds)
  try {
    const result = await roomGrowthAwardRequest
    if (currentUser.value?.uid === userId && result) roomGrowth.value = result
    roomGrowthAwarded = true
  } catch (error) {
    console.error('방 성장 시간을 저장하지 못했습니다.', error)
    roomGrowthError.value = '성장 시간을 저장하지 못했어요. 다시 시도해 주세요.'
    roomGrowthErrorKind.value = 'award'
  } finally {
    roomGrowthAwardRequest = null
    roomGrowthBusy.value = false
  }
}

async function levelUpRoom() {
  if (!roomCanLevelUp.value || roomGrowthBusy.value) return
  roomGrowthBusy.value = true
  roomGrowthError.value = ''
  roomGrowthErrorKind.value = ''
  try {
    if (currentUser.value) {
      const userId = currentUser.value.uid
      const result = await applyRoomLevelUp(userId)
      if (currentUser.value?.uid === userId) roomGrowth.value = result
    }
    else roomGrowth.value = { ...roomGrowth.value, level: roomGrowth.value.level + 1 }
  } catch (error) {
    console.error('방 레벨업에 실패했습니다.', error)
    roomGrowthError.value = '레벨업을 적용하지 못했어요. 다시 눌러 주세요.'
    roomGrowthErrorKind.value = 'level'
  } finally { roomGrowthBusy.value = false }
}

function beginRoomEdit() {
  draftRoomLayout.value = { ...savedRoomLayout.value }
  roomLayoutError.value = ''
  roomEditMode.value = true
}

function roomObjectPoint(level) {
  if (draggingRoomObject.value?.level === level) return draggingRoomObject.value
  return roomLayout.value[level] || { x: 74, y: 70 }
}

function roomObjectStyle(level) {
  const point = roomObjectPoint(level)
  const { left, top, size } = roomArtBounds.value
  return { left: `${left + point.x * size / 100}px`, top: `${top + point.y * size / 100}px`, width: `${size * .36}px` }
}

function startRoomObjectDrag(event, level, fromTray = false) {
  if (!roomEditMode.value || roomLayoutSaving.value) return
  event.preventDefault()
  event.currentTarget.setPointerCapture(event.pointerId)
  draggingRoomObject.value = { level, fromTray, ...roomObjectPoint(level) }
}

function moveRoomObjectDrag(event) {
  if (!draggingRoomObject.value || !roomStageElement.value) return
  const rect = roomStageElement.value.getBoundingClientRect()
  const { left, top, size } = roomArtBounds.value
  if (!size) return
  draggingRoomObject.value = {
    ...draggingRoomObject.value,
    x: Math.max(0, Math.min(100, (event.clientX - rect.left - left) / size * 100)),
    y: Math.max(0, Math.min(100, (event.clientY - rect.top - top) / size * 100)),
  }
}

function finishRoomObjectDrag(event) {
  const dragging = draggingRoomObject.value
  if (!dragging || !roomStageElement.value) return
  const rect = roomStageElement.value.getBoundingClientRect()
  const { left, top, size } = roomArtBounds.value
  const inside = event.clientX >= rect.left + left && event.clientX <= rect.left + left + size && event.clientY >= rect.top + top && event.clientY <= rect.top + top + size
  const tray = roomTrayElement.value?.getBoundingClientRect()
  const outsideTray = !tray || event.clientX < tray.left || event.clientX > tray.right || event.clientY < tray.top || event.clientY > tray.bottom
  if (inside && outsideTray) draftRoomLayout.value = { ...draftRoomLayout.value, [dragging.level]: { x: dragging.x, y: dragging.y } }
  draggingRoomObject.value = null
}

async function finishRoomEdit() {
  if (roomLayoutSaving.value) return
  roomLayoutSaving.value = true
  roomLayoutError.value = ''
  try {
    const next = validRoomObjectLayout(draftRoomLayout.value)
    const userId = currentUser.value?.uid
    if (userId) await saveRoomObjectLayout(userId, next)
    if (userId && currentUser.value?.uid !== userId) return
    savedRoomLayout.value = next
    roomEditMode.value = false
  } catch (error) {
    console.error('방 오브젝트 배치를 저장하지 못했습니다.', error)
    roomLayoutError.value = '배치를 저장하지 못했어요. 다시 시도해 주세요.'
  } finally { roomLayoutSaving.value = false }
}

function openProfileEdit() {
  if (!currentUser.value) {
    nicknameDraft.value = ''
    greetingDraft.value = guestGreeting
    profileEditError.value = '로그인하면 작업공간 이름과 인사말을 저장할 수 있어요.'
    profileEditDialog.value?.showModal()
    return
  }
  nicknameDraft.value = displayNickname.value
  greetingDraft.value = homeProfile.value.greeting
  profileEditError.value = ''
  profileEditDialog.value?.showModal()
}

function openCharacterEdit() {
  characterError.value = ''
  characterDialog.value?.showModal()
}

async function saveProfileEdit() {
  const userId = currentUser.value?.uid
  const nickname = nicknameDraft.value.trim()
  const greeting = greetingDraft.value.trim()
  if (!userId || !nickname || !greeting || profileSaving.value) return
  profileSaving.value = true
  profileEditError.value = ''
  try {
    const next = { ...homeProfile.value, nickname, greeting }
    await saveHomeProfile(userId, next)
    if (currentUser.value?.uid === userId) {
      homeProfile.value = next
      profileEditDialog.value?.close()
    }
  } catch (error) {
    console.error('프로필 저장에 실패했습니다.', error)
    profileEditError.value = '프로필을 저장하지 못했어요. 다시 시도해 주세요.'
  } finally { profileSaving.value = false }
}

async function chooseCharacter(characterId) {
  const userId = currentUser.value?.uid
  if (characterSaving.value || !characterOptions.some(option => option.id === characterId)) return
  if (!userId) {
    homeProfile.value = { ...homeProfile.value, characterId }
    characterDialog.value?.close()
    return
  }
  characterSaving.value = true
  characterError.value = ''
  try {
    const next = { ...homeProfile.value, characterId }
    await saveHomeProfile(userId, next)
    if (currentUser.value?.uid === userId) {
      homeProfile.value = next
      characterDialog.value?.close()
    }
  } catch (error) {
    console.error('캐릭터 저장에 실패했습니다.', error)
    characterError.value = '캐릭터를 저장하지 못했어요. 다시 시도해 주세요.'
  } finally { characterSaving.value = false }
}

function trackStudyEnd(reason) {
  trackStudyEvent('study_end', {
    end_reason: reason,
    target_minutes: session.value.minutes,
    studied_seconds: Math.floor(sessionUsedMs.value / 1000),
  })
}

function completeStudy(reason) {
  if (phase.value !== 'studying') return
  window.clearInterval(clockInterval)
  lastActiveAt = null
  trackStudyEnd(reason)
  paused.value = false
  remainingMs.value = 0
  deadline = 0
  phase.value = 'home'
  void awardCurrentSessionGrowth()
  void flushDailyUsage()
}

function endStudy() {
  if (phase.value !== 'studying') return
  if (!paused.value) {
    const now = Date.now()
    const result = creditActiveTime(Math.min(now, deadline))
    clockNow.value = now
    if (result.capped || staminaRemainingMs.value <= 0) { completeStudy('stamina'); return }
    if (deadline <= now) { completeStudy('time'); return }
  }
  completeStudy('manual')
}

function updateStudyClock() {
  const now = Date.now()
  if (!paused.value && phase.value === 'studying') {
    const result = creditActiveTime(Math.min(now, deadline))
    clockNow.value = now
    if (result.capped || staminaRemainingMs.value <= 0) completeStudy('stamina')
    else if (deadline <= now) completeStudy('time')
    else if (currentUser.value && now - lastFlushAt >= 300_000) void flushDailyUsage()
  } else clockNow.value = now
}
function startStudyClock() {
  window.clearInterval(clockInterval)
  clockInterval = window.setInterval(updateStudyClock, 250)
}
function prepareAwayAlert() {
  const AudioContextType = window.AudioContext || window.webkitAudioContext
  if (!AudioContextType) return
  awayAudioContext ||= new AudioContextType()
  if (awayAudioContext.state === 'suspended') awayAudioContext.resume().catch(() => {})
}
function playAwayAlert() {
  if (!awayAudioContext) return
  const playChime = () => {
    if (awayAudioContext.state !== 'running') return
    const now = awayAudioContext.currentTime
    for (let pulse = 0; pulse < 3; pulse += 1) {
      for (const [tone, frequency] of [880, 660].entries()) {
        const oscillator = awayAudioContext.createOscillator()
        const volume = awayAudioContext.createGain()
        const startsAt = now + pulse * 0.52 + tone * 0.18
        oscillator.type = 'triangle'
        oscillator.frequency.setValueAtTime(frequency, startsAt)
        volume.gain.setValueAtTime(0.0001, startsAt)
        volume.gain.exponentialRampToValueAtTime(0.09, startsAt + 0.015)
        volume.gain.exponentialRampToValueAtTime(0.0001, startsAt + 0.2)
        oscillator.connect(volume)
        volume.connect(awayAudioContext.destination)
        oscillator.start(startsAt)
        oscillator.stop(startsAt + 0.22)
      }
    }
  }
  if (awayAudioContext.state === 'suspended') awayAudioContext.resume().then(playChime).catch(() => {})
  else playChime()
}
function showAwayTabIndicator() {
  document.title = '⏸️ 타이머 멈춤 · Study with Mini'
  awayFaviconLink = document.querySelector('link[rel~="icon"]')
  if (awayFaviconLink) {
    originalFaviconHref = awayFaviconLink.href
  } else {
    awayFaviconLink = document.createElement('link')
    awayFaviconLink.rel = 'icon'
    document.head.append(awayFaviconLink)
    createdAwayFavicon = true
  }
  awayFaviconLink.href = awayFavicon
}
function clearAwayTabIndicator() {
  document.title = baseDocumentTitle
  if (createdAwayFavicon) awayFaviconLink?.remove()
  else if (awayFaviconLink && originalFaviconHref) awayFaviconLink.href = originalFaviconHref
  awayFaviconLink = null
  originalFaviconHref = ''
  createdAwayFavicon = false
}
function handleVisibilityChange() {
  pageVisible.value = document.visibilityState === 'visible'
  if (document.visibilityState === 'hidden') {
    if (phase.value === 'studying' && !paused.value && !awayDialog.value?.open && awayStartedAt === null) {
      const now = Date.now()
      const result = creditActiveTime(Math.min(now, deadline))
      clockNow.value = now
      if (result.capped || staminaRemainingMs.value <= 0) { completeStudy('stamina'); return }
      if (deadline <= now) { completeStudy('time'); return }
      awayStartedAt = now
      remainingMs.value = Math.max(0, deadline - now)
      lastActiveAt = null
      paused.value = true
      trackStudyEvent('study_pause', { reason: 'tab_away' })
      showAwayTabIndicator()
      playAwayAlert()
      void flushDailyUsage()
    }
    return
  }
  if (awayStartedAt === null) return
  const returnedAt = Date.now()
  const duration = returnedAt - awayStartedAt
  awayReturnInterval = { start: awayStartedAt, end: returnedAt }
  awayStartedAt = null
  clearAwayTabIndicator()
  clockNow.value = returnedAt
  awayDurationMs.value = duration
  awayDialog.value?.showModal()
}
function continueAfterAway(includeAwayTime) {
  const awayTime = awayDurationMs.value
  let capped = false
  if (includeAwayTime && awayReturnInterval) {
    const end = awayReturnInterval.start + Math.min(awayTime, remainingMs.value)
    const result = creditStudyInterval(awayReturnInterval.start, end)
    remainingMs.value = Math.max(0, remainingMs.value - result.credited)
    capped = result.capped
  }
  awayReturnInterval = null
  const now = Date.now()
  clockNow.value = now
  awayDialog.value?.close()
  if (capped || staminaRemainingMs.value <= 0) { completeStudy('stamina'); return }
  if (remainingMs.value <= 0) {
    completeStudy('time')
    return
  }
  deadline = now + remainingMs.value
  paused.value = false
  phase.value = 'studying'
  lastActiveAt = now
  trackStudyEvent('study_resume', { reason: 'tab_away' })
  startStudyClock()
  void flushDailyUsage()
}
function clearAwayDuration() {
  awayDurationMs.value = 0
}

function previewStudy(values) {
  if (!canStartStudy.value || values.minutes > maxStudyMinutes.value) return
  const alreadyInCafe = isCafeScene.value
  prepareAwayAlert()
  studyRecordId = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`
  roomGrowthAwarded = false
  session.value = values
  session.value = { goal: '', minutes: values.minutes, reward: values.reward }
  paused.value = false
  sessionUsedMs.value = 0
  remainingMs.value = values.minutes * 60_000
  if (alreadyInCafe) {
    phase.value = 'studying'
    clockNow.value = Date.now()
    deadline = clockNow.value + remainingMs.value
    lastActiveAt = clockNow.value
    startStudyClock()
    trackStudyEvent('study_start', { target_minutes: values.minutes })
    return
  }
  phase.value = 'teleporting'
  teleportTimeout = window.setTimeout(() => {
    phase.value = 'studying'
    const startedAt = Date.now()
    deadline = startedAt + remainingMs.value
    lastActiveAt = startedAt
    startStudyClock()
    trackStudyEvent('study_start', { target_minutes: values.minutes })
  }, 1120)
}
function togglePause() {
  if (!isAtDesk.value) return
  if (paused.value) {
    deadline = Date.now() + remainingMs.value
    paused.value = false
    trackStudyEvent('study_resume', { reason: 'manual' })
    lastActiveAt = Date.now()
  } else {
    const now = Date.now()
    const result = creditActiveTime(Math.min(now, deadline))
    if (result.capped || staminaRemainingMs.value <= 0) { completeStudy('stamina'); return }
    remainingMs.value = Math.max(0, deadline - now)
    lastActiveAt = null
    paused.value = true
    trackStudyEvent('study_pause', { reason: 'manual' })
    void flushDailyUsage()
  }
  clockNow.value = Date.now()
}
function togglePlanItem(id) {
  changePlanItemDone(todayKey.value, planItems.value, id)
}
async function handleLogin() {
  if (isLoggingIn.value || currentUser.value) return
  isLoggingIn.value = true
  loginMessage.value = ''
  loginErrorCode.value = ''
  try {
    const credential = await signInWithGoogle()
    loginMessage.value = `${credential.user.displayName || 'Google 계정'}으로 로그인했어요.`
  } catch (error) {
    console.error('로그인에 실패했습니다.', error)
    loginErrorCode.value = error?.code || ''
    loginMessage.value = error?.code === 'auth/unauthorized-domain'
      ? '현재 주소는 Google 로그인에 허용되지 않았어요.'
      : '로그인하지 못했어요. 다시 시도해 주세요.'
  } finally {
    isLoggingIn.value = false
  }
}
async function handleAuthButton() {
  if (!currentUser.value) {
    await handleLogin()
    return
  }
  isLoggingIn.value = true
  loginMessage.value = ''
  try {
    await signOutUser()
    loginMessage.value = '로그아웃했어요.'
  } catch (error) {
    console.error('로그아웃에 실패했습니다.', error)
    loginMessage.value = '로그아웃하지 못했어요. 다시 시도해 주세요.'
  } finally {
    isLoggingIn.value = false
  }
}
onMounted(() => {
  updateRoomArtBounds()
  if (typeof ResizeObserver !== 'undefined' && roomStageElement.value) {
    roomStageObserver = new ResizeObserver(updateRoomArtBounds)
    roomStageObserver.observe(roomStageElement.value)
  }
  baseDocumentTitle = document.title || 'Study with Mini'
  document.addEventListener('visibilitychange', handleVisibilityChange)
  wallClockInterval = window.setInterval(() => {
    const previousDay = todayKey.value
    clockNow.value = Date.now()
    if (todayKey.value !== previousDay && currentUser.value) void loadProfileForUser(currentUser.value)
  }, 1000)
  try {
    stopWatchingAuth = watchAuth(user => {
      if (currentUser.value?.uid !== user?.uid) {
        homeProfile.value = { nickname: '', greeting: '', characterId: 'default' }
        savedRoomLayout.value = {}
        draftRoomLayout.value = {}
        roomEditMode.value = false
        draggingRoomObject.value = null
        profileEditDialog.value?.close()
        characterDialog.value?.close()
        cloudUsageByDay.value = {}
        roomGrowth.value = { xpMs: guestGrowthXp.value, level: 1 }
        roomGrowthError.value = ''
        roomGrowthErrorKind.value = ''
      }
      currentUser.value = user
      authReady.value = true
      if (user) void loadProfileForUser(user)
      else { profileRequest += 1; profileLoading.value = false }
      if (user) loginMessage.value = `${user.displayName || user.email || 'Google 계정'}으로 로그인했어요.`
      else loginMessage.value = ''

    })
  } catch (error) {
    console.warn('로그인 상태를 확인하지 못했습니다.', error)
    authReady.value = true
  }
})
onBeforeUnmount(() => {
  roomStageObserver?.disconnect()
  if (isAtDesk.value && !paused.value) creditActiveTime(Math.min(Date.now(), deadline))
  void flushDailyUsage()
  bgmPlayer.destroy()
  window.clearTimeout(bgmMenuTimeout)
  window.clearTimeout(teleportTimeout)
  window.clearInterval(clockInterval)
  window.clearInterval(wallClockInterval)
  document.removeEventListener('visibilitychange', handleVisibilityChange)
  stopWatchingAuth?.()
  clearAwayTabIndicator()
  awayAudioContext?.close().catch(() => {})
})
</script>

<template>
  <main class="workspace" :class="{ 'is-entrance': phase === 'entrance', 'is-studying': isAtDesk, 'has-study-scene': isCafeScene }">
    <h1 class="sr-only">Study with Mini — 나의 공부 공간</h1>
    <header v-if="isCafeScene" class="workspace-header">
      <span class="header-sky-art" aria-hidden="true"></span>
      <div class="workspace-logo"><span class="workspace-logo-mark" aria-hidden="true"><img src="/assets/ui/components/logo-home.png" alt="" /></span><strong>Study with Mini</strong></div>
      <span class="workspace-header-copy">나만의 목표 달성을 위해 조금씩 꾸준히 나아가는 공간</span>
      <div class="header-bgm" aria-label="배경 음악">
        <span class="header-bgm-sprite is-note" aria-hidden="true"></span><span class="header-bgm-track">{{ selectedBgmTrack.name }}</span>
        <button class="header-bgm-control" type="button" aria-label="이전 곡" @click="changeBgmTrack(-1)"><span class="header-bgm-sprite is-previous" aria-hidden="true"></span></button>
        <button class="header-bgm-control" type="button" :aria-label="bgmEnabled ? '음악 정지' : '음악 재생'" @click="bgmEnabled ? stopBgm() : playBgm()"><span class="header-bgm-sprite" :class="bgmEnabled ? 'is-pause' : 'is-play'" aria-hidden="true"></span></button>
        <button class="header-bgm-control" type="button" aria-label="다음 곡" @click="changeBgmTrack(1)"><span class="header-bgm-sprite is-next" aria-hidden="true"></span></button>
        <button class="header-bgm-control" type="button" :aria-label="bgmAudible ? '음악 음소거' : '음악 소리 켜기'" @click="bgmAudible ? stopBgm() : playBgm()"><span class="header-bgm-sprite" :class="bgmAudible ? 'is-volume' : 'is-muted'" aria-hidden="true"></span></button>
      </div>
    </header>
    <aside v-if="isCafeScene" class="study-rail" aria-label="프로필">
    <section class="home-profile" aria-label="내 프로필">
      <div class="home-profile-card">
      <button v-if="currentUser" class="home-profile-name is-editable" type="button" aria-label="프로필 수정" @click="openProfileEdit"><span class="home-profile-pin" aria-hidden="true"><img src="/assets/ui/components/icon-pin.png" alt="" /></span><strong>{{ workspaceName }}</strong></button>
      <button v-else class="home-profile-name is-editable" type="button" aria-label="작업공간 이름 수정" @click="openProfileEdit"><span class="home-profile-pin" aria-hidden="true"><img src="/assets/ui/components/icon-pin.png" alt="" /></span><strong>{{ workspaceName }}</strong></button>
      <div class="home-profile-main">
        <button class="home-profile-character" type="button" aria-label="캐릭터 변경" @click="openCharacterEdit"><span class="character-portrait home-profile-character-portrait" :style="characterSpriteStyle(profileCharacter.spriteIndex)" aria-hidden="true"></span></button>
        <button v-if="currentUser" class="home-profile-greeting is-editable" type="button" aria-label="프로필 수정" @click="openProfileEdit">{{ displayGreeting }}</button>
        <p v-else class="home-profile-greeting">{{ displayGreeting }}</p>
      </div>
      </div>
      <div class="home-profile-date"><span class="home-profile-calendar" aria-hidden="true"><img src="/assets/ui/components/icon-calendar.png" alt="" /></span><time :datetime="todayKey">{{ todayDateLabel }}</time><span class="home-profile-date-divider" aria-hidden="true"></span><time :datetime="new Date(clockNow).toISOString()">{{ koreaTimeLabel }}</time></div>
      <p v-if="profileError" class="home-profile-error" role="alert">{{ profileError }} <button v-if="currentUser" type="button" @click="loadProfileForUser(currentUser)">다시 시도</button></p>
    </section>
    <button v-if="currentUser" class="feedback-open-button" type="button" aria-label="개선/버그 제보" title="개선/버그 제보" @click="feedbackDialog.open($event.currentTarget)"><img src="/assets/ui/components/button-feedback.png" alt="" aria-hidden="true" /></button>
    </aside>
    <section class="library-pane" aria-label="공부 공간">
    <div ref="roomStageElement" class="library-stage" :class="[`is-${phase}`, isCafeScene ? 'is-growth-room' : '', isCafeScene ? `room-stage-${roomIndex(roomGrowth.level) + 1}` : '', isCafeScene ? `is-${sceneTime}` : '']">
      <img v-if="phase === 'entrance'" class="entrance-cosmos-background" src="/assets/library/entrance-cosmos-background.png" alt="" aria-hidden="true" width="1254" height="1254" fetchpriority="high" draggable="false" />
      <div v-if="phase === 'entrance'" class="entrance-room-group">
        <img class="entrance-room-image" src="/assets/library/entrance-room.png" alt="아늑한 공부방" width="1254" height="1254" fetchpriority="high" draggable="false" />
        <div class="entrance-branding"><h1>Study with Mini</h1><p class="entrance-subtitle">SMALL STEPS, BIG DREAMS</p></div>
        <p class="entrance-footer">하루하루의 기록으로 나만의 방을 성장시키고 목표를 달성해 보세요.</p>
      </div>
      <img v-else class="library-background" :src="studySceneImage"
        :alt="`${roomName} 공부 공간`"
        width="1254" height="1254" fetchpriority="high" draggable="false" />
      <span v-for="level in isCafeScene ? placedRoomLevels : []" :key="level" class="room-placed-object" :class="{ 'is-editing': roomEditMode }" role="img" :aria-label="roomEditMode ? `${roomObjectName(level)} 이동` : roomObjectName(level)" :style="{ ...roomObjectStyle(level), ...roomObjectSpriteStyle(level) }" @pointerdown="startRoomObjectDrag($event, level)" @pointermove="moveRoomObjectDrag" @pointerup="finishRoomObjectDrag" @pointercancel="draggingRoomObject = null" />
      <span v-if="draggingRoomObject?.fromTray" class="room-placed-object is-drag-preview" :style="{ ...roomObjectStyle(draggingRoomObject.level), ...roomObjectSpriteStyle(draggingRoomObject.level) }" aria-hidden="true" />
      <div v-if="phase === 'teleporting'" class="portal-light" aria-hidden="true" />
      <div class="fairy-lights" aria-hidden="true"><i v-for="n in 7" :key="n" :style="{ '--i': n }" /></div>
      <div v-if="phase === 'teleporting'" class="door-sprite is-opening" aria-hidden="true" />
      <div v-if="phase === 'teleporting'" class="teleport-effect" aria-hidden="true">
        <span v-for="n in 8" :key="n" :style="{ '--particle': n }">✦</span>
      </div>
      <template v-if="isCafeScene">
        <div class="study-book" :class="{ 'is-paused': paused }" aria-hidden="true" />
        <div class="study-pencil" aria-hidden="true" />
        <div class="studying-character character-sprite" :class="{ 'is-dozing': paused, 'is-sleeping': paused, 'is-studying': !paused }"
          role="img" :aria-label="paused ? '잠시 쉬는 미니' : '방의 의자에 앉아 공부하는 미니'" />
        <div v-if="paused" class="sleep-zzz" aria-hidden="true">
          <span>Z</span><span>z</span><span>z</span>
        </div>
        <img class="study-chair-front" src="/assets/library/study-chair-front.png" alt="" aria-hidden="true" draggable="false" />
      </template>
    </div>
    <div v-if="phase === 'home'" class="room-object-controls">
      <div v-if="nextRoomObjectLevel" ref="roomTrayElement" class="room-object-tray">
        <p>오브젝트를 배치해보세요</p>
        <span class="room-tray-object" role="img" :aria-label="roomObjectName(nextRoomObjectLevel)" :class="{ 'is-editing': roomEditMode }" :style="roomObjectSpriteStyle(nextRoomObjectLevel)" @pointerdown="startRoomObjectDrag($event, nextRoomObjectLevel, true)" @pointermove="moveRoomObjectDrag" @pointerup="finishRoomObjectDrag" @pointercancel="draggingRoomObject = null" />
      </div>
      <button v-if="!roomEditMode" class="room-edit-button" type="button" @click="beginRoomEdit">배치 편집</button>
      <button v-else class="room-edit-button" type="button" :disabled="roomLayoutSaving" @click="finishRoomEdit">{{ roomLayoutSaving ? '저장 중…' : '완료' }}</button>
      <p v-if="roomLayoutError" class="room-layout-error" role="alert">{{ roomLayoutError }}</p>
    </div>
    <section v-if="isCafeScene" class="room-growth-card" :class="{ 'is-ready': roomCanLevelUp }" aria-label="내 방 성장">
      <span class="room-growth-icon" aria-hidden="true"></span>
      <span class="room-growth-divider" aria-hidden="true"></span>
      <div class="room-growth-content">
        <div class="room-growth-card-top"><strong>내 방 성장</strong><span class="room-growth-level">Lv.{{ roomGrowth.level }}</span><span v-if="roomGrowth.level >= 100" class="room-growth-max" aria-label="최고 레벨">Max</span></div>
        <div class="room-growth-card-bottom">
          <div class="room-growth-progress" role="progressbar" :aria-label="roomGrowth.level >= 100 ? '최고 레벨 진행도' : '현재 레벨 진행도'" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="roomProgress" :aria-valuetext="roomProgressLabel"><span :style="{ '--room-progress': `${roomProgress}%` }" /></div>
          <p class="room-growth-time">{{ roomProgressLabel }}</p>
        </div>
      </div>
      <button v-if="roomCanLevelUp" class="room-level-button" type="button" :disabled="roomGrowthBusy" @click="levelUpRoom">{{ roomGrowthBusy ? '적용 중…' : '레벨업' }}</button>
      <p v-if="roomGrowthError" class="room-growth-error" role="status">{{ roomGrowthError }} <button type="button" :disabled="roomGrowthBusy" @click="roomGrowthErrorKind === 'level' ? levelUpRoom() : awardCurrentSessionGrowth()">다시 시도</button></p>
    </section>
    </section>
    <aside class="study-pane" aria-label="타이머와 메뉴">
      <div class="pane-brand"><span class="brand-mark">✦</span><span>Study with Mini</span></div>
      <section v-if="isCafeScene" class="timer-panel timer-card" :class="{ 'is-paused': paused, 'is-running': isAtDesk }" aria-label="타이머">
        <div class="timer-heading home-panel-heading">
          <img class="timer-icon" src="/assets/ui/components/icon-stopwatch.png" alt="" />
          <div class="timer-heading-copy">
            <p class="timer-caption">집중 타이머</p>
          </div>
        </div>
        <div class="timer-display-row">
        <div class="timer-time-controls">
          <button v-if="phase === 'home'" class="timer-minute-adjust timer-minute-decrease" type="button" aria-label="집중 시간 1분 줄이기" :disabled="selectedQuickSeconds <= 60 || !canStartStudy" @click="adjustQuickMinutes(-1)"></button>
          <div v-if="isAtDesk" class="timer-readout" role="timer" :aria-label="`남은 시간 ${timeLabel}`"><p class="timer-digits">{{ timeLabel }}</p></div>
          <div v-else class="timer-readout">
            <input v-if="editingMinutes" ref="minutesInput" v-model="minutesDraft" class="timer-minute-input timer-digits" type="text" inputmode="numeric" placeholder="분:초" aria-label="집중 시간 직접 입력, 분:초" @blur="commitQuickMinutes" @keydown.enter.prevent="commitQuickMinutes" @keydown.esc.prevent="cancelQuickMinutes" /><button v-else class="timer-minute-value timer-digits" type="button" :disabled="!canStartStudy" aria-label="집중 시간 직접 입력" @click="editQuickMinutes">{{ selectedQuickTimeLabel }}</button>
          </div>
          <button v-if="phase === 'home'" class="timer-minute-adjust timer-minute-increase" type="button" aria-label="집중 시간 1분 늘리기" :disabled="selectedQuickSeconds >= maxStudyMinutes * 60 || !canStartStudy" @click="adjustQuickMinutes(1)"></button>
        </div>
        <div class="timer-playback-controls">
          <button class="timer-control-button timer-play" :class="{ 'is-pause-icon': isAtDesk && !paused }" type="button" :disabled="phase === 'home' && !canStartStudy" :aria-label="phase === 'home' ? '공부 시작' : paused ? '공부 재개' : '일시정지'" @click="phase === 'home' ? startQuickStudy() : togglePause()"></button>
          <button class="timer-control-button timer-end" type="button" :disabled="!isAtDesk" aria-label="공부 종료" @click="endStudy"></button>
        </div>
        </div>
        <div v-if="phase === 'home'" class="timer-presets" aria-label="집중 시간 선택">
          <button v-for="minutes in [15, 30, 60]" :key="minutes" type="button" :class="{ 'is-selected': selectedQuickSeconds === minutes * 60 }" :disabled="minutes > maxStudyMinutes" @click="chooseQuickMinutes(minutes)">{{ minutes }}분</button>
        </div>
        <p v-if="isAtDesk && session.reward" class="timer-reward">끝나고 받을 보상 <strong>{{ session.reward }}</strong></p>
      </section>
      <section v-if="isCafeScene" class="rocket-project-panel" aria-label="로켓 프로젝트">
        <div class="rocket-project-open">
          <span class="rocket-project-heading home-panel-heading"><img src="/assets/ui/rocket-project.png" alt="" /><strong>로켓 프로젝트</strong><button type="button" class="detail-open-button" aria-label="로켓 프로젝트 상세 보기" @click="rocketProjectDialog.open()"><img src="/assets/ui/components/button-detail-open.png" alt="" /></button></span>
          <span v-if="rocketProject" class="rocket-project-name">{{ rocketProject.name }} <span aria-hidden="true">│</span> {{ rocketProject.stage }}</span>
          <span v-else class="rocket-project-name rocket-project-empty">진행 중인 프로젝트가 없어요</span>
          <span v-if="rocketProject" class="rocket-project-progress-row"><img src="/assets/ui/rocket-project-under-construction.png" alt="" /><span class="rocket-project-progress-copy"><span>제작 진행률 <strong>{{ rocketProject.progress }}%</strong></span><span class="rocket-project-progress" role="progressbar" aria-label="로켓 제작 진행률" :aria-valuenow="rocketProject.progress" aria-valuemin="0" aria-valuemax="100"><span :style="{ width: `${rocketProject.progress}%` }" /></span></span></span>
        </div>
      </section>
      <section v-if="phase === 'entrance'" class="intro-panel">
        <span class="entrance-house-icon" role="img" aria-label="집"></span>
        <div class="intro-copy">
          <p class="intro-lead">나만의 공부 공간을 만들어 보세요</p>
          <p class="intro-detail">집중한 시간만큼 방이 바뀌어요.<br />오늘의 할 일도<br />함께 남길 수 있어요.</p>
        </div>
        <div class="pane-actions">
          <button class="pixel-button" :disabled="!canStartStudy" @click="beginStudySetup">{{ staminaRemainingMs <= 0 ? '내일 다시 만나요' : profileLoading || !authReady ? '확인 중…' : '시작하기' }}</button>
          <button class="login-button" :disabled="isLoggingIn || !authReady" @click="handleAuthButton">
            {{ isLoggingIn ? (currentUser ? '로그아웃 중…' : '로그인 중…') : currentUser ? '로그아웃' : authReady ? '로그인하기' : '확인 중…' }}
          </button>
        </div>
        <p v-if="loginMessage" class="login-message" role="status">
          {{ loginMessage }}
          <a v-if="loginErrorCode === 'auth/unauthorized-domain' && localhostLoginUrl" :href="localhostLoginUrl">localhost에서 다시 열기</a>
        </p>
      </section>
      <section v-if="isCafeScene" class="daily-plan-panel" aria-labelledby="daily-plan-title">
        <div class="daily-plan-heading home-panel-heading">
          <div><img class="daily-plan-icon" src="/assets/ui/components/icon-daily-plan.png" alt="" /><h2 id="daily-plan-title">오늘의 계획</h2></div>
          <button type="button" class="detail-open-button" aria-label="오늘의 계획 상세 보기" @click="openDailyPlanDialog"><img src="/assets/ui/components/button-detail-open.png" alt="" /></button>
        </div>
        <p v-if="planLoading" class="daily-plan-message">불러오는 중…</p>
        <p v-else-if="planError" class="daily-plan-message" role="status">{{ planError }}</p>
        <p v-else-if="isTodayPlanSaving" class="daily-plan-message" role="status">저장 중</p>
        <p v-else-if="planItems.length === 0" class="daily-plan-message">오늘의 할일을 추가해보세요</p>
        <ul v-else class="daily-plan-list">
          <li v-for="item in planItems" :key="item.id" :class="{ 'is-done': item.done }">
            <label><input type="checkbox" :checked="item.done" @change="togglePlanItem(item.id)" /><span>{{ item.label }}</span></label>
          </li>
        </ul>
      </section>
      <section v-if="isCafeScene && showGuestbookPanel" class="guestbook-panel" aria-labelledby="guestbook-title">
        <div class="guestbook-heading home-panel-heading">
          <span class="guestbook-title-group"><img src="/assets/ui/components/icon-guestbook.png" alt="" /><h2 id="guestbook-title">방명록</h2></span>
          <button type="button" class="detail-open-button" aria-label="방명록 상세 보기" @click="guestbookDialog.showModal()"><img src="/assets/ui/components/button-detail-open.png" alt="" /></button>
        </div>
        <div v-if="guestbookPreview" class="guestbook-entry">
          <img class="guestbook-character" :src="guestbookPreview.characterSrc || '/assets/ui/components/profile-default.png'" alt="" />
          <div class="guestbook-entry-content">
            <strong>{{ guestbookPreview.author }}</strong>
            <time :datetime="guestbookPreview.createdAt">{{ guestbookPreview.timeLabel }}</time>
            <p>{{ guestbookPreview.message }}</p>
          </div>
        </div>
        <p v-else class="guestbook-empty">아직 남겨진 글이 없어요.</p>
      </section>
    </aside>
    <p class="sr-only" role="status">{{ phase === 'teleporting' ? '책상으로 이동하고 있어요.' : isAtDesk ? '공부 타이머가 진행 중입니다.' : '' }}</p>
    <StudySetupDialog ref="setupDialog" :max-minutes="maxStudyMinutes" @start="previewStudy" />
    <RocketProjectDialog ref="rocketProjectDialog" :user="currentUser" @project-change="rocketProject = $event" @login="handleLogin" />
    <FeedbackDialog ref="feedbackDialog" :user="currentUser" :day-key="todayKey" />
    <dialog ref="dailyPlanDialog" class="study-dialog daily-plan-dialog" aria-labelledby="daily-plan-dialog-title">
      <div class="dialog-inner">
        <button type="button" class="dialog-close" aria-label="오늘의 계획 상세 닫기" @click="dailyPlanDialog.close()">×</button>
        <h2 id="daily-plan-dialog-title">오늘의 계획</h2>
        <div class="daily-plan-date-row" :class="{ 'is-calendar-open': planCalendarOpen }">
          <button type="button" class="daily-plan-date-button" aria-label="날짜 변경" :aria-expanded="planCalendarOpen" @click="togglePlanCalendar">
            <time :datetime="selectedPlanDayKey">{{ selectedPlanDateLabel }}</time><span aria-hidden="true">▾</span>
          </button>
          <span class="daily-plan-completion">{{ completedSelectedPlanCount }}/{{ detailPlanItems.length }} 완료</span>
          <div v-if="planCalendarOpen" class="daily-plan-calendar" role="group" aria-label="계획 날짜 선택">
            <div class="daily-plan-calendar-heading">
              <button type="button" aria-label="이전 달" @click="shiftPlanCalendarMonth(-1)">‹</button>
              <strong>{{ planCalendarMonthLabel }}</strong>
              <button type="button" aria-label="다음 달" @click="shiftPlanCalendarMonth(1)">›</button>
            </div>
            <div class="daily-plan-calendar-weekdays" aria-hidden="true">
              <span v-for="weekday in ['일', '월', '화', '수', '목', '금', '토']" :key="weekday">{{ weekday }}</span>
            </div>
            <div class="daily-plan-calendar-grid">
              <button v-for="cell in planCalendarDays" :key="cell.dayKey" type="button" :class="{ 'is-outside-month': !cell.inMonth, 'is-selected': cell.dayKey === selectedPlanDayKey }" :aria-label="`${formatPlanDate(cell.dayKey)} 선택`" :aria-pressed="cell.dayKey === selectedPlanDayKey" @click="choosePlanDate(cell.dayKey)">{{ cell.day }}</button>
            </div>
          </div>
        </div>
        <form class="daily-plan-add-form" @submit.prevent="addPlanItem">
          <label class="sr-only" for="daily-plan-new-item">할 일 추가</label>
          <input id="daily-plan-new-item" v-model="newPlanLabel" type="text" :maxlength="MAX_DAILY_PLAN_TITLE_LENGTH" placeholder="할 일을 입력해 주세요" />
          <button type="submit" :disabled="detailPlanItems.length >= MAX_DAILY_PLAN_ITEMS || detailPlanLoading || detailPlanError || isSelectedPlanSaving">추가</button>
        </form>
        <p v-if="planFormMessage" class="daily-plan-form-message" role="status">{{ planFormMessage }}</p>
        <p v-else-if="detailPlanItems.length >= MAX_DAILY_PLAN_ITEMS" class="daily-plan-form-message">하루 최대 {{ MAX_DAILY_PLAN_ITEMS }}개까지 등록할 수 있어요.</p>
        <p v-if="detailPlanLoading" class="daily-plan-message">불러오는 중…</p>
        <p v-else-if="detailPlanError" class="daily-plan-message" role="status">{{ detailPlanError }}</p>
        <p v-else-if="isSelectedPlanSaving" class="daily-plan-message" role="status">저장 중</p>
        <ul v-else-if="detailPlanItems.length" class="daily-plan-detail-list">
          <li v-for="item in detailPlanItems" :key="item.id" :class="{ 'is-done': item.done }">
            <label v-if="editingPlanId !== item.id" class="daily-plan-item-label"><input type="checkbox" :checked="item.done" @change="changePlanItemDone(selectedPlanDayKey, detailPlanItems, item.id)" /><span>{{ item.label }}</span></label>
            <form v-else class="daily-plan-edit-form" @submit.prevent="savePlanEdit(item)">
              <label class="sr-only" :for="planDateInputId(item.id)">{{ item.label }} 수정</label>
              <input :id="planDateInputId(item.id)" v-model="editPlanLabel" type="text" :maxlength="MAX_DAILY_PLAN_TITLE_LENGTH" />
              <button type="submit">저장</button><button type="button" @click="cancelPlanEdit">취소</button>
            </form>
            <div v-if="editingPlanId !== item.id" class="daily-plan-detail-actions">
              <button type="button" :aria-label="`${item.label} 미루기`" @click="requestPlanConfirmation('defer', item)">미루기</button>
              <button type="button" :aria-label="`${item.label} 수정`" @click="beginPlanEdit(item)">수정</button>
              <button type="button" :aria-label="`${item.label} 삭제`" @click="requestPlanConfirmation('delete', item)">삭제</button>
            </div>
          </li>
        </ul>
        <p v-else-if="!detailPlanLoading && !detailPlanError" class="daily-plan-message daily-plan-detail-empty">오늘의 할일을 추가해보세요</p>
      </div>
    </dialog>
    <dialog ref="planConfirmDialog" class="study-dialog plan-confirm-dialog" aria-labelledby="plan-confirm-title" @close="planConfirmation = null">
      <div class="dialog-inner">
        <h2 id="plan-confirm-title">{{ planConfirmation?.action === 'delete' ? '할 일 삭제' : '할 일 미루기' }}</h2>
        <p class="dialog-intro">{{ planConfirmation?.action === 'delete' ? '이 할 일을 삭제할까요?' : '이 할 일을 다음 날로 미룰까요?' }}</p>
        <p class="plan-confirm-item">{{ planConfirmation?.label }}</p>
        <div class="plan-confirm-actions">
          <button type="button" class="plan-confirm-cancel" @click="closePlanConfirmation">취소</button>
          <button type="button" class="plan-confirm-submit" @click="confirmPlanAction">{{ planConfirmation?.action === 'delete' ? '삭제' : '미루기' }}</button>
        </div>
      </div>
    </dialog>
    <dialog ref="guestbookDialog" class="study-dialog guestbook-detail-dialog" aria-labelledby="guestbook-dialog-title">
      <div class="dialog-inner">
        <button type="button" class="dialog-close" aria-label="방명록 상세 닫기" @click="guestbookDialog.close()">×</button>
        <h2 id="guestbook-dialog-title">방명록</h2>
        <article v-if="guestbookPreview" class="guestbook-detail-entry">
          <img :src="guestbookPreview.characterSrc || '/assets/ui/components/profile-default.png'" alt="" />
          <div><strong>{{ guestbookPreview.author }}</strong><time :datetime="guestbookPreview.createdAt">{{ guestbookPreview.timeLabel }}</time><p>{{ guestbookPreview.message }}</p></div>
        </article>
        <p v-else class="dialog-intro guestbook-detail-empty">아직 남겨진 글이 없어요.</p>
      </div>
    </dialog>
    <dialog ref="profileEditDialog" class="study-dialog profile-edit-dialog" aria-labelledby="profile-edit-title">
      <div class="dialog-inner">
        <button type="button" class="dialog-close" aria-label="프로필 수정 닫기" @click="profileEditDialog.close()">×</button>
        <h2 id="profile-edit-title">프로필 수정</h2>
        <p v-if="!currentUser" class="dialog-intro">로그인하면 작업공간 이름과 인사말을 저장할 수 있어요.</p>
        <form @submit.prevent="saveProfileEdit">
          <div class="field"><label for="profile-nickname">닉네임</label><input id="profile-nickname" v-model="nicknameDraft" type="text" maxlength="20" :disabled="!currentUser" required /></div>
          <div class="field"><label for="profile-greeting">인사말</label><textarea id="profile-greeting" v-model="greetingDraft" maxlength="120" rows="4" :disabled="!currentUser" required /></div>
          <button v-if="currentUser" class="pixel-button profile-save-button" type="submit" :disabled="profileSaving">{{ profileSaving ? '저장 중…' : '저장하기' }}</button>
        </form>
        <p v-if="profileEditError && currentUser" class="form-dialog-error" role="alert">{{ profileEditError }}</p>
      </div>
    </dialog>
    <dialog ref="characterDialog" class="study-dialog character-dialog" aria-labelledby="character-dialog-title">
      <div class="dialog-inner">
        <button type="button" class="dialog-close" aria-label="캐릭터 선택 닫기" @click="characterDialog.close()">×</button>
        <h2 id="character-dialog-title">캐릭터 선택</h2>
        <p v-if="!currentUser" class="dialog-intro">선택한 캐릭터는 이 페이지에서만 표시돼요.</p>
        <div class="character-options">
          <button v-for="option in characterOptions" :key="option.id" type="button" :aria-label="option.label" :aria-pressed="homeProfile.characterId === option.id" :disabled="characterSaving" @click="chooseCharacter(option.id)"><span class="character-portrait" :style="characterSpriteStyle(option.spriteIndex)" aria-hidden="true"></span><span>{{ option.label }}</span></button>
        </div>
        <p v-if="characterError" class="form-dialog-error" role="alert">{{ characterError }}</p>
      </div>
    </dialog>
    <dialog ref="awayDialog" class="study-dialog away-dialog" role="alertdialog" aria-labelledby="away-dialog-title" aria-describedby="away-dialog-description" @close="clearAwayDuration">
      <div class="dialog-inner">
        <p class="dialog-ornament away-warning-icon" aria-hidden="true">↩</p>
        <h2 id="away-dialog-title">우리 다시 집중해 봐요!</h2>
        <p id="away-dialog-description" class="dialog-intro"><span>자리를 비운 </span><strong class="away-duration">{{ awayDurationLabel }}</strong><span>도 공부 시간에 포함할까요?</span></p>
        <div class="away-dialog-actions">
          <button class="pixel-button" @click="continueAfterAway(true)">포함하기</button>
          <button class="away-dialog-secondary" @click="continueAfterAway(false)">제외하기</button>
        </div>
      </div>
    </dialog>
  </main>
</template>
