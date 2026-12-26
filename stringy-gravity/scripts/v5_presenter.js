/* ==========================================================================
   V5 Presenter Console, Live Audience Sync & Real-Time Laser Pointer
   - Slide Sync & Q&A Permission: ECDSA P-256 signed over ntfy.sh HTTPS/SSE
   - Real-Time Laser Pointer (25 Hz + 60fps smooth trail): Zero-dep MQTT
     over WSS (HiveMQ -> Mosquitto failover -> ntfy.sh ping fallback)
   - Signed presenter laser and a single moderated audience pointer
   ========================================================================== */

(function () {
  const cfg = window.PRESENTER_CONFIG;
  if (!cfg || !cfg.channel || !cfg.publicJwk) return;

  const enc = new TextEncoder();
  const dec = new TextDecoder();
  const myClientId = "u" + Math.random().toString(16).slice(2, 8);

  function b64ToBytes(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function bytesToB64(bytes) {
    let bin = "";
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }

  async function importPublicKey() {
    return crypto.subtle.importKey(
      "jwk",
      cfg.publicJwk,
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"]
    );
  }

  async function decryptPrivateKey(passphrase) {
    const baseKey = await crypto.subtle.importKey(
      "raw",
      enc.encode(passphrase),
      "PBKDF2",
      false,
      ["deriveKey"]
    );
    const aesKey = await crypto.subtle.deriveKey(
      {
        name: "PBKDF2",
        salt: b64ToBytes(cfg.salt),
        iterations: cfg.iterations || 250000,
        hash: "SHA-256",
      },
      baseKey,
      { name: "AES-GCM", length: 256 },
      false,
      ["decrypt"]
    );
    const pkcs8 = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: b64ToBytes(cfg.iv) },
      aesKey,
      b64ToBytes(cfg.encryptedPrivateKey)
    );
    return crypto.subtle.importKey(
      "pkcs8",
      pkcs8,
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["sign"]
    );
  }

  async function signPayload(privKey, payloadObj) {
    const p = JSON.stringify(payloadObj);
    const sigBuf = await crypto.subtle.sign(
      { name: "ECDSA", hash: "SHA-256" },
      privKey,
      enc.encode(p)
    );
    return { p, s: bytesToB64(new Uint8Array(sigBuf)) };
  }

  async function verifyEnvelope(pubKey, rawStr) {
    try {
      const env = typeof rawStr === "string" ? JSON.parse(rawStr) : rawStr;
      if (!env || typeof env.p !== "string" || typeof env.s !== "string") return null;
      const ok = await crypto.subtle.verify(
        { name: "ECDSA", hash: "SHA-256" },
        pubKey,
        b64ToBytes(env.s),
        enc.encode(env.p)
      );
      if (!ok) return null;
      return JSON.parse(env.p);
    } catch (_) {
      return null;
    }
  }

  // ========================================================================
  // Zero-Dependency MQTT v3.1.1 over WSS Client (for 25 Hz Laser Pointers)
  // ========================================================================
  function createPointerBus(topic, onMessage, onReady) {
    const brokers = [
      "wss://broker.hivemq.com:8884/mqtt",
      "wss://test.mosquitto.org:8081/mqtt",
    ];
    let brokerIdx = 0;
    let ws = null;
    let ready = false;
    let pingTimer = null;
    let reconnTimer = null;

    function mqttStr(s) {
      const b = enc.encode(s);
      return [b.length >> 8, b.length & 255, ...b];
    }
    function remLen(n) {
      const o = [];
      do {
        let b = n % 128;
        n = Math.floor(n / 128);
        if (n > 0) b |= 128;
        o.push(b);
      } while (n > 0);
      return o;
    }
    function pkt(type, body) {
      return new Uint8Array([type, ...remLen(body.length), ...body]);
    }
    function parsePub(buf) {
      const b = new Uint8Array(buf);
      if (!b.length || (b[0] & 0xf0) !== 0x30) return null;
      let mul = 1, i = 1;
      while (i < b.length) {
        const cur = b[i++];
        if (!(cur & 128)) break;
        mul *= 128;
      }
      if (i + 2 > b.length) return null;
      const tlen = (b[i] << 8) | b[i + 1];
      i += 2 + tlen;
      if ((b[0] & 0x06) > 0) i += 2;
      return dec.decode(b.slice(i));
    }

    function connect() {
      if (ws) { try { ws.close(); } catch (_) {} }
      ready = false;
      clearInterval(pingTimer);
      const url = brokers[brokerIdx % brokers.length];
      try {
        ws = new WebSocket(url, ["mqtt"]);
        ws.binaryType = "arraybuffer";
      } catch (_) {
        scheduleReconnect();
        return;
      }

      const handshakeTo = setTimeout(() => {
        if (!ready) {
          brokerIdx++;
          try { ws.close(); } catch (_) {}
        }
      }, 4500);

      ws.onopen = () => {
        const cid = "sg-" + myClientId + "-" + Math.random().toString(16).slice(2, 6);
        ws.send(pkt(0x10, [0, 4, 77, 81, 84, 84, 4, 2, 0, 60, ...mqttStr(cid)]));
      };

      ws.onmessage = (ev) => {
        const b = new Uint8Array(ev.data);
        if (!b.length) return;
        const type = b[0] & 0xf0;
        if (type === 0x20) {
          ws.send(pkt(0x82, [0, 1, ...mqttStr(topic), 0]));
        } else if (type === 0x90) {
          clearTimeout(handshakeTo);
          ready = true;
          clearInterval(pingTimer);
          pingTimer = setInterval(() => {
            if (ws && ws.readyState === 1) ws.send(new Uint8Array([0xc0, 0x00]));
          }, 25000);
          if (typeof onReady === "function") onReady();
        } else if (type === 0x30) {
          const text = parsePub(ev.data);
          if (text) onMessage(text);
        }
      };

      ws.onerror = () => {
        clearTimeout(handshakeTo);
      };

      ws.onclose = () => {
        clearTimeout(handshakeTo);
        clearInterval(pingTimer);
        ready = false;
        scheduleReconnect();
      };
    }

    function scheduleReconnect() {
      clearTimeout(reconnTimer);
      reconnTimer = setTimeout(() => {
        brokerIdx++;
        connect();
      }, 3000);
    }

    connect();

    return {
      isReady: () => ready && ws && ws.readyState === 1,
      ensureConnected: () => {
        if (!ws || ws.readyState === 2 || ws.readyState === 3) {
          clearTimeout(reconnTimer);
          connect();
        }
      },
      publish: (str) => {
        if (!ready || !ws || ws.readyState !== 1) return false;
        try {
          ws.send(pkt(0x30, [...mqttStr(topic), ...enc.encode(str)]));
          return true;
        } catch (_) {
          return false;
        }
      },
    };
  }

  // ========================================================================
  // Global State
  // ========================================================================
  const params = new URLSearchParams(window.location.search);
  const isProjector = params.has("projector") || params.has("screen");
  if (isProjector) document.body.classList.add("is-projector");

  let pubKey = null;
  let privKey = null;
  let isPresenter = false;
  let isBroadcasting = false;
  let liveSession = null;
  let pausedState = null;
  let guestLive = false;
  const deck = document.querySelector(".reveal");
  function showWaiting(on) {
    if (document.body.classList.contains("is-waiting") === on) return;
    document.body.classList.toggle("is-waiting", on);
    deck.inert = on;
    window.dispatchEvent(new Event("v5:waiting"));
  }
  if (params.has("print-pdf")) showWaiting(false);
  let guestFollowing = true;
  let latestPresenterState = null;
  let lastAppliedTs = 0;
  let lastAppliedSeq = 0;
  let lastPresenterPointerTs = 0;
  let applyingRemote = false;
  let eventSource = null;
  let seq = 0;

  // Laser & Q&A Pointer Permission state
  let presenterLaserOn = false;
  let audiencePointing = false;
  let pointerBus = null;

  // Timer state
  let timerRunning = false;
  let timerElapsedSec = 0;
  let timerInterval = null;

  // ========================================================================
  // Slide Metadata Helpers
  // ========================================================================
  function getAllSlides() {
    return Array.from(document.querySelectorAll(".reveal .slides > section"));
  }

  function getSlideTitle(slideEl, idx) {
    if (!slideEl) return `Slide ${idx + 1}`;
    const h = slideEl.querySelector(".g-title, .cover-h1, .interstitial-h2");
    if (!h) return `Slide ${idx + 1}`;
    const clone = h.cloneNode(true);
    // KaTeX includes both a visual formula and an accessibility copy.
    clone.querySelectorAll(".katex-mathml").forEach(node => node.remove());
    clone.querySelectorAll("br").forEach((br) => br.replaceWith(" "));
    return clone.textContent.replace(/\s+/g, " ").trim();
  }

  function getSlideNoteBeats(slideEl) {
    if (!slideEl) return [{ step: 0, cue: "Script", text: "" }];
    const aside = slideEl.querySelector("aside.notes");
    if (!aside) return [{ step: 0, cue: "Transition", text: "Brief section pause before advancing." }];
    const beatEls = Array.from(aside.querySelectorAll("[data-step]"));
    if (beatEls.length > 0) {
      return beatEls.map((el, i) => ({
        step: parseInt(el.getAttribute("data-step") || String(i), 10),
        cue: el.getAttribute("data-cue") || `Part ${i + 1}`,
        text: el.textContent.replace(/\s+/g, " ").trim(),
      })).sort((a, b) => a.step - b.step);
    }
    return [{
      step: 0,
      cue: "Slide Script",
      text: aside.textContent.replace(/\s+/g, " ").trim(),
    }];
  }

  function getCurrentStateObj() {
    const idx = Reveal.getIndices();
    return {
      type: "state",
      session: liveSession,
      orbits: window.v5Phase?.snapshot(Reveal.getCurrentSlide()),
      h: idx.h || 0,
      v: idx.v || 0,
      f: typeof idx.f === "number" ? idx.f : -1,
      qa: qa.snapshot(),
      ts: Date.now(),
      seq: ++seq,
    };
  }

  function applyInteractiveAction(action, val) {
    if (action === "crit" && window.v5CritPreset) {
      window.v5CritPreset(val);
    } else if (action === "fig1a" && window.v5Fig1aAction) {
      window.v5Fig1aAction(val);
    } else if (action === "fig1b" && window.v5Fig1bAction) {
      window.v5Fig1bAction(val);
    } else if (action === "edge-slider") {
      const sl = document.getElementById("v5-edge-slider");
      if (sl) {
        sl.value = String(val);
        sl.dispatchEvent(new Event("input", { bubbles: true }));
      }
    }
  }

  // ========================================================================
  // Dual-Channel Publish:
  //   1. Instant (~35ms, ZERO rate limit) over ECDSA-signed MQTT WSS!
  //   2. Rate-limit-safe coalesced backup (max 1 POST / 1.5s) to ntfy.sh
  //      for port-443 firewalls & late-join cache (never spammed by slider!).
  // ========================================================================
  let ntfyBackoffUntil = 0;
  let ntfyCoalesceTimer = null;
  let ntfyPendingEnvelope = null;
  let lastNtfyPostAt = 0;

  async function flushNtfyBackup() {
    const envStr = ntfyPendingEnvelope;
    ntfyPendingEnvelope = null;
    if (!envStr) return;
    if (Date.now() < ntfyBackoffUntil) return;
    lastNtfyPostAt = Date.now();
    try {
      const resp = await fetch(`${cfg.relay}/${cfg.channel}`, {
        method: "POST",
        body: envStr,
      });
      if (resp.status === 429) {
        ntfyBackoffUntil = Date.now() + 25000;
        if (!(pointerBus && pointerBus.isReady())) {
          setSyncLog("Rate-limited · using live WS");
        }
        return;
      }
      if (resp.ok && isBroadcasting && !(pointerBus && pointerBus.isReady())) {
        setSyncLog(`Synced (HTTP) · ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`);
      }
    } catch (_) {
      if (!(pointerBus && pointerBus.isReady())) {
        setSyncLog("Offline · retrying...");
      }
    }
  }

  function scheduleNtfyBackup(envStr, immediate = false) {
    ntfyPendingEnvelope = envStr;
    clearTimeout(ntfyCoalesceTimer);
    const wait = immediate ? 0 : Math.max(0, 1500 - (Date.now() - lastNtfyPostAt));
    ntfyCoalesceTimer = setTimeout(flushNtfyBackup, wait);
  }

  async function publishSigned(payloadObj, opts = {}) {
    if (!privKey || (!isBroadcasting && !opts.force)) return;
    const envelope = await signPayload(privKey, payloadObj);
    const envStr = JSON.stringify(envelope);

    // 1. Primary: Instant real-time delivery via MQTT WSS (zero rate limit!)
    const sentWs = pointerBus && pointerBus.publish(envStr);
    if (sentWs && payloadObj.type !== "waiting") {
      setSyncLog(`Live WS · ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`);
    }

    // 2. Secondary: Rate-limit-safe coalesced backup to ntfy.sh
    // Skip ntfy completely for high-frequency slider/pointer streams when WS is up!
    // A laser tick must never displace a pending grant, stop or slide change.
    if (payloadObj.type === "ptr" && ntfyPendingEnvelope) return;
    if (!opts.wsOnly || !sentWs) {
      scheduleNtfyBackup(envStr, !!opts.immediate);
    }
  }

  async function publishStateNow() {
    if (!isPresenter || !isBroadcasting) return;
    await publishSigned(getCurrentStateObj());
  }

  async function publishActionNow(action, val, opts = {}) {
    applyInteractiveAction(action, val);
    if (!isPresenter || !isBroadcasting) return;
    // The chart publishes its complete state once, including multi-orbit
    // presets. Sending the action too would draw the same orbit twice.
    if (action === "fig1a" || action === "fig1b") return;
    await publishSigned({ ...getCurrentStateObj(), type: "action", action, val }, opts);
  }

  async function publishQaPtrState(immediate = true) {
    if (!isPresenter || !privKey) return;
    await publishSigned({ ...getCurrentStateObj(), type: "qa-ptr" }, { immediate });
  }

  // ========================================================================
  // 60 FPS Smooth Multi-User Laser Renderer (Exact 16:9 Normalized Coords)
  // ========================================================================
  const laserStage = document.createElement("div");
  laserStage.className = "laser-stage-overlay";
  const laserSvg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  laserSvg.setAttribute("viewBox", "0 0 1280 720");
  laserSvg.setAttribute("preserveAspectRatio", "none");
  laserStage.appendChild(laserSvg);
  document.body.appendChild(laserStage);

  const capturePad = document.createElement("div");
  capturePad.className = "laser-capture-pad";
  capturePad.innerHTML = `<span class="laser-pad-hint" id="laser-pad-hint">Drag or tap anywhere to point</span>`;
  document.body.appendChild(capturePad);
  const padHintEl = capturePad.querySelector("#laser-pad-hint");

  function getSlideRect() {
    const slidesEl = document.querySelector(".reveal .slides");
    if (!slidesEl) return { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
    return slidesEl.getBoundingClientRect();
  }

  function syncLaserOverlayBox() {
    const r = getSlideRect();
    if (r.width < 10 || r.height < 10) return;
    const s = laserStage.style;
    s.left = r.left + "px";
    s.top = r.top + "px";
    s.width = r.width + "px";
    s.height = r.height + "px";

    const c = capturePad.style;
    c.left = r.left + "px";
    c.top = r.top + "px";
    c.width = r.width + "px";
    c.height = r.height + "px";
  }

  // Map of active lasers: id -> { role, tx, ty, x, y, on, lastSeen, trail[], dotEl, pathEl }
  const lasers = new Map();

  function getOrCreateLaser(id, role) {
    if (lasers.has(id)) return lasers.get(id);
    const isAud = role === "a";

    const pathEl = document.createElementNS("http://www.w3.org/2000/svg", "path");
    pathEl.setAttribute("fill", "none");
    pathEl.setAttribute("stroke", isAud ? "#1A47C8" : "#DF3B2B");
    pathEl.setAttribute("stroke-width", "6");
    pathEl.setAttribute("stroke-linecap", "round");
    pathEl.setAttribute("stroke-linejoin", "round");
    pathEl.setAttribute("opacity", "0.35");
    laserSvg.appendChild(pathEl);

    const dotEl = document.createElement("div");
    dotEl.className = "laser-dot-wrap" + (isAud ? " is-audience" : "");
    dotEl.innerHTML = `<div class="laser-core"></div>` + (isAud ? `<span class="laser-badge">Q&amp;A</span>` : "");
    laserStage.appendChild(dotEl);

    const entry = { role, tx: 0.5, ty: 0.5, x: 0.5, y: 0.5, on: false, lastSeen: 0, trail: [], dotEl, pathEl };
    lasers.set(id, entry);
    return entry;
  }

  function spawnLaserPing(nx, ny, isAud) {
    const ping = document.createElement("div");
    ping.className = "laser-ping" + (isAud ? " is-audience" : "");
    ping.style.left = (nx * 100).toFixed(2) + "%";
    ping.style.top = (ny * 100).toFixed(2) + "%";
    laserStage.appendChild(ping);
    setTimeout(() => ping.remove(), 680);
  }

  function updateLaserTarget(id, role, nx, ny, on, ping = false) {
    const entry = getOrCreateLaser(id, role);
    const wasOff = !entry.on;
    entry.tx = Math.max(0, Math.min(1, nx));
    entry.ty = Math.max(0, Math.min(1, ny));
    if (wasOff && on) {
      entry.x = entry.tx;
      entry.y = entry.ty;
      entry.trail = [[entry.x, entry.y]];
    }
    entry.on = !!on;
    entry.lastSeen = performance.now();
    if (ping && on) spawnLaserPing(entry.tx, entry.ty, role === "a");
  }

  function clearAudienceLasers() {
    laserStage.querySelectorAll(".laser-ping.is-audience").forEach(node => node.remove());
    for (const [id, entry] of lasers.entries()) {
      if (entry.role === "a") {
        entry.on = false;
        entry.trail = [];
        entry.dotEl.classList.remove("is-on");
        entry.pathEl.setAttribute("d", "");
      }
    }
  }

  function laserRenderLoop() {
    const now = performance.now();
    syncLaserOverlayBox();

    for (const entry of lasers.values()) {
      // Auto-fade inactive pointers after 1.9s so stale dots never linger
      if (entry.on && now - entry.lastSeen > 1900) {
        entry.on = false;
      }

      if (entry.on) {
        entry.x += (entry.tx - entry.x) * 0.36;
        entry.y += (entry.ty - entry.y) * 0.36;
        entry.dotEl.style.left = (entry.x * 100).toFixed(2) + "%";
        entry.dotEl.style.top = (entry.y * 100).toFixed(2) + "%";
        entry.dotEl.classList.add("is-on");

        entry.trail.push([entry.x, entry.y]);
        if (entry.trail.length > 9) entry.trail.shift();

        if (entry.trail.length >= 2) {
          let d = `M ${(entry.trail[0][0] * 1280).toFixed(1)} ${(entry.trail[0][1] * 720).toFixed(1)}`;
          for (let i = 1; i < entry.trail.length; i++) {
            d += ` L ${(entry.trail[i][0] * 1280).toFixed(1)} ${(entry.trail[i][1] * 720).toFixed(1)}`;
          }
          entry.pathEl.setAttribute("d", d);
        }
      } else {
        entry.dotEl.classList.remove("is-on");
        if (entry.trail.length) {
          entry.trail.shift();
          if (entry.trail.length >= 2) {
            let d = `M ${(entry.trail[0][0] * 1280).toFixed(1)} ${(entry.trail[0][1] * 720).toFixed(1)}`;
            for (let i = 1; i < entry.trail.length; i++) {
              d += ` L ${(entry.trail[i][0] * 1280).toFixed(1)} ${(entry.trail[i][1] * 720).toFixed(1)}`;
            }
            entry.pathEl.setAttribute("d", d);
          } else {
            entry.trail = [];
            entry.pathEl.setAttribute("d", "");
          }
        }
      }
    }
    requestAnimationFrame(laserRenderLoop);
  }
  requestAnimationFrame(laserRenderLoop);

  // ========================================================================
  // Laser events use separate signing keys for presenter and guest.
  // ========================================================================
  let lastPtrSentAt = 0;
  let lastFallbackSentAt = 0;

  async function sendPointerEvent(role, nx, ny, on, ping = false) {
    if (role === "a" && !qa.canPoint()) return;
    const now = performance.now();
    if (on && !ping && now - lastPtrSentAt < 40) return; // ~25 Hz smooth cap
    lastPtrSentAt = now;

    // Local immediate feedback (zero latency!)
    const localId = role === "p" ? "presenter" : "audience";
    updateLaserTarget(localId, role, nx, ny, on, ping);

    if (role === "p") {
      if (!privKey || !isBroadcasting) return;
      const payload = {
        session: liveSession,
        r: "p",
        x: Math.round(nx * 1000) / 1000,
        y: Math.round(ny * 1000) / 1000,
        on: on ? 1 : 0,
        pg: ping ? 1 : 0,
        ts: Date.now(),
      };
      const env = await signPayload(privKey, payload);
      const envStr = JSON.stringify(env);
      const sentWs = pointerBus && pointerBus.publish(envStr);
      if (!sentWs && (ping || !on || now - lastFallbackSentAt > 480)) {
        lastFallbackSentAt = now;
        publishSigned({ type: "ptr", ...payload });
      }
    } else if (role === "a") {
      qa.move({
        x: Math.round(nx * 1000) / 1000,
        y: Math.round(ny * 1000) / 1000,
        on: !!on,
        pg: !!ping,
      });
    }
  }

  // Answer late joiners with a fresh signed snapshot. During a pause
  // only the last public slide may leave the presenter's device.
  let lastRelayReply = 0;
  let lastContact = 0;
  let relayProbe = null;

  async function replyToGuest(viaRelay) {
    if (!isPresenter || !privKey || !liveSession) return;
    if (viaRelay && Date.now() - lastRelayReply < 1200) return;
    const state = isBroadcasting ? getCurrentStateObj() :
      { ...pausedState, ts: Date.now(), seq: ++seq };
    if (viaRelay) {
      lastRelayReply = Date.now();
      await publishSigned(state, { force: true });
    } else {
      const envelope = await signPayload(privKey, state);
      if (state.session === liveSession) pointerBus?.publish(JSON.stringify(envelope));
    }
  }

  function requestLiveState() {
    if (isPresenter) return;
    const hello = JSON.stringify({ type: "hello", id: myClientId });
    pointerBus?.publish(hello);
    clearTimeout(relayProbe);
    // Give WS the first chance. Stagger requests and share the response
    // when a whole audience joins on an HTTP-only network.
    relayProbe = setTimeout(() => {
      if (isPresenter || Date.now() - lastContact < 3000) return;
      fetch(cfg.relay + "/" + cfg.channel, { method: "POST", body: hello }).catch(() => {});
    }, 1200 + Math.random() * 1100);
  }

  async function handleIncomingBusRaw(rawStr, viaRelay = false) {
    try {
      const obj = JSON.parse(rawStr);
      if (obj?.type === "hello") {
        if (viaRelay) lastContact = Date.now();
        await replyToGuest(viaRelay);
        return;
      }
      if (obj?.r === "qa") {
        await qa.receive(obj);
        return;
      }
      // 1. ECDSA-signed Presenter envelope { p, s } (slides, actions, qa-ptr, end, OR laser!)
      if (obj && typeof obj.p === "string" && typeof obj.s === "string") {
        if (!pubKey) return;
        const verified = await verifyEnvelope(pubKey, obj);
        if (!verified) return;
        if (verified.r === "p") {
          if (!guestLive || isPresenter || verified.session !== latestPresenterState?.session) return;
          if (Math.abs(Date.now() - verified.ts) > 60000) return;
          updateLaserTarget("presenter", "p", verified.x, verified.y, !!verified.on, !!verified.pg);
        } else if (verified.type) {
          handleVerifiedMessage(verified);
        }
        return;
      }
    } catch (_) {}
  }

  // Mobile 16:9 Aim Stage Helper (so iPhone portrait finger maps 1:1 to 1280x720 projector!)
  function setMobile16x9AimMode(active, isPres) {
    const isNarrowPortrait = window.matchMedia("(max-width: 768px) and (orientation: portrait)").matches;
    const slidesEl = document.querySelector(".reveal .slides");
    if (active && isNarrowPortrait) {
      document.body.classList.remove("is-mobile-portrait");
      document.body.classList.add("is-laser-16x9-mobile");
      const scale = window.innerWidth / 1280;
      const ptrBarEl = document.querySelector("#p-qa-panel:not([hidden])") || document.querySelector(".p-ptr-bar");
      const topOffset = isPres && ptrBarEl ? Math.ceil(ptrBarEl.getBoundingClientRect().bottom) + 2 : 66;
      const slideH = 720 * scale;
      if (slidesEl) {
        slidesEl.style.setProperty("width", "1280px", "important");
        slidesEl.style.setProperty("height", "720px", "important");
        slidesEl.style.setProperty("left", "50%", "important");
        slidesEl.style.setProperty("top", (topOffset + slideH / 2) + "px", "important");
        slidesEl.style.setProperty("transform", `translate(-50%, -50%) scale(${scale.toFixed(5)})`, "important");
      }
    } else {
      document.body.classList.remove("is-laser-16x9-mobile");
      if (slidesEl) {
        slidesEl.style.removeProperty("top");
        slidesEl.style.removeProperty("left");
        slidesEl.style.removeProperty("width");
        slidesEl.style.removeProperty("height");
        slidesEl.style.removeProperty("transform");
      }
      document.body.classList.toggle("is-mobile-portrait", isNarrowPortrait);
      if (typeof Reveal !== "undefined" && Reveal.isReady && Reveal.isReady()) {
        Reveal.layout();
      }
    }
    setTimeout(syncLaserOverlayBox, 40);
  }

  window.addEventListener("resize", () => {
    if (presenterLaserOn) setMobile16x9AimMode(true, true);
    else if (audiencePointing) setMobile16x9AimMode(true, false);
  });

  // Capture Pad Pointer Interaction (works identically for Mouse & iOS Touch!)
  let padDown = false;
  let padTapTimer = null;

  function normCoordsFromPad(evt) {
    const src = (evt.touches && evt.touches[0]) || (evt.changedTouches && evt.changedTouches[0]) || evt;
    const r = capturePad.getBoundingClientRect();
    const nx = (src.clientX - r.left) / Math.max(1, r.width);
    const ny = (src.clientY - r.top) / Math.max(1, r.height);
    return [Math.max(0, Math.min(1, nx)), Math.max(0, Math.min(1, ny))];
  }

  function activePadRole() {
    if (isPresenter && presenterLaserOn) return "p";
    if (!isPresenter && audiencePointing && qa.canPoint()) return "a";
    return null;
  }

  function onPadStart(e) {
    const role = activePadRole();
    if (!role) return;
    e.stopPropagation();
    if (e.cancelable) e.preventDefault();
    padDown = true;
    clearTimeout(padTapTimer);
    const [nx, ny] = normCoordsFromPad(e);
    sendPointerEvent(role, nx, ny, true, true);
  }

  function onPadMove(e) {
    const role = activePadRole();
    if (!role || !padDown) return;
    e.stopPropagation();
    if (e.cancelable) e.preventDefault();
    const [nx, ny] = normCoordsFromPad(e);
    sendPointerEvent(role, nx, ny, true, false);
  }

  function onPadEnd(e) {
    if (!padDown) return;
    padDown = false;
    const role = activePadRole();
    if (!role) return;
    const [nx, ny] = normCoordsFromPad(e);
    // Keep tap dot glowing briefly (1.1s) so quick taps on an equation are clearly visible!
    clearTimeout(padTapTimer);
    padTapTimer = setTimeout(() => {
      if (!padDown) sendPointerEvent(role, nx, ny, false, false);
    }, 1100);
  }

  capturePad.addEventListener("mousedown", onPadStart);
  window.addEventListener("mousemove", onPadMove);
  window.addEventListener("mouseup", onPadEnd);
  capturePad.addEventListener("touchstart", onPadStart, { passive: false });
  capturePad.addEventListener("touchmove", onPadMove, { passive: false });
  capturePad.addEventListener("touchend", onPadEnd, { passive: true });
  capturePad.addEventListener("touchcancel", onPadEnd, { passive: true });

  // ========================================================================
  // Subscribe (Guest <- ntfy.sh SSE + initial poll + MQTT Pointer Bus)
  // ========================================================================
  function followPresenterSlide(msg) {
    applyingRemote = true;
    const cur = Reveal.getIndices();
    const targetF = typeof msg.f === "number" ? msg.f : -1;
    if (cur.h !== msg.h || cur.v !== (msg.v || 0) || (cur.f ?? -1) !== targetF) {
      Reveal.slide(msg.h, msg.v || 0, targetF);
    }
    window.v5Phase?.restore(Reveal.getCurrentSlide(), msg.orbits);
    setTimeout(() => { applyingRemote = false; }, 160);
  }

  function handleVerifiedMessage(msg) {
    if (isPresenter || !msg || typeof msg.ts !== "number") return;
    if (msg.type === "ptr") {
      if (guestLive && msg.session === latestPresenterState?.session && msg.ts >= lastAppliedTs && msg.ts > lastPresenterPointerTs) {
        lastPresenterPointerTs = msg.ts;
        updateLaserTarget("presenter", "p", msg.x, msg.y, !!msg.on, !!msg.pg);
      }
      return;
    }
    const standby = msg.type === "waiting" || msg.type === "end";
    if (!standby && !msg.session) return;
    if (msg.ts < lastAppliedTs || (msg.ts === lastAppliedTs && (msg.seq || 0) <= lastAppliedSeq)) return;
    if (Date.now() - msg.ts > 3 * 3600 * 1000) return;

    lastAppliedTs = msg.ts;
    lastAppliedSeq = msg.seq || 0;

    lastContact = Date.now();
    if (standby) {
      guestLive = false;
      guestFollowing = true;
      latestPresenterState = null;
      qa.reset();
      updateGuestPill();
      showWaiting(true);
      return;
    }

    // Queue announcements can replace the pending slide state on the HTTP relay.
    if (msg.type === "state" || msg.type === "action" || msg.type === "qa-ptr") {
      if (msg.session !== latestPresenterState?.session) guestFollowing = true;
      guestLive = true;
      latestPresenterState = msg;
      qa.apply(msg.qa);
      updateGuestPill();

      if (!guestFollowing && !isProjector) return;

      followPresenterSlide(msg);
      showWaiting(false);
      if (msg.type === "action") {
        setTimeout(() => {
          if (msg.session === latestPresenterState?.session) applyInteractiveAction(msg.action, msg.val);
        }, 60);
      }
    }
  }

  async function startGuestSync() {
    if (!window.crypto || !crypto.subtle || params.has("print-pdf")) return;
    try {
      pubKey = await importPublicKey();
    } catch (_) {
      return;
    }

    // Never replay the HTTP slide history on load. An earlier talk may
    // still be cached there even when no presenter is connected.
    pointerBus = createPointerBus(cfg.channel + "/ptr", handleIncomingBusRaw, requestLiveState);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState !== "visible") return;
      pointerBus.ensureConnected();
      if (isPresenter) setTimeout(publishStateNow, 450);
      else requestLiveState();
    });

    try {
      eventSource = new EventSource(cfg.relay + "/" + cfg.channel + "/sse");
      eventSource.onopen = requestLiveState;
      eventSource.onmessage = ev => {
        try {
          const data = JSON.parse(ev.data);
          if (data.event === "message" && data.message) handleIncomingBusRaw(data.message, true);
        } catch (_) {}
      };
    } catch (_) {}
  }

  // ========================================================================
  // Build UI Elements
  // ========================================================================
  const triggerBtn = document.createElement("button");
  triggerBtn.className = "presenter-trigger";
  triggerBtn.type = "button";
  triggerBtn.textContent = "· presenter";
  triggerBtn.title = "Open Presenter Remote";
  document.body.appendChild(triggerBtn);

  // Guest Top-Right Stack: LIVE pill + Audience Q&A Pointer pill!
  const guestStack = document.createElement("div");
  guestStack.className = "live-guest-stack";
  guestStack.innerHTML = `
    <button type="button" class="live-guest-pill qa-btn" id="qa-point-btn">
      <span class="live-dot"></span><span id="qa-point-lbl">Request pointer</span>
    </button>
    <button type="button" class="live-guest-pill" id="live-follow-btn">
      <span class="live-dot"></span><span class="live-pill-txt">LIVE · Following</span>
    </button>
  `;
  document.body.appendChild(guestStack);

  const guestPill = guestStack.querySelector("#live-follow-btn");
  const qaPointBtn = guestStack.querySelector("#qa-point-btn");
  const qaPointLbl = guestStack.querySelector("#qa-point-lbl");

  function setAudiencePointing(on) {
    audiencePointing = !!on && qa.canPoint() && !isPresenter && !isProjector;
    padDown = false;
    clearTimeout(padTapTimer);
    qaPointBtn.classList.toggle("is-pointing", audiencePointing);
    capturePad.classList.toggle("is-audience-pad", audiencePointing);
    capturePad.classList.toggle("is-active", audiencePointing);
    if (padHintEl) padHintEl.textContent = "Drag or tap slide to point (Q&A)";
    setMobile16x9AimMode(audiencePointing, false);
  }

  function updateGuestPill() {
    if (isPresenter || isProjector || !guestLive) {
      guestPill.classList.remove("is-shown", "is-following", "is-detached");
      qaPointBtn.classList.remove("is-shown");
      return;
    }
    guestPill.classList.add("is-shown");
    qaPointBtn.classList.toggle("is-shown", qa.isOpen() && guestFollowing);

    const txt = guestPill.querySelector(".live-pill-txt");
    if (guestFollowing) {
      guestPill.classList.add("is-following");
      guestPill.classList.remove("is-detached");
      if (txt) txt.textContent = "LIVE · Following";
    } else {
      guestPill.classList.remove("is-following");
      guestPill.classList.add("is-detached");
      if (txt) txt.textContent = "LIVE · Re-sync";
    }
  }

  guestPill.addEventListener("click", (e) => {
    e.stopPropagation();
    if (guestFollowing) {
      guestFollowing = false;
      qa.cancel();
      updateGuestPill();
    } else {
      guestFollowing = true;
      updateGuestPill();
      if (latestPresenterState) followPresenterSlide(latestPresenterState);
    }
  });

  // Login Modal
  const modalBg = document.createElement("div");
  modalBg.className = "p-modal-backdrop";
  modalBg.inert = true;
  modalBg.innerHTML = `
    <div class="p-modal" role="dialog" aria-modal="true" aria-label="Presenter Login">
      <div class="p-modal-kicker">Presenter Remote</div>
      <h3 class="p-modal-title">Unlock Presenter Mode</h3>
      <p class="p-modal-sub">Enter your presenter passphrase to view speaker notes and control all live guest screens.</p>
      <form id="p-login-form">
        <input id="p-pass-input" class="p-input" type="password" placeholder="Passphrase" autocomplete="off" />
        <div id="p-login-err" class="p-modal-err"></div>
        <div class="p-modal-actions">
          <button type="button" class="p-btn" id="p-login-cancel">Cancel</button>
          <button type="submit" class="p-btn primary" id="p-login-submit">Unlock</button>
        </div>
      </form>
    </div>
  `;
  document.body.appendChild(modalBg);

  const passInput = modalBg.querySelector("#p-pass-input");
  const loginErr = modalBg.querySelector("#p-login-err");
  const loginForm = modalBg.querySelector("#p-login-form");
  const loginSubmit = modalBg.querySelector("#p-login-submit");

  function openLoginModal() {
    if (isPresenter) {
      document.body.classList.add("is-presenter-open");
      return;
    }
    loginErr.textContent = "";
    passInput.value = "";
    modalBg.inert = false;
    modalBg.classList.add("is-open");
    setTimeout(() => passInput.focus(), 120);
  }

  function closeLoginModal() {
    modalBg.inert = true;
    modalBg.classList.remove("is-open");
  }

  triggerBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    openLoginModal();
  });
  modalBg.querySelector("#p-login-cancel").addEventListener("click", closeLoginModal);
  modalBg.addEventListener("click", (e) => { if (e.target === modalBg) closeLoginModal(); });

  // Full-Screen Presenter Console (with Laser + Q&A Pointer bar!)
  const consoleEl = document.createElement("div");
  consoleEl.className = "p-console";
  consoleEl.innerHTML = `
    <div class="p-topbar">
      <button type="button" id="p-start-btn" title="Start the presentation on slide 1">Start</button>
      <button type="button" class="p-live-badge" id="p-live-toggle" hidden title="Pause or resume live broadcast">
        <span class="live-dot"></span><span id="p-live-lbl">LIVE</span>
      </button>
      <span class="p-timer" id="p-timer" title="Tap to start/pause · Double-tap to reset">00:00</span>
      <div class="p-top-btns">
        <button type="button" class="p-mini-btn" id="p-peek-btn">Slide</button>
        <button type="button" class="p-mini-btn" id="p-drawer-btn">Slides</button>
        <button type="button" class="p-mini-btn red" id="p-end-btn">End</button>
      </div>
    </div>

    <div class="p-preview-info">Private preview · Start opens slide 1 for everyone</div>
    <div class="p-ptr-bar">
      <button type="button" class="p-ptr-btn" id="p-laser-btn">
        <span class="p-ptr-dot red"></span><span id="p-laser-lbl">Laser: OFF</span>
      </button>
      <button type="button" class="p-ptr-btn" id="p-qa-ptr-btn">
        <span class="p-ptr-dot blue"></span><span id="p-qa-ptr-lbl">Audience Ptr: OFF</span>
      </button>
    </div>

    <div id="p-qa-panel" hidden>
      <div class="p-qa-toolbar">
        <span id="p-qa-status"></span>
        <button type="button" id="p-qa-stop" hidden>Stop</button>
        <button type="button" id="p-qa-close">Close Q&amp;A</button>
      </div>
      <div id="p-qa-list" aria-label="Pointer requests"></div>
    </div>

    <div class="p-slide-strip">
      <div class="p-slide-row">
        <span class="p-slide-idx" id="p-slide-idx">SLIDE 1 / 21</span>
        <div class="p-frag-dots" id="p-frag-dots"></div>
      </div>
      <h2 class="p-slide-title" id="p-slide-title"></h2>
      <div class="p-next-line" id="p-next-line"></div>
    </div>

    <div class="p-remote-lab" id="p-remote-lab"></div>

    <div class="p-body" id="p-body">
      <div class="p-notes-head">
        <span class="p-notes-label" id="p-notes-label">Speaker Notes</span>
        <button type="button" class="p-notes-mode-btn" id="p-notes-mode-btn">All parts</button>
      </div>
      <div id="p-notes-container" style="display:flex; flex-direction:column; gap:9px;"></div>
      <div class="p-sync-log" id="p-sync-log">Ready · Signed ECDSA P-256</div>
    </div>

    <div class="p-drawer" id="p-drawer"></div>

    <div class="p-dock">
      <button type="button" class="p-nav-btn prev" id="p-prev-btn">&larr; Prev</button>
      <button type="button" class="p-nav-btn next" id="p-next-btn">Next &rarr;</button>
    </div>
  `;
  document.body.appendChild(consoleEl);

  const elStartBtn = consoleEl.querySelector("#p-start-btn");
  const elLiveToggle = consoleEl.querySelector("#p-live-toggle");
  const elLiveLbl = consoleEl.querySelector("#p-live-lbl");
  const elTimer = consoleEl.querySelector("#p-timer");
  const elPeekBtn = consoleEl.querySelector("#p-peek-btn");
  const elDrawerBtn = consoleEl.querySelector("#p-drawer-btn");
  const elEndBtn = consoleEl.querySelector("#p-end-btn");
  const elLaserBtn = consoleEl.querySelector("#p-laser-btn");
  const elLaserLbl = consoleEl.querySelector("#p-laser-lbl");
  const elQaPtrBtn = consoleEl.querySelector("#p-qa-ptr-btn");
  const elQaPtrLbl = consoleEl.querySelector("#p-qa-ptr-lbl");
  const elSlideIdx = consoleEl.querySelector("#p-slide-idx");
  const elFragDots = consoleEl.querySelector("#p-frag-dots");
  const elSlideTitle = consoleEl.querySelector("#p-slide-title");
  const elNextLine = consoleEl.querySelector("#p-next-line");
  const elRemoteLab = consoleEl.querySelector("#p-remote-lab");
  const elBody = consoleEl.querySelector("#p-body");
  const elNotesLabel = consoleEl.querySelector("#p-notes-label");
  const elNotesModeBtn = consoleEl.querySelector("#p-notes-mode-btn");
  const elNotesContainer = consoleEl.querySelector("#p-notes-container");
  const elSyncLog = consoleEl.querySelector("#p-sync-log");
  const elDrawer = consoleEl.querySelector("#p-drawer");

  let showAllNotes = false;
  elNotesModeBtn.addEventListener("click", () => {
    showAllNotes = !showAllNotes;
    elNotesModeBtn.classList.toggle("is-all", showAllNotes);
    elNotesModeBtn.textContent = showAllNotes ? "Focus beat" : "All parts";
    refreshPresenterConsole();
  });

  function setSyncLog(msg) {
    if (elSyncLog) elSyncLog.textContent = msg;
  }

  // Presenter Laser Mode toggle
  function setPresenterLaser(on) {
    presenterLaserOn = !!on;
    elLaserBtn.classList.toggle("laser-on", presenterLaserOn);
    elLaserLbl.textContent = presenterLaserOn ? "Laser: ON" : "Laser: OFF";
    consoleEl.classList.toggle("is-laser-aim", presenterLaserOn);
    if (presenterLaserOn) {
      consoleEl.classList.remove("is-peeking");
      elPeekBtn.classList.remove("active");
      elPeekBtn.textContent = "Slide";
      elDrawer.classList.remove("is-open");
      elDrawerBtn.classList.remove("active");
    }
    capturePad.classList.remove("is-audience-pad");
    capturePad.classList.toggle("is-active", presenterLaserOn);
    if (padHintEl) padHintEl.textContent = "Drag or tap slide to point (Laser)";
    setMobile16x9AimMode(presenterLaserOn, true);
    if (!presenterLaserOn) {
      sendPointerEvent("p", 0.5, 0.5, false, false);
    }
  }

  elLaserBtn.addEventListener("click", () => {
    setPresenterLaser(!presenterLaserOn);
  });

  // The presenter alone signs the queue and the single active turn. A fresh
  // public key identifies each request. The short label is only for display.
  function createAudienceControl() {
    // Freshness applies only to incoming packets, never to the queue or a grant.
    const MAX_ASK_AGE_MS = 120000, MAX_WAITING = 12;
    const panel = consoleEl.querySelector("#p-qa-panel");
    const status = panel.querySelector("#p-qa-status");
    const list = panel.querySelector("#p-qa-list");
    const stop = panel.querySelector("#p-qa-stop");
    const waiting = new Set();
    const retired = new Map();
    let room = "", turn = null, request = null, lastMove = 0;
    let turnKey = null, queueTimer = null;
    let lastHttpMove = 0, backoffUntil = 0;
    const algorithm = { name: "ECDSA", namedCurve: "P-256" };

    function label(key) {
      return "#" + Array.from(b64ToBytes(key).slice(1, 4), b => b.toString(16).padStart(2, "0")).join("").toUpperCase();
    }
    function snapshot() {
      return room ? { room, turn, waiting: [...waiting] } : false;
    }
    function canPoint() {
      return !!(guestFollowing && request && turn && request.key === turn.key);
    }
    function updateLabels() {
      if (isPresenter) {
        status.textContent = turn ? label(turn.key) + " · Active" :
          waiting.size ? waiting.size + " waiting" : "Waiting for requests";
        elQaPtrLbl.textContent = room ? "Audience Ptr: ON" : "Audience Ptr: OFF";
        return;
      }
      const full = waiting.size >= MAX_WAITING;
      qaPointBtn.disabled = request ? !request.key : full;
      qaPointBtn.classList.toggle("is-waiting", !!request && !audiencePointing);
      if (audiencePointing) qaPointLbl.textContent = "Done";
      else if (request?.queued) qaPointLbl.textContent = label(request.key) + " · Queued · Cancel";
      else if (request) qaPointLbl.textContent = request.key ? "Sending · Cancel" : "Sending…";
      else qaPointLbl.textContent = full ? "Queue full" : "Request pointer";
    }
    function render() {
      updateGuestPill();
      updateLabels();
      panel.hidden = !isPresenter || !room;
      elQaPtrBtn.classList.toggle("qa-on", !!room && isPresenter);
      elQaPtrBtn.setAttribute("aria-pressed", String(!!room && isPresenter));
      stop.hidden = !turn;
      if (!isPresenter) return;
      // Keep existing buttons in place during simultaneous requests.
      for (const item of [...list.children]) {
        if (!waiting.has(item.dataset.key)) item.remove();
      }
      const existing = new Set();
      for (const item of list.children) {
        existing.add(item.dataset.key);
        item.firstElementChild.disabled = !!turn;
      }
      for (const key of waiting) {
        if (existing.has(key)) continue;
        const item = document.createElement("div");
        item.className = "p-qa-request";
        item.dataset.key = key;
        const allow = document.createElement("button");
        allow.type = "button";
        allow.className = "p-qa-allow";
        allow.textContent = "Allow " + label(key);
        allow.disabled = !!turn;
        allow.onclick = () => {
          if (turn || !isBroadcasting || !waiting.has(key)) return;
          waiting.delete(key);
          setTurn({ key });
          announce();
        };
        const dismiss = document.createElement("button");
        dismiss.type = "button";
        dismiss.className = "p-qa-dismiss";
        dismiss.title = "Dismiss " + label(key);
        dismiss.setAttribute("aria-label", dismiss.title);
        dismiss.textContent = "×";
        dismiss.onclick = () => remove(key);
        item.append(allow, dismiss);
        list.appendChild(item);
      }
      if (presenterLaserOn && document.body.classList.contains("is-laser-16x9-mobile")) {
        setMobile16x9AimMode(true, true);
      }
    }
    function setTurn(next) {
      if (turn?.key === next?.key) return;
      if (audiencePointing) setAudiencePointing(false);
      clearAudienceLasers();
      lastMove = 0;
      turn = next;
      turnKey = next ? importKey(next.key) : null;
      if (canPoint()) setAudiencePointing(true);
    }
    // Reopening Q&A starts a new room. No queued or active key carries over.
    function setRoom(next) {
      if (room === next) return;
      clearTimeout(queueTimer);
      setTurn(null);
      waiting.clear();
      retired.clear();
      request = null;
      room = next;
      render();
    }
    function announce(immediate = true) {
      render();
      clearTimeout(queueTimer);
      if (immediate) publishQaPtrState();
      else queueTimer = setTimeout(() => publishQaPtrState(false), 120);
    }
    function remove(key) {
      const current = turn?.key === key;
      // Ignore duplicate requests arriving through the second relay.
      const now = Date.now();
      for (const [id, expiry] of retired) if (now >= expiry) retired.delete(id);
      retired.set(key, now + MAX_ASK_AGE_MS);
      if (current) setTurn(null);
      if (waiting.delete(key) || current) announce(current);
    }
    // Only applied after verification with the presenter's pinned public key.
    function apply(state) {
      if (isPresenter) return;
      if (!state?.room || !Array.isArray(state.waiting)) {
        setRoom("");
        return;
      }
      setRoom(state.room);
      waiting.clear();
      for (const key of state.waiting) waiting.add(key);
      const next = state.turn || null;
      if (request) {
        if (waiting.size >= MAX_WAITING && !waiting.has(request.key) && next?.key !== request.key) {
          request = null;
        } else if (waiting.has(request.key) && !request.queued) {
          request.queued = true;
        } else if (!waiting.has(request.key) && next?.key !== request.key && (request.queued || audiencePointing)) {
          request = null;
        }
      }
      setTurn(next);
      render();
    }

    // The relay is public. Identifying the sender by a shared token or a
    // display name would allow another participant to move the same dot.
    function importKey(key) {
      return crypto.subtle.importKey("raw", b64ToBytes(key), algorithm, false, ["verify"]);
    }
    async function receive(packet) {
      const { key, p, s } = packet;
      if (!room || typeof key !== "string" || key.length !== 88 ||
          typeof p !== "string" || p.length > 512 || typeof s !== "string" || s.length !== 88) return;
      const owner = turn?.key === key;
      if (!owner && (!isPresenter || retired.has(key) || (!waiting.has(key) && waiting.size >= MAX_WAITING))) return;
      if (key === request?.key) return;
      const verificationKey = await (owner ? turnKey : importKey(key));
      const msg = await verifyEnvelope(verificationKey, packet);
      if (!msg || !room || msg.room !== room || retired.has(key)) return;
      if (msg.op === "move") {
        if (key !== turn?.key || !Number.isSafeInteger(msg.n) || msg.n <= lastMove ||
            !Number.isFinite(msg.x) || !Number.isFinite(msg.y)) return;
        lastMove = msg.n;
        updateLaserTarget("audience", "a", msg.x, msg.y, !!msg.on, !!msg.pg);
      } else if (isPresenter && isBroadcasting) {
        if (msg.op === "leave") return remove(key);
        if (msg.op !== "ask" || turn?.key === key || waiting.has(key) || waiting.size >= MAX_WAITING ||
            !Number.isFinite(msg.ts) || Math.abs(Date.now() - msg.ts) > MAX_ASK_AGE_MS) return;
        const code = label(key);
        if ((turn && label(turn.key) === code) || [...waiting].some(k => label(k) === code)) return;
        waiting.add(key);
        announce(false);
      }
    }
    function post(raw, keepalive = false) {
      fetch(cfg.relay + "/" + cfg.channel, { method: "POST", body: raw, keepalive })
        .then(resp => { if (resp.status === 429) backoffUntil = Date.now() + 20000; })
        .catch(() => {});
    }
    async function signedPacket(ticket, op, point) {
      const msg = { room: ticket.room, op, n: ++ticket.n, ts: Date.now(), ...point };
      const envelope = await signPayload(ticket.privateKey, msg);
      return JSON.stringify({ r: "qa", key: ticket.key, ...envelope });
    }
    async function send(ticket, op, point) {
      const raw = await signedPacket(ticket, op, point);
      if (ticket !== request || (op === "move" && !canPoint())) return;
      const sent = pointerBus?.publish(raw);
      if (op === "ask" && sent) {
        // Send a backup only if the presenter hasn't acknowledged the request.
        setTimeout(() => {
          if (request === ticket && !ticket.queued && !canPoint()) post(raw);
        }, 900);
      } else if (op !== "move") post(raw);
      else if (Date.now() >= backoffUntil && (point.pg || !point.on || Date.now() - lastHttpMove > 320)) {
        lastHttpMove = Date.now();
        post(raw);
      }
    }
    async function ask() {
      if (!room || !guestFollowing || isProjector || isPresenter || request || waiting.size >= MAX_WAITING) return;
      const ticket = { room, n: 0 };
      request = ticket;
      render();
      try {
        const pair = await crypto.subtle.generateKey(algorithm, false, ["sign", "verify"]);
        const raw = await crypto.subtle.exportKey("raw", pair.publicKey);
        if (request !== ticket) return;
        ticket.privateKey = pair.privateKey;
        ticket.key = bytesToB64(new Uint8Array(raw));
        // Page teardown cannot wait for an asynchronous signature.
        ticket.leave = await signedPacket(ticket, "leave");
        if (request !== ticket) return;
        render();
        await send(ticket, "ask");
        // Recover only when the initial request was never acknowledged.
        setTimeout(() => {
          if (request === ticket && !ticket.queued && !canPoint()) cancel();
        }, 10000);
      } catch (_) {
        if (request === ticket) {
          request = null;
          render();
          qaPointLbl.textContent = "Retry request";
        }
      }
    }
    function cancel() {
      if (!request) return;
      const ticket = request;
      request = null;
      if (ticket.leave) {
        pointerBus?.publish(ticket.leave);
        post(ticket.leave, true);
      }
      if (audiencePointing) {
        setAudiencePointing(false);
        clearAudienceLasers();
      }
      render();
    }
    window.addEventListener("pagehide", cancel);
    qaPointBtn.addEventListener("click", e => {
      e.stopPropagation();
      if (request) cancel();
      else ask();
    });
    elQaPtrBtn.addEventListener("click", () => {
      if (!isPresenter || !isBroadcasting) return;
      setRoom(room ? "" : bytesToB64(crypto.getRandomValues(new Uint8Array(16))));
      publishQaPtrState();
    });
    stop.addEventListener("click", () => { if (turn) remove(turn.key); });
    panel.querySelector("#p-qa-close").addEventListener("click", () => {
      setRoom("");
      publishQaPtrState();
    });
    return {
      snapshot, apply, receive, cancel, canPoint,
      isOpen: () => !!room,
      reset: () => setRoom(""),
      move: point => { if (canPoint()) send(request, "move", point); },
    };
  }
  const qa = createAudienceControl();

  // Timer controls
  function formatTime(sec) {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }
  function updateTimerUI() {
    elTimer.textContent = formatTime(timerElapsedSec);
    elTimer.classList.toggle("is-warn", timerElapsedSec >= 22 * 60);
  }
  function startTimer() {
    if (timerRunning) return;
    timerRunning = true;
    timerInterval = setInterval(() => { timerElapsedSec++; updateTimerUI(); }, 1000);
  }
  function pauseTimer() {
    timerRunning = false;
    if (timerInterval) clearInterval(timerInterval);
    timerInterval = null;
  }
  elTimer.addEventListener("click", () => { if (timerRunning) pauseTimer(); else startTimer(); });
  elTimer.addEventListener("dblclick", () => { pauseTimer(); timerElapsedSec = 0; updateTimerUI(); });

  function updateBroadcastControls() {
    const preview = !liveSession;
    consoleEl.classList.toggle("is-preview", preview);
    elStartBtn.hidden = !preview;
    elLiveToggle.hidden = preview;
    elQaPtrBtn.disabled = !isBroadcasting;
    elLaserBtn.disabled = preview;
    elLiveToggle.classList.toggle("is-paused", !isBroadcasting);
    elLiveLbl.textContent = isBroadcasting ? "LIVE" : "PAUSED";
  }

  elStartBtn.addEventListener("click", () => {
    if (!isPresenter || !privKey || liveSession) return;
    elDrawer.classList.remove("is-open");
    elDrawerBtn.classList.remove("active");
    // Move privately before enabling slide-change broadcasts.
    Reveal.slide(0, 0, -1);
    liveSession = bytesToB64(crypto.getRandomValues(new Uint8Array(12)));
    isBroadcasting = true;
    updateBroadcastControls();
    timerElapsedSec = 0;
    updateTimerUI();
    startTimer();
    refreshPresenterConsole();
    publishSigned(getCurrentStateObj(), { immediate: true });
  });

  elLiveToggle.addEventListener("click", () => {
    if (!isPresenter || !liveSession) return;
    if (isBroadcasting && qa.isOpen()) {
      qa.reset();
      publishQaPtrState();
    }
    pausedState = isBroadcasting ? getCurrentStateObj() : null;
    isBroadcasting = !isBroadcasting;
    updateBroadcastControls();
    if (isBroadcasting) publishStateNow();
  });

  elPeekBtn.addEventListener("click", () => {
    if (presenterLaserOn) setPresenterLaser(false);
    const peeking = consoleEl.classList.toggle("is-peeking");
    elPeekBtn.classList.toggle("active", peeking);
    elPeekBtn.textContent = peeking ? "Notes" : "Slide";
  });

  function buildDrawer() {
    const slides = getAllSlides();
    const curH = Reveal.getIndices().h || 0;
    elDrawer.innerHTML = "";
    slides.forEach((s, i) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "p-drawer-item" + (i === curH ? " is-cur" : "");
      btn.innerHTML = `<span class="p-drawer-num">${String(i + 1).padStart(2, "0")}</span><span>${getSlideTitle(s, i)}</span>`;
      btn.addEventListener("click", () => {
        elDrawer.classList.remove("is-open");
        elDrawerBtn.classList.remove("active");
        Reveal.slide(i, 0, -1);
      });
      elDrawer.appendChild(btn);
    });
  }

  elDrawerBtn.addEventListener("click", () => {
    if (presenterLaserOn) setPresenterLaser(false);
    const open = !elDrawer.classList.contains("is-open");
    if (open) buildDrawer();
    elDrawer.classList.toggle("is-open", open);
    elDrawerBtn.classList.toggle("active", open);
  });

  elEndBtn.addEventListener("click", async () => {
    if (presenterLaserOn) setPresenterLaser(false);
    qa.reset();

    isBroadcasting = false;
    liveSession = null;
    pausedState = null;
    pauseTimer();
    if (privKey) {
      await publishSigned({ type: "end", ts: Date.now(), seq: ++seq }, { force: true, immediate: true });
    }
    showWaiting(true);
    isPresenter = false;
    guestLive = false;
    latestPresenterState = null;
    privKey = null;
    try { sessionStorage.removeItem("presenterPass"); } catch (_) {}
    document.body.classList.remove("is-presenter-open");
    consoleEl.classList.remove("is-peeking");
    elDrawer.classList.remove("is-open");
    updateGuestPill();
  });

  consoleEl.querySelector("#p-prev-btn").addEventListener("click", () => Reveal.prev());
  consoleEl.querySelector("#p-next-btn").addEventListener("click", () => {
    if (liveSession && !timerRunning && timerElapsedSec === 0) startTimer();
    Reveal.next();
  });

  // Contextual Remote Interactive Lab Controls
  let sliderThrottle = null;
  function renderRemoteLab(slideEl) {
    elRemoteLab.innerHTML = "";
    elRemoteLab.classList.remove("is-shown");
    if (!slideEl) return;

    const id = slideEl.id || "";
    const hasEdgeSlider = !!slideEl.querySelector("#v5-edge-slider");

    if (id === "v3-slide-crit") {
      elRemoteLab.classList.add("is-shown");
      elRemoteLab.innerHTML = `
        <span class="p-remote-lab-lbl">Remote Trigger · (w, λ) Plane</span>
        <div class="p-remote-btns">
          <button class="p-remote-pill green" data-a="crit" data-v="rad">Radiation</button>
          <button class="p-remote-pill" data-a="crit" data-v="dust">Dust</button>
          <button class="p-remote-pill" data-a="crit" data-v="lam">Vacuum Λ</button>
          <button class="p-remote-pill red" data-a="crit" data-v="oddcc">O(D,D) CC</button>
          <button class="p-remote-pill red" data-a="crit" data-v="flux">H-Flux</button>
        </div>
      `;
    } else if (id === "v2-slide-1a") {
      elRemoteLab.classList.add("is-shown");
      elRemoteLab.innerHTML = `
        <span class="p-remote-lab-lbl">Remote Trigger · Lesson 1 RK4 Sandbox</span>
        <div class="p-remote-btns">
          <button class="p-remote-pill red" data-a="fig1a" data-v="near-vminus">Near V₋ (h&gt;0)</button>
          <button class="p-remote-pill" data-a="fig1a" data-v="flat-lower">Flat Lower</button>
          <button class="p-remote-pill" data-a="fig1a" data-v="closed-drop">Closed</button>
          <button class="p-remote-pill" data-a="fig1a" data-v="clear">Clear</button>
        </div>
      `;
    } else if (id === "v2-slide-1b") {
      elRemoteLab.classList.add("is-shown");
      elRemoteLab.innerHTML = `
        <span class="p-remote-lab-lbl">Remote Trigger · Lesson 2 RK4 Sandbox</span>
        <div class="p-remote-btns">
          <button class="p-remote-pill green" data-a="fig1b" data-v="open-l5">Open &rarr; L5</button>
          <button class="p-remote-pill" data-a="fig1b" data-v="skim-l4">Skim L4</button>
          <button class="p-remote-pill red" data-a="fig1b" data-v="flux-3d">3D Flux Lift</button>
          <button class="p-remote-pill" data-a="fig1b" data-v="clear">Clear</button>
        </div>
      `;
    } else if (hasEdgeSlider) {
      elRemoteLab.classList.add("is-shown");
      const curVal = (document.getElementById("v5-edge-slider") || {}).value || "0";
      elRemoteLab.innerHTML = `
        <span class="p-remote-lab-lbl">Einstein-frame dust peak · compare 47 and 48</span>
        <div class="p-remote-slider-row">
          <input id="p-remote-edge" type="range" min="0" max="65" step="1" value="${curVal}" />
          <span id="p-remote-edge-val">${curVal === "0" ? "off" : "ln(1/d)=" + curVal}</span>
        </div>
        <div class="p-remote-btns">
          <button class="p-remote-pill" data-a="edge-slider" data-v="0">Off</button>
          <button class="p-remote-pill green" data-a="edge-slider" data-v="28">ln(1/d)=28</button>
          <button class="p-remote-pill green" data-a="edge-slider" data-v="47">47 · above 50%</button>
          <button class="p-remote-pill red" data-a="edge-slider" data-v="48">48 · below 50%</button>
          <button class="p-remote-pill red" data-a="edge-slider" data-v="60">ln(1/d)=60</button>
        </div>
      `;
      const sl = elRemoteLab.querySelector("#p-remote-edge");
      const valLbl = elRemoteLab.querySelector("#p-remote-edge-val");
      sl.addEventListener("input", () => {
        const v = parseInt(sl.value, 10);
        valLbl.textContent = v === 0 ? "off" : `ln(1/d)=${v}`;
        applyInteractiveAction("edge-slider", v);
        clearTimeout(sliderThrottle);
        // Stream smoothly at ~20 Hz over WS-only (never triggers ntfy 429 rate limits!)
        sliderThrottle = setTimeout(() => publishActionNow("edge-slider", v, { wsOnly: true }), 45);
      });
      sl.addEventListener("change", () => {
        const v = parseInt(sl.value, 10);
        publishActionNow("edge-slider", v, { wsOnly: true });
      });
    }

    elRemoteLab.querySelectorAll("button[data-a]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const a = btn.getAttribute("data-a");
        const v = a === "edge-slider" ? parseInt(btn.getAttribute("data-v"), 10) : btn.getAttribute("data-v");
        if (a === "edge-slider") {
          const sl = elRemoteLab.querySelector("#p-remote-edge");
          const valLbl = elRemoteLab.querySelector("#p-remote-edge-val");
          if (sl) sl.value = String(v);
          if (valLbl) valLbl.textContent = v === 0 ? "off" : `ln(1/d)=${v}`;
        }
        publishActionNow(a, v);
      });
    });
  }

  let lastRenderedNoteKey = "";

  function refreshPresenterConsole() {
    if (!isPresenter) return;
    const slides = getAllSlides();
    const idx = Reveal.getIndices();
    const h = idx.h || 0;
    const slideEl = slides[h];
    const nextEl = slides[h + 1];

    elSlideIdx.textContent = `SLIDE ${h + 1} / ${slides.length}`;
    elSlideTitle.textContent = getSlideTitle(slideEl, h);
    elNextLine.textContent = nextEl ? `Next → ${getSlideTitle(nextEl, h + 1)}` : "Final slide";

    const frags = slideEl ? Array.from(slideEl.querySelectorAll(".fragment")) : [];
    const visCount = frags.filter((f) => f.classList.contains("visible")).length;
    elFragDots.innerHTML = "";
    frags.forEach((f) => {
      const d = document.createElement("span");
      d.className = "p-frag-dot" + (f.classList.contains("visible") ? " on" : "");
      elFragDots.appendChild(d);
    });

    // Step-by-step beat-synced speaker notes!
    const beats = getSlideNoteBeats(slideEl);
    let activeIdx = 0;
    for (let i = 0; i < beats.length; i++) {
      if (beats[i].step <= visCount) activeIdx = i;
    }

    elNotesModeBtn.style.display = beats.length > 1 ? "" : "none";
    elNotesLabel.textContent = beats.length > 1
      ? `Beat ${activeIdx + 1} / ${beats.length}`
      : "Speaker Notes";

    const noteKey = `${h}:${activeIdx}:${showAllNotes ? "all" : "focus"}`;
    if (noteKey !== lastRenderedNoteKey) {
      lastRenderedNoteKey = noteKey;
      elNotesContainer.innerHTML = "";

      if (showAllNotes) {
        beats.forEach((b, i) => {
          const card = document.createElement("div");
          card.className = "p-note-card" + (i === activeIdx ? "" : " is-dim");
          card.innerHTML = `<div class="p-note-cue">${i + 1}/${beats.length} · ${b.cue}</div><p class="p-notes-text"></p>`;
          card.querySelector(".p-notes-text").textContent = b.text;
          elNotesContainer.appendChild(card);
          if (i === activeIdx) {
            setTimeout(() => card.scrollIntoView({ block: "nearest", behavior: "smooth" }), 40);
          }
        });
      } else {
        const cur = beats[activeIdx];
        const card = document.createElement("div");
        card.className = "p-note-card";
        card.innerHTML = `<div class="p-note-cue">${cur.cue}</div><p class="p-notes-text"></p>`;
        card.querySelector(".p-notes-text").textContent = cur.text;
        elNotesContainer.appendChild(card);

        const nextBeat = beats[activeIdx + 1];
        const hint = document.createElement("div");
        hint.className = "p-note-next-hint";
        if (nextBeat) {
          hint.innerHTML = `Next tap &rarr; <strong>${nextBeat.cue}</strong>`;
        } else if (nextEl) {
          hint.innerHTML = `Next tap &rarr; <strong>Slide ${h + 2}: ${getSlideTitle(nextEl, h + 1)}</strong>`;
        } else {
          hint.innerHTML = `<strong>End of presentation</strong>`;
        }
        elNotesContainer.appendChild(hint);
        if (elBody) elBody.scrollTop = 0;
      }
    }

    renderRemoteLab(slideEl);
  }

  async function enterPresenterMode(passphrase, silent = false) {
    if (!silent) {
      loginSubmit.disabled = true;
      loginSubmit.textContent = "Checking...";
      loginErr.textContent = "";
    }
    try {
      privKey = await decryptPrivateKey(passphrase);
      qa.cancel();
      qa.reset();
      isPresenter = true;
      isBroadcasting = false;
      liveSession = null;
      pausedState = null;
      pauseTimer();
      timerElapsedSec = 0;
      updateTimerUI();
      updateBroadcastControls();
      try { sessionStorage.setItem("presenterPass", passphrase); } catch (_) {}
      closeLoginModal();
      document.body.classList.add("is-presenter-open");
      showWaiting(false);
      Reveal.slide(0, 0, -1);
      updateGuestPill();
      refreshPresenterConsole();
      setSyncLog("Audience and monitor are on standby");
      publishSigned({ type: "waiting", ts: Date.now(), seq: ++seq }, { force: true, immediate: true });
    } catch (_) {
      if (!silent) {
        loginErr.textContent = "Incorrect passphrase.";
        passInput.select();
      }
    } finally {
      if (!silent) {
        loginSubmit.disabled = false;
        loginSubmit.textContent = "Unlock";
      }
    }
  }

  loginForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const val = passInput.value.trim();
    if (!val) { loginErr.textContent = "Please enter passphrase."; return; }
    enterPresenterMode(val, false);
  });

  // ========================================================================
  // Hook into Reveal.js Lifecycle
  // ========================================================================
  function onLocalSlideChange() {
    if (isPresenter) {
      refreshPresenterConsole();
      publishStateNow();
    } else if (guestLive && guestFollowing && !applyingRemote && !isProjector) {
      guestFollowing = false;
      qa.cancel();
      updateGuestPill();
    }
  }

  function initPresenterBridge() {
    window.addEventListener("v5:phasechange", publishStateNow);
    Reveal.on("slidechanged", onLocalSlideChange);
    Reveal.on("fragmentshown", onLocalSlideChange);
    Reveal.on("fragmenthidden", onLocalSlideChange);

    startGuestSync();
    if (isProjector || params.has("print-pdf")) return;

    let savedPass = null;
    try { savedPass = sessionStorage.getItem("presenterPass"); } catch (_) {}
    if (savedPass) {
      enterPresenterMode(savedPass, true);
    } else if (params.has("presenter")) {
      setTimeout(openLoginModal, 260);
    }
  }

  if (typeof Reveal !== "undefined") {
    if (Reveal.isReady && Reveal.isReady()) {
      initPresenterBridge();
    } else {
      Reveal.on("ready", initPresenterBridge);
    }
  }
})();
