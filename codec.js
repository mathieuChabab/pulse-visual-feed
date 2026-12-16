(function(root){

function pack(rgba,mode,seq,compact=false){const n=mode==='mono'?3072:768,bytes=new Uint8Array(n*(mode==='mono'?1/8:1/2));for(let i=0;i<n;i++){const j=i*4,y=(rgba[j]*77+rgba[j+1]*150+rgba[j+2]*29)>>8;if(mode==='mono')bytes[i>>3]|=(y>=128?1:0)<<(7-i%8);else bytes[i>>1]|=(y>>4)<<(i%2?0:4)}let output=bytes,tag=mode==='mono'?'M':'G';if(compact){const runs=[];for(let i=0;i<bytes.length;){let count=1;while(i+count<bytes.length&&bytes[i+count]===bytes[i]&&count<255)count++;runs.push(count,bytes[i]);i+=count}if(runs.length<bytes.length){output=runs;tag=mode==='mono'?'R':'S'}}let binary='';for(const b of output)binary+=String.fromCharCode(b);return 'P1|'+tag+'|'+seq+'|'+btoa(binary)}

function unpack(text){const parts=text.split('|');if(parts.length!==4||parts[0]!=='P1'||!['M','G','R','S'].includes(parts[1])||!/^\d+$/.test(parts[2]))throw Error('Not a Pulse frame');let bytes=atob(parts[3]);if(parts[1]==='R'||parts[1]==='S'){if(bytes.length%2)throw Error('Invalid compressed frame');let expanded='';for(let i=0;i<bytes.length;i+=2){const count=bytes.charCodeAt(i);if(!count||expanded.length+count>384)throw Error('Invalid compressed frame');expanded+=bytes[i+1].repeat(count)}bytes=expanded}if(bytes.length!==384)throw Error('Invalid frame length');const mono=parts[1]==='M'||parts[1]==='R',w=mono?64:32,h=mono?48:24,data=new Uint8ClampedArray(w*h*4);for(let i=0;i<w*h;i++){const b=bytes.charCodeAt(mono?i>>3:i>>1),v=mono?((b>>(7-i%8))&1)*255:((b>>(i%2?0:4))&15)*17;data.set([v,v,v,255],i*4)}return {w,h,data,seq:parts[2]}}

const masks=[63,6,91,79,102,109,125,7,127,111];

// Segment order: top, upper-right, lower-right, bottom, lower-left, upper-left, middle.

const segments=[[8,2,16,4],[24,6,4,12],[24,22,4,12],[8,34,16,4],[4,22,4,12],[4,6,4,12],[8,18,16,4]];

const geometry={x:16,y:300,dx:48,dy:38,cols:16,rows:12};

function checksum(digits){let c=0xffffffff;for(const d of digits){c^=d;for(let k=0;k<8;k++)c=(c>>>1)^((c&1)?0xedb88320:0)}return (c^0xffffffff)>>>0}

function numbers(rgba){return Array.from({length:192},(_,i)=>Math.min(9,Math.floor((rgba[i*4]*77+rgba[i*4+1]*150+rgba[i*4+2]*29)/65536*10)))}

function numericFrame(digits,seq){if(digits.length!==192||digits.some(d=>!Number.isInteger(d)||d<0||d>9))throw Error('Invalid digits');const data=new Uint8ClampedArray(768);digits.forEach((d,i)=>data.set([Math.round(d*255/9),Math.round(d*255/9),Math.round(d*255/9),255],i*4));return {w:16,h:12,data,seq}}

function drawDigits(context,digits){context.fillStyle='black';digits.forEach((d,i)=>{const x=geometry.x+(i%16)*48,y=geometry.y+Math.floor(i/16)*38;segments.forEach((s,b)=>{if(masks[d]&(1<<b))context.fillRect(x+s[0],y+s[1],s[2],s[3])})})}

// Project a unit square into the four detected QR corners (perspective included).

function project(c){const [a,b,d,e]=c,dx1=b.x-d.x,dx2=e.x-d.x,dx3=a.x-b.x+d.x-e.x,dy1=b.y-d.y,dy2=e.y-d.y,dy3=a.y-b.y+d.y-e.y,den=dx1*dy2-dx2*dy1;let g=0,h=0;if(Math.abs(den)>1e-8){g=(dx3*dy2-dx2*dy3)/den;h=(dx1*dy3-dx3*dy1)/den}return (u,v)=>{const z=g*u+h*v+1;return {x:((b.x-a.x+g*b.x)*u+(e.x-a.x+h*e.x)*v+a.x)/z,y:((b.y-a.y+g*b.y)*u+(e.y-a.y+h*e.y)*v+a.y)/z}}}

function readNumbers(image,qr){const fields=qr.data.split('|');if(fields.length!==6||fields[0]!=='P2'||!fields.slice(1).every(v=>/^\d+$/.test(v)))throw Error('Not a numeric frame');const [,seq,sum,sx,sy,size]=fields.map((v,i)=>i?Number(v):v);if(size<20||size>800||sx<0||sx>800||sy<0||sy>800||sum>4294967295)throw Error('Invalid calibration');const l=qr.location,initial=project([l.topLeftCorner,l.topRightCorner,l.bottomRightCorner,l.bottomLeftCorner]);

function findCorner(x,y){const p=initial((x-sx)/size,(y-sy)/size),cx=Math.round(p.x),cy=Math.round(p.y),radius=42,visited=new Set();let best=null,bestDistance=Infinity;const dark=(a,b)=>{if(a<0||b<0||a>=image.width||b>=image.height)return false;const j=(b*image.width+a)*4;return image.data[j]+image.data[j+1]+image.data[j+2]<330};for(let b=Math.max(0,cy-radius);b<Math.min(image.height,cy+radius);b++)for(let a=Math.max(0,cx-radius);a<Math.min(image.width,cx+radius);a++){let id=b*image.width+a;if(visited.has(id)||!dark(a,b))continue;const queue=[[a,b]];visited.add(id);let loX=a,hiX=a,loY=b,hiY=b;for(let k=0;k<queue.length;k++){const [u,v]=queue[k];loX=Math.min(loX,u);hiX=Math.max(hiX,u);loY=Math.min(loY,v);hiY=Math.max(hiY,v);for(const [du,dv]of [[1,0],[-1,0],[0,1],[0,-1]]){const nx=u+du,ny=v+dv,ni=ny*image.width+nx;if(Math.abs(nx-cx)>radius||Math.abs(ny-cy)>radius||visited.has(ni)||!dark(nx,ny))continue;visited.add(ni);queue.push([nx,ny])}}const w=hiX-loX+1,h=hiY-loY+1,point={x:(loX+hiX+1)/2,y:(loY+hiY+1)/2},distance=Math.hypot(point.x-p.x,point.y-p.y);if(w>=8&&h>=8&&w/h>.5&&w/h<2&&queue.length/(w*h)>.78&&distance<bestDistance){best=point;bestDistance=distance}}if(!best)throw Error('Keep all four corner squares in view');return best}

const map=project([findCorner(24,24),findCorner(776,24),findCorner(776,776),findCorner(24,776)]);function shade(x,y){const p=map((x-24)/752,(y-24)/752),ix=Math.round(p.x),iy=Math.round(p.y);if(ix<0||iy<0||ix>=image.width||iy>=image.height)throw Error('Fit the entire number board in view');const j=(iy*image.width+ix)*4;return (image.data[j]+image.data[j+1]+image.data[j+2])/3}const digits=[];for(let i=0;i<192;i++){const x=geometry.x+(i%16)*48,y=geometry.y+Math.floor(i/16)*38;const white=shade(x+36,y+18);let mask=0;segments.forEach((s,b)=>{let dark=0;for(const delta of [-0.7,0,0.7])if(shade(x+s[0]+s[2]/2+delta,y+s[1]+s[3]/2)<white*.55)dark++;if(dark>=2)mask|=1<<b});const digit=masks.indexOf(mask);if(digit<0)throw Error('Reading numbers — hold still and move closer');digits.push(digit)}if(checksum(digits)!==sum)throw Error('Numbers not yet clear — hold still');return numericFrame(digits,String(seq))}

root.PulseCodec={pack,unpack,numbers,numericFrame,drawDigits,readNumbers,checksum,project};if(typeof module!=='undefined')module.exports=root.PulseCodec;

})(typeof globalThis!=='undefined'?globalThis:this);

