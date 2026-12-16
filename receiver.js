'use strict';
const $ = id => document.getElementById(id);
const video = $('camera'), scan = $('scan'), output = $('output');
const ctx = scan.getContext('2d',{willReadFrequently:true}), display = output.getContext('2d');
const grid = PulseCodec.grid;
const videoCallbacks = typeof video.requestVideoFrameCallback === 'function';
let session = null;

function stop() {
  const previous = session;
  session = null;
  if (previous?.callback != null) {
    if (videoCallbacks) video.cancelVideoFrameCallback(previous.callback);
    else cancelAnimationFrame(previous.callback);
  }
  previous?.stream?.getTracks().forEach(track => track.stop());
  video.srcObject = null;
  $('status').textContent = 'Camera stopped.';
}

$('stop').onclick = stop;
$('start').onclick = async () => {
  if (session) return;
  const current = {tracker:{}, assembly:{}, times:[], count:0, failures:0, lastMediaTime:-1};
  session = current;
  try {
    if (!window.isSecureContext || !navigator.mediaDevices) {
      throw Error('Camera needs trusted HTTPS. Follow Setup help first.');
    }
    current.key = await grid.key(grid.DEV_KEY);
    if (session !== current) return;
    const stream = await navigator.mediaDevices.getUserMedia({
      video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720},frameRate:{ideal:60}},
      audio:false
    });
    if (session !== current) {
      stream.getTracks().forEach(track => track.stop());
      return;
    }
    current.stream = stream;
    video.srcObject = stream;
    await video.play();
    if (session !== current) return;
    current.started = current.lastFrameAt = performance.now();
    $('stats').textContent = 'Waiting for the first image';
    $('status').textContent = 'Fit all four corner squares in the camera view.';
    schedule(current);
  } catch (error) {
    if (session === current) {
      stop();
      $('status').textContent = error.message;
    }
  }
};

function schedule(current) {
  if (session !== current) return;
  const next = (now, metadata) => {
    current.callback = null;
    receive(current, metadata?.mediaTime ?? video.currentTime);
  };
  current.callback = videoCallbacks ? video.requestVideoFrameCallback(next) : requestAnimationFrame(next);
}

const fpsWindow = 2500;
function report(current, now) {
  if (now - (current.lastStats ?? -Infinity) < 250) return;
  current.lastStats = now;
  current.times = current.times.filter(t => t > now - fpsWindow);
  const elapsed = Math.min(fpsWindow, now - current.started);
  const fps = elapsed >= 500 ? (current.times.length * 1000 / elapsed).toFixed(1) : '…';
  const details = current.dimensions ? ` | ${current.dimensions} | ${current.decodeMs} ms decode` : '';
  $('stats').textContent = `${fps} received fps | ${current.count} images${details}`;
}

async function receive(current, mediaTime) {
  try {
    if (session !== current || video.readyState < 2 || !video.videoWidth || mediaTime === current.lastMediaTime) return;
    current.lastMediaTime = mediaTime;
    const began = performance.now();
    const scale = Math.min(1,1280/video.videoWidth);
    const w = Math.round(video.videoWidth*scale), h = Math.round(video.videoHeight*scale);
    if (scan.width !== w || scan.height !== h) {
      scan.width = w;
      scan.height = h;
      current.tracker = {};
    }
    ctx.drawImage(video,0,0,w,h);
    const {frame} = await grid.readCameraFrame(ctx.getImageData(0,0,w,h),current.key,current.assembly,current.tracker);
    if (session !== current) return;
    current.failures = 0;
    if (!frame) {
      $('status').textContent = `Image parts: ${current.assembly.received}/${current.assembly.total} received`;
      return;
    }
    if (frame.seq === current.lastSeq) return;
    const now = performance.now();
    current.lastSeq = frame.seq;
    current.lastFrameAt = now;
    current.count++;
    current.times.push(now);
    current.dimensions = `${frame.w}×${frame.h}`;
    current.decodeMs = Math.round(now - began);
    if (output.width !== frame.w) output.width = frame.w;
    if (output.height !== frame.h) output.height = frame.h;
    display.putImageData(new ImageData(frame.data,frame.w,frame.h),0,0);
    if ($('status').textContent !== 'Developer link verified') $('status').textContent = 'Developer link verified';
  } catch (error) {
    if (session === current) {
      current.failures++;
      if (current.failures % 4 === 0) delete current.tracker.corners;
      const gap = (performance.now() - current.lastFrameAt) / 1000;
      if (gap > 1) $('status').textContent = `Holding last image (${gap.toFixed(1)} s). ${error.message}`;
    }
  } finally {
    if (session === current) {
      if (current.lastMediaTime >= 0) report(current,performance.now());
      schedule(current);
    }
  }
}

window.addEventListener('pagehide',stop);
