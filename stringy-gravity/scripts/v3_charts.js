/* ==========================================================================
   V2 (Refined) — Hero-Sized Open-Axis Tufte Animated SVG Plots
   Matched to unified light gallery luminance (#FFFFFF & #EDF1F8)
   ========================================================================== */

(function () {
  const SVG_NS = "http://www.w3.org/2000/svg";
  const SQRT3 = Math.sqrt(3);
  const X_MINUS = (3 - SQRT3) / 2;
  const X_PLUS = (3 + SQRT3) / 2;

  const C = {
    ink: "#111318",
    muted: "#6C7280",
    klein: "#1A47C8",
    vermilion: "#DF3B2B",
    emerald: "#0C8567",
    amber: "#C97A10",
    violet: "#6838A8",
    grid: "#EFF0F5",
    stream: "#ADB4C4",
    arrow: "#757E93",
    shade: "#F3F5FA",
  };

  function el(tag, attrs = {}, parent = null) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    if (parent) parent.appendChild(node);
    return node;
  }

  function txt(content, attrs = {}, parent = null) {
    const node = el("text", attrs, parent);
    node.textContent = content;
    return node;
  }

  function makeScales(xlim, ylim, pad, W, H) {
    const sx = (x) => pad.l + ((x - xlim[0]) / (xlim[1] - xlim[0])) * (W - pad.l - pad.r);
    const sy = (y) => H - pad.b - ((y - ylim[0]) / (ylim[1] - ylim[0])) * (H - pad.t - pad.b);
    return { sx, sy };
  }

  function makeLogYScales(xlim, logYlim, pad, W, H) {
    const sx = (x) => pad.l + ((x - xlim[0]) / (xlim[1] - xlim[0])) * (W - pad.l - pad.r);
    const sy = (y) => {
      const ly = Math.log10(Math.max(y, 1e-20));
      return H - pad.b - ((ly - logYlim[0]) / (logYlim[1] - logYlim[0])) * (H - pad.t - pad.b);
    };
    return { sx, sy };
  }

  function pathFromPts(pts, sx, sy) {
    if (!pts || pts.length < 2) return "";
    let d = `M ${sx(pts[0][0]).toFixed(2)} ${sy(pts[0][1]).toFixed(2)}`;
    for (let i = 1; i < pts.length; i++) {
      d += ` L ${sx(pts[i][0]).toFixed(2)} ${sy(pts[i][1]).toFixed(2)}`;
    }
    return d;
  }

  function addFlowParticle(pathD, color, durSec, beginSec, radius, parent, opacity = 0.9) {
    if (!pathD) return;
    const dot = el("circle", { r: radius, fill: color, opacity }, parent);
    el("animateMotion", { dur: `${durSec}s`, begin: `${beginSec}s`, repeatCount: "indefinite", path: pathD, calcMode: "linear" }, dot);
    el("animate", {
      attributeName: "opacity",
      values: `0;${opacity};${opacity};0`,
      keyTimes: "0;0.12;0.86;1",
      dur: `${durSec}s`, begin: `${beginSec}s`, repeatCount: "indefinite",
    }, dot);
  }

  function drawMidArrow(pts, sx, sy, color, parent, frac = 0.5, size = 5.2) {
    if (!pts || pts.length < 5) return;
    const idx = Math.max(1, Math.min(pts.length - 2, Math.floor(pts.length * frac)));
    const x1 = sx(pts[idx - 1][0]), y1 = sy(pts[idx - 1][1]);
    const x2 = sx(pts[idx + 1][0]), y2 = sy(pts[idx + 1][1]);
    const dx = x2 - x1, dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 1e-3) return;
    const ux = dx / len, uy = dy / len;
    const px = sx(pts[idx][0]), py = sy(pts[idx][1]);
    const tipX = px + ux * size * 0.6, tipY = py + uy * size * 0.6;
    const baseX = px - ux * size * 0.8, baseY = py - uy * size * 0.8;
    const wx = -uy * size * 0.55, wy = ux * size * 0.55;
    el("path", {
      d: `M ${tipX.toFixed(1)} ${tipY.toFixed(1)} L ${(baseX + wx).toFixed(1)} ${(baseY + wy).toFixed(1)} L ${(baseX - wx).toFixed(1)} ${(baseY - wy).toFixed(1)} Z`,
      fill: color
    }, parent);
  }

  function drawOpenAxes(svg, pad, W, H) {
    el("line", { x1: pad.l, y1: pad.t, x2: pad.l, y2: H - pad.b, stroke: C.ink, "stroke-width": 1.3 }, svg);
    el("line", { x1: pad.l, y1: H - pad.b, x2: W - pad.r, y2: H - pad.b, stroke: C.ink, "stroke-width": 1.3 }, svg);
  }

  function attachTooltip(container, targetNode, htmlContent) {
    let tip = container.querySelector(".svg-tooltip");
    if (!tip) {
      tip = document.createElement("div");
      tip.className = "svg-tooltip";
      container.appendChild(tip);
    }
    targetNode.style.cursor = "pointer";
    targetNode.addEventListener("mouseenter", (e) => {
      tip.innerHTML = htmlContent;
      tip.classList.add("visible");
      const rect = container.getBoundingClientRect();
      tip.style.left = Math.min(rect.width - 230, Math.max(8, e.clientX - rect.left + 12)) + "px";
      tip.style.top = Math.max(8, e.clientY - rect.top - 58) + "px";
    });
    targetNode.addEventListener("mouseleave", () => tip.classList.remove("visible"));
  }

  function drawEq(cx, cy, type, label, pos, parent, container, tipHtml) {
    const g = el("g", { class: "eq-node" }, parent);
    el("circle", { cx, cy, r: 15, fill: "transparent" }, g);
    if (type === "sink") {
      el("circle", { cx, cy, r: 6.8, fill: C.emerald, stroke: "#FFFFFF", "stroke-width": 2.2 }, g);
    } else if (type === "saddle") {
      el("circle", { cx, cy, r: 6.8, fill: "#FFFFFF", stroke: C.amber, "stroke-width": 2.8 }, g);
    } else if (type === "source-plane") {
      const r = 7.5;
      el("path", { d: `M ${cx} ${cy - r} L ${cx + r} ${cy} L ${cx} ${cy + r} L ${cx - r} ${cy} Z`, fill: C.vermilion, stroke: "#FFFFFF", "stroke-width": 1.8 }, g);
    } else if (type === "unphysical") {
      const r = 5.4;
      el("path", { d: `M ${cx - r} ${cy - r} L ${cx + r} ${cy + r} M ${cx + r} ${cy - r} L ${cx - r} ${cy + r}`, stroke: C.vermilion, "stroke-width": 2.6, "stroke-linecap": "round" }, g);
    }
    if (label) {
      txt(label, {
        x: cx + (pos.dx || 0), y: cy + (pos.dy || -13),
        "text-anchor": pos.anchor || "middle", "font-size": pos.size || 13.5, "font-weight": 700,
        stroke: "#FFFFFF", "stroke-width": 4.2, "paint-order": "stroke",
        fill: pos.color || C.ink
      }, g);
    }
    if (tipHtml && container) attachTooltip(container, g, tipHtml);
  }

  /* ========================================================================
     0. Light Mist Architectural Cover Kinetic Phase Field (Slide 1)
     ======================================================================== */
  function renderCoverField() {
    const container = document.getElementById("v2-cover-bg");
    if (!container || !window.PLOT_DATA) return;
    const data = window.PLOT_DATA.fig1a;
    const W = 1280, H = 720;
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: "xMidYMid slice" }, container);
    const pad = { l: 430, r: -40, t: -20, b: 148 };
    const { sx, sy } = makeScales([-0.8, 3.3], [0.0, 1.55], pad, W, H);

    el("line", { x1: 420, y1: sy(0), x2: W, y2: sy(0), stroke: "rgba(26, 71, 200, 0.16)", "stroke-width": 1.2 }, svg);

    const g = el("g", {}, svg);
    const pG = el("g", {}, svg);
    data.lines_phys.forEach((pts, i) => {
      const d = pathFromPts(pts, sx, sy);
      const isHot = i % 5 === 0;
      el("path", {
        d, fill: "none",
        stroke: isHot ? C.vermilion : C.klein,
        "stroke-width": isHot ? 1.5 : 1.1,
        opacity: isHot ? 0.30 : 0.22,
      }, g);
      if (i % 2 === 0 && pts.length > 10) {
        addFlowParticle(d, isHot ? C.vermilion : C.klein, 5.8 + (i % 4) * 1.1, (i * 0.55) % 5.0, isHot ? 3.2 : 2.4, pG, 0.72);
      }
    });

    const flatLeft = data.flat_curve.filter((p) => p[1] >= 0 && p[0] <= X_MINUS + 0.02);
    const flatRight = data.flat_curve.filter((p) => p[1] >= 0 && p[0] >= X_PLUS - 0.02);
    [flatLeft, flatRight].forEach((branch) => {
      el("path", {
        d: pathFromPts(branch, sx, sy),
        fill: "none", stroke: C.klein, "stroke-width": 2.4, "stroke-dasharray": "8 6", opacity: 0.6
      }, svg);
    });

    [
      { x: 0, fill: C.emerald, stroke: "#FFFFFF" },
      { x: X_MINUS, fill: "#EDF1F8", stroke: C.vermilion },
      { x: X_PLUS, fill: C.emerald, stroke: "#FFFFFF" },
    ].forEach((pt) => {
      el("circle", { cx: sx(pt.x), cy: sy(0), r: 6.5, fill: pt.fill, stroke: pt.stroke, "stroke-width": 2.2 }, svg);
    });
  }

  function drawRegionBadge(cx, cy, title, sub, color, bgFill, parent) {
    const g = el("g", {}, parent);
    const w = sub ? 94 : 62;
    const h = sub ? 34 : 22;
    el("rect", {
      x: cx - w / 2, y: cy - h / 2, width: w, height: h, rx: 4,
      fill: bgFill, stroke: color, "stroke-width": 1, "stroke-opacity": "0.28"
    }, g);
    txt(title, {
      x: cx, y: sub ? cy - 2 : cy + 4, "text-anchor": "middle",
      "font-size": 10.5, "font-weight": 700, "letter-spacing": "0.08em",
      "font-family": "var(--font-mono)", fill: color
    }, g);
    if (sub) {
      txt(sub, {
        x: cx, y: cy + 12, "text-anchor": "middle",
        "font-size": 10.5, "font-weight": 600, fill: color, opacity: "0.85"
      }, g);
    }
  }

  function drawOpenClosedRegions(plotG, xlim, ymax, sx, sy, badgePositions) {
    // Exact flat parabola y = 1 - 2x + (2/3)x^2 in physical half-plane y >= 0
    const disc = Math.sqrt(1 + (2 / 3) * (ymax - 1));
    const xL = 1.5 - 1.5 * disc;
    const xR = 1.5 + 1.5 * disc;
    const nSteps = 44;

    const leftBranch = [];
    for (let i = 0; i <= nSteps; i++) {
      const xv = xL + (X_MINUS - xL) * (i / nSteps);
      leftBranch.push([xv, Math.max(0, 1 - 2 * xv + (2 / 3) * xv * xv)]);
    }
    const rightBranch = [];
    for (let i = 0; i <= nSteps; i++) {
      const xv = X_PLUS + (xR - X_PLUS) * (i / nSteps);
      rightBranch.push([xv, Math.max(0, 1 - 2 * xv + (2 / 3) * xv * xv)]);
    }

    // 1. Closed region (Omega_k < 0): between leftBranch, y=0, rightBranch, y=ymax
    const closedPts = [...leftBranch, ...rightBranch, [xL, ymax]];
    el("path", {
      d: pathFromPts(closedPts, sx, sy) + " Z",
      fill: "rgba(26, 71, 200, 0.055)", stroke: "none"
    }, plotG);

    // 2. Open-left region (Omega_k > 0)
    const openLeftPts = [[xlim[0], 0], [X_MINUS, 0], ...leftBranch.slice().reverse(), [xlim[0], ymax]];
    el("path", {
      d: pathFromPts(openLeftPts, sx, sy) + " Z",
      fill: "rgba(12, 133, 103, 0.055)", stroke: "none"
    }, plotG);

    // 3. Open-right region (Omega_k > 0)
    const openRightPts = [[X_PLUS, 0], [xlim[1], 0], [xlim[1], ymax], ...rightBranch.slice().reverse()];
    el("path", {
      d: pathFromPts(openRightPts, sx, sy) + " Z",
      fill: "rgba(12, 133, 103, 0.055)", stroke: "none"
    }, plotG);

    // Crisp subtle badges showing region identity & curvature sign
    if (badgePositions.closed) {
      drawRegionBadge(sx(badgePositions.closed[0]), sy(badgePositions.closed[1]), "CLOSED", "Ωₖ < 0", C.klein, "rgba(255,255,255,0.82)", plotG);
    }
    if (badgePositions.openL) {
      drawRegionBadge(sx(badgePositions.openL[0]), sy(badgePositions.openL[1]), "OPEN", "Ωₖ > 0", C.emerald, "rgba(255,255,255,0.82)", plotG);
    }
    if (badgePositions.openR) {
      drawRegionBadge(sx(badgePositions.openR[0]), sy(badgePositions.openR[1]), "OPEN", "Ωₖ > 0", C.emerald, "rgba(255,255,255,0.82)", plotG);
    }
  }

  function addSpotlight(spotId, cx, cy, color, parent, extraFn = null) {
    const g = el("g", { id: spotId, class: "v2-spot" }, parent);
    el("circle", { cx, cy, r: 22, fill: color, opacity: "0.12" }, g);
    el("circle", { cx, cy, r: 16, fill: "none", stroke: color, "stroke-width": 1.8, "stroke-dasharray": "4 3" }, g);
    el("circle", { cx, cy, r: 18, fill: "none", stroke: color, "stroke-width": 2.0, class: "flux-pulse-ring" }, g);
    if (extraFn) extraFn(g);
    return g;
  }

  function setSpotlight(spotId, on) {
    const node = document.getElementById(spotId);
    if (node) node.classList.toggle("spot-on", !!on);
  }

  /* ========================================================================
     1. Fig. 1(a) — Hero-Sized Base System with 4-Stage Progressive Build!
        Stage 0: Axes, excluded Omega_h<0, flat parabola Omega_k=0, B1/B2/B3
        Stage 1: Physical streamlines slowly trace in wave + arrows + live beads
        Stage 2: Unphysical root (1, -1/3) & Omega_h < 0 streamlines trace in
        Stage 3: Remark 1 vermilion flux arrow traces down into B2 + pulse
     ======================================================================== */
  function renderFig1a(id) {
    const container = document.getElementById(id);
    if (!container || !window.PLOT_DATA) return;
    const data = window.PLOT_DATA.fig1a;
    const W = 680, H = 495;
    const pad = { l: 56, r: 16, t: 12, b: 48 };
    const { sx, sy } = makeScales(data.xlim, data.ylim, pad, W, H);
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}` }, container);
    const defs = el("defs", {}, svg);
    const clip = el("clipPath", { id: "v2-clip-1a" }, defs);
    el("rect", { x: pad.l, y: pad.t, width: W - pad.l - pad.r, height: H - pad.t - pad.b }, clip);

    const pat = el("pattern", { id: "v2-hatch", width: 8, height: 8, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" }, defs);
    el("rect", { width: 8, height: 8, fill: "#FEF3F2" }, pat);
    el("line", { x1: 0, y1: 0, x2: 0, y2: 8, stroke: "#F6D4D0", "stroke-width": 1.5 }, pat);

    const plotG = el("g", { "clip-path": "url(#v2-clip-1a)" }, svg);
    // Crisp open (emerald tint) vs closed (Klein tint) regions in physical half-plane Omega_h >= 0
    drawOpenClosedRegions(plotG, data.xlim, data.ylim[1], sx, sy, {
      closed: [1.5, 1.18],
      openL: [-0.52, 0.52],
      openR: [3.16, 0.42],
    });
    el("rect", { x: pad.l, y: sy(0), width: W - pad.l - pad.r, height: sy(data.ylim[0]) - sy(0), fill: "url(#v2-hatch)" }, plotG);

    [-0.5, 0, 0.5, 1.0, 1.5].forEach((yv) => {
      el("line", { x1: pad.l, y1: sy(yv), x2: W - pad.r, y2: sy(yv), stroke: yv === 0 ? "#8F96A6" : C.grid, "stroke-width": yv === 0 ? 1.5 : 1 }, plotG);
    });

    // --- STAGE 2 LAYER: Unphysical streamlines + root (1, -1/3) ---
    const unphysLayer = el("g", { id: "v2-1a-unphys", class: "v2-build-layer" }, plotG);
    const unphysDecor = el("g", { class: "v2-delayed-decor" }, unphysLayer);
    data.lines_unphys.forEach((pts, i) => {
      el("path", {
        d: pathFromPts(pts, sx, sy),
        fill: "none", stroke: "#E5BEBA", "stroke-width": 1.25,
        class: "v2-stream-path", "data-delay": (i * 0.08).toFixed(2)
      }, unphysLayer);
      drawMidArrow(pts, sx, sy, "#D29B95", unphysDecor, 0.5, 4.4);
    });
    addSpotlight("spot-unphys", sx(1), sy(-1 / 3), C.vermilion, unphysLayer);
    drawEq(sx(1), sy(-1 / 3), "unphysical", "(1, −1/3)", { dx: 13, dy: 5, anchor: "start", size: 12, color: C.vermilion }, unphysLayer, container, `<strong>Unphysical Source</strong><br/>x=1, Ωₕ=−1/3 · Eigenvalues: +2, +4`);

    // --- STAGE 1 LAYER: Physical streamlines (sorted left-to-right for graceful wave build!) ---
    const flowLayer = el("g", { id: "v2-1a-flow", class: "v2-build-layer" }, plotG);
    const flowDecor = el("g", { class: "v2-delayed-decor" }, flowLayer);
    const sortedPhys = data.lines_phys.slice().sort((a, b) => a[0][0] - b[0][0]);
    sortedPhys.forEach((pts, i) => {
      const d = pathFromPts(pts, sx, sy);
      const delaySec = (i / Math.max(1, sortedPhys.length - 1)) * 1.15;
      el("path", {
        d, fill: "none", stroke: C.stream, "stroke-width": 1.4,
        class: "v2-stream-path", "data-delay": delaySec.toFixed(2)
      }, flowLayer);
      drawMidArrow(pts, sx, sy, C.arrow, flowDecor, 0.48, 4.8);
      if (i % 3 === 0 && pts.length > 10) {
        const endX = pts[pts.length - 1][0];
        addFlowParticle(d, endX < 1.2 ? C.klein : C.emerald, 4.8 + (i % 3) * 0.9, (i * 0.55) % 4.0, 3.3, flowDecor, 0.86);
      }
    });

    // --- STAGE 0: Flat surface Omega_k = 0 + labels + B1, B2, B3 ---
    el("path", { d: pathFromPts(data.flat_curve, sx, sy), fill: "none", stroke: C.klein, "stroke-width": 2.8, "stroke-dasharray": "8 5", class: "anim-sweep" }, plotG);

    txt("FLAT  Ωₖ = 0", { x: sx(0.28), y: sy(1.32), "font-size": 12.5, "font-weight": 700, fill: C.klein, stroke: "#FFFFFF", "stroke-width": 4, "paint-order": "stroke" }, plotG);
    txt("Ωₕ < 0  (imaginary flux)", { x: sx(-0.88), y: sy(-0.42), "font-size": 12.5, "font-weight": 600, fill: C.vermilion }, plotG);

    // Point spotlights for B1, B2, B3 (triggered by Stage 0 or hover!)
    addSpotlight("spot-B1", sx(0), sy(0), C.emerald, plotG);
    addSpotlight("spot-B2", sx(X_MINUS), sy(0), C.amber, plotG);
    addSpotlight("spot-B3", sx(X_PLUS), sy(0), C.emerald, plotG);

    // --- STAGE 3 LAYER: Remark 1 vermilion flux arrow tracing into B2 ---
    const fluxLayer = el("g", { id: "v2-1a-flux", class: "v2-build-layer" }, plotG);
    const fluxDecor = el("g", { class: "v2-delayed-decor" }, fluxLayer);
    fluxDecor.style.transitionDelay = "0.75s";
    const bx = sx(X_MINUS), by = sy(0);
    el("circle", { cx: bx, cy: by, r: 22, fill: "none", stroke: C.vermilion, "stroke-width": 2.2, class: "flux-pulse-ring" }, fluxDecor);
    el("circle", { cx: bx, cy: by, r: 24, fill: "rgba(223, 59, 43, 0.1)", stroke: C.vermilion, "stroke-width": 1.6, "stroke-dasharray": "4 3" }, fluxDecor);
    const fluxD = `M ${sx(X_MINUS + 0.06).toFixed(1)} ${sy(0.58).toFixed(1)} Q ${sx(X_MINUS + 0.03).toFixed(1)} ${sy(0.28).toFixed(1)} ${bx.toFixed(1)} ${(by - 11).toFixed(1)}`;
    el("path", { d: fluxD, fill: "none", stroke: C.vermilion, "stroke-width": 3.4, "stroke-linecap": "round", class: "v2-flux-arrow-path", "data-delay": "0.05" }, fluxLayer);
    addFlowParticle(fluxD, C.vermilion, 1.9, 0, 4.5, fluxDecor, 0.98);
    el("path", { d: `M ${bx} ${by - 9} L ${bx - 6} ${by - 20} L ${bx + 6} ${by - 20} Z`, fill: C.vermilion }, fluxDecor);
    txt("μₕ = −6+2√3 < 0", { x: bx + 14, y: sy(0.45), "font-size": 13.5, "font-weight": 700, fill: C.vermilion, stroke: "#FFFFFF", "stroke-width": 4.2, "paint-order": "stroke" }, fluxDecor);

    drawEq(sx(0), sy(0), "sink", "B1 (Milne)", { dx: -8, dy: 23, color: C.emerald }, plotG, container, `<strong>B1 — Milne (Sink)</strong><br/>x=0, Ωₕ=0, Ωₖ=1, q=0<br/>Eigenvalues: −4, −2`);
    drawEq(sx(X_MINUS), sy(0), "saddle", "B2 (V₋)", { dx: 26, dy: 25, color: C.amber }, plotG, container, `<strong>B2 — Decelerating V₋ (Saddle)</strong><br/>x₋ ≈ 0.634, Ωₖ=0<br/>Eigenvalues: −6+2√3 (flux), −2+2√3`);
    drawEq(sx(X_PLUS), sy(0), "sink", "B3 (V₊)", { dx: 0, dy: 23, color: C.emerald }, plotG, container, `<strong>B3 — Superinflation V₊ (Sink)</strong><br/>x₊ ≈ 2.366, Ωₖ=0<br/>Eigenvalues: −6−2√3, −2−2√3`);

    drawOpenAxes(svg, pad, W, H);
    [-1, 0, 1, 2, 3].forEach((xv) => {
      el("line", { x1: sx(xv), y1: H - pad.b, x2: sx(xv), y2: H - pad.b + 5, stroke: C.ink }, svg);
      txt(String(xv), { x: sx(xv), y: H - pad.b + 20, "text-anchor": "middle", "font-size": 12.5, fill: C.ink }, svg);
    });
    [-0.5, 0, 0.5, 1.0, 1.5].forEach((yv) => {
      el("line", { x1: pad.l - 5, y1: sy(yv), x2: pad.l, y2: sy(yv), stroke: C.ink }, svg);
      txt(yv.toFixed(1), { x: pad.l - 9, y: sy(yv) + 4, "text-anchor": "end", "font-size": 12.5, fill: C.ink }, svg);
    });
    txt("x = φ̇ / H", { x: (pad.l + W - pad.r) / 2, y: H - 6, "text-anchor": "middle", "font-size": 14.5, "font-weight": 600, fill: C.ink }, svg);
    txt("Ωₕ", { x: 16, y: (pad.t + H - pad.b) / 2, "text-anchor": "middle", "font-size": 15.5, "font-weight": 600, fill: C.ink, transform: `rotate(-90 16 ${(pad.t + H - pad.b) / 2})` }, svg);
  }

  function setBuildLayerState(layerId, active) {
    const layer = document.getElementById(layerId);
    if (!layer) return;
    const wasActive = layer.classList.contains("is-active");
    if (active && !wasActive) {
      const paths = layer.querySelectorAll(".v2-stream-path, .v2-flux-arrow-path");
      paths.forEach((p) => {
        if (typeof p.getTotalLength !== "function") return;
        const len = p.getTotalLength();
        if (!len || !isFinite(len)) return;
        p.style.transition = "none";
        p.style.strokeDasharray = `${len.toFixed(1)}`;
        p.style.strokeDashoffset = `${len.toFixed(1)}`;
      });
      layer.getBoundingClientRect();
      layer.classList.add("is-active");
      paths.forEach((p) => {
        const d = p.getAttribute("data-delay") || "0";
        p.style.transition = "";
        p.style.transitionDelay = `${d}s`;
        p.style.strokeDashoffset = "0";
      });
    } else if (!active) {
      layer.classList.remove("is-active");
      const paths = layer.querySelectorAll(".v2-stream-path, .v2-flux-arrow-path");
      paths.forEach((p) => {
        if (typeof p.getTotalLength !== "function") return;
        const len = p.getTotalLength();
        if (!len || !isFinite(len)) return;
        p.style.transition = "none";
        p.style.transitionDelay = "0s";
        p.style.strokeDasharray = `${len.toFixed(1)}`;
        p.style.strokeDashoffset = `${len.toFixed(1)}`;
      });
    }
  }

  window.syncFig1aBuild = function (stage) {
    setBuildLayerState("v2-1a-flow", stage >= 1);
    setBuildLayerState("v2-1a-unphys", stage >= 2);
    setBuildLayerState("v2-1a-flux", stage >= 3);

    // Automatic point spotlights synchronized with active note!
    setSpotlight("spot-B1", stage === 0);
    setSpotlight("spot-B2", stage === 0);
    setSpotlight("spot-B3", stage === 0);
    setSpotlight("spot-unphys", stage === 2);

    // Highlight active right-hand note row
    const rows = [
      document.getElementById("v2-1a-row0"),
      document.getElementById("v2-frag-unphys"),
      document.getElementById("v2-frag-flux"),
    ];
    rows.forEach((r) => r && r.classList.remove("is-step-focus"));
    if (stage === 0 && rows[0]) rows[0].classList.add("is-step-focus");
    if (stage === 2 && rows[1]) rows[1].classList.add("is-step-focus");
    if (stage === 3 && rows[2]) rows[2].classList.add("is-step-focus");
  };

  /* ========================================================================
     2. Fig. 1(b) — Hero-Sized Flux-Free Plane with 4-Stage Progressive Build!
        Stage 0: Axes, flat parabola Omega_k=0, base points L1, L2, L3 + spotlights
        Stage 1: All 36 streamlines slowly trace left-to-right + arrows + live beads
        Stage 2: L5 (de Sitter-like sink) pops in + emerald spotlight & drop-line
        Stage 3: L4 (closed scaling saddle) pops in + amber spotlight & coord guides
     ======================================================================== */
  function renderFig1b(id) {
    const container = document.getElementById(id);
    if (!container || !window.PLOT_DATA) return;
    const data = window.PLOT_DATA.fig1b;
    const W = 680, H = 495;
    const pad = { l: 56, r: 16, t: 14, b: 62 };
    const { sx, sy } = makeScales(data.xlim, data.ylim, pad, W, H);
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}` }, container);
    const defs = el("defs", {}, svg);
    const clip = el("clipPath", { id: "v2-clip-1b" }, defs);
    el("rect", { x: pad.l, y: pad.t, width: W - pad.l - pad.r, height: H - pad.t - pad.b }, clip);
    const plotG = el("g", { "clip-path": "url(#v2-clip-1b)" }, svg);
    // Crisp open (emerald tint) vs closed (Klein tint) regions
    drawOpenClosedRegions(plotG, data.xlim, data.ylim[1], sx, sy, {
      closed: [1.75, 1.32],
      openL: [-0.56, 0.56],
      openR: [3.16, 0.36],
    });

    [0.4, 0.8, 1.2, 1.6].forEach((yv) => {
      el("line", { x1: pad.l, y1: sy(yv), x2: W - pad.r, y2: sy(yv), stroke: C.grid, "stroke-width": 1 }, plotG);
    });

    // --- STAGE 1 LAYER: All 36 streamlines slowly build left-to-right! ---
    const flowLayer = el("g", { id: "v2-1b-flow", class: "v2-build-layer" }, plotG);
    const flowDecor = el("g", { class: "v2-delayed-decor" }, flowLayer);
    const sortedLines = data.lines.slice().sort((a, b) => a[0][0] - b[0][0]);
    sortedLines.forEach((pts, i) => {
      const d = pathFromPts(pts, sx, sy);
      const delaySec = (i / Math.max(1, sortedLines.length - 1)) * 1.15;
      el("path", {
        d, fill: "none", stroke: C.stream, "stroke-width": 1.4,
        class: "v2-stream-path", "data-delay": delaySec.toFixed(2)
      }, flowLayer);
      drawMidArrow(pts, sx, sy, C.arrow, flowDecor, 0.5, 4.8);
      if (i % 3 === 0 && pts.length > 10) {
        const endX = pts[pts.length - 1][0];
        addFlowParticle(d, endX < 1.2 ? C.emerald : C.klein, 4.8 + (i % 3) * 0.8, (i * 0.5) % 4.0, 3.3, flowDecor, 0.86);
      }
    });

    // --- STAGE 0 (clipped curves & labels): Flat surface Omega_k = 0 (two physical branches) ---
    const flatL = data.flat_curve.filter((p) => p[0] <= X_MINUS + 0.02);
    const flatR = data.flat_curve.filter((p) => p[0] >= X_PLUS - 0.02);
    [flatL, flatR].forEach((branch) => {
      el("path", { d: pathFromPts(branch, sx, sy), fill: "none", stroke: C.klein, "stroke-width": 2.8, "stroke-dasharray": "8 5", class: "anim-sweep" }, plotG);
    });

    txt("FLAT  Ωₖ = 0", { x: sx(2.82), y: sy(0.95), "font-size": 12.5, "font-weight": 700, fill: C.klein, stroke: "#FFFFFF", "stroke-width": 4, "paint-order": "stroke" }, plotG);

    // Draw axes BEFORE unclipped markers/spotlights so L1, L2, L3 & their halos render 100% full!
    drawOpenAxes(svg, pad, W, H);
    [-1, 0, 1, 2, 3].forEach((xv) => {
      el("line", { x1: sx(xv), y1: H - pad.b, x2: sx(xv), y2: H - pad.b + 5, stroke: C.ink }, svg);
      txt(String(xv), { x: sx(xv), y: H - pad.b + 30, "text-anchor": "middle", "font-size": 12.5, fill: C.ink }, svg);
    });
    [0, 0.4, 0.8, 1.2, 1.6].forEach((yv) => {
      el("line", { x1: pad.l - 5, y1: sy(yv), x2: pad.l, y2: sy(yv), stroke: C.ink }, svg);
      txt(yv.toFixed(1), { x: pad.l - 9, y: sy(yv) + 4, "text-anchor": "end", "font-size": 12.5, fill: C.ink }, svg);
    });
    txt("x = φ̇ / H", { x: (pad.l + W - pad.r) / 2, y: H - 6, "text-anchor": "middle", "font-size": 14.5, "font-weight": 600, fill: C.ink }, svg);
    const lbl = el("text", { x: 16, y: (pad.t + H - pad.b) / 2, "text-anchor": "middle", "font-size": 15.5, "font-weight": 600, fill: C.ink, transform: `rotate(-90 16 ${(pad.t + H - pad.b) / 2})` }, svg);
    el("tspan", {}, lbl).textContent = "Ω";
    el("tspan", { dy: "4", "font-size": "11" }, lbl).textContent = "Λ";

    // --- UNCLIPPED OVERLAY LAYER FOR EQUILIBRIA & FULL RADAR SPOTLIGHTS ---
    const overlayG = el("g", {}, svg);

    addSpotlight("spot-L1", sx(0), sy(0), C.amber, overlayG);
    addSpotlight("spot-L2", sx(X_MINUS), sy(0), C.vermilion, overlayG);
    addSpotlight("spot-L3", sx(X_PLUS), sy(0), C.emerald, overlayG);

    drawEq(sx(0), sy(0), "saddle", "L1", { dx: -16, dy: -11, anchor: "end", color: C.amber }, overlayG, container, `<strong>L1 — Milne (Saddle)</strong><br/>Eigenvalues: −4, −2, +2`);
    drawEq(sx(X_MINUS), sy(0), "source-plane", "L2 (V₋)", { dx: 14, dy: -14, anchor: "start", color: C.vermilion }, overlayG, container, `<strong>L2 — Source in Ωₕ=0; Saddle in 3D!</strong><br/>Flux eigenvalue: −6+2√3`);
    drawEq(sx(X_PLUS), sy(0), "sink", "L3 (V₊)", { dx: 0, dy: -15, color: C.emerald }, overlayG, container, `<strong>L3 — V₊ (Sink)</strong><br/>Superinflationary vacuum`);

    // --- STAGE 2 LAYER: L5 (de Sitter-like sink at x=0, Omega_Lambda=1) ---
    const l5Layer = el("g", { id: "v2-1b-L5", class: "v2-build-layer" }, overlayG);
    el("line", { x1: pad.l, y1: sy(1), x2: sx(0), y2: sy(1), stroke: C.emerald, "stroke-width": 1.3, "stroke-dasharray": "4 3", opacity: 0.65 }, l5Layer);
    addSpotlight("spot-L5", sx(0), sy(1), C.emerald, l5Layer);
    drawEq(sx(0), sy(1), "sink", "L5 (dS)", { dx: 16, dy: 5, anchor: "start", color: C.emerald }, l5Layer, container, `<strong>L5 — de Sitter-like Sink</strong><br/>x=0, Ω_Λ=1, q=−1 · Eigenvalues: −6, −3, −2`);

    // --- STAGE 3 LAYER: L4 (closed coasting saddle at x=1, Omega_Lambda=2/3) ---
    const l4Layer = el("g", { id: "v2-1b-L4", class: "v2-build-layer" }, overlayG);
    el("line", { x1: sx(1), y1: sy(0), x2: sx(1), y2: sy(2 / 3), stroke: C.amber, "stroke-width": 1.3, "stroke-dasharray": "4 3", opacity: 0.65 }, l4Layer);
    el("line", { x1: pad.l, y1: sy(2 / 3), x2: sx(1), y2: sy(2 / 3), stroke: C.amber, "stroke-width": 1.3, "stroke-dasharray": "4 3", opacity: 0.55 }, l4Layer);
    addSpotlight("spot-L4", sx(1), sy(2 / 3), C.amber, l4Layer);
    drawEq(sx(1), sy(2 / 3), "saddle", "L4", { dx: 15, dy: -6, anchor: "start", color: C.amber }, l4Layer, container, `<strong>L4 — Closed Coasting Saddle</strong><br/>x=1, Ω_Λ=2/3, static in Einstein frame`);
  }

  window.syncFig1bBuild = function (stage) {
    setBuildLayerState("v2-1b-flow", stage >= 1);
    setBuildLayerState("v2-1b-L5", stage >= 2);
    setBuildLayerState("v2-1b-L4", stage >= 3);

    // Automatic point spotlights synchronized with active note!
    setSpotlight("spot-L1", stage === 0);
    setSpotlight("spot-L2", stage === 0);
    setSpotlight("spot-L3", stage === 0);
    setSpotlight("spot-L5", stage === 2);
    setSpotlight("spot-L4", stage === 3);

    const rows = [
      document.getElementById("v2-1b-row0"),
      document.getElementById("v2-1b-frag-l5"),
      document.getElementById("v2-1b-frag-l4"),
    ];
    rows.forEach((r) => r && r.classList.remove("is-step-focus"));
    if (stage === 0 && rows[0]) rows[0].classList.add("is-step-focus");
    if (stage === 2 && rows[1]) rows[1].classList.add("is-step-focus");
    if (stage === 3 && rows[2]) rows[2].classList.add("is-step-focus");
  };

  window.bindPointHoverSpotlights = function () {
    document.querySelectorAll(".pt-ref[data-spot]").forEach((elRef) => {
      const spotId = elRef.getAttribute("data-spot");
      let prevOn = false;
      elRef.addEventListener("mouseenter", () => {
        const node = document.getElementById(spotId);
        if (!node) return;
        prevOn = node.classList.contains("spot-on");
        node.classList.add("spot-on");
      });
      elRef.addEventListener("mouseleave", () => {
        const node = document.getElementById(spotId);
        if (!node) return;
        if (!prevOn) node.classList.remove("spot-on");
      });
    });
  };

  /* ========================================================================
     3. Fig. 2(a) & 2(b) — LARGE SIDE-BY-SIDE PANELS (560 x 345 each!)
     ======================================================================== */
  function renderFig2ab(idA, idB) {
    const data = window.PLOT_DATA && window.PLOT_DATA.fig2ab;
    if (!data) return;

    const contA = document.getElementById(idA);
    if (contA) {
      const W = 560, H = 345;
      const pad = { l: 50, r: 34, t: 12, b: 42 };
      const xlim = [-20, 6], ylim = [-1.7, 3.35];
      const { sx, sy } = makeScales(xlim, ylim, pad, W, H);
      const svg = el("svg", { viewBox: `0 0 ${W} ${H}` }, contA);
      const defs = el("defs", {}, svg);
      const clip = el("clipPath", { id: "v2-clip-2a" }, defs);
      el("rect", { x: pad.l, y: pad.t, width: W - pad.l - pad.r, height: H - pad.t - pad.b }, clip);
      const plotG = el("g", { "clip-path": "url(#v2-clip-2a)" }, svg);

      el("rect", { x: pad.l, y: sy(X_PLUS), width: W - pad.l - pad.r, height: sy(X_MINUS) - sy(X_PLUS), fill: C.shade }, plotG);
      el("line", { x1: pad.l, y1: sy(X_PLUS), x2: W - pad.r, y2: sy(X_PLUS), stroke: "#C2C7D4", "stroke-dasharray": "4 3" }, plotG);
      el("line", { x1: pad.l, y1: sy(X_MINUS), x2: W - pad.r, y2: sy(X_MINUS), stroke: "#C2C7D4", "stroke-dasharray": "4 3" }, plotG);
      el("line", { x1: pad.l, y1: sy(0), x2: W - pad.r, y2: sy(0), stroke: "#DCDFE8" }, plotG);
      txt("inaccessible flat gap  (x₋ < x < x₊)", { x: sx(-7), y: sy(1.5), "text-anchor": "middle", "font-size": 12.5, "font-style": "italic", fill: C.muted }, plotG);

      [
        { id: "upper_3", color: C.violet, lbl: "x₀ = 3", lx: -14.5, ly: 2.86, delay: "" },
        { id: "lower_05", color: C.amber, lbl: "x₀ = 0.5", lx: -17.2, ly: 0.74, delay: "delay-1" },
        { id: "lower_flux", color: C.emerald, lbl: "x₀=0, Ωₕ₀=0.9", lx: -7.5, ly: 0.36, delay: "delay-2" },
        { id: "lower_m15", color: C.klein, lbl: "x₀ = −1.5", lx: -15.5, ly: -1.16, delay: "delay-3" },
      ].forEach((st, idx) => {
        const c = data[st.id];
        const pts = c.N.map((nv, i) => [nv, c.x[i]]).filter((p) => p[0] <= xlim[1] + 0.5);
        const d = pathFromPts(pts, sx, sy);
        el("path", { d, fill: "none", stroke: st.color, "stroke-width": 2.7, "stroke-linecap": "round", class: `anim-trace ${st.delay}` }, plotG);
        addFlowParticle(d, st.color, 5.2, idx * 0.7, 3.8, plotG, 0.92);
        txt(st.lbl, { x: sx(st.lx), y: sy(st.ly), "font-size": 12.5, "font-weight": 700, fill: st.color }, plotG);
      });

      txt("V₊", { x: W - pad.r + 7, y: sy(X_PLUS) + 4, "font-size": 13, "font-weight": 700, fill: C.violet }, svg);
      txt("V₋", { x: W - pad.r + 7, y: sy(X_MINUS) + 4, "font-size": 13, "font-weight": 700, fill: C.muted }, svg);
      txt("GR", { x: W - pad.r + 7, y: sy(0) + 4, "font-size": 13, "font-weight": 700, fill: C.emerald }, svg);

      drawOpenAxes(svg, pad, W, H);
      [-20, -15, -10, -5, 0, 5].forEach((nv) => {
        el("line", { x1: sx(nv), y1: H - pad.b, x2: sx(nv), y2: H - pad.b + 5, stroke: C.ink }, svg);
        txt(String(nv), { x: sx(nv), y: H - pad.b + 19, "text-anchor": "middle", "font-size": 12, fill: C.ink }, svg);
      });
      [-1, 0, 1, 2, 3].forEach((yv) => {
        el("line", { x1: pad.l - 5, y1: sy(yv), x2: pad.l, y2: sy(yv), stroke: C.ink }, svg);
        txt(String(yv), { x: pad.l - 9, y: sy(yv) + 4, "text-anchor": "end", "font-size": 12, fill: C.ink }, svg);
      });
      txt("N = ln a", { x: (pad.l + W - pad.r) / 2, y: H - 5, "text-anchor": "middle", "font-size": 13, "font-weight": 600, fill: C.ink }, svg);
      txt("x = φ̇ / H", { x: 15, y: (pad.t + H - pad.b) / 2, "text-anchor": "middle", "font-size": 13.5, "font-weight": 600, fill: C.ink, transform: `rotate(-90 15 ${(pad.t + H - pad.b) / 2})` }, svg);
    }

    const contB = document.getElementById(idB);
    if (contB) {
      const W = 560, H = 345;
      const pad = { l: 58, r: 16, t: 12, b: 42 };
      const xlim = [-20, 6], logYlim = [-12, 0.8];
      const { sx, sy } = makeLogYScales(xlim, logYlim, pad, W, H);
      const svg = el("svg", { viewBox: `0 0 ${W} ${H}` }, contB);
      const defs = el("defs", {}, svg);
      const clip = el("clipPath", { id: "v2-clip-2b" }, defs);
      el("rect", { x: pad.l, y: pad.t, width: W - pad.l - pad.r, height: H - pad.t - pad.b }, clip);
      const plotG = el("g", { "clip-path": "url(#v2-clip-2b)" }, svg);

      [-12, -9, -6, -3, 0].forEach((p) => {
        el("line", { x1: pad.l, y1: sy(Math.pow(10, p)), x2: W - pad.r, y2: sy(Math.pow(10, p)), stroke: C.grid }, plotG);
      });

      [
        { id: "lower_05", color: C.amber },
        { id: "lower_m15", color: C.klein },
        { id: "lower_flux", color: C.emerald },
      ].forEach((st, idx) => {
        const c = data[st.id];
        const ptsX = c.N.map((nv, i) => [nv, c.absx[i]]).filter((p) => p[0] <= xlim[1] + 0.5 && p[1] >= 1e-13);
        el("path", { d: pathFromPts(ptsX, sx, sy), fill: "none", stroke: st.color, "stroke-width": 2.4, class: `anim-trace delay-${idx}` }, plotG);
      });

      const cf = data["lower_flux"];
      const ptsH = cf.N.map((nv, i) => [nv, cf.oh[i]]).filter((p) => p[0] <= xlim[1] + 0.5 && p[1] >= 1e-13);
      const dH = pathFromPts(ptsH, sx, sy);
      el("path", { d: dH, fill: "none", stroke: C.emerald, "stroke-width": 2.4, "stroke-dasharray": "5 3", class: "anim-sweep delay-2" }, plotG);
      addFlowParticle(dH, C.emerald, 4.8, 0.5, 3.4, plotG, 0.9);

      const guide1 = [[-16, Math.exp(-(-16 + 16)) * 0.04], [-6, Math.exp(-(-6 + 16)) * 0.04]];
      const guide2 = [[-18, Math.exp(-2 * (-18 + 18)) * 0.05], [-9, Math.exp(-2 * (-9 + 18)) * 0.05]];
      el("path", { d: pathFromPts(guide1, sx, sy), fill: "none", stroke: C.ink, "stroke-width": 1.7, "stroke-dasharray": "6 4" }, plotG);
      el("path", { d: pathFromPts(guide2, sx, sy), fill: "none", stroke: C.vermilion, "stroke-width": 1.7, "stroke-dasharray": "6 4" }, plotG);

      txt("|x| ∝ e⁻ᴺ", { x: sx(-8.2), y: sy(1.8e-5), "font-size": 12.5, "font-weight": 700, fill: C.ink, stroke: "#FFFFFF", "stroke-width": 4, "paint-order": "stroke" }, plotG);
      txt("Ωₕ ∝ e⁻²ᴺ", { x: sx(-17.8), y: sy(1.2e-8), "font-size": 12.5, "font-weight": 700, fill: C.vermilion, stroke: "#FFFFFF", "stroke-width": 4, "paint-order": "stroke" }, plotG);

      drawOpenAxes(svg, pad, W, H);
      [-20, -15, -10, -5, 0, 5].forEach((nv) => {
        el("line", { x1: sx(nv), y1: H - pad.b, x2: sx(nv), y2: H - pad.b + 5, stroke: C.ink }, svg);
        txt(String(nv), { x: sx(nv), y: H - pad.b + 19, "text-anchor": "middle", "font-size": 12, fill: C.ink }, svg);
      });
      [-12, -9, -6, -3, 0].forEach((p) => {
        const py = sy(Math.pow(10, p));
        el("line", { x1: pad.l - 5, y1: py, x2: pad.l, y2: py, stroke: C.ink }, svg);
        txt(`10${p === 0 ? "⁰" : p === -3 ? "⁻³" : p === -6 ? "⁻⁶" : p === -9 ? "⁻⁹" : "⁻¹²"}`, { x: pad.l - 9, y: py + 4, "text-anchor": "end", "font-size": 12, fill: C.ink }, svg);
      });
      txt("N = ln a", { x: (pad.l + W - pad.r) / 2, y: H - 5, "text-anchor": "middle", "font-size": 13, "font-weight": 600, fill: C.ink }, svg);
      txt("|x|, Ωₕ", { x: 15, y: (pad.t + H - pad.b) / 2, "text-anchor": "middle", "font-size": 13.5, "font-weight": 600, fill: C.ink, transform: `rotate(-90 15 ${(pad.t + H - pad.b) / 2})` }, svg);
    }
  }

  /* ========================================================================
     4. Fig. 2(c) — Hero-Sized Matter Suppression (680 x 495)
     ======================================================================== */
  function renderFig2c(id) {
    const container = document.getElementById(id);
    const data = window.PLOT_DATA && window.PLOT_DATA.fig2c;
    if (!container || !data) return;

    const W = 680, H = 495;
    const pad = { l: 62, r: 16, t: 14, b: 48 };
    const xlim = [6, 28], logYlim = [-5, 0.35];
    const { sx, sy } = makeLogYScales(xlim, logYlim, pad, W, H);
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}` }, container);
    const defs = el("defs", {}, svg);
    const clip = el("clipPath", { id: "v2-clip-2c" }, defs);
    el("rect", { x: pad.l, y: pad.t, width: W - pad.l - pad.r, height: H - pad.t - pad.b }, clip);
    const plotG = el("g", { "clip-path": "url(#v2-clip-2c)" }, svg);

    [-5, -4, -3, -2, -1, 0].forEach((p) => {
      el("line", { x1: pad.l, y1: sy(Math.pow(10, p)), x2: W - pad.r, y2: sy(Math.pow(10, p)), stroke: C.grid }, plotG);
    });

    const yBound = sy(data.bound_edge);
    el("line", { x1: pad.l, y1: yBound, x2: W - pad.r, y2: yBound, stroke: C.vermilion, "stroke-width": 1.8, "stroke-dasharray": "6 4", class: "anim-sweep delay-1" }, plotG);
    txt("Eq. (36) analytical bound: 0.00165", { x: sx(6.6), y: yBound - 8, "font-size": 12.5, "font-weight": 700, fill: C.vermilion }, plotG);

    const hz = data.x0_zero;
    const dZ = pathFromPts(hz.s.map((sv, i) => [sv, hz.om_sf[i]]).filter((p) => p[1] >= 1e-5), sx, sy);
    el("path", { d: dZ, fill: "none", stroke: C.klein, "stroke-width": 3.2, "stroke-linecap": "round", class: "anim-trace" }, plotG);
    addFlowParticle(dZ, C.klein, 5.4, 0.2, 4.4, plotG, 0.92);

    const he = data.near_edge;
    const dE = pathFromPts(he.s.map((sv, i) => [sv, he.om_sf[i]]).filter((p) => p[1] >= 1e-5), sx, sy);
    el("path", { d: dE, fill: "none", stroke: C.vermilion, "stroke-width": 3.2, "stroke-dasharray": "9 4 2 4", class: "anim-sweep delay-2" }, plotG);
    addFlowParticle(dE, C.vermilion, 4.0, 0.8, 4.2, plotG, 0.95);

    el("path", { d: pathFromPts(he.s.map((sv, i) => [sv, he.om_ef[i]]).filter((p) => p[1] >= 1e-5), sx, sy), fill: "none", stroke: C.amber, "stroke-width": 2.2, "stroke-dasharray": "3 3", class: "anim-sweep delay-1" }, plotG);

    let dotIdx = 0;
    for (let i = 0; i < hz.s.length; i += 24) {
      const sv = hz.s[i], fv = hz.fm[i];
      if (fv >= 1.2e-5 && sv >= 6.5 && sv <= 25.5) {
        const cNode = el("circle", { cx: sx(sv), cy: sy(fv), r: 4.6, fill: "#FFFFFF", stroke: C.ink, "stroke-width": 1.8, class: "pop-dot" }, plotG);
        cNode.style.transitionDelay = `${0.12 + dotIdx * 0.055}s`;
        dotIdx++;
      }
    }

    txt("x₀ = 0: Ωₘ peaks at 0.995", { x: sx(13.0), y: sy(0.28), "font-size": 13.5, "font-weight": 700, fill: C.klein, stroke: "#FFFFFF", "stroke-width": 4.2, "paint-order": "stroke" }, plotG);
    txt("near edge (d = e⁻⁶⁰):", { x: sx(10.8), y: sy(3.6e-4), "font-size": 13, "font-weight": 700, fill: C.vermilion }, plotG);
    txt("Einstein-frame peak 1.65×10⁻³", { x: sx(10.8), y: sy(1.65e-4), "font-size": 12.5, "font-weight": 600, fill: C.amber }, plotG);
    txt("string-frame peak 4.22×10⁻⁴", { x: sx(10.8), y: sy(7.8e-5), "font-size": 12.5, "font-weight": 600, fill: C.vermilion }, plotG);

    drawOpenAxes(svg, pad, W, H);
    [10, 15, 20, 25].forEach((sv) => {
      el("line", { x1: sx(sv), y1: H - pad.b, x2: sx(sv), y2: H - pad.b + 5, stroke: C.ink }, svg);
      txt(String(sv), { x: sx(sv), y: H - pad.b + 20, "text-anchor": "middle", "font-size": 12.5, fill: C.ink }, svg);
    });
    [-5, -4, -3, -2, -1, 0].forEach((p) => {
      const py = sy(Math.pow(10, p));
      el("line", { x1: pad.l - 5, y1: py, x2: pad.l, y2: py, stroke: C.ink }, svg);
      const sup = { "0": "⁰", "-1": "⁻¹", "-2": "⁻²", "-3": "⁻³", "-4": "⁻⁴", "-5": "⁻⁵" }[String(p)];
      txt(`10${sup}`, { x: pad.l - 9, y: py + 4, "text-anchor": "end", "font-size": 12, fill: C.ink }, svg);
    });

    const sLbl = el("text", { x: (pad.l + W - pad.r) / 2, y: H - 6, "text-anchor": "middle", "font-size": 14.5, "font-weight": 600, fill: C.ink }, svg);
    el("tspan", {}, sLbl).textContent = "s = ln(a";
    el("tspan", { dy: "3.5", "font-size": "10.5" }, sLbl).textContent = "E";
    el("tspan", { dy: "-3.5" }, sLbl).textContent = " / a";
    el("tspan", { dy: "3.5", "font-size": "10.5" }, sLbl).textContent = "E0";
    el("tspan", { dy: "-3.5" }, sLbl).textContent = ")";
    txt("fₘ , Ωₘ", { x: 16, y: (pad.t + H - pad.b) / 2, "text-anchor": "middle", "font-size": 15, "font-weight": 600, fill: C.ink, transform: `rotate(-90 16 ${(pad.t + H - pad.b) / 2})` }, svg);
  }

  /* ========================================================================
     5. Fig. 2(d) — Hero-Sized Coupling Growth + Larger Slope Inset (680 x 495)
     ======================================================================== */
  function renderFig2d(id) {
    const container = document.getElementById(id);
    const data = window.PLOT_DATA && window.PLOT_DATA.fig2d;
    if (!container || !data) return;

    const W = 680, H = 495;
    const pad = { l: 58, r: 66, t: 14, b: 48 };
    const xlim = [-4.1, 0.85], ylim = [-1.15, 5.15];
    const { sx, sy } = makeScales(xlim, ylim, pad, W, H);
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}` }, container);
    const defs = el("defs", {}, svg);
    const clip = el("clipPath", { id: "v2-clip-2d" }, defs);
    el("rect", { x: pad.l, y: pad.t, width: W - pad.l - pad.r, height: H - pad.t - pad.b }, clip);
    const plotG = el("g", { "clip-path": "url(#v2-clip-2d)" }, svg);

    [-1, 0, 1, 2, 3, 4, 5].forEach((yv) => {
      el("line", { x1: pad.l, y1: sy(yv), x2: W - pad.r, y2: sy(yv), stroke: yv === 0 ? "#C5C9D4" : C.grid }, plotG);
    });

    [
      { key: "0.0", color: C.ink, dash: "", width: 2.7 },
      { key: "0.3", color: C.klein, dash: "8 4", width: 2.4 },
      { key: "0.6", color: C.vermilion, dash: "9 4 2 4", width: 2.4 },
      { key: "0.9", color: C.emerald, dash: "3 3", width: 2.5 },
    ].forEach((m, idx) => {
      const c = data.curves[m.key];
      if (!c) return;
      const d = pathFromPts(c.x0.map((xv, i) => [xv, c.dphi[i]]), sx, sy);
      el("path", { d, fill: "none", stroke: m.color, "stroke-width": m.width, "stroke-dasharray": m.dash, class: m.dash ? `anim-sweep delay-${idx}` : `anim-trace delay-${idx}` }, plotG);
      if (idx === 0 || idx === 3) addFlowParticle(d, m.color, 5.2, idx * 0.9, 3.6, plotG, 0.9);
    });

    [
      { x: -1.5, y: -0.6259, color: C.klein },
      { x: 0.5, y: 1.1405, color: C.amber },
      { x: 0.0, y: 2.8029, color: C.emerald },
    ].forEach((mk) => {
      el("circle", { cx: sx(mk.x), cy: sy(mk.y), r: 5.6, fill: mk.color, stroke: "#FFFFFF", "stroke-width": 2, class: "eq-node" }, plotG);
    });

    // Larger, super crisp inset
    const ix = pad.l + 24, iy = pad.t + 16, iW = 248, iH = 170;
    const iPad = { l: 48, r: 12, t: 24, b: 32 };
    el("rect", { x: ix, y: iy, width: iW, height: iH, fill: "#FAFBFD", stroke: "#C5C9D4", "stroke-width": 1.1 }, svg);
    const iSx = (L) => ix + iPad.l + (L / 84) * (iW - iPad.l - iPad.r);
    const iSy = (sl) => iy + iH - iPad.b - ((sl - 0.15) / (0.98 - 0.15)) * (iH - iPad.t - iPad.b);

    el("rect", { x: iSx(4), y: iy + iPad.t, width: iSx(15) - iSx(4), height: iH - iPad.t - iPad.b, fill: "rgba(26, 71, 200, 0.1)" }, svg);
    [
      { val: SQRT3 / 2, lbl: "√3/2", col: C.klein },
      { val: SQRT3 / 3, lbl: "√3/3", col: C.amber },
      { val: SQRT3 / 6, lbl: "√3/6", col: C.vermilion },
    ].forEach((g) => {
      const py = iSy(g.val);
      el("line", { x1: ix + iPad.l, y1: py, x2: ix + iW - iPad.r, y2: py, stroke: g.col, "stroke-width": 1.1, "stroke-dasharray": "3 2", opacity: 0.8 }, svg);
      txt(g.lbl, { x: ix + iPad.l - 5, y: py + 4, "text-anchor": "end", "font-size": 11, "font-weight": 600, fill: g.col }, svg);
    });

    const dInset = pathFromPts(data.inset.L.map((L, i) => [L, data.inset.slope[i]]), iSx, iSy);
    el("path", { d: dInset, fill: "none", stroke: C.ink, "stroke-width": 2.4, class: "anim-trace delay-1" }, svg);
    addFlowParticle(dInset, C.vermilion, 4.4, 0.3, 3.3, svg, 0.95);

    txt("local slope  dΔφ∞ / d ln(1/d)", { x: ix + iW / 2 + 8, y: iy + 15, "text-anchor": "middle", "font-size": 11.5, "font-weight": 700, fill: C.ink }, svg);
    [0, 40, 80].forEach((L) => txt(String(L), { x: iSx(L), y: iy + iH - 16, "text-anchor": "middle", "font-size": 10.5, fill: C.ink }, svg));
    txt("ln(1/d)", { x: ix + iPad.l + (iW - iPad.l - iPad.r) / 2, y: iy + iH - 4, "text-anchor": "middle", "font-size": 11, "font-weight": 600, fill: C.ink }, svg);
    el("line", { x1: ix + iPad.l, y1: iy + iPad.t, x2: ix + iPad.l, y2: iy + iH - iPad.b, stroke: C.ink, "stroke-width": 1 }, svg);
    el("line", { x1: ix + iPad.l, y1: iy + iH - iPad.b, x2: ix + iW - iPad.r, y2: iy + iH - iPad.b, stroke: C.ink, "stroke-width": 1 }, svg);

    drawOpenAxes(svg, pad, W, H);
    el("line", { x1: W - pad.r, y1: pad.t, x2: W - pad.r, y2: H - pad.b, stroke: C.vermilion, "stroke-width": 1.2 }, svg);

    [-4, -3, -2, -1, 0].forEach((xv) => {
      el("line", { x1: sx(xv), y1: H - pad.b, x2: sx(xv), y2: H - pad.b + 5, stroke: C.ink }, svg);
      txt(String(xv), { x: sx(xv), y: H - pad.b + 20, "text-anchor": "middle", "font-size": 12.5, fill: C.ink }, svg);
    });
    [-1, 0, 1, 2, 3, 4, 5].forEach((yv) => {
      el("line", { x1: pad.l - 5, y1: sy(yv), x2: pad.l, y2: sy(yv), stroke: C.ink }, svg);
      txt(String(yv), { x: pad.l - 9, y: sy(yv) + 4, "text-anchor": "end", "font-size": 12.5, fill: C.ink }, svg);
    });
    [0.5, 1, 2, 5, 10, 20, 50, 100].forEach((g) => {
      const py = sy(Math.log(g));
      el("line", { x1: W - pad.r, y1: py, x2: W - pad.r + 5, y2: py, stroke: C.vermilion }, svg);
      txt(String(g), { x: W - pad.r + 9, y: py + 4, "text-anchor": "start", "font-size": 12, fill: C.vermilion }, svg);
    });

    txt("initial dilaton velocity x₀", { x: (pad.l + W - pad.r) / 2, y: H - 6, "text-anchor": "middle", "font-size": 14.5, "font-weight": 600, fill: C.ink }, svg);
    txt("Δφ₁₂ = φ(12) − φ₀", { x: 16, y: (pad.t + H - pad.b) / 2, "text-anchor": "middle", "font-size": 14.5, "font-weight": 600, fill: C.ink, transform: `rotate(-90 16 ${(pad.t + H - pad.b) / 2})` }, svg);
    const gsLbl = el("text", { x: W - 12, y: (pad.t + H - pad.b) / 2, "text-anchor": "middle", "font-size": 14, "font-weight": 600, fill: C.vermilion, transform: `rotate(90 ${W - 12} ${(pad.t + H - pad.b) / 2})` }, svg);
    el("tspan", {}, gsLbl).textContent = "g";
    el("tspan", { dy: "3.5", "font-size": "10" }, gsLbl).textContent = "s";
    el("tspan", { dy: "-3.5" }, gsLbl).textContent = "(12) / g";
    el("tspan", { dy: "3.5", "font-size": "10" }, gsLbl).textContent = "s,0";
  }

  /* ========================================================================
     6. V3 NEW — GR-Compatible Sources: Animated (w, lambda) Critical Line
        Stage 0: Axes, reference lines lambda=0 & lambda=2, bold lambda^GR = 1-3w
        Stage 1: Ordinary sources r(1/3,0), m(0,1), Lambda(-1,4) + off-line contrasts
        Stage 2: Live animated phi(t) constant-vs-rolling comparison inset!
     ======================================================================== */
  function renderCriticalLineChart(id) {
    const container = document.getElementById(id);
    if (!container) return;
    const W = 680, H = 485;
    const pad = { l: 58, r: 22, t: 18, b: 50 };
    const xlim = [-1.25, 1.35], ylim = [-0.55, 4.65];
    const { sx, sy } = makeScales(xlim, ylim, pad, W, H);
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}` }, container);
    const defs = el("defs", {}, svg);
    const clip = el("clipPath", { id: "v3-clip-crit" }, defs);
    el("rect", { x: pad.l, y: pad.t, width: W - pad.l - pad.r, height: H - pad.t - pad.b }, clip);
    const plotG = el("g", { "clip-path": "url(#v3-clip-crit)" }, svg);

    // Subtle background grid
    [-1, -0.5, 0, 0.5, 1].forEach((wv) => {
      el("line", { x1: sx(wv), y1: pad.t, x2: sx(wv), y2: H - pad.b, stroke: C.grid, "stroke-width": 1 }, plotG);
    });
    [0, 1, 2, 3, 4].forEach((lv) => {
      el("line", { x1: pad.l, y1: sy(lv), x2: W - pad.r, y2: sy(lv), stroke: C.grid, "stroke-width": 1 }, plotG);
    });

    // Reference horizontal coupling lines: lambda = 0 and lambda = 2
    el("line", { x1: pad.l, y1: sy(0), x2: W - pad.r, y2: sy(0), stroke: "#8C93A3", "stroke-width": 1.4, "stroke-dasharray": "6 4" }, plotG);
    txt("λ = 0  (bare ρᵢ independent of φ)", { x: sx(0.48), y: sy(-0.32), "font-size": 11.5, "font-style": "italic", fill: C.muted }, plotG);

    el("line", { x1: pad.l, y1: sy(2), x2: W - pad.r, y2: sy(2), stroke: "#8C93A3", "stroke-width": 1.4, "stroke-dasharray": "6 4" }, plotG);
    txt("λ = 2  (ρᵢ e²ᵠ independent of φ)", { x: sx(-0.18), y: sy(2.14), "font-size": 11.5, "font-style": "italic", fill: C.muted }, plotG);

    // Soft Klein-blue band hugging the critical line lambda = 1 - 3w
    const p1 = [-1.2, 4.6], p2 = [0.517, -0.55];
    const critD = `M ${sx(p1[0]).toFixed(1)} ${sy(p1[1]).toFixed(1)} L ${sx(p2[0]).toFixed(1)} ${sy(p2[1]).toFixed(1)}`;
    el("path", { d: critD, fill: "none", stroke: "rgba(26, 71, 200, 0.11)", "stroke-width": 20, "stroke-linecap": "round" }, plotG);
    el("path", { d: critD, fill: "none", stroke: C.klein, "stroke-width": 3.4, "stroke-linecap": "round", class: "anim-trace" }, plotG);
    addFlowParticle(critD, C.klein, 4.6, 0.2, 4.2, plotG, 0.85);

    // Critical line equation label rotated neatly along the line
    txt("GR critical line:  λ = 1 − 3w", {
      x: sx(-0.52), y: sy(2.85), "font-size": 13.5, "font-weight": 700, fill: C.klein,
      stroke: "#FFFFFF", "stroke-width": 4.2, "paint-order": "stroke"
    }, plotG);

    // --- STAGE 1: Source Points (on vs. off the critical line!) ---
    const ptsLayer = el("g", { id: "v3-crit-pts", class: "v3-stage" }, plotG);

    // Contrast dashed arrows from GR-compatible points to common non-GR prescriptions
    // Dust (0,1) -> point-particle dust (0,0)
    el("line", { x1: sx(0), y1: sy(1), x2: sx(0), y2: sy(0.08), stroke: C.muted, "stroke-width": 1.3, "stroke-dasharray": "4 3" }, ptsLayer);
    // Vacuum (-1,4) -> O(D,D) CC (-1,2)
    el("line", { x1: sx(-1), y1: sy(4), x2: sx(-1), y2: sy(2.1), stroke: C.vermilion, "stroke-width": 1.5, "stroke-dasharray": "4 3" }, ptsLayer);
    txt("≠ O(D,D) CC", {
      x: sx(-0.94), y: sy(3.05), "font-size": 11.5, "font-weight": 700, fill: C.vermilion,
      stroke: "#FFFFFF", "stroke-width": 3.5, "paint-order": "stroke"
    }, ptsLayer);

    // Off-line comparison points (hollow muted / vermilion)
    [
      { w: 0, l: 0, color: C.muted, lbl: "point-particle dust (0,0)", dx: -10, dy: 20, anchor: "end" },
      { w: -1, l: 2, color: C.vermilion, lbl: "O(D,D) CC (−1, 2)", dx: 12, dy: 4, anchor: "start" },
      { w: 1, l: 2, color: C.vermilion, lbl: "H-flux (1, 2) [sources φ̈]", dx: 0, dy: -16, anchor: "middle" },
    ].forEach((pt) => {
      el("circle", { cx: sx(pt.w), cy: sy(pt.l), r: 6.2, fill: "#FFFFFF", stroke: pt.color, "stroke-width": 2.4 }, ptsLayer);
      txt(pt.lbl, {
        x: sx(pt.w) + pt.dx, y: sy(pt.l) + pt.dy, "text-anchor": pt.anchor,
        "font-size": 12, "font-weight": 600, fill: pt.color,
        stroke: "#FFFFFF", "stroke-width": 3.8, "paint-order": "stroke"
      }, ptsLayer);
    });

    // On-critical-line GR-compatible points (bold filled Klein / Emerald dots + subtle pulse)
    [
      { w: 1 / 3, l: 0, color: C.emerald, lbl: "Radiation r  (1/3, 0)", dx: 13, dy: 4, anchor: "start" },
      { w: 0, l: 1, color: C.klein, lbl: "Dust m  (0, 1)", dx: 14, dy: 4, anchor: "start" },
      { w: -1, l: 4, color: C.klein, lbl: "Vacuum Λ  (−1, 4)", dx: 14, dy: 4, anchor: "start" },
    ].forEach((pt) => {
      el("circle", { cx: sx(pt.w), cy: sy(pt.l), r: 14, fill: pt.color, opacity: "0.14" }, ptsLayer);
      el("circle", { cx: sx(pt.w), cy: sy(pt.l), r: 7.2, fill: pt.color, stroke: "#FFFFFF", "stroke-width": 2.2 }, ptsLayer);
      txt(pt.lbl, {
        x: sx(pt.w) + pt.dx, y: sy(pt.l) + pt.dy, "text-anchor": pt.anchor,
        "font-size": 13, "font-weight": 700, fill: pt.color,
        stroke: "#FFFFFF", "stroke-width": 4.2, "paint-order": "stroke"
      }, ptsLayer);
    });

    // --- STAGE 2: Live Animated phi(t) Constant-vs-Rolling Comparison Inset! ---
    const insetLayer = el("g", { id: "v3-crit-inset", class: "v3-stage" }, svg);
    const ix = sx(0.24), iy = pad.t + 14, iW = 248, iH = 152;
    el("rect", { x: ix, y: iy, width: iW, height: iH, rx: 5, fill: "#FAFBFD", stroke: "#C4C9D6", "stroke-width": 1.2 }, insetLayer);
    txt("Dilaton response φ(t) at h = 0", { x: ix + iW / 2, y: iy + 20, "text-anchor": "middle", "font-size": 11.5, "font-weight": 700, fill: C.ink }, insetLayer);

    // Mini axes inside inset
    const axL = ix + 24, axR = ix + iW - 18, axB = iy + iH - 24, axT = iy + 36;
    el("line", { x1: axL, y1: axT, x2: axL, y2: axB, stroke: C.ink, "stroke-width": 1 }, insetLayer);
    el("line", { x1: axL, y1: axB, x2: axR, y2: axB, stroke: C.ink, "stroke-width": 1 }, insetLayer);
    txt("t", { x: axR + 6, y: axB + 4, "font-size": 10.5, "font-weight": 600, fill: C.ink }, insetLayer);
    txt("φ", { x: axL - 10, y: axT + 6, "font-size": 11, "font-weight": 600, fill: C.ink }, insetLayer);

    // Flat constant-phi trajectory (ON critical line -> GR!)
    const yFlat = (axT + axB) / 2 + 4;
    const flatPhiD = `M ${axL + 6} ${yFlat} L ${axR - 6} ${yFlat}`;
    el("path", { d: flatPhiD, fill: "none", stroke: C.emerald, "stroke-width": 2.6 }, insetLayer);
    addFlowParticle(flatPhiD, C.emerald, 3.2, 0, 4.0, insetLayer, 0.95);
    txt("on λ=1−3w: φ = const (GR)", { x: axL + 10, y: yFlat + 17, "font-size": 10.5, "font-weight": 700, fill: C.emerald }, insetLayer);

    // Rolling trajectory (OFF critical line -> dilaton sourced!)
    const rollPhiD = `M ${axL + 6} ${yFlat} Q ${(axL + axR) / 2} ${yFlat - 6} ${axR - 6} ${axT + 10}`;
    el("path", { d: rollPhiD, fill: "none", stroke: C.vermilion, "stroke-width": 2.4, "stroke-dasharray": "5 3" }, insetLayer);
    addFlowParticle(rollPhiD, C.vermilion, 3.2, 0, 3.8, insetLayer, 0.95);
    txt("off line: φ̈ sourced (rolls)", { x: axL + 10, y: axT + 14, "font-size": 10.5, "font-weight": 700, fill: C.vermilion }, insetLayer);

    // Open axes
    drawOpenAxes(svg, pad, W, H);
    [-1, -0.5, 0, 0.5, 1].forEach((wv) => {
      el("line", { x1: sx(wv), y1: H - pad.b, x2: sx(wv), y2: H - pad.b + 5, stroke: C.ink }, svg);
      txt(String(wv), { x: sx(wv), y: H - pad.b + 20, "text-anchor": "middle", "font-size": 12.5, fill: C.ink }, svg);
    });
    [0, 1, 2, 3, 4].forEach((lv) => {
      el("line", { x1: pad.l - 5, y1: sy(lv), x2: pad.l, y2: sy(lv), stroke: C.ink }, svg);
      txt(String(lv), { x: pad.l - 9, y: sy(lv) + 4, "text-anchor": "end", "font-size": 12.5, fill: C.ink }, svg);
    });
    txt("equation of state  w = p / ρ", { x: (pad.l + W - pad.r) / 2, y: H - 6, "text-anchor": "middle", "font-size": 14, "font-weight": 600, fill: C.ink }, svg);
    txt("dilaton charge  λ", { x: 16, y: (pad.t + H - pad.b) / 2, "text-anchor": "middle", "font-size": 14.5, "font-weight": 600, fill: C.ink, transform: `rotate(-90 16 ${(pad.t + H - pad.b) / 2})` }, svg);
  }

  window.syncCritLineBuild = function (stage) {
    const pts = document.getElementById("v3-crit-pts");
    const ins = document.getElementById("v3-crit-inset");
    if (pts) pts.classList.toggle("is-on", stage >= 1);
    if (ins) ins.classList.toggle("is-on", stage >= 2);
  };

  /* ========================================================================
     7. V3 NEW — Invariant Flat Surface Omega_k = 0 & Curvature Flow
        Stage 0: Curved separator Omega_k=0 + live flat/open/closed non-crossing orbits
        Stage 1: Deceleration (q > 0) outward vermilion arrows (GR flatness instability)
        Stage 2: Acceleration (q < 0) inward emerald arrows (late-time flattening!)
     ======================================================================== */
  function renderInvariantFlatChart(id) {
    const container = document.getElementById(id);
    if (!container) return;
    const W = 680, H = 485;
    const pad = { l: 56, r: 22, t: 18, b: 50 };
    const xlim = [-0.9, 3.5], ylim = [0.0, 1.65];
    const { sx, sy } = makeScales(xlim, ylim, pad, W, H);
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}` }, container);
    const defs = el("defs", {}, svg);
    const clip = el("clipPath", { id: "v3-clip-flat" }, defs);
    el("rect", { x: pad.l, y: pad.t, width: W - pad.l - pad.r, height: H - pad.t - pad.b }, clip);
    const plotG = el("g", { "clip-path": "url(#v3-clip-flat)" }, svg);

    // Exact Open vs Closed regions bounded by Omega_k = 0
    drawOpenClosedRegions(plotG, xlim, ylim[1], sx, sy, {
      closed: [1.5, 1.30],
      openL: [-0.52, 0.35],
      openR: [3.16, 0.35],
    });

    // Left & right physical branches of the invariant flat surface Omega_k = 0
    const leftPts = [], rightPts = [];
    for (let i = 0; i <= 50; i++) {
      const xl = -0.30 + (X_MINUS - (-0.30)) * (i / 50);
      leftPts.push([xl, Math.max(0, 1 - 2 * xl + (2 / 3) * xl * xl)]);
      const xr = X_PLUS + (3.30 - X_PLUS) * (i / 50);
      rightPts.push([xr, Math.max(0, 1 - 2 * xr + (2 / 3) * xr * xr)]);
    }
    const leftD = pathFromPts(leftPts, sx, sy);
    const rightD = pathFromPts(rightPts.slice().reverse(), sx, sy);

    // Glowing invariant manifold ribbon along left branch (expanding lower sheet!)
    el("path", { d: leftD, fill: "none", stroke: "rgba(26, 71, 200, 0.16)", "stroke-width": 16, "stroke-linecap": "round" }, plotG);
    el("path", { d: leftD, fill: "none", stroke: C.klein, "stroke-width": 3.4, class: "anim-trace" }, plotG);
    el("path", { d: rightD, fill: "none", stroke: C.klein, "stroke-width": 2.8, "stroke-dasharray": "8 5", class: "anim-sweep" }, plotG);

    // Live tracer bead sliding STRICTLY ALONG the invariant flat surface Omega_k = 0!
    // (From high Omega_total down to x=0, Omega=1 GR epoch!)
    const flatGlidePts = leftPts.filter((p) => p[0] <= 0.45 && p[0] >= -0.25);
    const flatGlideD = pathFromPts(flatGlidePts, sx, sy);
    addFlowParticle(flatGlideD, C.klein, 3.6, 0, 5.2, plotG, 0.96);

    // Non-crossing Open orbit (stays strictly on left of parabola!)
    const openOrbitD = `M ${sx(-0.55).toFixed(1)} ${sy(1.48).toFixed(1)} Q ${sx(-0.34).toFixed(1)} ${sy(0.88).toFixed(1)} ${sx(-0.22).toFixed(1)} ${sy(0.18).toFixed(1)}`;
    el("path", { d: openOrbitD, fill: "none", stroke: C.emerald, "stroke-width": 2.0, "stroke-dasharray": "5 4", opacity: 0.8 }, plotG);
    addFlowParticle(openOrbitD, C.emerald, 4.0, 0.4, 3.8, plotG, 0.9);

    // Non-crossing Closed orbit (stays strictly inside closed basin!)
    const closedOrbitD = `M ${sx(0.28).toFixed(1)} ${sy(1.52).toFixed(1)} Q ${sx(0.46).toFixed(1)} ${sy(0.95).toFixed(1)} ${sx(0.95).toFixed(1)} ${sy(0.55).toFixed(1)}`;
    el("path", { d: closedOrbitD, fill: "none", stroke: "#4B68C8", "stroke-width": 2.0, "stroke-dasharray": "5 4", opacity: 0.78 }, plotG);
    addFlowParticle(closedOrbitD, "#4B68C8", 4.2, 1.0, 3.8, plotG, 0.9);

    // Mark GR point (x=0, Omega=1) right ON the invariant flat surface!
    el("circle", { cx: sx(0), cy: sy(1), r: 7, fill: C.klein, stroke: "#FFFFFF", "stroke-width": 2.2 }, plotG);
    txt("GR epochs (0, 1)", {
      x: sx(0.11), y: sy(1.03), "font-size": 12.5, "font-weight": 700, fill: C.klein,
      stroke: "#FFFFFF", "stroke-width": 4, "paint-order": "stroke"
    }, plotG);
    txt("INVARIANT WALL  Ωₖ = 0", {
      x: sx(0.44), y: sy(0.32), "font-size": 12.5, "font-weight": 700, fill: C.klein,
      stroke: "#FFFFFF", "stroke-width": 4, "paint-order": "stroke"
    }, plotG);
    txt("no orbit can cross!", {
      x: sx(0.44), y: sy(0.20), "font-size": 11.5, "font-style": "italic", fill: C.ink,
      stroke: "#FFFFFF", "stroke-width": 3.5, "paint-order": "stroke"
    }, plotG);

    // Helper for crisp transverse arrows across the flat surface
    function drawTransverseArrow(x1, y1, x2, y2, color, parent) {
      const d = `M ${sx(x1).toFixed(1)} ${sy(y1).toFixed(1)} L ${sx(x2).toFixed(1)} ${sy(y2).toFixed(1)}`;
      el("path", { d, fill: "none", stroke: color, "stroke-width": 2.8, "stroke-linecap": "round" }, parent);
      const dx = sx(x2) - sx(x1), dy = sy(y2) - sy(y1), len = Math.hypot(dx, dy);
      const ux = dx / len, uy = dy / len;
      const tx = sx(x2), ty = sy(y2), sz = 6.5;
      const bx = tx - ux * sz * 1.1, by = ty - uy * sz * 1.1;
      const wx = -uy * sz * 0.65, wy = ux * sz * 0.65;
      el("path", { d: `M ${tx.toFixed(1)} ${ty.toFixed(1)} L ${(bx + wx).toFixed(1)} ${(by + wy).toFixed(1)} L ${(bx - wx).toFixed(1)} ${(by - wy).toFixed(1)} Z`, fill: color }, parent);
      addFlowParticle(d, color, 1.8, 0, 3.8, parent, 0.95);
    }

    // --- STAGE 1: Deceleration (q > 0) -> Outward repulsion (GR Flatness Instability!) ---
    const decelLayer = el("g", { id: "v3-flat-decel", class: "v3-stage" }, plotG);
    drawTransverseArrow(-0.08, 1.12, -0.42, 0.96, C.vermilion, decelLayer);
    drawTransverseArrow(0.06, 1.15, 0.42, 1.32, C.vermilion, decelLayer);
    txt("q > 0 (R4, M4): repels!", {
      x: sx(0.46), y: sy(1.42), "font-size": 12.5, "font-weight": 700, fill: C.vermilion,
      stroke: "#FFFFFF", "stroke-width": 4, "paint-order": "stroke"
    }, decelLayer);

    // --- STAGE 2: Acceleration (q < 0) -> Inward attraction (Late-time flattening at L5, V_+)! ---
    const accelLayer = el("g", { id: "v3-flat-accel", class: "v3-stage" }, plotG);
    drawTransverseArrow(2.38, 0.72, 2.74, 0.56, C.emerald, accelLayer);
    drawTransverseArrow(3.26, 0.82, 2.90, 0.68, C.emerald, accelLayer);
    txt("q < 0 (L5, V₊): attracts!", {
      x: sx(1.62), y: sy(0.84), "font-size": 12.5, "font-weight": 700, fill: C.emerald,
      stroke: "#FFFFFF", "stroke-width": 4, "paint-order": "stroke"
    }, accelLayer);

    drawOpenAxes(svg, pad, W, H);
    [-0.5, 0, 1, 2, 3].forEach((xv) => {
      el("line", { x1: sx(xv), y1: H - pad.b, x2: sx(xv), y2: H - pad.b + 5, stroke: C.ink }, svg);
      txt(String(xv), { x: sx(xv), y: H - pad.b + 20, "text-anchor": "middle", "font-size": 12.5, fill: C.ink }, svg);
    });
    [0, 0.5, 1.0, 1.5].forEach((yv) => {
      el("line", { x1: pad.l - 5, y1: sy(yv), x2: pad.l, y2: sy(yv), stroke: C.ink }, svg);
      txt(yv.toFixed(1), { x: pad.l - 9, y: sy(yv) + 4, "text-anchor": "end", "font-size": 12.5, fill: C.ink }, svg);
    });
    txt("dilaton velocity  x = φ̇ / H", { x: (pad.l + W - pad.r) / 2, y: H - 6, "text-anchor": "middle", "font-size": 14, "font-weight": 600, fill: C.ink }, svg);
    txt("Ωₕ + Σ Ωᵢ", { x: 16, y: (pad.t + H - pad.b) / 2, "text-anchor": "middle", "font-size": 14.5, "font-weight": 600, fill: C.ink, transform: `rotate(-90 16 ${(pad.t + H - pad.b) / 2})` }, svg);
  }

  window.syncFlatSurfaceBuild = function (stage) {
    const dec = document.getElementById("v3-flat-decel");
    const acc = document.getElementById("v3-flat-accel");
    if (dec) dec.classList.toggle("is-on", stage >= 1);
    if (acc) acc.classList.toggle("is-on", stage >= 2);
  };

  /* ========================================================================
     8. V3 NEW — 3-Panel Live Animated Sink / Saddle / Source Archetypes
     ======================================================================== */
  function renderDSArchetypes() {
    const W = 330, H = 190, cx = W / 2, cy = H / 2;

    // --- Panel 1: SINK (all trajectories flow inward) ---
    const cSink = document.getElementById("v3-ds-sink");
    if (cSink) {
      const svg = el("svg", { viewBox: `0 0 ${W} ${H}` }, cSink);
      el("rect", { x: 2, y: 2, width: W - 4, height: H - 4, rx: 4, fill: "#F5FBF8" }, svg);
      el("line", { x1: 20, y1: cy, x2: W - 20, y2: cy, stroke: "#D5E6DF", "stroke-width": 1 }, svg);
      el("line", { x1: cx, y1: 14, x2: cx, y2: H - 14, stroke: "#D5E6DF", "stroke-width": 1 }, svg);

      const rays = [
        [24, 22, 95, 58], [W - 24, 22, W - 95, 58],
        [24, H - 22, 95, H - 58], [W - 24, H - 22, W - 95, H - 58],
        [20, cy, 85, cy], [W - 20, cy, W - 85, cy],
        [cx, 16, cx, 50], [cx, H - 16, cx, H - 50],
      ];
      rays.forEach(([x0, y0, qx, qy], i) => {
        const d = `M ${x0} ${y0} Q ${qx} ${qy} ${cx} ${cy}`;
        el("path", { d, fill: "none", stroke: C.emerald, "stroke-width": 1.6, opacity: 0.45 }, svg);
        addFlowParticle(d, C.emerald, 2.8, (i * 0.35) % 2.4, 3.4, svg, 0.92);
      });
      el("circle", { cx, cy, r: 16, fill: C.emerald, opacity: 0.14 }, svg);
      el("circle", { cx, cy, r: 6.8, fill: C.emerald, stroke: "#FFFFFF", "stroke-width": 2.2 }, svg);
    }

    // --- Panel 2: SADDLE (stable horizontal IN, unstable vertical OUT!) ---
    const cSaddle = document.getElementById("v3-ds-saddle");
    if (cSaddle) {
      const svg = el("svg", { viewBox: `0 0 ${W} ${H}` }, cSaddle);
      el("rect", { x: 2, y: 2, width: W - 4, height: H - 4, rx: 4, fill: "#FEFBF4" }, svg);

      // Stable manifold (horizontal IN, emerald)
      const stL = `M 20 ${cy} L ${cx - 8} ${cy}`;
      const stR = `M ${W - 20} ${cy} L ${cx + 8} ${cy}`;
      [stL, stR].forEach((d, i) => {
        el("path", { d, fill: "none", stroke: C.emerald, "stroke-width": 2.2 }, svg);
        addFlowParticle(d, C.emerald, 2.4, i * 0.5, 3.5, svg, 0.95);
      });

      // Unstable manifold (vertical OUT, vermilion)
      const unT = `M ${cx} ${cy - 8} L ${cx} 14`;
      const unB = `M ${cx} ${cy + 8} L ${cx} ${H - 14}`;
      [unT, unB].forEach((d, i) => {
        el("path", { d, fill: "none", stroke: C.vermilion, "stroke-width": 2.2 }, svg);
        addFlowParticle(d, C.vermilion, 2.4, i * 0.5, 3.5, svg, 0.95);
      });

      // Hyperbolic corner trajectories (amber)
      const hyps = [
        `M 28 ${cy - 20} Q ${cx - 18} ${cy - 12} ${cx - 22} 16`,
        `M ${W - 28} ${cy - 20} Q ${cx + 18} ${cy - 12} ${cx + 22} 16`,
        `M 28 ${cy + 20} Q ${cx - 18} ${cy + 12} ${cx - 22} ${H - 16}`,
        `M ${W - 28} ${cy + 20} Q ${cx + 18} ${cy + 12} ${cx + 22} ${H - 16}`,
      ];
      hyps.forEach((d, i) => {
        el("path", { d, fill: "none", stroke: C.amber, "stroke-width": 1.6, opacity: 0.65 }, svg);
        addFlowParticle(d, C.amber, 3.0, i * 0.45, 3.3, svg, 0.92);
      });

      txt("δx, δΩₕ decay", { x: 24, y: cy - 8, "font-size": 10.5, "font-weight": 700, fill: C.emerald }, svg);
      txt("δΩₖ grows", { x: cx + 10, y: 24, "font-size": 10.5, "font-weight": 700, fill: C.vermilion }, svg);

      el("circle", { cx, cy, r: 6.8, fill: "#FFFFFF", stroke: C.amber, "stroke-width": 2.8 }, svg);
    }

    // --- Panel 3: SOURCE (all trajectories radiate OUT) ---
    const cSource = document.getElementById("v3-ds-source");
    if (cSource) {
      const svg = el("svg", { viewBox: `0 0 ${W} ${H}` }, cSource);
      el("rect", { x: 2, y: 2, width: W - 4, height: H - 4, rx: 4, fill: "#FEF6F5" }, svg);
      el("line", { x1: 20, y1: cy, x2: W - 20, y2: cy, stroke: "#F2D7D4", "stroke-width": 1 }, svg);
      el("line", { x1: cx, y1: 14, x2: cx, y2: H - 14, stroke: "#F2D7D4", "stroke-width": 1 }, svg);

      const rays = [
        [24, 22, 95, 58], [W - 24, 22, W - 95, 58],
        [24, H - 22, 95, H - 58], [W - 24, H - 22, W - 95, H - 58],
        [20, cy, 85, cy], [W - 20, cy, W - 85, cy],
        [cx, 16, cx, 50], [cx, H - 16, cx, H - 50],
      ];
      rays.forEach(([x0, y0, qx, qy], i) => {
        const d = `M ${cx} ${cy} Q ${qx} ${qy} ${x0} ${y0}`;
        el("path", { d, fill: "none", stroke: C.vermilion, "stroke-width": 1.6, opacity: 0.42 }, svg);
        addFlowParticle(d, C.vermilion, 2.8, (i * 0.35) % 2.4, 3.4, svg, 0.9);
      });
      const r = 7.5;
      el("path", { d: `M ${cx} ${cy - r} L ${cx + r} ${cy} L ${cx} ${cy + r} L ${cx - r} ${cy} Z`, fill: C.vermilion, stroke: "#FFFFFF", "stroke-width": 1.8 }, svg);

      // Subtle badge noting Proposition 2!
      el("rect", { x: cx - 106, y: H - 30, width: 212, height: 22, rx: 3, fill: "rgba(255,255,255,0.92)", stroke: C.vermilion, "stroke-width": 1, "stroke-opacity": "0.35" }, svg);
      txt("None physical in H > 0 (Prop. 2)", { x: cx, y: H - 15, "text-anchor": "middle", "font-size": 10.5, "font-weight": 700, fill: C.vermilion }, svg);
    }
  }

  window.triggerSlideAnimations = function (slideEl) {
    if (!slideEl) return;
    slideEl.querySelectorAll(".anim-trace").forEach((path) => {
      if (typeof path.getTotalLength !== "function") return;
      const len = path.getTotalLength();
      if (!len || !isFinite(len)) return;
      path.style.transition = "none";
      path.style.strokeDasharray = `${len.toFixed(1)}`;
      path.style.strokeDashoffset = `${len.toFixed(1)}`;
      path.getBoundingClientRect();
      path.style.transition = "";
      path.style.strokeDashoffset = "0";
    });
  };

  window.initV3Charts = function () {
    renderCoverField();
    renderCriticalLineChart("v3-crit-line");
    renderInvariantFlatChart("v3-inv-flat");
    renderDSArchetypes();
    renderFig1a("v2-fig1a");
    renderFig1b("v2-fig1b");
    renderFig2ab("v2-fig2a", "v2-fig2b");
    renderFig2c("v2-fig2c");
    renderFig2d("v2-fig2d");
  };
})();
