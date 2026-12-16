 'use strict';
const $=id=>document.getElementById(id),small=document.createElement('canvas'),ctx=small.getContext('2d',{willReadFrequently:true}),display=$('qr').getContext('2d');
small.width=64;small.height=48;
let encrypting=false,keyPromise=null,nextSend=0,sentTimes=[],packetQueue=[],queuedImage=null,queuedTotal=0,sourceRevision=0;
let stream=null,seq=0,running=true,last=0,origin=performance.now();
const loopback = document.body?.dataset.loopback === 'true';
let frozenSource=false,frozenGridReady=false,cameraRevision=0;
let refreshCameraViews=()=>{};

function resetTransfer(){packetQueue=[];frozenGridReady=false;sourceRevision++}
function stop(hold=false) {
  cameraRevision++;
  frozenSource=hold === true;
  resetTransfer();
  stream?.getTracks().forEach(track=>track.stop());
  stream=null;
  $('video').srcObject=null;
  $('camera').textContent='Use camera';
  $('sourceKind').textContent=frozenSource?'Captured front image':'Test scene';
  refreshCameraViews();
}

async function startCamera() {
  const button=$('camera');
  if (button.disabled) return false;
  const revision=++cameraRevision;
  let incoming;
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw Error('Open the sender on trusted HTTPS on your phone, or localhost on the desktop');
    button.disabled=true;
    button.textContent='Opening camera...';
    const video={width:{ideal:640},height:{ideal:480},frameRate:{ideal:30}};
    if (loopback) video.facingMode={exact:'user'};
    incoming=await navigator.mediaDevices.getUserMedia({video,audio:false});
    if (revision!==cameraRevision) {
      incoming.getTracks().forEach(track=>track.stop());
      return false;
    }
    $('video').srcObject=incoming;
    await $('video').play();
    if (revision!==cameraRevision) {
      incoming.getTracks().forEach(track=>track.stop());
      return false;
    }
    stream=incoming;
    frozenSource=false;
    resetTransfer();
    button.textContent='Stop camera';
    $('sourceKind').textContent=loopback?'Front camera':'Webcam';
    $('sceneHelp').textContent='The transmitted preview shows the detail encoded by the grid.';
    refreshCameraViews();
    return true;
  } catch(error) {
    incoming?.getTracks().forEach(track=>track.stop());
    if (revision===cameraRevision) {
      stop();
      $('sceneHelp').textContent='Camera: '+error.message;
    }
    return false;
  } finally {
    button.disabled=false;
  }
}

$('camera').onclick=async()=>{
  if (stream) { stop(); return; }
  await startCamera();
};

function setupLoopback() {
  $('sceneHelp').textContent='The rear camera reads the grid on your mirrored TV.';
  const rear=$('scan-camera');
  const notice=$('dualStatus');
  const actions=['startBoth','frontOnly','rearOnly','captureThenScan','stopBoth'].map($);
  const frontTrack=()=>stream?.getVideoTracks()[0];
  const rearTrack=()=>rear.srcObject?.getVideoTracks()[0];
  const active=track=>track?.readyState==='live'&&!track.muted;
  const watched=new WeakSet();
  let dualRequested=false;

  function trackLabel(track) {
    if (!track) return 'Off';
    if (track.readyState==='ended') return 'Interrupted';
    return track.muted ? 'Paused' : 'Live';
  }

  function describeCameras() {
    const front=active(frontTrack()), back=active(rearTrack());
    $('front-view').dataset.state=front ? 'live' : frozenSource || frontTrack() ? 'held' : 'off';
    $('front-camera-state').textContent=frozenSource ? 'Still image' : trackLabel(frontTrack());
    $('rear-camera-state').textContent=trackLabel(rearTrack());
    if (!dualRequested) return;
    if (front&&back) notice.textContent='Both cameras are active. Aim the rear camera at the mirrored grid.';
    else if (back) notice.textContent='The browser interrupted the front camera. Use Capture then scan to test with a still image.';
    else if (front) notice.textContent='The rear camera could not stay active. '+$('scan-status').textContent;
    else notice.textContent='Both camera streams are unavailable. Check camera permission and try again.';
  }

  function watchCameras() {
    for (const track of [frontTrack(),rearTrack()]) {
      if (!track || watched.has(track)) continue;
      watched.add(track);
      for (const event of ['mute','unmute','ended']) track.addEventListener(event,describeCameras);
    }
  }

  refreshCameraViews=()=>{
    watchCameras();
    describeCameras();
  };
  for (const video of [$('video'),rear]) {
    for (const event of ['playing','emptied']) video.addEventListener(event,refreshCameraViews);
  }

  async function run(action) {
    actions.forEach(button=>{button.disabled=true});
    try { await action(); }
    catch (error) { notice.textContent=error.message; }
    finally { refreshCameraViews(); actions.forEach(button=>{button.disabled=false}); }
  }

  $('startBoth').onclick=()=>run(async()=>{
    dualRequested=false;
    $('scan-stop').onclick();
    stop();
    notice.textContent='Opening the front and rear cameras…';
    if (!await startCamera()) { notice.textContent=$('sceneHelp').textContent; return; }
    await $('scan-start').onclick();
    dualRequested=true;
    watchCameras();
    describeCameras();
  });

  $('frontOnly').onclick=()=>run(async()=>{
    dualRequested=false;
    $('scan-stop').onclick();
    stop();
    notice.textContent=await startCamera() ? 'Front camera is live. Rear camera is off.' : $('sceneHelp').textContent;
  });

  $('rearOnly').onclick=()=>run(async()=>{
    dualRequested=false;
    const video=$('video');
    const canHold=frozenSource || (active(frontTrack()) && video.readyState>=2 && video.videoWidth>0);
    if (canHold && !frozenSource) source(performance.now());
    stop(canHold);
    await $('scan-start').onclick();
    notice.textContent=active(rearTrack()) ? 'Rear camera is live. Aim it at the grid on the TV.' : $('scan-status').textContent;
  });

  $('captureThenScan').onclick=()=>run(async()=>{
    dualRequested=false;
    $('scan-stop').onclick();
    if (!active(frontTrack())) {
      stop();
      if (!await startCamera()) { notice.textContent=$('sceneHelp').textContent; return; }
    }
    const video=$('video');
    if (video.readyState<2 || !video.videoWidth) {
      notice.textContent='The front camera is warming up. Tap Capture then scan again when the preview appears.';
      return;
    }
    source(performance.now());
    stop(true);
    await $('scan-start').onclick();
    notice.textContent=active(rearTrack())
      ? 'Front image held. Aim the rear camera at the TV grid to decode it.'
      : 'Front image held. '+$('scan-status').textContent;
  });

  $('stopBoth').onclick=()=>{
    dualRequested=false;
    $('scan-stop').onclick();
    stop();
    notice.textContent='Both cameras stopped.';
    refreshCameraViews();
  };
}

