// One character for the whole visit: flies in, plays with you, opens the site, then works in it.
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const systemCalm=matchMedia('(prefers-reduced-motion: reduce)').matches;
// calm follows the device setting or the visitor's "Pause motion" choice (worlds.js)
let calm=systemCalm;try{calm=calm||localStorage.getItem('boi-motion-off')==='1'}catch{}
const intro=$('#intro'),body=new Image(),aura=new Image();body.src='Images/boi/body.webp';aura.src='Images/boi/aura.webp';
const c=document.createElement('canvas');c.className='hero-layer';c.setAttribute('aria-hidden','true');
const pet=document.createElement('button');pet.className='pet';pet.type='button';pet.setAttribute('aria-label','BOI, your guide');
document.body.append(c,pet);
const g=c.getContext('2d');let W,H,D;
function size(){D=Math.min(devicePixelRatio||1,1.75);W=innerWidth;H=innerHeight;c.width=W*D;c.height=H*D}size();addEventListener('resize',size);
let inSite=calm,away=false;
const big=()=>Math.min(W*.92,H*.6),small=()=>Math.max(88,Math.min(128,W*.24));
let x=W*.5,y=H+big(),vx=0,vy=0,s=calm?small():big()*.6,rot=0,spin=0,tx=W/2,ty=H*.52,ts=big();
const t0=performance.now();let last=t0,touched=t0,held=null,free=0,sec='',step=0,next=0,dance=0,lastScroll=scrollY,zap=null,opened=0,ox=0,oy=0;
const trail=[],sparks=[];let rest=0;
function burst(px,py,n){for(let i=0;i<n&&sparks.length<200;i++){const a=Math.random()*6.283,v=1+Math.random()*4;sparks.push({x:px,y:py,vx:Math.cos(a)*v,vy:Math.sin(a)*v,l:1})}}
const heart=()=>[x,y-s*.11];
function strike(el,fx=.5,fy=.5){const r=el.getBoundingClientRect();zap={x:r.left+r.width*fx,y:r.top+r.height*fy,l:.45};burst(zap.x,zap.y,18)}
const seen=el=>{const r=el.getBoundingClientRect();return r.bottom>90&&r.top<H-60&&r.width>0};
function beside(el,side=1,fy=.2){const r=el.getBoundingClientRect();tx=Math.max(s*.45,Math.min(W-s*.45,side>0?r.right-s*.3:r.left+s*.3));ty=Math.max(90+s*.4,Math.min(H-s*.45,r.top+r.height*fy))}
// Between moments he tucks into the right edge, at a height with no button or field under him.
let tucked=false,checkAt=0,workedAt=0,secAt=0;
function work(){
 if(!inSite)return;tucked=true;
 // fully on screen: right side first, then left, at the first height with nothing to press under him
 const boxes=$$('a,button:not(.pet),input,label').map(e=>e.getBoundingClientRect()).filter(r=>r.width&&r.bottom>0&&r.top<H);
 const clear=(px,py)=>!boxes.some(r=>r.right>px-s*.3&&r.left<px+s*.3&&r.bottom>py-s*.45&&r.top<py+s*.45);
 let spot;for(const px of [W-s*.42,s*.42]){const f=[.64,.76,.86,.52,.4,.28,.18].find(f=>clear(px,H*f));if(f){spot=[px,H*f];break}}
 [tx,ty]=spot||[W-s*.42,H*.86]}
const wait=ms=>new Promise(r=>setTimeout(r,ms));
let busy=false,prop=null;
const fly=(px,py)=>{tucked=false;tx=Math.max(s*.35,Math.min(W-s*.35,px));ty=Math.max(s*.45,Math.min(H-s*.4,py));rest=0;free=0};
const mid=el=>{const r=el.getBoundingClientRect();return[r.left+r.width/2,r.top+r.height/2,r]};
// HOME: he steals the # from the name, juggles it, slots it back
async function stealHash(){
 let hole=$('.hero-title span');if(!seen(hole)){scrollTo({top:0,behavior:'smooth'});await wait(700)}
 let [px,py,r]=mid(hole);const el=document.createElement('b');el.className='prop-hash';el.textContent='#';el.style.fontSize=getComputedStyle(hole).fontSize;document.body.append(el);
 const put=(a,b,d=0,k=1)=>el.style.transform=`translate(${a}px,${b}px) translate(-50%,-50%) rotate(${d}rad) scale(${k})`;put(px,py);
 fly(px,py+s*.2);await wait(550);
 hole.style.visibility='hidden';burst(px,py,30);zap={x:px,y:py,l:.4};
 fly(W*.62,H*.6);const t1=performance.now();
 prop=now=>{const q=(now-t1)/1000;
  if(q<.5){const e=q/.5;[px,py]=[px+(x-px)*e*.3,py+(y-s*.9-py)*e*.3];put(px,py,0,1)}
  else{const c=((q-.5)/.7)%1,up=Math.sin(c*Math.PI);px=x+Math.sin((q-.5)*4.5)*s*.3;py=y-s*.5-up*H*.2;put(px,py,q*9,.75)}};
 await wait(600);for(let i=0;i<3;i++){spin+=i==2?6.283:0;vy-=7;await wait(700);burst(x,y-s*.45,8)}
 const [hx,hy]=mid(hole),sx=px,sy=py,t2=performance.now();fly(hx,hy+s*.55);
 prop=now=>{const e=Math.min(1,(now-t2)/550),f=e*e;put(sx+(hx-sx)*f,sy+(hy-sy)*f,(1-e)*6,.75+.25*e)};
 await wait(580);prop=null;el.remove();hole.style.visibility='';burst(hx,hy,50);$('.hero-title').classList.add('thud');await wait(400);$('.hero-title').classList.remove('thud')}
