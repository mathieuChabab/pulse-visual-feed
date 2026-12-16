const assert=require('assert'),fs=require('fs'),vm=require('vm');
const codec=require('./codec.js'),qrcode=require('./vendor/qrcode.js'),jsQR=require('./vendor/jsQR.js');
for(const file of ['sender.js','receiver.js','codec.js'])new vm.Script(fs.readFileSync(__dirname+'/'+file,'utf8'));
for(const mode of ['mono','gray']){
 const n=mode==='mono'?3072:768,input=new Uint8ClampedArray(n*4);
 for(let i=0;i<n;i++)input.set([i%256,(i*3)%256,(i*7)%256,255],i*4);
 const payload=codec.pack(input,mode,42),qr=qrcode(0,'M');qr.addData(payload);qr.make();
 const modules=qr.getModuleCount(),cell=6,size=(modules+8)*cell,pixels=new Uint8ClampedArray(size*size*4);pixels.fill(255);
 for(let y=0;y<modules;y++)for(let x=0;x<modules;x++)if(qr.isDark(y,x))for(let dy=0;dy<cell;dy++)for(let dx=0;dx<cell;dx++){let j=(((y+4)*cell+dy)*size+(x+4)*cell+dx)*4;pixels[j]=pixels[j+1]=pixels[j+2]=0}
 const result=jsQR(pixels,size,size);assert(result,'QR detection failed');assert.equal(result.data,payload);
 const decoded=codec.unpack(result.data);assert.equal(decoded.seq,'42');
 for(let i=0;i<n;i++){const j=i*4,luma=(input[j]*77+input[j+1]*150+input[j+2]*29)>>8,v=mode==='mono'?(luma>=128?255:0):(luma>>4)*17;assert.deepEqual(Array.from(decoded.data.slice(j,j+4)),[v,v,v,255])}
 console.log('PASS',mode,'QR encode → image → QR scan → exact reconstructed frame;',modules,'modules');
}
for(const bad of ['hello','P1|X|1|AAAA','P1|M|1|AAAA'])assert.throws(()=>codec.unpack(bad));
console.log('PASS malformed frames rejected; browser scripts parse');