(function(root){
'use strict';
const N=72,START=76,CELL=9,LENGTH=419,DATA=[3,5,6,7,9,10,11,12],AAD=new TextEncoder().encode('PulseGrid-v5-adaptive');
const colors=['#ff2020','#20e040','#2060ff','#ffe020'];
function randomKey(){return Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('')}
async function key(hex){if(!/^[0-9a-f]{32}$/i.test(hex.trim()))throw Error('Enter the same 32-character key shown on the desktop');if(root.PulseNativeCrypto){if(hex.trim().toLowerCase()!==DEV_KEY)throw Error('Native mode uses the Pulse developer key');return null}return crypto.subtle.importKey('raw',Uint8Array.from(hex.trim().match(/../g),b=>parseInt(b,16)),{name:'AES-GCM'},false,['encrypt','decrypt'])}
function resizeRGB(rgba,w,h,sourceWidth=64,square=false) {
  const sourceHeight = rgba.length / (sourceWidth * 4);
  const size = Math.min(sourceWidth, sourceHeight);
  const width = square ? size : sourceWidth, height = square ? size : sourceHeight;
  const left = Math.floor((sourceWidth - width) / 2), top = Math.floor((sourceHeight - height) / 2);
  const out = new Uint8Array(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r = 0, g = 0, b = 0, count = 0;
    for (let sy = Math.floor(y * height / h); sy < Math.floor((y + 1) * height / h); sy++) {
      for (let sx = Math.floor(x * width / w); sx < Math.floor((x + 1) * width / w); sx++) {
        const i = ((top + sy) * sourceWidth + left + sx) * 4;
        r += rgba[i]; g += rgba[i+1]; b += rgba[i+2]; count++;
      }
    }
    out.set([Math.round(r/count),Math.round(g/count),Math.round(b/count)],(y*w+x)*3);
  }
  return out;
}
function paeth(a,b,c){const p=a+b-c,da=Math.abs(p-a),db=Math.abs(p-b),dc=Math.abs(p-c);return da<=db&&da<=dc?a:db<=dc?b:c}
function filterRGB(rgb,w,inverse=false){const out=new Uint8Array(rgb.length),stride=w*3;for(let i=0;i<rgb.length;i++){const ref=inverse?out:rgb,a=i%stride>=3?ref[i-3]:0,b=i>=stride?ref[i-stride]:0,c=i>=stride&&i%stride>=3?ref[i-stride-3]:0,p=paeth(a,b,c);out[i]=(inverse?rgb[i]+p:rgb[i]-p)&255}return out}
function lzPack(input){const out=[],dict=new Map();let i=0;const hash=p=>p+3<input.length?input[p]*16777216+input[p+1]*65536+input[p+2]*256+input[p+3]:-1;function add(p){const h=hash(p);if(h<0)return;let list=dict.get(h);if(!list)dict.set(h,list=[]);list.push(p);if(list.length>24)list.shift()}
while(i<input.length){const flagAt=out.length;out.push(0);for(let bit=0;bit<8&&i<input.length;bit++){let best=0,offset=0;const list=dict.get(hash(i))||[];for(let k=list.length-1;k>=0;k--){const p=list[k],distance=i-p;if(distance>65535)continue;let n=0;while(n<65538&&i+n<input.length&&input[p+n]===input[i+n])n++;if(n>best){best=n;offset=distance}if(best===input.length-i)break}if(best>=5){out[flagAt]|=1<<bit;const length=best-3;out.push(offset>>8,offset&255,length>>8,length&255);for(let n=0;n<best;n++)add(i++);}else{out.push(input[i]);add(i++)}}}return Uint8Array.from(out)}
function lzUnpack(input,size){const out=new Uint8Array(size);let i=0,p=0;while(i<input.length&&p<size){const flags=input[i++];for(let bit=0;bit<8&&p<size;bit++){if(flags&(1<<bit)){if(i+4>input.length)throw Error('Truncated compressed pixels');const offset=input[i++]*256+input[i++],n=input[i++]*256+input[i++]+3;if(!offset||offset>p||p+n>size)throw Error('Invalid pixel reference');for(let k=0;k<n;k++){out[p]=out[p-offset];p++}}else{if(i>=input.length)throw Error('Missing pixel');out[p++]=input[i++]}}}if(p!==size||i!==input.length)throw Error('Invalid compressed pixels');return out}
// Fast color: 32×24 luminance at 3 bits, plus two 4-bit chroma values per 4×4 block.
function fastLayout(mode) {
  const fineColor = mode === 14;
  const squareHalf = mode === 13 || fineColor;
  const half = mode === 12 || squareHalf;
  const light = mode === 11;
  const wide = mode === 9 || light;
  const vivid = mode === 10;
  const fastWidth = half ? 48 : vivid ? 40 : wide ? 36 : 32, fastHeight = squareHalf ? 24 : half ? 20 : vivid ? 30 : wide ? 27 : 24;
  const tileWidth = half ? 12 : light ? 9 : vivid ? 10 : wide ? 36 : 8, tileHeight = squareHalf ? 12 : half ? 10 : vivid ? 10 : wide ? 9 : 6;
  const block = half ? 4 : vivid ? 5 : wide ? 9 : 4;
  const blockWidth = fineColor ? 4 : half ? 6 : light ? 6 : block;
  const bits = vivid || light || half ? 2 : 3;
  const tileRangeBytes = mode === 7 ? 2 : 2 * (fastWidth / tileWidth) * (fastHeight / tileHeight);
  const offset = (x,y) => mode === 7 ? 0 : 2 * (Math.floor(y/tileHeight) * (fastWidth/tileWidth) + Math.floor(x/tileWidth));
  return { fastWidth, fastHeight, block, blockWidth, bits, tileRangeBytes, offset,
    lumaBytes:Math.ceil(fastWidth * fastHeight * bits / 8),
    fastChromaBytes:(fastWidth / blockWidth) * (fastHeight / block) };
}

// Extra steps near neutral keep subtle webcam hues from rounding to gray.
const vividChroma = [-128,-92,-64,-44,-29,-17,-9,-4,0,4,9,17,29,47,76,127];
function quantizeVivid(value) {
  let index = 0;
  while (index < 15 && value > (vividChroma[index] + vividChroma[index + 1]) / 2) index++;
  return index;
}

function packFastColor(rgba, mode, resized) {
  const {fastWidth,fastHeight,block,blockWidth,bits,tileRangeBytes,lumaBytes,fastChromaBytes,offset:rangeOffset} = fastLayout(mode);
  const rgb = resized ?? resizeRGB(rgba, fastWidth, fastHeight);
  const payload = new Uint8Array(tileRangeBytes + lumaBytes + fastChromaBytes);
  const luminance = new Uint8Array(fastWidth * fastHeight);
  for (let i = 0; i < tileRangeBytes; i += 2) payload[i] = 255;
  for (let i = 0; i < luminance.length; i++) {
    const y = Math.round(.299 * rgb[3*i] + .587 * rgb[3*i+1] + .114 * rgb[3*i+2]);
    luminance[i] = y;
    const offset = rangeOffset(i % fastWidth, Math.floor(i / fastWidth));
    payload[offset] = Math.min(payload[offset], y);
    payload[offset + 1] = Math.max(payload[offset + 1], y);
  }
  const levels = (1 << bits) - 1;
  for (let i = 0; i < luminance.length; i++) {
    const offset = rangeOffset(i % fastWidth, Math.floor(i / fastWidth));
    const low = payload[offset], range = Math.max(1, payload[offset + 1] - low);
    const value = Math.round((luminance[i] - low) * levels / range);
    const bit = i * bits, byte = tileRangeBytes + (bit >> 3), shift = 16 - bits - (bit & 7);
    payload[byte] |= (value << shift) >> 8;
    if ((bit & 7) > 8 - bits) payload[byte + 1] |= (value << shift) & 255;
  }
  const quantize = mode >= 10 ? quantizeVivid : value => Math.max(0, Math.min(15, Math.round(value / 18) + 8));
  for (let by = 0; by < fastHeight; by += block) {
    for (let bx = 0; bx < fastWidth; bx += blockWidth) {
      let cb = 0, cr = 0;
      for (let dy = 0; dy < block; dy++) {
        for (let dx = 0; dx < blockWidth; dx++) {
          const i = (by + dy) * fastWidth + bx + dx, y = luminance[i];
          cb += (rgb[3*i+2] - y) / 1.772;
          cr += (rgb[3*i] - y) / 1.402;
        }
      }
      payload[tileRangeBytes + lumaBytes + (by / block) * (fastWidth / blockWidth) + bx / blockWidth] =
        (quantize(cb / (block * blockWidth)) << 4) | quantize(cr / (block * blockWidth));
    }
  }
  return payload;
}

function unpackFastColor(payload, seq, mode) {
  const {fastWidth,fastHeight,block,blockWidth,bits,tileRangeBytes:rangeBytes,lumaBytes,fastChromaBytes,offset:rangeOffset} = fastLayout(mode);
  if (payload.length !== rangeBytes + lumaBytes + fastChromaBytes) {
    throw Error('Invalid fast color frame');
  }
  const data = new Uint8ClampedArray(fastWidth * fastHeight * 4);
  const levels = (1 << bits) - 1;
  const chromaValue = mode >= 10 ? index => vividChroma[index] * (mode === 11 ? .9 : 1) : index => (index - 8) * 18;
  for (let i = 0; i < rangeBytes; i += 2) {
    if (payload[i] > payload[i + 1]) throw Error('Invalid brightness range');
  }
  for (let py = 0; py < fastHeight; py++) {
    for (let px = 0; px < fastWidth; px++) {
      const i = py * fastWidth + px, bit = i * bits;
      const offset = rangeOffset(px, py);
      const low = payload[offset], range = payload[offset + 1] - low;
      const byte = rangeBytes + (bit >> 3), shift = 16 - bits - (bit & 7);
      const value = (((payload[byte] << 8) | payload[byte + 1]) >> shift) & levels;
      const y = low + value * range / levels;
      const chroma = payload[rangeBytes + lumaBytes + Math.floor(py / block) * (fastWidth / blockWidth) + Math.floor(px / blockWidth)];
      const cb = chromaValue(chroma >> 4), cr = chromaValue(chroma & 15);
      data[4*i] = y + 1.402 * cr;
      data[4*i+1] = y - .344136 * cb - .714136 * cr;
      data[4*i+2] = y + 1.772 * cb;
      data[4*i+3] = 255;
    }
  }
  return {seq, w:fastWidth, h:fastHeight, data, mode, bytes:payload.length};
}

function prepare(rgba,seq,color=false){const plain=new Uint8Array(391);new DataView(plain.buffer).setUint32(0,seq);let mode=0,payload;
if(color==='fast'||color==='detail'||color==='vivid'||color==='light'){mode=color==='light'?11:color==='vivid'?10:color==='detail'?9:8;payload=packFastColor(rgba,mode)}
else if(color==='rgb'){for(const [w,h] of [[64,48],[32,24],[16,12]]){const rgb=resizeRGB(rgba,w,h),compressed=lzPack(filterRGB(rgb,w));if(compressed.length+2<=384){mode=5;payload=new Uint8Array(compressed.length+2);payload.set([w,h]);payload.set(compressed,2);break}const runs=[w,h];for(let i=0;i<w*h;){let count=1;while(count<255&&i+count<w*h&&rgb[(i+count)*3]===rgb[i*3]&&rgb[(i+count)*3+1]===rgb[i*3+1]&&rgb[(i+count)*3+2]===rgb[i*3+2])count++;runs.push(count,rgb[i*3],rgb[i*3+1],rgb[i*3+2]);i+=count}if(runs.length<=384){mode=3;payload=Uint8Array.from(runs);break}}if(!payload){mode=4;payload=resizeRGB(rgba,12,9)}}
else if(color){const values=new Uint8Array(3072);for(let i=0;i<3072;i++)values[i]=(rgba[i*4]>=128?4:0)|(rgba[i*4+1]>=128?2:0)|(rgba[i*4+2]>=128?1:0);const runs=[];for(let i=0;i<values.length;){let count=1;while(count<255&&i+count<values.length&&values[i+count]===values[i])count++;runs.push(count,values[i]);i+=count}if(runs.length<=384){mode=1;payload=Uint8Array.from(runs)}else{mode=2;payload=new Uint8Array(288);for(let y=0;y<24;y++)for(let x=0;x<32;x++){let r=0,g=0,b=0;for(let dy=0;dy<2;dy++)for(let dx=0;dx<2;dx++){const j=((y*2+dy)*64+x*2+dx)*4;r+=rgba[j];g+=rgba[j+1];b+=rgba[j+2]}const v=(r>=512?4:0)|(g>=512?2:0)|(b>=512?1:0),i=y*32+x;for(let k=0;k<3;k++)payload[(i*3+k)>>3]|=((v>>(2-k))&1)<<(7-(i*3+k)%8)}}}
else{payload=new Uint8Array(384);for(let i=0;i<3072;i++){const j=i*4;if(rgba[j]*77+rgba[j+1]*150+rgba[j+2]*29>=32768)payload[i>>3]|=1<<(7-i%8)}}plain[4]=mode;new DataView(plain.buffer).setUint16(5,payload.length);plain.set(payload,7);return plain}
function restore(plain){if(plain.length!==391)throw Error('Invalid image');const mode=plain[4],length=new DataView(plain.buffer,plain.byteOffset,plain.byteLength).getUint16(5),payload=plain.subarray(7,7+length);if(length>384||mode>11)throw Error('Invalid image');if(mode>=7)return unpackFastColor(payload,new DataView(plain.buffer,plain.byteOffset).getUint32(0),mode);if(mode===6){if(length<4||payload[1]<1||payload[1]>32||payload[0]>=payload[1]||payload[2]>8||((payload[2]>=2&&payload[2]<=4)&&payload[1]!==2)||(payload[2]>=5&&payload[1]%2!==0)||(payload[2]>=7&&payload[1]!==2))throw Error('Invalid image part');return {seq:new DataView(plain.buffer,plain.byteOffset).getUint32(0),part:payload[0],total:payload[1],encoding:payload[2],chunk:payload.slice(3),fragment:true}}if(mode>=3){let w=12,h=9,rgb;if(mode===5){w=payload[0];h=payload[1];if(![[64,48],[32,24],[16,12]].some(([a,b])=>a===w&&b===h))throw Error('Invalid compressed dimensions');rgb=filterRGB(lzUnpack(payload.subarray(2),w*h*3),w,true)}else if(mode===4){if(length!==324)throw Error('Invalid RGB length');rgb=payload}else{w=payload[0];h=payload[1];if(![[64,48],[32,24],[16,12]].some(([a,b])=>a===w&&b===h)||(length-2)%4)throw Error('Invalid RGB runs');rgb=new Uint8Array(w*h*3);let count=0;for(let i=2;i<length;i+=4){const run=payload[i];if(!run||count+run>w*h)throw Error('Invalid RGB run');for(let j=0;j<run;j++)rgb.set(payload.subarray(i+1,i+4),(count++)*3)}if(count!==w*h)throw Error('Incomplete RGB frame')}const data=new Uint8ClampedArray(w*h*4);for(let i=0;i<w*h;i++)data.set([rgb[i*3],rgb[i*3+1],rgb[i*3+2],255],i*4);return {seq:new DataView(plain.buffer,plain.byteOffset).getUint32(0),w,h,data,mode,bytes:length}}const w=mode===2?32:64,h=mode===2?24:48,values=[];if(mode===1){if(length%2)throw Error('Invalid runs');for(let i=0;i<length;i+=2){if(!payload[i]||payload[i+1]>7||values.length+payload[i]>3072)throw Error('Invalid runs');for(let n=0;n<payload[i];n++)values.push(payload[i+1])}if(values.length!==3072)throw Error('Incomplete image')}else if(length!==(mode===0?384:288))throw Error('Invalid image length');const data=new Uint8ClampedArray(w*h*4);for(let i=0;i<w*h;i++){let v;if(mode===0){v=((payload[i>>3]>>(7-i%8))&1)*255;data.set([v,v,v,255],i*4)}else{if(mode===1)v=values[i];else{v=0;for(let k=0;k<3;k++)v=(v<<1)|((payload[(i*3+k)>>3]>>(7-(i*3+k)%8))&1)}data.set([v&4?255:0,v&2?255:0,v&1?255:0,255],i*4)}}return {seq:new DataView(plain.buffer,plain.byteOffset).getUint32(0),w,h,data,mode,bytes:length}}
function preview(rgba,seq,color){return restore(prepare(rgba,seq,color))}
async function encrypt(rgba,seq,k,color=false){return seal(prepare(rgba,seq,color),k)}
async function seal(plain,k){if(k===null&&root.PulseNativeCrypto)return root.PulseNativeCrypto.seal(plain);const iv=crypto.getRandomValues(new Uint8Array(12)),cipher=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:AAD},k,plain)),packet=new Uint8Array(LENGTH);packet.set(iv);packet.set(cipher,12);return packet}
async function decrypt(packet,k){if(packet.length!==LENGTH)throw Error('Incomplete frame');let plain;try{plain=k===null&&root.PulseNativeCrypto?await root.PulseNativeCrypto.open(packet):new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:packet.slice(0,12),additionalData:AAD},k,packet.slice(12)))}catch{throw Error('Frame unreadable - hold steady')};return restore(plain)}
function encode(packet){const bits=new Uint8Array(N*N);for(let i=0;i<packet.length;i++){const word=new Uint8Array(13);DATA.forEach((p,b)=>word[p]=(packet[i]>>(7-b))&1);for(const parity of [1,2,4,8])for(let p=1;p<=12;p++)if(p&parity)word[parity]^=word[p];for(let p=1;p<=12;p++)bits[(p-1)*LENGTH+i]=word[p]}return bits}
function decode(bits){const packet=new Uint8Array(LENGTH);let corrected=0;for(let i=0;i<LENGTH;i++){const word=new Uint8Array(13);let syndrome=0;for(let p=1;p<=12;p++){word[p]=bits[(p-1)*LENGTH+i];if(word[p])syndrome^=p}if(syndrome){if(syndrome>12)throw Error('Grid blurred - hold steady');word[syndrome]^=1;corrected++}DATA.forEach(p=>packet[i]=(packet[i]<<1)|word[p])}return {packet,corrected}}
// Gray ordering makes adjacent brightness errors flip only one of the two bits.
const graySymbols = [0, 1, 3, 2];
const grayPaint = ['black', '#555555', '#aaaaaa', 'white'];
const swatchX = [310,370,430,490];
const leftSwatches = [100,140,180,220];
const rightSwatches = [580,620,660,700];
const swatchGroups = [leftSwatches,swatchX,rightSwatches];
const swatchY = [45, 755];
const alignmentDots = [[52,102],[748,102],[748,698],[52,698]];
const dotHalfSize = 9;

