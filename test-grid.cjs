const assert=require('assert'),vm=require('vm'),fs=require('fs');const codec=require('./codec.js'),g=codec.grid;
for(const f of ['sender.js','receiver.js'])new vm.Script(fs.readFileSync(__dirname+'/'+f,'utf8'));
(async()=>{const secret=g.randomKey(),key=await g.key(secret),rgba=new Uint8ClampedArray(64*48*4);for(let i=0;i<3072;i++)rgba.set([i%3?255:0,i%3?255:0,i%3?255:0,255],i*4);const packet=await g.encrypt(rgba,123,key),again=await g.encrypt(rgba,123,key);assert.notDeepEqual(packet,again,'fresh nonce');
const bytes=new Uint8ClampedArray(800*800*4),ctx={canvas:{},fillStyle:'white',fillRect(x,y,w,h){const rgb=this.fillStyle==='white'?[255,255,255]:this.fillStyle==='black'?[0,0,0]:this.fillStyle.match(/\w\w/g).map(v=>parseInt(v,16));for(let yy=y;yy<y+h;yy++)for(let xx=x;xx<x+w;xx++)bytes.set([...rgb,255],(yy*800+xx)*4)}};g.draw(ctx,packet);const read=g.read({data:bytes,width:800,height:800});assert.deepEqual(read.packet,packet);const decoded=await g.decrypt(read.packet,key);assert.equal(decoded.seq,123);assert.deepEqual(decoded.data,rgba);console.log('PASS actual encrypted grid image -> marker detection -> cell sampling -> authenticated pixels');
const bits=g.encode(packet);for(let i=0;i<419;i++)bits[(i%12)*419+i]^=1;assert.deepEqual(g.decode(bits).packet,packet);console.log('PASS single-cell error correction in every encoded byte');const burst=g.encode(packet);for(let i=160;i<220;i++)burst[i]^=1;assert.deepEqual(g.decode(burst).packet,packet);console.log('PASS 60 adjacent damaged cells recovered by interleaving');
const bad=packet.slice();bad[30]^=1;await assert.rejects(()=>g.decrypt(bad,key));await assert.rejects(()=>g.decrypt(packet,g.key(g.randomKey())));const wrong=await g.key(g.randomKey());await assert.rejects(()=>g.decrypt(packet,wrong));console.log('PASS modified ciphertext and wrong key rejected; fresh nonce per frame');
// Render a camera-like perspective view with nearest-neighbor resampling.
const warped=new Uint8ClampedArray(bytes.length);warped.fill(255);for(let y=0;y<800;y++)for(let x=0;x<800;x++){const a=.85,b=.025-x*.00008,c=x-25,d=.015,e=.82-y*.00008,f=y-20,det=a*e-b*d,sx=Math.round((c*e-b*f)/det),sy=Math.round((a*f-c*d)/det);if(sx>=0&&sy>=0&&sx<800&&sy<800){const j=(y*800+x)*4,k=(sy*800+sx)*4;warped.set(bytes.subarray(k,k+4),j)}}const fromCamera=g.read({data:warped,width:800,height:800});assert.deepEqual(fromCamera.packet,packet);console.log('PASS perspective-transformed camera image reconstructs encrypted packet');const tracker={};g.read({data:bytes,width:800,height:800},tracker);const tracked=g.read({data:warped,width:800,height:800},tracker);assert.deepEqual(tracked.packet,packet);console.log('PASS corner tracking reacquires perspective movement');const faded=Uint8ClampedArray.from(warped,(v,i)=>i%4===3?v:Math.round(v*.65+35));assert.deepEqual(g.read({data:faded,width:800,height:800}).packet,packet);console.log('PASS reduced-contrast camera image');
for(const detailed of [false,true]){const rgb=new Uint8ClampedArray(3072*4);for(let i=0;i<3072;i++){const v=detailed?(i*5+Math.floor(i/64)*3)%8:Math.floor(i/768)*2;rgb.set([v&4?255:0,v&2?255:0,v&1?255:0,255],i*4)}const before=g.preview(rgb,77,true),encrypted=await g.encrypt(rgb,77,key,true);assert.equal(encrypted.length,419);assert.equal(g.encode(encrypted).length,72*72);g.draw(ctx,encrypted);const sampled=g.read({data:bytes,width:800,height:800});const result=await g.decrypt(sampled.packet,key);assert.deepEqual(result.data,before.data);assert.equal(result.mode,detailed?2:1);assert.equal(result.w,detailed?32:64);if(!detailed)assert.deepEqual(result.data,rgb);assert(before.bytes<=384);console.log('PASS adaptive color through fixed-size optical grid:',result.w+'x'+result.h,result.bytes,'image bytes')}

for(const detailed of [false,true]){const rgb=new Uint8ClampedArray(12288);for(let i=0;i<3072;i++)rgb.set(detailed?[(i*23)%256,(i*43)%256,(i*71)%256,255]:[37,145,219,255],i*4);const expected=g.preview(rgb,88,'rgb'),packetRGB=await g.encrypt(rgb,88,key,'rgb');g.draw(ctx,packetRGB);const result=await g.decrypt(g.read({data:bytes,width:800,height:800}).packet,key);assert.deepEqual(result.data,expected.data);assert.equal(result.w,64);if(!detailed)assert.deepEqual(result.data,rgb);assert(result.bytes<=384);console.log('PASS full RGB optical round-trip',result.w+'x'+result.h,result.bytes,'bytes')}
const gradient=new Uint8ClampedArray(12288);for(let y=0;y<48;y++)for(let x=0;x<64;x++)gradient.set([Math.round(x*255/63),Math.round(y*255/47),Math.round((Math.sin(x*.08)+1)*127.5),255],(y*64+x)*4);const predicted=g.preview(gradient,99,'rgb');assert.equal(predicted.w,64);assert.deepEqual(predicted.data,gradient);const encryptedGradient=await g.encrypt(gradient,99,key,'rgb');g.draw(ctx,encryptedGradient);assert.deepEqual((await g.decrypt(g.read({data:bytes,width:800,height:800}).packet,key)).data,gradient);console.log('PASS full 64x48 RGB gradient preserved exactly in',predicted.bytes,'bytes');const noisy=crypto.getRandomValues(new Uint8Array(12288));for(let i=3;i<noisy.length;i+=4)noisy[i]=255;const fallback=g.preview(noisy,100,'rgb');assert(fallback.bytes<=384);assert.equal(fallback.w,12);console.log('PASS incompressible input safely falls back to',fallback.w+'x'+fallback.h);
const fullParts=await g.packets(noisy,1234,key,'rgb');assert(fullParts.length>1);const state={};let full;for(const part of fullParts){full=g.assemble(state,await g.decrypt(part,key))}assert(full);assert.equal(full.w,64);assert.deepEqual(full.data,new Uint8ClampedArray(noisy));const incomplete={};assert.equal(g.assemble(incomplete,await g.decrypt(fullParts[0],key)),null);console.log('PASS full-resolution RGB multipart reconstruction:',fullParts.length,'grids; incomplete images held');

const swatches = new Uint8ClampedArray(64 * 48 * 4);
for (let i = 0; i < 64 * 48; i++) {
  const x = i % 64;
  swatches.set(x < 32 ? [220,60,30,255] : [25,75,210,255], i * 4);
}
const fastAssembly = {};
// Skip sequence 201 entirely, as if the camera missed it.
for (const [seq, input] of [[200,noisy],[202,swatches]]) {
  const {packet:fastPacket,image} = await g.singleFrame(input,seq,key,'fast');
  assert.equal(image.bytes,368);
  g.draw(ctx,fastPacket);
  const frame = g.assemble(fastAssembly,await g.decrypt(g.read({data:bytes,width:800,height:800}).packet,key));
  assert.equal(frame.seq,seq);
  assert.equal(frame.w,32);
  assert.equal(frame.h,24);
  assert.deepEqual(frame.data,image.data);
  if (seq === 202) {
    assert(frame.data[0] > frame.data[2] + 100, 'red swatch retains its hue');
    assert(frame.data[31*4+2] > frame.data[31*4] + 100, 'blue swatch retains its hue');
  }
}
console.log('PASS fast color uses one grid per 32×24 image and recovers immediately after a dropped grid');

// A bright background used to flatten a subtle edge into one brightness level.
const lowContrast = new Uint8ClampedArray(64 * 48 * 4);
for (let y = 0; y < 48; y++) for (let x = 0; x < 64; x++) {
  const value = y < 12 && x < 16 ? (x < 8 ? 106 : 112) : x < 32 ? 0 : 255;
  lowContrast.set([value,value,value,255], (y*64+x)*4);
}
const {packet:detailPacket} = await g.singleFrame(lowContrast,203,key,'fast');
g.draw(ctx,detailPacket);
const detail = await g.decrypt(g.read({data:bytes,width:800,height:800}).packet,key);
assert.equal(detail.data[3*4],106);
assert.equal(detail.data[4*4],112);
console.log('PASS fast color preserves a subtle edge alongside full black and white in one grid');
const higher = await g.singleFrame(swatches,204,key,'detail');
assert.equal(higher.image.bytes,383);
g.draw(ctx,higher.packet);
const higherDecoded = await g.decrypt(g.read({data:bytes,width:800,height:800}).packet,key);
assert.equal(higherDecoded.w,36);
assert.equal(higherDecoded.h,27);
assert.deepEqual(higherDecoded.data,higher.image.data);
assert(higherDecoded.data[0] > higherDecoded.data[2] + 100);
assert(higherDecoded.data[35*4+2] > higherDecoded.data[35*4] + 100);
console.log('PASS 36×27 detail color transmits in one grid and preserves both test hues');
const subtle = new Uint8ClampedArray(12288);
for (let i=0;i<3072;i++) subtle.set(i%64<32?[128,121,115,255]:[115,121,128,255],i*4);
const balanced = await g.singleFrame(subtle,205,key,'vivid');
assert.equal(balanced.image.bytes,372);
g.draw(ctx,balanced.packet);
const vivid = await g.decrypt(g.read({data:bytes,width:800,height:800}).packet,key);
assert.equal(vivid.w,40);assert.equal(vivid.h,30);
assert.deepEqual(vivid.data,balanced.image.data);
assert(vivid.data[0]-vivid.data[2]>=8);
assert(vivid.data[39*4+2]-vivid.data[39*4]>=8);
console.log('PASS 40×30 single-grid color preserves subtle warm and cool hues');
const light = await g.singleFrame(subtle,206,key,'light');
assert.equal(light.image.bytes,285);
g.draw(ctx,light.packet);
const lightFrame = await g.decrypt(g.read({data:bytes,width:800,height:800}).packet,key);
assert.equal(lightFrame.w,36);
assert.equal(lightFrame.h,27);
assert.deepEqual(lightFrame.data,light.image.data);
assert(lightFrame.data[0] > lightFrame.data[2]);
assert(lightFrame.data[35*4+2] > lightFrame.data[35*4]);
console.log('PASS Light color uses one grid and retains warm and cool hues');
const paired = await g.pairedFrame(swatches,207,key);
const nextPair = await g.pairedFrame(subtle,208,key);
assert.equal(paired.packets.length,2);
async function scanPart(packet) {
  g.draw(ctx,packet);
  return g.decrypt(g.read({data:bytes,width:800,height:800}).packet,key);
}
const pairState = {};
assert.equal(g.assemble(pairState,await scanPart(paired.packets[0])),null);
assert.equal(g.assemble(pairState,await scanPart(nextPair.packets[1])),null);
const combined = g.assemble(pairState,await scanPart(nextPair.packets[0]));
assert.equal(combined.w,48);
assert.equal(combined.h,40);
assert.deepEqual(combined.data,nextPair.image.data);
console.log('PASS two optical grids reconstruct 48×40 and never mix halves from different images');

g.draw(ctx,paired.packets);
const oneGrid = await g.readFrame(g.read({data:bytes,width:800,height:800}),key,{});
assert.equal(oneGrid.w,48);
assert.equal(oneGrid.h,40);
assert.deepEqual(oneGrid.data,paired.image.data);

const cameraLike = new Uint8ClampedArray(bytes.length);
cameraLike.fill(255);
for (let y=0;y<800;y++) for (let x=0;x<800;x++) {
  const a=.85-x*.00008,b=.025,c=x-25,d=.015-y*.00008,e=.82,f=y-20;
  const det=a*e-b*d,sx=Math.round((c*e-b*f)/det),sy=Math.round((a*f-c*d)/det);
  if (sx<0||sy<0||sx>=800||sy>=800) continue;
  const dest=(y*800+x)*4, src=(sy*800+sx)*4;
  for (let rgb=0;rgb<3;rgb++) {
    cameraLike[dest+rgb] = 22 + (205-y/10) * (bytes[src+rgb]/255) ** 1.35;
  }
}
const calibrated = await g.readFrame(g.read({data:cameraLike,width:800,height:800}),key,{});
assert.deepEqual(calibrated.data,paired.image.data);
g.draw(ctx,[paired.packets[0],nextPair.packets[1]]);
await assert.rejects(() => g.readFrame(g.read({data:bytes,width:800,height:800}),key,{}),/Image changed/);
console.log('PASS 48×40 in one four-level grid with simulated angle, nonlinear exposure and uneven lighting');

const squareInput = new Uint8ClampedArray(64 * 48 * 4);
for (let i = 0; i < 64 * 48; i++) {
  const x = i % 64;
  squareInput.set(x < 8 || x >= 56 ? [255,0,0,255] : [0,180,0,255], i * 4);
}
const square = await g.pairedFrame(squareInput,209,key,true);
assert.equal(square.image.bytes,704);
g.draw(ctx,square.packets);
const decodedSquare = await g.readFrame(g.read({data:bytes,width:800,height:800}),key,{});
assert.equal(decodedSquare.w,48);
assert.equal(decodedSquare.h,48);
assert.deepEqual(decodedSquare.data,square.image.data);
for (let i = 0; i < decodedSquare.data.length; i += 4) {
  assert(decodedSquare.data[i+1] > decodedSquare.data[i] + 100);
}
console.log('PASS one four-level grid carries a center-cropped 48×48 square');
const stripes = new Uint8ClampedArray(48*48*4);
for (let i=0;i<48*48;i++) {
  stripes.set(i%48%8<4?[220,55,30,255]:[30,75,215,255],i*4);
}
const richer = await g.pairedFrame(stripes,210,key,true,48,true);
assert.equal(richer.image.bytes,752);
g.draw(ctx,richer.packets);
const richerDecoded = await g.readFrame(g.read({data:bytes,width:800,height:800}),key,{});
assert.equal(richerDecoded.w,48);
assert.equal(richerDecoded.h,48);
assert.deepEqual(richerDecoded.data,richer.image.data);
assert(richerDecoded.data[0] > richerDecoded.data[2] + 100);
assert(richerDecoded.data[4*4+2] > richerDecoded.data[4*4] + 100);
console.log('PASS one calibrated grid carries 48×48 with distinct 4-pixel color bands');
const exactInput = new Uint8ClampedArray(crypto.getRandomValues(new Uint8Array(48*48*4)));
for (let i=3;i<exactInput.length;i+=4) exactInput[i]=255;
const exact = await g.squareRGBFrame(exactInput,211,key,48);
const exactState = {};
assert.equal(exact.packets.length,10);
for (let i=0;i<exact.packets.length;i++) {
  g.draw(ctx,exact.packets[i]);
  const frame = await g.readFrame(g.read({data:bytes,width:800,height:800}),key,exactState);
  if(i+1<exact.packets.length) assert.equal(frame,null);
  else assert.deepEqual(frame.data,exactInput);
}
const solid = new Uint8ClampedArray(48*48*4);
for (let i=0;i<solid.length;i+=4) solid.set([27,113,219,255],i);
const smallExact = await g.squareRGBFrame(solid,212,key,48);
assert.equal(smallExact.packets.length,1);
g.draw(ctx,smallExact.packets[0]);
assert.deepEqual((await g.readFrame(g.read({data:bytes,width:800,height:800}),key,exactState)).data,solid);
console.log('PASS Square Full RGB preserves exact colors in one compressed grid or up to ten uncompressed grids');

const palettePattern = new Uint8ClampedArray(48 * 48 * 4);
const paletteColors = [[255,0,0,255],[0,255,0,255],[0,0,255,255],[255,255,255,255]];
for (let i=0;i<48*48;i++) palettePattern.set(paletteColors[i%4],i*4);
const paletteFrame = await g.paletteRGBFrame(palettePattern,213,key,48);
assert.equal(paletteFrame.packets.length,1);
assert.equal(paletteFrame.image.bytes,704);
g.draw(ctx,paletteFrame.packets[0]);
const paletteDecoded = await g.readFrame(g.read({data:bytes,width:800,height:800}),key,{});
assert.equal(paletteDecoded.w,48);
assert.equal(paletteDecoded.h,48);
assert.deepEqual(paletteDecoded.data,palettePattern);
console.log('PASS 48×48 square palette preserves single-pixel color placement in one calibrated grid');

const detailInput = new Uint8ClampedArray(52 * 52 * 4);
for (let i=0;i<52*52;i++) detailInput.set(paletteColors[i%4],i*4);
const detailGrid = await g.paletteRGBFrame(detailInput,214,key,52,52);
assert.equal(detailGrid.packets.length,1);
assert.equal(detailGrid.image.bytes,740);
g.draw(ctx,detailGrid.packets[0]);
const litUnevenly = bytes.slice();
for (let y=0;y<800;y++) for (let x=0;x<800;x++) {
  const i=(y*800+x)*4, gray=bytes[i];
  if (gray!==bytes[i+1] || gray!==bytes[i+2]) continue;
  const value = 10 + gray * (.49 + .50 * x / 799) - 10 * y / 799;
  litUnevenly.set([value,value,value,255],i);
}
const balancedLighting = await g.readFrame(g.read({data:litUnevenly,width:800,height:800}),key,{});
assert.equal(balancedLighting.w,52);
assert.equal(balancedLighting.h,52);
assert.deepEqual(balancedLighting.data,detailInput);
// Simulate the old calibration geometry under the same uneven exposure.
for (const y of [45,755]) for (const x of [100,140,180,220,580,620,660,700]) {
  for (let dy=-16;dy<16;dy++) for(let dx=-18;dx<18;dx++) {
    const i=((y+dy)*800+x+dx)*4;
    const value=10+255*(.49+.50*(x+dx)/799)-10*(y+dy)/799;
    litUnevenly.set([value,value,value,255],i);
  }
}
await assert.rejects(async () => g.readFrame(g.read({data:litUnevenly,width:800,height:800}),key,{}));
console.log('PASS 52×52 fits in one grid and side calibration recovers a frame that center-only calibration misses');

// Shift the colored corner centers without shifting the data or registration dots.
g.draw(ctx,detailGrid.packets[0]);
const markerColors = ['#ff2020','#20e040','#2060ff','#ffe020'];
for (let i=0;i<4;i++) {
  const x=i%2?740:20,y=i>1?740:20;
  ctx.fillStyle='white';ctx.fillRect(x,y,40,40);
  ctx.fillStyle=markerColors[i];
  ctx.fillRect(x+(i%2?-5:5),y+(i>1?5:-5),40,40);
}
const angleImage={data:bytes,width:800,height:800};
await assert.rejects(async () => g.readFrame(g.read(angleImage),key,{}));
const angleTracker={};
const realigned=await g.readAlignedFrame(angleImage,key,{},angleTracker);
assert.equal(angleTracker.prefersDots,true);
assert.deepEqual(realigned.frame.data,detailGrid.image.data);
g.draw(ctx,detailGrid.packets[0]);
ctx.fillStyle='white';
for (const [x,y] of [[52,102],[748,102],[748,698],[52,698]])ctx.fillRect(x-9,y-9,18,18);
assert.deepEqual((await g.readAlignedFrame(angleImage,key,{},angleTracker)).frame.data,detailGrid.image.data);
assert.equal(angleTracker.prefersDots,false);
console.log('PASS alignment dots recover a frame with displaced colored markers and fall back for legacy grids');
})().catch(e=>{console.error(e);process.exitCode=1});