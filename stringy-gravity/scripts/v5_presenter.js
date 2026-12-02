/* ==========================================================================
   V5 Presenter Console & Cryptographically Signed Live Audience Sync
   - Zero-backend HTTPS/SSE relay via ntfy.sh (works over port 443 / eduroam)
   - ECDSA P-256 signatures (Web Crypto API): impossible to hijack even on
     a public GitHub Pages repository!
   - Mobile-first Presenter Console: Speaker Notes, Timer, Slide Jumper,
     Remote Interactive Lab triggers (Near V_-, 3D Flux Lift, ln(1/d) slider)
   ========================================================================== */

(function () {
  const cfg = window.PRESENTER_CONFIG;
  if (!cfg || !cfg.channel || !cfg.publicJwk) return;

  const enc = new TextEncoder();
  const dec = new TextDecoder();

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
      const env = JSON.parse(rawStr);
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
  // State
  // ========================================================================
  const params = new URLSearchParams(window.location.search);
  const isProjector = params.has("projector") || params.has("screen");
  if (isProjector) document.body.classList.add("is-projector");

  let pubKey = null;
  let privKey = null;
  let isPresenter = false;
  let isBroadcasting = true;
  let guestLive = false;
  let guestFollowing = true;
  let latestPresenterState = null;
  let lastAppliedTs = 0;
  let applyingRemote = false;
  let eventSource = null;
  let seq = 0;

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
    clone.querySelectorAll("br").forEach((br) => br.replaceWith(" "));
    return clone.textContent.replace(/\s+/g, " ").trim();
  }

  function getSlideNotes(slideEl) {
    if (!slideEl) return "";
    const aside = slideEl.querySelector("aside.notes");
    return aside ? aside.textContent.replace(/\s+/g, " ").trim() : "No speaker notes for this slide.";
  }

  function getCurrentStateObj() {
    const idx = Reveal.getIndices();
    return {
      type: "state",
      h: idx.h || 0,
      v: idx.v || 0,
      f: typeof idx.f === "number" ? idx.f : -1,
      ts: Date.now(),
      seq: ++seq,
    };
  }

  // ========================================================================
  // Execute Interactive Action Locally (used by BOTH Presenter & Guests!)
  // ========================================================================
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
  // Publish (Presenter -> ntfy.sh)
  // ========================================================================
  async function publishSigned(payloadObj) {
    if (!privKey || !isBroadcasting) return;
    try {
      const envelope = await signPayload(privKey, payloadObj);
      await fetch(`${cfg.relay}/${cfg.channel}`, {
        method: "POST",
        body: JSON.stringify(envelope),
      });
      setSyncLog(`Synced · ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`);
    } catch (err) {
      setSyncLog("Offline / sync retry needed");
    }
  }

  async function publishStateNow() {
    if (!isPresenter || !isBroadcasting) return;
    await publishSigned(getCurrentStateObj());
  }

  async function publishActionNow(action, val) {
    applyInteractiveAction(action, val);
    if (!isPresenter || !isBroadcasting) return;
    const idx = Reveal.getIndices();
    await publishSigned({
      type: "action",
      h: idx.h || 0,
      v: idx.v || 0,
      f: typeof idx.f === "number" ? idx.f : -1,
      action,
      val,
      ts: Date.now(),
      seq: ++seq,
    });
  }

  // ========================================================================
  // Subscribe (Guest <- ntfy.sh SSE + initial poll)
  // ========================================================================
  function handleVerifiedMessage(msg, isInitialPoll) {
    if (!msg || typeof msg.ts !== "number") return;
    if (msg.ts < lastAppliedTs) return;
    // Ignore stale messages older than 3 hours
    if (Date.now() - msg.ts > 3 * 3600 * 1000) return;

    lastAppliedTs = msg.ts;

    if (msg.type === "end") {
      guestLive = false;
      latestPresenterState = null;
      updateGuestPill();
      return;
    }

    if (msg.type === "state" || msg.type === "action") {
      guestLive = true;
      latestPresenterState = msg;
      updateGuestPill();

      if (isPresenter) return; // Presenter drives locally
      if (!guestFollowing && !isProjector) return;

      applyingRemote = true;
      const cur = Reveal.getIndices();
      const targetF = typeof msg.f === "number" ? msg.f : -1;
      if (cur.h !== msg.h || cur.v !== msg.v || (cur.f ?? -1) !== targetF) {
        Reveal.slide(msg.h, msg.v, targetF);
      }
      if (msg.type === "action" && !isInitialPoll) {
        setTimeout(() => applyInteractiveAction(msg.action, msg.val), 60);
      } else if (msg.type === "action" && isInitialPoll) {
        setTimeout(() => applyInteractiveAction(msg.action, msg.val), 220);
      }
      setTimeout(() => { applyingRemote = false; }, 160);
    }
  }

  async function startGuestSync() {
    if (!window.crypto || !crypto.subtle) return;
    try {
      pubKey = await importPublicKey();
    } catch (_) {
      return;
    }

    // 1. Poll recent cached state (if talk is already live!)
    try {
      const resp = await fetch(`${cfg.relay}/${cfg.channel}/json?poll=1&since=3h`);
      if (resp.ok) {
        const text = await resp.text();
        const lines = text.trim().split("\n").filter(Boolean);
        let newest = null;
        for (const line of lines) {
          try {
            const ev = JSON.parse(line);
            if (ev.event !== "message" || !ev.message) continue;
            const verified = await verifyEnvelope(pubKey, ev.message);
            if (verified && (!newest || verified.ts >= newest.ts)) {
              newest = verified;
            }
          } catch (_) {}
        }
        if (newest) handleVerifiedMessage(newest, true);
      }
    } catch (_) {}

    // 2. Open persistent SSE stream for instant sub-second sync
    try {
      eventSource = new EventSource(`${cfg.relay}/${cfg.channel}/sse`);
      eventSource.onmessage = async (ev) => {
        try {
          const data = JSON.parse(ev.data);
          if (data.event !== "message" || !data.message) return;
          const verified = await verifyEnvelope(pubKey, data.message);
          if (verified) handleVerifiedMessage(verified, false);
        } catch (_) {}
      };
    } catch (_) {}
  }

  // ========================================================================
  // Build UI Elements
  // ========================================================================
  // 1. Discreet Presenter button at bottom-left
  const triggerBtn = document.createElement("button");
  triggerBtn.className = "presenter-trigger";
  triggerBtn.type = "button";
  triggerBtn.textContent = "· presenter";
  triggerBtn.title = "Open Presenter Remote";
  document.body.appendChild(triggerBtn);

  // 2. Guest Live Pill
  const guestPill = document.createElement("button");
  guestPill.className = "live-guest-pill";
  guestPill.type = "button";
  guestPill.innerHTML = `<span class="live-dot"></span><span class="live-pill-txt">LIVE · Following</span>`;
  document.body.appendChild(guestPill);

  function updateGuestPill() {
    if (isPresenter || isProjector || !guestLive) {
      guestPill.classList.remove("is-shown", "is-following", "is-detached");
      return;
    }
    guestPill.classList.add("is-shown");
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
      updateGuestPill();
    } else {
      guestFollowing = true;
      updateGuestPill();
      if (latestPresenterState) {
        applyingRemote = true;
        const m = latestPresenterState;
        Reveal.slide(m.h, m.v, typeof m.f === "number" ? m.f : -1);
        setTimeout(() => { applyingRemote = false; }, 160);
      }
    }
  });

  // 3. Login Modal
  const modalBg = document.createElement("div");
  modalBg.className = "p-modal-backdrop";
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
    modalBg.classList.add("is-open");
    setTimeout(() => passInput.focus(), 120);
  }

  function closeLoginModal() {
    modalBg.classList.remove("is-open");
  }

  triggerBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    openLoginModal();
  });

  modalBg.querySelector("#p-login-cancel").addEventListener("click", closeLoginModal);
  modalBg.addEventListener("click", (e) => {
    if (e.target === modalBg) closeLoginModal();
  });

  // 4. Full-Screen Presenter Console
  const consoleEl = document.createElement("div");
  consoleEl.className = "p-console";
  consoleEl.innerHTML = `
    <div class="p-topbar">
      <button type="button" class="p-live-badge" id="p-live-toggle" title="Pause or resume live broadcast">
        <span class="live-dot"></span><span id="p-live-lbl">LIVE</span>
      </button>
      <span class="p-timer" id="p-timer" title="Tap to start/pause · Double-tap to reset">00:00</span>
      <div class="p-top-btns">
        <button type="button" class="p-mini-btn" id="p-peek-btn">Slide</button>
        <button type="button" class="p-mini-btn" id="p-drawer-btn">Slides</button>
        <button type="button" class="p-mini-btn red" id="p-end-btn">End</button>
      </div>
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

    <div class="p-body">
      <span class="p-notes-label">Speaker Notes</span>
      <p class="p-notes-text" id="p-notes-text"></p>
      <div class="p-sync-log" id="p-sync-log">Ready · Signed ECDSA P-256</div>
    </div>

    <div class="p-drawer" id="p-drawer"></div>

    <div class="p-dock">
      <button type="button" class="p-nav-btn prev" id="p-prev-btn">&larr; Prev</button>
      <button type="button" class="p-nav-btn next" id="p-next-btn">Next &rarr;</button>
    </div>
  `;
  document.body.appendChild(consoleEl);

  const elLiveToggle = consoleEl.querySelector("#p-live-toggle");
  const elLiveLbl = consoleEl.querySelector("#p-live-lbl");
  const elTimer = consoleEl.querySelector("#p-timer");
  const elPeekBtn = consoleEl.querySelector("#p-peek-btn");
  const elDrawerBtn = consoleEl.querySelector("#p-drawer-btn");
  const elEndBtn = consoleEl.querySelector("#p-end-btn");
  const elSlideIdx = consoleEl.querySelector("#p-slide-idx");
  const elFragDots = consoleEl.querySelector("#p-frag-dots");
  const elSlideTitle = consoleEl.querySelector("#p-slide-title");
  const elNextLine = consoleEl.querySelector("#p-next-line");
  const elRemoteLab = consoleEl.querySelector("#p-remote-lab");
  const elNotesText = consoleEl.querySelector("#p-notes-text");
  const elSyncLog = consoleEl.querySelector("#p-sync-log");
  const elDrawer = consoleEl.querySelector("#p-drawer");

  function setSyncLog(msg) {
    if (elSyncLog) elSyncLog.textContent = msg;
  }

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
    timerInterval = setInterval(() => {
      timerElapsedSec++;
      updateTimerUI();
    }, 1000);
  }

  function pauseTimer() {
    timerRunning = false;
    if (timerInterval) clearInterval(timerInterval);
    timerInterval = null;
  }

  elTimer.addEventListener("click", () => {
    if (timerRunning) pauseTimer(); else startTimer();
  });
  elTimer.addEventListener("dblclick", () => {
    pauseTimer();
    timerElapsedSec = 0;
    updateTimerUI();
  });

  // Broadcast toggle
  elLiveToggle.addEventListener("click", () => {
    isBroadcasting = !isBroadcasting;
    elLiveToggle.classList.toggle("is-paused", !isBroadcasting);
    elLiveLbl.textContent = isBroadcasting ? "LIVE" : "PAUSED";
    if (isBroadcasting) publishStateNow();
  });

  // Peek at live slide toggle
  elPeekBtn.addEventListener("click", () => {
    const peeking = consoleEl.classList.toggle("is-peeking");
    elPeekBtn.classList.toggle("active", peeking);
    elPeekBtn.textContent = peeking ? "Notes" : "Slide";
  });

  // Slide jumper drawer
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
    const open = !elDrawer.classList.contains("is-open");
    if (open) buildDrawer();
    elDrawer.classList.toggle("is-open", open);
    elDrawerBtn.classList.toggle("active", open);
  });

  // End live session & exit presenter mode
  elEndBtn.addEventListener("click", async () => {
    if (privKey) {
      try {
        const envelope = await signPayload(privKey, { type: "end", ts: Date.now(), seq: ++seq });
        await fetch(`${cfg.relay}/${cfg.channel}`, { method: "POST", body: JSON.stringify(envelope) });
      } catch (_) {}
    }
    pauseTimer();
    isPresenter = false;
    privKey = null;
    try { sessionStorage.removeItem("presenterPass"); } catch (_) {}
    document.body.classList.remove("is-presenter-open");
    consoleEl.classList.remove("is-peeking");
    elDrawer.classList.remove("is-open");
    updateGuestPill();
  });

  // Big Prev / Next clicker buttons
  consoleEl.querySelector("#p-prev-btn").addEventListener("click", () => {
    Reveal.prev();
  });
  consoleEl.querySelector("#p-next-btn").addEventListener("click", () => {
    if (!timerRunning && timerElapsedSec === 0) startTimer();
    Reveal.next();
  });

  // Contextual Remote Interactive Controls for Slides 5, 9, 10, 16!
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
        <span class="p-remote-lab-lbl">Remote Live Sweep · ln(1/d) Edge Collapse</span>
        <div class="p-remote-slider-row">
          <input id="p-remote-edge" type="range" min="0" max="65" step="1" value="${curVal}" />
          <span id="p-remote-edge-val">${curVal === "0" ? "off" : "ln(1/d)=" + curVal}</span>
        </div>
        <div class="p-remote-btns">
          <button class="p-remote-pill" data-a="edge-slider" data-v="0">Off</button>
          <button class="p-remote-pill green" data-a="edge-slider" data-v="28">ln(1/d)=28</button>
          <button class="p-remote-pill red" data-a="edge-slider" data-v="48">ln(1/d)=48</button>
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
        sliderThrottle = setTimeout(() => publishActionNow("edge-slider", v), 130);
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
    elNotesText.textContent = getSlideNotes(slideEl);

    // Fragment dots
    const frags = slideEl ? Array.from(slideEl.querySelectorAll(".fragment")) : [];
    elFragDots.innerHTML = "";
    frags.forEach((f) => {
      const d = document.createElement("span");
      d.className = "p-frag-dot" + (f.classList.contains("visible") ? " on" : "");
      elFragDots.appendChild(d);
    });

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
      isPresenter = true;
      isBroadcasting = true;
      elLiveToggle.classList.remove("is-paused");
      elLiveLbl.textContent = "LIVE";
      try { sessionStorage.setItem("presenterPass", passphrase); } catch (_) {}
      closeLoginModal();
      document.body.classList.add("is-presenter-open");
      updateGuestPill();
      refreshPresenterConsole();
      publishStateNow();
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
      // Guest manually navigated away -> detach smoothly without fighting them!
      guestFollowing = false;
      updateGuestPill();
    }
  }

  function initPresenterBridge() {
    Reveal.on("slidechanged", onLocalSlideChange);
    Reveal.on("fragmentshown", onLocalSlideChange);
    Reveal.on("fragmenthidden", onLocalSlideChange);

    startGuestSync();

    // Auto-restore presenter session on refresh (same tab only)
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
