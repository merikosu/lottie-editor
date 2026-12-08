/** The playhead stops and steps from the frame on screen (displays floor sub-frames). */
import { beforeEach, describe, expect, it } from 'vitest'
import { createAnimation } from '@/lottie/document'
import { loadDocument } from '../document'
import { pause, stepFrames, usePlayback } from '../playback'

beforeEach(() => {
  const anim = createAnimation({ name: 'Test' })
  anim.ip = 0
  anim.op = 60
  loadDocument(anim, { fileName: 'test.json' })
  usePlayback.setState({ playing: false, frame: 0, workArea: null })
})

describe('playhead', () => {
  it('pauses on the frame shown, never past the last frame', () => {
    usePlayback.setState({ playing: true, frame: 59.7 })
    pause()
    // Rounding gave 60: the op, one past the last frame ("60 / 59").
    expect(usePlayback.getState()).toMatchObject({ playing: false, frame: 59 })
    usePlayback.setState({ playing: true, frame: 12.6 })
    pause()
    expect(usePlayback.getState().frame).toBe(12)
  })

  it('steps from the frame shown', () => {
    usePlayback.setState({ frame: 10.5 })
    stepFrames(1)
    expect(usePlayback.getState().frame).toBe(11)
    usePlayback.setState({ frame: 10.5 })
    stepFrames(-1)
    expect(usePlayback.getState().frame).toBe(9)
  })
})
