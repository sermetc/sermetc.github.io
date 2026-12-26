/* ==========================================================================
   V5 — Interactive Dynamical Systems Lab + Animated Open-Axis Tufte Plots
   Numerical trajectories, analytical bounds and schematic phase portraits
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
    const invX = (px) => xlim[0] + ((px - pad.l) / (W - pad.l - pad.r)) * (xlim[1] - xlim[0]);
    const invY = (py) => ylim[0] + ((H - pad.b - py) / (H - pad.t - pad.b)) * (ylim[1] - ylim[0]);
    return { sx, sy, invX, invY };
  }

  function makeLogYScales(xlim, logYlim, pad, W, H) {
    const sx = (x) => pad.l + ((x - xlim[0]) / (xlim[1] - xlim[0])) * (W - pad.l - pad.r);
    const sy = (y) => {
      const ly = Math.log10(Math.max(y, 1e-20));
      return H - pad.b - ((ly - logYlim[0]) / (logYlim[1] - logYlim[0])) * (H - pad.t - pad.b);
    };
    const invX = (px) => xlim[0] + ((px - pad.l) / (W - pad.l - pad.r)) * (xlim[1] - xlim[0]);
    return { sx, sy, invX };
  }

  function svgPointFromEvent(svg, evt) {
    const pt = svg.createSVGPoint();
    const src = (evt.touches && evt.touches[0]) || (evt.changedTouches && evt.changedTouches[0]) || evt;
    pt.x = src.clientX;
    pt.y = src.clientY;
    const ctm = svg.getScreenCTM();
    if (!ctm) return { x: 0, y: 0 };
    return pt.matrixTransform(ctm.inverse());
  }

  // Send only the initial conditions, in plot coordinates. Each screen runs
  // the same integrator, independent of its viewport size and zoom.
  const phaseLayers = new Map();
  let phaseChangeQueued = false;
  function notifyPhaseChange() {
    // A preset may clear the plot and launch several orbits in one click.
    if (phaseChangeQueued) return;
    phaseChangeQueued = true;
    queueMicrotask(() => {
      phaseChangeQueued = false;
      window.dispatchEvent(new Event("v5:phasechange"));
    });
  }

  function phaseLayer(id, group, draw, limit, hud) {
    const seeds = [];
    function dropFirst() {
      seeds.shift();
      group.firstChild.remove();
    }
    function append(seed) {
      if (seeds.length === limit) dropFirst();
      seeds.push(seed);
      draw(el("g", {}, group), ...seed);
    }
    function reset() {
      seeds.length = 0;
      group.replaceChildren();
      if (hud) hud.classList.remove("visible");
    }
    function validSeed(seed) {
      return Array.isArray(seed) && seed.length === 3 &&
        Number.isFinite(seed[0]) && Number.isFinite(seed[1]) &&
        (seed[2] === null || Object.values(C).includes(seed[2]) ||
          (id === "fig1b" && seed[2] === "flux-3d"));
    }
    function restore(next) {
      if (!Array.isArray(next) || next.length > limit || !next.every(validSeed)) return;
      // Preserve running animations on duplicate deliveries and when the
      // oldest orbit falls off. Restoring never publishes a new change.
      let keep = Math.min(seeds.length, next.length);
      while (keep && !seeds.slice(-keep).every((seed, i) =>
        seed.every((value, j) => value === next[i][j]))) keep--;
      if (keep === 0) {
        reset();
      } else {
        while (seeds.length > keep) dropFirst();
      }
      next.slice(keep).forEach(append);
    }
    phaseLayers.set(id, { group, snapshot: () => seeds.slice(), restore });
    return {
      launch(x, y, style = null) {
        append([x, y, style]);
        notifyPhaseChange();
      },
      clear() {
        reset();
        notifyPhaseChange();
      },
    };
  }

  window.v5Phase = {
    snapshot(slide) {
      const plots = {};
      for (const [id, layer] of phaseLayers) {
        if (slide?.contains(layer.group)) plots[id] = layer.snapshot();
      }
      return Object.keys(plots).length ? plots : undefined;
    },
    restore(slide, plots) {
      if (!plots) return;
      for (const [id, layer] of phaseLayers) {
        if (slide?.contains(layer.group)) layer.restore(plots[id]);
      }
    },
  };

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
    return dot;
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
      tip.style.left = Math.min(rect.width - 235, Math.max(8, e.clientX - rect.left + 12)) + "px";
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

  function animateStrokeReveal(pathEl, durMs = 950) {
    if (!pathEl || typeof pathEl.getTotalLength !== "function") return;
    const len = pathEl.getTotalLength();
    if (!len || !isFinite(len)) return;
    pathEl.style.transition = "none";
    pathEl.style.strokeDasharray = `${len.toFixed(1)}`;
    pathEl.style.strokeDashoffset = `${len.toFixed(1)}`;
    pathEl.getBoundingClientRect();
    pathEl.style.transition = `stroke-dashoffset ${durMs}ms cubic-bezier(0.22, 1, 0.36, 1)`;
    pathEl.style.strokeDashoffset = "0";
  }

  function ensureHud(container) {
    let hud = container.querySelector(".lab-hud");
    if (!hud) {
      hud = document.createElement("div");
      hud.className = "lab-hud";
      container.appendChild(hud);
    }
    return hud;
  }

  /* ========================================================================
     EXACT RK4 INTEGRATORS FOR LIVE PHASE-SPACE SANDBOXES
     ======================================================================== */
  function baseRHS(x, oh) {
    const Hcal = 4 * oh - 1 - 2 * x + (4 / 3) * x * x;
    return [
      6 * oh - 3 * x + 2 * x * x - x * Hcal,
      -2 * (3 + Hcal) * oh,
    ];
  }

  function lambdaRHS(x, ol) {
    const Hcal = ol - 1 - 2 * x + (4 / 3) * x * x;
    return [
      -3 * x + 2 * x * x - x * Hcal,
      (-2 * x - 2 * Hcal) * ol,
    ];
  }

  function lambda3DRHS(x, ol, oh) {
    const Hcal = 4 * oh + ol - 1 - 2 * x + (4 / 3) * x * x;
    return [
      6 * oh - 3 * x + 2 * x * x - x * Hcal,
      (-2 * x - 2 * Hcal) * ol,
      -2 * (3 + Hcal) * oh,
    ];
  }

  function integrate2D(rhs, x0, y0, dir, xlim, ylim, stopPts, maxSteps = 260, ds = 0.028) {
    const pts = [[x0, y0]];
    let x = x0, y = y0;
    let reached = null;
    const margin = 0.06;

    function normVec(px, py) {
      const [vx, vy] = rhs(px, py);
      const n = Math.hypot(vx, vy);
      if (n < 1e-6) return [0, 0, n];
      return [(dir * vx) / n, (dir * vy) / n, n];
    }

    for (let i = 0; i < maxSteps; i++) {
      const [k1x, k1y, n1] = normVec(x, y);
      if (n1 < 1e-5) break;
      const [k2x, k2y] = normVec(x + 0.5 * ds * k1x, y + 0.5 * ds * k1y);
      const [k3x, k3y] = normVec(x + 0.5 * ds * k2x, y + 0.5 * ds * k2y);
      const [k4x, k4y] = normVec(x + ds * k3x, y + ds * k3y);
      x += (ds / 6) * (k1x + 2 * k2x + 2 * k3x + k4x);
      y += (ds / 6) * (k1y + 2 * k2y + 2 * k3y + k4y);

      if (!isFinite(x) || !isFinite(y)) break;
      pts.push([x, y]);

      for (const sp of stopPts) {
        if (Math.hypot(x - sp.x, y - sp.y) < (sp.r || 0.042)) {
          pts.push([sp.x, sp.y]);
          reached = sp;
          return { pts, reached };
        }
      }

      if (x < xlim[0] - margin || x > xlim[1] + margin || y < ylim[0] - margin || y > ylim[1] + margin) {
        break;
      }
    }
    return { pts, reached };
  }

  function integrate3D(x0, ol0, oh0, xlim, ylim, maxSteps = 340, ds = 0.025) {
    const pts = [[x0, ol0, oh0]];
    let x = x0, ol = ol0, oh = oh0;
    function normVec(px, pol, poh) {
      const [vx, vol, voh] = lambda3DRHS(px, pol, poh);
      const n = Math.hypot(vx, vol, voh);
      if (n < 1e-6) return [0, 0, 0, n];
      return [vx / n, vol / n, voh / n, n];
    }
    for (let i = 0; i < maxSteps; i++) {
      const [k1x, k1l, k1h, n1] = normVec(x, ol, oh);
      if (n1 < 1e-5) break;
      const [k2x, k2l, k2h] = normVec(x + 0.5 * ds * k1x, ol + 0.5 * ds * k1l, oh + 0.5 * ds * k1h);
      const [k3x, k3l, k3h] = normVec(x + 0.5 * ds * k2x, ol + 0.5 * ds * k2l, oh + 0.5 * ds * k2h);
      const [k4x, k4l, k4h] = normVec(x + ds * k3x, ol + ds * k3l, oh + ds * k3h);
      x += (ds / 6) * (k1x + 2 * k2x + 2 * k3x + k4x);
      ol += (ds / 6) * (k1l + 2 * k2l + 2 * k3l + k4l);
      oh = Math.max(0, oh + (ds / 6) * (k1h + 2 * k2h + 2 * k3h + k4h));
      if (!isFinite(x) || !isFinite(ol) || !isFinite(oh)) break;
      pts.push([x, ol, oh]);
      if (Math.hypot(x - 0, ol - 1) < 0.03 && oh < 0.01) {
        pts.push([0, 1, 0]);
        break;
      }
      if (x < xlim[0] - 0.1 || x > xlim[1] + 0.1 || ol < ylim[0] - 0.1 || ol > ylim[1] + 0.1) break;
    }
    return pts;
  }

  /* ========================================================================
     0. Light Mist Architectural Cover Kinetic Phase Field + Subtle Parallax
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
        addFlowParticle(d, isHot ? C.vermilion : C.klein, 5.4 + (i % 4) * 1.0, (i * 0.55) % 5.0, isHot ? 3.3 : 2.5, pG, 0.76);
      }
    });

    const flatLeft = data.flat_curve.filter((p) => p[1] >= 0 && p[0] <= X_MINUS + 0.02);
    const flatRight = data.flat_curve.filter((p) => p[1] >= 0 && p[0] >= X_PLUS - 0.02);
    [flatLeft, flatRight].forEach((branch) => {
      el("path", {
        d: pathFromPts(branch, sx, sy),
        fill: "none", stroke: C.klein, "stroke-width": 2.4, "stroke-dasharray": "8 6", opacity: 0.62
      }, svg);
    });

    [
      { x: 0, fill: C.emerald, stroke: "#FFFFFF" },
      { x: X_MINUS, fill: "#EDF1F8", stroke: C.vermilion },
      { x: X_PLUS, fill: C.emerald, stroke: "#FFFFFF" },
    ].forEach((pt) => {
      el("circle", { cx: sx(pt.x), cy: sy(0), r: 6.5, fill: pt.fill, stroke: pt.stroke, "stroke-width": 2.2 }, svg);
    });

    // Subtle mouse-driven parallax on Cover Slide
    const coverSlide = container.closest("section");
    if (coverSlide) {
      coverSlide.addEventListener("mousemove", (e) => {
        const rect = coverSlide.getBoundingClientRect();
        const nx = (e.clientX - rect.left) / rect.width - 0.5;
        const ny = (e.clientY - rect.top) / rect.height - 0.5;
        container.style.transform = `translate3d(${(-nx * 18).toFixed(1)}px, ${(-ny * 12).toFixed(1)}px, 0)`;
      });
      coverSlide.addEventListener("mouseleave", () => {
        container.style.transform = "translate3d(0, 0, 0)";
      });
    }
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

    const closedPts = [...leftBranch, ...rightBranch, [xL, ymax]];
    el("path", { d: pathFromPts(closedPts, sx, sy) + " Z", fill: "rgba(26, 71, 200, 0.055)", stroke: "none" }, plotG);

    const openLeftPts = [[xlim[0], 0], [X_MINUS, 0], ...leftBranch.slice().reverse(), [xlim[0], ymax]];
    el("path", { d: pathFromPts(openLeftPts, sx, sy) + " Z", fill: "rgba(12, 133, 103, 0.055)", stroke: "none" }, plotG);

    const openRightPts = [[X_PLUS, 0], [xlim[1], 0], [xlim[1], ymax], ...rightBranch.slice().reverse()];
    el("path", { d: pathFromPts(openRightPts, sx, sy) + " Z", fill: "rgba(12, 133, 103, 0.055)", stroke: "none" }, plotG);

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

  function addSpotlight(spotId, cx, cy, color, parent) {
    const g = el("g", { id: spotId, class: "v2-spot" }, parent);
    el("circle", { cx, cy, r: 22, fill: color, opacity: "0.12" }, g);
    el("circle", { cx, cy, r: 16, fill: "none", stroke: color, "stroke-width": 1.8, "stroke-dasharray": "4 3" }, g);
    el("circle", { cx, cy, r: 18, fill: "none", stroke: color, "stroke-width": 2.0, class: "flux-pulse-ring" }, g);
    return g;
  }

  function setSpotlight(spotId, on) {
    const node = document.getElementById(spotId);
    if (node) node.classList.toggle("spot-on", !!on);
  }

  /* ========================================================================
     1. LESSON 1 — Fig. 1(a) + LIVE CLICK-TO-LAUNCH RK4 ORBIT SANDBOX
     ======================================================================== */
  function renderFig1a(id) {
    const container = document.getElementById(id);
    if (!container || !window.PLOT_DATA) return;
    container.classList.add("is-clickable-plane");
    const data = window.PLOT_DATA.fig1a;
    const W = 680, H = 475;
    const pad = { l: 56, r: 16, t: 12, b: 48 };
    const { sx, sy, invX, invY } = makeScales(data.xlim, data.ylim, pad, W, H);
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}` }, container);
    const defs = el("defs", {}, svg);
    const clip = el("clipPath", { id: "v2-clip-1a" }, defs);
    el("rect", { x: pad.l, y: pad.t, width: W - pad.l - pad.r, height: H - pad.t - pad.b }, clip);

    const pat = el("pattern", { id: "v2-hatch", width: 8, height: 8, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" }, defs);
    el("rect", { width: 8, height: 8, fill: "#FEF3F2" }, pat);
    el("line", { x1: 0, y1: 0, x2: 0, y2: 8, stroke: "#F6D4D0", "stroke-width": 1.5 }, pat);

    const plotG = el("g", { "clip-path": "url(#v2-clip-1a)" }, svg);
    drawOpenClosedRegions(plotG, data.xlim, data.ylim[1], sx, sy, {
      closed: [1.5, 1.18],
      openL: [-0.52, 0.52],
      openR: [3.16, 0.42],
    });
    el("rect", { x: pad.l, y: sy(0), width: W - pad.l - pad.r, height: sy(data.ylim[0]) - sy(0), fill: "url(#v2-hatch)" }, plotG);

    [-0.5, 0, 0.5, 1.0, 1.5].forEach((yv) => {
      el("line", { x1: pad.l, y1: sy(yv), x2: W - pad.r, y2: sy(yv), stroke: yv === 0 ? "#8F96A6" : C.grid, "stroke-width": yv === 0 ? 1.5 : 1 }, plotG);
    });

    // Stage 2 layer: unphysical
    const unphysLayer = el("g", { id: "v2-1a-unphys", class: "v2-build-layer" }, plotG);
    const unphysDecor = el("g", { class: "v2-delayed-decor" }, unphysLayer);
    data.lines_unphys.forEach((pts, i) => {
      el("path", { d: pathFromPts(pts, sx, sy), fill: "none", stroke: "#E5BEBA", "stroke-width": 1.25, class: "v2-stream-path", "data-delay": (i * 0.08).toFixed(2) }, unphysLayer);
      drawMidArrow(pts, sx, sy, "#D29B95", unphysDecor, 0.5, 4.4);
    });
    addSpotlight("spot-unphys", sx(1), sy(-1 / 3), C.vermilion, unphysLayer);
    drawEq(sx(1), sy(-1 / 3), "unphysical", "(1, −1/3)", { dx: 13, dy: 5, anchor: "start", size: 12, color: C.vermilion }, unphysLayer, container, `<strong>Unphysical Source</strong><br/>x=1, Ωₕ=−1/3 · Eigenvalues: +2, +4`);

    // Stage 1 layer: physical flow
    const flowLayer = el("g", { id: "v2-1a-flow", class: "v2-build-layer" }, plotG);
    const flowDecor = el("g", { class: "v2-delayed-decor" }, flowLayer);
    const sortedPhys = data.lines_phys.slice().sort((a, b) => a[0][0] - b[0][0]);
    sortedPhys.forEach((pts, i) => {
      const d = pathFromPts(pts, sx, sy);
      const delaySec = (i / Math.max(1, sortedPhys.length - 1)) * 1.15;
      el("path", { d, fill: "none", stroke: C.stream, "stroke-width": 1.4, class: "v2-stream-path", "data-delay": delaySec.toFixed(2) }, flowLayer);
      drawMidArrow(pts, sx, sy, C.arrow, flowDecor, 0.48, 4.8);
      if (i % 3 === 0 && pts.length > 10) {
        const endX = pts[pts.length - 1][0];
        addFlowParticle(d, endX < 1.2 ? C.klein : C.emerald, 4.8 + (i % 3) * 0.9, (i * 0.55) % 4.0, 3.3, flowDecor, 0.86);
      }
    });

    // Stage 0: flat parabola
    el("path", { d: pathFromPts(data.flat_curve, sx, sy), fill: "none", stroke: C.klein, "stroke-width": 2.8, "stroke-dasharray": "8 5", class: "anim-sweep" }, plotG);
    txt("FLAT  Ωₖ = 0", { x: sx(0.28), y: sy(1.32), "font-size": 12.5, "font-weight": 700, fill: C.klein, stroke: "#FFFFFF", "stroke-width": 4, "paint-order": "stroke" }, plotG);
    txt("Ωₕ < 0  (imaginary flux)", { x: sx(-0.88), y: sy(-0.42), "font-size": 12.5, "font-weight": 600, fill: C.vermilion }, plotG);

    // Interactive User-Launched Orbits Layer + Hover Tangent Probe!
    const userOrbitsG = el("g", { id: "v5-1a-user-orbits" }, plotG);
    const hoverProbeG = el("g", { opacity: "0", style: "pointer-events:none; transition: opacity 0.15s ease;" }, plotG);
    const probeArrow = el("line", { stroke: C.klein, "stroke-width": 2.2, "stroke-linecap": "round" }, hoverProbeG);
    const probeHead = el("path", { fill: C.klein }, hoverProbeG);
    const probeDot = el("circle", { r: 3.5, fill: "#FFFFFF", stroke: C.klein, "stroke-width": 2 }, hoverProbeG);

    addSpotlight("spot-B1", sx(0), sy(0), C.emerald, plotG);
    addSpotlight("spot-B2", sx(X_MINUS), sy(0), C.amber, plotG);
    addSpotlight("spot-B3", sx(X_PLUS), sy(0), C.emerald, plotG);

    // Stage 3: Remark 1 flux arrow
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

    // --- LIVE INTERACTIVE ENGINE ---
    const hud = ensureHud(container);
    const stopPts = [
      { x: 0, y: 0, name: "B1 (Milne)", color: C.emerald, r: 0.045 },
      { x: X_MINUS, y: 0, name: "B2 (V₋)", color: C.amber, r: 0.04 },
      { x: X_PLUS, y: 0, name: "B3 (V₊)", color: C.emerald, r: 0.045 },
      { x: 1, y: -1 / 3, name: "(1, −1/3)", color: C.vermilion, r: 0.045 },
    ];

    const orbits = phaseLayer("fig1a", userOrbitsG, drawBaseOrbit, 7, hud);
    function drawBaseOrbit(grp, x0, oh0, customColor) {
      const ok0 = 1 - oh0 - 2 * x0 + (2 / 3) * x0 * x0;
      const geom = oh0 < -0.005 ? "UNPHYS" : Math.abs(ok0) < 0.03 ? "FLAT" : ok0 > 0 ? "OPEN" : "CLOSED";
      const color = customColor || (oh0 < -0.005 ? C.vermilion : Math.abs(ok0) < 0.03 ? C.klein : ok0 > 0 ? C.emerald : C.klein);

      const fwd = integrate2D(baseRHS, x0, oh0, +1, data.xlim, data.ylim, stopPts, 320, 0.024);
      const bwd = integrate2D(baseRHS, x0, oh0, -1, data.xlim, data.ylim, stopPts, 180, 0.026);

      const dBwd = pathFromPts(bwd.pts, sx, sy);
      const dFwd = pathFromPts(fwd.pts, sx, sy);

      if (dBwd) el("path", { d: dBwd, class: "user-orbit-bwd", stroke: color }, grp);
      if (dFwd) {
        const fwdPath = el("path", { d: dFwd, class: "user-orbit-fwd", stroke: color }, grp);
        animateStrokeReveal(fwdPath, 920);
        addFlowParticle(dFwd, color, 3.2, 0, 4.4, grp, 0.98);
      }

      el("circle", { cx: sx(x0), cy: sy(oh0), r: 10, fill: color, opacity: "0.18", class: "flux-pulse-ring" }, grp);
      el("circle", { cx: sx(x0), cy: sy(oh0), r: 4.8, fill: color, class: "user-orbit-seed" }, grp);

      const okDisp = Math.abs(ok0) < 0.005 ? 0 : ok0;
      const fateTxt = fwd.reached ? `→ ${fwd.reached.name}` : (oh0 < 0 ? "→ escapes (h imaginary)" : "→ boundary");
      hud.innerHTML = `(${x0.toFixed(2)}, ${oh0.toFixed(2)}) · Ωₖ=${okDisp.toFixed(2)} <strong>${geom}</strong><span class="hud-fate" style="color:${color}">${fateTxt}</span>`;
      hud.style.borderLeftColor = color;
      hud.classList.add("visible");
    }

    svg.addEventListener("mousemove", (e) => {
      const p = svgPointFromEvent(svg, e);
      if (p.x < pad.l || p.x > W - pad.r || p.y < pad.t || p.y > H - pad.b) {
        hoverProbeG.setAttribute("opacity", "0");
        return;
      }
      const xv = invX(p.x), yv = invY(p.y);
      const [vx, vy] = baseRHS(xv, yv);
      // Transform vector to SVG screen direction
      const dvx = sx(xv + vx * 0.01) - p.x;
      const dvy = sy(yv + vy * 0.01) - p.y;
      const n = Math.hypot(dvx, dvy);
      if (n > 1e-4) {
        const L = 24;
        const ux = dvx / n, uy = dvy / n;
        const ex = p.x + ux * L, ey = p.y + uy * L;
        probeArrow.setAttribute("x1", p.x.toFixed(1));
        probeArrow.setAttribute("y1", p.y.toFixed(1));
        probeArrow.setAttribute("x2", ex.toFixed(1));
        probeArrow.setAttribute("y2", ey.toFixed(1));
        const wx = -uy * 4.2, wy = ux * 4.2;
        const bx2 = ex - ux * 6.5, by2 = ey - uy * 6.5;
        probeHead.setAttribute("d", `M ${ex.toFixed(1)} ${ey.toFixed(1)} L ${(bx2 + wx).toFixed(1)} ${(by2 + wy).toFixed(1)} L ${(bx2 - wx).toFixed(1)} ${(by2 - wy).toFixed(1)} Z`);
        probeDot.setAttribute("cx", p.x.toFixed(1));
        probeDot.setAttribute("cy", p.y.toFixed(1));
        const col = yv < 0 ? C.vermilion : C.klein;
        probeArrow.setAttribute("stroke", col);
        probeHead.setAttribute("fill", col);
        probeDot.setAttribute("stroke", col);
        hoverProbeG.setAttribute("opacity", "0.9");
      }
      const ok = 1 - yv - 2 * xv + (2 / 3) * xv * xv;
      const tag = yv < 0 ? "Ωₕ<0" : Math.abs(ok) < 0.04 ? "FLAT" : ok > 0 ? "OPEN" : "CLOSED";
      if (!userOrbitsG.childNodes.length) {
        hud.innerHTML = `x=${xv.toFixed(2)}, Ωₕ=${yv.toFixed(2)} · Ωₖ=${ok.toFixed(2)} <strong>${tag}</strong> · click to launch`;
        hud.style.borderLeftColor = yv < 0 ? C.vermilion : C.klein;
        hud.classList.add("visible");
      }
    });

    svg.addEventListener("mouseleave", () => {
      hoverProbeG.setAttribute("opacity", "0");
      if (!userOrbitsG.childNodes.length) hud.classList.remove("visible");
    });

    svg.addEventListener("click", (e) => {
      e.stopPropagation();
      const p = svgPointFromEvent(svg, e);
      if (p.x < pad.l || p.x > W - pad.r || p.y < pad.t || p.y > H - pad.b) return;
      orbits.launch(invX(p.x), invY(p.y));
    });

    // Expose preset triggers for toolbar pills
    window.v5Fig1aAction = function (action) {
      if (action === "clear") {
        orbits.clear();
      } else if (action === "near-vminus") {
        // Straddle the exact stable manifold (Omega_k = 0) of V_- at Omega_h = 0.45!
        // Left (open) dives toward V_- then peels left to B1 (Milne); right (closed) peels right to B3 (V_+)!
        orbits.clear();
        const ohSeed = 0.45;
        const xFlat = (3 - Math.sqrt(3 + 6 * ohSeed)) / 2;
        orbits.launch(xFlat - 0.055, ohSeed, C.emerald);
        orbits.launch(xFlat + 0.055, ohSeed, C.vermilion);
      } else if (action === "flat-lower") {
        const xf = -0.12;
        const ohf = 1 - 2 * xf + (2 / 3) * xf * xf;
        orbits.launch(xf, ohf, C.klein);
      } else if (action === "closed-drop") {
        orbits.launch(1.35, 0.95, C.violet);
      }
    };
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

    setSpotlight("spot-B1", stage === 0);
    setSpotlight("spot-B2", stage === 0);
    setSpotlight("spot-B3", stage === 0);
    setSpotlight("spot-unphys", stage === 2);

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
     2. LESSON 2 — Fig. 1(b) + LIVE RK4 SANDBOX + 3D FLUX-LIFT SIMULATOR
     ======================================================================== */
  function renderFig1b(id) {
    const container = document.getElementById(id);
    if (!container || !window.PLOT_DATA) return;
    container.classList.add("is-clickable-plane");
    const data = window.PLOT_DATA.fig1b;
    const W = 680, H = 475;
    const pad = { l: 56, r: 16, t: 14, b: 60 };
    const { sx, sy, invX, invY } = makeScales(data.xlim, data.ylim, pad, W, H);
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}` }, container);
    const defs = el("defs", {}, svg);
    const clip = el("clipPath", { id: "v2-clip-1b" }, defs);
    el("rect", { x: pad.l, y: pad.t, width: W - pad.l - pad.r, height: H - pad.t - pad.b }, clip);
    const plotG = el("g", { "clip-path": "url(#v2-clip-1b)" }, svg);

    drawOpenClosedRegions(plotG, data.xlim, data.ylim[1], sx, sy, {
      closed: [1.75, 1.32],
      openL: [-0.56, 0.56],
      openR: [3.16, 0.36],
    });

    [0.4, 0.8, 1.2, 1.6].forEach((yv) => {
      el("line", { x1: pad.l, y1: sy(yv), x2: W - pad.r, y2: sy(yv), stroke: C.grid, "stroke-width": 1 }, plotG);
    });

    const flowLayer = el("g", { id: "v2-1b-flow", class: "v2-build-layer" }, plotG);
    const flowDecor = el("g", { class: "v2-delayed-decor" }, flowLayer);
    const sortedLines = data.lines.slice().sort((a, b) => a[0][0] - b[0][0]);
    sortedLines.forEach((pts, i) => {
      const d = pathFromPts(pts, sx, sy);
      const delaySec = (i / Math.max(1, sortedLines.length - 1)) * 1.15;
      el("path", { d, fill: "none", stroke: C.stream, "stroke-width": 1.4, class: "v2-stream-path", "data-delay": delaySec.toFixed(2) }, flowLayer);
      drawMidArrow(pts, sx, sy, C.arrow, flowDecor, 0.5, 4.8);
      if (i % 3 === 0 && pts.length > 10) {
        const endX = pts[pts.length - 1][0];
        addFlowParticle(d, endX < 1.2 ? C.emerald : C.klein, 4.8 + (i % 3) * 0.8, (i * 0.5) % 4.0, 3.3, flowDecor, 0.86);
      }
    });

    const flatL = data.flat_curve.filter((p) => p[0] <= X_MINUS + 0.02);
    const flatR = data.flat_curve.filter((p) => p[0] >= X_PLUS - 0.02);
    [flatL, flatR].forEach((branch) => {
      el("path", { d: pathFromPts(branch, sx, sy), fill: "none", stroke: C.klein, "stroke-width": 2.8, "stroke-dasharray": "8 5", class: "anim-sweep" }, plotG);
    });

    txt("FLAT  Ωₖ = 0", { x: sx(2.82), y: sy(0.95), "font-size": 12.5, "font-weight": 700, fill: C.klein, stroke: "#FFFFFF", "stroke-width": 4, "paint-order": "stroke" }, plotG);

    // Interactive User Orbits + Hover Vector Probe
    const userOrbitsG = el("g", { id: "v5-1b-user-orbits" }, plotG);
    const hoverProbeG = el("g", { opacity: "0", style: "pointer-events:none; transition: opacity 0.15s ease;" }, plotG);
    const probeArrow = el("line", { stroke: C.klein, "stroke-width": 2.2, "stroke-linecap": "round" }, hoverProbeG);
    const probeHead = el("path", { fill: C.klein }, hoverProbeG);
    const probeDot = el("circle", { r: 3.5, fill: "#FFFFFF", stroke: C.klein, "stroke-width": 2 }, hoverProbeG);

    drawOpenAxes(svg, pad, W, H);
    [-1, 0, 1, 2, 3].forEach((xv) => {
      el("line", { x1: sx(xv), y1: H - pad.b, x2: sx(xv), y2: H - pad.b + 5, stroke: C.ink }, svg);
      txt(String(xv), { x: sx(xv), y: H - pad.b + 28, "text-anchor": "middle", "font-size": 12.5, fill: C.ink }, svg);
    });
    [0, 0.4, 0.8, 1.2, 1.6].forEach((yv) => {
      el("line", { x1: pad.l - 5, y1: sy(yv), x2: pad.l, y2: sy(yv), stroke: C.ink }, svg);
      txt(yv.toFixed(1), { x: pad.l - 9, y: sy(yv) + 4, "text-anchor": "end", "font-size": 12.5, fill: C.ink }, svg);
    });
    txt("x = φ̇ / H", { x: (pad.l + W - pad.r) / 2, y: H - 6, "text-anchor": "middle", "font-size": 14.5, "font-weight": 600, fill: C.ink }, svg);
    const lbl = el("text", { x: 16, y: (pad.t + H - pad.b) / 2, "text-anchor": "middle", "font-size": 15.5, "font-weight": 600, fill: C.ink, transform: `rotate(-90 16 ${(pad.t + H - pad.b) / 2})` }, svg);
    el("tspan", {}, lbl).textContent = "Ω";
    el("tspan", { dy: "4", "font-size": "11" }, lbl).textContent = "Λ";

    const overlayG = el("g", {}, svg);
    addSpotlight("spot-L1", sx(0), sy(0), C.amber, overlayG);
    addSpotlight("spot-L2", sx(X_MINUS), sy(0), C.vermilion, overlayG);
    addSpotlight("spot-L3", sx(X_PLUS), sy(0), C.emerald, overlayG);

    drawEq(sx(0), sy(0), "saddle", "L1", { dx: -16, dy: -11, anchor: "end", color: C.amber }, overlayG, container, `<strong>L1 — Milne (Saddle)</strong><br/>Eigenvalues: −4, −2, +2`);
    drawEq(sx(X_MINUS), sy(0), "source-plane", "L2 (V₋)", { dx: 14, dy: -14, anchor: "start", color: C.vermilion }, overlayG, container, `<strong>L2 — Source in Ωₕ=0; Saddle in 3D!</strong><br/>Flux eigenvalue: −6+2√3`);
    drawEq(sx(X_PLUS), sy(0), "sink", "L3 (V₊)", { dx: 0, dy: -15, color: C.emerald }, overlayG, container, `<strong>L3 — V₊ (Sink)</strong><br/>Superinflationary vacuum`);

    const l5Layer = el("g", { id: "v2-1b-L5", class: "v2-build-layer" }, overlayG);
    el("line", { x1: pad.l, y1: sy(1), x2: sx(0), y2: sy(1), stroke: C.emerald, "stroke-width": 1.3, "stroke-dasharray": "4 3", opacity: 0.65 }, l5Layer);
    addSpotlight("spot-L5", sx(0), sy(1), C.emerald, l5Layer);
    drawEq(sx(0), sy(1), "sink", "L5 (dS)", { dx: 16, dy: 5, anchor: "start", color: C.emerald }, l5Layer, container, `<strong>L5 — de Sitter-like Sink</strong><br/>x=0, Ω_Λ=1, q=−1 · Eigenvalues: −6, −3, −2`);

    const l4Layer = el("g", { id: "v2-1b-L4", class: "v2-build-layer" }, overlayG);
    el("line", { x1: sx(1), y1: sy(0), x2: sx(1), y2: sy(2 / 3), stroke: C.amber, "stroke-width": 1.3, "stroke-dasharray": "4 3", opacity: 0.65 }, l4Layer);
    el("line", { x1: pad.l, y1: sy(2 / 3), x2: sx(1), y2: sy(2 / 3), stroke: C.amber, "stroke-width": 1.3, "stroke-dasharray": "4 3", opacity: 0.55 }, l4Layer);
    addSpotlight("spot-L4", sx(1), sy(2 / 3), C.amber, l4Layer);
    drawEq(sx(1), sy(2 / 3), "saddle", "L4", { dx: 15, dy: -6, anchor: "start", color: C.amber }, l4Layer, container, `<strong>L4 — Closed Coasting Saddle</strong><br/>x=1, Ω_Λ=2/3, static in Einstein frame`);

    // --- LIVE INTERACTIVE ENGINE ---
    const hud = ensureHud(container);
    const stopPts = [
      { x: 0, y: 1, name: "L5 (de Sitter)", color: C.emerald, r: 0.045 },
      { x: X_PLUS, y: 0, name: "L3 (V₊)", color: C.emerald, r: 0.045 },
      { x: 0, y: 0, name: "L1 (Milne)", color: C.amber, r: 0.04 },
      { x: X_MINUS, y: 0, name: "L2 (V₋)", color: C.vermilion, r: 0.04 },
      { x: 1, y: 2 / 3, name: "L4 (static E-frame)", color: C.amber, r: 0.035 },
    ];

    const orbits = phaseLayer("fig1b", userOrbitsG, drawLambdaOrbit, 7, hud);
    function drawLambdaOrbit(grp, x0, ol0, customColor) {
      if (customColor === "flux-3d") return draw3DFluxLift(grp, x0, ol0);
      const ok0 = 1 - ol0 - 2 * x0 + (2 / 3) * x0 * x0;
      const geom = Math.abs(ok0) < 0.03 ? "FLAT" : ok0 > 0 ? "OPEN" : "CLOSED";
      const color = customColor || (Math.abs(ok0) < 0.03 ? C.klein : ok0 > 0 ? C.emerald : C.klein);

      const fwd = integrate2D(lambdaRHS, x0, ol0, +1, data.xlim, data.ylim, stopPts, 340, 0.024);
      const bwd = integrate2D(lambdaRHS, x0, ol0, -1, data.xlim, data.ylim, stopPts, 180, 0.026);

      const dBwd = pathFromPts(bwd.pts, sx, sy);
      const dFwd = pathFromPts(fwd.pts, sx, sy);

      if (dBwd) el("path", { d: dBwd, class: "user-orbit-bwd", stroke: color }, grp);
      if (dFwd) {
        const fwdPath = el("path", { d: dFwd, class: "user-orbit-fwd", stroke: color }, grp);
        animateStrokeReveal(fwdPath, 960);
        addFlowParticle(dFwd, color, 3.3, 0, 4.4, grp, 0.98);
      }

      el("circle", { cx: sx(x0), cy: sy(ol0), r: 10, fill: color, opacity: "0.18", class: "flux-pulse-ring" }, grp);
      el("circle", { cx: sx(x0), cy: sy(ol0), r: 4.8, fill: color, class: "user-orbit-seed" }, grp);

      const okDisp = Math.abs(ok0) < 0.005 ? 0 : ok0;
      const fateTxt = fwd.reached ? `→ ${fwd.reached.name}` : "→ boundary";
      hud.innerHTML = `(${x0.toFixed(2)}, ${ol0.toFixed(2)}) · Ωₖ=${okDisp.toFixed(2)} <strong>${geom}</strong><span class="hud-fate" style="color:${color}">${fateTxt}</span>`;
      hud.style.borderLeftColor = color;
      hud.classList.add("visible");
    }

    function draw3DFluxLift(grp, x0, ol0) {
      // Full 3D integration starting near V_- with nonzero Omega_h = 0.35!
      const pts3 = integrate3D(x0, ol0, 0.35, data.xlim, data.ylim, 380, 0.024);
      const pts2 = pts3.map((p) => [p[0], p[1]]);
      const d3 = pathFromPts(pts2, sx, sy);
      const pNode = el("path", { d: d3, class: "user-orbit-fwd", stroke: C.vermilion, "stroke-dasharray": "7 3" }, grp);
      animateStrokeReveal(pNode, 1150);
      addFlowParticle(d3, C.vermilion, 3.6, 0, 4.8, grp, 0.98);
      el("circle", { cx: sx(pts2[0][0]), cy: sy(pts2[0][1]), r: 12, fill: C.vermilion, opacity: "0.16", class: "flux-pulse-ring" }, grp);
      el("circle", { cx: sx(pts2[0][0]), cy: sy(pts2[0][1]), r: 5.2, fill: C.vermilion, class: "user-orbit-seed" }, grp);

      hud.innerHTML = `3D orbit: x₀=0.65, Ω_Λ0=0.06, <strong style="color:${C.vermilion}">Ωₕ₀=0.35 → 0</strong><span class="hud-fate" style="color:${C.emerald}">→ L5 (flux dies!)</span>`;
      hud.style.borderLeftColor = C.vermilion;
      hud.classList.add("visible");
    }

    svg.addEventListener("mousemove", (e) => {
      const p = svgPointFromEvent(svg, e);
      if (p.x < pad.l || p.x > W - pad.r || p.y < pad.t || p.y > H - pad.b) {
        hoverProbeG.setAttribute("opacity", "0");
        return;
      }
      const xv = invX(p.x), yv = invY(p.y);
      const [vx, vy] = lambdaRHS(xv, yv);
      const dvx = sx(xv + vx * 0.01) - p.x;
      const dvy = sy(yv + vy * 0.01) - p.y;
      const n = Math.hypot(dvx, dvy);
      if (n > 1e-4) {
        const L = 24;
        const ux = dvx / n, uy = dvy / n;
        const ex = p.x + ux * L, ey = p.y + uy * L;
        probeArrow.setAttribute("x1", p.x.toFixed(1));
        probeArrow.setAttribute("y1", p.y.toFixed(1));
        probeArrow.setAttribute("x2", ex.toFixed(1));
        probeArrow.setAttribute("y2", ey.toFixed(1));
        const wx = -uy * 4.2, wy = ux * 4.2;
        const bx2 = ex - ux * 6.5, by2 = ey - uy * 6.5;
        probeHead.setAttribute("d", `M ${ex.toFixed(1)} ${ey.toFixed(1)} L ${(bx2 + wx).toFixed(1)} ${(by2 + wy).toFixed(1)} L ${(bx2 - wx).toFixed(1)} ${(by2 - wy).toFixed(1)} Z`);
        probeDot.setAttribute("cx", p.x.toFixed(1));
        probeDot.setAttribute("cy", p.y.toFixed(1));
        hoverProbeG.setAttribute("opacity", "0.9");
      }
      const ok = 1 - yv - 2 * xv + (2 / 3) * xv * xv;
      const tag = Math.abs(ok) < 0.04 ? "FLAT" : ok > 0 ? "OPEN" : "CLOSED";
      if (!userOrbitsG.childNodes.length) {
        hud.innerHTML = `x=${xv.toFixed(2)}, Ω_Λ=${yv.toFixed(2)} · Ωₖ=${ok.toFixed(2)} <strong>${tag}</strong> · click to launch`;
        hud.style.borderLeftColor = C.klein;
        hud.classList.add("visible");
      }
    });

    svg.addEventListener("mouseleave", () => {
      hoverProbeG.setAttribute("opacity", "0");
      if (!userOrbitsG.childNodes.length) hud.classList.remove("visible");
    });

    svg.addEventListener("click", (e) => {
      e.stopPropagation();
      const p = svgPointFromEvent(svg, e);
      if (p.x < pad.l || p.x > W - pad.r || p.y < pad.t || p.y > H - pad.b) return;
      orbits.launch(invX(p.x), Math.max(0.01, invY(p.y)));
    });

    window.v5Fig1bAction = function (action) {
      if (action === "clear") {
        orbits.clear();
      } else if (action === "open-l5") {
        orbits.launch(-0.55, 0.34, C.emerald);
      } else if (action === "skim-l4") {
        orbits.launch(0.96, 0.69, C.amber);
      } else if (action === "flux-3d") {
        orbits.launch(X_MINUS + 0.02, 0.06, "flux-3d");
      }
    };
  }

  window.syncFig1bBuild = function (stage) {
    setBuildLayerState("v2-1b-flow", stage >= 1);
    setBuildLayerState("v2-1b-L5", stage >= 2);
    setBuildLayerState("v2-1b-L4", stage >= 3);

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
     3. Fig. 2(a) & 2(b) — SYNCHRONIZED DUAL-PANEL N-SCRUBBER
     ======================================================================== */
  function interpSeries(xs, ys, targetX) {
    if (!xs || !xs.length) return null;
    if (targetX <= xs[0]) return ys[0];
    if (targetX >= xs[xs.length - 1]) return ys[ys.length - 1];
    let lo = 0, hi = xs.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (xs[mid] <= targetX) lo = mid; else hi = mid;
    }
    const t = (targetX - xs[lo]) / Math.max(1e-12, xs[hi] - xs[lo]);
    return ys[lo] + t * (ys[hi] - ys[lo]);
  }

  function renderFig2ab(idA, idB) {
    const data = window.PLOT_DATA && window.PLOT_DATA.fig2ab;
    if (!data) return;

    const contA = document.getElementById(idA);
    const contB = document.getElementById(idB);
    if (!contA || !contB) return;

    const WA = 560, HA = 345, padA = { l: 50, r: 34, t: 12, b: 42 };
    const xlim = [-20, 6], ylimA = [-1.7, 3.35];
    const scA = makeScales(xlim, ylimA, padA, WA, HA);

    const WB = 560, HB = 345, padB = { l: 58, r: 16, t: 12, b: 42 };
    const logYlim = [-12, 0.8];
    const scB = makeLogYScales(xlim, logYlim, padB, WB, HB);

    // --- Panel A ---
    const svgA = el("svg", { viewBox: `0 0 ${WA} ${HA}` }, contA);
    const defsA = el("defs", {}, svgA);
    const clipA = el("clipPath", { id: "v2-clip-2a" }, defsA);
    el("rect", { x: padA.l, y: padA.t, width: WA - padA.l - padA.r, height: HA - padA.t - padA.b }, clipA);
    const plotA = el("g", { "clip-path": "url(#v2-clip-2a)" }, svgA);

    el("rect", { x: padA.l, y: scA.sy(X_PLUS), width: WA - padA.l - padA.r, height: scA.sy(X_MINUS) - scA.sy(X_PLUS), fill: C.shade }, plotA);
    el("line", { x1: padA.l, y1: scA.sy(X_PLUS), x2: WA - padA.r, y2: scA.sy(X_PLUS), stroke: "#C2C7D4", "stroke-dasharray": "4 3" }, plotA);
    el("line", { x1: padA.l, y1: scA.sy(X_MINUS), x2: WA - padA.r, y2: scA.sy(X_MINUS), stroke: "#C2C7D4", "stroke-dasharray": "4 3" }, plotA);
    el("line", { x1: padA.l, y1: scA.sy(0), x2: WA - padA.r, y2: scA.sy(0), stroke: "#DCDFE8" }, plotA);
    txt("inaccessible flat gap  (x₋ < x < x₊)", { x: scA.sx(-7), y: scA.sy(1.5), "text-anchor": "middle", "font-size": 12.5, "font-style": "italic", fill: C.muted }, plotA);

    const curvesA = [
      { id: "upper_3", color: C.violet, lbl: "x₀ = 3", lx: -14.5, ly: 2.86, delay: "" },
      { id: "lower_05", color: C.amber, lbl: "x₀ = 0.5", lx: -17.2, ly: 0.74, delay: "delay-1" },
      { id: "lower_flux", color: C.emerald, lbl: "x₀=0, Ωₕ₀=0.9", lx: -7.5, ly: 0.36, delay: "delay-2" },
      { id: "lower_m15", color: C.klein, lbl: "x₀ = −1.5", lx: -15.5, ly: -1.16, delay: "delay-3" },
    ];
    curvesA.forEach((st, idx) => {
      const c = data[st.id];
      const pts = c.N.map((nv, i) => [nv, c.x[i]]).filter((p) => p[0] <= xlim[1] + 0.5);
      const d = pathFromPts(pts, scA.sx, scA.sy);
      el("path", { d, fill: "none", stroke: st.color, "stroke-width": 2.7, "stroke-linecap": "round", class: `anim-trace ${st.delay}` }, plotA);
      addFlowParticle(d, st.color, 5.2, idx * 0.7, 3.8, plotA, 0.92);
      txt(st.lbl, { x: scA.sx(st.lx), y: scA.sy(st.ly), "font-size": 12.5, "font-weight": 700, fill: st.color }, plotA);
    });

    const scrubLineA = el("line", { y1: padA.t, y2: HA - padA.b, stroke: C.klein, "stroke-width": 1.3, "stroke-dasharray": "4 3", opacity: "0" }, plotA);
    const dotsA = curvesA.map((st) => el("circle", { r: 4.8, fill: st.color, stroke: "#FFFFFF", "stroke-width": 2, opacity: "0" }, plotA));

    txt("V₊", { x: WA - padA.r + 7, y: scA.sy(X_PLUS) + 4, "font-size": 13, "font-weight": 700, fill: C.violet }, svgA);
    txt("V₋", { x: WA - padA.r + 7, y: scA.sy(X_MINUS) + 4, "font-size": 13, "font-weight": 700, fill: C.muted }, svgA);
    txt("GR", { x: WA - padA.r + 7, y: scA.sy(0) + 4, "font-size": 13, "font-weight": 700, fill: C.emerald }, svgA);

    drawOpenAxes(svgA, padA, WA, HA);
    [-20, -15, -10, -5, 0, 5].forEach((nv) => {
      el("line", { x1: scA.sx(nv), y1: HA - padA.b, x2: scA.sx(nv), y2: HA - padA.b + 5, stroke: C.ink }, svgA);
      txt(String(nv), { x: scA.sx(nv), y: HA - padA.b + 19, "text-anchor": "middle", "font-size": 12, fill: C.ink }, svgA);
    });
    [-1, 0, 1, 2, 3].forEach((yv) => {
      el("line", { x1: padA.l - 5, y1: scA.sy(yv), x2: padA.l, y2: scA.sy(yv), stroke: C.ink }, svgA);
      txt(String(yv), { x: padA.l - 9, y: scA.sy(yv) + 4, "text-anchor": "end", "font-size": 12, fill: C.ink }, svgA);
    });
    txt("N = ln a", { x: (padA.l + WA - padA.r) / 2, y: HA - 5, "text-anchor": "middle", "font-size": 13, "font-weight": 600, fill: C.ink }, svgA);
    txt("x = φ̇ / H", { x: 15, y: (padA.t + HA - padA.b) / 2, "text-anchor": "middle", "font-size": 13.5, "font-weight": 600, fill: C.ink, transform: `rotate(-90 15 ${(padA.t + HA - padA.b) / 2})` }, svgA);

    // --- Panel B ---
    const svgB = el("svg", { viewBox: `0 0 ${WB} ${HB}` }, contB);
    const defsB = el("defs", {}, svgB);
    const clipB = el("clipPath", { id: "v2-clip-2b" }, defsB);
    el("rect", { x: padB.l, y: padB.t, width: WB - padB.l - padB.r, height: HB - padB.t - padB.b }, clipB);
    const plotB = el("g", { "clip-path": "url(#v2-clip-2b)" }, svgB);

    [-12, -9, -6, -3, 0].forEach((p) => {
      el("line", { x1: padB.l, y1: scB.sy(Math.pow(10, p)), x2: WB - padB.r, y2: scB.sy(Math.pow(10, p)), stroke: C.grid }, plotB);
    });

    // Take contiguous physical decay curve until first crossing below 1e-12
    // (excludes DOP853 atol=1e-13 floating-point solver floor noise for N > 4!)
    function takeUntilFloor(N_arr, Y_arr, maxN, floor = 1e-12) {
      const out = [];
      let seenSignal = false;
      for (let i = 0; i < N_arr.length; i++) {
        const nv = N_arr[i], yv = Y_arr[i];
        if (nv > maxN) break;
        if (yv > 1e-3) seenSignal = true;
        if (!seenSignal && yv < floor) continue;
        out.push([nv, Math.max(yv, floor * 0.5)]);
        if (seenSignal && yv < floor) break;
      }
      return out;
    }

    const curvesB = [
      { id: "lower_05", color: C.amber },
      { id: "lower_m15", color: C.klein },
      { id: "lower_flux", color: C.emerald },
    ];
    curvesB.forEach((st, idx) => {
      const c = data[st.id];
      const ptsX = takeUntilFloor(c.N, c.absx, xlim[1] + 0.5, 1e-12);
      el("path", { d: pathFromPts(ptsX, scB.sx, scB.sy), fill: "none", stroke: st.color, "stroke-width": 2.4, class: `anim-trace delay-${idx}` }, plotB);
    });

    const cf = data["lower_flux"];
    const ptsH = takeUntilFloor(cf.N, cf.oh, xlim[1] + 0.5, 1e-12);
    const fluxCutN = ptsH.length ? ptsH[ptsH.length - 1][0] : 6;
    const fluxXCutPts = takeUntilFloor(cf.N, cf.absx, xlim[1] + 0.5, 1e-12);
    const fluxXCutN = fluxXCutPts.length ? fluxXCutPts[fluxXCutPts.length - 1][0] : 6;
    const dH = pathFromPts(ptsH, scB.sx, scB.sy);
    el("path", { d: dH, fill: "none", stroke: C.emerald, "stroke-width": 2.4, "stroke-dasharray": "5 3", class: "anim-sweep delay-2" }, plotB);
    addFlowParticle(dH, C.emerald, 4.8, 0.5, 3.4, plotB, 0.9);

    const guide1 = [[-16, Math.exp(-(-16 + 16)) * 0.04], [-6, Math.exp(-(-6 + 16)) * 0.04]];
    const guide2 = [[-18, Math.exp(-2 * (-18 + 18)) * 0.05], [-9, Math.exp(-2 * (-9 + 18)) * 0.05]];
    el("path", { d: pathFromPts(guide1, scB.sx, scB.sy), fill: "none", stroke: C.ink, "stroke-width": 1.7, "stroke-dasharray": "6 4" }, plotB);
    el("path", { d: pathFromPts(guide2, scB.sx, scB.sy), fill: "none", stroke: C.vermilion, "stroke-width": 1.7, "stroke-dasharray": "6 4" }, plotB);

    txt("|x| ∝ e⁻ᴺ", { x: scB.sx(-8.2), y: scB.sy(1.8e-5), "font-size": 12.5, "font-weight": 700, fill: C.ink, stroke: "#FFFFFF", "stroke-width": 4, "paint-order": "stroke" }, plotB);
    txt("Ωₕ ∝ e⁻²ᴺ", { x: scB.sx(-17.8), y: scB.sy(1.2e-8), "font-size": 12.5, "font-weight": 700, fill: C.vermilion, stroke: "#FFFFFF", "stroke-width": 4, "paint-order": "stroke" }, plotB);

    const scrubLineB = el("line", { y1: padB.t, y2: HB - padB.b, stroke: C.klein, "stroke-width": 1.3, "stroke-dasharray": "4 3", opacity: "0" }, plotB);
    const dotBx = el("circle", { r: 4.8, fill: C.emerald, stroke: "#FFFFFF", "stroke-width": 2, opacity: "0" }, plotB);
    const dotBh = el("circle", { r: 4.6, fill: "#FFFFFF", stroke: C.emerald, "stroke-width": 2.4, opacity: "0" }, plotB);

    drawOpenAxes(svgB, padB, WB, HB);
    [-20, -15, -10, -5, 0, 5].forEach((nv) => {
      el("line", { x1: scB.sx(nv), y1: HB - padB.b, x2: scB.sx(nv), y2: HB - padB.b + 5, stroke: C.ink }, svgB);
      txt(String(nv), { x: scB.sx(nv), y: HB - padB.b + 19, "text-anchor": "middle", "font-size": 12, fill: C.ink }, svgB);
    });
    [-12, -9, -6, -3, 0].forEach((p) => {
      const py = scB.sy(Math.pow(10, p));
      el("line", { x1: padB.l - 5, y1: py, x2: padB.l, y2: py, stroke: C.ink }, svgB);
      txt(`10${p === 0 ? "⁰" : p === -3 ? "⁻³" : p === -6 ? "⁻⁶" : p === -9 ? "⁻⁹" : "⁻¹²"}`, { x: padB.l - 9, y: py + 4, "text-anchor": "end", "font-size": 12, fill: C.ink }, svgB);
    });
    txt("N = ln a", { x: (padB.l + WB - padB.r) / 2, y: HB - 5, "text-anchor": "middle", "font-size": 13, "font-weight": 600, fill: C.ink }, svgB);
    txt("|x|, Ωₕ", { x: 15, y: (padB.t + HB - padB.b) / 2, "text-anchor": "middle", "font-size": 13.5, "font-weight": 600, fill: C.ink, transform: `rotate(-90 15 ${(padB.t + HB - padB.b) / 2})` }, svgB);

    // Synced hover HUDs across both panels
    const hudA = ensureHud(contA);
    const hudB = ensureHud(contB);

    function syncScrub(Nval) {
      const xA = scA.sx(Nval), xB = scB.sx(Nval);
      scrubLineA.setAttribute("x1", xA.toFixed(1));
      scrubLineA.setAttribute("x2", xA.toFixed(1));
      scrubLineA.setAttribute("opacity", "0.85");
      scrubLineB.setAttribute("x1", xB.toFixed(1));
      scrubLineB.setAttribute("x2", xB.toFixed(1));
      scrubLineB.setAttribute("opacity", "0.85");

      const valsA = curvesA.map((st, idx) => {
        const v = interpSeries(data[st.id].N, data[st.id].x, Nval);
        dotsA[idx].setAttribute("cx", xA.toFixed(1));
        dotsA[idx].setAttribute("cy", scA.sy(v).toFixed(1));
        dotsA[idx].setAttribute("opacity", "1");
        return v;
      });
      hudA.innerHTML = `N=${Nval.toFixed(1)} · <span style="color:${C.violet}">up:${valsA[0].toFixed(2)}</span> · <span style="color:${C.emerald}">flux:${valsA[2].toFixed(3)}</span>`;
      hudA.classList.add("visible");

      const vx = Nval <= fluxXCutN ? interpSeries(cf.N, cf.absx, Nval) : 0;
      const vh = Nval <= fluxCutN ? interpSeries(cf.N, cf.oh, Nval) : 0;
      if (vx >= 1e-12) {
        dotBx.setAttribute("cx", xB.toFixed(1));
        dotBx.setAttribute("cy", scB.sy(vx).toFixed(1));
        dotBx.setAttribute("opacity", "1");
      } else dotBx.setAttribute("opacity", "0");
      if (vh >= 1e-12) {
        dotBh.setAttribute("cx", xB.toFixed(1));
        dotBh.setAttribute("cy", scB.sy(vh).toFixed(1));
        dotBh.setAttribute("opacity", "1");
      } else dotBh.setAttribute("opacity", "0");
      const vxTxt = vx >= 1e-12 ? vx.toExponential(1) : "<1e-12";
      const vhTxt = vh >= 1e-12 ? vh.toExponential(1) : "<1e-12";
      hudB.innerHTML = `N=${Nval.toFixed(1)} · |x|=${vxTxt} · Ωₕ=${vhTxt}`;
      hudB.style.borderLeftColor = C.emerald;
      hudB.classList.add("visible");
    }

    function hideScrub() {
      scrubLineA.setAttribute("opacity", "0");
      scrubLineB.setAttribute("opacity", "0");
      dotsA.forEach((d) => d.setAttribute("opacity", "0"));
      dotBx.setAttribute("opacity", "0");
      dotBh.setAttribute("opacity", "0");
      hudA.classList.remove("visible");
      hudB.classList.remove("visible");
    }

    svgA.addEventListener("mousemove", (e) => {
      const p = svgPointFromEvent(svgA, e);
      if (p.x < padA.l || p.x > WA - padA.r) { hideScrub(); return; }
      syncScrub(Math.max(xlim[0], Math.min(xlim[1], scA.invX(p.x))));
    });
    svgB.addEventListener("mousemove", (e) => {
      const p = svgPointFromEvent(svgB, e);
      if (p.x < padB.l || p.x > WB - padB.r) { hideScrub(); return; }
      syncScrub(Math.max(xlim[0], Math.min(xlim[1], scB.invX(p.x))));
    });
    svgA.addEventListener("mouseleave", hideScrub);
    svgB.addEventListener("mouseleave", hideScrub);
  }

  /* ========================================================================
     4. Fig. 2(c) — DUST FRACTIONS IN BOTH FRAMES
     ======================================================================== */
  function grFractionsJS(Neff) {
    const lr = Math.log(1e-4) - 4 * Neff;
    const lm = Math.log(0.3) - 3 * Neff;
    const ll = Math.log(0.6999);
    const m = Math.max(lr, lm, ll);
    const er = Math.exp(lr - m), em = Math.exp(lm - m), el = Math.exp(ll - m);
    const tot = er + em + el;
    return [er / tot, em / tot, el / tot];
  }

  function solveExactMatterCurve(lnInvD) {
    // Equations (34)-(38) for Omega_h0 = 0.3, x0 = xe - exp(-lnInvD)
    const [fr0, fm0, fl0] = grFractionsJS(-20.0);
    const oh0 = 0.3;
    const xe = (3 - Math.sqrt(3 + 6 * oh0)) / 2;
    const d = Math.exp(-lnInvD);
    const x0 = xe - d;
    // Evaluate before rounding x0 near the edge. The slider spans 1 ≤ ln(1/d) ≤ 65.
    const B0 = d * (2 - (4 * xe) / 3 + (2 * d) / 3);
    const S0 = (x0 * x0) / 3 + oh0;
    const c = Math.sqrt(3 * S0);
    const bound = (Math.sqrt(B0) * fm0) / (2 * Math.sqrt(S0 * fl0));

    function D_of_s(s) {
      return S0 + B0 * (fr0 * Math.exp(2 * s) + fm0 * Math.exp(3 * s) + fl0 * Math.exp(6 * s));
    }

    // The derivative of Eq. (37) has a single zero for these initial data.
    // Locate it independently of the display grid, keeping the tiny B0 intact.
    let low = 0, high = 28;
    for (let j = 0; j < 52; j++) {
      const mid = (low + high) / 2;
      if (3 * fl0 * Math.exp(6 * mid) > fr0 * Math.exp(2 * mid) + 3 * S0 / B0) high = mid;
      else low = mid;
    }
    const peakS = (low + high) / 2;
    const dustEF = (s) => B0 * fm0 * Math.exp(3 * s) / D_of_s(s);

    // Only the string-frame comparison needs the dilaton quadrature (36).
    const result = { s: [], om_ef: [], om_sf: [], peakS, peakEF: dustEF(peakS), bound };
    const du = (s) => 1 / Math.sqrt(D_of_s(s));
    const phase = Math.atanh(x0 / c);
    let u = 0;
    const steps = 560;
    const ds = 28 / steps;
    for (let i = 0; i <= steps; i++) {
      const s = i * ds;
      if (s >= 6) {
        const dphiDs = c * Math.tanh(2 * c * u + phase) * du(s);
        const ef = dustEF(s);
        result.s.push(s);
        result.om_ef.push(ef);
        result.om_sf.push(ef / (1 + dphiDs) ** 2);
      }
      u += ds / 6 * (du(s) + 4 * du(s + ds / 2) + du(s + ds));
    }
    return result;
  }

  function renderFig2c(id) {
    const container = document.getElementById(id);
    const data = window.PLOT_DATA && window.PLOT_DATA.fig2c;
    if (!container || !data) return;

    const W = 680, H = 468;
    const pad = { l: 62, r: 16, t: 14, b: 46 };
    const xlim = [6, 28], logYlim = [-5, 0.35];
    const { sx, sy, invX } = makeLogYScales(xlim, logYlim, pad, W, H);
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}` }, container);
    const defs = el("defs", {}, svg);
    const clip = el("clipPath", { id: "v2-clip-2c" }, defs);
    el("rect", { x: pad.l, y: pad.t, width: W - pad.l - pad.r, height: H - pad.t - pad.b }, clip);
    const plotG = el("g", { "clip-path": "url(#v2-clip-2c)" }, svg);

    [-5, -4, -3, -2, -1, 0].forEach((p) => {
      el("line", { x1: pad.l, y1: sy(Math.pow(10, p)), x2: W - pad.r, y2: sy(Math.pow(10, p)), stroke: C.grid }, plotG);
    });

    const boundLine = el("line", { x1: pad.l, x2: W - pad.r, stroke: C.muted,
      "stroke-width": 1.6, "stroke-dasharray": "5 5" }, plotG);
    const boundLabel = txt("", { x: sx(6.4), "font-size": 12, "font-weight": 600,
      fill: C.muted, stroke: "white", "stroke-width": 4, "paint-order": "stroke" }, plotG);

    const hz = data.x0_zero;
    const dZ = pathFromPts(hz.s.map((sv, i) => [sv, hz.om_ef[i]]).filter((p) => p[1] >= 1e-5), sx, sy);
    el("path", { d: dZ, fill: "none", stroke: C.klein, "stroke-width": 3.2, "stroke-linecap": "round", class: "anim-trace" }, plotG);
    addFlowParticle(dZ, C.klein, 5.4, 0.2, 4.4, plotG, 0.92);

    // Both displayed curves and the hover readout use the same selected history.
    let selected = data.near_edge;
    const sfCurve = el("path", { fill: "none", stroke: C.vermilion, "stroke-width": 2.6,
      "stroke-dasharray": "9 4 2 4" }, plotG);
    const efCurve = el("path", { fill: "none", stroke: C.amber, "stroke-width": 3.0 }, plotG);
    const half = el("g", { visibility: "hidden" }, plotG);
    el("line", { x1: pad.l, x2: W - pad.r, y1: sy(0.5), y2: sy(0.5),
      stroke: C.ink, opacity: 0.5, "stroke-width": 1, "stroke-dasharray": "3 4" }, half);
    txt("50%", { x: W - pad.r - 3, y: sy(0.5) - 5, "text-anchor": "end",
      "font-size": 12, "font-weight": 700, fill: C.ink, stroke: "white", "stroke-width": 4,
      "paint-order": "stroke" }, half);
    const peakDot = el("circle", { r: 5.2, stroke: "white", "stroke-width": 1.8 }, plotG);

    let dotIdx = 0;
    for (let i = 0; i < hz.s.length; i += 24) {
      const sv = hz.s[i], fv = hz.fm[i];
      if (fv >= 1.2e-5 && sv >= 6.5 && sv <= 25.5) {
        const cNode = el("circle", { cx: sx(sv), cy: sy(fv), r: 4.6, fill: "#FFFFFF", stroke: C.ink, "stroke-width": 1.8, class: "pop-dot" }, plotG);
        cNode.style.transitionDelay = `${0.12 + dotIdx * 0.055}s`;
        dotIdx++;
      }
    }

    const labels = el("g", { "font-size": 13, "font-weight": 600, stroke: "white",
      "stroke-width": 4, "paint-order": "stroke" }, plotG);
    txt("x₀ = 0  ·  Einstein peak 99.47%", { x: sx(12.7), y: sy(0.25), fill: C.klein }, labels);
    txt("d = e⁻⁶⁰", { x: sx(10.8), y: sy(3.6e-4), fill: C.ink }, labels);
    txt("Einstein peak 0.165%", { x: sx(10.8), y: sy(1.65e-4), fill: C.amber }, labels);
    txt("String peak 0.0422%", { x: sx(10.8), y: sy(7.8e-5), fill: C.vermilion }, labels);

    // Scrubber line
    const scrubLine = el("line", { y1: pad.t, y2: H - pad.b, stroke: C.ink, "stroke-width": 1.2, "stroke-dasharray": "3 3", opacity: "0" }, plotG);
    const scrubDotZ = el("circle", { r: 4.8, fill: C.klein, stroke: "#FFFFFF", "stroke-width": 2, opacity: "0" }, plotG);
    const scrubDotE = el("circle", { r: 4.8, fill: C.vermilion, stroke: "#FFFFFF", "stroke-width": 2, opacity: "0" }, plotG);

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
    txt("fₘ , Ωₘᴱ , Ωₘ", { x: 16, y: (pad.t + H - pad.b) / 2, "text-anchor": "middle", "font-size": 15, "font-weight": 600, fill: C.ink, transform: `rotate(-90 16 ${(pad.t + H - pad.b) / 2})` }, svg);

    // Bind live ln(1/d) slider
    const slider = document.getElementById("v5-edge-slider");
    const valEl = document.getElementById("v5-edge-val");
    const peakEl = document.getElementById("v5-edge-peak");
    const efKey = document.getElementById("v5-ef-key");
    function updateEdgeCurve(L) {
      const live = L > 0;
      selected = live ? solveExactMatterCurve(L) : data.near_edge;
      const above = live && selected.peakEF > 0.5;
      const col = !live ? C.amber : above ? C.emerald : C.violet;
      const draw = (values) => pathFromPts(selected.s.map((s, i) => [s, values[i]]), sx, sy);
      sfCurve.setAttribute("d", draw(selected.om_sf));
      efCurve.setAttribute("d", draw(selected.om_ef));
      efCurve.setAttribute("stroke", col);
      efKey.style.color = col;
      labels.setAttribute("opacity", live ? "0" : "1");
      half.setAttribute("visibility", live ? "visible" : "hidden");
      peakDot.setAttribute("opacity", live ? "1" : "0");
      if (live) {
        peakDot.setAttribute("cx", sx(selected.peakS));
        peakDot.setAttribute("cy", sy(selected.peakEF));
        peakDot.setAttribute("fill", col);
      }
      const bound = live ? selected.bound : data.bound_edge;
      const yb = sy(bound);
      const showBound = bound <= 1.4 && bound >= 1e-5;
      boundLine.setAttribute("opacity", showBound ? "0.8" : "0");
      boundLine.setAttribute("y1", yb);
      boundLine.setAttribute("y2", yb);
      boundLabel.setAttribute("y", yb - 7);
      boundLabel.textContent = showBound ? "Eq. (38) bound  " + bound.toPrecision(4) : "";

      valEl.textContent = "ln(1/d) = " + (live ? L : "off");
      const decimals = !live || selected.peakEF >= 0.1 ? 1 : selected.peakEF >= 0.01 ? 2 : 3;
      const pct = live ? (100 * selected.peakEF).toFixed(decimals) : "";
      peakEl.textContent = live
        ? "Peak Ωₘᴱ " + pct + "% · " + (above ? "matter era" : "below 50%")
        : "Drag to vary the initial state";
      peakEl.style.color = live ? col : C.muted;
      slider.setAttribute("aria-valuetext", valEl.textContent + ", " + peakEl.textContent);
      scrubDotE.setAttribute("fill", col);
      scrubLine.setAttribute("opacity", "0");
      scrubDotZ.setAttribute("opacity", "0");
      scrubDotE.setAttribute("opacity", "0");
      hud.classList.remove("visible");
    }

    const hud = ensureHud(container);
    if (slider) {
      updateEdgeCurve(Number(slider.value));
      slider.addEventListener("input", (e) => {
        e.stopPropagation();
        updateEdgeCurve(parseFloat(slider.value));
      });
      slider.addEventListener("click", (e) => e.stopPropagation());
      slider.addEventListener("touchstart", (e) => e.stopPropagation(), { passive: true });
      slider.addEventListener("touchmove", (e) => e.stopPropagation(), { passive: true });
    }

    // Hover scrubber on s
    svg.addEventListener("mousemove", (e) => {
      const p = svgPointFromEvent(svg, e);
      if (p.x < pad.l || p.x > W - pad.r) {
        scrubLine.setAttribute("opacity", "0");
        scrubDotZ.setAttribute("opacity", "0");
        scrubDotE.setAttribute("opacity", "0");
        hud.classList.remove("visible");
        return;
      }
      const sv = Math.max(xlim[0], Math.min(xlim[1], invX(p.x)));
      const xp = sx(sv);
      scrubLine.setAttribute("x1", xp.toFixed(1));
      scrubLine.setAttribute("x2", xp.toFixed(1));
      scrubLine.setAttribute("opacity", "0.75");

      const vz = interpSeries(hz.s, hz.om_ef, sv);
      const ve = interpSeries(selected.s, selected.om_ef, sv);
      const vs = interpSeries(selected.s, selected.om_sf, sv);
      const vf = interpSeries(hz.s, hz.fm, sv);
      if (vz >= 1e-5) {
        scrubDotZ.setAttribute("cx", xp.toFixed(1));
        scrubDotZ.setAttribute("cy", sy(vz).toFixed(1));
        scrubDotZ.setAttribute("opacity", "1");
      } else scrubDotZ.setAttribute("opacity", "0");
      if (ve >= 1e-5) {
        scrubDotE.setAttribute("cx", xp.toFixed(1));
        scrubDotE.setAttribute("cy", sy(ve).toFixed(1));
        scrubDotE.setAttribute("opacity", "1");
      } else scrubDotE.setAttribute("opacity", "0");

      const display = (v) => v >= 0.01 ? v.toFixed(3) : v.toExponential(2);
      hud.textContent = "s=" + sv.toFixed(1) + " · fₘ=" + display(vf)
        + " · x₀=0 (E) " + display(vz) + " · Ωₘᴱ=" + display(ve) + " · Ωₘ=" + display(vs);
      hud.classList.add("visible");
    });

    svg.addEventListener("mouseleave", () => {
      scrubLine.setAttribute("opacity", "0");
      scrubDotZ.setAttribute("opacity", "0");
      scrubDotE.setAttribute("opacity", "0");
      hud.classList.remove("visible");
    });
  }

  /* ========================================================================
     5. Fig. 2(d) — HERO COUPLING GROWTH + LIVE x₀-SCRUBBER
     ======================================================================== */
  function renderFig2d(id) {
    const container = document.getElementById(id);
    const data = window.PLOT_DATA && window.PLOT_DATA.fig2d;
    if (!container || !data) return;

    const W = 680, H = 495;
    const pad = { l: 58, r: 66, t: 14, b: 48 };
    const xlim = [-4.1, 0.85], ylim = [-1.15, 5.15];
    const { sx, sy, invX } = makeScales(xlim, ylim, pad, W, H);
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}` }, container);
    const defs = el("defs", {}, svg);
    const clip = el("clipPath", { id: "v2-clip-2d" }, defs);
    el("rect", { x: pad.l, y: pad.t, width: W - pad.l - pad.r, height: H - pad.t - pad.b }, clip);
    const plotG = el("g", { "clip-path": "url(#v2-clip-2d)" }, svg);

    [-1, 0, 1, 2, 3, 4, 5].forEach((yv) => {
      el("line", { x1: pad.l, y1: sy(yv), x2: W - pad.r, y2: sy(yv), stroke: yv === 0 ? "#C5C9D4" : C.grid }, plotG);
    });

    const curveSpecs = [
      { key: "0.0", color: C.ink, dash: "", width: 2.7 },
      { key: "0.3", color: C.klein, dash: "8 4", width: 2.4 },
      { key: "0.6", color: C.vermilion, dash: "9 4 2 4", width: 2.4 },
      { key: "0.9", color: C.emerald, dash: "3 3", width: 2.5 },
    ];
    curveSpecs.forEach((m, idx) => {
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

    // Live scrubber elements
    const scrubLine = el("line", { y1: pad.t, y2: H - pad.b, stroke: C.klein, "stroke-width": 1.3, "stroke-dasharray": "4 3", opacity: "0" }, plotG);
    const scrubDots = curveSpecs.map((m) => el("circle", { r: 4.5, fill: m.color, stroke: "#FFFFFF", "stroke-width": 2, opacity: "0" }, plotG));

    // Inset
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

    txt("h = 0   ·   dΔφ∞ / d ln(1/d)", { x: ix + iW / 2 + 8, y: iy + 15, "text-anchor": "middle", "font-size": 11.5, "font-weight": 700, fill: C.ink }, svg);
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

    const hud = ensureHud(container);
    hud.style.top = "auto";
    hud.style.bottom = "54px";
    hud.style.right = "74px";

    svg.addEventListener("mousemove", (e) => {
      const p = svgPointFromEvent(svg, e);
      if (p.x < pad.l || p.x > W - pad.r || p.y < pad.t || p.y > H - pad.b) {
        scrubLine.setAttribute("opacity", "0");
        scrubDots.forEach((d) => d.setAttribute("opacity", "0"));
        hud.classList.remove("visible");
        return;
      }
      const x0v = invX(p.x);
      scrubLine.setAttribute("x1", p.x.toFixed(1));
      scrubLine.setAttribute("x2", p.x.toFixed(1));
      scrubLine.setAttribute("opacity", "0.75");

      const parts = [];
      curveSpecs.forEach((m, idx) => {
        const c = data.curves[m.key];
        if (x0v <= c.x0[c.x0.length - 1] && x0v >= c.x0[0]) {
          const dp = interpSeries(c.x0, c.dphi, x0v);
          scrubDots[idx].setAttribute("cx", p.x.toFixed(1));
          scrubDots[idx].setAttribute("cy", sy(dp).toFixed(1));
          scrubDots[idx].setAttribute("opacity", "1");
          if (idx === 0 || idx === 1 || idx === 3) {
            parts.push(`<span style="color:${m.color}">Ωₕ=${m.key}: ${Math.exp(dp).toFixed(1)}×</span>`);
          }
        } else {
          scrubDots[idx].setAttribute("opacity", "0");
        }
      });
      if (parts.length) {
        hud.innerHTML = `x₀=${x0v.toFixed(2)} · gₛ/gₛ,₀: ${parts.join(" · ")}`;
        hud.classList.add("visible");
      } else {
        hud.classList.remove("visible");
      }
    });

    svg.addEventListener("mouseleave", () => {
      scrubLine.setAttribute("opacity", "0");
      scrubDots.forEach((d) => d.setAttribute("opacity", "0"));
      hud.classList.remove("visible");
    });
  }

  /* ========================================================================
     6. SLIDE 5 — INTERACTIVE (w, lambda) CRITICAL LINE + LIVE phi(t) RESPONSE
     ======================================================================== */
  function renderCriticalLineChart(id) {
    const container = document.getElementById(id);
    if (!container) return;
    container.classList.add("is-clickable-plane");
    const W = 680, H = 468;
    const pad = { l: 58, r: 22, t: 18, b: 48 };
    const xlim = [-1.25, 1.35], ylim = [-0.55, 4.65];
    const { sx, sy, invX, invY } = makeScales(xlim, ylim, pad, W, H);
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}` }, container);
    const defs = el("defs", {}, svg);
    const clip = el("clipPath", { id: "v3-clip-crit" }, defs);
    el("rect", { x: pad.l, y: pad.t, width: W - pad.l - pad.r, height: H - pad.t - pad.b }, clip);
    const plotG = el("g", { "clip-path": "url(#v3-clip-crit)" }, svg);

    [-1, -0.5, 0, 0.5, 1].forEach((wv) => {
      el("line", { x1: sx(wv), y1: pad.t, x2: sx(wv), y2: H - pad.b, stroke: C.grid, "stroke-width": 1 }, plotG);
    });
    [0, 1, 2, 3, 4].forEach((lv) => {
      el("line", { x1: pad.l, y1: sy(lv), x2: W - pad.r, y2: sy(lv), stroke: C.grid, "stroke-width": 1 }, plotG);
    });

    el("line", { x1: pad.l, y1: sy(0), x2: W - pad.r, y2: sy(0), stroke: "#8C93A3", "stroke-width": 1.4, "stroke-dasharray": "6 4" }, plotG);
    txt("λ = 0  (bare ρᵢ independent of φ)", { x: sx(0.48), y: sy(-0.32), "font-size": 11.5, "font-style": "italic", fill: C.muted }, plotG);

    el("line", { x1: pad.l, y1: sy(2), x2: W - pad.r, y2: sy(2), stroke: "#8C93A3", "stroke-width": 1.4, "stroke-dasharray": "6 4" }, plotG);
    txt("λ = 2  (ρᵢ e²ᵠ independent of φ)", { x: sx(-0.18), y: sy(2.14), "font-size": 11.5, "font-style": "italic", fill: C.muted }, plotG);

    const p1 = [-1.2, 4.6], p2 = [0.517, -0.55];
    const critD = `M ${sx(p1[0]).toFixed(1)} ${sy(p1[1]).toFixed(1)} L ${sx(p2[0]).toFixed(1)} ${sy(p2[1]).toFixed(1)}`;
    el("path", { d: critD, fill: "none", stroke: "rgba(26, 71, 200, 0.11)", "stroke-width": 20, "stroke-linecap": "round" }, plotG);
    el("path", { d: critD, fill: "none", stroke: C.klein, "stroke-width": 3.4, "stroke-linecap": "round", class: "anim-trace" }, plotG);
    addFlowParticle(critD, C.klein, 4.6, 0.2, 4.2, plotG, 0.85);

    txt("GR critical line:  λ = 1 − 3w", {
      x: sx(-0.52), y: sy(2.85), "font-size": 13.5, "font-weight": 700, fill: C.klein,
      stroke: "#FFFFFF", "stroke-width": 4.2, "paint-order": "stroke"
    }, plotG);

    // Stage 1: source points
    const ptsLayer = el("g", { id: "v3-crit-pts", class: "v3-stage" }, plotG);
    el("line", { x1: sx(0), y1: sy(1), x2: sx(0), y2: sy(0.08), stroke: C.muted, "stroke-width": 1.3, "stroke-dasharray": "4 3" }, ptsLayer);
    el("line", { x1: sx(-1), y1: sy(4), x2: sx(-1), y2: sy(2.1), stroke: C.vermilion, "stroke-width": 1.5, "stroke-dasharray": "4 3" }, ptsLayer);
    txt("≠ O(D,D) CC", { x: sx(-0.94), y: sy(3.05), "font-size": 11.5, "font-weight": 700, fill: C.vermilion, stroke: "#FFFFFF", "stroke-width": 3.5, "paint-order": "stroke" }, ptsLayer);

    [
      { w: 0, l: 0, color: C.muted, lbl: "point-particle dust (0,0)", dx: -10, dy: 20, anchor: "end" },
      { w: -1, l: 2, color: C.vermilion, lbl: "O(D,D) CC (−1, 2)", dx: 12, dy: 4, anchor: "start" },
      { w: 1, l: 2, color: C.vermilion, lbl: "H-flux (1, 2) [sources φ̈]", dx: 0, dy: -16, anchor: "middle" },
    ].forEach((pt) => {
      el("circle", { cx: sx(pt.w), cy: sy(pt.l), r: 6.2, fill: "#FFFFFF", stroke: pt.color, "stroke-width": 2.4 }, ptsLayer);
      txt(pt.lbl, { x: sx(pt.w) + pt.dx, y: sy(pt.l) + pt.dy, "text-anchor": pt.anchor, "font-size": 12, "font-weight": 600, fill: pt.color, stroke: "#FFFFFF", "stroke-width": 3.8, "paint-order": "stroke" }, ptsLayer);
    });

    [
      { w: 1 / 3, l: 0, color: C.emerald, lbl: "Radiation r  (1/3, 0)", dx: 13, dy: 4, anchor: "start" },
      { w: 0, l: 1, color: C.klein, lbl: "Dust m  (0, 1)", dx: 14, dy: 4, anchor: "start" },
      { w: -1, l: 4, color: C.klein, lbl: "Vacuum Λ  (−1, 4)", dx: 14, dy: 4, anchor: "start" },
    ].forEach((pt) => {
      el("circle", { cx: sx(pt.w), cy: sy(pt.l), r: 14, fill: pt.color, opacity: "0.14" }, ptsLayer);
      el("circle", { cx: sx(pt.w), cy: sy(pt.l), r: 7.2, fill: pt.color, stroke: "#FFFFFF", "stroke-width": 2.2 }, ptsLayer);
      txt(pt.lbl, { x: sx(pt.w) + pt.dx, y: sy(pt.l) + pt.dy, "text-anchor": pt.anchor, "font-size": 13, "font-weight": 700, fill: pt.color, stroke: "#FFFFFF", "stroke-width": 4.2, "paint-order": "stroke" }, ptsLayer);
    });

    // Interactive User Probe on (w, lambda) plane
    const probeG = el("g", { opacity: "0", style: "pointer-events:none;" }, plotG);
    const probeDrop = el("line", { stroke: C.vermilion, "stroke-width": 1.6, "stroke-dasharray": "4 3" }, probeG);
    const probeHalo = el("circle", { r: 15, fill: C.emerald, opacity: "0.18", class: "flux-pulse-ring" }, probeG);
    const probeCore = el("circle", { r: 6.5, fill: C.emerald, stroke: "#FFFFFF", "stroke-width": 2.2 }, probeG);

    // Stage 2: Live Interactive phi(t) Response Inset
    const insetLayer = el("g", { id: "v3-crit-inset", class: "v3-stage" }, svg);
    const ix = sx(0.24), iy = pad.t + 14, iW = 248, iH = 152;
    el("rect", { x: ix, y: iy, width: iW, height: iH, rx: 5, fill: "#FAFBFD", stroke: "#C4C9D6", "stroke-width": 1.2 }, insetLayer);
    const insetTitle = txt("Initial response · schematic", { x: ix + iW / 2, y: iy + 20, "text-anchor": "middle", "font-size": 11.5, "font-weight": 700, fill: C.ink }, insetLayer);

    const axL = ix + 24, axR = ix + iW - 18, axB = iy + iH - 24, axT = iy + 36;
    el("line", { x1: axL, y1: axT, x2: axL, y2: axB, stroke: C.ink, "stroke-width": 1 }, insetLayer);
    el("line", { x1: axL, y1: axB, x2: axR, y2: axB, stroke: C.ink, "stroke-width": 1 }, insetLayer);
    txt("t", { x: axR + 6, y: axB + 4, "font-size": 10.5, "font-weight": 600, fill: C.ink }, insetLayer);
    txt("φ", { x: axL - 10, y: axT + 6, "font-size": 11, "font-weight": 600, fill: C.ink }, insetLayer);

    const yFlat = (axT + axB) / 2 + 4;
    const flatPhiD = `M ${axL + 6} ${yFlat} L ${axR - 6} ${yFlat}`;
    el("path", { d: flatPhiD, fill: "none", stroke: C.emerald, "stroke-width": 2.6 }, insetLayer);
    addFlowParticle(flatPhiD, C.emerald, 3.2, 0, 4.0, insetLayer, 0.95);
    const defaultLbl1 = txt("on line, initially at rest", { x: axL + 10, y: yFlat + 17, "font-size": 10.5, "font-weight": 700, fill: C.emerald }, insetLayer);

    const rollPhiD = `M ${axL + 6} ${yFlat} Q ${(axL + axR) / 2} ${yFlat - 6} ${axR - 6} ${axT + 10}`;
    const livePhiCurve = el("path", { d: rollPhiD, fill: "none", stroke: C.vermilion, "stroke-width": 2.4, "stroke-dasharray": "5 3" }, insetLayer);
    const defaultLbl2 = txt("off line, nonzero source", { x: axL + 10, y: axT + 14, "font-size": 10.5, "font-weight": 700, fill: C.vermilion }, insetLayer);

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

    // Live interactive (w, lambda) probe updater
    function setCritProbe(w, lam, labelOverride = null) {
      const lamGR = 1 - 3 * w;
      let delta = lam - lamGR;
      // Magnetic snap to the critical line if very close and not a preset
      if (!labelOverride && Math.abs(delta) < 0.14) {
        lam = lamGR;
        delta = 0;
      }
      const onLine = Math.abs(delta) < 0.02;
      const col = onLine ? C.emerald : C.vermilion;

      probeG.setAttribute("opacity", "1");
      probeCore.setAttribute("cx", sx(w).toFixed(1));
      probeCore.setAttribute("cy", sy(lam).toFixed(1));
      probeCore.setAttribute("fill", col);
      probeHalo.setAttribute("cx", sx(w).toFixed(1));
      probeHalo.setAttribute("cy", sy(lam).toFixed(1));
      probeHalo.setAttribute("fill", col);

      if (!onLine && lamGR >= ylim[0] && lamGR <= ylim[1]) {
        probeDrop.setAttribute("x1", sx(w).toFixed(1));
        probeDrop.setAttribute("y1", sy(lam).toFixed(1));
        probeDrop.setAttribute("x2", sx(w).toFixed(1));
        probeDrop.setAttribute("y2", sy(lamGR).toFixed(1));
        probeDrop.setAttribute("opacity", "0.75");
      } else {
        probeDrop.setAttribute("opacity", "0");
      }

      // Ensure inset is visible when user interacts!
      insetLayer.classList.add("is-on");

      // Update live phi(t) curve curvature proportionally to delta!
      const clamped = Math.max(-3.0, Math.min(3.0, delta));
      const endY = yFlat - clamped * 12.5;
      const midY = yFlat - clamped * 2.8;
      livePhiCurve.setAttribute("d", `M ${axL + 6} ${yFlat.toFixed(1)} Q ${((axL + axR) / 2).toFixed(1)} ${midY.toFixed(1)} ${axR - 6} ${Math.max(axT + 5, Math.min(axB - 5, endY)).toFixed(1)}`);
      livePhiCurve.setAttribute("stroke", col);
      livePhiCurve.setAttribute("stroke-dasharray", onLine ? "" : "5 3");
      livePhiCurve.setAttribute("stroke-width", onLine ? "3.2" : "2.8");

      insetTitle.textContent = labelOverride
        ? `${labelOverride}: (w=${w.toFixed(2)}, λ=${lam.toFixed(1)})`
        : `Test fluid: (w=${w.toFixed(2)}, λ=${lam.toFixed(2)})`;
      defaultLbl2.textContent = onLine
        ? "Δ = 0 → no fluid source"
        : `Δ = ${delta > 0 ? "+" : ""}${delta.toFixed(2)} → φ̈ sourced!`;
      defaultLbl2.setAttribute("fill", col);
      defaultLbl1.textContent = "h = 0, initially at rest · sketch";
    }

    let dragging = false;
    function startDrag(e) {
      e.stopPropagation();
      const p = svgPointFromEvent(svg, e);
      if (p.x < pad.l || p.x > W - pad.r || p.y < pad.t || p.y > H - pad.b) return;
      dragging = true;
      setCritProbe(invX(p.x), invY(p.y));
    }
    function moveDrag(e) {
      if (!dragging) return;
      e.stopPropagation();
      if (e.cancelable) e.preventDefault();
      const p = svgPointFromEvent(svg, e);
      const w = Math.max(xlim[0] + 0.05, Math.min(xlim[1] - 0.05, invX(p.x)));
      const lam = Math.max(ylim[0] + 0.05, Math.min(ylim[1] - 0.05, invY(p.y)));
      setCritProbe(w, lam);
    }
    svg.addEventListener("mousedown", startDrag);
    svg.addEventListener("mousemove", moveDrag);
    svg.addEventListener("touchstart", startDrag, { passive: true });
    svg.addEventListener("touchmove", moveDrag, { passive: false });
    window.addEventListener("mouseup", () => { dragging = false; });
    window.addEventListener("touchend", () => { dragging = false; });
    svg.addEventListener("click", (e) => e.stopPropagation());

    window.v5CritPreset = function (key) {
      if (key === "rad") setCritProbe(1 / 3, 0, "Radiation");
      else if (key === "dust") setCritProbe(0, 1, "GR Dust");
      else if (key === "lam") setCritProbe(-1, 4, "Vacuum Λ");
      else if (key === "oddcc") setCritProbe(-1, 2, "O(D,D) CC");
      else if (key === "flux") setCritProbe(1, 2, "H-Flux");
    };
  }

  window.syncCritLineBuild = function (stage) {
    const pts = document.getElementById("v3-crit-pts");
    const ins = document.getElementById("v3-crit-inset");
    if (pts) pts.classList.toggle("is-on", stage >= 1);
    if (ins) ins.classList.toggle("is-on", stage >= 2);
  };

  /* ========================================================================
     7. SLIDE 6 — INTERACTIVE SINK / SADDLE / SOURCE LIVE PARTICLE LAUNCHER
     ======================================================================== */
  function attachLinearParticleLauncher(svg, cx, cy, W, H, mode, color) {
    const trails = phaseLayer(mode, el("g", {}, svg), drawTrail, 6);

    svg.addEventListener("click", (e) => {
      e.stopPropagation();
      const p = svgPointFromEvent(svg, e);
      trails.launch(p.x, p.y);
    });

    function drawTrail(grp, px, py) {
      let x = (px - cx) / 70;
      let y = (py - cy) / 70;
      if (Math.hypot(x, y) < 0.05) { x = 0.45; y = 0.35; }

      const pts = [[px, py]];
      const dt = 0.035;
      for (let i = 0; i < 85; i++) {
        let vx, vy;
        if (mode === "sink") { vx = -1.3 * x; vy = -1.3 * y; }
        else if (mode === "saddle") { vx = -1.35 * x; vy = +1.35 * y; }
        else { vx = +1.25 * x; vy = +1.25 * y; }
        x += vx * dt;
        y += vy * dt;
        const sxp = cx + x * 70, syp = cy + y * 70;
        pts.push([sxp, syp]);
        if (sxp < 6 || sxp > W - 6 || syp < 6 || syp > H - 6) break;
        if (mode === "sink" && Math.hypot(x, y) < 0.03) { pts.push([cx, cy]); break; }
      }

      let d = `M ${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
      for (let i = 1; i < pts.length; i++) d += ` L ${pts[i][0].toFixed(1)} ${pts[i][1].toFixed(1)}`;

      const pathEl = el("path", { d, fill: "none", stroke: color, "stroke-width": 2.4, "stroke-linecap": "round" }, grp);
      animateStrokeReveal(pathEl, 720);
      addFlowParticle(d, color, 2.1, 0, 4.2, grp, 0.98);
      el("circle", { cx: pts[0][0], cy: pts[0][1], r: 3.8, fill: "#FFFFFF", stroke: color, "stroke-width": 2 }, grp);
    }
  }

  function renderDSArchetypes() {
    const W = 330, H = 190, cx = W / 2, cy = H / 2;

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
      attachLinearParticleLauncher(svg, cx, cy, W, H, "sink", C.emerald);
      el("circle", { cx, cy, r: 16, fill: C.emerald, opacity: 0.14 }, svg);
      el("circle", { cx, cy, r: 6.8, fill: C.emerald, stroke: "#FFFFFF", "stroke-width": 2.2 }, svg);
    }

    const cSaddle = document.getElementById("v3-ds-saddle");
    if (cSaddle) {
      const svg = el("svg", { viewBox: `0 0 ${W} ${H}` }, cSaddle);
      el("rect", { x: 2, y: 2, width: W - 4, height: H - 4, rx: 4, fill: "#FEFBF4" }, svg);

      [ `M 20 ${cy} L ${cx - 8} ${cy}`, `M ${W - 20} ${cy} L ${cx + 8} ${cy}` ].forEach((d, i) => {
        el("path", { d, fill: "none", stroke: C.emerald, "stroke-width": 2.2 }, svg);
        addFlowParticle(d, C.emerald, 2.4, i * 0.5, 3.5, svg, 0.95);
      });
      [ `M ${cx} ${cy - 8} L ${cx} 14`, `M ${cx} ${cy + 8} L ${cx} ${H - 14}` ].forEach((d, i) => {
        el("path", { d, fill: "none", stroke: C.vermilion, "stroke-width": 2.2 }, svg);
        addFlowParticle(d, C.vermilion, 2.4, i * 0.5, 3.5, svg, 0.95);
      });
      [
        `M 28 ${cy - 20} Q ${cx - 18} ${cy - 12} ${cx - 22} 16`,
        `M ${W - 28} ${cy - 20} Q ${cx + 18} ${cy - 12} ${cx + 22} 16`,
        `M 28 ${cy + 20} Q ${cx - 18} ${cy + 12} ${cx - 22} ${H - 16}`,
        `M ${W - 28} ${cy + 20} Q ${cx + 18} ${cy + 12} ${cx + 22} ${H - 16}`,
      ].forEach((d, i) => {
        el("path", { d, fill: "none", stroke: C.amber, "stroke-width": 1.6, opacity: 0.65 }, svg);
        addFlowParticle(d, C.amber, 3.0, i * 0.45, 3.3, svg, 0.92);
      });

      txt("δx, δΩₕ decay", { x: 24, y: cy - 8, "font-size": 10.5, "font-weight": 700, fill: C.emerald }, svg);
      txt("δΩₖ grows", { x: cx + 10, y: 24, "font-size": 10.5, "font-weight": 700, fill: C.vermilion }, svg);
      attachLinearParticleLauncher(svg, cx, cy, W, H, "saddle", C.amber);
      el("circle", { cx, cy, r: 6.8, fill: "#FFFFFF", stroke: C.amber, "stroke-width": 2.8 }, svg);
    }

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
      attachLinearParticleLauncher(svg, cx, cy, W, H, "source", C.vermilion);
      const r = 7.5;
      el("path", { d: `M ${cx} ${cy - r} L ${cx + r} ${cy} L ${cx} ${cy + r} L ${cx - r} ${cy} Z`, fill: C.vermilion, stroke: "#FFFFFF", "stroke-width": 1.8 }, svg);

      el("rect", { x: cx - 106, y: H - 30, width: 212, height: 22, rx: 3, fill: "rgba(255,255,255,0.92)", stroke: C.vermilion, "stroke-width": 1, "stroke-opacity": "0.35" }, svg);
      txt("No source in the full chart (Prop. 2)", { x: cx, y: H - 15, "text-anchor": "middle", "font-size": 10.5, "font-weight": 700, fill: C.vermilion }, svg);
    }
  }

  /* ========================================================================
     8. KEYNOTE STAT COUNTER ROLL-UP (Slide 16, Einstein-frame percentages)
     ======================================================================== */
  window.animateStatCounters = function (slideEl) {
    if (!slideEl) return;
    slideEl.querySelectorAll("[data-count-to]").forEach((node) => {
      if (node.dataset.counted === "1") return;
      const parentFrag = node.closest(".fragment");
      if (parentFrag && !parentFrag.classList.contains("visible")) return;
      node.dataset.counted = "1";
      const target = parseFloat(node.dataset.countTo);
      const decimals = parseInt(node.dataset.decimals || "3", 10);
      const dur = 850;
      const start = performance.now();
      function tick(now) {
        const t = Math.min(1, (now - start) / dur);
        const eased = 1 - Math.pow(1 - t, 3);
        node.textContent = (target * eased).toFixed(decimals);
        if (t < 1) requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    });
  };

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
    window.animateStatCounters(slideEl);
  };

  window.initV5Charts = function () {
    renderCoverField();
    renderCriticalLineChart("v3-crit-line");
    renderDSArchetypes();
    renderFig1a("v2-fig1a");
    renderFig1b("v2-fig1b");
    renderFig2ab("v2-fig2a", "v2-fig2b");
    renderFig2c("v2-fig2c");
    renderFig2d("v2-fig2d");
  };
})();
