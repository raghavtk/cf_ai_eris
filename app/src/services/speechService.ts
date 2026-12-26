import { encodeWav, SPEECH_SAMPLE_RATE } from '../../../shared/speech'
import { apiFetch, readApiResponse } from './apiClient'

const demoErrors: Record<string, string> = {
  demo_daily_limit: 'The shared live AI budget is used up for today. Type your task instead.',
  demo_rate_limit: 'Too many requests in a minute. Wait a moment, or type your task.',
}

/** Decodes whatever the browser recorded into the one format the Workers accept. */
export async function toSpeechWav(recording: Blob) {
  const context = new OfflineAudioContext(1, 1, SPEECH_SAMPLE_RATE)
  const audio = await context.decodeAudioData(await recording.arrayBuffer())
  const mono = new Float32Array(audio.length)
  for (let channel = 0; channel < audio.numberOfChannels; channel += 1) {
    audio.getChannelData(channel).forEach((sample, index) => { mono[index] += sample / audio.numberOfChannels })
  }
  return encodeWav(mono)
}

export async function transcribeSpeech(wav: Uint8Array<ArrayBuffer>, demo: boolean, signal: AbortSignal) {
  const init: RequestInit = { method: 'POST', headers: { 'Content-Type': 'audio/wav' }, body: wav, signal }
  if (!demo) {
    return (await readApiResponse<{ text: string }>(await apiFetch('/api/ai/transcribe', init), 'Dictation is unavailable. Type your task instead.')).text
  }
  const response = await fetch('/api/demo/transcribe', { ...init, credentials: 'omit' })
  const data = await response.json().catch(() => ({})) as { text?: string; code?: string }
  if (!response.ok || typeof data.text !== 'string') {
    throw new Error(demoErrors[data.code ?? ''] ?? 'Dictation is unavailable. Type your task instead.')
  }
  return data.text
}