function draw(ctx, packet) {
  if (ctx.canvas.width !== 800) ctx.canvas.width = 800;
  if (ctx.canvas.height !== 800) ctx.canvas.height = 800;
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, 800, 800);
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = colors[i];
    ctx.fillRect(i % 2 ? 740 : 20, i > 1 ? 740 : 20, 40, 40);
  }
  ctx.fillStyle = 'black';
  for (const [x,y] of alignmentDots) {
    ctx.fillRect(x-dotHalfSize,y-dotHalfSize,2*dotHalfSize,2*dotHalfSize);
  }
  if (Array.isArray(packet)) {
    const [upper, lower] = packet.map(encode);
    const levels = new Uint8Array(N * N);
    for (let i = 0; i < levels.length; i++) {
      levels[i] = graySymbols[(upper[i] << 1) | lower[i]];
    }
    for (let level = 0; level < 3; level++) {
      ctx.fillStyle = grayPaint[level];
      for (const y of swatchY) for (const group of swatchGroups) ctx.fillRect(group[level] - 18,y - 16,36,32);
      for (let y = 0; y < N; y++) {
        for (let x = 0; x < N; ) {
          if (levels[y * N + x] !== level) { x++; continue; }
          const start = x++;
          while (x < N && levels[y * N + x] === level) x++;
          ctx.fillRect(START + start * CELL, START + y * CELL, (x - start) * CELL, CELL);
        }
      }
    }
    // Outline the white swatch so the reference is visible on the white border.
    ctx.fillStyle = 'black';
    for (const y of swatchY) for (const group of swatchGroups) ctx.fillRect(group[3] - 18,y - 16,36,32);
    ctx.fillStyle = 'white';
    for (const y of swatchY) for (const group of swatchGroups) ctx.fillRect(group[3] - 16,y - 14,32,28);
    return;
  }
  ctx.fillStyle = 'black';
  const bits = encode(packet);
  for (let i = 0; i < bits.length; i++) {
    if (bits[i]) ctx.fillRect(START + i % N * CELL, START + Math.floor(i / N) * CELL, CELL, CELL);
  }
}
const DEV_KEY='00112233445566778899aabbccddeeff';
function classify(r,g,b){return r>90&&r>g*1.55&&r>b*1.55?1:g>80&&g>r*1.4&&g>b*1.3?2:b>90&&b>r*1.5&&b>g*1.25?3:r>100&&g>100&&r>b*1.5&&g>b*1.5?4:0}
function refine(image,points){return points.map((point,index)=>{const label=[1,2,4,3][index],radius=Math.max(10,Math.min(90,Math.sqrt(point.area||30)*2.7+7));let sx=0,sy=0,n=0;for(let y=Math.max(0,Math.floor(point.y-radius));y<Math.min(image.height,point.y+radius);y++)for(let x=Math.max(0,Math.floor(point.x-radius));x<Math.min(image.width,point.x+radius);x++){const j=(y*image.width+x)*4;if(classify(image.data[j],image.data[j+1],image.data[j+2])===label){sx+=x+.5;sy+=y+.5;n++}}if(n<30)throw Error('Corner moved');return {x:sx/n,y:sy/n,area:n/9}})}
function markers(image,prior){if(prior){try{return refine(image,prior)}catch{}}const step=3,w=Math.floor(image.width/step),h=Math.floor(image.height/step),labels=new Uint8Array(w*h);for(let y=0;y<h;y++)for(let x=0;x<w;x++){const j=((y*step+1)*image.width+x*step+1)*4,r=image.data[j],g=image.data[j+1],b=image.data[j+2];labels[y*w+x]=classify(r,g,b)}
 const best=Array(4).fill(null),visited=new Uint8Array(labels.length),queue=new Int32Array(labels.length);for(let i=0;i<labels.length;i++){const label=labels[i];if(!label||visited[i])continue;let head=0,tail=1,sumX=0,sumY=0,minX=w,maxX=0,minY=h,maxY=0;queue[0]=i;visited[i]=1;while(head<tail){const p=queue[head++],x=p%w,y=Math.floor(p/w);sumX+=x;sumY+=y;minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);for(const q of [x>0?p-1:-1,x+1<w?p+1:-1,y>0?p-w:-1,y+1<h?p+w:-1])if(q>=0&&!visited[q]&&labels[q]===label){visited[q]=1;queue[tail++]=q}}const bw=maxX-minX+1,bh=maxY-minY+1;if(tail>=9&&bw/bh>.45&&bw/bh<2.2&&tail/(bw*bh)>.55&&(!best[label-1]||tail>best[label-1].area))best[label-1]={x:sumX/tail*step+1.5,y:sumY/tail*step+1.5,area:tail}}
 if(best.some(p=>!p))throw Error('Fit all four colored corners in view');return refine(image,[best[0],best[1],best[3],best[2]])}
