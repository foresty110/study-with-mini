<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import StudySetupDialog from './components/StudySetupDialog.vue'
import { signInWithGoogle, signOutUser, watchAuth } from './lib/auth'
import { saveCloudStudyRecord, watchCloudStudyRecords } from './lib/records'

const setupDialog = ref(null)
const endDialog = ref(null)
const awayDialog = ref(null)
const phase = ref('entrance')
const session = ref({ goal: '', minutes: 25, reward: '' })
const checklist = ref([])
const newTask = ref('')
const isLoggingIn = ref(false)
const isSavingRecord = ref(false)
const currentUser = ref(null)
const authReady = ref(false)
const studyRecords = ref([])
const recordsLoading = ref(false)
const recordsError = ref('')
const loginMessage = ref('')
const endMessage = ref('')
const awayDurationMs = ref(0)
const isAtDesk = computed(() => phase.value === 'studying')
const isCafeScene = computed(() => ['studying', 'completed', 'deleted'].includes(phase.value))
const paused = ref(false)
const remainingMs = ref(0)
const clockNow = ref(Date.now())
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
const recordDateFormatter = new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' })
function formatRecordDate(value) {
  const date = typeof value?.toDate === 'function' ? value.toDate() : new Date(value)
  return Number.isNaN(date.getTime()) ? '날짜 정보 없음' : recordDateFormatter.format(date)
}
function formatStudiedDuration(secondsValue) {
  const seconds = Math.max(0, Math.floor(Number(secondsValue) || 0))
  const minutes = Math.floor(seconds / 60)
  const remaining = seconds % 60
  if (!minutes) return `${remaining}초 공부`
  return remaining ? `${minutes}분 ${remaining}초 공부` : `${minutes}분 공부`
}
let teleportTimeout
let clockInterval
let deadline = 0
let sessionStartedAt = 0
let studyRecordId = ''
let stopWatchingAuth
let stopWatchingRecords
let awayStartedAt = null
let awayAudioContext = null
let baseDocumentTitle = 'Study with Mini'
let awayFaviconLink = null
let originalFaviconHref = ''
let createdAwayFavicon = false
const awayFavicon = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect x="4" y="4" width="56" height="56" rx="16" fill="#b9473f"/><path d="M32 14v23" stroke="#fff8e8" stroke-width="7" stroke-linecap="round"/><circle cx="32" cy="48" r="4" fill="#fff8e8"/></svg>')}`

function updateStudyClock() {
  clockNow.value = Date.now()
  if (!paused.value && phase.value === 'studying' && deadline <= clockNow.value) {
    window.clearInterval(clockInterval)
    phase.value = 'completed'
  }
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
  if (document.visibilityState === 'hidden') {
    if (phase.value === 'studying' && !paused.value && !awayDialog.value?.open && !endDialog.value?.open && awayStartedAt === null) {
      awayStartedAt = Date.now()
      remainingMs.value = Math.max(0, deadline - awayStartedAt)
      paused.value = true
      clockNow.value = awayStartedAt
      showAwayTabIndicator()
      playAwayAlert()
    }
    return
  }
  if (awayStartedAt === null) return
  const returnedAt = Date.now()
  const duration = returnedAt - awayStartedAt
  awayStartedAt = null
  clearAwayTabIndicator()
  clockNow.value = returnedAt
  awayDurationMs.value = duration
  awayDialog.value?.showModal()
}
function continueAfterAway(includeAwayTime) {
  const awayTime = awayDurationMs.value
  if (includeAwayTime) remainingMs.value = Math.max(0, remainingMs.value - awayTime)
  const now = Date.now()
  clockNow.value = now
  awayDialog.value?.close()
  if (remainingMs.value <= 0) {
    window.clearInterval(clockInterval)
    paused.value = false
    phase.value = 'completed'
    return
  }
  deadline = now + remainingMs.value
  paused.value = false
  phase.value = 'studying'
  startStudyClock()
}
function clearAwayDuration() {
  awayDurationMs.value = 0
}

