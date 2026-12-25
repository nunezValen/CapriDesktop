import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio'

/** The same sounds Capri Desktop plays: the glitch when she changes or jumps, the blip when she talks */
const SOURCES = {
  glitch: require('../../assets/sfx/avatar_change.wav'),
  blip: require('../../assets/sfx/dialogue_blip.wav')
}

type Sfx = keyof typeof SOURCES
const players: Partial<Record<Sfx, AudioPlayer>> = {}
let modeSet = false

export function playSfx(name: Sfx, volume = 0.6): void {
  try {
    if (!modeSet) {
      modeSet = true
      // Mixed with whatever is playing (her music on Spotify must not stop for a glitch sound)
      void setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' }).catch(() => {})
    }
    let p = players[name]
    if (!p) {
      p = createAudioPlayer(SOURCES[name])
      players[name] = p
    }
    p.volume = volume
    void p.seekTo(0).then(() => p?.play())
  } catch {
    // a missing sound never breaks anything
  }
}