if(loopback)setupLoopback();

$('test').onclick=()=>{stop();$('scene').value='timer';updateSceneHelp()};
$('scene').onchange=()=>{stop();updateSceneHelp()};$('colorMode').onchange=resetTransfer;
function updateSceneHelp(){$('sceneHelp').textContent=$('scene').value==='timer'?'Timer: minutes:seconds.tenths above the frame number. Photograph both screens together to compare delay.':'The live animation is sent as encrypted pixel-grid frames. Choose another scene from the controls below.'}
$('pause').onclick=()=>{running=!running;$('pause').textContent=running?'Pause':'Resume'};
const stage = $('transmitter');
const root = document.documentElement;
function exitFullScreen() {
  if (document.fullscreenElement === stage) {
    document.exitFullscreen().catch(error => { $('status').textContent = error.message; });
  } else {
    root.classList.remove('sender-focus');
  }
}
$('full').onclick=async()=>{
  if (stage.requestFullscreen) {
    try { await stage.requestFullscreen(); return; } catch {}
  }
  // iPhone Safari may restrict element fullscreen. Keep both views together in-page.
  root.classList.add('sender-focus');
};
const exitButton = $('exitFull');
if (exitButton) exitButton.onclick=exitFullScreen;
window.addEventListener('keydown',event=>{
  if (event.key==='Escape' && root?.classList.contains('sender-focus')) exitFullScreen();
});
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
function source(t){
  const video = $('video');
  const track=loopback ? stream?.getVideoTracks()[0] : null;
  if (frozenSource || (track && (track.muted || track.readyState==='ended'))) return;
  const webcam = stream && video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0;
  const square = webcam && ['square','fineColor','squareRGB','paletteRGB','detailPalette'].includes($('colorMode').value);
  const detail = square && $('colorMode').value === 'detailPalette';
  const width = detail ? 52 : square ? 48 : 64;
  const height = detail ? 52 : 48;
  if (small.height !== height) small.height = height;
  if (small.width !== width) small.width = width;
  if (square) {
    const side = Math.min(video.videoWidth, video.videoHeight);
    ctx.drawImage(video, (video.videoWidth - side) / 2, (video.videoHeight - side) / 2, side, side, 0, 0, width, height);
  } else if(webcam)ctx.drawImage(video,0,0,64,48);else if(($('scene')?.value||'timer')!=='timer')animation($('scene').value,Math.max(0,t-origin));else{const elapsed=Math.floor(Math.max(0,t-origin)/100),minutes=String(Math.floor(elapsed/600)%100).padStart(2,'0'),seconds=String(Math.floor(elapsed/10)%60).padStart(2,'0');ctx.fillStyle='black';ctx.fillRect(0,0,64,48);text(minutes+':'+seconds+'.'+elapsed%10,5,7);text(String(seq).padStart(5,'0').slice(-5),13,29)}const preview=$('preview');if(preview.width!==width)preview.width=width;if(preview.height!==height)preview.height=height;if(preview.style)preview.style.aspectRatio=width+" / "+height;preview.getContext('2d').drawImage(small,0,0)}

