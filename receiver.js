 'use strict';
const $=id=>document.getElementById(id),video=$('camera'),scan=$('scan'),ctx=scan.getContext('2d',{willReadFrequently:true});
let stream=null,k=null,lastSeq=null,count=0,lastScan=0,times=[],generation=0,tracker={},lastVideoTime=-1,failures=0,lastFrameAt=0,assembly={};
function stop(){generation++;stream?.getTracks().forEach(t=>t.stop());stream=null;k=null;video.srcObject=null;closePairing();$('status').textContent='Camera stopped.'}
$('stop').onclick=stop;
let phone = null, approvedKey = null, nextPairScan = 0;
let pairingMode = false;
const pairingCanvas = document.createElement('canvas');
function closePairing() {
  pairingMode = false;
  $('pairRequest').hidden = true;
  $('cancelPairing').hidden = true;
}
$('cancelPairing').onclick = () => {
  closePairing();
  if (stream) k = approvedKey;
  $('status').textContent = stream && k ? 'Aim at the desktop video grid.'
    : 'Pairing closed. Tap Show pairing QR when you want to connect.';
};
function drawRequest() {
  if (phone) PulsePairing.draw($('pairQr'),PulsePairing.namedRequest(phone,$('phoneName').value));
}
$('phoneName').oninput = drawRequest;
$('showPairing').onclick = async () => {
  stop();
  const token = generation;
  $('showPairing').disabled = true;
  try {
    phone ||= await PulsePairing.createReceiver();
    if (token !== generation) return;
    drawRequest();
    $('phoneLabel').textContent = 'Phone ID ' + phone.label;
    $('pairRequest').hidden = false;
    $('cancelPairing').hidden = false;
    pairingMode = true;
    $('status').textContent = 'Show this QR to the desktop webcam for approval.';
  } catch {
    $('status').textContent = 'Pairing needs a trusted HTTPS page.';
  } finally {
    $('showPairing').disabled = false;
  }
};

async function scanApproval(time, token) {
  if (time < nextPairScan) return;
  nextPairScan = time + 125;
  const text = PulsePairing.scan(video,pairingCanvas);
  if (!text) return;
  try {
    const secret = await PulsePairing.unwrap(phone,text);
    if (!secret || token !== generation || !pairingMode) return;
    const key = await PulseCodec.grid.key(secret);
    if (token !== generation || !pairingMode) return;
    approvedKey = k = key;
    closePairing();
    $('status').textContent = 'Approved. Aim at the desktop video grid.';
  } catch {
    if (token === generation && pairingMode) $('status').textContent = 'Waiting for this phone’s approval. Keep aiming at the desktop grid.';
  }
}
const cameraChoice=$('cameraChoice');

async function showUltrawideOption(token) {
  try {
    const devices=await navigator.mediaDevices.enumerateDevices();
    if (token!==generation) return;
    const ultrawide=devices.find(device => device.kind==='videoinput' && device.deviceId &&
      /ultra[\s-]*wide|(?:^|\s)0[.,]5\s*[×x]/i.test(device.label));
    const option=cameraChoice.options[1];
    if (ultrawide && !option) cameraChoice.add(new Option('0.5× ultrawide',ultrawide.deviceId));
    if (!ultrawide && option) cameraChoice.remove(1);
  } catch {}
}

cameraChoice.onchange=() => {
  if (stream) {
    stop();
    $('start').click();
  }
};

async function startCamera() {
  if (stream || $('start').disabled) return;
  const token = ++generation;
  $('start').disabled = true;
  $('pairRequest').hidden = true;
  $('status').textContent = 'Opening rear camera...';
  try {
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      throw Error('Open the HTTPS receiver in Safari and allow camera access.');
    }
    nextPairScan = 0;
    const constraints = {width:{ideal:1280},height:{ideal:720},frameRate:{ideal:60}};
    const rear = {facingMode:{ideal:'environment'}};
    const options = cameraChoice.value ? {deviceId:{exact:cameraChoice.value}} : rear;
    let incoming;
    try {
      incoming = await navigator.mediaDevices.getUserMedia({video:{...constraints,...options},audio:false});
    } catch (error) {
      if (token !== generation) return;
      if (!cameraChoice.value && !['NotFoundError','OverconstrainedError'].includes(error.name)) throw error;
      cameraChoice.value = '';
      incoming = await navigator.mediaDevices.getUserMedia({video:rear,audio:false});
    }
    if (token !== generation) {
      incoming.getTracks().forEach(track => track.stop());
      return;
    }
    stream = incoming;
    k = pairingMode ? null : approvedKey;
    video.srcObject = incoming;
    await video.play();
    if (token !== generation) return;
    incoming.getVideoTracks()[0]?.addEventListener('ended', () => {
      if (stream !== incoming) return;
      stop();
      $('status').textContent = 'Camera disconnected. Tap Start camera to try again.';
    });
    showUltrawideOption(token);
    assembly = {};
    tracker = {};
    times = [];
    count = failures = 0;
    lastSeq = null;
    lastVideoTime = -1;
    lastFrameAt = performance.now();
    $('status').textContent = k ? 'Find all four colored corners of the encrypted grid.'
      : pairingMode ? 'After the desktop allows this phone, point the camera at the main grid.' : 'Camera is on. Tap Show pairing QR to pair this phone.';
  } catch (error) {
    if (token !== generation) return;
    stop();
    $('status').textContent = PulsePairing.cameraError(error);
  } finally {
    $('start').disabled = false;
  }
}
$('start').onclick = startCamera;
$('showPairing').click();
async function tick(t){try{if(stream&&video.readyState>=2&&video.currentTime!==lastVideoTime){lastScan=t;lastVideoTime=video.currentTime;const token=generation;if(!k){if(phone&&pairingMode)await scanApproval(t,token);return}const began=performance.now(),scale=Math.min(1,1280/video.videoWidth),w=Math.round(video.videoWidth*scale),h=Math.round(video.videoHeight*scale);if(scan.width!==w||scan.height!==h){scan.width=w;scan.height=h}ctx.drawImage(video,0,0,w,h);const {result,frame:f}=await PulseCodec.grid.readAlignedFrame(ctx.getImageData(0,0,w,h),k,assembly,tracker);if(token!==generation)return;if(!f){$('status').textContent='Image parts: '+assembly.received+'/'+assembly.total+' parts received';return}if(token!==generation)return;failures=0;$('status').textContent='Private link verified';if(f.seq!==lastSeq){lastSeq=f.seq;lastFrameAt=performance.now();count++;times.push(t);times=times.filter(v=>v>=t-3000);$('output').width=f.w;$('output').height=f.h;$('output').getContext('2d').putImageData(new ImageData(f.data,f.w,f.h),0,0);const fps=times.length>1?(times.length-1)*1000/(t-times[0]):0;$('stats').textContent=`Frame ${f.seq} | ${count} received | ${fps.toFixed(1)} fps | ${(performance.now()-began).toFixed(0)} ms decode | ${result.corrected} corrected cells | ${f.w}x${f.h} ${f.mode?"color":"mono"}`}}}catch(e){if(stream&&k){failures++;if(failures%4===0)tracker={};const gap=(performance.now()-lastFrameAt)/1000;$('status').textContent=gap>1?'Holding last frame ('+gap.toFixed(1)+' s) - '+e.message:'Reading next frame'}}finally{requestAnimationFrame(tick)}}window.addEventListener('pagehide',stop);requestAnimationFrame(tick);