function previewStudy(values) {
  const alreadyInCafe = isCafeScene.value
  prepareAwayAlert()
  studyRecordId = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`
  session.value = values
  checklist.value = values.goal.split(/[\n,，、]/).map(item => item.trim()).filter(Boolean).map((label, index) => ({ id: index, label, done: false }))
  paused.value = false
  remainingMs.value = values.minutes * 60_000
  if (alreadyInCafe) {
    phase.value = 'studying'
    clockNow.value = Date.now()
    sessionStartedAt = clockNow.value
    deadline = clockNow.value + remainingMs.value
    startStudyClock()
    return
  }
  phase.value = 'teleporting'
  teleportTimeout = window.setTimeout(() => {
    phase.value = 'studying'
    sessionStartedAt = Date.now()
    deadline = sessionStartedAt + remainingMs.value
    startStudyClock()
  }, 520)
}
function makeStudyRecord() {
  const remaining = paused.value ? remainingMs.value : Math.max(0, deadline - Date.now())
  const studiedSeconds = Math.max(0, Math.floor((session.value.minutes * 60_000 - remaining) / 1000))
  return {
    id: studyRecordId,
    initialGoal: session.value.goal,
    actualStudy: session.value.goal,
    reward: session.value.reward,
    result: 'success',
    targetMinutes: session.value.minutes,
    studiedSeconds,
    startedAt: new Date(sessionStartedAt || Date.now()).toISOString(),
    finishedAt: new Date().toISOString(),
  }
}
function finishStudySuccessfully() {
  window.clearInterval(clockInterval)
  paused.value = false
  remainingMs.value = 0
  endDialog.value?.close()
  phase.value = 'completed'
}
function openEndDialog() {
  endMessage.value = ''
  endDialog.value?.showModal()
}
async function saveStudyRecord() {
  if (!currentUser.value || isSavingRecord.value) return
  isSavingRecord.value = true
  endMessage.value = ''
  try {
    await saveCloudStudyRecord(currentUser.value.uid, makeStudyRecord())
    finishStudySuccessfully()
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
    const credential = await signInWithGoogle()
    currentUser.value = credential.user
    await saveCloudStudyRecord(credential.user.uid, makeStudyRecord())
    finishStudySuccessfully()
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
  window.clearInterval(clockInterval)
  endDialog.value?.close()
  paused.value = false
  session.value = { goal: '', minutes: 25, reward: '' }
  checklist.value = []
  newTask.value = ''
  remainingMs.value = 0
  deadline = 0
  phase.value = 'deleted'
}
function togglePause() {
  if (!isAtDesk.value) return
  if (paused.value) {
    deadline = Date.now() + remainingMs.value
    paused.value = false
  } else {
    remainingMs.value = Math.max(0, deadline - Date.now())
    paused.value = true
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
  isLoggingIn.value = true
  loginMessage.value = ''
  try {
    const credential = await signInWithGoogle()
    loginMessage.value = `${credential.user.displayName || 'Google 계정'}으로 로그인했어요.`
  } catch (error) {
    console.error('로그인에 실패했습니다.', error)
    loginMessage.value = '로그인하지 못했어요. 다시 시도해 주세요.'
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
  try {
    stopWatchingAuth = watchAuth(user => {
      currentUser.value = user
      authReady.value = true
      if (user) loginMessage.value = `${user.displayName || user.email || 'Google 계정'}으로 로그인했어요.`
      else loginMessage.value = ''
      stopWatchingRecords?.()
      stopWatchingRecords = null
      studyRecords.value = []
      recordsError.value = ''
      recordsLoading.value = Boolean(user)
      if (user) {
        try {
          stopWatchingRecords = watchCloudStudyRecords(user.uid, records => {
            studyRecords.value = records
            recordsLoading.value = false
          }, error => {
            console.error('공부 기록을 불러오지 못했습니다.', error)
            recordsLoading.value = false
            recordsError.value = '공부 기록을 불러오지 못했어요.'
          })
        } catch (error) {
          console.error('공부 기록 구독을 시작하지 못했습니다.', error)
          recordsLoading.value = false
          recordsError.value = '공부 기록을 불러오지 못했어요.'
        }
      }
    })
  } catch (error) {
    console.warn('로그인 상태를 확인하지 못했습니다.', error)
    authReady.value = true
  }
})
onBeforeUnmount(() => {
  window.clearTimeout(teleportTimeout)
  window.clearInterval(clockInterval)
  document.removeEventListener('visibilitychange', handleVisibilityChange)
  stopWatchingAuth?.()
  stopWatchingRecords?.()
  clearAwayTabIndicator()
  awayAudioContext?.close().catch(() => {})
})
</script>

<template>
  <main class="workspace" :class="{ 'is-studying': isAtDesk }">
    <h1 class="sr-only">Study with Mini — 동화 속 도서관</h1>
    <section class="library-pane" aria-label="도서관">
    <div class="library-stage" :class="`is-${phase}`">
      <img class="library-background" :src="isCafeScene ? '/assets/library/cafe-background.png' : '/assets/library/portal-island-background.png'"
        :alt="isCafeScene ? '높은 층고의 아늑한 카페와 중앙의 공부 책상' : '어두운 밤하늘에 떠 있는 작은 풀섬'"
        width="1672" height="941" fetchpriority="high" draggable="false" />
      <div v-if="!isCafeScene" class="portal-light" aria-hidden="true" />
      <div class="fairy-lights" aria-hidden="true"><i v-for="n in 7" :key="n" :style="{ '--i': n }" /></div>
      <div v-if="!isCafeScene" class="entrance-character" :class="{ 'is-vanishing': phase === 'teleporting' }">
        <img src="/assets/library/character-student.png" alt="초록색 옷을 입고 입구에 서 있는 캐릭터" draggable="false" />
      </div>
      <img v-if="!isCafeScene" class="magic-door" :class="{ 'door-opening': phase === 'teleporting' }" src="/assets/library/portal-door.png" alt="" aria-hidden="true" />
      <div v-if="phase === 'teleporting'" class="teleport-effect" aria-hidden="true">
        <span v-for="n in 8" :key="n" :style="{ '--particle': n }">✦</span>
      </div>
      <template v-if="phase === 'entrance'">
        <p class="speech-bubble">네 자리를 준비해 뒀어!</p>
      </template>
      <template v-if="isCafeScene">
        <template v-if="phase === 'completed'">
          <img class="success-character" src="/assets/library/character-success.png" alt="정면을 보고 만세하며 웃는 캐릭터" draggable="false" />
          <p class="success-bubble" role="status">공부 끝! <span aria-hidden="true">♥</span></p>
        </template>
        <template v-else-if="phase === 'deleted'">
          <img class="retry-character" src="/assets/library/character-encouraging.png" alt="당당하게 서서 응원하는 캐릭터" draggable="false" />
          <p class="retry-bubble" role="status">괜찮아! 다시해보자</p>
        </template>
        <template v-else>
        <div class="study-book" :class="{ 'is-paused': paused }" aria-hidden="true">
          <img :src="paused ? '/assets/library/study-book-closed.png' : '/assets/library/study-book.png'" alt="" />
        </div>
        <img class="studying-character" :class="{ 'is-dozing': paused }"
          :src="paused ? '/assets/library/character-sleeping.png' : '/assets/library/character-studying.png'"
          :alt="paused ? '책상에 엎드려 잠시 쉬는 캐릭터' : '앞줄 가운데 책상에 앉아 공부하는 캐릭터'" draggable="false" />
        <div v-if="paused" class="sleep-zzz" aria-hidden="true">
          <span>Z</span><span>z</span><span>z</span>
        </div>
        <div class="chair-front" aria-hidden="true" />
        </template>
      </template>
      <section v-if="isAtDesk" class="goal-plaque" aria-label="오늘의 목표">
        <p class="goal-plaque-label"><span aria-hidden="true">✦</span> 오늘의 목표 <span aria-hidden="true">✦</span></p>
        <h2>{{ session.goal }}</h2>
        <div class="goal-plaque-divider" aria-hidden="true"><span>◆</span></div>
        <p class="goal-plaque-note">미니와 함께 하나씩 이루어 봐요.</p>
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
          :aria-valuenow="timerProgress" :aria-valuetext="phase === 'completed' ? '목표 시간 완료' : phase === 'deleted' ? '새 공부를 시작할 수 있어요' : `${timeLabel} 남음`"
          :style="{ '--timer-progress': `${timerProgress}%` }">
          <div class="timer-ring-inner">
            <p class="timer-digits">{{ isAtDesk ? timeLabel : '00:00' }}</p>
            <p class="timer-ring-caption">{{ phase === 'completed' ? '목표 시간 완료' : phase === 'deleted' ? '새 목표 대기 중' : '남은 시간' }}</p>
          </div>
        </div>
        <p v-if="phase === 'completed'" class="timer-idle">정한 집중 시간을 마쳤어요.</p>
        <p v-else-if="phase === 'deleted'" class="timer-idle">기록을 삭제했어요. 새 목표로 다시 시작해 볼까요?</p>
        <p v-if="isAtDesk && session.reward" class="timer-reward">끝나고 받을 보상 <strong>{{ session.reward }}</strong></p>
        <div v-if="isAtDesk" class="timer-actions">
          <button class="timer-toggle" :class="{ 'is-paused': paused }" @click="togglePause">{{ paused ? '▶ 재개' : 'Ⅱ 일시정지' }}</button>
          <button class="timer-end" @click="openEndDialog">종료</button>
        </div>
        <button v-if="phase === 'completed' || phase === 'deleted'" class="timer-toggle" @click="setupDialog.open(session)">다시 시작하기</button>
      </section>
      <section v-if="!isAtDesk && phase !== 'completed' && phase !== 'deleted'" class="intro-panel">
        <div class="intro-copy">
          <p class="intro-lead">혼자서는 집중하기 어려운<br />순간도 있으니까요.</p>
          <p class="intro-detail">잠시 다른 화면에 한눈을 팔면<br /><strong>미니가 알림을 보내줄 거예요.</strong></p>
          <p class="intro-ask">우리 함께 공부해 볼까요?</p>
        </div>
        <div v-if="phase === 'entrance'" class="pane-actions">
          <button class="pixel-button" @click="setupDialog.open(session)">시작하기</button>
          <button class="login-button" :disabled="isLoggingIn || !authReady" @click="handleAuthButton">
            {{ isLoggingIn ? (currentUser ? '로그아웃 중…' : '로그인 중…') : currentUser ? '로그아웃' : authReady ? '로그인하기' : '확인 중…' }}
          </button>
        </div>
        <p v-if="loginMessage" class="login-message" role="status">{{ loginMessage }}</p>
      </section>
      <section v-if="isAtDesk || phase === 'completed' || phase === 'deleted'" class="records-panel" aria-labelledby="records-title">
        <div class="records-heading">
          <h2 id="records-title">공부 기록</h2>
          <span v-if="currentUser && !recordsLoading">{{ studyRecords.length }}개</span>
        </div>
        <p v-if="!authReady" class="records-message">로그인 상태를 확인하고 있어요.</p>
        <p v-else-if="!currentUser" class="records-message">로그인하면 이곳에서 공부 기록을 확인할 수 있어요.</p>
        <p v-else-if="recordsLoading" class="records-message">공부 기록을 불러오고 있어요.</p>
        <p v-else-if="recordsError" class="records-message records-error">{{ recordsError }}</p>
        <p v-else-if="studyRecords.length === 0" class="records-message">아직 저장된 공부 기록이 없어요.</p>
        <ul v-else class="study-record-list" aria-label="최근 공부 기록">
          <li v-for="record in studyRecords" :key="record.id">
            <time :datetime="record.finishedAt">{{ formatRecordDate(record.finishedAt) }}</time>
            <p>{{ record.actualStudy || record.initialGoal }}</p>
            <span>{{ formatStudiedDuration(record.studiedSeconds) }} · 목표 {{ record.targetMinutes }}분</span>
          </li>
        </ul>
      </section>
    </aside>
    <p class="sr-only" role="status">{{ phase === 'teleporting' ? '책상으로 이동하고 있어요.' : isAtDesk ? '공부 중 화면입니다.' : '' }}</p>
    <StudySetupDialog ref="setupDialog" @start="previewStudy" />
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
    <dialog ref="endDialog" class="study-dialog end-dialog" aria-labelledby="end-dialog-title">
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