// LETTERS: an envelope comes out of his heart and opens into a letter
async function sendLetter(){
 const card=$('#letter');card.scrollIntoView({behavior:'smooth',block:'center'});await wait(650);
 const r=card.getBoundingClientRect();fly(W*.74,r.top-s*.25);await wait(700);
 const el=document.createElement('div');el.className='prop-mail';el.setAttribute('aria-hidden','true');el.innerHTML='<i></i>';document.body.append(el);
 let [ax,ay]=heart();const t1=performance.now(),bx=W/2,by=r.top+r.height*.4;burst(ax,ay,30);
 prop=now=>{const e=Math.min(1,(now-t1)/900),f=1-(1-e)**3;const px=ax+(bx-ax)*f,py=ay+(by-ay)*f-Math.sin(f*Math.PI)*90;el.style.transform=`translate(${px}px,${py}px) translate(-50%,-50%) rotate(${(1-f)*-6}rad) scale(${.15+.85*f})`;if(e<1&&Math.random()<.5)burst(px,py,1)};
 await wait(1100);el.classList.add('open');zap={x:bx,y:by,l:.35};await wait(450);
 burst(bx,by,40);$('#letter-next').click();prop=null;el.classList.add('gone');await wait(500);el.remove()}
// MUSIC: he pulls the record out of the sleeve and spins it
async function spinRecord(){
 const art=$('.feature-art'),v=$('.feature-art .vinyl');art.scrollIntoView({behavior:'smooth',block:'center'});await wait(700);
 const r=art.getBoundingClientRect();fly(W*.82,r.top-s*.05);await wait(650);
 v.dataset.mark=$('#feature-title').textContent.trim().slice(0,2).toUpperCase();const cover=$('.feature-sleeve img');v.classList.toggle('has-cover',!!cover);
 if(cover)v.style.setProperty('--cover',`url("${cover.currentSrc||cover.src}")`);v.classList.add('pulled');zap={x:r.left+r.width*.6,y:r.top+r.height*.35,l:.4};burst(zap.x,zap.y,24);
 await wait(1300);burst(r.left+r.width/2,r.top+r.height/2,30);await wait(2100);v.classList.remove('pulled')}
// SHOWS: the city someone asks for flips onto the departures board
async function flipCity(city,form){
 const board=$('#show-board'),flap=$('#show-empty .flap');if(!flap||!flap.offsetParent)return takeLetter(form);document.activeElement.blur();
 board.scrollIntoView({behavior:'smooth',block:'center'});await wait(800);
 const r=board.getBoundingClientRect();fly(W*.8,r.top-s*.3);await wait(700);zap={x:r.left+r.width*.4,y:r.top+40,l:.5};
 const text=(city.slice(0,18)+' requested').toUpperCase(),abc='ABCDEFGHIJKLMNOPQRSTUVWXYZ';
 flap.setAttribute('aria-label',text);
 flap.replaceChildren(...text.split(' ').map((word,w)=>{const g=document.createElement('span');g.className='flap-word';
  if(w){const space=document.createElement('span');space.className='flap-t gap';g.append(space)}
  g.append(...[...word].map(ch=>{const t=document.createElement('span');t.className='flap-t';t.dataset.ch=ch;t.textContent=ch;return t}));return g}));
 const cells=[...flap.querySelectorAll('.flap-t:not(.gap)')];
 await Promise.all(cells.map(async(t,i)=>{for(let n=0;n<4+i;n++){t.textContent=abc[Math.random()*26|0];if(!calm)t.animate([{transform:'rotateX(-80deg)'},{transform:'none'}],70);await wait(75)}t.textContent=t.dataset.ch}));
 spin+=6.283;burst(...heart(),40);await wait(900)}
