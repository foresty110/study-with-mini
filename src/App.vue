<script setup>
import { trackStudyEvent } from './lib/firebase'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import StudySetupDialog from './components/StudySetupDialog.vue'
import { signInWithGoogle, signOutUser, watchAuth } from './lib/auth'
import { bgmTracks, createBgmPlayer } from './lib/bgm'
import { saveCloudStudyRecord, loadCloudStudyRecords } from './lib/records'
import { DAILY_STUDY_LIMIT_MS, ddayLabel, formatStudyHours, kstDayKey, nextKstMidnight } from './lib/studyDay'
import { addDailyStudyTime, backfillHistoricalStudyTime, backfillTodayFromRecords, loadStudyProfile, savePersonalDday } from './lib/studyProfile'

const setupDialog = ref(null)
const endDialog = ref(null)
const awayDialog = ref(null)
const ddayDialog = ref(null)
const phase = ref('entrance')
const session = ref({ goal: '', minutes: 25, reward: '' })
const checklist = ref([])
const newTask = ref('')
const isLoggingIn = ref(false)
const isSavingRecord = ref(false)
const currentUser = ref(null)
const authReady = ref(false)
const studyRecords = ref([])
const achievedGoalCount = ref(null)
const recordCountError = ref('')
const recordsLoading = ref(false)
const recordsError = ref('')
const loginMessage = ref('')
const loginErrorCode = ref('')
const localhostLoginUrl = computed(() => {
  if (window.location.hostname !== '127.0.0.1') return ''
  const url = new URL(window.location.href)
  url.hostname = 'localhost'
  return url.href
})
const endMessage = ref('')
const awayDurationMs = ref(0)
const isAtDesk = computed(() => phase.value === 'studying')
const isCafeScene = computed(() => ['studying', 'completed', 'deleted'].includes(phase.value))
const studyLocation = ref('room')
const clockNow = ref(Date.now())
const sceneTime = computed(() => {
  const koreaHour = new Date(clockNow.value + 9 * 60 * 60 * 1000).getUTCHours()
  return koreaHour >= 6 && koreaHour < 18 ? 'morning' : 'night'
})
const studySceneImage = computed(() => {
  if (studyLocation.value === 'room') {
    return sceneTime.value === 'morning'
      ? '/assets/library/study-room-background-v2.png'
      : '/assets/library/study-room-night.png'
  }
  return sceneTime.value === 'morning'
    ? '/assets/library/library-morning.png'
    : '/assets/library/library-night.png'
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
const completionReason = ref('time')
const ddayTitle = ref('')
const ddayDate = ref('')
const ddayDraftTitle = ref('')
const ddayDraftDate = ref('')
const ddayError = ref('')
const isSavingDday = ref(false)
const todayKey = computed(() => kstDayKey(clockNow.value))
const studiedByDay = computed(() => {
  const days = new Set([
    ...Object.keys(cloudUsageByDay.value),
    ...Object.keys(localUsageByDay.value),
    ...Object.keys(pendingUsageByDay.value),
  ])
  return Object.fromEntries([...days].map(day => [day, Math.min(DAILY_STUDY_LIMIT_MS,
    (Number(cloudUsageByDay.value[day]) || 0) +
    (Number(localUsageByDay.value[day]) || 0) +
    (Number(pendingUsageByDay.value[day]) || 0))]))
})
const monthlyStudyMs = computed(() => Object.entries(studiedByDay.value).reduce((total, [day, milliseconds]) =>
  day.startsWith(todayKey.value.slice(0, 7)) ? total + milliseconds : total, 0))
const cumulativeStudyDays = computed(() => Object.values(studiedByDay.value).filter(milliseconds => milliseconds > 0).length)
const todayUsedMs = computed(() => Math.min(DAILY_STUDY_LIMIT_MS,
  (Number(cloudUsageByDay.value[todayKey.value]) || 0) +
  (Number(localUsageByDay.value[todayKey.value]) || 0) +
  (Number(pendingUsageByDay.value[todayKey.value]) || 0)))
const staminaRemainingMs = computed(() => Math.max(0, DAILY_STUDY_LIMIT_MS - todayUsedMs.value))
const maxStudyMinutes = computed(() => staminaRemainingMs.value > 0 ? Math.max(1, Math.floor(staminaRemainingMs.value / 60_000)) : 0)
const canStartStudy = computed(() => authReady.value && !profileLoading.value && !profileError.value && maxStudyMinutes.value >= 1)
const staminaPercent = computed(() => Math.round(todayUsedMs.value / DAILY_STUDY_LIMIT_MS * 100))
const todayUsedLabel = computed(() => todayUsedMs.value < 60_000 ? `${Math.floor(todayUsedMs.value / 1000)}초` : formatStudyHours(todayUsedMs.value))
const staminaRemainingLabel = computed(() => {
  if (profileLoading.value) return '확인 중…'
  if (profileError.value && currentUser.value) return '확인 필요'
  return staminaRemainingMs.value > 0 && staminaRemainingMs.value < 60_000 ? '1분 미만' : formatStudyHours(staminaRemainingMs.value, true)
})
const todayDateLabel = computed(() => new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', weekday: 'short' }).format(clockNow.value))
const koreaTimeLabel = computed(() => new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hour12: false }).format(clockNow.value))
const personalDdayLabel = computed(() => ddayLabel(ddayDate.value, todayKey.value))
const remainingSeconds = computed(() => Math.max(0, Math.ceil((paused.value ? remainingMs.value : deadline - clockNow.value) / 1000)))
const timeLabel = computed(() => `${String(Math.floor(remainingSeconds.value / 60)).padStart(2, '0')}:${String(remainingSeconds.value % 60).padStart(2, '0')}`)
const timerProgress = computed(() => phase.value === 'completed'
  ? 100
  : phase.value === 'deleted'
    ? 0
    : Math.min(100, Math.max(0, Math.round((1 - remainingSeconds.value / (session.value.minutes * 60)) * 100))))
const awayDurationLabel = computed(() => {
  const seconds = Math.max(1, Math.floor(awayDurationMs.value / 1000))
  const minutes = Math.floor(seconds / 60)
  const remaining = seconds % 60
  if (!minutes) return `${seconds}초`
  return remaining ? `${minutes}분 ${remaining}초` : `${minutes}분`
})
function formatStudiedDuration(secondsValue) {
  const seconds = Math.max(0, Math.floor(Number(secondsValue) || 0))
  const minutes = Math.floor(seconds / 60)
  const remaining = seconds % 60
  if (!minutes) return `${remaining}초 공부`
  return remaining ? `${minutes}분 ${remaining}초 공부` : `${minutes}분 공부`
}
let teleportTimeout
let clockInterval
let wallClockInterval
let deadline = 0
let lastActiveAt = null
let lastFlushAt = Date.now()
let flushPromise = null
let profileRequest = 0
let resumeAfterEndDialog = false
let sessionStartedAt = 0
let studyRecordId = ''
let stopWatchingAuth
let recordsRequest = null
let recordsLoaded = false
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

function changeBgmTrack() {
  bgmError.value = ''
  const currentIndex = bgmTracks.findIndex(track => track.id === selectedBgmId.value)
  selectedBgmId.value = bgmTracks[(currentIndex + 1) % bgmTracks.length].id
  scheduleBgmMenuClose()
}

function beginStudySetup() {
  bgmError.value = ''
  if (!bgmEnabled.value) bgmEnabled.value = true
  else if (!bgmAudible.value) attemptBgmPlayback()
  if (!setupDialog.value) return
  setupDialog.value.open(session.value)
  trackStudyEvent('study_setup_open')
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
    if (profile.dday?.date) {
      ddayTitle.value = profile.dday.title || ''
      ddayDate.value = profile.dday.date
    } else if (ddayDate.value) {
      await savePersonalDday(user.uid, ddayTitle.value, ddayDate.value)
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

function openDdayDialog() {
  ddayDraftTitle.value = ddayTitle.value
  ddayDraftDate.value = ddayDate.value
  ddayError.value = ''
  ddayDialog.value?.showModal()
}

async function saveDday() {
  if (isSavingDday.value) return
  const title = ddayDraftTitle.value.trim()
  const date = ddayDraftDate.value
  if (!title || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return
  ddayError.value = ''
  isSavingDday.value = true
  try {
    if (currentUser.value) await savePersonalDday(currentUser.value.uid, title, date)
    ddayTitle.value = title
    ddayDate.value = date
    ddayDialog.value?.close()
  } catch (error) {
    console.error('디데이를 저장하지 못했습니다.', error)
    ddayError.value = '디데이를 저장하지 못했어요. 다시 시도해 주세요.'
  } finally { isSavingDday.value = false }
}

async function clearDday() {
  if (isSavingDday.value) return
  ddayError.value = ''
  isSavingDday.value = true
  try {
    if (currentUser.value) await savePersonalDday(currentUser.value.uid, '', '')
    ddayTitle.value = ''
    ddayDate.value = ''
    ddayDialog.value?.close()
  } catch (error) {
    console.error('디데이를 지우지 못했습니다.', error)
    ddayError.value = '디데이를 지우지 못했어요.'
  } finally { isSavingDday.value = false }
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
  completionReason.value = reason
  paused.value = false
  phase.value = 'completed'
  void flushDailyUsage()
  if (endDialog.value && !endDialog.value.open) endDialog.value.showModal()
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
    if (phase.value === 'studying' && !paused.value && !awayDialog.value?.open && !endDialog.value?.open && awayStartedAt === null) {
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
  studyLocation.value = 'room'
  prepareAwayAlert()
  studyRecordId = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`
  session.value = values
  checklist.value = values.goal.split(/[\n,，、]/).map(item => item.trim()).filter(Boolean).map((label, index) => ({ id: index, label, done: false }))
  paused.value = false
  completionReason.value = 'time'
  sessionUsedMs.value = 0
  remainingMs.value = values.minutes * 60_000
  if (alreadyInCafe) {
    phase.value = 'studying'
    clockNow.value = Date.now()
    sessionStartedAt = clockNow.value
    deadline = clockNow.value + remainingMs.value
    lastActiveAt = clockNow.value
    startStudyClock()
    trackStudyEvent('study_start', { target_minutes: values.minutes })
    return
  }
  phase.value = 'teleporting'
  teleportTimeout = window.setTimeout(() => {
    phase.value = 'studying'
    sessionStartedAt = Date.now()
    deadline = sessionStartedAt + remainingMs.value
    lastActiveAt = sessionStartedAt
    startStudyClock()
    trackStudyEvent('study_start', { target_minutes: values.minutes })
  }, 1120)
}
function makeStudyRecord() {
  return {
    id: studyRecordId,
    initialGoal: session.value.goal,
    actualStudy: session.value.goal,
    reward: session.value.reward,
    result: 'success',
    targetMinutes: session.value.minutes,
    studiedSeconds: Math.floor(sessionUsedMs.value / 1000),
    startedAt: new Date(sessionStartedAt || Date.now()).toISOString(),
    finishedAt: new Date().toISOString(),
  }
}
function finishStudySuccessfully() {
  if (phase.value === 'studying') {
    const result = paused.value ? { capped: false } : creditActiveTime(Math.min(Date.now(), deadline))
    completionReason.value = result.capped ? 'stamina' : 'manual'
    trackStudyEnd(completionReason.value)
  }
  lastActiveAt = null
  window.clearInterval(clockInterval)
  paused.value = false
  remainingMs.value = 0
  endDialog.value?.close()
  phase.value = 'completed'
  void flushDailyUsage()
}
function openEndDialog() {
  endMessage.value = ''
  resumeAfterEndDialog = false
  if (isAtDesk.value && !paused.value) {
    const now = Date.now()
    const result = creditActiveTime(Math.min(now, deadline))
    if (result.capped || staminaRemainingMs.value <= 0) { completeStudy('stamina'); return }
    if (deadline <= now) { completeStudy('time'); return }
    remainingMs.value = Math.max(0, deadline - now)
    lastActiveAt = null
    paused.value = true
    resumeAfterEndDialog = true
    void flushDailyUsage()
  }
  endDialog.value?.showModal()
}
function handleEndDialogClose() {
  if (resumeAfterEndDialog && isAtDesk.value && paused.value) {
    const now = Date.now()
    deadline = now + remainingMs.value
    lastActiveAt = now
    paused.value = false
    startStudyClock()
  }
  resumeAfterEndDialog = false
}
async function refreshRecords(afterSave = false) {
  const userId = currentUser.value?.uid
  if (!userId || !isCafeScene.value) return
  if (recordsRequest && !afterSave) return recordsRequest.promise
  const request = { userId, promise: null }
  recordsRequest = request
  recordsLoading.value = true
  recordsError.value = ''
  request.promise = (async () => {
    try {
      const result = await loadCloudStudyRecords(userId)
      if (recordsRequest !== request || currentUser.value?.uid !== userId) return
      studyRecords.value = result.records
      achievedGoalCount.value = result.count
      recordsLoaded = true
    } catch (error) {
      if (recordsRequest !== request || currentUser.value?.uid !== userId) return
      console.error('공부 기록 조회에 실패했습니다.', error)
      recordsError.value = afterSave
        ? '기록은 저장됐어요. 목록을 다시 불러와 주세요.'
        : '공부 기록을 불러오지 못했어요. 다시 시도해 주세요.'
    } finally {
      if (recordsRequest === request) {
        recordsRequest = null
        recordsLoading.value = false
      }
    }
  })()
  return request.promise
}

watch(() => currentUser.value?.uid, () => {
  recordsRequest = null
  recordsLoaded = false
  studyRecords.value = []
  achievedGoalCount.value = null
  recordsError.value = ''
  recordCountError.value = ''
  recordsLoading.value = false
}, { flush: 'sync' })

watch([() => currentUser.value?.uid, isCafeScene], ([userId, visible]) => {
  if (userId && visible && !recordsLoaded) void refreshRecords()
})

async function saveStudyRecord() {
  if (!currentUser.value || isSavingRecord.value) return
  isSavingRecord.value = true
  endMessage.value = ''
  try {
    if (isAtDesk.value && !paused.value) creditActiveTime(Math.min(Date.now(), deadline))
    const userId = currentUser.value.uid
    await saveCloudStudyRecord(userId, makeStudyRecord())
    if (currentUser.value?.uid !== userId) return
    finishStudySuccessfully()
    void refreshRecords(true)
  } catch (error) {
    console.error('공부 기록 저장에 실패했습니다.', error)
    endMessage.value = '기록을 저장하지 못했어요. 다시 시도해 주세요.'
  } finally {
    isSavingRecord.value = false
  }
}
async function loginAndSaveStudyRecord() {
  if (isSavingRecord.value) return
  isSavingRecord.value = true
  endMessage.value = ''
  try {
    if (isAtDesk.value && !paused.value) creditActiveTime(Math.min(Date.now(), deadline))
    const credential = await signInWithGoogle()
    currentUser.value = credential.user
    await saveCloudStudyRecord(credential.user.uid, makeStudyRecord())
    if (currentUser.value?.uid !== credential.user.uid) return
    finishStudySuccessfully()
    void refreshRecords(true)
  } catch (error) {
    console.error('로그인 또는 기록 저장에 실패했습니다.', error)
    endMessage.value = '로그인하거나 기록을 저장하지 못했어요. 다시 시도해 주세요.'
  } finally {
    isSavingRecord.value = false
  }
}
function continueWithoutLogin() {
  if (isSavingRecord.value) return
  endMessage.value = ''
  finishStudySuccessfully()
}
function deleteStudyRecord() {
  if (isAtDesk.value && !paused.value) creditActiveTime(Math.min(Date.now(), deadline))
  lastActiveAt = null
  window.clearInterval(clockInterval)
  endDialog.value?.close()
  paused.value = false
  if (isAtDesk.value) trackStudyEnd('discarded')
  session.value = { goal: '', minutes: 25, reward: '' }
  checklist.value = []
  newTask.value = ''
  remainingMs.value = 0
  deadline = 0
  phase.value = 'deleted'
  void flushDailyUsage()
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
function addTask() {
  const label = newTask.value.trim()
  if (!label) return
  checklist.value.push({ id: Date.now(), label, done: false })
  newTask.value = ''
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
  baseDocumentTitle = document.title || 'Study with Mini'
  document.addEventListener('visibilitychange', handleVisibilityChange)
  wallClockInterval = window.setInterval(() => {
    const previousDay = todayKey.value
    clockNow.value = Date.now()
    if (todayKey.value !== previousDay && currentUser.value) void loadProfileForUser(currentUser.value)
  }, 1000)
  try {
    stopWatchingAuth = watchAuth(user => {
      if (currentUser.value?.uid !== user?.uid) cloudUsageByDay.value = {}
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
  if (isAtDesk.value && !paused.value) creditActiveTime(Math.min(Date.now(), deadline))
  void flushDailyUsage()
  bgmPlayer.destroy()
  window.clearTimeout(bgmMenuTimeout)
  window.clearTimeout(teleportTimeout)
  window.clearInterval(clockInterval)
  window.clearInterval(wallClockInterval)
  document.removeEventListener('visibilitychange', handleVisibilityChange)
  stopWatchingAuth?.()
  recordsRequest = null
  clearAwayTabIndicator()
  awayAudioContext?.close().catch(() => {})
})
</script>

<template>
  <main class="workspace" :class="{ 'is-studying': isAtDesk }">
    <h1 class="sr-only">Study with Mini — 마법 카페</h1>
    <section class="library-pane" aria-label="공부 카페">
    <div class="study-status-stack" :class="{ 'is-entrance': !isCafeScene }">
    <section v-if="isCafeScene" class="day-dashboard" aria-label="오늘의 공부 현황">
      <div class="day-dashboard-top">
        <time :datetime="todayKey">{{ todayDateLabel }}</time>
        <time class="day-dashboard-clock" :datetime="new Date(clockNow).toISOString()">{{ koreaTimeLabel }}</time>
      </div>
      <div class="day-dashboard-stamina">
        <span class="day-dashboard-icon" aria-hidden="true">✦</span>
        <div class="day-dashboard-stamina-copy">
          <span class="day-dashboard-eyebrow">남은 스테미너</span>
          <strong>{{ staminaRemainingLabel }}</strong>
        </div>
      </div>
      <div class="day-dashboard-meter" role="progressbar" aria-label="오늘의 공부 시간" aria-valuemin="0" aria-valuemax="960"
        :aria-valuenow="Math.min(960, Math.floor(todayUsedMs / 60000))" :aria-valuetext="`오늘 ${todayUsedLabel} 공부, ${staminaRemainingLabel} 남음`">
        <span :style="{ width: `${staminaPercent}%` }" />
      </div>
      <div class="day-dashboard-meter-label"><span>오늘 {{ todayUsedLabel }} 공부</span><span>16시간</span></div>
      <button type="button" class="day-dashboard-dday" :aria-label="ddayDate ? `${ddayTitle} ${personalDdayLabel}, 디데이 수정` : '디데이 설정'" @click="openDdayDialog">
        <span class="day-dashboard-dday-icon" aria-hidden="true">▣</span>
        <span class="day-dashboard-dday-title">{{ ddayDate ? ddayTitle : '나의 디데이' }}</span>
        <strong>{{ ddayDate ? personalDdayLabel : '설정하기' }}</strong>
      </button>
      <div v-if="profileError" class="day-dashboard-error" role="status">
        {{ profileError }} <button v-if="currentUser" type="button" @click="loadProfileForUser(currentUser)">다시 시도</button>
      </div>
    </section>
    <div v-if="isCafeScene" class="bgm-dock">
      <button ref="bgmMenuToggle" type="button" class="bgm-note-button" :class="{ 'is-playing': bgmAudible, 'is-open': bgmMenuOpen }"
        :aria-label="bgmMenuOpen ? '배경 음악 메뉴 닫기' : '배경 음악 메뉴 열기'" :aria-expanded="bgmMenuOpen"
        aria-controls="bgm-controls" @click="toggleBgmMenu">
        <svg viewBox="0 0 32 32" fill="none" aria-hidden="true" focusable="false">
          <path d="M14 7v17.3a4.2 4.2 0 1 1-2.8-4V10l14-3v14.3a4.2 4.2 0 1 1-2.8-4V4.7L14 7Z" fill="currentColor" />
        </svg>
      </button>
      <section v-if="bgmMenuOpen" id="bgm-controls" ref="bgmPopover" class="bgm-popover" aria-labelledby="bgm-controls-title">
        <div class="bgm-popover-heading">
          <h2 id="bgm-controls-title">배경 음악</h2>
          <span>{{ isAtDesk && paused ? '쉬는 중' : bgmAudible ? '재생 중' : bgmEnabled ? '재생 대기' : '중지' }}</span>
        </div>
        <p class="bgm-track-title">{{ selectedBgmTrack.name }}</p>
        <div class="bgm-popover-actions">
          <button type="button" :disabled="bgmAudible || (isAtDesk && paused)" @click="playBgm">재생</button>
          <button type="button" :disabled="!bgmEnabled" @click="stopBgm">중지</button>
          <button type="button" @click="changeBgmTrack">곡 변경</button>
        </div>
        <p v-if="bgmError" class="bgm-error" role="status">{{ bgmError }}</p>
      </section>
    </div>
    </div>
    <div class="library-stage" :class="[`is-${phase}`, isCafeScene ? `is-${studyLocation}-location` : '', isCafeScene ? `is-${sceneTime}` : '']">
      <div v-if="isCafeScene" class="window-underlay" :style="{ backgroundImage: `url(${studySceneImage})` }" aria-hidden="true" />
      <img class="library-background" :src="isCafeScene ? studySceneImage : '/assets/library/portal-island-background.png'"
        :alt="isCafeScene ? studyLocation === 'room' ? '책상과 책장, 창문이 있는 아늑한 공부방' : '높은 천장과 책장이 있는 마법 도서관' : '어두운 밤하늘에 떠 있는 작은 풀섬'"
        width="1672" height="941" fetchpriority="high" draggable="false" />
      <svg v-if="isCafeScene" class="window-animation" :class="{ 'is-night': sceneTime === 'night', 'is-inactive': !pageVisible }"
        viewBox="0 0 1672 941" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          <clipPath id="room-window-panes">
            <rect v-for="x in [743, 819, 898]" :key="`room-upper-${x}`" :x="x" y="136" width="65" height="67" />
            <rect v-for="x in [743, 819, 898]" :key="`room-lower-${x}`" :x="x" y="215" width="65" height="78" />
          </clipPath>
          <clipPath id="library-window-panes">
            <rect x="614" y="176" width="68" height="62" />
            <rect x="700" y="159" width="128" height="79" />
            <rect x="845" y="159" width="128" height="79" />
            <rect x="990" y="176" width="67" height="62" />
            <rect x="614" y="251" width="68" height="121" />
            <rect x="700" y="251" width="128" height="121" />
            <rect x="845" y="251" width="128" height="121" />
            <rect x="990" y="251" width="67" height="121" />
          </clipPath>
        </defs>
        <g :clip-path="studyLocation === 'room' ? 'url(#room-window-panes)' : 'url(#library-window-panes)'">
          <svg :x="studyLocation === 'room' ? 714 : 572" :y="studyLocation === 'room' ? 121 : 91"
            :width="studyLocation === 'room' ? 300 : 530" :height="studyLocation === 'room' ? 190 : 290"
            viewBox="0 0 550 300" preserveAspectRatio="none" overflow="hidden">
            <image class="window-sprite-sheet" :href="sceneTime === 'morning' ? '/assets/library/window-clouds-sheet.svg' : '/assets/library/window-stars-sheet.svg'"
              x="0" y="0" width="2200" height="300" />
          </svg>
        </g>
      </svg>
      <button v-if="isCafeScene" type="button" class="scene-switch" :aria-label="studyLocation === 'room' ? '도서관으로 이동' : '공부방으로 이동'"
        :title="studyLocation === 'room' ? '도서관으로 이동' : '공부방으로 이동'" @click="studyLocation = studyLocation === 'room' ? 'library' : 'room'">
        <svg viewBox="0 0 40 40" fill="none" aria-hidden="true" focusable="false">
          <path d="M4 4h32v32H4z" stroke="currentColor" stroke-width="2.5"/>
          <path d="M11 33V12h18v21M16 18h9" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round"/>
          <circle cx="21" cy="15" r="2" fill="currentColor"/>
          <path d="m20 19-4 5 5 2 2 6m-3-8 6-4 4 2M11 28l5-4" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
      </button>
      <div v-if="!isCafeScene" class="portal-light" aria-hidden="true" />
      <div class="fairy-lights" aria-hidden="true"><i v-for="n in 7" :key="n" :style="{ '--i': n }" /></div>
      <div v-if="!isCafeScene" class="entrance-character" :class="{ 'is-vanishing': phase === 'teleporting' }">
        <div class="character-sprite is-standing" role="img" aria-label="마법사 옷을 입은 토끼 캐릭터" />
      </div>
      <div v-if="!isCafeScene" class="door-sprite" :class="{ 'is-opening': phase === 'teleporting' }" aria-hidden="true" />
      <div v-if="phase === 'teleporting'" class="teleport-effect" aria-hidden="true">
        <span v-for="n in 8" :key="n" :style="{ '--particle': n }">✦</span>
      </div>
      <template v-if="phase === 'entrance'">
        <p class="speech-bubble">어서와! 기다리고 있었어</p>
      </template>
      <template v-if="isCafeScene">
        <template v-if="phase === 'completed'">
          <div class="success-character character-sprite is-cheering" role="img" aria-label="웃으며 만세하는 토끼 마법사" />
          <p class="success-bubble" role="status">공부 끝! <span aria-hidden="true">♥</span></p>
        </template>
        <template v-else-if="phase === 'deleted'">
          <div class="retry-character character-sprite is-encouraging" role="img" aria-label="당당하게 응원하는 토끼 마법사" />
          <p class="retry-bubble" role="status">괜찮아! 다시해보자</p>
        </template>
        <template v-else>
        <div class="study-book" :class="{ 'is-paused': paused }" aria-hidden="true" />
        <div class="study-pencil" aria-hidden="true" />
        <div class="studying-character character-sprite" :class="{ 'is-dozing': paused, 'is-sleeping': paused, 'is-studying': !paused }"
          role="img" :aria-label="paused ? '책상에 엎드려 잠시 쉬는 토끼 마법사' : '앞줄 가운데 책상에 앉아 공부하는 토끼 마법사'" />
        <div v-if="paused" class="sleep-zzz" aria-hidden="true">
          <span>Z</span><span>z</span><span>z</span>
        </div>
        <img class="study-chair-front" src="/assets/library/study-chair-front.png" alt="" aria-hidden="true" draggable="false" />
        </template>
      </template>
      <section v-if="isAtDesk" class="goal-plaque" aria-label="오늘의 목표">
        <p class="goal-plaque-label"><span aria-hidden="true">✦</span> 오늘의 목표 <span aria-hidden="true">✦</span></p>
        <h2>{{ session.goal }}</h2>
      </section>
    </div>
    </section>
    <aside class="study-pane" aria-label="타이머와 메뉴">
      <div class="pane-brand"><span class="brand-mark">✦</span><span>Study with Mini</span></div>
      <section v-if="isAtDesk || phase === 'completed' || phase === 'deleted'" class="timer-panel" :class="{ 'is-paused': paused, 'is-completed': phase === 'completed' }" aria-label="타이머">
        <div class="timer-heading">
          <span class="timer-icon" aria-hidden="true">◷</span>
          <div class="timer-heading-copy">
            <p class="timer-caption">타이머</p>
            <p class="timer-state">{{ phase === 'completed' ? '공부 완료' : phase === 'deleted' ? '기록 삭제' : paused ? '쉬는 중' : '집중 중' }}</p>
          </div>
          <span class="timer-sparkle" aria-hidden="true">✦</span>
        </div>
        <div class="timer-ring" role="progressbar" aria-label="집중 시간 진행률" aria-valuemin="0" aria-valuemax="100"
          :aria-valuenow="timerProgress" :aria-valuetext="phase === 'completed' ? (completionReason === 'stamina' ? '오늘 공부 완료' : '목표 시간 완료') : phase === 'deleted' ? '새 공부를 시작할 수 있어요' : `${timeLabel} 남음`"
          :style="{ '--timer-progress': `${timerProgress}%` }">
          <div class="timer-ring-inner">
            <p class="timer-digits">{{ isAtDesk ? timeLabel : '00:00' }}</p>
            <p class="timer-ring-caption">{{ phase === 'completed' ? (completionReason === 'stamina' ? '오늘 공부 완료' : '목표 시간 완료') : phase === 'deleted' ? '새 목표 대기 중' : '남은 시간' }}</p>
          </div>
        </div>
        <p v-if="phase === 'completed'" class="timer-idle">{{ completionReason === 'stamina' ? '오늘의 스테미너를 모두 썼어요.' : completionReason === 'time' ? '정한 집중 시간을 마쳤어요.' : '공부를 마쳤어요.' }}</p>
        <p v-else-if="phase === 'deleted'" class="timer-idle">기록을 삭제했어요. 새 목표로 다시 시작해 볼까요?</p>
        <p v-if="isAtDesk && session.reward" class="timer-reward">끝나고 받을 보상 <strong>{{ session.reward }}</strong></p>
        <div v-if="isAtDesk" class="timer-actions">
          <button class="timer-toggle" :class="{ 'is-paused': paused }" @click="togglePause">{{ paused ? '▶ 재개' : 'Ⅱ 일시정지' }}</button>
          <button class="timer-end" @click="openEndDialog">종료</button>
        </div>
        <button v-if="phase === 'completed' || phase === 'deleted'" class="timer-toggle" :disabled="!canStartStudy" @click="beginStudySetup">{{ staminaRemainingMs <= 0 ? '내일 다시 만나요' : profileLoading || !authReady ? '확인 중…' : '다시 시작하기' }}</button>
      </section>
      <section v-if="!isAtDesk && phase !== 'completed' && phase !== 'deleted'" class="intro-panel">
        <div class="intro-copy">
          <p class="intro-lead">혼자서는 집중하기 어려운<br />순간도 있으니까요.</p>
          <p class="intro-detail">잠시 다른 화면에 한눈을 팔면<br /><strong>미니가 알림을 보내줄 거예요.</strong></p>
          <p class="intro-ask">우리 함께 공부해 볼까요?</p>
        </div>
        <div v-if="phase === 'entrance'" class="pane-actions">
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
      <section v-if="isAtDesk || phase === 'completed' || phase === 'deleted'" class="records-panel" aria-labelledby="records-title">
        <div class="records-heading">
          <h2 id="records-title">공부 기록</h2>
          <button v-if="currentUser" type="button" class="records-refresh" :disabled="recordsLoading" @click="refreshRecords()">{{ recordsLoading ? '불러오는 중…' : '새로고침' }}</button>
        </div>
        <p v-if="!authReady" class="records-message">로그인 상태를 확인하고 있어요.</p>
        <div v-else-if="!currentUser" class="records-guest">
          <p class="records-message">로그인하면 이곳에서 공부 기록을 확인할 수 있어요.</p>
          <button class="login-button records-login-button" :disabled="isLoggingIn" @click="handleLogin">
            {{ isLoggingIn ? '로그인 중…' : '로그인하기' }}
          </button>
          <p v-if="loginMessage" class="records-login-message" role="status">
            {{ loginMessage }}
            <a v-if="loginErrorCode === 'auth/unauthorized-domain' && localhostLoginUrl" :href="localhostLoginUrl">localhost에서 다시 열기</a>
          </p>
        </div>
        <p v-else-if="recordsLoading" class="records-message">공부 기록을 불러오고 있어요.</p>
        <div v-else-if="recordsError" class="records-message records-error" role="status">
          <p>{{ recordsError }}</p>
          <button type="button" class="records-refresh" @click="refreshRecords()">다시 불러오기</button>
        </div>
        <div v-else class="records-content">
          <div class="records-summary" aria-label="공부 통계">
            <div class="records-stat records-stat-time">
              <span>이번 달 공부시간</span>
              <strong>{{ profileLoading ? '…' : formatStudyHours(monthlyStudyMs) }}</strong>
            </div>
            <div class="records-stat">
              <span>이루어낸 목표</span>
              <strong>{{ achievedGoalCount ?? '…' }}<small v-if="achievedGoalCount !== null">개</small></strong>
            </div>
            <div class="records-stat">
              <span>공부한 날 누적</span>
              <strong>{{ profileLoading ? '…' : cumulativeStudyDays }}<small v-if="!profileLoading">일</small></strong>
            </div>
          </div>
          <p v-if="recordCountError" class="records-count-error" role="status">{{ recordCountError }}</p>
          <h3 class="recent-records-title">최근 기록</h3>
          <p v-if="studyRecords.length === 0" class="records-empty">아직 저장된 공부 기록이 없어요.</p>
          <ol v-else class="recent-record-list" aria-label="최근 공부 기록 3개">
            <li v-for="record in studyRecords" :key="record.id">
              <span>{{ record.actualStudy || record.initialGoal || '목표 없음' }}</span>
              <strong>{{ formatStudiedDuration(record.studiedSeconds) }}</strong>
            </li>
          </ol>
        </div>
      </section>
    </aside>
    <p class="sr-only" role="status">{{ phase === 'teleporting' ? '책상으로 이동하고 있어요.' : isAtDesk ? '공부 중 화면입니다.' : '' }}</p>
    <StudySetupDialog ref="setupDialog" :max-minutes="maxStudyMinutes" @start="previewStudy" />
    <dialog ref="ddayDialog" class="study-dialog dday-dialog" aria-labelledby="dday-dialog-title">
      <div class="dialog-inner">
        <button type="button" class="dialog-close" aria-label="디데이 설정 닫기" @click="ddayDialog.close()">×</button>
        <p class="dialog-ornament" aria-hidden="true">✦</p>
        <h2 id="dday-dialog-title">나의 디데이</h2>
        <p class="dialog-intro">기다리는 날을 하나 정해 주세요.</p>
        <form @submit.prevent="saveDday">
          <div class="field"><label for="dday-title">이름</label><input id="dday-title" v-model="ddayDraftTitle" type="text" maxlength="30" placeholder="예: 시험, 프로젝트 마감" required /></div>
          <div class="field"><label for="dday-date">날짜</label><input id="dday-date" v-model="ddayDraftDate" type="date" required /></div>
          <div class="dday-dialog-actions">
            <button type="submit" class="pixel-button" :disabled="isSavingDday">{{ isSavingDday ? '저장 중…' : '저장하기' }}</button>
            <button v-if="ddayDate" type="button" class="end-dialog-delete" :disabled="isSavingDday" @click="clearDday">삭제하기</button>
          </div>
        </form>
        <p v-if="ddayError" class="end-dialog-error" role="alert">{{ ddayError }}</p>
      </div>
    </dialog>
    <dialog ref="awayDialog" class="study-dialog away-dialog" role="alertdialog" aria-labelledby="away-dialog-title" aria-describedby="away-dialog-description" @close="clearAwayDuration">
      <div class="dialog-inner">
        <p class="dialog-ornament away-warning-icon" aria-hidden="true">↩</p>
        <h2 id="away-dialog-title">우리 다시 집중해 봐요!</h2>
        <p id="away-dialog-description" class="dialog-intro"><span>자리를 비운 </span><strong class="away-duration">{{ awayDurationLabel }}</strong><span>도 공부 시간에 포함할까요?</span></p>
        <div class="end-dialog-actions">
          <button class="pixel-button" @click="continueAfterAway(true)">포함하기</button>
          <button class="end-dialog-delete" @click="continueAfterAway(false)">제외하기</button>
        </div>
      </div>
    </dialog>
    <dialog ref="endDialog" class="study-dialog end-dialog" aria-labelledby="end-dialog-title" @close="handleEndDialogClose">
      <div class="dialog-inner">
        <button type="button" class="dialog-close" aria-label="팝업 닫기" @click="endDialog.close()">×</button>
        <p class="dialog-ornament" aria-hidden="true">✦</p>
        <h2 id="end-dialog-title">오늘도 수고했어요!</h2>
        <p class="dialog-intro">목표를 달성했다면 오늘의 노력을 기록으로 남겨보세요.</p>
        <div v-if="authReady" class="end-dialog-actions">
          <template v-if="currentUser">
            <button class="pixel-button" :disabled="isSavingRecord" @click="saveStudyRecord">{{ isSavingRecord ? '기록 저장 중…' : '기록하기' }}</button>
            <button class="end-dialog-delete" :disabled="isSavingRecord" @click="deleteStudyRecord">삭제하기</button>
          </template>
          <template v-else>
            <button class="pixel-button" :disabled="isSavingRecord" @click="loginAndSaveStudyRecord">{{ isSavingRecord ? '로그인하고 기록 보관 중…' : '로그인하고 기록 보관하기' }}</button>
            <button class="end-dialog-delete" :disabled="isSavingRecord" @click="continueWithoutLogin">로그인 없이 계속</button>
            <p class="guest-record-notice">로그인 없이 계속하면 이번 공부 기록은 저장되지 않아요.</p>
          </template>
        </div>
        <p v-else class="end-dialog-status" role="status">로그인 상태를 확인하고 있어요…</p>
        <p v-if="endMessage" class="end-dialog-error" role="alert">{{ endMessage }}</p>
      </div>
    </dialog>
  </main>
</template>
