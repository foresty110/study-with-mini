<script setup>
import { reactive, ref } from 'vue'
const emit = defineEmits(['start'])
const dialog = ref(null)
const draft = reactive({ goal: '', minutes: 25, reward: '' })
const durationChoice = ref(25)
const presetMinutes = [25, 50, 90]
function open(values) {
  Object.assign(draft, values)
  const minutes = Number(values.minutes)
  durationChoice.value = presetMinutes.includes(minutes) ? minutes : 'custom'
  dialog.value.showModal()
}
function adjustCustomDuration(amount) {
  draft.minutes = Math.max(1, (Number(draft.minutes) || 1) + amount)
  durationChoice.value = 'custom'
}
function submit() {
  const goal = draft.goal.trim()
  if (!goal) {
    dialog.value.querySelector('#study-goal').focus()
    return
  }
  const minutes = Number(draft.minutes)
  if (!Number.isSafeInteger(minutes) || minutes < 1) return
  dialog.value.close()
  emit('start', { goal, minutes, reward: draft.reward.trim() })
}
defineExpose({ open })
</script>

<template>
  <dialog ref="dialog" class="study-dialog setup-dialog" aria-labelledby="setup-title">
    <div class="dialog-inner">
      <button type="button" class="dialog-close" aria-label="입력창 닫기" @click="dialog.close()">×</button>
      <p class="dialog-ornament" aria-hidden="true">✦</p>
      <h2 id="setup-title">오늘은 무엇을 공부할까요?</h2>
      <p class="dialog-intro">목표를 정하고, 잠시 공부에 집중해 봐요.</p>
      <form @submit.prevent="submit">
        <div class="field">
          <label for="study-goal">공부할 목표</label>
          <input id="study-goal" v-model="draft.goal" type="text" placeholder="예: 영어 단어 30개 외우기" required autofocus autocomplete="off" />
        </div>
        <fieldset class="field duration-fieldset">
          <legend id="study-minutes-label">집중할 시간</legend>
          <p class="duration-hint">자주 쓰는 시간을 고르거나 직접 설정할 수 있어요.</p>
          <div class="duration-options">
            <label v-for="minutes in presetMinutes" :key="minutes" class="duration-option" :class="{ 'is-selected': durationChoice === minutes }">
              <input v-model="durationChoice" type="radio" name="duration-choice" :value="minutes" @change="draft.minutes = minutes" />
              <span class="duration-option-value">{{ minutes }}<small>분</small></span>
            </label>
          </div>
          <div class="custom-duration" :class="{ 'is-custom': durationChoice === 'custom' }">
            <span class="custom-duration-label">직접 입력</span>
            <button type="button" aria-label="5분 줄이기" @click="adjustCustomDuration(-5)">−</button>
            <label class="sr-only" for="study-minutes">집중 시간(분)</label>
            <input id="study-minutes" v-model.number="draft.minutes" type="text" inputmode="numeric" pattern="[0-9]*" required @input="durationChoice = 'custom'" />
            <span class="custom-duration-unit" aria-hidden="true">분</span>
            <button type="button" aria-label="5분 늘리기" @click="adjustCustomDuration(5)">＋</button>
          </div>
        </fieldset>
        <div class="field">
          <label for="study-reward">끝나고 나에게 줄 보상</label>
          <input id="study-reward" v-model="draft.reward" type="text" placeholder="예: 좋아하는 간식 먹기" autocomplete="off" />
        </div>
        <button type="submit" class="pixel-button form-start">공부 시작하기 <span aria-hidden="true">✦</span></button>
      </form>
    </div>
  </dialog>
</template>
