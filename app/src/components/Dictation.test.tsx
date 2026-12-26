import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import NaturalLanguageInput from './NaturalLanguageInput'

const release = vi.fn()
const getUserMedia = vi.fn()

class FakeRecorder {
  state = 'inactive'
  mimeType = 'audio/webm'
  ondataavailable?: (event: { data: Blob }) => void
  onstop?: () => void
  start() { this.state = 'recording' }
  stop() {
    this.state = 'inactive'
    this.ondataavailable?.({ data: new Blob(['clip']) })
    this.onstop?.()
  }
}

class FakeAudioContext {
  decodeAudioData = async () => ({ length: 1600, numberOfChannels: 1, getChannelData: () => new Float32Array(1600) })
}

describe('dictation', () => {
  beforeEach(() => {
    vi.stubGlobal('MediaRecorder', FakeRecorder)
    vi.stubGlobal('OfflineAudioContext', FakeAudioContext)
    Blob.prototype.arrayBuffer ??= async () => new ArrayBuffer(4)
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } })
    getUserMedia.mockResolvedValue({ getTracks: () => [{ stop: release }] })
  })
  afterEach(() => {
    vi.unstubAllGlobals(); vi.restoreAllMocks(); release.mockClear(); getUserMedia.mockReset()
    Reflect.deleteProperty(navigator, 'mediaDevices')
  })

  it('puts the transcript in the prompt for review and releases the microphone', async () => {
    const request = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ text: 'Call the dentist tomorrow' }))
    render(<NaturalLanguageInput demoCreate={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Dictate a task' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Stop dictation' }))
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Task prompt' })).toHaveValue('Call the dentist tomorrow'))
    expect(release).toHaveBeenCalled()
    expect(request).toHaveBeenCalledExactlyOnceWith('/api/demo/transcribe', expect.objectContaining({ credentials: 'omit' }))
  })

  it('explains a blocked microphone and leaves typing available', async () => {
    getUserMedia.mockRejectedValue(Object.assign(new Error('denied'), { name: 'NotAllowedError' }))
    render(<NaturalLanguageInput demoCreate={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Dictate a task' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Microphone access is blocked')
    expect(screen.getByRole('button', { name: 'Start dictation' })).toBeEnabled()
    expect(screen.getByRole('textbox', { name: 'Task prompt' })).toBeEnabled()
  })

  it('releases the microphone if the assistant closes during the permission prompt', async () => {
    let grant: (stream: unknown) => void = () => undefined
    getUserMedia.mockReturnValue(new Promise((resolve) => { grant = resolve }))
    const request = vi.spyOn(globalThis, 'fetch')
    render(<NaturalLanguageInput demoCreate={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Dictate a task' }))
    fireEvent.keyDown(await screen.findByRole('textbox', { name: 'Task prompt' }), { key: 'Escape' })
    await act(async () => grant({ getTracks: () => [{ stop: release }] }))
    expect(release).toHaveBeenCalledOnce()
    expect(request).not.toHaveBeenCalled()
  })
})
