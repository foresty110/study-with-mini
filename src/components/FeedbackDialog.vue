<script setup>
import { nextTick, ref, watch } from 'vue'
import { kstDayKey } from '../lib/studyDay'
import { loadFeedbackCount, submitFeedback, MAX_DAILY_FEEDBACK, MAX_FEEDBACK_TITLE_LENGTH, MAX_FEEDBACK_CONTENT_LENGTH } from '../lib/feedback'

const props = defineProps({ user: { type: Object, default: null }, dayKey: { type: String, required: true } })
const dialog = ref(null)
const titleInput = ref(null)
const title = ref('')
const content = ref('')
const count = ref(null)
const loading = ref(false)
const saving = ref(false)
const notice = ref('')
const noticeError = ref(false)
let opener = null
let requestId = 0

async function open(trigger) {
  if (!props.user || dialog.value?.open) return
  opener = trigger || null
  title.value = ''
  content.value = ''
  notice.value = ''
  noticeError.value = false
  count.value = null
  dialog.value.showModal()
  await nextTick()
  titleInput.value?.focus()
  await refreshCount()
}

async function refreshCount() {
  if (!props.user || !dialog.value?.open) return
  const userId = props.user.uid
  const dayKey = props.dayKey
  const thisRequest = ++requestId
  count.value = null
  loading.value = true
  try {
    const nextCount = await loadFeedbackCount(userId, dayKey)
    if (thisRequest === requestId && dialog.value?.open && props.user?.uid === userId && props.dayKey === dayKey) count.value = nextCount
  } catch (error) {
    console.error('제보 건수를 읽지 못했습니다.', error)
    if (thisRequest === requestId) { notice.value = '제보 현황을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.'; noticeError.value = true }
  } finally {
    if (thisRequest === requestId) loading.value = false
  }
}

function close() { if (!saving.value) dialog.value?.close() }
function onClose() { requestId++; opener?.focus(); opener = null }

async function submit() {
  if (saving.value || loading.value || !props.user) return
  const cleanTitle = title.value.trim()
  const cleanContent = content.value.trim()
  noticeError.value = true
  if (!cleanTitle || !cleanContent) { notice.value = '제목과 내용을 모두 입력해 주세요.'; return }
  if (count.value >= MAX_DAILY_FEEDBACK) { notice.value = '오늘은 제보를 10개까지 제출할 수 있어요. 내일 다시 이용해 주세요.'; return }
  const userId = props.user.uid
  saving.value = true
  notice.value = '저장 중…'
  noticeError.value = false
  try {
    const result = await submitFeedback(userId, cleanTitle, cleanContent)
    if (props.user?.uid !== userId || !dialog.value?.open) return
    count.value = result.dayKey === kstDayKey(Date.now()) ? result.count : null
    title.value = ''
    content.value = ''
    notice.value = '제보가 접수되었어요.'
  } catch (error) {
    console.error('제보 저장에 실패했습니다.', error)
    noticeError.value = true
    notice.value = error?.code === 'feedback/daily-limit'
      ? error.message
      : '제보를 저장하지 못했어요. 잠시 후 다시 시도해 주세요.'
    if (error?.code === 'feedback/daily-limit') count.value = MAX_DAILY_FEEDBACK
  } finally { saving.value = false }
}

watch(() => props.user?.uid, (next, previous) => {
  if (previous && next !== previous) { dialog.value?.close(); requestId++ }
})
watch(() => props.dayKey, () => { if (dialog.value?.open) void refreshCount() })

defineExpose({ open })
</script>

<template>
  <dialog ref="dialog" class="study-dialog feedback-dialog" aria-labelledby="feedback-title" @close="onClose" @cancel="saving && $event.preventDefault()">
    <div class="dialog-inner">
      <button type="button" class="dialog-close" aria-label="제보 닫기" :disabled="saving" @click="close">×</button>
      <h2 id="feedback-title">개선/버그 제보</h2>
      <p class="dialog-intro">서비스를 이용하면서 느낀 점을 알려주세요.</p>
      <form @submit.prevent="submit">
        <div class="field"><label for="feedback-subject">제목</label><input id="feedback-subject" ref="titleInput" v-model="title" type="text" :maxlength="MAX_FEEDBACK_TITLE_LENGTH" :disabled="saving" autocomplete="off" /><small>{{ title.length }} / {{ MAX_FEEDBACK_TITLE_LENGTH }}</small></div>
        <div class="field"><label for="feedback-content">내용</label><textarea id="feedback-content" v-model="content" :maxlength="MAX_FEEDBACK_CONTENT_LENGTH" :disabled="saving" rows="6"></textarea><small>{{ content.length }} / {{ MAX_FEEDBACK_CONTENT_LENGTH }}</small></div>
        <p class="feedback-quota">{{ count === null ? (loading ? '제출 현황 확인 중…' : '제출 현황을 확인할 수 없어요.') : `오늘 ${count} / ${MAX_DAILY_FEEDBACK}개 제출` }}</p>
        <div class="feedback-actions"><button type="button" class="pixel-button is-secondary" :disabled="saving" @click="close">취소</button><button type="submit" class="pixel-button" :disabled="saving || loading || count === null || count >= MAX_DAILY_FEEDBACK">{{ saving ? '저장 중…' : '제출하기' }}</button></div>
      </form>
      <p v-if="notice" class="feedback-notice" :class="{ 'is-error': noticeError }" :role="noticeError ? 'alert' : 'status'">{{ notice }}</p>
    </div>
  </dialog>
</template>
