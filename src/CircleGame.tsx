import {LegendaryReveal,type LegendaryPrize} from './LegendaryReveal'
import {loadSound,openRevealAudio,type RevealAudio,type SoundSettings} from './legendaryScore'
import {useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react'
import {CirclePlay,Heart,Dices,X,Volume2,VolumeX} from 'lucide-react'
import {db,message} from './core'
import {Rarity,cover} from './AsmrCollection'
import videos from './roulette-videos.json'

import type {Gallery,GameSurface} from './Wallpaper'

export function Hearts({amount}:{amount:number}){
  return <span className="hearts" role="img" aria-label={amount+(amount===1?' cœur':' cœurs')}>{amount} <Heart aria-hidden="true" size={15} fill="currentColor"/></span>
}
type Wallet={gallery:Gallery;points:number;version:number;video:string|null;price:number}
type Video=typeof videos[number]
async function walletCall(action:string,request_id?:string,taps?:number){
  const {data,error}=await db.rpc('circle_game',{action,request_id,taps})
  if(error||!data)throw Error(error?.message||'Solde indisponible.')
  return data as Wallet
}
export function useCircleGame(userId:string){
  const prefix='yotei-taps-'+userId+'-'
  const [stream]=useState(()=>crypto.randomUUID())
  const total=useRef(0),timer=useRef(0),sending=useRef<Promise<void>|null>(null)
  const [wallet,setWallet]=useState<Wallet|null>(null),[error,setError]=useState(''),[uncredited,setUncredited]=useState(0)
  const credited=useRef(0)
  const receive=useCallback((value:Wallet)=>setWallet(old=>old&&old.version>value.version?old:value),[])
  const sync=useCallback(async()=>{
    if(sending.current)return sending.current
    const work=async()=>{
      const keys=new Set(Object.keys(localStorage).filter(key=>key.startsWith(prefix)))
      if(total.current>credited.current)keys.add(prefix+stream)
      for(const key of keys){
        const count=key===prefix+stream?total.current:Number(localStorage.getItem(key))
        if(!Number.isSafeInteger(count)||count<=0)continue
        const value=await walletCall('tap',key.slice(prefix.length),count)
        receive(value)
        if(key===prefix+stream){credited.current=count;setUncredited(total.current-count)}
        if(Number(localStorage.getItem(key))===count)localStorage.removeItem(key)
      }
    }
    sending.current=work()
    try{await sending.current}finally{sending.current=null}
  },[prefix,receive,stream])
  const refresh=useCallback(async()=>{
    try{await sync(); if(total.current>credited.current)await sync(); receive(await walletCall('read'));setError('')}catch(e){setError(message(e))}
  },[sync,receive])
  useEffect(()=>{
    void refresh()
    const visible=()=>{if(!document.hidden)void refresh()}
    window.addEventListener('online',visible);document.addEventListener('visibilitychange',visible)
    return ()=>{clearTimeout(timer.current);window.removeEventListener('online',visible);document.removeEventListener('visibilitychange',visible)}
  },[refresh])
  function tap(){
    const count=total.current+1
    try{localStorage.setItem(prefix+stream,String(count))}catch{setError('Enregistrement impossible sur cet appareil.');return false}
    total.current=count;setUncredited(count-credited.current)
    if(!timer.current)timer.current=window.setTimeout(()=>{timer.current=0;void refresh()},350)
    return true
  }
  async function spin(){
    await sync()
    if(total.current>credited.current)await sync()
    const key='yotei-spin-'+userId
    let request=sessionStorage.getItem(key)
    if(!request){request=crypto.randomUUID();sessionStorage.setItem(key,request)}
    const result=await walletCall('spin',request)
    sessionStorage.removeItem(key);receive(result);setError('')
    return result.video
  }
  async function chooseBackground(surface:GameSurface,motif:string,palette:number,purchase:boolean){
    await sync()
    if(total.current>credited.current)await sync()
    const {data,error}=await db.rpc('choose_companion_background',{surface,motif,palette,purchase})
    if(error||!data)throw Error(error?.message||'Enregistrement du fond impossible.')
    receive(data as Wallet)
  }
  return {chooseBackground,wallet,points:(wallet?.points??0)+uncredited,error,refresh,tap,spin}
}
export type Game=ReturnType<typeof useCircleGame>
function shuffle(){
  const cards=videos.filter(video=>!video.archived)
  for(let n=cards.length-1;n>0;n--){const i=Math.floor(Math.random()*(n+1));[cards[n],cards[i]]=[cards[i],cards[n]]}
  return cards
}
const previewSides = ['DG2DiSWjJyA','_k9T0PBwkpQ'].map(id => videos.find(video => video.id===id)!)
export function RouletteShortcut({points,open}:{points:number;open:()=>void}){
  function side(video:Video){
    return <span className="previewSide" data-rarity={video.rarity}>
      <img src={import.meta.env.BASE_URL+'roulette/'+video.id+'.webp'} alt="" loading="lazy"/><Rarity value={video.rarity}/>
    </span>
  }
  return <button className="widgetLink rouletteTile" onClick={open}>
    <span className="rouletteHeading"><strong>Roulette ASMR</strong><Hearts amount={points}/></span>
    <span className="previewReel" aria-hidden="true">
      {side(previewSides[0])}
      <span className="previewMystery" data-rarity="Légendaire">
        <b>?</b><Rarity value="Légendaire"/><em>Mommy ASMR…</em>
      </span>
      {side(previewSides[1])}
    </span>
  </button>
}
export function Roulette({game,close}:{game:Game;close:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null), track=useRef<HTMLDivElement>(null)
  const lock=useRef(false), audio=useRef<RevealAudio>(null)
  const [cards,setCards]=useState(shuffle),[busy,setBusy]=useState(false),[error,setError]=useState('')
  const [spin,setSpin]=useState<{won:Video;index:number}|null>(null)
  const [prize,setPrize]=useState<LegendaryPrize|null>(null)
  const [sound,setSound]=useState(loadSound)
  const price=game.wallet?.price
  const winner=videos.find(v=>v.id===game.wallet?.video)
  useEffect(()=>{dialog.current?.showModal();return ()=>{audio.current?.close()}},[])
  function changeSound(next:SoundSettings){
    setSound(next);audio.current?.volume(next)
    try{localStorage.setItem('yotei-roulette-audio',JSON.stringify(next))}catch{/* Session settings still apply. */}
  }
  useLayoutEffect(()=>{
    if(!spin||!track.current)return
    const reel=track.current
    const selected=reel.children[spin.index] as HTMLElement
    const stop='translateX('+(-selected.offsetLeft-selected.offsetWidth/2)+'px)'
    reel.style.transform=stop
    const motion=matchMedia('(prefers-reduced-motion: reduce)')
    const roll=reel.animate([{transform:'translateX(-90px)'},{transform:stop}],{
      duration:motion.matches?0:2450,easing:'cubic-bezier(.12,.64,.2,1)',
    })
    const reduce=()=>{if(motion.matches)roll.finish()}
    motion.addEventListener('change',reduce)
    let active=true
    void roll.finished.then(()=>{
      if(!active)return
      if(spin.won.rarity==='Légendaire'){
        setPrize({video:spin.won,anchor:selected.getBoundingClientRect(),startedAt:performance.now()})
      }else{
        lock.current=false;setBusy(false);audio.current?.close();audio.current=null
      }
    },()=>{})
    return ()=>{active=false;motion.removeEventListener('change',reduce);roll.cancel()}
  },[spin])
  async function draw(){
    if(lock.current)return
    lock.current=true;setBusy(true);setError('')
    audio.current=openRevealAudio(sound)
    try{
      const id=await game.spin(),won=videos.find(v=>v.id===id)
      if(!dialog.current?.open)return
      if(!won)throw Error('Recharge Yotei pour afficher cette nouvelle vidéo.')
      const neighbors=shuffle().filter(v=>v.id!==won.id)
      const before=neighbors.slice(0,12)
      setCards([...before,won,...neighbors.slice(12,14)])
      setSpin({won,index:before.length})
    }catch(e){lock.current=false;setBusy(false);setError(message(e));audio.current?.close();audio.current=null}
  }
  function card(v:Video,i:number){
    if(busy && spin?.index===i && v.rarity==='Légendaire'){
      return <div key={i} className="videoCard legendMystery"><b>?</b><small>Légendaire</small></div>
    }
    const local=v.creator || previewSides.some(side=>side.id===v.id)
    const src=local ? import.meta.env.BASE_URL+'roulette/'+v.id+'.webp' : cover(v.id)
    return <div className="videoCard" key={i}><div className="reelCover"><img key={src} src={src} alt="" onError={e=>{e.currentTarget.hidden=true}}/></div><small><Rarity value={v.rarity}/> · {v.language}</small><strong>{v.title}</strong></div>
  }
  return <dialog className="rouletteDialog" ref={dialog} onClose={e=>{if(e.target===e.currentTarget)close()}} aria-label="Roulette ASMR">
    <header><h2>Roulette ASMR</h2><button aria-label="Fermer la roulette" onClick={()=>dialog.current?.close()}><X/></button></header>
    <div className="reel"><div ref={track} className="reelTrack">{cards.map(card)}</div><i/></div>
    <details className="rarityGuide"><summary>Comment fonctionne la rareté ?</summary><p>Rare pour une scène du quotidien, Épique pour une séance qui combine plusieurs soins ou sons, Légendaire pour un univers fantastique ou un duo de voix. Chaque vidéo garde sa rareté.</p><p>Parmi les vidéos restantes, une carte Rare a six fois et une Épique trois fois le poids d’une Légendaire. Tu découvres toute la sélection avant de retrouver des doublons.</p></details>
    <div className="rouletteSound">
      <button aria-label={sound.muted?'Activer le son de la révélation':'Couper le son de la révélation'} onClick={()=>changeSound({...sound,muted:!sound.muted})}>
        {sound.muted?<VolumeX size={17}/>:<Volume2 size={17}/>}
      </button>
      <input type="range" aria-label="Volume de la révélation" min="0" max="1" step=".05" value={sound.volume}
        onChange={e=>changeSound({...sound,volume:Number(e.target.value)})}/>
    </div>
    <div className="drawControls"><Hearts amount={game.points}/><button className="primary" disabled={price===undefined||busy||game.points<price} onClick={draw}><Dices size={18}/> {busy?'Tirage…':<>Tourner{price!==undefined&&<> · <Hearts amount={price}/></>}</>}</button></div>
    {price!==undefined&&game.points<price&&<p>Gagne encore <Hearts amount={price-game.points}/> dans le clicker.</p>}
    {(error||game.error)&&<p role="alert">{error||game.error} <button onClick={game.refresh}>Actualiser</button></p>}
    {!busy&&winner&&<div className="rouletteWin" aria-live="polite"><small>Ton tirage · {winner.language} · <Rarity value={winner.rarity}/></small><h3>{winner.title}</h3><a href={'https://www.youtube.com/watch?v='+winner.id} target="_blank" rel="noopener noreferrer"><CirclePlay size={18}/> Voir la vidéo</a></div>}
    {prize && <LegendaryReveal prize={prize} audio={audio.current} sound={sound}
      onMute={()=>changeSound({...sound,muted:!sound.muted})}
      onExit={()=>{setPrize(null);audio.current=null;lock.current=false;setBusy(false)}}/>}
  </dialog>
}
