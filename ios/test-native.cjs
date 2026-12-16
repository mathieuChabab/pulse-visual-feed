const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {webcrypto} = require('node:crypto');
const codec = require('../codec');

(async () => {
  const grid = codec.grid;
  const key = await grid.key(grid.DEV_KEY);
  const source = new Uint8ClampedArray(52*52*4);
  for (let i=0;i<source.length;i+=4) source.set([221,90,46,255],i);
  const frame = await grid.paletteRGBFrame(source,21,key,52,52);
  const optical = new Uint8ClampedArray(800*800*4);
  const painter = {canvas:{},fillStyle:'white',fillRect(x,y,w,h){
    const color = this.fillStyle==='white' ? [255,255,255] : this.fillStyle==='black' ? [0,0,0] :
      this.fillStyle.slice(1).match(/../g).map(value=>parseInt(value,16));
    for(let dy=y;dy<y+h;dy++) for(let dx=x;dx<x+w;dx++) optical.set([...color,255],(dy*800+dx)*4);
  }};
  grid.draw(painter,frame.packets[0]);

  let clock = 0, scheduled, sent = 0, shown, running = false;
  const nodes = Object.fromEntries(['front','rear','output','qr','start','stop','rate','status','stats'].map(name => [name,{
    width:0,height:0,textContent:'',disabled:false,value:'20',
    getContext:()=>({
      drawImage(){},
      clearRect(){ if(name==='output') shown=null; },
      getImageData(){return name==='rear' ? {data:optical,width:800,height:800} : {data:source,width:52,height:52}},
      putImageData(image){if(name==='output') shown=image}
    })
  }]));
  const sandbox = {
    document:{getElementById:id=>nodes[id]},
    window:{pulseNative:{post:async action=>{
      if(action==='start') running=true;
      if(action==='stop') running=false;
      if(action==='frames') return {running, ...(running ? {front:'front',rear:'rear'} : {})};
      return true;
    }}},
    PulseCodec:{grid:{...grid,draw(){sent++}}},
    Image:class { naturalWidth=800; naturalHeight=800; async decode(){} },
    ImageData:class { constructor(data,width,height){Object.assign(this,{data,width,height})} },
    performance:{now:()=>clock},
    requestAnimationFrame(callback){scheduled=callback},
  };
  vm.runInNewContext(fs.readFileSync(__dirname+'/Pulse/Native.js','utf8'),sandbox);
  await nodes.start.onclick();
  clock=50;
  await scheduled(clock);
  assert.equal(sent,1);
  assert.equal(shown.width,52);
  assert.deepEqual(shown.data,frame.image.data);
  assert.match(nodes.status.textContent,/Both cameras active. Receiving from the TV/);
  await nodes.stop.onclick();
  assert.equal(running,false);
  assert.equal(shown,null);

  const rawKey = await webcrypto.subtle.importKey('raw',Buffer.from(grid.DEV_KEY,'hex'),'AES-GCM',false,['encrypt','decrypt']);
  const aad = new TextEncoder().encode('PulseGrid-v5-adaptive');
  const nativeSandbox = {
    Uint8Array, Uint8ClampedArray, TextEncoder, atob, btoa,
    webkit:{messageHandlers:{pulseNative:{async postMessage({action,data}){
      const bytes = Buffer.from(data,'base64');
      if(action==='seal') {
        const iv = webcrypto.getRandomValues(new Uint8Array(12));
        const cipher = await webcrypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad},rawKey,bytes);
        return Buffer.concat([iv,Buffer.from(cipher)]).toString('base64');
      }
      const plain = await webcrypto.subtle.decrypt({name:'AES-GCM',iv:bytes.subarray(0,12),additionalData:aad},rawKey,bytes.subarray(12));
      return Buffer.from(plain).toString('base64');
    }}}}
  };
  nativeSandbox.window = nativeSandbox;
  vm.createContext(nativeSandbox);
  vm.runInContext(fs.readFileSync(__dirname+'/Pulse/Bridge.js','utf8').replace(/^\uFEFF/,''),nativeSandbox);
  vm.runInContext(fs.readFileSync(__dirname+'/../codec.js','utf8'),nativeSandbox);
  const nativeGrid = nativeSandbox.PulseCodec.grid;
  const nativeKey = await nativeGrid.key(grid.DEV_KEY);
  assert.equal(nativeKey,null);
  const opened = await nativeGrid.decrypt(frame.packets[0][0],nativeKey);
  assert.equal(opened.seq,21);
  const sealed = await nativeGrid.paletteRGBFrame(source,22,nativeKey,52,52);
  assert.equal((await grid.decrypt(sealed.packets[0][0],key)).seq,22);
  console.log('PASS native frame bridge paints both views, reconstructs optical video and stops cleanly');
  console.log('PASS native crypto fallback exchanges compatible packets with browser Web Crypto');
})().catch(error=>{console.error(error);process.exitCode=1});
