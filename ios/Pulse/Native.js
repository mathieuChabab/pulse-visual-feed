'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const grid = PulseCodec.grid;
  const bridge = window.pulseNative;
  const status = $('status'), stats = $('stats'), start = $('start'), stop = $('stop');
  const front = $('front'), rear = $('rear'), output = $('output'), symbol = $('qr');
  const frontContext = front.getContext('2d',{willReadFrequently:true});
  const rearContext = rear.getContext('2d',{willReadFrequently:true});
  const outputContext = output.getContext('2d'), symbolContext = symbol.getContext('2d');
  let generation = 0, sequence = 0, running = false, busy = false, frontDirty = false;
  let key, tracker = {}, assembly = {}, nextSend = 0, lastPoll = 0, frontAt = 0, rearAt = 0;
  let lastSequence = null, arrivals = [], lastDecodeAt = 0;

  function clear(canvas) {
    canvas.getContext('2d').clearRect(0,0,canvas.width,canvas.height);
  }

  function buttons(active) {
    start.disabled = active;
    stop.disabled = !active;
  }

  function imageFromJPEG(encoded) {
    if (!encoded) return Promise.resolve(null);
    const image = new Image();
    image.src = 'data:image/jpeg;base64,' + encoded;
    return image.decode().then(() => image);
  }

  start.onclick = async () => {
    const token = ++generation;
    buttons(true);
    stop.disabled = true;
    status.textContent = 'Opening front and rear cameras…';
    try {
      key = await grid.key(grid.DEV_KEY);
      await bridge.post('start');
      if (token !== generation) return;
      tracker = {};
      assembly = {};
      lastSequence = null;
      arrivals = [];
      frontDirty = false;
      nextSend = 0;
      frontAt = rearAt = lastDecodeAt = performance.now();
      running = true;
      stop.disabled = false;
      status.textContent = 'Point the rear camera at the TV grid.';
    } catch (error) {
      if (token !== generation) return;
      buttons(false);
      status.textContent = String(error.message ?? error);
    }
  };

  stop.onclick = async () => {
    const token = ++generation;
    running = false;
    stop.disabled = true;
    try {
      await bridge.post('stop');
    } finally {
      if (token === generation) {
        for (const canvas of [front,rear,output,symbol]) clear(canvas);
        buttons(false);
        status.textContent = 'Cameras stopped.';
        stats.textContent = 'No frames received';
      }
    }
  };

  function paint(canvas, context, image, square=false) {
    const side = Math.min(image.naturalWidth,image.naturalHeight);
    const w = square ? 52 : image.naturalWidth, h = square ? 52 : image.naturalHeight;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    if (square) {
      context.drawImage(image,(image.naturalWidth-side)/2,(image.naturalHeight-side)/2,side,side,0,0,w,h);
    } else {
      context.drawImage(image,0,0);
    }
  }

  async function receive(token, image, t) {
    paint(rear,rearContext,image);
    try {
      const decoded = await grid.readAlignedFrame(rearContext.getImageData(0,0,rear.width,rear.height),key,assembly,tracker);
      if (token !== generation || !decoded.frame) return;
      const frame = decoded.frame;
      lastDecodeAt = t;
      if (frame.seq === lastSequence) return;
      lastSequence = frame.seq;
      arrivals.push(t);
      if (output.width !== frame.w || output.height !== frame.h) {
        output.width = frame.w;
        output.height = frame.h;
      }
      outputContext.putImageData(new ImageData(frame.data,frame.w,frame.h),0,0);
    } catch {
      if (token === generation && t-lastDecodeAt > 700) tracker = {};
      // Optical frames that cannot be verified are skipped.
    }
  }

  async function step(t) {
    requestAnimationFrame(step);
    if (!running || busy || t-lastPoll < 25) return;
    const token = generation;
    lastPoll = t;
    busy = true;
    try {
      const frames = await bridge.post('frames');
      if (token !== generation) return;
      if (!frames.running) {
        running = false;
        buttons(false);
        status.textContent = 'Camera session paused. Tap Start both cameras to resume.';
        return;
      }
      const [frontImage,rearImage] = await Promise.all([imageFromJPEG(frames.front),imageFromJPEG(frames.rear)]);
      if (token !== generation) return;
      if (frontImage) {
        frontAt = t;
        frontDirty = true;
        paint(front,frontContext,frontImage,true);
      }
      if (rearImage) rearAt = t;
      const period = 1000/Number($('rate').value);
      const send = frontDirty && t+3 >= nextSend;
      const processing = [];
      if (send) {
        nextSend = nextSend === 0 ? t+period : Math.max(nextSend+period,t);
        frontDirty = false;
        const frame = frontContext.getImageData(0,0,52,52).data;
        processing.push(grid.paletteRGBFrame(frame,++sequence,key,52,52).then(result => {
          if (token === generation) grid.draw(symbolContext,result.packets[0]);
        }));
      }
      if (rearImage) processing.push(receive(token,rearImage,t));
      await Promise.all(processing);
      if (token !== generation) return;
      arrivals = arrivals.filter(time=>t-time < 2000);
      stats.textContent = `${(arrivals.length/2).toFixed(1)} received fps`;
      status.textContent = t-frontAt > 1200 ? 'Waiting for the front camera' :
        t-rearAt > 1200 ? 'Waiting for the rear camera' :
        t-lastDecodeAt > 900 ? 'Both cameras active. Aim the rear camera at the TV grid.' :
        'Both cameras active. Receiving from the TV.';
    } catch (error) {
      if (token === generation) status.textContent = String(error.message ?? error);
    } finally {
      busy = false;
    }
  }

  if (!bridge) {
    start.disabled = true;
    status.textContent = 'Open this bundled page in the Pulse iPhone app.';
    return;
  }
  $('rate').onchange = () => { nextSend = 0; };
  requestAnimationFrame(step);
})();
