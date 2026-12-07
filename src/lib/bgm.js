export const bgmTracks = [
  {
    id: 'warm-cafe',
    name: '따뜻한 카페',
    bpm: 72,
    voice: 'triangle',
    chords: [[48, 52, 55, 59], [45, 48, 52, 55], [41, 45, 48, 52], [43, 47, 50, 53]],
    melody: [null, 67, 64, null, 62, null, 64, null, 67, null, 69, 67, 64, null, 62, null,
      null, 64, 69, null, 67, null, 64, null, 62, null, 65, 64, 62, null, 60, null],
  },
  {
    id: 'quiet-rain',
    name: '조용한 오후',
    bpm: 62,
    voice: 'sine',
    chords: [[50, 53, 57, 60], [46, 50, 53, 57], [43, 46, 50, 53], [45, 48, 52, 55]],
    melody: [null, null, 69, null, null, 65, null, null, 67, null, null, 65, null, null, 62, null,
      null, null, 65, null, null, 62, null, null, 64, null, null, 62, null, null, 60, null],
  },
  {
    id: 'starry-night',
    name: '별빛 오르골',
    bpm: 84,
    voice: 'sine',
    chords: [[48, 55, 59, 64], [45, 52, 57, 60], [41, 48, 52, 57], [43, 50, 55, 59]],
    melody: [72, null, 76, null, 79, null, 76, null, 69, null, 72, null, 76, null, 72, null,
      69, null, 72, null, 77, null, 72, null, 71, null, 74, null, 79, null, 74, null],
  },
]

const midiFrequency = note => 440 * 2 ** ((note - 69) / 12)

export function createBgmPlayer() {
  let context = null
  let channel = null
  let scheduler = null
  let currentTrackId = null
  let nextStepTime = 0
  let step = 0
  let generation = 0

  function tone(note, start, duration, voice, volume, attack = 0.025) {
    const oscillator = context.createOscillator()
    const envelope = context.createGain()
    oscillator.type = voice
    oscillator.frequency.value = midiFrequency(note)
    envelope.gain.setValueAtTime(0.0001, start)
    envelope.gain.exponentialRampToValueAtTime(volume, start + attack)
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration)
    oscillator.connect(envelope)
    envelope.connect(channel)
    oscillator.start(start)
    oscillator.stop(start + duration + 0.02)
    oscillator.onended = () => { oscillator.disconnect(); envelope.disconnect() }
  }

  function scheduleStep(track, start, index) {
    const beat = 60 / track.bpm
    if (index % 8 === 0) {
      const chord = track.chords[Math.floor(index / 8)]
      chord.forEach((note, noteIndex) => {
        tone(note, start + noteIndex * 0.045, beat * 3.7, 'sine', 0.018, 0.13)
      })
    }
    const note = track.melody[index]
    if (note !== null) {
      const isBell = track.id === 'starry-night'
      tone(note, start, beat * (isBell ? 1.15 : 0.72), track.voice, isBell ? 0.027 : 0.033)
      if (isBell) tone(note + 12, start, beat * 0.68, 'sine', 0.008)
    }
  }

  function scheduleAhead(track) {
    while (nextStepTime < context.currentTime + 0.3) {
      scheduleStep(track, nextStepTime, step)
      nextStepTime += 30 / track.bpm
      step = (step + 1) % 32
    }
  }

  function stopCurrent() {
    window.clearInterval(scheduler)
    scheduler = null
    currentTrackId = null
    if (channel) {
      const oldChannel = channel
      oldChannel.gain.setTargetAtTime(0, context.currentTime, 0.035)
      window.setTimeout(() => oldChannel.disconnect(), 3500)
      channel = null
    }
  }

  async function play(id) {
    if (scheduler && currentTrackId === id) return
    const track = bgmTracks.find(item => item.id === id)
    if (!track) return
    const request = ++generation
    stopCurrent()
    const AudioContextType = window.AudioContext || window.webkitAudioContext
    if (!AudioContextType) throw new Error('이 브라우저는 음악 재생을 지원하지 않습니다.')
    context ||= new AudioContextType()
    await context.resume()
    if (request !== generation) return
    channel = context.createGain()
    channel.gain.value = 0.8
    channel.connect(context.destination)
    currentTrackId = id
    nextStepTime = context.currentTime + 0.05
    step = 0
    scheduleAhead(track)
    scheduler = window.setInterval(() => scheduleAhead(track), 80)
  }

  function stop() {
    generation += 1
    stopCurrent()
  }

  function destroy() {
    stop()
    context?.close().catch(() => {})
    context = null
  }

  return { play, stop, destroy }
}