function findAlignmentDots(image, projectPoint) {
  const points = [];
  for (const [x,y] of alignmentDots) {
    function sample(dx, dy) {
      const p = projectPoint(x+dx,y+dy);
      const ix = Math.round(p.x), iy = Math.round(p.y);
      if (ix < 0 || ix >= image.width || iy < 0 || iy >= image.height) return null;
      const i = (iy*image.width+ix)*4;
      return (image.data[i]+image.data[i+1]+image.data[i+2])/3;
    }
    const surround = [[-18,-18],[18,-18],[18,18],[-18,18]].map(([dx,dy]) => sample(dx,dy));
    if (surround.some(value => value === null)) return null;
    const bright = surround.reduce((sum,value) => sum+value,0)/4;
    const threshold = bright*.62;
    let sumX=0, sumY=0, count=0, edge=0;
    for (let dy=-15;dy<=15;dy+=2) {
      for (let dx=-15;dx<=15;dx+=2) {
        const value=sample(dx,dy);
        if (value === null) return null;
        if (value >= threshold) continue;
        sumX+=dx;sumY+=dy;count++;
        if (Math.abs(dx)===15 || Math.abs(dy)===15) edge++;
      }
    }
    if (count<40 || count>130 || edge>4) return null;
    const dx=sumX/count,dy=sumY/count;
    if (Math.abs(dx)>7 || Math.abs(dy)>7) return null;
    points.push(projectPoint(x+dx,y+dy));
  }
  return points;
}

