import { renderSound, type Capture, type SoundMessage } from './audio'
self.onmessage = (e: MessageEvent<Capture>) => {
  let message: SoundMessage
  try {
    message = renderSound(e.data)
  } catch (err) {
    message = {
      error: err instanceof Error && err.message === 'soundLimit' ? 'soundLimit' : 'soundProblem',
    }
  }
  self.postMessage(message)
}
