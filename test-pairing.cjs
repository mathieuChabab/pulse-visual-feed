const assert = require('node:assert/strict');
const {webcrypto} = require('node:crypto');
globalThis.crypto = webcrypto;
globalThis.qrcode = require('./vendor/qrcode.js');
const jsQR = require('./vendor/jsQR.js');
const pairing = require('./pairing.js');
const {grid} = require('./codec.js');

function acrossCamera(text) {
  const width = 160;
  const data = new Uint8ClampedArray(width * width * 4);
  const context = {
    fillRect(x,y,w,h) {
      for (let row=y;row<y+h;row++) {
        for (let col=x;col<x+w;col++) {
          const level = this.fillStyle === '#fff' ? 255 : 0;
          data.set([level,level,level,255], (row*width+col)*4);
        }
      }
    }
  };
  pairing.draw({width,height:width,getContext:()=>context}, text);
  return jsQR(data,width,width,{inversionAttempts:'dontInvert'}).data;
}

(async () => {
  const phone = await pairing.createReceiver();
  const otherPhone = await pairing.createReceiver();
  const request = await pairing.readRequest(acrossCamera(phone.request));
  assert.equal(request.label,'Phone · '+phone.label);
  const named = await pairing.readRequest(acrossCamera(pairing.namedRequest(phone,'My iPhone')));
  assert.equal(named.label,'MY IPHONE · '+phone.label);
  assert.equal(named.recipient,request.recipient);
  const initial = grid.randomKey();
  const approval = acrossCamera(await pairing.wrap(request,initial));
  assert(!approval.includes(initial));
  assert.equal(await pairing.unwrap(phone,approval),initial);
  await assert.rejects(pairing.unwrap(otherPhone,approval));
  const fields = approval.split(':');
  fields[3] = (fields[3][0] === 'A' ? 'B' : 'A') + fields[3].slice(1);
  await assert.rejects(pairing.unwrap(phone,fields.join(':')));

  const rotated = grid.randomKey();
  const secondRequest = await pairing.readRequest(otherPhone.request);
  const updated = await pairing.wrap(secondRequest,rotated);
  assert.equal(await pairing.unwrap(otherPhone,updated),rotated);
  await assert.rejects(pairing.unwrap(phone,updated));
  const pixels = new Uint8ClampedArray(64*48*4).fill(255);
  const frame = await grid.encrypt(pixels,42,await grid.key(rotated));
  await assert.rejects(grid.decrypt(frame,await grid.key(initial)));
  assert.equal((await grid.decrypt(frame,await grid.key(rotated))).seq,42);
  console.log('PASS optical QR pairing, wrong-phone and tampered approvals, and key rotation');
})().catch(error => { console.error(error); process.exitCode=1; });
