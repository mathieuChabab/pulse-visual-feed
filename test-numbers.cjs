const assert=require('assert'),codec=require('./codec.js'),qrcode=require('./vendor/qrcode.js'),jsQR=require('./vendor/jsQR.js');
const width=800,height=800,data=new Uint8ClampedArray(width*height*4);data.fill(255);
const context={fillRect(x,y,w,h){for(let yy=y;yy<y+h;yy++)for(let xx=x;xx<x+w;xx++){const j=(yy*width+xx)*4;data[j]=data[j+1]=data[j+2]=0}}};
const digits=Array.from({length:192},(_,i)=>i%10);codec.drawDigits(context,digits);for(const x of [12,764])for(const y of [12,764])context.fillRect(x,y,24,24);
const code=qrcode(4,'M');code.addData(`P2|17|${codec.checksum(digits)}|284|35|231`);code.make();assert.equal(code.getModuleCount(),33);
for(let y=0;y<33;y++)for(let x=0;x<33;x++)if(code.isDark(y,x))context.fillRect(284+x*7,35+y*7,7,7);
function check(image,name){const qr=jsQR(image.data,image.width,image.height);assert(qr,'Calibration QR missing');const f=codec.readNumbers(image,qr);assert.equal(f.seq,'17');for(let i=0;i<192;i++)assert.equal(f.data[i*4],Math.round(digits[i]*255/9));console.log('PASS numeric board camera decode:',name);return qr}
const qr=check({data,width,height},'untransformed');
const warped=new Uint8ClampedArray(data.length);warped.fill(255);
for(let y=0;y<800;y++)for(let x=0;x<800;x++){const a=.8,b=.03-x*.0001,c=x-20,d=.02,e=.85-y*.0001,f=y-10,det=a*e-b*d,sx=Math.round((c*e-b*f)/det),sy=Math.round((a*f-c*d)/det);if(sx>=0&&sy>=0&&sx<800&&sy<800){const j=(y*800+x)*4,k=(sy*800+sx)*4;warped[j]=data[k];warped[j+1]=data[k+1];warped[j+2]=data[k+2]}}
check({data:warped,width,height},'perspective distortion');
const bad={...qr,data:qr.data.replace(String(codec.checksum(digits)),'0')};assert.throws(()=>codec.readNumbers({data,width,height},bad));console.log('PASS checksum rejects inconsistent number frames');

// The receiver scans only this header crop after acquiring the board.
const ox=250,oy=10,cw=300,ch=285,crop=new Uint8ClampedArray(cw*ch*4);
for(let y=0;y<ch;y++)for(let x=0;x<cw;x++)crop.set(data.subarray(((y+oy)*800+x+ox)*4,((y+oy)*800+x+ox)*4+4),(y*cw+x)*4);
const tracked=jsQR(crop,cw,ch);assert(tracked);for(const p of Object.values(tracked.location)){p.x+=ox;p.y+=oy}
const trackedFrame=codec.readNumbers({data,width,height},tracked);assert.equal(trackedFrame.seq,'17');
for(let i=0;i<192;i++)assert.equal(trackedFrame.data[i*4],Math.round(digits[i]*255/9));
console.log('PASS cropped QR tracking preserves full-board digit coordinates');