// SIGNUP: he takes the envelope and flies off with it
async function takeLetter(form){
 document.activeElement.blur();const r=form.getBoundingClientRect(),bx=W/2,by=Math.max(150,r.top-40);
 const el=document.createElement('div');el.className='prop-mail';el.setAttribute('aria-hidden','true');el.innerHTML='<i></i>';document.body.append(el);
 let px=bx,py=r.top+20,k=.2;const put=()=>el.style.transform=`translate(${px}px,${py}px) translate(-50%,-50%) scale(${k})`;put();
 const t1=performance.now();prop=now=>{const e=Math.min(1,(now-t1)/700);py=r.top+20+(by-r.top-20)*e;k=.2+.7*e;put()};
 fly(W*.75,by);await wait(1000);
 prop=()=>{px+=(x-px)*.2;py+=(y+s*.1-py)*.2;k+=(.3-k)*.12;put()};await wait(600);
 spin+=6.283;burst(x,y,40);away=true;tx=W*.5;ty=-s*2;await wait(1300);prop=null;el.remove();await wait(500);
 x=W+s;y=H*.4;vx=vy=0;away=false}
async function moment(fn){if(busy||calm)return;busy=true;try{await fn()}finally{busy=false;rest=performance.now()+900}}
addEventListener('boi:signup',e=>moment(()=>e.detail.city?flipCity(e.detail.city,e.detail.form):takeLetter(e.detail.form)));
addEventListener('focusin',()=>{if(!busy)work()});
addEventListener('boi:motion',e=>{calm=systemCalm||e.detail.off;spin=0;trail.length=0;sparks.length=0;wake()});
const tricks={home:stealHash,music:spinRecord,letters:sendLetter};
// at the bottom of the page a tap takes you back to the top
const atEnd=()=>scrollY+innerHeight>=document.documentElement.scrollHeight-80;
// what he does when tapped
async function act(){
 if(busy)return;
 if(atEnd()){spin+=6.283;burst(...heart(),40);scrollTo({top:0,behavior:calm?'auto':'smooth'});return}
 const trick=calm?null:tricks[sec];if(calm&&sec==='letters')$('#letter-next').click();
 if(!trick){spin+=6.283;burst(...heart(),26);dance=performance.now()+1200;return}
 busy=true;try{await trick()}finally{busy=false;rest=performance.now()+900}}
function open(){if(inSite)return;inSite=true;opened=performance.now();burst(...heart(),90);[ox,oy]=heart();spin+=6.283;ts=small();tx=W*.78;ty=H*.24;next=opened+1600;dispatchEvent(new Event('boi:enter'))}
$('#intro-skip').addEventListener('click',open);
// touch
let down=null;
const inBig=e=>Math.hypot(e.clientX-x,e.clientY-y)<s*.34;
function start(e,onHim){down={x:e.clientX,y:e.clientY,t:performance.now(),him:onHim,moved:false,px:e.clientX,py:e.clientY};touched=down.t;if(onHim){tucked=false;held={dx:x-e.clientX,dy:y-e.clientY};e.preventDefault()}else if(!inSite){tx=e.clientX;ty=e.clientY}}
intro.addEventListener('pointerdown',e=>{if(e.target.id!=='intro-skip')start(e,inBig(e))});
pet.addEventListener('pointerdown',e=>{pet.setPointerCapture(e.pointerId);start(e,true)});
addEventListener('pointermove',e=>{if(!down)return;touched=performance.now();if(Math.hypot(e.clientX-down.x,e.clientY-down.y)>9)down.moved=true;
 if(held){vx=(e.clientX-down.px)*1.4;vy=(e.clientY-down.py)*1.4;x=e.clientX+held.dx;y=e.clientY+held.dy}else if(!inSite){tx=e.clientX;ty=e.clientY}down.px=e.clientX;down.py=e.clientY});
function end(){if(!down)return;const d=down;down=null;const now=performance.now();
 if(d.him&&held){held=null;if(!d.moved){inSite?act():open()}else{free=now+1500;spin+=vx*.08}}
 else if(!inSite){tx=W/2;ty=H*.52}}
