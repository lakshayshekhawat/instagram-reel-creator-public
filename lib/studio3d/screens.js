// What the wall monitor and the laptop show. Each is drawn from the beat's screen name and the time.
(function () {
  const F = (s, w = 800) => `${w} ${s}px Montserrat, sans-serif`;
  const M = (s) => `700 ${s}px Consolas, monospace`;
  const hash = (n) => { const s = Math.sin(n * 91.7 + 3.3) * 43758.5453; return s - Math.floor(s); };
  const rr = (x, a, b, w, h, r, fill) => { x.beginPath(); x.roundRect(a, b, w, h, r); x.fillStyle = fill; x.fill(); };
  const text = (x, s, a, b, font, fill, align = "left") => { x.font = font; x.fillStyle = fill; x.textAlign = align; x.textBaseline = "middle"; x.fillText(s, a, b); };
  const pop = (k) => (k <= 0 ? 0 : k >= 1 ? 1 : 1 + Math.sin(k * Math.PI) * 0.12 - (1 - k) * (1 - k));

  function codeWall(x, w, h, t) {
    x.fillStyle = "#0b1730"; x.fillRect(0, 0, w, h);
    rr(x, 0, 0, w, 54, 0, "#142749");
    ["#ff5f57", "#febc2e", "#28c840"].forEach((c, i) => { x.beginPath(); x.arc(34 + i * 32, 27, 9, 0, 7); x.fillStyle = c; x.fill(); });
    text(x, "signup-form.js", w / 2, 28, M(24), "#8fa7d1", "center");
    const colors = ["#ff9d5c", "#7cc4ff", "#8be0a4", "#ffd479", "#c5d2ea"];
    const shift = t * 26, first = Math.floor(shift / 46);
    x.save(); x.beginPath(); x.rect(0, 56, w, h); x.clip();
    for (let r = 0; r < 18; r++) {
      const n = r + first, y = 86 + r * 46 - (shift % 46);
      text(x, String(n + 1), 62, y, M(22), "#3c5583", "right");
      let cx = 92 + Math.floor(hash(n) * 3) * 44;
      for (let k = 0; k < 2 + Math.floor(hash(n + 50) * 3); k++) { const ww = 60 + hash(n * 7 + k) * 190; rr(x, cx, y - 9, ww, 18, 9, colors[Math.floor(hash(n * 3 + k * 5) * 5)]); cx += ww + 18; }
    }
    x.restore();
  }
  function done(x, w, h, k) {
    x.fillStyle = "#0d2a22"; x.fillRect(0, 0, w, h);
    const s = pop(k * 3);
    x.save(); x.translate(w / 2, h * 0.64); x.scale(s, s);
    x.translate(-300, 0); x.beginPath(); x.arc(0, 0, 92, 0, 7); x.fillStyle = "#2ecc71"; x.fill();
    x.beginPath(); x.moveTo(-42, 4); x.lineTo(-12, 36); x.lineTo(46, -34); x.lineWidth = 24; x.lineCap = x.lineJoin = "round"; x.strokeStyle = "#fff"; x.stroke();
    text(x, "All done!", 130, 6, F(118), "#ffffff");
    x.restore();
  }
  function prompt(x, w, h, k) {
    x.fillStyle = "#0b1730"; x.fillRect(0, 0, w, h);
    rr(x, 0, 0, w, 78, 0, "#f97316");
    text(x, "ADD THIS TO YOUR PROMPT", w / 2, 41, F(42), "#1a0d04", "center");
    const lines = ["Run it.", "Show me what happened.", "If you can't test it,", "say so."];
    let left = Math.floor(k * 17);
    lines.forEach((l, i) => { const shown = l.slice(0, Math.max(0, left)); left -= l.length; text(x, shown, 64, 178 + i * 150, F(76), i === 1 ? "#ffd23f" : "#ffffff"); });
  }
  function failed(x, w, h, k, t) {
    x.fillStyle = "#2b0d12"; x.fillRect(0, 0, w, h);
    rr(x, 0, 0, w, 78, 0, "#e5383b");
    text(x, "TEST RESULT", w / 2, 41, F(42), "#fff", "center");
    const rows = [["Open the signup page", 1], ["Fill in the form", 1], ["Press Submit", 0]];
    rows.forEach(([l, ok], i) => {
      const s = pop((k - i * 0.45) * 4);
      if (s <= 0) return;
      const y = 200 + i * 138;
      x.save(); x.translate(110, y); x.scale(s, s);
      x.beginPath(); x.arc(0, 0, 44, 0, 7); x.fillStyle = ok ? "#2ecc71" : "#e5383b"; x.fill();
      x.lineWidth = 13; x.lineCap = "round"; x.strokeStyle = "#fff"; x.beginPath();
      if (ok) { x.moveTo(-19, 2); x.lineTo(-5, 17); x.lineTo(21, -16); } else { x.moveTo(-15, -15); x.lineTo(15, 15); x.moveTo(15, -15); x.lineTo(-15, 15); }
      x.stroke(); x.restore();
      text(x, l, 190, y + 3, F(70), "#fff");
    });
    if (k > 1.35) { rr(x, 60, 590, w - 120, 116, 14, "#4a141b"); text(x, "Error: button isn't connected", w / 2, 650, M(56), "#ff9ea0", "center"); }
  }
  function wall(x, c, b, k, t) {
    const w = c.width, h = c.height, s = b.screen;
    x.clearRect(0, 0, w, h);
    if (s === "done") done(x, w, h, k);
    else if (s === "prompt") prompt(x, w, h, b.blank ? 0 : b.typed ? 99 : k);
    else if (s === "failed") failed(x, w, h, b.typed ? 99 : k, t);
    else codeWall(x, w, h, t);
  }

  function laptop(x, c, b, k) {
    const w = c.width, h = c.height, p = b.presses || [];
    const n = p.filter((at) => k >= at).length;
    const down = p.some((at) => k >= at && k < at + 0.14);
    x.fillStyle = "#f4efe6"; x.fillRect(0, 0, w, h);
    rr(x, 0, 0, w, 52, 0, "#ddd4c2");
    ["#ff5f57", "#febc2e", "#28c840"].forEach((col, i) => { x.beginPath(); x.arc(28 + i * 28, 26, 8, 0, 7); x.fillStyle = col; x.fill(); });
    text(x, "Create your account", w / 2, 112, F(54), "#23201b", "center");
    [["you@email.com", 160], ["••••••••", 256]].forEach(([l, y]) => { rr(x, 150, y, 600, 78, 12, "#ffffff"); x.lineWidth = 4; x.strokeStyle = "#b9ad97"; x.stroke(); text(x, l, 180, y + 41, F(34, 700), "#6b6355"); });
    x.save(); x.translate(w / 2, 400); const s = down ? 0.93 : 1; x.scale(s, s);
    rr(x, -300, -48, 600, 96, 14, down ? "#c2410c" : "#f97316");
    text(x, "SUBMIT", 0, 3, F(50), "#ffffff", "center"); x.restore();
    if (n) text(x, `Pressed ${n} ${n === 1 ? "time" : "times"}. Nothing happened.`, w / 2, 506, F(40), "#b42318", "center");
  }
  window.Studio3DScreens = { wall, laptop };
})();
