(() => {
  'use strict'
  const $ = s=>document.querySelector(s)
  const {room,note,prepare,clamp,step}=Kinetic
  const reduce=matchMedia('(prefers-reduced-motion: reduce)')
  const hero=$('#room'), receipt=$('#banknote'), nav=$('header')
  const play=$('#play'),action=$('#action'),icon=$('#play path'),line=$('.track div')
  const first=$('nav a[href="#room"]'),second=$('nav a[href="#banknote"]')
  const next=$('#next'),turn=$('#turn')
  const slides=[hero,receipt].map((section,i)=>{
    const canvas=section.querySelector('canvas')
    return {canvas,context:canvas.getContext('2d',{alpha:false}),paint:i?note:room,prev:-1,opened:-1}
  })
  let playing=false,pending=0,openingStart=-1,stamp=0,elapsed=0,lastState='',lastDark=null
  let width=0,height=0,stop=0,split=0,end=0,scale=1
  function measure(){
    width=slides[0].canvas.clientWidth
    height=slides[0].canvas.clientHeight
    split=receipt.offsetTop
    stop=split-height
    end=Math.max(document.documentElement.scrollHeight-innerHeight,split+1)

    scale=Math.max(.6,Math.min(2.2,devicePixelRatio||1,Math.sqrt(2750000/(width*height))))
    for(const slide of slides){
      slide.canvas.width=Math.round(width*scale)
      slide.canvas.height=Math.round(height*scale)
      slide.context.setTransform(slide.canvas.width/width,0,0,slide.canvas.height/height,0,0)
      slide.prev=-1
    }
    request()
  }
  function draw(i,t,a=1){
    const slide=slides[i]
    if(slide.prev===t&&slide.opened===a)return
    slide.paint(slide.context,width,height,t,a)
    slide.prev=t;slide.opened=a
  }
  function request(){if(!pending)pending=requestAnimationFrame(paint)}
  const roomKeys=[0,0,.075,.16,.117,.265,.404,.486,.55,.581,.938,.969,1,1]
  const noteKeys=[0,0,.11,.19,.904,.85,1,1]
  function map(value,keys,reverse=false){
    const a=reverse?1:0,b=1-a
    for(let i=2;i<keys.length;i+=2){
      if(value<=keys[i+a]){
        const v=clamp((value-keys[i-2+a])/(keys[i+a]-keys[i-2+a]))
        return keys[i-2+b]*(1-v)+keys[i+b]*v
      }
    }
    return 1
  }
  const position=t=>t<14?map(t/14,roomKeys,true)*stop:
    t<15.8?stop+height*step(t,14,15.8):split+(end-split)*map((t-15.8)/7,noteKeys,true)
  function timeAt(y){
    if(y<stop)return map(y/stop,roomKeys)*14
    if(y>=split)return 15.8+map((y-split)/(end-split),noteKeys)*7
    return 14+1.8*(.5-Math.sin(Math.asin(1-2*clamp((y-stop)/height))/3))
  }
  function paint(now){
    pending=0
    if(openingStart<0)openingStart=now
    if(playing){
      elapsed+=Math.max(0,now-stamp)/1000
      stamp=now
      window.scrollTo(0,position(elapsed))
      if(elapsed>=22.8)playing=false
    }
    const y=Math.max(0,window.scrollY)
    const ch=clamp(y/stop),b=clamp((y-split)/(end-split))
    const isBank=y>=split-height*.5
    const dark=y>=split-nav.offsetTop-nav.offsetHeight*.5
    if(lastDark!==dark){
      nav.classList.toggle('dark',dark)
      document.querySelector('meta[name=theme-color]').content=dark?'#161622':'#fdf4e6'
      lastDark=dark
    }
    first.toggleAttribute('aria-current',!isBank)
    second.toggleAttribute('aria-current',isBank)
    ;(isBank?second:first).setAttribute('aria-current','location')
    const state=playing?'Pause':y>=end-2?'Replay':'Play story'
    if(state!==lastState){
      play.setAttribute('aria-label',state)
      action.textContent=state
      icon.setAttribute('d',playing?'M2 1H6V15H2Z M10 1H14V15H10Z':'M3 1L15 8L3 15Z')
      lastState=state
    }
    line.style.transform='scaleX('+clamp(y/end)+')'
    const a=reduce.matches?1:1-(1-clamp((now-openingStart)/1710))**3
    const t=map(ch,roomKeys),p=map(b,noteKeys)
    if(y<=split+1)draw(0,reduce.matches&&!playing?(t<.36?.2:t<.68?.52:1):t,a)
    if(y>stop-2)draw(1,reduce.matches&&!playing?(p<.5?0:1):p)
    const automatic=playing||y>stop+1
    const hint=ch>.84?'Scroll to the banknote':ch>.2?'Keep scrolling':'Scroll to explore'
    if(next.textContent!==hint)next.textContent=hint
    next.parentElement.style.opacity=automatic?'0':'1'
    turn.parentElement.style.opacity=playing||b>.83?'0':'1'
    if(playing||a<1)request()
  }
  function pause(){
    if(playing){playing=false;request()}
  }
  function restart(){
    window.scrollTo(0,0)
    openingStart=-1
  }
  play.addEventListener('click',()=>{
    if(playing){pause();return}
    if(scrollY>=end-2)restart()
    elapsed=timeAt(scrollY)
    playing=true
    stamp=performance.now()
    request()
  })
  for(const a of document.querySelectorAll('header a')){
    a.addEventListener('click',e=>{
      if(e.ctrlKey||e.metaKey||e.altKey||e.shiftKey)return
      e.preventDefault()
      pause()
      const top=a.hash==='#room'?0:split
      if(top===0&&scrollY===0){restart();request();return}
      window.scrollTo({top,behavior:reduce.matches?'instant':'smooth'})
    })
  }
  addEventListener('wheel',pause,{passive:true})
  addEventListener('touchstart',e=>{if(!play.contains(e.target))pause()},{passive:true})
  addEventListener('pointerdown',e=>{if(!play.contains(e.target))pause()},{passive:true})
  addEventListener('keydown',e=>{
    if(['Escape','PageDown','PageUp','ArrowDown','ArrowUp','End','Home'].includes(e.key)||e.code==='Space'&&e.target!==play)pause()
  })
  addEventListener('scroll',request,{passive:true})
  addEventListener('resize',measure,{passive:true})
  reduce.addEventListener('change',request)
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()})
  measure()
  Promise.all([document.fonts.load('italic 30px Lora'),document.fonts.load('bold 32px "DM Sans"'),document.fonts.load('16px "DM Mono"')]).then(()=>{
    for(const slide of slides)slide.prev=-1
    request()
    if('requestIdleCallback' in window)requestIdleCallback(()=>prepare(),{timeout:2800})
    else setTimeout(prepare,1800)
  })
})()