function gridProjection(image, tracker) {
  const corners = markers(image,tracker?.corners);
  if (tracker) tracker.corners=corners;
  let area=0;
  for (let i=0;i<4;i++) {
    const a=corners[i],b=corners[(i+1)%4];
    area+=a.x*b.y-a.y*b.x;
  }
  if (area<20000) throw Error('Move closer and keep the full grid visible');
  const map=root.PulseCodec.project(corners);
  return {corners,projectPoint:(x,y) => map((x-40)/720,(y-40)/720)};
}

function read(image, tracker) {
  const {corners,projectPoint}=gridProjection(image,tracker);
  return sampleGrid(image,corners,projectPoint);
}

function sampleGrid(image,corners,projectPoint) {
  function shade(x,y) {
    const p=projectPoint(x,y),ix=Math.round(p.x),iy=Math.round(p.y);
    if (ix<0||iy<0||ix>=image.width||iy>=image.height) throw Error('Grid outside camera view');
    const j=(iy*image.width+ix)*4;
    return (image.data[j]+image.data[j+1]+image.data[j+2])/3;
  }

  function measureRail(xs, y) {
    const rail = xs.map(x =>
      (shade(x,y) + shade(x-8,y) + shade(x+8,y) + shade(x,y-8) + shade(x,y+8)) / 5);
    if (!rail.slice(1).every((value,i) => value - rail[i] >= 12)) return null;
    return rail.slice(0,3).map((value,i) => (value + rail[i+1]) / 2);
  }
  // Legacy frames have only the center swatches. Use both side rails where available.
  const middle = swatchY.map(y => measureRail(swatchX,y));
  const left = swatchY.map(y => measureRail(leftSwatches,y));
  const right = swatchY.map(y => measureRail(rightSwatches,y));
  const spatial = Boolean((left[0] || right[0]) && (left[1] || right[1]) &&
    (left[0] || left[1]) && (right[0] || right[1]));
  const topLeft = spatial ? left[0] ?? left[1] : middle[0] ?? middle[1];
  const bottomLeft = spatial ? left[1] ?? left[0] : middle[1] ?? middle[0];
  const topRight = spatial ? right[0] ?? right[1] : topLeft;
  const bottomRight = spatial ? right[1] ?? right[0] : bottomLeft;
  const fourLevels = Boolean(topLeft);
  const upper = new Uint8Array(N * N);
  const lower = fourLevels ? new Uint8Array(N * N) : null;
  let white = 0;
  if (!fourLevels) {
    for (const [x,y] of [[90,68],[400,68],[710,68],[68,400],[732,400]]) white += shade(x,y) / 5;
  }
  for (let row = 0; row < N; row++) {
    const y = START + (row + .5) * CELL;
    const fraction = (y - swatchY[0]) / (swatchY[1] - swatchY[0]);
    const thresholds = fourLevels ? topLeft.map((v,i) => v + (bottomLeft[i] - v)*fraction) : null;
    // The average x positions of the left and right reference groups are 160 and 640.
    const steps = spatial ? topRight.map((v,i) =>
      (v + (bottomRight[i] - v)*fraction - thresholds[i]) * CELL / 480) : null;
    if (steps) for (let i = 0; i < 3; i++) thresholds[i] += steps[i] * ((START + CELL/2 - 160)/CELL);
    for (let col = 0; col < N; col++) {
      const x = START + (col + .5) * CELL, i = row * N + col;
      const value = (shade(x-1,y) + shade(x,y) + shade(x+1,y)) / 3;
      if (thresholds) {
        const level = value < thresholds[0] ? 0 : value < thresholds[1] ? 1 : value < thresholds[2] ? 2 : 3;
        const symbol = graySymbols[level];
        upper[i] = symbol >> 1;
        lower[i] = symbol & 1;
        if (steps) { thresholds[0] += steps[0]; thresholds[1] += steps[1]; thresholds[2] += steps[2]; }
      } else {
        upper[i] = value < white * .52 ? 1 : 0;
      }
    }
  }
  const first = decode(upper);
  if (!lower) return {...first, corners};
  const second = decode(lower);
  return {packets:[first.packet, second.packet], corrected:first.corrected + second.corrected, corners};
}

