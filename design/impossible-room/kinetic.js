const Kinetic = (() => {
const {W,D,H,L,blocks,folds,F,G}=Lattice
const tau=Math.PI*2, sin=Math.sin,cos=Math.cos
const clamp=u=>Math.max(0,Math.min(1,u)), mix=(a,b,k)=>a+(b-a)*k
function step(u,a,b){let k=clamp((u-a)/(b-a));return k*k*(3-2*k)}
function at(t,a){for(let i=2;i<a.length;i+=2)if(t<=a[i])return mix(a[i-1],a[i+1],step(t,a[i-2],a[i]));return a[a.length-1]}
const cream='#fdf4e6',ink='#161622',blue='#0349e8',red='#ff461c'
function fill(g,x,y,w,h,c){g.fillStyle=c;g.fillRect(x,y,w,h)}
function disk(g,x,y,r,c){g.beginPath();g.arc(x,y,r,0,tau);g.fillStyle=c;g.fill()}
function line(g,x,y,u,v,c,w=1){g.beginPath();g.moveTo(x,y);g.lineTo(u,v);g.strokeStyle=c;g.lineWidth=w;g.stroke()}
function gradient(g,x,y,a,b,colors){let l=g.createLinearGradient(x,y,a,b);colors.forEach((c,i)=>l.addColorStop(i/(colors.length-1),c));return l}
function label(g,s,x,y,font,c=ink,align='center'){g.fillStyle=c;g.textAlign=align;g.font=font;g.fillText(s,x,y)}
function mark(g,x,y,w,mono){
 g.save();g.translate(x,y);g.scale(w/660,w/660);g.translate(-627,-641)
 for(let [c,p] of folds){
  g.beginPath()
  for(let i=0;i<p.length;i+=2)g.lineTo(p[i],p[i+1])
  g.closePath();g.fillStyle=mono||c;g.fill();g.lineWidth=.8;g.strokeStyle=mono||c;g.stroke()
 }
 g.restore()
}
const lattice=blocks.map(([x,y,z,u,v,faces],i)=>({
  x:x-W/2+.5,y:H/2-y-.5,z:z-D/2+.5,tx:u-L/2+.5,tz:v-L/2+.5,
  tile:faces,front:F[x+100*y],side:G[z+100*y],tone:(i*41+x*77+z*5+y*17)%7,
  offset:Math.hypot(u-L/2,v-L/2)/42,
  px:0,py:0,depth:0,X:0,Y:0,Z:0,span:0
}))
const blues=['#074bea','#0848df','#0649e9','#104fe9','#074aec','#0645db','#0948dc'],sides=['#14131f','#1d1c29','#12111c','#191929','#141427','#1b1a28','#171828']
const flat=[[0]]
function room(g,w,h,t,opening=1){
 const mobile=w<h*.94
 const a=at(t,[0,0,.16,0,.265,0,.486,tau/4,.581,tau/4,.833,0])-.082*(1-opening)
 const e=at(t,[0,0,.16,0,.265,0,.365,.318,.486,0,.581,0,.833,tau/4])+.041*(1-opening)
 const ca=cos(a),sa=sin(a),ce=cos(e),se=sin(e)
 const sA=Math.min(w*(mobile?.88:.80)/W,h*.417/H), sB=Math.min(w*(mobile?.80:.705)/D,h*.425/H)
 const sEnd=Math.min(w*(mobile?.70:.50)/L,h*.578/L)
 const across=Math.min(w*.82/84,h*.52/48)
 const scale=at(t,[0,sA*.94,.16,sA,.265,sA,.368,across,.486,sB,.581,sB,.727,Math.min(w*.81/86,h*.607/80),.843,sEnd*.984,.958,sEnd,1,sEnd])
 const vanish=step(t,.81,.99)
 const mx=w*.5,my=h*(mobile?.466:.472)+h*-.002*vanish
 const floor=-15, ground=my-ce*scale*floor,back=ground-55*se*scale
 const width=w,height=h
 const dpr=g.canvas.width/w
 fill(g,0,0,w,h,cream)
 if(vanish<1){
  g.save();g.globalAlpha=1-vanish
  fill(g,0,0,w,h,gradient(g,0,0,w*.15,h,['#f7e6cd','#fff7e8','#faeddb']))
  const p=w/6
  for(let i=-1;i<=7;i++){
   let x=i*p+(a*scale*10)%p
   line(g,x,0,x,back,'#b8916226',.63)
  }
  fill(g,0,back,w,h-back+1,gradient(g,0,back,0,h,['#e8d2b4','#f9ebd5','#fcf1df']))
  const pl=(x,z)=>[mx+(ca*x+sa*z)*scale,ground+(ca*z-sa*x)*se*scale]
  if(se>.008)for(let i=-15;i<=15;i++){
   line(g,...pl(i*10,-175),...pl(i*10,175),'#b6926640',.7)
   line(g,...pl(-175,i*10),...pl(175,i*10),'#b6926640',.7)
  }
  g.save();g.translate(.11*w+scale*sa*8,0);g.transform(1,0,-.51,1,0,0)
  for(let i=-1;i<10;i++)fill(g,i*w*.233,0,w*.213,h,'#fffdf743')
  g.restore()
  g.save();g.translate(mx+scale*1.6,ground+se*scale*2.1);g.scale(1,.047+.398*se)
  const sh=g.createRadialGradient(0,0,0,0,0,scale*36)
  sh.addColorStop(0,'#82502e3a');sh.addColorStop(.6,'#71432921');sh.addColorStop(1,'#90582c00')
  fill(g,-w,-w*2,w*2,w*4,sh)
  g.restore();g.restore()
 }
 const join=step(t,.822,.971)
 const parts=lattice.slice()
 for(const b of parts){
   const k=step(t,.671+.054*b.offset,.813+.071*b.offset)
   const contact=step(t,.807+.045*b.offset,.920+.048*b.offset)
   const expansion=1+.073*(1-contact)
   const x=b.X=mix(b.x,b.tx*expansion,k),z=b.Z=mix(b.z,b.tz*expansion,k),y=b.Y=b.y*(1-k)
   const depth=ca*z-sa*x
   b.px=mx+scale*(ca*x+sa*z);b.py=my+scale*(se*depth-ce*y)
   b.depth=ce*depth+se*y
   b.span=scale*(.953+.047*contact)
 }
 if(t<.87)parts.sort((b,c)=>b.depth-c.depth)
 if(se>.045&&join<.999){
  g.save();g.globalAlpha=.105*(1-join)*Math.min(1,se*3)
  g.fillStyle='#905827';g.beginPath()
  for(const b of parts){
    const lift=b.Y-floor,u=b.px+scale*(.26*ca+.37*sa)*lift,v=ground+se*(ca*b.Z-sa*b.X+(.37*ca-.26*sa)*lift)*scale
    const sx=.49*scale,dx=sx*ca,dz=sx*sa
    g.moveTo(u-dx-dz,v+(dz-dx)*se);g.lineTo(u+dx-dz,v-(dz+dx)*se)
    g.lineTo(u+dx+dz,v+(dx-dz)*se);g.lineTo(u-dx+dz,v+(dx+dz)*se);g.closePath()
  }
  g.fill();g.restore()
 }
 const seal=step(t,.89,.966),edge=1.87/dpr*seal
 const Xx=ca,Xy=-sa*se,Zx=sa,Zy=ca*se
 const wx=.5*Xx,wy=.5*Xy,wz=.5*Zx,wv=.5*Zy
 const plane=(px,py,ux,uy,vx,vy,faces,col)=>{
   for(let j=0;j<faces.length;j++){
    const face=faces[j]
    g.fillStyle=col||folds[face[0]][0]
    g.beginPath()
    if(face.length===1){
     g.moveTo(px-ux-vx,py-uy-vy);g.lineTo(px+ux-vx,py+uy-vy);g.lineTo(px+ux+vx,py+uy+vy);g.lineTo(px-ux+vx,py-uy+vy)
    }else{
     for(let k=1;k<face.length;k+=2){
       let u=face[k]*.01,v=face[k+1]*.01
       g.lineTo(px+u*ux+v*vx,py+u*uy+v*vy)
     }
    }
    g.closePath();g.fill()
    if(!col&&edge>.003){g.strokeStyle=g.fillStyle;g.lineWidth=edge;g.stroke()}
   }
 }
 g.lineJoin='round'
 for(const b of parts){
   const p=b.px,q=b.py,r=b.span,d=r*ce*.5,i=b.tone
   if(ce*ca>.0001)plane(p+wz*r,q+wv*r,wx*r,wy*r,0,d,b.front||flat,blues[i])
   if(Math.abs(ce*sa)>.0001){
     const side=sa>0?-r:r
     plane(p+side*wx,q+side*wy,wz*r,wv*r,0,d,b.side||flat,sides[i])
   }
   if(se>.0001)plane(p,q-d,wx*r,wy*r,wz*r,wv*r,b.tile,null)
 }
 const cap=t<.36?'Many funders.':t<.692?'One shared limit.':'Private payments.'
 const opacity=1-(step(t,.264,.35)-step(t,.36,.465)+step(t,.59,.69)-step(t,.70,.875))
 g.save();g.globalAlpha=opacity
 label(g,cap,mx,h*(mobile?Math.min(.88,.704+.205*w/h):.873),'italic '+Math.min(43,w*.072,h*.064)+'px Lora, Georgia, serif')
 g.restore()
}
let notes=[]
function printNote(house){
 const c=typeof createCanvas==='function'?createCanvas(1980,960):document.createElement('canvas')
 c.width=1980;c.height=960
 const g=c.getContext('2d'),color=house?'#da3711':blue,dark=house?'#a7260a':'#003399',edge=house?'#ff461c':'#0449e8'
 g.scale(3,3)
 fill(g,0,0,660,320,cream)
 const frame=(x,y,w,h,t,col)=>{g.lineWidth=t;g.strokeStyle=col;g.strokeRect(x,y,w,h)}
 frame(2,2,656,316,2,dark)
 g.save();g.beginPath();g.rect(8,8,644,304);g.clip()
 for(let k=0;k<2;k++){
  for(let i=0;i<=32;i++){
   let v=i/32
   g.lineWidth=.68;g.strokeStyle=color+'aa';g.beginPath()
   for(let x=0;x<=660;x+=1){
    let y=19+v*43+sin(x*.029+v*4.4)*14+sin(x*.057+v*3)*5
    g.lineTo(x,k===0?y:320-y)
   }
   g.stroke()
  }
 }
 for(const x of [0,660]){
  g.save();g.translate(x,160)
  for(let i=0;i<53;i++){
   g.lineWidth=.71;g.strokeStyle=color+'b5';g.beginPath()
   for(let j=0;j<=880;j++){
    let a=tau*j/880,r=62+i*1.71+(18+sin(i*.13)*5)*cos(21*a+i*.087)+9*cos(9*a)
    g.lineTo(cos(a)*r,sin(a)*r)
   }
   g.closePath();g.stroke()
  }
  g.restore()
 }
 for(let j=0;j<24;j++){
   g.strokeStyle=color+'30';g.lineWidth=.55;g.beginPath()
   for(let i=0;i<=720;i++){
    const a=tau*i/720,r=1+.063*cos(a*37+j*.1)
    g.lineTo(330+r*(206+j*3)*cos(a),160+r*(88+j*1.2)*sin(a))
   }g.stroke()
 }
 g.restore()
 frame(7,7,646,306,1.1,dark);frame(12,12,636,296,.78,dark)
 for(let x of [49,611])for(let y of [49,271]){
  disk(g,x,y,29,cream)
  for(let j=0;j<40;j++){
   const a=tau*j/40
   disk(g,x+26.2*cos(a),y+26.2*sin(a),3.5,dark)
  }
  disk(g,x,y,26,dark);disk(g,x,y,23.8,cream)
  disk(g,x,y,22,edge);mark(g,x,y,26,cream)
 }
 fill(g,79,92,502,136,cream)
 for(let i=0;i<38;i++){
    g.strokeStyle=edge+'13';g.lineWidth=.6;g.beginPath()
    for(let j=0;j<=360;j++){
     let a=j*tau/360
     g.lineTo(330+248*cos(a),160+(42+i*.48+5*sin(a*22+i*.1))*sin(a))
    }
    g.closePath();g.stroke()
 }
 frame(79,92,502,136,1.05,dark)
 for(let y of [82,238]){
  fill(g,200,y-17,260,34,cream)
  line(g,200,y,213,y,dark,1);line(g,447,y,460,y,dark,1)
 }
 label(g,house?'HOUSEHOLD  /  H-01':'AGENCY  /  B',330,87,'17px "DM Mono",monospace',dark)
 label(g,house?'1,500 UAH':'PROCESSED',330,183,house?'bold 70px "DM Sans",sans-serif':'bold 68px "DM Sans",sans-serif',dark)
 label(g,house?'SECOND PAYMENT':'AMOUNT WITHHELD',330,244,'17px "DM Mono",monospace',dark)
 fill(g,280,277,100,29,cream);label(g,'AEGIS',330,299,'bold 22px "DM Sans",sans-serif',dark)
 return c
}
function prepare(){if(!notes.length)notes=[printNote(false),printNote(true)]}
function note(g,w,h,t){
 const mobile=w<h*.94
 prepare()
 fill(g,0,0,w,h,ink)
 const sc=Math.min(w*(mobile?.927:.728)/660,h*.5/320),cx=w*.5,cy=h*.503
 const glow=g.createRadialGradient(cx,cy,5,cx,cy,sc*554)
 glow.addColorStop(0,t>.5?'#3f2727':'#202e5b');glow.addColorStop(1,'#161622')
 g.save();g.globalAlpha=.44*Math.abs(t*2-1);fill(g,0,0,w,h,glow);g.restore()
 const font=Math.min(w*.066,h*.059,44)
 label(g,'One payment. Two views.',cx,cy-160*sc-Math.min(h*.085,w*.122),'italic '+font+'px Lora, Georgia, serif',cream)
 g.save();g.translate(cx,cy);g.scale(sc,sc)
 let N=33,W=660/N
 if(t<=.19||t>=.85)g.drawImage(notes[t<=.19?0:1],-330,-160,660,320)
 else for(let j=0;j<N;j++){
  let u=j/(N-1),v=step(t,.19+.37*u,.48+.37*u),a=v*Math.PI
  const b=sin(a),x=-330+(j+.5)*W,y=19*b*sin(4.4*u-2.2)
  const width=W*Math.abs(cos(a))+.48/sc,height=320+36*b
  g.save();g.translate(x,y);g.transform(1,.27*b,0,1,0,0)
  if(b>.025)fill(g,-width/2-3.2*b,-height/2,width+3.2*b,height,gradient(g,-width/2-3.2*b,0,-width/2,0,['#9c7a52','#fff3d6']))
  g.drawImage(notes[v<.5?0:1],j*W*3,0,W*3,960,-width/2,-height/2,width,height)
  if(b>.02)fill(g,-width/2,-height/2,width,height,'rgba(20,18,30,'+(.37*b**2)+')')
  g.restore()
 }
 g.restore()
 const k=1-step(t,.35,.505)+step(t,.535,.711)
 g.save();g.globalAlpha=k
 const y=cy+160*sc+Math.min(h*.12,w*.178)
 label(g,t<.515?'What the funder sees':'What the household sees',cx,y,'italic '+Math.min(w*.06,h*.052,39)+'px Lora, Georgia, serif',cream)
 g.restore()
}
return {room,mark,note,prepare,step,clamp}
})()