async function transmit() {
  if (encrypting) return;
  encrypting = true;
  const revision = sourceRevision;
  try {
    const mode = $('colorMode').value;
    if (!packetQueue.length) {
      const sourceWidth = small.width;
      const rgba = ctx.getImageData(0,0,sourceWidth,small.height).data;
      const frameSeq = seq, key = await keyPromise;
      let packets, image;
      if (mode === 'paletteRGB' || mode === 'detailPalette') {
        ({packets,image} = await PulseCodec.grid.paletteRGBFrame(rgba,frameSeq,key,sourceWidth,mode === 'detailPalette' ? 52 : 48));
      } else if (mode === 'squareRGB') {
        ({packets,image} = await PulseCodec.grid.squareRGBFrame(rgba,frameSeq,key,sourceWidth));
      } else if (mode === 'paired' || mode === 'gray4' || mode === 'square' || mode === 'fineColor') {
        ({packets,image} = await PulseCodec.grid.pairedFrame(rgba,frameSeq,key,mode === 'square' || mode === 'fineColor',sourceWidth,mode === 'fineColor'));
        if (mode !== 'paired') packets = [packets];
      } else if (mode === 'rgb') {
        packets = await PulseCodec.grid.packets(rgba,frameSeq,key,'rgb');
        image = {seq:frameSeq,w:64,h:48,data:rgba};
      } else {
        const color = ['fast','detail','vivid','light'].includes(mode) ? mode : mode === 'color';
        const frame = await PulseCodec.grid.singleFrame(rgba,frameSeq,key,color);
        packets = [frame.packet];
        image = frame.image;
      }
      if (revision !== sourceRevision) return;
      packetQueue = packets;
      queuedTotal = packets.length;
      queuedImage = image;
    }
    const part = queuedTotal - packetQueue.length + 1;
    PulseCodec.grid.draw(display,packetQueue.shift());
    if (frozenSource && queuedTotal===1) frozenGridReady=true;

    const sent = queuedImage;
    if (part === 1) {
      const canvas = $('sentPreview');
      if (canvas.width !== sent.w || canvas.height !== sent.h) {
        canvas.width = sent.w;
        canvas.height = sent.h;
      }
      if (canvas.style) canvas.style.aspectRatio = sent.w + ' / ' + sent.h;
      canvas.getContext('2d').putImageData(new ImageData(sent.data,sent.w,sent.h),0,0);
    }
    const now = performance.now();
    sentTimes.push(now);
    sentTimes = sentTimes.filter(t => t >= now - 3000);
    const span = now - sentTimes[0];
    const fps = span >= 500 ? ((sentTimes.length - 1) * 1000 / span).toFixed(1) : 'measuring';
    const target = Number($('rate').value) ? $('rate').value + ' fps target' : 'Max display rate';
    const label = {detailPalette:'detail RGB palette',paletteRGB:'square RGB palette',squareRGB:'square full RGB',fineColor:'richer square color',square:'square color',gray4:'four-level color',paired:'two-grid color',light:'light color',vivid:'balanced color',detail:'detail color',fast:'fast color',rgb:'full RGB',color:'8 colors',mono:'mono'}[mode];
    const parts = queuedTotal > 1 ? ` | part ${part}/${queuedTotal}` : '';
    $('sentRate').textContent = target;
    $('status').textContent = frozenGridReady
      ? `Held image | ${sent.w}×${sent.h} ${label}`
      : `Frame ${sent.seq} | ${fps} actual grid fps | ${sent.w}×${sent.h} ${label}${parts}`;
  } catch(e) {
    $('status').textContent = e.message;
  } finally {
    encrypting = false;
  }
}
keyPromise=PulseCodec.grid.key(PulseCodec.grid.DEV_KEY);
$('rate').onchange=()=>{nextSend=0;sentTimes=[]};
function tick(t){try{const rate=Number($('rate').value),period=rate>0?1000/rate:0,due=running&&!encrypting&&!frozenGridReady&&t+.01>=nextSend;if(due)seq++;source(t);if(due){nextSend=period?(nextSend===0?t+period:Math.max(nextSend+period,t)):t;transmit()}}catch(e){$('status').textContent='Rendering error: '+e.message}finally{requestAnimationFrame(tick)}}window.addEventListener('pagehide',stop);requestAnimationFrame(tick);
if (!loopback) window.addEventListener('load',()=>{$('camera').onclick()});
