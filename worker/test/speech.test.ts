import { describe, expect, it, vi } from 'vitest'
import { encodeWav, MAX_SPEECH_BYTES, readSpeech } from '../../shared/speech'
import worker from '../src/index'

const upload = (body: BodyInit, type = 'audio/wav') =>
  new Request('http://localhost:8787/api/ai/transcribe', { method: 'POST', headers: { 'Content-Type': type }, body })

const environment = (run: () => Promise<unknown>) => {
  const bind = vi.fn((..._values: unknown[]) => ({ run: vi.fn().mockResolvedValue({}) }))
  return { env: { ERIS_LOCAL_DEV: 'true', AI: { run: vi.fn(run) }, DB: { prepare: () => ({ bind }) } } as any, bind }
}

describe('dictation audio', () => {
  it('writes a standard WAV header and clamps samples', () => {
    const wav = encodeWav(new Float32Array([0, 2, -2]))
    const view = new DataView(wav.buffer)
    expect(new TextDecoder().decode(wav.subarray(0, 4)) + new TextDecoder().decode(wav.subarray(8, 16))).toBe('RIFFWAVEfmt ')
    expect(view.getUint32(24, true)).toBe(16_000)
    expect([44, 46, 48].map((offset) => view.getInt16(offset, true))).toEqual([0, 32767, -32767])
  })

  it('accepts 30 seconds and rejects anything that could hide a longer clip', async () => {
    const longest = encodeWav(new Float32Array(16_000 * 60))
    expect(longest.byteLength).toBe(MAX_SPEECH_BYTES)
    expect((await readSpeech(upload(longest)))?.byteLength).toBe(MAX_SPEECH_BYTES)

    const slower = encodeWav(new Float32Array(100))
    new DataView(slower.buffer).setUint32(24, 8_000, true)
    expect(await readSpeech(upload(slower))).toBeUndefined()
    expect(await readSpeech(upload(encodeWav(new Float32Array(100)), 'audio/webm'))).toBeUndefined()
    expect(await readSpeech(upload(encodeWav(new Float32Array(0))))).toBeUndefined()
  })
})

describe('owner dictation endpoint', () => {
  const clip = encodeWav(new Float32Array(1_600))

  it('returns the transcript and keeps it out of telemetry', async () => {
    const { env, bind } = environment(async () => ({ text: ' Private appointment ' }))
    const response = await worker.fetch(upload(clip), env)
    expect(await response.json()).toEqual({ text: 'Private appointment' })
    expect(Buffer.from(env.AI.run.mock.calls[0][1].audio, 'base64')).toEqual(Buffer.from(clip))
    expect(bind.mock.calls[0]).toContain('transcribe')
    expect(JSON.stringify(bind.mock.calls)).not.toContain('Private')
  })

  it('reports a model failure and refuses signed-out callers', async () => {
    const { env } = environment(async () => { throw new Error('capacity') })
    expect((await worker.fetch(upload(clip), env)).status).toBe(502)
    env.AI.run.mockClear()
    expect((await worker.fetch(new Request('https://api.example/api/ai/transcribe', { method: 'POST', headers: { 'Content-Type': 'audio/wav' }, body: clip }), { ...env, ERIS_LOCAL_DEV: undefined })).status).toBe(401)
    expect(env.AI.run).not.toHaveBeenCalled()
  })
})
