import {RouletteReveal,type RoulettePrize} from './RouletteReveal'
import {loadSound,openRevealAudio,type RevealAudio,type SoundSettings} from './legendaryScore'
import {useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react'
import {Heart,Dices,X,Volume2,VolumeX,SlidersHorizontal,History,ExternalLink} from 'lucide-react'
import {db,message} from './core'
import {Rarity,cover,rarityName} from './AsmrCollection'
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
const previewSides = ['MI4wUkSWrII','ArLHIILEviU'].map(id => videos.find(video => video.id===id)!)
export function RouletteShortcut({points,open}:{points:number;open:()=>void}){
  function side(video:Video){
    return <span className="previewSide" data-rarity={rarityName(video.rarity)}>
      <img src={cover(video.id)} alt="" loading="lazy"/><Rarity value={video.rarity}/>
    </span>
  }
  return <button className="widgetLink rouletteTile" onClick={open}>
    <span className="rouletteHeading"><strong>Roulette ASMR</strong><Hearts amount={points}/></span>
    <span className="previewReel" aria-hidden="true">
      {side(previewSides[0])}
      <span className="previewMystery" data-rarity="Golden">
        <b>?</b><Rarity value="Golden"/><em>Mommy ASMR…</em>
      </span>
      {side(previewSides[1])}
    </span>
  </button>
}
export function Roulette({game,close}:{game:Game;close:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null), track=useRef<HTMLDivElement>(null)
  const lock=useRef(false), audio=useRef<RevealAudio>(null)
  const immersive=useRef(false)
  const [cards,setCards]=useState(shuffle),[busy,setBusy]=useState(false),[error,setError]=useState('')
  const [spin,setSpin]=useState<{won:Video;index:number}|null>(null)
  const [prize,setPrize]=useState<RoulettePrize|null>(null)
  const [sound,setSound]=useState(loadSound)
  const [panel,setPanel]=useState<'settings'|'last'|null>(null)
  const price=game.wallet?.price
  const winner=videos.find(v=>v.id===game.wallet?.video)
  function leaveScreen(){
    if(immersive.current && document.fullscreenElement===document.documentElement)
      void document.exitFullscreen().catch(()=>{})
    immersive.current=false
  }
  useEffect(()=>{dialog.current?.showModal();return ()=>{audio.current?.close();leaveScreen()}},[])
  function changeSound(next:SoundSettings){
    setSound(next);audio.current?.volume(next)
    try{localStorage.setItem('yotei-roulette-audio',JSON.stringify(next))}catch{/* Session settings still apply. */}
  }
  useLayoutEffect(()=>{
    if(!spin||!track.current)return
    const reel=track.current
    // Each strip cell has the same responsive height. A positive Y displacement
    // brings the winner down from above, with neighbours on both sides of the stop.
    const offset=(index:number)=>'translateY(calc(-.5 * var(--cell-h) - '+index+' * var(--pitch)))'
    const stop=offset(spin.index)
    reel.style.transform=stop
    const motion=matchMedia('(prefers-reduced-motion: reduce)')
    const roll=reel.animate([{transform:offset(cards.length-3)},{transform:stop}],{
      duration:motion.matches?0:2450,easing:'cubic-bezier(.12,.64,.2,1)',
    })
    const reduce=()=>{if(motion.matches)roll.finish()}
    motion.addEventListener('change',reduce)
    let active=true
    void roll.finished.then(()=>{
      if(!active)return
      setPrize({video:spin.won,startedAt:performance.now()})
    },()=>{})
    return ()=>{active=false;motion.removeEventListener('change',reduce);roll.cancel();reel.style.removeProperty('transform')}
  },[spin,cards])
  async function draw(){
    if(lock.current)return
    lock.current=true;setPanel(null);setBusy(true);setError('')
    if(document.fullscreenEnabled && !document.fullscreenElement){
      immersive.current=true
      void document.documentElement.requestFullscreen({navigationUI:'hide'}).then(()=>{
        if(!immersive.current && document.fullscreenElement===document.documentElement)
          void document.exitFullscreen().catch(()=>{})
      }).catch(()=>{immersive.current=false})
    }
    audio.current=openRevealAudio(sound)
    try{
      const id=await game.spin(),won=videos.find(v=>v.id===id)
      if(!dialog.current?.open)return
      if(!won)throw Error('Recharge Yotei pour afficher cette nouvelle vidéo.')
      const neighbors=shuffle().filter(v=>v.id!==won.id)
      const before=neighbors.slice(0,4)
      setCards([...before,won,...neighbors.slice(4),...cards.slice(2,7)])
      setSpin({won,index:before.length})
    }catch(e){leaveScreen();lock.current=false;setBusy(false);setError(message(e));audio.current?.close();audio.current=null}
  }
  const shortfall=price===undefined ? 0 : Math.max(0,price-game.points)
  return <dialog className="rouletteDialog" data-drawing={busy} ref={dialog} onClose={e=>{if(e.target===e.currentTarget)close()}} aria-label="Roulette ASMR">
    <header className="lobbyHeader"><h2>Roulette ASMR</h2><div>
      {winner && <button aria-label="Dernier tirage" aria-controls="lastSpin" aria-expanded={panel==='last'} onClick={()=>setPanel(panel==='last'?null:'last')}><History size={19}/></button>}
      <button aria-label="Réglages de la roulette" aria-controls="spinSettings" aria-expanded={panel==='settings'} onClick={()=>setPanel(panel==='settings'?null:'settings')}><SlidersHorizontal size={18}/></button>
      <button aria-label="Fermer la roulette" onClick={()=>dialog.current?.close()}><X size={20}/></button>
    </div></header>
    <div className="reel" hidden={!!panel} aria-hidden="true"><div ref={track} className="reelTrack">{cards.map((v,i)=>
      <div className="reelSlot" key={i} data-rarity={rarityName(v.rarity)} data-selected={i===(spin?.index??4)}>
        <b>?</b><small>{rarityName(v.rarity)}</small>
      </div>
    )}</div><i/></div>
    {panel==='settings' && <section id="spinSettings" className="lobbyPanel">
      <h3>Son de la révélation</h3>
      <div className="rouletteSound">
        <button aria-label={sound.muted?'Activer le son de la révélation':'Couper le son de la révélation'} onClick={()=>changeSound({...sound,muted:!sound.muted})}>
          {sound.muted?<VolumeX size={18}/>:<Volume2 size={18}/>}
        </button>
        <input type="range" aria-label="Volume de la révélation" min="0" max="1" step=".05" value={sound.volume}
          onChange={e=>changeSound({...sound,volume:Number(e.target.value)})}/>
      </div>
      <details className="rarityGuide"><summary>Chances de tirage</summary><p>Par vidéo restante, les poids sont de 6 pour Rare, 3 pour Epic et 1 pour Golden. Chaque vidéo sort une fois avant le prochain cycle.</p></details>
    </section>}
    {panel==='last' && winner && <section id="lastSpin" className="lobbyPanel">
      <h3>Dernier tirage</h3><a className="lastSpinLink" href={'https://www.youtube.com/watch?v='+winner.id} target="_blank" rel="noopener noreferrer">
        <img src={cover(winner.id)} alt=""/><span><Rarity value={winner.rarity}/><strong>{winner.title}</strong></span><ExternalLink size={16}/>
      </a>
    </section>}
    <footer className="drawControls">
      <div className="lobbyBalance"><small>Solde</small><Hearts amount={game.points}/></div>
      <button className="primary" disabled={price===undefined||busy||shortfall>0} onClick={draw}>
        <Dices size={17}/> {busy?'Tirage…':'Tourner'}{price!==undefined && <Hearts amount={price}/>}
      </button>
    </footer>
    {shortfall>0 && <small className="spinShortfall">Encore {shortfall} {shortfall===1?'cœur':'cœurs'} à gagner dans le clicker</small>}
    {(error||game.error)&&<p role="alert">{error||game.error} <button onClick={game.refresh}>Actualiser</button></p>}
    {prize && <RouletteReveal prize={prize} audio={audio.current} sound={sound}
      onMute={()=>changeSound({...sound,muted:!sound.muted})}
      onExit={()=>{leaveScreen();setPrize(null);setSpin(null);track.current?.style.removeProperty('transform');audio.current=null;lock.current=false;setBusy(false)}}/>}
  </dialog>
}