async function readFrame(result, key, state) {
  if (!result.packets) return assemble(state, await decrypt(result.packet, key));
  const [upper, lower] = await Promise.all(result.packets.map(packet => decrypt(packet, key)));
  if (!upper.fragment || !lower.fragment || upper.encoding < 2 ||
      lower.encoding !== upper.encoding || upper.seq !== lower.seq ||
      upper.total !== lower.total || upper.part % 2 !== 0 || lower.part !== upper.part + 1) {
    throw Error('Image changed during camera capture');
  }
  assemble(state, upper);
  return assemble(state, lower);
}

async function readAlignedFrame(image,key,state,tracker) {
  const {corners,projectPoint}=gridProjection(image,tracker);
  const decodeAt = async projection => {
    const result=sampleGrid(image,corners,projection);
    return {result,frame:await readFrame(result,key,state)};
  };
  const alignedProjection = () => {
    const dots=findAlignmentDots(image,projectPoint);
    if (!dots) return null;
    const map=root.PulseCodec.project(dots);
    return (x,y) => map((x-52)/696,(y-102)/596);
  };
  if (tracker.prefersDots) {
    const aligned=alignedProjection();
    if (aligned) {
      try { return await decodeAt(aligned); } catch {}
    }
    const decoded=await decodeAt(projectPoint);
    tracker.prefersDots=false;
    return decoded;
  }
  try {
    return await decodeAt(projectPoint);
  } catch (error) {
    const aligned=alignedProjection();
    if (!aligned) throw error;
    const decoded=await decodeAt(aligned);
    tracker.prefersDots=true;
    return decoded;
  }
}

