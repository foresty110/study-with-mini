<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import {
  addRocketActivity,
  addRocketFootstep,
  createRocketProject,
  deleteRocketActivity,
  deleteRocketFootstep,
  loadRocketProject,
  updateRocketActivity,
  updateRocketFootstep,
} from '../lib/rocketProject'
import { kstDayKey } from '../lib/studyDay'

const props = defineProps({
  user: { type: Object, default: null },
})
const emit = defineEmits(['project-change', 'login'])
const dialog = ref(null)
const activeTab = ref('status')
const project = ref(null)
const activities = ref([])
const footsteps = ref([])
const loading = ref(false)
const saving = ref(false)
const errorMessage = ref('')
const overlay = ref('')
const formMessage = ref('')
const dayClock = ref(Date.now())
const createDraft = ref({ name: '', goal: '', activityTypes: [{ id: 'new-activity-type', name: '', targetCount: 1 }] })
const activityDraft = ref({ title: '', typeId: '' })
const footstepDraft = ref({ dateKey: kstDayKey(Date.now()), title: '', content: '' })
const editActivityId = ref('')
const editActivityTitle = ref('')
const editFootstepId = ref('')
const pendingDelete = ref(null)
let loadRequest = 0
let loadedUserId = null
let loadingUserId = null
let loadPromise = null
const dayClockTimer = window.setInterval(() => { dayClock.value = Date.now() }, 60_000)
onBeforeUnmount(() => window.clearInterval(dayClockTimer))

