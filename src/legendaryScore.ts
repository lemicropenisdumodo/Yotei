// Milliseconds from the instant the winning card stops beneath the pointer.
export const cue = {
  locked: 0, darkening: 500, charging: 1200, golden_light: 2000,
  title_reveal: 2800, subtitle_reveal: 3500, climax: 4200,
  golden_burst: 5000, video_reveal: 5400, result: 6000, completed: 6500,
} as const
const stages = Object.entries(cue) as [keyof typeof cue, number][]
export function stageAt(ms:number) {
  let stage:keyof typeof cue='locked'
  for(const [name,start] of stages) {
    if(ms<start) break
    stage=name
  }
  return stage
}

export type SoundSettings = {volume:number; muted:boolean}
export function loadSound():SoundSettings {
  try {
    const s=JSON.parse(localStorage.getItem('yotei-roulette-audio') || '{}')
    return {volume: Number.isFinite(s.volume) ? Math.min(1,Math.max(0,s.volume)) : .45, muted:s.muted===true}
  } catch {return {volume:.45, muted:false}}
}

// The context is unlocked by the draw gesture. All voices are original synthesized sounds.
export function openRevealAudio(settings:SoundSettings) {
  try {
    const ctx=new AudioContext()
    const master=ctx.createGain()
    master.connect(ctx.destination)
    function volume(s:SoundSettings) {
      master.gain.setTargetAtTime(s.muted ? 0 : s.volume,ctx.currentTime,.015)
    }
    master.gain.value=settings.muted ? 0 : settings.volume
    void ctx.resume().catch(()=>{})
    function play(startedAt:number) {
      if(ctx.state!=='running')return
      const origin=Math.max(0,ctx.currentTime-(performance.now()-startedAt)/1000)
      function tone(at:number, duration:number, from:number, to:number, gain:number, attack:number, wave:OscillatorType='sine'){
        const start=origin+at/1000
        if(start+duration<=ctx.currentTime)return
        const osc=ctx.createOscillator(), envelope=ctx.createGain()
        osc.type=wave
        osc.frequency.setValueAtTime(from,start)
        osc.frequency.exponentialRampToValueAtTime(to,start+duration)
        envelope.gain.setValueAtTime(.0001,start)
        envelope.gain.exponentialRampToValueAtTime(gain,start+attack)
        envelope.gain.exponentialRampToValueAtTime(.0001,start+duration)
        osc.connect(envelope).connect(master)
        osc.onended=()=>{osc.disconnect();envelope.disconnect()}
        osc.start(start);osc.stop(start+duration)
      }
      tone(cue.locked,.095,390,65,.19,.005,'triangle')
      tone(cue.darkening,4.72,44,67,.23,3.85)
      tone(cue.charging,3.86,116,510,.064,3.55,'triangle')
      tone(cue.title_reveal,.37,155,44,.26,.012)
      tone(cue.subtitle_reveal,.3,226,62,.22,.01)
      for(const freq of [587,881,1319,1976]) tone(cue.golden_burst,1.0,freq,freq*.995,.067,.012)
      tone(cue.result,.46,784,784,.10,.04)
      tone(cue.result+85,.39,1175,1175,.06,.03)
    }
    function close(){if(ctx.state!=='closed')void ctx.close().catch(()=>{})}
    return {volume,play,close}
  } catch {return null}
}
export type RevealAudio=ReturnType<typeof openRevealAudio>