async function sealPart(payload, seq, part, total, encoding, key) {
  const plain = new Uint8Array(391);
  const header = new DataView(plain.buffer);
  header.setUint32(0, seq);
  plain[4] = 6;
  header.setUint16(5, payload.length + 3);
  plain.set([part, total, encoding], 7);
  plain.set(payload, 10);
  return seal(plain, key);
}

async function packets(rgba, seq, key, color) {
  if (color !== 'rgb' || preview(rgba,seq,color).w === 64) {
    return [await encrypt(rgba,seq,key,color)];
  }
  const raw = resizeRGB(rgba,64,48), compressed = lzPack(filterRGB(raw,64));
  const useCompressed = compressed.length < raw.length;
  const bytes = useCompressed ? compressed : raw, total = Math.ceil(bytes.length / 381);
  return Promise.all(Array.from({length:total}, (_, part) =>
    sealPart(bytes.subarray(part * 381,(part + 1) * 381),seq,part,total,useCompressed ? 1 : 0,key)));
}

function rgbImage(rgb, seq, w, h, bytes=rgb.length) {
  if (rgb.length !== w * h * 3) throw Error('Invalid full-resolution image');
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    data[i*4] = rgb[i*3];
    data[i*4+1] = rgb[i*3+1];
    data[i*4+2] = rgb[i*3+2];
    data[i*4+3] = 255;
  }
  return {seq,w,h,data,mode:6,bytes};
}

// Each tile gets four local RGB colors. Every pixel retains its own palette index.
function paletteLayout(side) {
  const tileWidth = side / 4, tileHeight = side === 52 ? 26 : 12;
  const tiles = 4 * (side / tileHeight), paletteBytes = tiles * 8;
  return {side,tileWidth,tileHeight,tiles,paletteBytes,frameBytes:paletteBytes + side*side/4};
}

function paletteDistance(rgb, index, color) {
  const r = rgb[index] - color[0], g = rgb[index + 1] - color[1], b = rgb[index + 2] - color[2];
  return 2*r*r + 4*g*g + b*b;
}

function nearestPaletteColor(rgb, index, palette) {
  let best = 0, distance = Infinity;
  for (let n = 0; n < palette.length; n++) {
    const candidate = paletteDistance(rgb,index,palette[n]);
    if (candidate < distance) { best = n; distance = candidate; }
  }
  return best;
}

function rgb565(color) {
  return (Math.round(color[0]*31/255) << 11) | (Math.round(color[1]*63/255) << 5) |
    Math.round(color[2]*31/255);
}

function fromRGB565(value) {
  return [(value >> 11)*255/31, ((value >> 5) & 63)*255/63, (value & 31)*255/31];
}

function packSquarePalette(rgb, side) {
  const {tileWidth,tileHeight,tiles,paletteBytes,frameBytes} = paletteLayout(side);
  const packed = new Uint8Array(frameBytes);
  const view = new DataView(packed.buffer);
  for (let tile = 0; tile < tiles; tile++) {
    const left = (tile % 4) * tileWidth, top = Math.floor(tile / 4) * tileHeight;
    const indices = [], mean = [0,0,0];
    for (let y = top; y < top + tileHeight; y++) {
      for (let x = left; x < left + tileWidth; x++) {
        const index = (y * side + x) * 3;
        indices.push(index);
        for (let c=0;c<3;c++) mean[c] += rgb[index+c] / (tileWidth * tileHeight);
      }
    }

    const palette = [];
    for (let n=0;n<4;n++) {
      let farthest = indices[0], largest = -1;
      for (const index of indices) {
        const reference = n ? palette[nearestPaletteColor(rgb,index,palette)] : mean;
        const distance = paletteDistance(rgb,index,reference);
        if (distance > largest) { farthest = index; largest = distance; }
      }
      palette.push([rgb[farthest],rgb[farthest+1],rgb[farthest+2]]);
    }
    for (let pass=0;pass<2;pass++) {
      const sums = Array.from({length:4}, () => [0,0,0,0]);
      for (const index of indices) {
        const sum = sums[nearestPaletteColor(rgb,index,palette)];
        for (let c=0;c<3;c++) sum[c] += rgb[index+c];
        sum[3]++;
      }
      for (let n=0;n<4;n++) {
        if (sums[n][3]) palette[n] = sums[n].slice(0,3).map(sum => sum / sums[n][3]);
      }
    }

    for (let n=0;n<4;n++) {
      const entry = rgb565(palette[n]);
      view.setUint16(tile * 8 + n * 2, entry);
      palette[n] = fromRGB565(entry);
    }
    for (const index of indices) {
      const pixel = index / 3;
      packed[paletteBytes + (pixel >> 2)] |= nearestPaletteColor(rgb,index,palette) << (6 - 2 * (pixel & 3));
    }
  }
  return packed;
}

