(() => {
  const handler = window.webkit?.messageHandlers?.pulseNative;
  if (!handler) return;
  const post = (action, args={}) => handler.postMessage({action,...args});
  const unpack = text => Uint8Array.from(atob(text),char=>char.charCodeAt(0));
  const pack = bytes => btoa(String.fromCharCode(...bytes));
  window.pulseNative = {post};
  // File-backed WebKit builds that omit Web Crypto use the same wire format in CryptoKit.
  if (!globalThis.crypto?.subtle) {
    window.PulseNativeCrypto = {
      seal: async plain => unpack(await post('seal',{data:pack(plain)})),
      open: async packet => unpack(await post('open',{data:pack(packet)}))
    };
  }
})();
