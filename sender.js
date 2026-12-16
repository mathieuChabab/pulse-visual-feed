 'use strict';
const $=id=>document.getElementById(id),small=document.createElement('canvas'),ctx=small.getContext('2d',{willReadFrequently:true}),display=$('qr').getContext('2d');
small.width=64;small.height=48;
let encrypting=false,keyPromise=null,nextSend=0,sentTimes=[];
let stream=null,seq=0,running=true,last=0,origin=performance.now();
function stop(){stream?.getTracks().forEach(t=>t.stop());stream=null;$('video').srcObject=null}
$('camera').onclick=async()=>{try{if(!navigator.mediaDevices)throw Error('Open the localhost sender address');const incoming=await navigator.mediaDevices.getUserMedia({video:true,audio:false});stop();$('video').srcObject=incoming;await $('video').play();stream=incoming}catch(e){$('status').textContent=e.message}};
$('test').onclick=()=>{stop();$('scene').value='timer';updateSceneHelp()};
$('scene').onchange=()=>{stop();updateSceneHelp()};
function updateSceneHelp(){$('sceneHelp').textContent=$('scene').value==='timer'?'Timer: minutes:seconds.tenths above the frame number. Photograph both screens together to compare delay.':'The live animation is sent as encrypted pixel-grid frames. Choose another scene here, even in full screen.'}
$('pause').onclick=()=>{running=!running;$('pause').textContent=running?'Pause':'Resume'};$('full').onclick=()=>{$('transmitter').requestFullscreen().catch(e=>$('status').textContent=e.message)};
// A pixel font keeps the timer legible after 64 x 48 monochrome sampling.
const glyphs={'0':['111','101','101','101','111'],'1':['010','110','010','010','111'],'2':['111','001','111','100','111'],'3':['111','001','111','001','111'],'4':['101','101','111','001','001'],'5':['111','100','111','001','111'],'6':['111','100','111','101','111'],'7':['111','001','010','010','010'],'8':['111','101','111','101','111'],'9':['111','101','111','001','111'],':':['000','010','000','010','000'],'.':['000','000','000','000','010']};
function text(value,x,y){ctx.fillStyle='white';for(const ch of value){const rows=glyphs[ch];rows.forEach((row,dy)=>{for(let dx=0;dx<3;dx++)if(row[dx]==='1')ctx.fillRect(x+dx*2,y+dy*2,2,2)});x+=8}}
function animation(mode,t){
const u=t/1000;ctx.fillStyle='black';ctx.fillRect(0,0,64,48);ctx.fillStyle='white';
// Render directly on the 64 x 48 grid so every scene survives monochrome encoding.
for(let y=0;y<48;y++)for(let x=0;x<64;x++){if(mode==='gradient'){ctx.fillStyle=`rgb(${Math.round(x*255/63)},${Math.round(y*255/47)},${Math.round((Math.sin(u+x*.08)+1)*127.5)})`;ctx.fillRect(x,y,1,1);continue}let lit=false;
 if(mode==='ball'){const bx=32+Math.sin(u*1.8)*23,by=24+Math.cos(u*1.4)*15;lit=(x-bx)**2+(y-by)**2<49||(x>=Math.round(28+Math.cos(u)*22)&&x<Math.round(28+Math.cos(u)*22)+6&&y>=Math.round(20+Math.sin(u*1.3)*15)&&y<Math.round(20+Math.sin(u*1.3)*15)+6)}
 else if(mode==='orbit'){const dx=x-32,dy=y-24,r=Math.hypot(dx,dy);lit=Math.abs(r-16)<.65||dx*dx+dy*dy<9;for(let k=0;k<3;k++){const angle=u*1.5+k*Math.PI*2/3;lit=lit||(x-32-Math.cos(angle)*16)**2+(y-24-Math.sin(angle)*16)**2<12}}
 else if(mode==='waves'){lit=Math.abs(y-(15+Math.sin(x*.18-u*2.3)*9))<1.5||Math.abs(y-(33+Math.sin(x*.14+u*1.7)*7))<1.2}
 else if(mode==='rain'){for(let col=0;col<10;col++){const px=col*6+2,py=((u*(12+col%4*4)+col*17)%60)-8;lit=lit||(Math.abs(x-px)<1.2&&y>=py-5&&y<=py)}}
 else if(mode==='checker'){lit=(Math.floor((x+u*12)/8)+Math.floor((y+u*6)/8))%2===0}
 if(lit){ctx.fillStyle=$('colorMode')?.value==='color'?['#00ffff','#ff00ff','#ffff00','#00ff00'][Math.floor(y/12)%4]:'white';ctx.fillRect(x,y,1,1)}}
}
function source(t){if(stream)ctx.drawImage($('video'),0,0,64,48);else if(($('scene')?.value||'timer')!=='timer')animation($('scene').value,Math.max(0,t-origin));else{const elapsed=Math.floor(Math.max(0,t-origin)/100),minutes=String(Math.floor(elapsed/600)%100).padStart(2,'0'),seconds=String(Math.floor(elapsed/10)%60).padStart(2,'0');ctx.fillStyle='black';ctx.fillRect(0,0,64,48);text(minutes+':'+seconds+'.'+elapsed%10,5,7);text(String(seq).padStart(5,'0').slice(-5),13,29)}const preview=$('preview');if(preview.width!==64||preview.height!==48){preview.width=64;preview.height=48}preview.getContext('2d').drawImage(small,0,0)}

async function transmit(){if(encrypting)return;encrypting=true;try{const rgba=ctx.getImageData(0,0,64,48).data.slice(),frameSeq=seq,promise=keyPromise,k=await promise,color=$('colorMode')?.value==='rgb'?'rgb':$('colorMode')?.value==='color',packet=await PulseCodec.grid.encrypt(rgba,frameSeq,k,color);if(promise!==keyPromise)return;PulseCodec.grid.draw(display,packet);const sent=PulseCodec.grid.preview(rgba,frameSeq,color),sentCanvas=$('sentPreview');if(sentCanvas.width!==sent.w||sentCanvas.height!==sent.h){sentCanvas.width=sent.w;sentCanvas.height=sent.h}sentCanvas.getContext('2d').putImageData(new ImageData(sent.data,sent.w,sent.h),0,0);const now=performance.now();sentTimes.push(now);sentTimes=sentTimes.filter(t=>t>=now-3000);const actual=sentTimes.length>1?(sentTimes.length-1)*1000/Math.max(1,now-sentTimes[0]):0,target=Number($('rate').value)?$('rate').value+' fps target':'Max display rate';$('sentRate').textContent=target;$('status').textContent=`Grid frame ${frameSeq} | ${target} | ${sentTimes.length>1&&now-sentTimes[0]>=500?actual.toFixed(1):"measuring"} actual send fps | ${sent.w}x${sent.h} ${color==='rgb'?"full RGB":color?"8 colors":"mono"} | ${sent.bytes} image bytes | developer mode`;}catch(e){$('status').textContent=e.message}finally{encrypting=false}}
keyPromise=PulseCodec.grid.key(PulseCodec.grid.DEV_KEY);
$('rate').onchange=()=>{nextSend=0;sentTimes=[]};
function tick(t){try{const rate=Number($('rate').value),period=rate>0?1000/rate:0,due=running&&!encrypting&&t+.01>=nextSend;if(due)seq++;source(t);if(due){nextSend=period?(nextSend===0?t+period:Math.max(nextSend+period,t)):t;transmit()}}catch(e){$('status').textContent='Rendering error: '+e.message}finally{requestAnimationFrame(tick)}}window.addEventListener('pagehide',stop);requestAnimationFrame(tick);
