(function (root) {
  'use strict';
  const curve = {name:'ECDH', namedCurve:'P-256'};
  const prefix = 'P2';
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  function encode(bytes) {
    let output = '', pending = 0, bits = 0;
    for (const byte of new Uint8Array(bytes)) {
      pending = (pending << 8) | byte;
      bits += 8;
      while (bits >= 5) {
        bits -= 5;
        output += alphabet[(pending >>> bits) & 31];
      }
    }
    if (bits) output += alphabet[(pending << (5-bits)) & 31];
    return output;
  }
  function decode(value, length) {
    if (typeof value !== 'string' || value.length !== Math.ceil(length*8/5)) throw Error('Invalid pairing code.');
    const bytes = new Uint8Array(length);
    let pending = 0, bits = 0, offset = 0;
    for (const character of value) {
      const digit = alphabet.indexOf(character);
      if (digit < 0) throw Error('Invalid pairing code.');
      pending = (pending << 5) | digit;
      bits += 5;
      if (bits >= 8) {
        bits -= 8;
        bytes[offset++] = pending >>> bits;
      }
    }
    if (encode(bytes) !== value) throw Error('Invalid pairing code.');
    return bytes;
  }
  const publicKey = value => crypto.subtle.importKey('raw', decode(value,65), curve, false, []);
  const exportPublic = async pair => encode(await crypto.subtle.exportKey('raw',pair.publicKey));
  const pair = () => crypto.subtle.generateKey(curve,false,['deriveKey']);
  const wrappingKey = (privateKey, peer) => crypto.subtle.deriveKey(
    {name:'ECDH',public:peer},privateKey,{name:'AES-GCM',length:256},false,['encrypt','decrypt']
  );
  const settings = (recipient, iv) => ({
    name:'AES-GCM', iv, additionalData:new TextEncoder().encode(prefix + '|' + recipient)
  });

  async function label(value) {
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256',decode(value,65)));
    return Array.from(digest.slice(0,4), byte => byte.toString(16).padStart(2,'0')).join('').toUpperCase();
  }
  async function createReceiver() {
    const keys = await pair();
    const recipient = await exportPublic(keys);
    return {request:prefix+'R:'+recipient, recipient, privateKey:keys.privateKey, label:await label(recipient)};
  }
  function namedRequest(phone, name) {
    const normalized = name.trim().toUpperCase().replace(/[^A-Z0-9 -]/g,'').slice(0,16).trim();
    return normalized ? phone.request+':'+normalized : phone.request;
  }
  async function readRequest(text) {
    const [type,recipient,name='',...extra] = text.split(':');
    if (type !== prefix+'R' || extra.length || !/^[A-Z0-9 -]{0,16}$/.test(name)) {
      throw Error('Show the Pulse phone pairing QR.');
    }
    const id = await label(recipient);
    return {recipient, publicKey:await publicKey(recipient), label:(name.trim() || 'Phone')+' · '+id};
  }
  async function wrap(phone, secret) {
    if (!/^[0-9a-f]{32}$/.test(secret)) throw Error('Invalid session key.');
    const keys = await pair();
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const bytes = Uint8Array.from(secret.match(/../g), byte => parseInt(byte,16));
    const key = await wrappingKey(keys.privateKey,phone.publicKey);
    const sealed = await crypto.subtle.encrypt(settings(phone.recipient,iv),key,bytes);
    return [prefix+'G',await exportPublic(keys),encode(iv),encode(sealed)].join(':');
  }
  async function unwrap(phone, text) {
    const [type,ephemeral,iv,sealed,...extra] = text.split(':');
    if (type !== prefix+'G' || extra.length) return null;
    const key = await wrappingKey(phone.privateKey,await publicKey(ephemeral));
    const bytes = await crypto.subtle.decrypt(settings(phone.recipient,decode(iv,12)),key,decode(sealed,32));
    return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2,'0')).join('');
  }

  function draw(canvas, text) {
    const code = root.qrcode(0,'M');
    code.addData(text,'Alphanumeric');
    code.make();
    const size = code.getModuleCount();
    const scale = Math.floor(canvas.width/(size+8));
    const offset = Math.floor((canvas.width-size*scale)/2);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.fillStyle = '#000';
    for (let row=0;row<size;row++) {
      for (let col=0;col<size;col++) {
        if (code.isDark(row,col)) ctx.fillRect(offset+col*scale,offset+row*scale,scale,scale);
      }
    }
  }
  function scan(video, canvas) {
    if (!video.videoWidth || video.readyState < 2) return null;
    const scale = Math.min(1,1280/video.videoWidth);
    const width = Math.round(video.videoWidth*scale);
    const height = Math.round(video.videoHeight*scale);
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    const ctx = canvas.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(video,0,0,canvas.width,canvas.height);
    const pixels = ctx.getImageData(0,0,canvas.width,canvas.height);
    return root.jsQR(pixels.data,pixels.width,pixels.height,{inversionAttempts:'dontInvert'})?.data;
  }

  const api = {createReceiver, namedRequest, readRequest, wrap, unwrap, draw, scan};
  root.PulsePairing = api;
  if (typeof module !== 'undefined') module.exports = api;
})(globalThis);
