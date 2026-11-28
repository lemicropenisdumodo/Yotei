import {useCallback,useLayoutEffect,useRef,useState,type CSSProperties} from 'react'
import {Play,SkipForward,Volume2,VolumeX,X} from 'lucide-react'
import {cue,stageAt,type RevealAudio,type SoundSettings} from './legendaryScore'
import './legendaryReveal.css'

export type LegendaryPrize = {
  video:{id:string;title:string;creator?:string}; anchor:DOMRect; startedAt:number
}
function ramp(t:number,from:number,to:number) {
  const x=Math.max(0,Math.min(1,(t-from)/(to-from)))
  return x*x*(3-2*x)
}
function shake(t:number) {
  return (.5*ramp(t,500,750)+.5*ramp(t,1400,1800)+ramp(t,2350,2700)+
    ramp(t,3300,3700)+2*ramp(t,4300,4900))*(1-ramp(t,5200,5700))
}
const particles=Array.from({length:18},(_,i)=>({
  '--angle':(i*137.508)+'deg','--distance':(50+(i*31)%125)+'px',
  '--delay':-(i*.37)+'s','--size':(2+i%3)+'px',
} as CSSProperties))

export function LegendaryReveal({prize,audio,sound,onMute,onExit}:{
  prize:LegendaryPrize;audio:RevealAudio;sound:SoundSettings;onMute:()=>void;onExit:()=>void
}) {
  const screen=useRef<HTMLDialogElement>(null)
  const [stage,setStage]=useState<keyof typeof cue>('locked')
  const stop=useRef<()=>void>(()=>{})
  const finish=useCallback(()=>stop.current(),[])
  const watch=useRef<HTMLAnchorElement>(null)
  useLayoutEffect(()=>{
    const el=screen.current!
    el.showModal()
    const motion=matchMedia('(prefers-reduced-motion: reduce)')
    let frame=0,done=false,previous='idle'
    function paint(ms:number) {
      const t=ms/1000, reduced=motion.matches
      const amplitude=reduced?0:shake(ms)
      const x=amplitude*(.65*Math.sin(t*43)+.35*Math.sin(t*71+.4))
      const y=amplitude*(.58*Math.sin(t*57+.2)+.42*Math.sin(t*29))
      const angle=amplitude*.29*Math.sin(t*39)
      const css=el.style
      css.setProperty('--shake', 'translate3d('+x+'px,'+y+'px,0) rotate('+angle+'deg)')
      css.setProperty('--drift','translate3d('+x*.11+'px,'+y*.1+'px,0)')
      css.setProperty('--shade',String(.93*ramp(ms,cue.darkening,cue.golden_light)))
      css.setProperty('--charge',String(ramp(ms,cue.charging,cue.golden_light)))
      css.setProperty('--pulse',String((reduced ? .68 : .7+.3*Math.sin(t*11))*ramp(ms,cue.charging,cue.golden_light)))
      css.setProperty('--sky',String(ramp(ms,cue.golden_light,cue.title_reveal)))
      css.setProperty('--sun-drop',((1-ramp(ms,cue.golden_light,cue.subtitle_reveal))*-42)+'%')
      const swell=ramp(ms,cue.climax,cue.golden_burst)
      css.setProperty('--swell',String(swell))
      css.setProperty('--spread',String(.18+2.8*swell))
      css.setProperty('--wash',String(ramp(ms,cue.golden_burst,cue.golden_burst+280)))
      const next=stageAt(ms)
      if(next!==previous){previous=next;setStage(next)}
    }
    function complete(){
      if(done)return
      done=true;cancelAnimationFrame(frame);clearTimeout(deadline)
      paint(cue.completed);audio?.close()
    }
    function update(){
      const ms=performance.now()-prize.startedAt
      if(ms>=cue.completed){complete();return}
      paint(ms);frame=requestAnimationFrame(update)
    }
    const deadline=window.setTimeout(complete,Math.max(0,cue.completed-(performance.now()-prize.startedAt)))
    stop.current=complete
    audio?.play(prize.startedAt)
    update()
    return ()=>{done=true;stop.current=()=>{};clearTimeout(deadline);cancelAnimationFrame(frame);audio?.close();el.close()}
  },[prize,audio])
  useLayoutEffect(()=>{
    if(stage==='completed' && (document.activeElement===document.body || document.activeElement===screen.current))watch.current?.focus()
  },[stage])
  const burst=['golden_burst','video_reveal','result','completed'].includes(stage)
  const revealed=['video_reveal','result','completed'].includes(stage)
  const result=stage==='result'||stage==='completed'
  const title=['title_reveal','subtitle_reveal','climax'].includes(stage)
  const rect=prize.anchor
  const position={
    '--origin-y':((rect.top+rect.height/2)/window.innerHeight*100)+'%',
    '--card-width':rect.width+'px','--card-height':rect.height+'px',
  } as CSSProperties
  return <dialog className="legendScreen" data-stage={stage} style={position} ref={screen}
    aria-label="Révélation légendaire" onCancel={e=>{e.preventDefault();if(stage==='completed')onExit();else finish()}}>
    <div className="legendShade" aria-hidden="true"/>
    <div className="legendSky" aria-hidden="true"/>
    <div className="legendSwell" aria-hidden="true"/>
    <div className="legendWash" aria-hidden="true"/>
    {title && <div className="legendTitles" aria-hidden="true"><b>GOLDEN ???</b>
      {stage!=='title_reveal' && <span>??? ASMR</span>}</div>}
    {!burst && <div className="legendOrigin" aria-hidden="true">
      <div className="legendDust">{particles.map((style,i)=><i key={i} style={style}/>)}</div>
      <div className="legendMoving"><div className="legendMystery"><b>?</b><small>Légendaire</small></div></div>
      <i className="legendPin"/>
    </div>}
    {revealed && <div className="legendResult" data-caption={result}>
      <div className="legendPoster"><img alt="Miniature de la vidéo légendaire" src={import.meta.env.BASE_URL+'roulette/'+prize.video.id+'.webp'}/></div>
      <div className="legendCaption" aria-hidden={!result} inert={!result} aria-live="polite">
        <small>Légendaire</small><h2>{prize.video.title}</h2><p>{prize.video.creator}</p>
        <a ref={watch} href={'https://www.youtube.com/watch?v='+prize.video.id} target="_blank" rel="noopener noreferrer"><Play size={17} fill="currentColor"/> Voir la vidéo</a>
      </div>
    </div>}
    <div className="legendTools">
      {stage!=='completed' && <button aria-label={sound.muted?'Activer le son':'Couper le son'} onClick={onMute}>{sound.muted?<VolumeX size={17}/>:<Volume2 size={17}/>}</button>}
      {stage==='completed'?<button onClick={onExit}><X size={16}/> Fermer</button>:<button autoFocus onClick={finish}><SkipForward size={16}/> Passer</button>}
    </div>
  </dialog>
}
