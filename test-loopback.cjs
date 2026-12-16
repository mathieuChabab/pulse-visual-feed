const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const PulseCodec = require('./codec.js');

const events = [];
let front;
let rear;
let interruptFront = false;
function makeTrack(direction) {
  const listeners = {};
  return {
    readyState:'live', muted:false,
    direction,
    addEventListener(event, listener) { listeners[event] = listener; },
    stop() { this.readyState = 'ended'; },
    end() { this.stop(); listeners.ended?.(); }
  };
}
const pixels = new Uint8ClampedArray(64*48*4);
const context = {
  canvas:{}, fillRect(){}, putImageData(){},
  getImageData(){return {data:pixels}},
  drawImage(video){if(video.srcObject?.getVideoTracks()[0].direction==='user') pixels.fill(173)}
};
const node = id => ({
  dataset:{}, addEventListener(){}, value:'', disabled:false, textContent:'', options:[{}], style:{}, id,
  getContext:()=>context, play:async()=>{}, readyState:2, videoWidth:640, videoHeight:480
});
const nodes = Object.fromEntries([
  'qr','video','preview','sentPreview','camera','sourceKind','sceneHelp','test','scene',
  'colorMode','pause','transmitter','full','exitFull','rate','status','sentRate',
  'scan-camera','scan-status','scan-start','scan-stop','scan-cameraChoice','scan','output',
  'stats','dualStatus','startBoth','captureThenScan','stopBoth','frontOnly','rearOnly','front-view','front-camera-state','rear-camera-state'
].map(id=>[id,node(id)]));
nodes.colorMode.value='detailPalette';
nodes.scene.value='gradient';
nodes.rate.value='20';
const sandbox = vm.createContext({
  document:{body:{dataset:{loopback:'true'}}, getElementById:id=>nodes[id], createElement:()=>node('canvas')},
  window:{addEventListener(){}, isSecureContext:true},
  navigator:{mediaDevices:{
    async getUserMedia({video}) {
      const direction=video.facingMode.exact;
      events.push(direction);
      const track=makeTrack(direction);
      if(direction==='user') front=track;
      else {
        rear=track;
        if(interruptFront && front?.readyState==='live') front.end();
      }
      return {getTracks:()=>[track], getVideoTracks:()=>[track]};
    },
    enumerateDevices:async()=>[]
  }},
  PulseCodec, ImageData:class {}, performance:{now:()=>1000}, requestAnimationFrame(){}
});
for (const file of ['receiver.js','sender.js']) {
  vm.runInContext(fs.readFileSync(__dirname+'/'+file,'utf8'),sandbox,{filename:file});
}

(async()=>{
  await nodes.startBoth.onclick();
  assert.deepEqual(events,['user','environment']);
  assert.match(nodes.dualStatus.textContent,/Both cameras are active/);
  assert.equal(nodes['front-camera-state'].textContent,'Live');
  assert.equal(nodes['rear-camera-state'].textContent,'Live');
  front.end();
  assert.equal(nodes['front-view'].dataset.state,'held');
  assert.equal(nodes['front-camera-state'].textContent,'Interrupted');
  assert.match(nodes.dualStatus.textContent,/interrupted the front camera/);
  nodes.stopBoth.onclick();
  assert.equal(rear.readyState,'ended');

  interruptFront=true;
  await nodes.startBoth.onclick();
  assert.match(nodes.dualStatus.textContent,/Capture then scan/);
  nodes.colorMode.value='mono';
  await nodes.captureThenScan.onclick();
  assert.equal(front.readyState,'ended');
  assert.equal(rear.readyState,'live');
  assert.equal(nodes.sourceKind.textContent,'Captured front image');
  assert.equal(pixels[0],173);
  assert.match(nodes.dualStatus.textContent,/Front image held/);
  await vm.runInContext('transmit()',sandbox);
  assert(vm.runInContext('frozenGridReady',sandbox));
  const lastSequence = vm.runInContext('seq',sandbox);
  vm.runInContext('tick(4000)',sandbox);
  assert.equal(vm.runInContext('seq',sandbox),lastSequence);
  assert.match(nodes.status.textContent,/Held image/);
  nodes.stopBoth.onclick();
  assert.equal(rear.readyState,'ended');
  await nodes.frontOnly.onclick();
  assert.equal(nodes['front-camera-state'].textContent,'Live');
  assert.equal(nodes['rear-camera-state'].textContent,'Off');
  await nodes.rearOnly.onclick();
  assert.equal(nodes['front-camera-state'].textContent,'Still image');
  assert.equal(nodes['rear-camera-state'].textContent,'Live');
  nodes.stopBoth.onclick();
  console.log('PASS one-page front/rear setup, interrupted camera reporting, and same-phone still fallback');
})().catch(error=>{console.error(error);process.exitCode=1});