function decodeSquarePalette(bytes, seq, side) {
  const {tileWidth,tileHeight,tiles,paletteBytes,frameBytes} = paletteLayout(side);
  if (bytes.length !== frameBytes) throw Error('Invalid square palette image');
  const view = new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const palette = Array.from({length:tiles*4}, (_,i) => fromRGB565(view.getUint16(i*2)));
  const data = new Uint8ClampedArray(side * side * 4);
  for (let i=0;i<side*side;i++) {
    const tile = Math.floor((i % side) / tileWidth) +
      4 * Math.floor(Math.floor(i / side) / tileHeight);
    const index = (bytes[paletteBytes + (i >> 2)] >> (6 - 2 * (i & 3))) & 3;
    const color = palette[tile*4 + index];
    data.set([color[0],color[1],color[2],255],i*4);
  }
  return {seq,w:side,h:side,data,mode:6,bytes:bytes.length};
}

async function paletteRGBFrame(rgba, seq, key, sourceWidth=64, side=48) {
  const bytes = packSquarePalette(resizeRGB(rgba,side,side,sourceWidth,true),side);
  const mid = bytes.length / 2, encoding = side === 52 ? 8 : 7;
  const fragments = await Promise.all([
    sealPart(bytes.subarray(0,mid),seq,0,2,encoding,key),
    sealPart(bytes.subarray(mid),seq,1,2,encoding,key)
  ]);
  return {packets:[fragments],image:decodeSquarePalette(bytes,seq,side)};
}

async function squareRGBFrame(rgba, seq, key, sourceWidth) {
  const rgb = resizeRGB(rgba,48,48,sourceWidth,true);
  const compressed = lzPack(filterRGB(rgb,48));
  const useCompressed = compressed.length < rgb.length;
  const bytes = useCompressed ? compressed : rgb;
  // Each four-level grid carries exactly two fragments from the same image.
  const total = 2 * Math.ceil(bytes.length / 762);
  const chunkSize = Math.ceil(bytes.length / total);
  const fragments = await Promise.all(Array.from({length:total}, (_, part) =>
    sealPart(bytes.subarray(part * chunkSize,(part + 1) * chunkSize),
      seq,part,total,useCompressed ? 6 : 5,key)));
  const packets = [];
  for (let part = 0; part < total; part += 2) packets.push(fragments.slice(part,part+2));
  return {packets,image:rgbImage(rgb,seq,48,48,bytes.length)};
}

async function pairedFrame(rgba, seq, key, square=false, sourceWidth=64, fineColor=false) {
  const encoding = fineColor ? 4 : square ? 3 : 2, mode = fineColor ? 14 : square ? 13 : 12;
  const width = 48, halfHeight = square ? 24 : 20, pixelsPerHalf = width * halfHeight;
  const rgb = resizeRGB(rgba, width, halfHeight * 2, sourceWidth, square);
  const parts = [0, 1].map(part => {
    const start = part * pixelsPerHalf * 3;
    return packFastColor(rgba, mode, rgb.subarray(start, start + pixelsPerHalf * 3));
  });
  const packets = await Promise.all(parts.map((payload, part) =>
    sealPart(payload,seq,part,2,encoding,key)));
  return {packets, image:joinPairedFrame(parts, seq, encoding)};
}

function joinPairedFrame(parts, seq, encoding) {
  const mode = encoding === 4 ? 14 : encoding === 3 ? 13 : 12;
  const top = unpackFastColor(parts[0], seq, mode), bottom = unpackFastColor(parts[1], seq, mode);
  const data = new Uint8ClampedArray(top.data.length + bottom.data.length);
  data.set(top.data);
  data.set(bottom.data, top.data.length);
  return {...top, h:top.h + bottom.h, data, bytes:top.bytes + bottom.bytes};
}
function assemble(state, f) {
  if (!f.fragment) {
    state.seq = null;
    state.parts = null;
    return f;
  }
  if (state.seq !== f.seq || state.total !== f.total || state.encoding !== f.encoding) {
    state.seq = f.seq;
    state.total = f.total;
    state.encoding = f.encoding;
    state.parts = Array(f.total).fill(null);
    state.image = null;
  }
  if (state.image) return state.image;
  state.parts[f.part] = f.chunk;
  state.received = state.parts.filter(Boolean).length;
  if (state.received !== f.total) return null;
  if (f.encoding >= 2 && f.encoding <= 4) {
    state.image = joinPairedFrame(state.parts,f.seq,f.encoding);
    return state.image;
  }
  const length = state.parts.reduce((size,part) => size + part.length,0);
  if (length > 10000) throw Error('Image too large');
  const joined = new Uint8Array(length);
  let pos = 0;
  for (const part of state.parts) {
    joined.set(part,pos);
    pos += part.length;
  }
  if (f.encoding === 7 || f.encoding === 8) {
    state.image = decodeSquarePalette(joined,f.seq,f.encoding === 8 ? 52 : 48);
    return state.image;
  }
  const square = f.encoding >= 5, w = square ? 48 : 64, h = 48;
  const compressed = f.encoding === 1 || f.encoding === 6;
  const rgb = compressed ? filterRGB(lzUnpack(joined,w*h*3),w,true) : joined;
  state.image = rgbImage(rgb,f.seq,w,h,length);
  return state.image;
}

async function singleFrame(rgba,seq,k,color) {
  const plain = prepare(rgba,seq,color);
  return {packet:await seal(plain,k), image:restore(plain)};
}
root.PulseCodec.grid={readAlignedFrame,paletteRGBFrame,squareRGBFrame,readFrame,pairedFrame,singleFrame,packets,assemble,preview,DEV_KEY,randomKey,key,encrypt,decrypt,encode,decode,draw,read};
})(typeof globalThis!=='undefined'?globalThis:this);
