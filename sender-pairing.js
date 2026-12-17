function setupDevicePairing() {
  const devices = new Map();
  const scanCanvas = document.createElement('canvas');
  const camera = $('pairCamera');
  const grant = $('pairGrant');
  const status = $('pairingStatus');
  let pending = null;
  let scanToken = 0;
  let grantToken = 0;
  let grantTimer;
  function hideGrant() {
    grantToken++;
    clearTimeout(grantTimer);
    grant.hidden = true;
    $('hideGrant').hidden = true;
  }

  function broadcastGrant(token) {
    grant.hidden = false;
    $('hideGrant').hidden = false;
    if (document.fullscreenElement !== $('transmitter')) {
      grant.scrollIntoView({block:'center'});
    }
    if ($('holdApproval').checked) return;
    grantTimer = setTimeout(() => {
      if (token !== grantToken) return;
      hideGrant();
      status.textContent = 'Approval sent. Use Resend approval if the phone missed it.';
    }, 3000);
  }

  async function showGrant(phone) {
    hideGrant();
    const current = grantToken;
    try {
      const response = await PulsePairing.wrap(phone,sessionKey);
      if (current !== grantToken || !devices.has(phone.recipient)) return;
      PulsePairing.draw(grant,response);
      status.textContent = 'Allowed '+ phone.label +'. Aim the phone at the entire approval QR.';
      broadcastGrant(current);
    } catch {
      if (current === grantToken) status.textContent = 'Could not create the approval QR. Try showing it again.';
    }
  }

  function updateDevices() {
    const list = $('allowedDevices');
    list.replaceChildren();
    for (const phone of devices.values()) {
      const item = document.createElement('li');
      item.textContent = phone.label + ' ';
      const show = document.createElement('button');
      show.type = 'button';
      show.textContent = 'Resend approval';
      show.onclick = () => showGrant(phone);
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = 'Remove';
      remove.onclick = () => {
        devices.delete(phone.recipient);
        hideGrant();
        sessionKey = PulseCodec.grid.randomKey();
        keyPromise = PulseCodec.grid.key(sessionKey);
        resetTransfer();
        display.clearRect(0,0,display.canvas.width,display.canvas.height);
        updateDevices();
        status.textContent = devices.size
          ? 'Phone removed. Resend approval to each remaining phone.'
          : 'Phone removed. Scan a phone to add a receiver.';
      };
      item.append(show,remove);
      list.append(item);
    }
    $('allowedCount').textContent = devices.size ? '' : 'No phones allowed';
  }

  function review(phone) {
    pending = phone;
    $('approvePhone').hidden = false;
    $('denyPhone').hidden = false;
    status.textContent = 'Allow ' + phone.label + '? Confirm this matches the phone you are holding.';
  }

  $('scanPhone').onclick = async () => {
    const token = ++scanToken;
    pending = null;
    $('approvePhone').hidden = true;
    $('denyPhone').hidden = true;
    hideGrant();
    $('scanPhone').disabled = true;
    $('cancelScan').hidden = false;
    status.textContent = 'Hold the phone’s pairing QR in front of the desktop webcam.';
    let opened;
    try {
      camera.srcObject = stream || (opened = await navigator.mediaDevices.getUserMedia({
        video:{width:{ideal:1280},height:{ideal:720}},audio:false
      }));
      if (token !== scanToken) return;
      camera.hidden = false;
      await camera.play();
      const deadline = performance.now()+30000;
      while (token === scanToken && performance.now()<deadline) {
        const text = PulsePairing.scan(camera,scanCanvas);
        if (text) {
          try {
            const phone = await PulsePairing.readRequest(text);
            if (token !== scanToken) return;
            if (devices.has(phone.recipient)) await showGrant(phone);
            else review(phone);
            return;
          } catch {
            status.textContent = 'Show the pairing QR from the Pulse receiver.';
          }
        }
        await new Promise(resolve => setTimeout(resolve,125));
      }
      if (token === scanToken) status.textContent = 'No pairing QR found. Try again.';
    } catch {
      if (token === scanToken) status.textContent = 'Could not open the desktop webcam for pairing.';
    } finally {
      opened?.getTracks().forEach(track => track.stop());
      camera.srcObject = null;
      camera.hidden = true;
      $('scanPhone').disabled = false;
      $('cancelScan').hidden = true;
    }
  };
  $('cancelScan').onclick = () => {
    scanToken++;
    status.textContent = 'Scan canceled.';
  };

  function finishReview() {
    const phone = pending;
    pending = null;
    $('approvePhone').hidden = true;
    $('denyPhone').hidden = true;
    return phone;
  }
  $('approvePhone').onclick = () => {
    const phone = finishReview();
    if (!phone) return;
    devices.set(phone.recipient,phone);
    updateDevices();
    showGrant(phone);
  };
  $('denyPhone').onclick = () => {
    finishReview();
    status.textContent = 'Phone declined.';
  };
  $('hideGrant').onclick = () => {
    hideGrant();
    status.textContent = '';
  };
}
setupDevicePairing();
