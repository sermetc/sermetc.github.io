/* ==========================================================================
   Exact Publication-Quality Animated SVG Plots from window.PLOT_DATA
   Live phase-space flow tracers + exact path-length curve animations
   ========================================================================== */

(function () {
  const SVG_NS = "http://www.w3.org/2000/svg";
  const SQRT3 = Math.sqrt(3);
  const X_MINUS = (3 - SQRT3) / 2;
  const X_PLUS = (3 + SQRT3) / 2;

  const COLORS = {
    navy: "#162623",      // Deep Pine Charcoal
    navyMid: "#1E5AA8",   // Alpine Cobalt
    burgundy: "#C84B24",  // Burnished Terracotta Copper
    teal: "#1F7A5A",      // Sage Moss (sinks)
    amber: "#B97A12",     // Warm Ochre (saddles)
    purple: "#6D3D7A",    // Deep Plum (upper sheet)
    ink: "#171D1C",
    muted: "#697673",
    grid: "#E7EBEB",
    stream: "#94A5A2",
    streamLight: "#C2CECC",
    shade: "#ECEFEF",
    paper: "#F6F7F8",
  };

  function el(tag, attrs = {}, parent = null) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      node.setAttribute(k, v);
    }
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

  /**
   * Add a smooth glowing particle gliding along an exact SVG path via native SMIL animateMotion.
   */
  function addFlowParticle(pathD, color, durSec, beginSec, radius, parent, opacity = 0.88) {
    if (!pathD) return;
    const dot = el("circle", {
      r: radius,
      fill: color,
      opacity: opacity,
    }, parent);
    el("animateMotion", {
      dur: `${durSec}s`,
      begin: `${beginSec}s`,
      repeatCount: "indefinite",
      path: pathD,
      calcMode: "linear",
    }, dot);
    // Smooth fade-in/fade-out at path endpoints so particles never snap harshly
    el("animate", {
      attributeName: "opacity",
      values: `0;${opacity};${opacity};0`,
      keyTimes: "0;0.12;0.86;1",
      dur: `${durSec}s`,
      begin: `${beginSec}s`,
      repeatCount: "indefinite",
    }, dot);
  }

  function drawMidArrow(pts, sx, sy, color, parent, frac = 0.52, size = 5.2) {
    if (!pts || pts.length < 5) return;
    const idx = Math.max(1, Math.min(pts.length - 2, Math.floor(pts.length * frac)));
    const x1 = sx(pts[idx - 1][0]), y1 = sy(pts[idx - 1][1]);
    const x2 = sx(pts[idx + 1][0]), y2 = sy(pts[idx + 1][1]);
    const dx = x2 - x1, dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 1e-3) return;
    const ux = dx / len, uy = dy / len;
    const px = sx(pts[idx][0]), py = sy(pts[idx][1]);
    const tipX = px + ux * size * 0.6;
    const tipY = py + uy * size * 0.6;
    const baseX = px - ux * size * 0.8;
    const baseY = py - uy * size * 0.8;
    const wx = -uy * size * 0.55;
    const wy = ux * size * 0.55;
    const d = `M ${tipX.toFixed(1)} ${tipY.toFixed(1)} L ${(baseX + wx).toFixed(1)} ${(baseY + wy).toFixed(1)} L ${(baseX - wx).toFixed(1)} ${(baseY - wy).toFixed(1)} Z`;
    el("path", { d, fill: color }, parent);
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
      const left = Math.min(rect.width - 230, Math.max(8, e.clientX - rect.left + 12));
      const top = Math.max(8, e.clientY - rect.top - 58);
      tip.style.left = left + "px";
      tip.style.top = top + "px";
    });
    targetNode.addEventListener("mouseleave", () => {
      tip.classList.remove("visible");
    });
  }

  function drawEquilibriumMarker(cx, cy, type, label, labelPos, parent, container, tooltipHtml) {
    const g = el("g", { class: "eq-node" }, parent);
    el("circle", { cx, cy, r: 14, fill: "transparent" }, g);

    if (type === "sink") {
      el("circle", { cx, cy, r: 6.2, fill: COLORS.teal, stroke: "#FFFFFF", "stroke-width": 2 }, g);
    } else if (type === "saddle") {
      el("circle", { cx, cy, r: 6.2, fill: "#FFFFFF", stroke: COLORS.amber, "stroke-width": 2.6 }, g);
    } else if (type === "source-plane") {
      const r = 7;
      const d = `M ${cx} ${cy - r} L ${cx + r} ${cy} L ${cx} ${cy + r} L ${cx - r} ${cy} Z`;
      el("path", { d, fill: COLORS.burgundy, stroke: "#FFFFFF", "stroke-width": 1.8 }, g);
    } else if (type === "unphysical") {
      const r = 5.2;
      el("path", {
        d: `M ${cx - r} ${cy - r} L ${cx + r} ${cy + r} M ${cx + r} ${cy - r} L ${cx - r} ${cy + r}`,
        stroke: COLORS.burgundy, "stroke-width": 2.6, "stroke-linecap": "round"
      }, g);
    }

    if (label) {
      const lx = cx + (labelPos.dx || 0);
      const ly = cy + (labelPos.dy || -12);
      const anchor = labelPos.anchor || "middle";
      txt(label, {
        x: lx, y: ly, "text-anchor": anchor,
        "font-size": labelPos.size || 13, "font-weight": 700,
        "font-family": "var(--font-sans)",
        stroke: "#FFFFFF", "stroke-width": 4, "paint-order": "stroke",
        fill: labelPos.color || COLORS.navy
      }, g);
    }

    if (tooltipHtml && container) {
      attachTooltip(container, g, tooltipHtml);
    }
  }

  /* ========================================================================
     0. Bespoke Animated Monograph Cover Artwork (Slide 1 Right Panel)
     ======================================================================== */
  function renderTitleBackdrop() {
    const container = document.getElementById("title-backdrop-svg");
    if (!container || !window.PLOT_DATA) return;
    const data = window.PLOT_DATA.fig1a;
    const W = 500, H = 720;
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: "xMidYMid slice" }, container);
    const pad = { l: -18, r: -18, t: 30, b: 195 };
    const { sx, sy } = makeScales([-0.7, 3.25], [0.0, 1.55], pad, W, H);

    // Subtle coordinate grid (physical region Omega_h >= 0)
    [-0.5, 0, 0.5, 1, 1.5, 2, 2.5, 3].forEach((xv) => {
      el("line", { x1: sx(xv), y1: 0, x2: sx(xv), y2: sy(0), stroke: "rgba(255,255,255,0.05)", "stroke-width": 1 }, svg);
    });
    [0, 0.5, 1.0, 1.5].forEach((yv) => {
      el("line", { x1: 0, y1: sy(yv), x2: W, y2: sy(yv), stroke: yv === 0 ? "rgba(255,255,255,0.22)" : "rgba(255,255,255,0.05)", "stroke-width": yv === 0 ? 1.5 : 1 }, svg);
    });

    // Exact phase streamlines + live glowing tracer particles!
    const g = el("g", {}, svg);
    const particleG = el("g", {}, svg);
    data.lines_phys.forEach((pts, i) => {
      const isAccent = i % 4 === 0;
      const d = pathFromPts(pts, sx, sy);
      el("path", {
        d,
        fill: "none",
        stroke: isAccent ? "#E26D47" : "#A6C2BB",
        "stroke-width": isAccent ? 1.65 : 1.1,
        opacity: isAccent ? 0.56 : 0.28,
      }, g);

      if (i % 3 === 0 && pts.length > 12) {
        addFlowParticle(
          d,
          isAccent ? "#F7B299" : "#7DE0BC",
          5.5 + (i % 4) * 1.1,
          (i * 0.65) % 4.5,
          isAccent ? 3.0 : 2.3,
          particleG,
          0.9
        );
      }
    });

    // Glowing flat parabola Omega_k = 0 (physical branches only: Omega_h >= 0)
    const flatLeft = data.flat_curve.filter((p) => p[1] >= -0.002 && p[0] <= X_MINUS + 0.02);
    const flatRight = data.flat_curve.filter((p) => p[1] >= -0.002 && p[0] >= X_PLUS - 0.02);
    [flatLeft, flatRight].forEach((branch) => {
      el("path", {
        d: pathFromPts(branch, sx, sy),
        fill: "none",
        stroke: "#F4A387",
        "stroke-width": 2.5,
        "stroke-dasharray": "8 6",
        opacity: 0.88
      }, svg);
    });

    // Illuminated fixed-point nodes (B1, V_-, V_+)
    [
      { x: 0, y: 0, fill: "#5EC4A0", r: 6.5, lbl: "B1" },
      { x: X_MINUS, y: 0, fill: "#162623", stroke: "#F4A387", r: 6.5, lbl: "V₋" },
      { x: X_PLUS, y: 0, fill: "#5EC4A0", r: 6.5, lbl: "V₊" },
    ].forEach((pt) => {
      el("circle", {
        cx: sx(pt.x), cy: sy(pt.y), r: pt.r,
        fill: pt.fill, stroke: pt.stroke || "#FFFFFF", "stroke-width": 2.2
      }, svg);
      txt(pt.lbl, {
        x: sx(pt.x), y: sy(pt.y) + 22, "text-anchor": "middle",
        "font-size": 12.5, "font-weight": 700, "font-family": "var(--font-mono)",
        fill: pt.stroke || "#D8E8E3", opacity: 0.92
      }, svg);
    });
  }

  /* ========================================================================
     1. Fig. 1(a) — Base System (x, Omega_h) with Live Flowing Particles
     ======================================================================== */
  function renderFig1a(containerId) {
    const container = document.getElementById(containerId);
    if (!container || !window.PLOT_DATA) return;
    const data = window.PLOT_DATA.fig1a;
    const W = 580, H = 430;
    const pad = { l: 56, r: 22, t: 16, b: 48 };
    const { sx, sy } = makeScales(data.xlim, data.ylim, pad, W, H);

    const svg = el("svg", { viewBox: `0 0 ${W} ${H}` }, container);
    const defs = el("defs", {}, svg);

    const clip = el("clipPath", { id: "clip-fig1a" }, defs);
    el("rect", { x: pad.l, y: pad.t, width: W - pad.l - pad.r, height: H - pad.t - pad.b }, clip);

    const pat = el("pattern", { id: "hatch-excl", width: 8, height: 8, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" }, defs);
    el("rect", { width: 8, height: 8, fill: "#FCF1EC" }, pat);
    el("line", { x1: 0, y1: 0, x2: 0, y2: 8, stroke: "#EDD2C7", "stroke-width": 1.6 }, pat);

    const plotG = el("g", { "clip-path": "url(#clip-fig1a)" }, svg);

    // Excluded region Omega_h < 0
    el("rect", {
      x: pad.l, y: sy(0), width: W - pad.l - pad.r, height: sy(data.ylim[0]) - sy(0),
      fill: "url(#hatch-excl)"
    }, plotG);

    // Gridlines
    [-1, 0, 1, 2, 3].forEach((xv) => {
      el("line", { x1: sx(xv), y1: pad.t, x2: sx(xv), y2: H - pad.b, stroke: COLORS.grid, "stroke-width": 1 }, plotG);
    });
    [-0.5, 0, 0.5, 1.0, 1.5].forEach((yv) => {
      el("line", { x1: pad.l, y1: sy(yv), x2: W - pad.r, y2: sy(yv), stroke: yv === 0 ? "#8B9795" : COLORS.grid, "stroke-width": yv === 0 ? 1.5 : 1 }, plotG);
    });

    // Unphysical streamlines
    data.lines_unphys.forEach((pts) => {
      el("path", { d: pathFromPts(pts, sx, sy), fill: "none", stroke: "#DABBB0", "stroke-width": 1.15 }, plotG);
      drawMidArrow(pts, sx, sy, "#C89F92", plotG, 0.5, 4.2);
    });

    // Physical streamlines + live flowing phase-space beads
    const particleG = el("g", {}, plotG);
    data.lines_phys.forEach((pts, i) => {
      const d = pathFromPts(pts, sx, sy);
      el("path", { d, fill: "none", stroke: COLORS.stream, "stroke-width": 1.35, opacity: 0.85 }, plotG);
      drawMidArrow(pts, sx, sy, "#6E817D", plotG, 0.48, 4.5);

      if (i % 3 === 0 && pts.length > 10) {
        const endX = pts[pts.length - 1][0];
        const beadColor = endX < 1.2 ? COLORS.navyMid : COLORS.teal;
        addFlowParticle(d, beadColor, 4.6 + (i % 3) * 0.9, (i * 0.55) % 4.0, 3.0, particleG, 0.82);
      }
    });

    // Flat surface Omega_k = 0 (dashed cobalt, reveals smoothly via sweep!)
    el("path", {
      d: pathFromPts(data.flat_curve, sx, sy),
      fill: "none",
      stroke: COLORS.navyMid,
      "stroke-width": 2.6,
      "stroke-dasharray": "7 5",
      class: "anim-sweep"
    }, plotG);

    // Highlight overlay for Remark 1 (animated flux perturbation into B2!)
    const fluxHL = el("g", { class: "flux-highlight-group" }, plotG);
    const bx = sx(X_MINUS), by = sy(0);
    // Expanding radar pulse ring around B2
    el("circle", { cx: bx, cy: by, r: 20, fill: "none", stroke: COLORS.burgundy, "stroke-width": 2, class: "flux-pulse-ring" }, fluxHL);
    el("circle", { cx: bx, cy: by, r: 22, fill: "rgba(200, 75, 36, 0.11)", stroke: COLORS.burgundy, "stroke-width": 1.5, "stroke-dasharray": "4 3" }, fluxHL);

    const fluxPathD = `M ${sx(X_MINUS + 0.06).toFixed(1)} ${sy(0.56).toFixed(1)} Q ${sx(X_MINUS + 0.03).toFixed(1)} ${sy(0.28).toFixed(1)} ${bx.toFixed(1)} ${(by - 10).toFixed(1)}`;
    el("path", {
      d: fluxPathD,
      fill: "none", stroke: COLORS.burgundy, "stroke-width": 3.2, "stroke-linecap": "round"
    }, fluxHL);
    // Live copper bead descending straight into B2 along the flux direction!
    addFlowParticle(fluxPathD, COLORS.burgundy, 1.9, 0, 4.2, fluxHL, 0.98);
    el("path", {
      d: `M ${bx} ${by - 8} L ${bx - 5.5} ${by - 18} L ${bx + 5.5} ${by - 18} Z`,
      fill: COLORS.burgundy
    }, fluxHL);
    txt("μₕ = −6+2√3 < 0", {
      x: bx + 13, y: sy(0.43), "font-size": 12.5, "font-weight": 700,
      fill: COLORS.burgundy, stroke: "#FFFFFF", "stroke-width": 4, "paint-order": "stroke"
    }, fluxHL);

    // Region annotations
    txt("open", { x: sx(-0.55), y: sy(0.22), "font-size": 12.5, "font-style": "italic", fill: COLORS.navyMid, opacity: 0.9 }, plotG);
    txt("closed", { x: sx(1.38), y: sy(1.05), "font-size": 12.5, "font-style": "italic", fill: COLORS.navyMid, opacity: 0.9 }, plotG);
    txt("open", { x: sx(3.05), y: sy(0.22), "font-size": 12.5, "font-style": "italic", fill: COLORS.navyMid, opacity: 0.9 }, plotG);
    txt("Ωₖ = 0", {
      x: sx(0.26), y: sy(1.24), "font-size": 12.5, "font-weight": 700,
      fill: COLORS.navyMid, stroke: "#FFFFFF", "stroke-width": 3.5, "paint-order": "stroke"
    }, plotG);
    txt("Ωₕ < 0  (excluded: imaginary flux)", {
      x: sx(-0.88), y: sy(-0.42), "font-size": 11.5, "font-weight": 600, fill: COLORS.burgundy, opacity: 0.88
    }, plotG);

    // Equilibria markers + tooltips
    drawEquilibriumMarker(sx(0), sy(0), "sink", "B1 (Milne)", { dx: -8, dy: 21, anchor: "middle", color: COLORS.teal }, plotG, container,
      `<strong>B1 — Milne (Sink)</strong><br/>x = 0, Ωₕ = 0, Ωₖ = 1, q = 0<br/>Eigenvalues: −4, −2`);
    drawEquilibriumMarker(sx(X_MINUS), sy(0), "saddle", "B2 (V₋)", { dx: 24, dy: 24, anchor: "middle", color: COLORS.amber }, plotG, container,
      `<strong>B2 — Decelerating Vacuum V₋ (Saddle)</strong><br/>x₋ = (3−√3)/2 ≈ 0.634, Ωₖ = 0<br/>Eigenvalues: −6+2√3 (flux), −2+2√3`);
    drawEquilibriumMarker(sx(X_PLUS), sy(0), "sink", "B3 (V₊)", { dx: 0, dy: 21, anchor: "middle", color: COLORS.teal }, plotG, container,
      `<strong>B3 — Superinflationary Vacuum V₊ (Sink)</strong><br/>x₊ = (3+√3)/2 ≈ 2.366, Ωₖ = 0<br/>Eigenvalues: −6−2√3, −2−2√3`);
    drawEquilibriumMarker(sx(1), sy(-1 / 3), "unphysical", "(1, −1/3)", { dx: 12, dy: 5, anchor: "start", size: 11.5, color: COLORS.burgundy }, plotG, container,
      `<strong>Unphysical Source</strong><br/>x = 1, Ωₕ = −1/3 (imaginary flux)<br/>Eigenvalues: +2, +4`);

    el("rect", {
      x: pad.l, y: pad.t, width: W - pad.l - pad.r, height: H - pad.t - pad.b,
      fill: "none", stroke: COLORS.navy, "stroke-width": 1.3
    }, svg);

    [-1, 0, 1, 2, 3].forEach((xv) => {
      const px = sx(xv);
      el("line", { x1: px, y1: H - pad.b, x2: px, y2: H - pad.b + 5, stroke: COLORS.navy, "stroke-width": 1.2 }, svg);
      txt(String(xv), { x: px, y: H - pad.b + 19, "text-anchor": "middle", "font-size": 12, fill: COLORS.ink }, svg);
    });
    [-0.5, 0, 0.5, 1.0, 1.5].forEach((yv) => {
      const py = sy(yv);
      el("line", { x1: pad.l - 5, y1: py, x2: pad.l, y2: py, stroke: COLORS.navy, "stroke-width": 1.2 }, svg);
      txt(yv.toFixed(1), { x: pad.l - 9, y: py + 4, "text-anchor": "end", "font-size": 12, fill: COLORS.ink }, svg);
    });

    txt("x = φ̇ / H", { x: (pad.l + W - pad.r) / 2, y: H - 8, "text-anchor": "middle", "font-size": 14, "font-weight": 600, fill: COLORS.navy }, svg);
    txt("Ωₕ", {
      x: 18, y: (pad.t + H - pad.b) / 2, "text-anchor": "middle", "font-size": 15, "font-weight": 600, fill: COLORS.navy,
      transform: `rotate(-90 18 ${(pad.t + H - pad.b) / 2})`
    }, svg);
  }

  /* ========================================================================
     2. Fig. 1(b) — Flux-Free Plane (x, Omega_Lambda) with Live Flow Tracers
     ======================================================================== */
  function renderFig1b(containerId) {
    const container = document.getElementById(containerId);
    if (!container || !window.PLOT_DATA) return;
    const data = window.PLOT_DATA.fig1b;
    const W = 540, H = 430;
    const pad = { l: 54, r: 20, t: 16, b: 48 };
    const { sx, sy } = makeScales(data.xlim, data.ylim, pad, W, H);

    const svg = el("svg", { viewBox: `0 0 ${W} ${H}` }, container);
    const defs = el("defs", {}, svg);
    const clip = el("clipPath", { id: "clip-fig1b" }, defs);
    el("rect", { x: pad.l, y: pad.t, width: W - pad.l - pad.r, height: H - pad.t - pad.b }, clip);

    const plotG = el("g", { "clip-path": "url(#clip-fig1b)" }, svg);

    [-1, 0, 1, 2, 3].forEach((xv) => {
      el("line", { x1: sx(xv), y1: pad.t, x2: sx(xv), y2: H - pad.b, stroke: COLORS.grid, "stroke-width": 1 }, plotG);
    });
    [0, 0.4, 0.8, 1.2, 1.6].forEach((yv) => {
      el("line", { x1: pad.l, y1: sy(yv), x2: W - pad.r, y2: sy(yv), stroke: COLORS.grid, "stroke-width": 1 }, plotG);
    });

    // Streamlines + live flowing tracers (radiating from L2 -> L5 & L3!)
    const particleG = el("g", {}, plotG);
    data.lines.forEach((pts, i) => {
      const d = pathFromPts(pts, sx, sy);
      el("path", { d, fill: "none", stroke: COLORS.stream, "stroke-width": 1.35, opacity: 0.85 }, plotG);
      drawMidArrow(pts, sx, sy, "#6E817D", plotG, 0.5, 4.5);

      if (i % 3 === 0 && pts.length > 10) {
        const endX = pts[pts.length - 1][0];
        const beadColor = endX < 1.2 ? COLORS.teal : COLORS.navyMid;
        addFlowParticle(d, beadColor, 4.8 + (i % 3) * 0.8, (i * 0.52) % 4.0, 3.0, particleG, 0.82);
      }
    });

    // Flat surface Omega_k = 0
    el("path", {
      d: pathFromPts(data.flat_curve, sx, sy),
      fill: "none",
      stroke: COLORS.navyMid,
      "stroke-width": 2.6,
      "stroke-dasharray": "7 5",
      class: "anim-sweep"
    }, plotG);

    txt("open", { x: sx(-0.62), y: sy(0.45), "font-size": 12.5, "font-style": "italic", fill: COLORS.navyMid }, plotG);
    txt("closed", { x: sx(1.62), y: sy(1.22), "font-size": 12.5, "font-style": "italic", fill: COLORS.navyMid }, plotG);
    txt("Ωₖ = 0", {
      x: sx(2.92), y: sy(0.88), "font-size": 12.5, "font-weight": 700,
      fill: COLORS.navyMid, stroke: "#FFFFFF", "stroke-width": 3.5, "paint-order": "stroke"
    }, plotG);

    drawEquilibriumMarker(sx(0), sy(0), "saddle", "L1", { dx: -16, dy: -8, anchor: "end", color: COLORS.amber }, plotG, container,
      `<strong>L1 — Milne (Saddle)</strong><br/>x = 0, Ω_Λ = 0, Ωₖ = 1<br/>Eigenvalues: −4, −2, +2`);
    drawEquilibriumMarker(sx(X_MINUS), sy(0), "source-plane", "L2 (V₋)", { dx: 12, dy: -12, anchor: "start", color: COLORS.burgundy }, plotG, container,
      `<strong>L2 — V₋ (Source in Ωₕ=0; Saddle in 3D!)</strong><br/>x₋ ≈ 0.634, Ω_Λ = 0<br/>Plane eigenvalues: +1.46, +2.20; Flux: −2.54`);
    drawEquilibriumMarker(sx(X_PLUS), sy(0), "sink", "L3 (V₊)", { dx: 0, dy: -13, anchor: "middle", color: COLORS.teal }, plotG, container,
      `<strong>L3 — V₊ (Sink)</strong><br/>x₊ ≈ 2.366, Ω_Λ = 0<br/>All eigenvalues negative`);
    drawEquilibriumMarker(sx(1), sy(2 / 3), "saddle", "L4", { dx: 14, dy: -6, anchor: "start", color: COLORS.amber }, plotG, container,
      `<strong>L4 — Closed Coasting Saddle</strong><br/>x = 1, Ω_Λ = 2/3, Ωₖ = −1, q = 0<br/>Static in Einstein frame! Eigenvalues: −4, −2, +2`);
    drawEquilibriumMarker(sx(0), sy(1), "sink", "L5 (dS)", { dx: 15, dy: 5, anchor: "start", color: COLORS.teal }, plotG, container,
      `<strong>L5 — de Sitter-like Sink</strong><br/>x = 0, Ω_Λ = 1, Ωₖ = 0, q = −1<br/>Eigenvalues: −6, −3, −2`);

    el("rect", {
      x: pad.l, y: pad.t, width: W - pad.l - pad.r, height: H - pad.t - pad.b,
      fill: "none", stroke: COLORS.navy, "stroke-width": 1.3
    }, svg);

    [-1, 0, 1, 2, 3].forEach((xv) => {
      const px = sx(xv);
      el("line", { x1: px, y1: H - pad.b, x2: px, y2: H - pad.b + 5, stroke: COLORS.navy, "stroke-width": 1.2 }, svg);
      txt(String(xv), { x: px, y: H - pad.b + 19, "text-anchor": "middle", "font-size": 12, fill: COLORS.ink }, svg);
    });
    [0, 0.4, 0.8, 1.2, 1.6].forEach((yv) => {
      const py = sy(yv);
      el("line", { x1: pad.l - 5, y1: py, x2: pad.l, y2: py, stroke: COLORS.navy, "stroke-width": 1.2 }, svg);
      txt(yv.toFixed(1), { x: pad.l - 9, y: py + 4, "text-anchor": "end", "font-size": 12, fill: COLORS.ink }, svg);
    });

    txt("x = φ̇ / H", { x: (pad.l + W - pad.r) / 2, y: H - 8, "text-anchor": "middle", "font-size": 14, "font-weight": 600, fill: COLORS.navy }, svg);
    const omLamLbl = el("text", {
      x: 17, y: (pad.t + H - pad.b) / 2, "text-anchor": "middle", "font-size": 15, "font-weight": 600, fill: COLORS.navy,
      transform: `rotate(-90 17 ${(pad.t + H - pad.b) / 2})`
    }, svg);
    el("tspan", {}, omLamLbl).textContent = "Ω";
    el("tspan", { dy: "4", "font-size": "11" }, omLamLbl).textContent = "Λ";
  }

  /* ========================================================================
     3. Fig. 2(a) & 2(b) — Animated Flat Trajectories & Exponential Decay
     ======================================================================== */
  function renderFig2ab(containerAId, containerBId) {
    const data = window.PLOT_DATA && window.PLOT_DATA.fig2ab;
    if (!data) return;

    // --- Panel (a): x(N) ---
    const contA = document.getElementById(containerAId);
    if (contA) {
      const W = 560, H = 228;
      const pad = { l: 50, r: 34, t: 12, b: 36 };
      const xlim = [-20, 6];
      const ylim = [-1.7, 3.35];
      const { sx, sy } = makeScales(xlim, ylim, pad, W, H);
      const svg = el("svg", { viewBox: `0 0 ${W} ${H}` }, contA);
      const defs = el("defs", {}, svg);
      const clip = el("clipPath", { id: "clip-fig2a" }, defs);
      el("rect", { x: pad.l, y: pad.t, width: W - pad.l - pad.r, height: H - pad.t - pad.b }, clip);
      const plotG = el("g", { "clip-path": "url(#clip-fig2a)" }, svg);

      // Shaded inaccessible gap [x_-, x_+]
      el("rect", {
        x: pad.l, y: sy(X_PLUS), width: W - pad.l - pad.r, height: sy(X_MINUS) - sy(X_PLUS),
        fill: "#ECEFEF"
      }, plotG);
      el("line", { x1: pad.l, y1: sy(X_PLUS), x2: W - pad.r, y2: sy(X_PLUS), stroke: "#A9B5B3", "stroke-dasharray": "4 3", "stroke-width": 1 }, plotG);
      el("line", { x1: pad.l, y1: sy(X_MINUS), x2: W - pad.r, y2: sy(X_MINUS), stroke: "#A9B5B3", "stroke-dasharray": "4 3", "stroke-width": 1 }, plotG);
      el("line", { x1: pad.l, y1: sy(0), x2: W - pad.r, y2: sy(0), stroke: "#C4CECC", "stroke-width": 1 }, plotG);

      txt("inaccessible flat gap  (x₋ < x < x₊)", {
        x: sx(-7), y: sy(1.5), "text-anchor": "middle", "font-size": 12, "font-style": "italic", fill: "#697673"
      }, plotG);

      const styles = [
        { id: "upper_3", color: COLORS.purple, lbl: "x₀ = 3", lx: -14.5, ly: 2.82, delay: "" },
        { id: "lower_05", color: COLORS.amber, lbl: "x₀ = 0.5", lx: -16.8, ly: 0.72, delay: "delay-1" },
        { id: "lower_flux", color: COLORS.teal, lbl: "x₀=0, Ωₕ₀=0.9", lx: -7.5, ly: 0.36, delay: "delay-2" },
        { id: "lower_m15", color: COLORS.navyMid, lbl: "x₀ = −1.5", lx: -15.5, ly: -1.18, delay: "delay-3" },
      ];

      styles.forEach((st, idx) => {
        const c = data[st.id];
        const pts = c.N.map((nv, i) => [nv, c.x[i]]).filter((p) => p[0] <= xlim[1] + 0.5);
        const d = pathFromPts(pts, sx, sy);
        el("path", {
          d,
          fill: "none", stroke: st.color, "stroke-width": 2.4, "stroke-linecap": "round",
          class: `anim-trace ${st.delay}`
        }, plotG);
        // Live tracer dot moving along the trajectory from N=-20 to N=6
        addFlowParticle(d, st.color, 5.2, idx * 0.7, 3.6, plotG, 0.92);
        txt(st.lbl, { x: sx(st.lx), y: sy(st.ly), "font-size": 11.5, "font-weight": 700, fill: st.color }, plotG);
      });

      txt("V₊", { x: W - pad.r + 6, y: sy(X_PLUS) + 4, "font-size": 12, "font-weight": 700, fill: COLORS.purple }, svg);
      txt("V₋", { x: W - pad.r + 6, y: sy(X_MINUS) + 4, "font-size": 12, "font-weight": 700, fill: COLORS.muted }, svg);
      txt("GR", { x: W - pad.r + 6, y: sy(0) + 4, "font-size": 12, "font-weight": 700, fill: COLORS.teal }, svg);

      el("rect", { x: pad.l, y: pad.t, width: W - pad.l - pad.r, height: H - pad.t - pad.b, fill: "none", stroke: COLORS.navy, "stroke-width": 1.2 }, svg);
      [-20, -15, -10, -5, 0, 5].forEach((nv) => {
        el("line", { x1: sx(nv), y1: H - pad.b, x2: sx(nv), y2: H - pad.b + 4, stroke: COLORS.navy }, svg);
        txt(String(nv), { x: sx(nv), y: H - pad.b + 16, "text-anchor": "middle", "font-size": 11, fill: COLORS.ink }, svg);
      });
      [-1, 0, 1, 2, 3].forEach((yv) => {
        el("line", { x1: pad.l - 4, y1: sy(yv), x2: pad.l, y2: sy(yv), stroke: COLORS.navy }, svg);
        txt(String(yv), { x: pad.l - 8, y: sy(yv) + 4, "text-anchor": "end", "font-size": 11, fill: COLORS.ink }, svg);
      });
      txt("N = ln a", { x: (pad.l + W - pad.r) / 2, y: H - 5, "text-anchor": "middle", "font-size": 12, "font-weight": 600, fill: COLORS.navy }, svg);
      txt("x = φ̇/H", { x: 15, y: (pad.t + H - pad.b) / 2, "text-anchor": "middle", "font-size": 12.5, "font-weight": 600, fill: COLORS.navy, transform: `rotate(-90 15 ${(pad.t + H - pad.b) / 2})` }, svg);
    }

    // --- Panel (b): log10(|x|, Omega_h) ---
    const contB = document.getElementById(containerBId);
    if (contB) {
      const W = 560, H = 205;
      const pad = { l: 58, r: 22, t: 12, b: 36 };
      const xlim = [-20, 6];
      const logYlim = [-12, 0.8];
      const { sx, sy } = makeLogYScales(xlim, logYlim, pad, W, H);
      const svg = el("svg", { viewBox: `0 0 ${W} ${H}` }, contB);
      const defs = el("defs", {}, svg);
      const clip = el("clipPath", { id: "clip-fig2b" }, defs);
      el("rect", { x: pad.l, y: pad.t, width: W - pad.l - pad.r, height: H - pad.t - pad.b }, clip);
      const plotG = el("g", { "clip-path": "url(#clip-fig2b)" }, svg);

      [-12, -9, -6, -3, 0].forEach((p) => {
        el("line", { x1: pad.l, y1: sy(Math.pow(10, p)), x2: W - pad.r, y2: sy(Math.pow(10, p)), stroke: COLORS.grid, "stroke-width": 1 }, plotG);
      });

      const styles = [
        { id: "lower_05", color: COLORS.amber },
        { id: "lower_m15", color: COLORS.navyMid },
        { id: "lower_flux", color: COLORS.teal },
      ];
      styles.forEach((st, idx) => {
        const c = data[st.id];
        const ptsX = c.N.map((nv, i) => [nv, c.absx[i]]).filter((p) => p[0] <= xlim[1] + 0.5 && p[1] >= 1e-13);
        const d = pathFromPts(ptsX, sx, sy);
        el("path", { d, fill: "none", stroke: st.color, "stroke-width": 2.1, class: `anim-trace delay-${idx}` }, plotG);
      });

      const cf = data["lower_flux"];
      const ptsH = cf.N.map((nv, i) => [nv, cf.oh[i]]).filter((p) => p[0] <= xlim[1] + 0.5 && p[1] >= 1e-13);
      const dH = pathFromPts(ptsH, sx, sy);
      el("path", { d: dH, fill: "none", stroke: COLORS.teal, "stroke-width": 2.1, "stroke-dasharray": "4 3", class: "anim-sweep delay-2" }, plotG);
      addFlowParticle(dH, COLORS.teal, 4.8, 0.5, 3.0, plotG, 0.9);

      // Reference slopes e^{-N} and e^{-2N} near R4
      const guide1 = [[-16, Math.exp(-(-16 + 16)) * 0.04], [-6, Math.exp(-(-6 + 16)) * 0.04]];
      const guide2 = [[-18, Math.exp(-2 * (-18 + 18)) * 0.05], [-9, Math.exp(-2 * (-9 + 18)) * 0.05]];
      el("path", { d: pathFromPts(guide1, sx, sy), fill: "none", stroke: COLORS.ink, "stroke-width": 1.6, "stroke-dasharray": "6 4" }, plotG);
      el("path", { d: pathFromPts(guide2, sx, sy), fill: "none", stroke: COLORS.burgundy, "stroke-width": 1.6, "stroke-dasharray": "6 4" }, plotG);

      // Cleanly offset slope labels with white halo
      txt("|x| ∝ e⁻ᴺ", {
        x: sx(-7.8), y: sy(2.8e-5), "font-size": 11.5, "font-weight": 700, fill: COLORS.ink,
        stroke: "#FFFFFF", "stroke-width": 3.5, "paint-order": "stroke"
      }, plotG);
      txt("Ωₕ ∝ e⁻²ᴺ", {
        x: sx(-17.8), y: sy(1.8e-8), "font-size": 11.5, "font-weight": 700, fill: COLORS.burgundy,
        stroke: "#FFFFFF", "stroke-width": 3.5, "paint-order": "stroke"
      }, plotG);

      el("rect", { x: pad.l, y: pad.t, width: W - pad.l - pad.r, height: H - pad.t - pad.b, fill: "none", stroke: COLORS.navy, "stroke-width": 1.2 }, svg);
      [-20, -15, -10, -5, 0, 5].forEach((nv) => {
        el("line", { x1: sx(nv), y1: H - pad.b, x2: sx(nv), y2: H - pad.b + 4, stroke: COLORS.navy }, svg);
        txt(String(nv), { x: sx(nv), y: H - pad.b + 16, "text-anchor": "middle", "font-size": 11, fill: COLORS.ink }, svg);
      });
      [-12, -9, -6, -3, 0].forEach((p) => {
        const py = sy(Math.pow(10, p));
        el("line", { x1: pad.l - 4, y1: py, x2: pad.l, y2: py, stroke: COLORS.navy }, svg);
        txt(`10${p === 0 ? "⁰" : p === -3 ? "⁻³" : p === -6 ? "⁻⁶" : p === -9 ? "⁻⁹" : "⁻¹²"}`, { x: pad.l - 8, y: py + 4, "text-anchor": "end", "font-size": 11, fill: COLORS.ink }, svg);
      });
      txt("N = ln a", { x: (pad.l + W - pad.r) / 2, y: H - 5, "text-anchor": "middle", "font-size": 12, "font-weight": 600, fill: COLORS.navy }, svg);
      txt("|x|, Ωₕ", { x: 15, y: (pad.t + H - pad.b) / 2, "text-anchor": "middle", "font-size": 12.5, "font-weight": 600, fill: COLORS.navy, transform: `rotate(-90 15 ${(pad.t + H - pad.b) / 2})` }, svg);
    }
  }

  /* ========================================================================
     4. Fig. 2(c) — Animated Matter Domination Suppression
     ======================================================================== */
  function renderFig2c(containerId) {
    const container = document.getElementById(containerId);
    const data = window.PLOT_DATA && window.PLOT_DATA.fig2c;
    if (!container || !data) return;

    const W = 560, H = 415;
    const pad = { l: 62, r: 22, t: 18, b: 48 };
    const xlim = [6, 28];
    const logYlim = [-5, 0.35];
    const { sx, sy } = makeLogYScales(xlim, logYlim, pad, W, H);

    const svg = el("svg", { viewBox: `0 0 ${W} ${H}` }, container);
    const defs = el("defs", {}, svg);
    const clip = el("clipPath", { id: "clip-fig2c" }, defs);
    el("rect", { x: pad.l, y: pad.t, width: W - pad.l - pad.r, height: H - pad.t - pad.b }, clip);
    const plotG = el("g", { "clip-path": "url(#clip-fig2c)" }, svg);

    [10, 15, 20, 25].forEach((sv) => {
      el("line", { x1: sx(sv), y1: pad.t, x2: sx(sv), y2: H - pad.b, stroke: COLORS.grid, "stroke-width": 1 }, plotG);
    });
    [-5, -4, -3, -2, -1, 0].forEach((p) => {
      el("line", { x1: pad.l, y1: sy(Math.pow(10, p)), x2: W - pad.r, y2: sy(Math.pow(10, p)), stroke: COLORS.grid, "stroke-width": 1 }, plotG);
    });

    // Analytical upper bound line Eq. (36)
    const yBound = sy(data.bound_edge);
    el("line", {
      x1: pad.l, y1: yBound, x2: W - pad.r, y2: yBound,
      stroke: COLORS.burgundy, "stroke-width": 1.6, "stroke-dasharray": "5 4", opacity: 0.85,
      class: "anim-sweep delay-1"
    }, plotG);
    txt("Eq. (36) bound: 0.00165", {
      x: sx(6.6), y: yBound - 6, "font-size": 11.5, "font-weight": 700, fill: COLORS.burgundy
    }, plotG);

    // x0 = 0 string-frame Omega_m (solid cobalt, traces smoothly + moving head dot!)
    const hz = data.x0_zero;
    const ptsZ = hz.s.map((sv, i) => [sv, hz.om_sf[i]]).filter((p) => p[1] >= 1e-5);
    const dZ = pathFromPts(ptsZ, sx, sy);
    el("path", {
      d: dZ,
      fill: "none", stroke: COLORS.navyMid, "stroke-width": 3, "stroke-linecap": "round",
      class: "anim-trace"
    }, plotG);
    addFlowParticle(dZ, COLORS.navyMid, 5.4, 0.2, 4.0, plotG, 0.92);

    // Near-edge string-frame Omega_m (copper dash-dot, sweeps cleanly!)
    const he = data.near_edge;
    const ptsE = he.s.map((sv, i) => [sv, he.om_sf[i]]).filter((p) => p[1] >= 1e-5);
    const dE = pathFromPts(ptsE, sx, sy);
    el("path", {
      d: dE,
      fill: "none", stroke: COLORS.burgundy, "stroke-width": 3, "stroke-dasharray": "9 4 2 4",
      class: "anim-sweep delay-2"
    }, plotG);
    addFlowParticle(dE, COLORS.burgundy, 4.0, 0.8, 3.8, plotG, 0.95);

    // Near-edge Einstein-frame Omega_m/(1-x)^2 (ochre dotted)
    const ptsEef = he.s.map((sv, i) => [sv, he.om_ef[i]]).filter((p) => p[1] >= 1e-5);
    el("path", {
      d: pathFromPts(ptsEef, sx, sy),
      fill: "none", stroke: COLORS.amber, "stroke-width": 2, "stroke-dasharray": "3 3",
      class: "anim-sweep delay-1"
    }, plotG);

    // Cascading open circles for shared f_m(s)
    let dotIdx = 0;
    for (let i = 0; i < hz.s.length; i += 24) {
      const sv = hz.s[i], fv = hz.fm[i];
      if (fv >= 1.2e-5 && sv >= 6.5 && sv <= 25.5) {
        const cNode = el("circle", {
          cx: sx(sv), cy: sy(fv), r: 4.2,
          fill: "#FFFFFF", stroke: COLORS.ink, "stroke-width": 1.6,
          class: "pop-dot"
        }, plotG);
        cNode.style.transitionDelay = `${0.12 + dotIdx * 0.055}s`;
        dotIdx++;
      }
    }

    txt("x₀ = 0: Ωₘ peaks at 0.995", {
      x: sx(13.2), y: sy(0.28), "font-size": 12.5, "font-weight": 700,
      fill: COLORS.navyMid, stroke: "#FFFFFF", "stroke-width": 4, "paint-order": "stroke"
    }, plotG);
    txt("near edge (d = e⁻⁶⁰):", {
      x: sx(11.0), y: sy(3.4e-4), "font-size": 12, "font-weight": 700, fill: COLORS.burgundy
    }, plotG);
    txt("Einstein-frame peak 1.65×10⁻³", {
      x: sx(11.0), y: sy(1.6e-4), "font-size": 11.5, "font-weight": 600, fill: COLORS.amber
    }, plotG);
    txt("string-frame peak 4.22×10⁻⁴", {
      x: sx(11.0), y: sy(7.8e-5), "font-size": 11.5, "font-weight": 600, fill: COLORS.burgundy
    }, plotG);

    el("rect", { x: pad.l, y: pad.t, width: W - pad.l - pad.r, height: H - pad.t - pad.b, fill: "none", stroke: COLORS.navy, "stroke-width": 1.3 }, svg);
    [10, 15, 20, 25].forEach((sv) => {
      el("line", { x1: sx(sv), y1: H - pad.b, x2: sx(sv), y2: H - pad.b + 5, stroke: COLORS.navy }, svg);
      txt(String(sv), { x: sx(sv), y: H - pad.b + 19, "text-anchor": "middle", "font-size": 12, fill: COLORS.ink }, svg);
    });
    [-5, -4, -3, -2, -1, 0].forEach((p) => {
      const py = sy(Math.pow(10, p));
      el("line", { x1: pad.l - 5, y1: py, x2: pad.l, y2: py, stroke: COLORS.navy }, svg);
      const sup = { "0": "⁰", "-1": "⁻¹", "-2": "⁻²", "-3": "⁻³", "-4": "⁻⁴", "-5": "⁻⁵" }[String(p)];
      txt(`10${sup}`, { x: pad.l - 9, y: py + 4, "text-anchor": "end", "font-size": 11.5, fill: COLORS.ink }, svg);
    });

    const sLbl = el("text", { x: (pad.l + W - pad.r) / 2, y: H - 9, "text-anchor": "middle", "font-size": 13.5, "font-weight": 600, fill: COLORS.navy }, svg);
    el("tspan", {}, sLbl).textContent = "s = ln(a";
    el("tspan", { dy: "3.5", "font-size": "10" }, sLbl).textContent = "E";
    el("tspan", { dy: "-3.5" }, sLbl).textContent = " / a";
    el("tspan", { dy: "3.5", "font-size": "10" }, sLbl).textContent = "E0";
    el("tspan", { dy: "-3.5" }, sLbl).textContent = ")";
    txt("fₘ , Ωₘ", { x: 17, y: (pad.t + H - pad.b) / 2, "text-anchor": "middle", "font-size": 14, "font-weight": 600, fill: COLORS.navy, transform: `rotate(-90 17 ${(pad.t + H - pad.b) / 2})` }, svg);
  }

  /* ========================================================================
     5. Fig. 2(d) — Animated String Coupling Growth + Animated Slope Inset
     ======================================================================== */
  function renderFig2d(containerId) {
    const container = document.getElementById(containerId);
    const data = window.PLOT_DATA && window.PLOT_DATA.fig2d;
    if (!container || !data) return;

    const W = 585, H = 415;
    const pad = { l: 58, r: 62, t: 18, b: 48 };
    const xlim = [-4.1, 0.85];
    const ylim = [-1.15, 5.15];
    const { sx, sy } = makeScales(xlim, ylim, pad, W, H);

    const svg = el("svg", { viewBox: `0 0 ${W} ${H}` }, container);
    const defs = el("defs", {}, svg);
    const clip = el("clipPath", { id: "clip-fig2d" }, defs);
    el("rect", { x: pad.l, y: pad.t, width: W - pad.l - pad.r, height: H - pad.t - pad.b }, clip);
    const plotG = el("g", { "clip-path": "url(#clip-fig2d)" }, svg);

    [-4, -3, -2, -1, 0].forEach((xv) => {
      el("line", { x1: sx(xv), y1: pad.t, x2: sx(xv), y2: H - pad.b, stroke: COLORS.grid, "stroke-width": 1 }, plotG);
    });
    [-1, 0, 1, 2, 3, 4, 5].forEach((yv) => {
      el("line", { x1: pad.l, y1: sy(yv), x2: W - pad.r, y2: sy(yv), stroke: yv === 0 ? "#B8C2C0" : COLORS.grid, "stroke-width": 1 }, plotG);
    });

    const curveMeta = [
      { key: "0.0", color: COLORS.navy, dash: "", width: 2.5 },
      { key: "0.3", color: COLORS.navyMid, dash: "7 4", width: 2.2 },
      { key: "0.6", color: COLORS.burgundy, dash: "9 4 2 4", width: 2.2 },
      { key: "0.9", color: COLORS.teal, dash: "3 3", width: 2.3 },
    ];

    curveMeta.forEach((m, idx) => {
      const c = data.curves[m.key];
      if (!c) return;
      const pts = c.x0.map((xv, i) => [xv, c.dphi[i]]);
      const d = pathFromPts(pts, sx, sy);
      const animClass = m.dash ? `anim-sweep delay-${idx}` : `anim-trace delay-${idx}`;
      el("path", {
        d,
        fill: "none", stroke: m.color, "stroke-width": m.width, "stroke-dasharray": m.dash,
        class: animClass
      }, plotG);
      // Subtle animated tracer climbing the sharp divergence toward the edge!
      if (idx === 0 || idx === 3) {
        addFlowParticle(d, m.color, 5.2, idx * 0.9, 3.3, plotG, 0.88);
      }
    });

    // Highlighted reference markers
    [
      { x: -1.5, y: -0.6259, color: COLORS.navyMid },
      { x: 0.5, y: 1.1405, color: COLORS.amber },
      { x: 0.0, y: 2.8029, color: COLORS.teal },
    ].forEach((mk) => {
      el("circle", { cx: sx(mk.x), cy: sy(mk.y), r: 5.2, fill: mk.color, stroke: "#FFFFFF", "stroke-width": 1.8, class: "eq-node" }, plotG);
    });

    // --- Inset: Local slope vs ln(1/d) ---
    const ix = pad.l + 22, iy = pad.t + 16, iW = 216, iH = 148;
    const iPad = { l: 44, r: 10, t: 22, b: 30 };
    el("rect", {
      x: ix, y: iy, width: iW, height: iH, rx: 5,
      fill: "#F6F7F8", stroke: COLORS.pine, "stroke-width": 1.1, opacity: 0.97
    }, svg);

    const iSx = (L) => ix + iPad.l + (L / 84) * (iW - iPad.l - iPad.r);
    const iSy = (sl) => iy + iH - iPad.b - ((sl - 0.15) / (0.98 - 0.15)) * (iH - iPad.t - iPad.b);

    el("rect", {
      x: iSx(4), y: iy + iPad.t, width: iSx(15) - iSx(4), height: iH - iPad.t - iPad.b,
      fill: "rgba(30, 90, 168, 0.12)"
    }, svg);

    [
      { val: SQRT3 / 2, lbl: "√3/2", col: COLORS.navyMid },
      { val: SQRT3 / 3, lbl: "√3/3", col: COLORS.amber },
      { val: SQRT3 / 6, lbl: "√3/6", col: COLORS.burgundy },
    ].forEach((g) => {
      const py = iSy(g.val);
      el("line", { x1: ix + iPad.l, y1: py, x2: ix + iW - iPad.r, y2: py, stroke: g.col, "stroke-width": 1, "stroke-dasharray": "3 2", opacity: 0.78 }, svg);
      txt(g.lbl, { x: ix + iPad.l - 4, y: py + 3.5, "text-anchor": "end", "font-size": 10, "font-weight": 600, fill: g.col }, svg);
    });

    const insetPts = data.inset.L.map((L, i) => [L, data.inset.slope[i]]);
    const dInset = pathFromPts(insetPts, iSx, iSy);
    el("path", {
      d: dInset,
      fill: "none", stroke: COLORS.navy, "stroke-width": 2.2,
      class: "anim-trace delay-1"
    }, svg);
    addFlowParticle(dInset, COLORS.burgundy, 4.4, 0.3, 3.0, svg, 0.95);

    txt("local slope  dΔφ∞ / d ln(1/d)", { x: ix + iW / 2 + 8, y: iy + 14, "text-anchor": "middle", "font-size": 10.5, "font-weight": 700, fill: COLORS.navy }, svg);
    [0, 40, 80].forEach((L) => {
      txt(String(L), { x: iSx(L), y: iy + iH - 16, "text-anchor": "middle", "font-size": 9.5, fill: COLORS.ink }, svg);
    });
    txt("ln(1/d)", { x: ix + iPad.l + (iW - iPad.l - iPad.r) / 2, y: iy + iH - 4, "text-anchor": "middle", "font-size": 10, "font-weight": 600, fill: COLORS.ink }, svg);
    el("rect", { x: ix + iPad.l, y: iy + iPad.t, width: iW - iPad.l - iPad.r, height: iH - iPad.t - iPad.b, fill: "none", stroke: COLORS.navy, "stroke-width": 0.9 }, svg);

    el("rect", { x: pad.l, y: pad.t, width: W - pad.l - pad.r, height: H - pad.t - pad.b, fill: "none", stroke: COLORS.navy, "stroke-width": 1.3 }, svg);

    [-4, -3, -2, -1, 0].forEach((xv) => {
      el("line", { x1: sx(xv), y1: H - pad.b, x2: sx(xv), y2: H - pad.b + 5, stroke: COLORS.navy }, svg);
      txt(String(xv), { x: sx(xv), y: H - pad.b + 19, "text-anchor": "middle", "font-size": 12, fill: COLORS.ink }, svg);
    });
    [-1, 0, 1, 2, 3, 4, 5].forEach((yv) => {
      el("line", { x1: pad.l - 5, y1: sy(yv), x2: pad.l, y2: sy(yv), stroke: COLORS.navy }, svg);
      txt(String(yv), { x: pad.l - 9, y: sy(yv) + 4, "text-anchor": "end", "font-size": 12, fill: COLORS.ink }, svg);
    });
    [0.5, 1, 2, 5, 10, 20, 50, 100].forEach((g) => {
      const py = sy(Math.log(g));
      el("line", { x1: W - pad.r, y1: py, x2: W - pad.r + 5, y2: py, stroke: COLORS.burgundy }, svg);
      txt(String(g), { x: W - pad.r + 9, y: py + 4, "text-anchor": "start", "font-size": 11.5, fill: COLORS.burgundy }, svg);
    });

    txt("initial dilaton velocity x₀", { x: (pad.l + W - pad.r) / 2, y: H - 9, "text-anchor": "middle", "font-size": 13.5, "font-weight": 600, fill: COLORS.navy }, svg);
    txt("Δφ₁₂ = φ(12) − φ₀", { x: 17, y: (pad.t + H - pad.b) / 2, "text-anchor": "middle", "font-size": 13.5, "font-weight": 600, fill: COLORS.navy, transform: `rotate(-90 17 ${(pad.t + H - pad.b) / 2})` }, svg);
    const gsLbl = el("text", { x: W - 12, y: (pad.t + H - pad.b) / 2, "text-anchor": "middle", "font-size": 13, "font-weight": 600, fill: COLORS.burgundy, transform: `rotate(90 ${W - 12} ${(pad.t + H - pad.b) / 2})` }, svg);
    el("tspan", {}, gsLbl).textContent = "g";
    el("tspan", { dy: "3.5", "font-size": "9.5" }, gsLbl).textContent = "s";
    el("tspan", { dy: "-3.5" }, gsLbl).textContent = "(12) / g";
    el("tspan", { dy: "3.5", "font-size": "9.5" }, gsLbl).textContent = "s,0";
  }

  /**
   * Re-trigger exact stroke-length draw animations every time a slide becomes active!
   */
  window.triggerSlideAnimations = function (slideEl) {
    if (!slideEl) return;
    const traces = slideEl.querySelectorAll(".anim-trace");
    traces.forEach((path) => {
      if (typeof path.getTotalLength !== "function") return;
      const len = path.getTotalLength();
      if (!len || !isFinite(len)) return;
      path.style.transition = "none";
      path.style.strokeDasharray = `${len.toFixed(1)}`;
      path.style.strokeDashoffset = `${len.toFixed(1)}`;
      path.getBoundingClientRect(); // force clean reflow
      path.style.transition = "";
      path.style.strokeDashoffset = "0";
    });
  };

  window.initCosmologyCharts = function () {
    renderTitleBackdrop();
    renderFig1a("chart-fig1a");
    renderFig1b("chart-fig1b");
    renderFig2ab("chart-fig2a", "chart-fig2b");
    renderFig2c("chart-fig2c");
    renderFig2d("chart-fig2d");
  };
})();
