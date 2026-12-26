/**
 * Dictation accepts exactly one audio format: 16 kHz mono 16-bit PCM WAV.
 * Its size determines its duration, so the Worker can bound the cost of a
 * request before it calls the model. Compressed formats cannot offer that.
 */
export const SPEECH_MODEL = '@cf/openai/whisper-large-v3-turbo'
export const SPEECH_SAMPLE_RATE = 16_000
export const MAX_SPEECH_SECONDS = 30

const HEADER_BYTES = 44
const BYTES_PER_SECOND = SPEECH_SAMPLE_RATE * 2
export const MAX_SPEECH_BYTES = HEADER_BYTES + MAX_SPEECH_SECONDS * BYTES_PER_SECOND

const wavHeader = (dataBytes: number) => {
  const header = new Uint8Array(HEADER_BYTES)
  const view = new DataView(header.buffer)
  const text = (offset: number, value: string) => header.set([...value].map((char) => char.charCodeAt(0)), offset)
  text(0, 'RIFF')
  view.setUint32(4, 36 + dataBytes, true)
  text(8, 'WAVEfmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, SPEECH_SAMPLE_RATE, true)
  view.setUint32(28, BYTES_PER_SECOND, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  text(36, 'data')
  view.setUint32(40, dataBytes, true)
  return header
}

/** Encodes samples from -1 to 1, dropping anything past the time limit. */
export const encodeWav = (samples: Float32Array) => {
  const count = Math.min(samples.length, MAX_SPEECH_SECONDS * SPEECH_SAMPLE_RATE)
  const wav = new Uint8Array(HEADER_BYTES + count * 2)
  wav.set(wavHeader(count * 2))
  const view = new DataView(wav.buffer)
  for (let index = 0; index < count; index += 1) {
    const sample = Math.max(-1, Math.min(1, samples[index]))
    view.setInt16(HEADER_BYTES + index * 2, Math.round(sample * 32767), true)
  }
  return wav
}

/** Reads a dictation upload, or returns undefined if it is not the one accepted format. */
export async function readSpeech(request: Request) {
  if (request.headers.get('Content-Type')?.split(';')[0].trim() !== 'audio/wav' || !request.body) return
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > MAX_SPEECH_BYTES) {
        await reader.cancel()
        return
      }
      chunks.push(value)
    }
  } catch {
    return
  }
  const dataBytes = size - HEADER_BYTES
  if (dataBytes <= 0 || dataBytes % 2) return
  const audio = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    audio.set(chunk, offset)
    offset += chunk.byteLength
  }
  return wavHeader(dataBytes).every((byte, index) => audio[index] === byte) ? audio : undefined
}

type SpeechModel = { run: (model: typeof SPEECH_MODEL, input: { audio: string; vad_filter: boolean }) => Promise<unknown> }

export async function transcribe(ai: SpeechModel, audio: Uint8Array) {
  let binary = ''
  for (let offset = 0; offset < audio.length; offset += 0x8000) {
    binary += String.fromCharCode(...audio.subarray(offset, offset + 0x8000))
  }
  const result = await ai.run(SPEECH_MODEL, { audio: btoa(binary), vad_filter: true })
  const text = (result as { text?: unknown } | null)?.text
  if (typeof text !== 'string') throw new Error('Speech model returned no text')
  return text.trim()
}
