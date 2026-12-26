import { useCallback, useEffect, useRef, useState } from 'react'
import { MAX_SPEECH_SECONDS } from '../../../shared/speech'
import { toSpeechWav, transcribeSpeech } from '../services/speechService'

type Phase = 'idle' | 'starting' | 'recording' | 'transcribing'
type Session = { abort: AbortController; recorder?: MediaRecorder }

const explain = (error: unknown) => {
  const name = error instanceof Error ? error.name : ''
  if (name === 'NotAllowedError') return 'Microphone access is blocked. Allow it in your browser’s site settings, or type your task.'
  if (name === 'NotFoundError') return 'No microphone was found. Type your task instead.'
  if (name === 'EncodingError') return 'That recording was too short. Try again.'
  return error instanceof Error && error.message ? error.message : 'Dictation failed. Type your task instead.'
}

export const canDictate = () => typeof MediaRecorder !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia)

/** Records one short clip at a time and reports its transcript. */
export function useDictation({ demo, onText }: { demo: boolean; onText: (text: string) => void }) {
  const [phase, setPhase] = useState<Phase>('idle')
  const [seconds, setSeconds] = useState(0)
  const [error, setError] = useState('')
  const deliver = useRef(onText)
  useEffect(() => { deliver.current = onText })
  const session = useRef<Session | null>(null)

  const cancel = useCallback(() => {
    session.current?.abort.abort()
    session.current = null
    setPhase('idle'); setError('')
  }, [])
  useEffect(() => cancel, [cancel])

  const stop = useCallback(() => {
    const recorder = session.current?.recorder
    if (recorder?.state === 'recording') recorder.stop()
  }, [])

  const start = useCallback(async () => {
    if (session.current) return
    const abort = new AbortController()
    const current: Session = { abort }
    session.current = current
    setPhase('starting'); setError(''); setSeconds(0)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const release = () => stream.getTracks().forEach((track) => track.stop())
      // The visitor may close the assistant while the permission prompt is open.
      if (abort.signal.aborted) { release(); return }
      const recorder = new MediaRecorder(stream)
      current.recorder = recorder
      const chunks: Blob[] = []
      const startedAt = Date.now()
      const recording = new Promise<Blob>((resolve, reject) => {
        recorder.ondataavailable = ({ data }) => chunks.push(data)
        recorder.onstop = () => resolve(new Blob(chunks, { type: recorder.mimeType }))
        recorder.onerror = () => reject(new Error('Recording stopped unexpectedly. Try again.'))
      })
      const timer = window.setInterval(() => {
        const elapsed = Math.floor((Date.now() - startedAt) / 1000)
        setSeconds(Math.min(elapsed, MAX_SPEECH_SECONDS))
        if (elapsed >= MAX_SPEECH_SECONDS && recorder.state === 'recording') recorder.stop()
      }, 250)
      abort.signal.addEventListener('abort', () => { if (recorder.state === 'recording') recorder.stop() })
      let clip: Blob
      try {
        recorder.start()
        setPhase('recording')
        clip = await recording
      } finally {
        window.clearInterval(timer)
        release()
      }
      if (abort.signal.aborted) return
      setPhase('transcribing')
      const text = await transcribeSpeech(await toSpeechWav(clip), demo, abort.signal)
      if (abort.signal.aborted) return
      if (text) deliver.current(text)
      else setError('No speech was heard. Check your microphone and try again.')
    } catch (cause) {
      if (!abort.signal.aborted) setError(explain(cause))
    } finally {
      if (session.current === current) {
        session.current = null
        setPhase('idle')
      }
    }
  }, [demo])

  return { phase, seconds, error, start, stop, cancel }
}
