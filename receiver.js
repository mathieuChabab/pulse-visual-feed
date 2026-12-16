(() => {
'use strict';
const loopback = document.body?.dataset.loopback === 'true';
if (!loopback && document.body?.classList.contains('sender-page')) return;
const prefixed = ['camera','cameraChoice','start','stop','status'];
const $=id=>document.getElementById(loopback && prefixed.includes(id) ? 'scan-'+id : id),video=$('camera'),scan=$('scan'),ctx=scan.getContext('2d',{willReadFrequently:true});
let stream=null,k=null,lastSeq=null,count=0,lastScan=0,times=[],generation=0,tracker={},lastVideoTime=-1,failures=0,lastFrameAt=0,assembly={};
function stop(){generation++;stream?.getTracks().forEach(t=>t.stop());stream=null;video.srcObject=null;$('status').textContent='Camera stopped.'}
$('stop').onclick=stop;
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

$('start').onclick=async()=>{if(stream)return;const token=++generation;try{k=await PulseCodec.grid.key(PulseCodec.grid.DEV_KEY);if(token!==generation)return;if(!window.isSecureContext||!navigator.mediaDevices)throw Error('Camera needs trusted HTTPS. Follow Setup help first.');const constraints={width:{ideal:1280},height:{ideal:720},frameRate:{ideal:60}};
let incoming;
try {
  incoming=await navigator.mediaDevices.getUserMedia({video:{...constraints,...(cameraChoice.value?{deviceId:{exact:cameraChoice.value}}:{facingMode:loopback ? {exact:'environment'} : {ideal:'environment'}})},audio:false});
} catch (error) {
  if (!cameraChoice.value || token!==generation) throw error;
  cameraChoice.value='';
  incoming=await navigator.mediaDevices.getUserMedia({video:{...constraints,facingMode:loopback ? {exact:'environment'} : {ideal:'environment'}},audio:false});
}if(token!==generation){incoming.getTracks().forEach(t=>t.stop());return}assembly={};stream=incoming;video.srcObject=stream;await video.play();if(token!==generation)return;showUltrawideOption(token);count=0;lastSeq=null;times=[];tracker={};lastVideoTime=-1;failures=0;lastFrameAt=performance.now();$('status').textContent='Find all four colored corners of the encrypted grid.'}catch(e){if(token===generation){stop();$('status').textContent=e.message}}};
async function tick(t){try{if(stream&&video.readyState>=2&&video.currentTime!==lastVideoTime){lastScan=t;lastVideoTime=video.currentTime;const token=generation,began=performance.now(),scale=Math.min(1,1280/video.videoWidth),w=Math.round(video.videoWidth*scale),h=Math.round(video.videoHeight*scale);if(scan.width!==w||scan.height!==h){scan.width=w;scan.height=h}ctx.drawImage(video,0,0,w,h);const {result,frame:f}=await PulseCodec.grid.readAlignedFrame(ctx.getImageData(0,0,w,h),k,assembly,tracker);if(token!==generation)return;if(!f){$('status').textContent='Image parts: '+assembly.received+'/'+assembly.total+' parts received';return}if(token!==generation)return;failures=0;$('status').textContent='Developer link verified';if(f.seq!==lastSeq){lastSeq=f.seq;lastFrameAt=performance.now();count++;times.push(t);times=times.filter(v=>v>=t-3000);$('output').width=f.w;$('output').height=f.h;$('output').getContext('2d').putImageData(new ImageData(f.data,f.w,f.h),0,0);const fps=times.length>1?(times.length-1)*1000/(t-times[0]):0;$('stats').textContent=`Frame ${f.seq} | ${count} received | ${fps.toFixed(1)} fps | ${(performance.now()-began).toFixed(0)} ms decode | ${result.corrected} corrected cells | ${f.w}x${f.h} ${f.mode?"color":"mono"}`}}}catch(e){if(stream){failures++;if(failures%4===0)tracker={};const gap=(performance.now()-lastFrameAt)/1000;$('status').textContent=gap>1?'Holding last frame ('+gap.toFixed(1)+' s) - '+e.message:'Reading next frame'}}finally{requestAnimationFrame(tick)}}window.addEventListener('pagehide',stop);requestAnimationFrame(tick);
})();