addEventListener('pointerup',end);addEventListener('pointercancel',end);
pet.addEventListener('click',e=>{if(e.detail===0)inSite?act():open()}); // keyboard
// a tap on empty page calls him over
document.addEventListener('click',e=>{if(!inSite||performance.now()-opened<800||e.target.closest('a,button,input,label,.pet,.menu,figure,#video-list'))return;
 if(busy)return;tx=e.clientX;ty=e.clientY;rest=performance.now()+2400;touched=performance.now();zap={x:e.clientX,y:e.clientY,l:.4};burst(e.clientX,e.clientY,16)});
function bolt(x1,y1,x2,y2,a){const n=11,L=Math.hypot(x2-x1,y2-y1)||1;g.beginPath();g.moveTo(x1,y1);for(let i=1;i<n;i++){const t=i/n,j=(Math.random()-.5)*L*.12*Math.sin(t*3.14);g.lineTo(x1+(x2-x1)*t-(y2-y1)/L*j,y1+(y2-y1)*t+(x2-x1)/L*j)}g.lineTo(x2,y2);g.strokeStyle=`rgba(255,160,30,${a*.45})`;g.lineWidth=6;g.stroke();g.strokeStyle=`rgba(255,240,195,${a})`;g.lineWidth=1.6;g.stroke()}
function frame(now){
 const dt=Math.min((now-last)/1000,.05),k=dt*60,t=now/1000;last=now;
 const sleep=inSite&&now-touched>20000&&now-lastMove>20000;
 if(!inSite){const a=(now-t0)/1000;ts=big();
  if(a<2.2&&!down&&!calm){const p=a/2.2;tx=W/2+Math.sin(p*6.283)*W*.34;ty=H*(.52+.55*(1-p)**2)-Math.sin(p*3.14)*H*.22;ts=big()*(.45+.55*p)}
  else if(!down){tx=W/2+Math.sin(t*.7)*W*.07;ty=H*.52+Math.sin(t*1.6)*12}
 }else if(!held){
  let n=sec;if(scrollY!==lastScroll||now>secAt){secAt=now+500;const mid=$$('main section').find(e=>{const r=e.getBoundingClientRect();return r.top<H*.5&&r.bottom>H*.5});if(mid)n=mid.id}
  if(n!==sec&&!busy){sec=n;step=0;next=Math.max(now+700,opened+1600);rest=0}
  if(calm){tx=W-s*.55;ty=H-s*.55}else if(!busy&&now>next&&now>free){next=Infinity;work()}
  else if(!busy&&rest&&now>rest&&now>free){rest=0;work()}
  if(!calm&&!busy&&now>free&&now>checkAt&&now>rest&&(lastMove>workedAt||now-workedAt>2000)){checkAt=now+300;workedAt=now;work()}
  ts=small()*(tucked?.95:1);
 }
 const dy=scrollY-lastScroll;lastScroll=scrollY;if(dy){lastMove=now;if(inSite&&!held&&!calm){vy-=dy*.03}}
 if(!held){if(now<free){vx*=Math.pow(.97,k);vy*=Math.pow(.97,k);tx=x;ty=y}else{vx=(vx+(tx-x)*.028*k)*Math.pow(.87,k);vy=(vy+(ty-y)*.028*k)*Math.pow(.87,k)}
  x+=vx*k;y+=vy*k;
  if(!away){if(x<s*.3){x=s*.3;vx=Math.abs(vx)*.8;burst(0,y,10)}if(x>W-s*.3&&(!tucked||now<free)){x+=(W-s*.3-x)*(busy?.12:1);vx=-Math.abs(vx)*.4}}
  if(inSite&&!away&&y<s*.4){y=s*.4;vy=Math.abs(vy)*.8}if(inSite&&y>H-s*.35){y=H-s*.35;vy=-Math.abs(vy)*.8}}
 if(prop)prop(now);
 s+=(ts-s)*.07*k;spin*=Math.pow(.9,k);
 const lean=Math.max(-.5,Math.min(.5,vx*.028));rot+=(lean-rot)*.12*k;
 const dn=dance>now,ang=rot+(calm?0:spin+(dn?Math.sin(t*12)*.16:0)+(sleep?.35:0));
 const bob=calm?0:Math.sin(t*(sleep?1.2:2.6))*s*.02-(dn?Math.abs(Math.sin(t*12))*s*.07:0);
 const speed=Math.hypot(vx,vy);
 if(speed>3&&!calm&&(!inSite||now<free))trail.push({x,y:y+s*.3,l:1});if(trail.length>24)trail.shift();
 g.setTransform(D,0,0,D,0,0);g.clearRect(0,0,W,H);g.lineCap=g.lineJoin='round';
 for(let i=1;i<trail.length;i++){const a=trail[i-1],b=trail[i];b.l-=dt*2.4;if(b.l<=0)continue;g.strokeStyle=`rgba(255,185,60,${b.l*.55})`;g.lineWidth=b.l*s*.06;g.beginPath();g.moveTo(a.x,a.y);g.lineTo(b.x,b.y);g.stroke()}
 if(body.naturalWidth&&aura.naturalWidth){const w=s,h=s*1068/1100,stretch=Math.min(.14,speed*.006);
  g.save();g.translate(x,y+bob);g.rotate(ang);g.scale(1-stretch,1+stretch);
  g.globalAlpha=sleep?.25:inSite?.45+Math.sin(t*2)*.05:.75+Math.sin(t*4)*.15;g.drawImage(aura,-w/2,-h/2,w,h);g.globalAlpha=sleep?.75:1;g.drawImage(body,-w/2,-h/2,w,h);g.restore();g.globalAlpha=1;
  const [hx,hy]=heart(),r=s*(.08+.02*Math.pow(Math.max(0,Math.sin(t*(inSite?2.5:5))),6)),q=g.createRadialGradient(hx,hy+bob,0,hx,hy+bob,r);q.addColorStop(0,'rgba(255,240,195,.9)');q.addColorStop(1,'rgba(255,160,30,0)');g.fillStyle=q;g.fillRect(hx-r,hy+bob-r,r*2,r*2);
  if(inSite&&!busy&&!held&&(tricks[sec]||atEnd())){const p=(t%2.2)/2.2;g.strokeStyle=`rgba(255,215,120,${(1-p)*.8})`;g.lineWidth=2;g.beginPath();g.arc(hx,hy+bob,s*(.08+p*.3),0,7);g.stroke()}
  if(!inSite&&down)bolt(hx,hy,down.px,down.py,.9);
  if(zap){bolt(hx,hy,zap.x,zap.y,zap.l*2.2);zap.l-=dt;if(zap.l<=0)zap=null}}
 for(let i=sparks.length-1;i>=0;i--){const p=sparks[i];p.x+=p.vx*k;p.y+=p.vy*k;p.vy+=.05*k;p.l-=dt*1.5;if(p.l<=0){sparks.splice(i,1);continue}g.fillStyle=`rgba(255,${170+p.l*70|0},70,${p.l})`;g.fillRect(p.x,p.y,2.6,2.6)}
 if(opened){const p=(now-opened)/900;if(p<1){const R=p*p*Math.hypot(W,H);intro.style.webkitMaskImage=intro.style.maskImage=`radial-gradient(circle at ${ox}px ${oy}px,transparent ${R}px,#000 ${R+3}px)`;g.strokeStyle=`rgba(255,200,90,${1-p})`;g.lineWidth=5;g.beginPath();g.arc(ox,oy,R,0,7);g.stroke()}}
 // Only touch the button's size and visibility when they change: each change makes the browser redo the page layout.
 pet.style.transform=`translate(${x-s*.3}px,${y-s*.45}px)`;const pw=Math.round(s*.6);if(pw!==petW){petW=pw;pet.style.width=pw+'px';pet.style.height=Math.round(s*.9)+'px'}
 const menu=document.body.classList.contains('menu-open'),hideP=!inSite||menu;if(pet.hidden!==hideP)pet.hidden=hideP;if(c.hidden!==menu)c.hidden=menu;
 // Rest: once he's parked and asleep (or the visitor asked for less motion), stop redrawing until
 // something happens. Saves the phone's battery; any touch, scroll, key or resize wakes him.
 const still=Math.abs(tx-x)+Math.abs(ty-y)<.5&&Math.abs(vx)+Math.abs(vy)<.05&&Math.abs(ts-s)<.5&&Math.abs(spin)<.002;
 // trail[0] never fades (the draw loop only fades the end of each segment), so skip it; and stay awake until he has been drawn.
 const quiet=inSite&&(sleep||calm)&&still&&!busy&&!held&&!down&&!prop&&!zap&&!sparks.length&&!trail.some((p,i)=>i&&p.l>0)&&body.naturalWidth&&aura.naturalWidth&&now-opened>1000&&dance<now;
 raf=quiet?0:requestAnimationFrame(frame)}
let raf=0,petW=0,lastMove=t0;if(calm){x=W-60;y=H-60}
const wake=()=>{if(!raf){last=performance.now();raf=requestAnimationFrame(frame)}};
// click too: a tap's frame can run between pointerdown and click, see nothing new and rest again,
// missing what the click then changes (tap on empty page calls him over, menu open/close hides him).
['pointerdown','pointermove','click','keydown','scroll','resize','focusin','boi:signup','boi:enter'].forEach(ev=>addEventListener(ev,wake,{passive:true,capture:true}));
raf=requestAnimationFrame(frame);
