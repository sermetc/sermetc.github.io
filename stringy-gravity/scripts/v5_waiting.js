/* An animated bundle of closed curves on a torus, projected onto the title screen. */
(() => {
  const canvas = document.getElementById("wait-orbit");
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const tau = Math.PI * 2;
  const { sin, cos } = Math;
  const count = 56, steps = 300;
  const tracks = Array.from({ length: count }, () => new Float32Array((steps + 1) * 3));
  let frame = 0, last = -Infinity;

  function draw(t) {
    const size = canvas.width;
    ctx.setTransform(size / 800, 0, 0, size / 800, size / 2, size / 2);
    ctx.clearRect(-400, -400, 800, 800);
    const tilt = .47 + .27 * sin(.19 * t);
    const twist = .35 * sin(.13 * t) - .32;
    const ct = cos(tilt), st = sin(tilt), cr = cos(twist), sr = sin(twist);

    // A faint reference circle and graduated marks frame the moving strands.
    ctx.lineWidth = 1;
    ctx.strokeStyle = "rgba(41,79,162,.13)";
    ctx.beginPath();
    ctx.arc(0, 0, 342, 0, tau);
    ctx.stroke();
    for (let i = 0; i < 120; i++) {
      const a = i * tau / 120, r = i % 10 === 0 ? 355 : 349;
      ctx.beginPath();
      ctx.moveTo(342 * cos(a), 342 * sin(a));
      ctx.lineTo(r * cos(a), r * sin(a));
      ctx.stroke();
    }
    const ink = ctx.createLinearGradient(-280, -215, 280, 215);
    ink.addColorStop(0, "#008a90");
    ink.addColorStop(.42, "#155bda");
    ink.addColorStop(.76, "#2733b0");
    ink.addColorStop(1, "#784fbe");
    ctx.strokeStyle = ink;
    ctx.lineJoin = "round";
    for (let i = 0; i < count; i++) {
      const points = tracks[i];
      const phase = tau * i / count;
      ctx.beginPath();
      for (let k = 0; k <= steps; k++) {
        const u = tau * k / steps;
        const v = 3 * u + .21 * t;
        const w = 5 * u + phase - .29 * t;
        const r = 183 + 75 * cos(v) + 43 * cos(w);
        const x = r * cos(2 * u);
        const y = r * sin(2 * u);
        const z = 107 * sin(v) + 42 * sin(w);
        const depth = y * st + z * ct;
        const scale = 1050 / (1050 - depth);
        const py = y * ct - z * st;
        points[3 * k] = (x * cr - py * sr) * scale;
        points[3 * k + 1] = (x * sr + py * cr) * scale;
        points[3 * k + 2] = scale;
        ctx.lineTo(points[3 * k], points[3 * k + 1]);
      }
      ctx.closePath();
      ctx.lineWidth = i % 7 ? 1.05 : 1.65;
      ctx.globalAlpha = i % 7 ? .29 : .65;
      ctx.stroke();
    }
    // Interpolate along the same projected curves so the lights never drift off them.
    for (let i = 0; i < count; i += 2) {
      const points = tracks[i];
      const pos = steps * ((i * .618034 + t * (.034 + .005 * (i % 5))) % 1);
      const j = Math.floor(pos) * 3, f = pos % 1;
      const at = k => points[j + k] * (1 - f) + points[j + k + 3] * f;
      const x = at(0), y = at(1), scale = at(2);
      const radius = (i % 8 ? 2.3 : 4.2) * scale;
      ctx.fillStyle = i % 8 ? "#1649b8" : "#df4935";
      ctx.globalAlpha = .12;
      ctx.beginPath();
      ctx.arc(x, y, radius * 2.8, 0, tau);
      ctx.fill();
      ctx.globalAlpha = .95;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, tau);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function animate(now) {
    if (now - last >= 1000 / 30 - 1) {
      draw(now / 1000);
      last = now;
    }
    frame = requestAnimationFrame(animate);
  }
  function refresh() {
    cancelAnimationFrame(frame);
    if (document.hidden || !document.body.classList.contains("is-waiting")) return;
    const size = Math.min(1600, Math.round(canvas.clientWidth * Math.min(devicePixelRatio, 2)));
    if (!size) return;
    canvas.width = canvas.height = size;
    draw(motion.matches ? 0 : performance.now() / 1000);
    if (!motion.matches) frame = requestAnimationFrame(animate);
  }
  window.addEventListener("resize", refresh);
  window.addEventListener("v5:waiting", refresh);
  document.addEventListener("visibilitychange", refresh);
  motion.addEventListener("change", refresh);
  refresh();
})();