function makeId() {
  return globalThis.crypto?.randomUUID?.() || `rocket-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

const totalTarget = computed(() => project.value?.activityTypes?.reduce((sum, type) => sum + Number(type.targetCount || 0), 0) || 0)
const completedTotal = computed(() => activities.value.filter(item => item.done).length)
const progress = computed(() => totalTarget.value ? Math.floor(completedTotal.value / totalTarget.value * 100) : 0)
const stageIndex = computed(() => Math.min(4, Math.floor(progress.value / 20)))
const stageNames = ['설계', '부품 제작', '조립', '테스트', '발사']
const stageName = computed(() => stageNames[stageIndex.value])
const dayCount = computed(() => {
  if (!project.value?.startedAt) return 1
  const start = Date.parse(`${project.value.startedAt}T00:00:00+09:00`)
  const today = Date.parse(`${kstDayKey(dayClock.value)}T00:00:00+09:00`)
  return Math.max(1, Math.floor((today - start) / 86_400_000) + 1)
})
const sortedActivities = computed(() => [...activities.value].sort((a, b) => a.createdAt.localeCompare(b.createdAt)))
const summary = computed(() => project.value ? {
  name: project.value.name,
  stage: stageName.value,
  progress: progress.value,
  completed: completedTotal.value,
  total: totalTarget.value,
} : null)

watch(summary, value => emit('project-change', value), { immediate: true })
watch(() => props.user?.uid, () => {
  project.value = null
  activities.value = []
  footsteps.value = []
  errorMessage.value = ''
  loadedUserId = null
  loadingUserId = null
  emit('project-change', null)
  if (props.user?.uid) void loadProject()
}, { immediate: true })

function open() {
  activeTab.value = 'status'
  dialog.value?.showModal()
  void loadProject(true)
}

function closeOverlay() {
  if (saving.value) return
  overlay.value = ''
  formMessage.value = ''
  pendingDelete.value = null
}

function handleCancel(event) {
  if (overlay.value) {
    event.preventDefault()
    closeOverlay()
  }
}

function handleTabKey(event) {
  const tabs = [...event.currentTarget.parentElement.querySelectorAll('[role="tab"]')]
  const currentIndex = tabs.indexOf(event.currentTarget)
  let nextIndex = currentIndex
  if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % tabs.length
  else if (event.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + tabs.length) % tabs.length
  else if (event.key === 'Home') nextIndex = 0
  else if (event.key === 'End') nextIndex = tabs.length - 1
  else return
  event.preventDefault()
  activeTab.value = nextIndex === 0 ? 'status' : 'activity'
  closeOverlay()
  tabs[nextIndex].focus()
}

function resetCreateDraft() {
  createDraft.value = { name: '', goal: '', activityTypes: [{ id: makeId(), name: '', targetCount: 1 }] }
  formMessage.value = ''
}

function addActivityType() {
  if (createDraft.value.activityTypes.length >= 5) return
  createDraft.value.activityTypes.push({ id: makeId(), name: '', targetCount: 1 })
}

function removeActivityType(id) {
  if (createDraft.value.activityTypes.length <= 1) return
  createDraft.value.activityTypes = createDraft.value.activityTypes.filter(item => item.id !== id)
}

async function loadProject(force = false) {
  const userId = props.user?.uid || null
  if (loadingUserId === userId && loadPromise) return loadPromise
  if (!force && loadedUserId === userId) return
  const request = ++loadRequest
  loadingUserId = userId
  project.value = null
  activities.value = []
  footsteps.value = []
  errorMessage.value = ''
  if (!userId) {
    loading.value = false
    loadedUserId = null
    loadingUserId = null
    return
  }
  loading.value = true
  loadPromise = (async () => {
    try {
      const result = await loadRocketProject(userId)
      if (request !== loadRequest || props.user?.uid !== userId) return
      project.value = result
      activities.value = result?.activities || []
      footsteps.value = result?.footsteps || []
      activityDraft.value.typeId = result?.activityTypes?.[0]?.id || ''
    } catch (error) {
      console.error('로켓 프로젝트를 불러오지 못했습니다.', error)
      if (request === loadRequest) errorMessage.value = '오류가 발생했습니다. 새로고침해주세요'
    } finally {
      if (request === loadRequest) {
        loading.value = false
        loadedUserId = userId
        loadingUserId = null
        loadPromise = null
      }
    }
  })()
  return loadPromise
}

async function performSave(action) {
  if (saving.value) return false
  const userId = props.user?.uid
  if (!userId) return false
  saving.value = true
  errorMessage.value = ''
  formMessage.value = ''
  try {
    await action(userId)
    return true
  } catch (error) {
    if (error?.code === 'rocket-project/activity-limit') formMessage.value = error.message
    else if (error?.code === 'rocket-project/already-exists') {
      errorMessage.value = '이미 생성된 프로젝트가 있어요. 새로고침해주세요'
      await loadProject(true)
    } else {
      console.error('로켓 프로젝트 저장에 실패했습니다.', error)
      errorMessage.value = '오류가 발생했습니다. 새로고침해주세요'
    }
    return false
  } finally {
    saving.value = false
  }
}

async function saveNewProject() {
  const name = createDraft.value.name.trim()
  const goal = createDraft.value.goal.trim()
  const types = createDraft.value.activityTypes.map(item => ({
    ...item,
    name: item.name.trim(),
    targetCount: Number(item.targetCount),
  }))
  if (!name || !goal || types.some(item => !item.name || !Number.isInteger(item.targetCount) || item.targetCount < 1)) {
    formMessage.value = '모든 항목을 올바르게 입력해 주세요.'
    return
  }
  if (!props.user) {
    emit('login')
    return
  }
  const created = await performSave(async userId => {
    const result = await createRocketProject(userId, { name, goal, activityTypes: types })
    if (props.user?.uid !== userId) return
    project.value = result
    activities.value = []
    footsteps.value = []
  })
  if (created) {
    closeOverlay()
    activeTab.value = 'status'
  }
}

async function addActivity() {
  const title = activityDraft.value.title.trim()
  if (!title || title.length > 150 || !activityDraft.value.typeId) {
    formMessage.value = '활동 제목과 종류를 확인해 주세요.'
    return
  }
  const created = await performSave(async userId => {
    const item = await addRocketActivity(userId, { title, typeId: activityDraft.value.typeId })
    if (props.user?.uid !== userId) return
    activities.value.push(item)
    activityDraft.value.title = ''
  })
  if (created) formMessage.value = ''
}

async function toggleActivity(item) {
  const nextDone = !item.done
  const saved = await performSave(async userId => {
    await updateRocketActivity(userId, item.id, { done: nextDone })
    if (props.user?.uid !== userId) return
    item.done = nextDone
  })
  if (!saved) return
}

function startActivityEdit(item) {
  editActivityId.value = item.id
  editActivityTitle.value = item.title
  formMessage.value = ''
}

async function saveActivityEdit(item) {
  const title = editActivityTitle.value.trim()
  if (!title || title.length > 150) {
    formMessage.value = '활동 제목은 1~150자로 입력해 주세요.'
    return
  }
  const saved = await performSave(async userId => {
    await updateRocketActivity(userId, item.id, { title })
    if (props.user?.uid !== userId) return
    item.title = title
    editActivityId.value = ''
  })
  if (saved) formMessage.value = ''
}

function startFootstepAdd() {
  editFootstepId.value = ''
  footstepDraft.value = { dateKey: kstDayKey(Date.now()), title: '', content: '' }
  formMessage.value = ''
  overlay.value = 'footstep'
}

function startFootstepEdit(item) {
  editFootstepId.value = item.id
  footstepDraft.value = { dateKey: item.dateKey, title: item.title, content: item.content }
  formMessage.value = ''
  overlay.value = 'footstep'
}

async function saveFootstep() {
  const data = {
    dateKey: footstepDraft.value.dateKey,
    title: footstepDraft.value.title.trim(),
    content: footstepDraft.value.content.trim(),
  }
  if (!data.dateKey || !data.title || !data.content || data.title.length > 100 || data.content.length > 1000) {
    formMessage.value = '날짜와 제목, 내용을 확인해 주세요.'
    return
  }
  const saved = await performSave(async userId => {
    if (editFootstepId.value) {
      await updateRocketFootstep(userId, editFootstepId.value, data)
      if (props.user?.uid !== userId) return
      const item = footsteps.value.find(entry => entry.id === editFootstepId.value)
      if (item) Object.assign(item, data, { updatedAt: new Date().toISOString() })
      footsteps.value.sort((a, b) => b.dateKey.localeCompare(a.dateKey) || b.createdAt.localeCompare(a.createdAt))
    } else {
      const item = await addRocketFootstep(userId, data)
      if (props.user?.uid !== userId) return
      footsteps.value.push(item)
      footsteps.value.sort((a, b) => b.dateKey.localeCompare(a.dateKey) || b.createdAt.localeCompare(a.createdAt))
    }
  })
  if (saved) closeOverlay()
}

function askDelete(kind, item) {
  pendingDelete.value = { kind, item }
  overlay.value = 'confirm-delete'
}

async function confirmDelete() {
  const pending = pendingDelete.value
  if (!pending) return
  const saved = await performSave(async userId => {
    if (pending.kind === 'activity') {
      await deleteRocketActivity(userId, pending.item.id)
      if (props.user?.uid !== userId) return
      activities.value = activities.value.filter(item => item.id !== pending.item.id)
    } else {
      await deleteRocketFootstep(userId, pending.item.id)
      if (props.user?.uid !== userId) return
      footsteps.value = footsteps.value.filter(item => item.id !== pending.item.id)
    }
  })
  if (saved) closeOverlay()
}

function typeProgress(type) {
  const items = activities.value.filter(item => item.typeId === type.id)
  const completed = items.filter(item => item.done).length
  return { completed, count: items.length, target: type.targetCount, percent: type.targetCount ? Math.min(100, Math.floor(completed / type.targetCount * 100)) : 0 }
}

const selectedActivityTypeIsFull = computed(() => {
  const type = project.value?.activityTypes?.find(item => item.id === activityDraft.value.typeId)
  return type ? typeProgress(type).count >= type.targetCount : true
})

function formatDay(dayKey) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dayKey || '')
  return match ? `${match[1]}.${match[2]}.${match[3]}` : dayKey
}

defineExpose({ open })
</script>

<template>
  <dialog ref="dialog" class="study-dialog rocket-project-dialog rocket-project-detail-dialog" aria-labelledby="rocket-project-dialog-title" @cancel="handleCancel">
    <div class="dialog-inner rocket-project-detail-inner">
      <button type="button" class="dialog-close" aria-label="로켓 프로젝트 상세 닫기" @click="dialog.close()">×</button>
      <header class="rocket-detail-header">
        <img src="/assets/ui/rocket-project.png" alt="" />
        <h2 id="rocket-project-dialog-title">로켓 프로젝트</h2>
      </header>
      <div class="rocket-project-tabs" role="tablist" aria-label="로켓 프로젝트 상세 탭">
        <button id="rocket-status-tab" type="button" role="tab" :aria-selected="activeTab === 'status'" :tabindex="activeTab === 'status' ? 0 : -1" aria-controls="rocket-status-panel" :disabled="saving" @keydown="handleTabKey" @click="activeTab = 'status'; closeOverlay()">프로젝트 현황</button>
        <button id="rocket-activity-tab" type="button" role="tab" :aria-selected="activeTab === 'activity'" :tabindex="activeTab === 'activity' ? 0 : -1" aria-controls="rocket-activity-panel" :disabled="saving" @keydown="handleTabKey" @click="activeTab = 'activity'; closeOverlay()">활동</button>
      </div>
      <p v-if="saving" class="rocket-saving-message" role="status">저장 중</p>
      <p v-if="errorMessage" class="rocket-error-message" role="alert">{{ errorMessage }}</p>
      <p v-if="loading" class="rocket-state-message" role="status">불러오는 중…</p>
      <template v-else>
        <section v-if="activeTab === 'status'" id="rocket-status-panel" role="tabpanel" aria-labelledby="rocket-status-tab" class="rocket-tab-panel">
          <template v-if="project">
            <div class="rocket-status-overview">
              <div class="rocket-status-image" :class="`is-stage-${stageIndex}`" role="img" :aria-label="`${stageName} 단계 로켓`" />
              <div class="rocket-status-copy">
                <p class="rocket-project-day">준비 {{ dayCount }}일차</p>
                <h3>{{ project.name }}</h3>
                <p class="rocket-project-goal">{{ project.goal }}</p>
                <p class="rocket-project-stage">{{ stageName }}</p>
                <div class="rocket-project-progress-label"><span>제작 진행률</span><strong>{{ progress }}%</strong></div>
                <div class="rocket-project-progress" role="progressbar" aria-label="로켓 제작 진행률" :aria-valuenow="progress" aria-valuemin="0" aria-valuemax="100"><span :style="{ width: `${progress}%` }" /></div>
                <p class="rocket-project-count">완료 {{ completedTotal }} / {{ totalTarget }}개</p>
              </div>
            </div>
            <ol class="rocket-stage-list" aria-label="로켓 제작 단계">
              <li v-for="(name, index) in stageNames" :key="name" :class="{ 'is-current': index === stageIndex, 'is-complete': index < stageIndex }">
                <span>{{ index < stageIndex ? '✓' : index + 1 }}</span><small>{{ name }}</small>
              </li>
            </ol>
            <section class="rocket-footsteps-section" aria-labelledby="rocket-footsteps-title">
              <div class="rocket-section-heading"><h3 id="rocket-footsteps-title">발자취</h3><button class="pixel-button rocket-small-action" type="button" :disabled="saving" @click="startFootstepAdd">+추가</button></div>
              <p v-if="!footsteps.length" class="rocket-empty-inline">첫 발자취를 남겨보세요</p>
              <ol v-else class="rocket-footsteps-list">
                <li v-for="item in footsteps" :key="item.id">
                  <span class="rocket-footstep-marker" aria-hidden="true" />
                  <time :datetime="item.dateKey">{{ formatDay(item.dateKey) }}</time>
                  <div class="rocket-footstep-content"><strong>{{ item.title }}</strong><p>{{ item.content }}</p></div>
                  <div class="rocket-item-actions"><button type="button" :disabled="saving" @click="startFootstepEdit(item)">수정</button><button type="button" :disabled="saving" @click="askDelete('footstep', item)">삭제</button></div>
                </li>
              </ol>
            </section>
          </template>
          <div v-else-if="!errorMessage && !props.user" class="rocket-empty-state">
            <p>진행 중인 프로젝트가 없어요</p>
            <button class="pixel-button" type="button" @click="emit('login')">로그인하기</button>
          </div>
          <div v-else-if="!errorMessage" class="rocket-empty-state">
            <p>진행 중인 프로젝트가 없어요</p>
            <button class="pixel-button" type="button" :disabled="saving" @click="resetCreateDraft(); overlay = 'create'">생성하기</button>
          </div>
        </section>
        <section v-else id="rocket-activity-panel" role="tabpanel" aria-labelledby="rocket-activity-tab" class="rocket-tab-panel">
          <template v-if="project">
            <section class="rocket-type-progress" aria-label="활동 종류별 진척도">
              <article v-for="type in project.activityTypes" :key="type.id" class="rocket-type-progress-item">
                <div><strong>{{ type.name }}</strong><span>{{ typeProgress(type).completed }} / {{ type.targetCount }}</span></div>
                <div class="rocket-project-progress" role="progressbar" :aria-label="`${type.name} 진행률`" :aria-valuenow="typeProgress(type).percent" aria-valuemin="0" aria-valuemax="100"><span :style="{ width: `${typeProgress(type).percent}%` }" /></div>
              </article>
            </section>
            <form class="rocket-activity-form" @submit.prevent="addActivity">
              <label class="sr-only" for="rocket-activity-title">활동 내용</label>
              <input id="rocket-activity-title" v-model="activityDraft.title" type="text" maxlength="150" placeholder="활동을 입력해 주세요" required :disabled="saving" />
              <label class="sr-only" for="rocket-activity-type">활동 종류</label>
              <select id="rocket-activity-type" v-model="activityDraft.typeId" required :disabled="saving || !project.activityTypes.length">
              <option v-for="type in project.activityTypes" :key="type.id" :value="type.id" :disabled="typeProgress(type).count >= type.targetCount">{{ type.name }}{{ typeProgress(type).count >= type.targetCount ? ' (목표 완료)' : '' }}</option>
              </select>
              <button class="pixel-button" type="submit" :disabled="saving || selectedActivityTypeIsFull">추가</button>
            </form>
            <p v-if="formMessage" class="rocket-error-message" role="alert">{{ formMessage }}</p>
            <ul v-if="sortedActivities.length" class="rocket-activity-list">
              <li v-for="item in sortedActivities" :key="item.id" :class="{ 'is-done': item.done }">
                <template v-if="editActivityId === item.id">
                  <form class="rocket-activity-edit" @submit.prevent="saveActivityEdit(item)">
                    <input v-model="editActivityTitle" type="text" maxlength="150" :aria-label="`${item.title} 활동 수정`" required />
                    <button class="pixel-button" type="submit" :disabled="saving">저장</button>
                    <button class="pixel-button is-secondary" type="button" @click="editActivityId = ''">취소</button>
                  </form>
                </template>
                <template v-else>
                  <label class="rocket-activity-label"><input type="checkbox" :checked="item.done" :disabled="saving" @change="toggleActivity(item)" /><span>{{ item.title }}</span></label>
                  <small>{{ project.activityTypes.find(type => type.id === item.typeId)?.name }}</small>
                  <div class="rocket-item-actions"><button type="button" :disabled="saving" @click="startActivityEdit(item)">수정</button><button type="button" :disabled="saving" @click="askDelete('activity', item)">삭제</button></div>
                </template>
              </li>
            </ul>
            <p v-else class="rocket-empty-inline">활동을 추가해보세요</p>
          </template>
          <div v-else-if="!errorMessage && !props.user" class="rocket-empty-state"><p>프로젝트를 만들려면 로그인해 주세요.</p><button class="pixel-button" type="button" @click="emit('login')">로그인하기</button></div>
          <div v-else-if="!errorMessage" class="rocket-empty-state"><p>활동을 등록하려면 먼저 프로젝트를 만들어 주세요.</p><button class="pixel-button" type="button" @click="activeTab = 'status'">프로젝트 현황 보기</button></div>
        </section>
      </template>

      <div v-if="overlay" class="rocket-nested-overlay" @click.self="closeOverlay">
        <section v-if="overlay === 'create'" class="rocket-nested-dialog" role="dialog" aria-modal="true" aria-labelledby="rocket-create-title">
          <button class="dialog-close" type="button" aria-label="프로젝트 생성 닫기" @click="closeOverlay">×</button>
          <h3 id="rocket-create-title">프로젝트 생성</h3>
          <form @submit.prevent="saveNewProject">
            <label for="rocket-project-name">프로젝트명</label><input id="rocket-project-name" v-model="createDraft.name" type="text" maxlength="50" required :disabled="saving" />
            <label for="rocket-project-goal">목표</label><textarea id="rocket-project-goal" v-model="createDraft.goal" maxlength="300" rows="3" required :disabled="saving" />
            <fieldset class="rocket-type-editor"><legend>활동 종류와 목표 개수</legend>
              <div v-for="(type, index) in createDraft.activityTypes" :key="type.id" class="rocket-type-editor-row">
                <label :for="`rocket-type-name-${index}`">활동 종류 {{ index + 1 }}</label><input :id="`rocket-type-name-${index}`" v-model="type.name" type="text" maxlength="50" required :disabled="saving" />
                <label :for="`rocket-type-count-${index}`">목표 개수</label><input :id="`rocket-type-count-${index}`" v-model.number="type.targetCount" type="number" min="1" step="1" required :disabled="saving" />
                <button v-if="createDraft.activityTypes.length > 1" type="button" class="rocket-type-remove" :disabled="saving" @click="removeActivityType(type.id)">삭제</button>
              </div>
              <button type="button" class="rocket-text-button" :disabled="saving || createDraft.activityTypes.length >= 5" @click="addActivityType">+ 활동 종류 추가 ({{ createDraft.activityTypes.length }}/5)</button>
            </fieldset>
            <p v-if="formMessage" class="rocket-error-message" role="alert">{{ formMessage }}</p>
            <div class="rocket-dialog-actions"><button class="pixel-button is-secondary" type="button" :disabled="saving" @click="closeOverlay">취소</button><button class="pixel-button" type="submit" :disabled="saving">{{ saving ? '저장 중…' : '생성' }}</button></div>
          </form>
        </section>
        <section v-else-if="overlay === 'footstep'" class="rocket-nested-dialog" role="dialog" aria-modal="true" aria-labelledby="rocket-footstep-title">
          <button class="dialog-close" type="button" aria-label="발자취 입력 닫기" @click="closeOverlay">×</button>
          <h3 id="rocket-footstep-title">{{ editFootstepId ? '발자취 수정' : '발자취 추가' }}</h3>
          <form @submit.prevent="saveFootstep">
            <label for="rocket-footstep-date">날짜</label><input id="rocket-footstep-date" v-model="footstepDraft.dateKey" type="date" required :disabled="saving" />
            <label for="rocket-footstep-title-input">제목</label><input id="rocket-footstep-title-input" v-model="footstepDraft.title" type="text" maxlength="100" required :disabled="saving" />
            <label for="rocket-footstep-content">내용</label><textarea id="rocket-footstep-content" v-model="footstepDraft.content" maxlength="1000" rows="5" required :disabled="saving" />
            <p v-if="formMessage" class="rocket-error-message" role="alert">{{ formMessage }}</p>
            <div class="rocket-dialog-actions"><button class="pixel-button is-secondary" type="button" :disabled="saving" @click="closeOverlay">취소</button><button class="pixel-button" type="submit" :disabled="saving">{{ saving ? '저장 중…' : '등록' }}</button></div>
          </form>
        </section>
        <section v-else class="rocket-nested-dialog rocket-confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="rocket-delete-title">
          <h3 id="rocket-delete-title">{{ pendingDelete?.kind === 'activity' ? '활동 삭제' : '발자취 삭제' }}</h3>
          <p>이 항목을 삭제할까요?</p><strong>{{ pendingDelete?.item.title }}</strong>
          <div class="rocket-dialog-actions"><button class="pixel-button is-secondary" type="button" :disabled="saving" @click="closeOverlay">취소</button><button class="pixel-button is-danger" type="button" :disabled="saving" @click="confirmDelete">{{ saving ? '삭제 중…' : '삭제' }}</button></div>
        </section>
      </div>
    </div>
  </dialog>
</template>
