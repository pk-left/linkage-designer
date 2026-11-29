/* Four-Bar Linkage Designer — UI, drawing and interaction. Maths lives in kinematics.js. */
(() => {
  "use strict";
  const K = window.Kin;
  const TAU = K.TAU, DEG = Math.PI / 180;
  const $ = (s, el = document) => el.querySelector(s);
  const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
  const COL = {
    crank: css("--crank"), coupler: css("--coupler"), rocker: css("--rocker"),
    curve: css("--curve"), text: css("--text"), muted: css("--muted"),
    good: css("--good"), bad: css("--bad"), line: css("--line"), line2: css("--line2"),
  };

  // ---------------------------------------------------------------- presets
  const PRESETS = {
    "crank-rocker": { name: "Crank-rocker", a: 30, b: 90, c: 70, d: 110, p: 60, delta: 35, branch: 1 },
    "drag-link": { name: "Drag link (double crank)", a: 60, b: 80, c: 70, d: 30, p: 45, delta: -40, branch: 1 },
    "double-rocker": { name: "Double-rocker", a: 80, b: 30, c: 90, d: 100, p: 40, delta: 70, branch: 1 },
    "hoeken": { name: "Hoeken straight-line", a: 30, b: 75, c: 75, d: 60, p: 150, delta: 0, branch: 1 },
    "chebyshev": { name: "Chebyshev straight-line", a: 100, b: 40, c: 100, d: 80, p: 20, delta: 0, branch: -1 },
    "quick-return": { name: "Quick-return", a: 30, b: 80, c: 90, d: 90, p: 0, delta: 0, branch: 1 },
    "triple-rocker": { name: "Triple-rocker (non-Grashof)", a: 70, b: 60, c: 90, d: 50, p: 35, delta: 40, branch: 1 },
  };

  // ---------------------------------------------------------------- state
  const S = {
    L: { a: 30, b: 90, c: 70, d: 110, p: 60, delta: 35 * DEG },
    branch: 1, rpm: 60, speed: 1,
    th2: 60 * DEG, dir: 1, playing: true,
    show: { curve: true, bpath: true, mu: true, grid: true, labels: true, apath: true },
  };
  let D = {}; // derived: cls, range, interval, pts, sum, ok
  const view = { s: 2, ox: 0, oy: 0 }; // world mm -> screen px (current)
  const target = { s: 2, ox: 0, oy: 0 };
  let drag = null, hover = null, wasPlaying = false;

  const w2 = () => (S.rpm * TAU) / 60;

  // ---------------------------------------------------------------- controls
  const PARAMS = {
    links: [
      { k: "a", label: "Crank a", sw: COL.crank, min: 5, max: 300, step: 0.5 },
      { k: "b", label: "Coupler b", sw: COL.coupler, min: 5, max: 300, step: 0.5 },
      { k: "c", label: "Rocker c", sw: COL.rocker, min: 5, max: 300, step: 0.5 },
      { k: "d", label: "Ground d", sw: "#94a3b8", min: 5, max: 300, step: 0.5 },
    ],
    coupler: [
      { k: "p", label: "Offset p", sw: COL.curve, min: 0, max: 300, step: 0.5 },
      { k: "delta", label: "Angle δ°", sw: COL.curve, min: -180, max: 180, step: 1, deg: true },
    ],
    motion: [
      { k: "rpm", label: "Crank rpm", min: 1, max: 600, step: 1, top: true },
      { k: "speed", label: "Playback", min: 0.1, max: 3, step: 0.1, top: true, fmt: (v) => v.toFixed(1) },
    ],
  };
  const inputs = {};

  const getP = (p) => (p.top ? S[p.k] : p.deg ? S.L[p.k] / DEG : S.L[p.k]);
  function setP(p, v) {
    if (!Number.isFinite(v)) return;
    v = Math.min(p.max * (p.top ? 1 : 4), Math.max(p.min, v));
    if (p.top) S[p.k] = v;
    else S.L[p.k] = p.deg ? v * DEG : v;
  }

  function buildControls() {
    for (const [group, list] of Object.entries(PARAMS)) {
      const host = $("#" + group);
      for (const p of list) {
        const row = document.createElement("div");
        row.className = "param";
        row.innerHTML = `<label>${p.sw ? `<i class="sw" style="background:${p.sw}"></i>` : ""}${p.label}</label>
          <input type="range" min="${p.min}" max="${p.max}" step="${p.step}" style="--accent:${p.sw || "#64748b"}">
          <input type="number" min="${p.min}" step="${p.step}">`;
        const [range, num] = row.querySelectorAll("input");
        range.addEventListener("input", () => { setP(p, +range.value); changed(true); });
        num.addEventListener("change", () => { setP(p, +num.value); changed(true); });
        inputs[p.k] = { p, range, num };
        host.appendChild(row);
      }
    }
    const T = [["curve", "Coupler curve"], ["bpath", "Path of B"], ["apath", "Crank circle"], ["mu", "Transmission angle"], ["grid", "Grid"], ["labels", "Labels"]];
    const th = $("#toggles");
    for (const [k, label] of T) {
      const l = document.createElement("label");
      l.innerHTML = `<input type="checkbox" ${S.show[k] ? "checked" : ""}> ${label}`;
      l.firstChild.addEventListener("change", (e) => { S.show[k] = e.target.checked; });
      th.appendChild(l);
    }
    document.querySelectorAll(".seg button").forEach((b) =>
      b.addEventListener("click", () => { S.branch = +b.dataset.branch; changed(true); }));

    const sel = $("#preset");
    sel.innerHTML = `<option value="">Custom</option>` +
      Object.entries(PRESETS).map(([k, v]) => `<option value="${k}">${v.name}</option>`).join("");
    sel.addEventListener("change", () => sel.value && loadPreset(sel.value));
  }

  function syncControls() {
    for (const { p, range, num } of Object.values(inputs)) {
      const v = getP(p);
      if (document.activeElement !== range) range.value = v;
      if (document.activeElement !== num) num.value = p.fmt ? p.fmt(v) : +v.toFixed(p.step < 1 ? 1 : 0);
    }
    document.querySelectorAll(".seg button").forEach((b) => b.classList.toggle("on", +b.dataset.branch === S.branch));
  }

  function loadPreset(key) {
    const P = PRESETS[key];
    Object.assign(S.L, { a: P.a, b: P.b, c: P.c, d: P.d, p: P.p, delta: P.delta * DEG });
    S.branch = P.branch;
    S.th2 = 45 * DEG;
    changed(true, true);
    $("#preset").value = key;
  }

  // ---------------------------------------------------------------- derived data
  function intervalFor(th, iv) {
    // shift th by multiples of TAU into [iv0, iv1] if possible
    for (const k of [0, 1, -1, 2, -2]) {
      const t = th + k * TAU;
      if (t >= iv[0] && t <= iv[1]) return t;
    }
    return null;
  }

  function recompute() {
    const cls = K.classify(S.L);
    const range = K.inputRange(S.L);
    let interval = null;
    if (range.full) {
      interval = [0, TAU];
      S.th2 = K.wrap(S.th2);
    } else if (range.intervals.length) {
      // keep the arc that holds the current angle, else the nearest end of any arc
      for (const iv of range.intervals) {
        const t = intervalFor(S.th2, iv);
        if (t !== null) { interval = iv; S.th2 = t; break; }
      }
      if (!interval) {
        let best = Infinity;
        for (const iv of range.intervals) for (const e of iv) {
          const dd = Math.abs(Math.atan2(Math.sin(S.th2 - e), Math.cos(S.th2 - e)));
          if (dd < best) { best = dd; interval = iv; S.th2 = e; }
        }
      }
      const pad = 1e-6 * (interval[1] - interval[0]);
      S.th2 = Math.min(interval[1] - pad, Math.max(interval[0] + pad, S.th2));
    }
    const pts = interval ? K.sweep(S.L, S.branch, w2(), interval, 720) : [];
    const sum = pts.length ? K.summary(S.L, S.branch, pts, range.full) : null;
    D = { cls, range, interval, pts, sum, ok: pts.length > 0 };
  }

  let hashTimer = 0;
  function changed(controls = false, refit = false) {
    $("#preset").value = matchPreset() || "";
    recompute();
    if (controls) syncControls();
    renderAnalysis();
    if (refit || !drag) fit(refit);
    clearTimeout(hashTimer);
    hashTimer = setTimeout(() => history.replaceState(null, "", "#" + encodeState()), 300);
  }

  function matchPreset() {
    for (const [k, P] of Object.entries(PRESETS)) {
      const L = S.L;
      if (P.a === L.a && P.b === L.b && P.c === L.c && P.d === L.d && P.p === L.p &&
        Math.abs(P.delta - L.delta / DEG) < 1e-6 && P.branch === S.branch) return k;
    }
    return null;
  }

  // ---------------------------------------------------------------- analysis card
  const f1 = (x) => (Math.abs(x) >= 1000 ? x.toFixed(0) : x.toFixed(1));
  function renderAnalysis() {
    const el = $("#analysis");
    const { cls, range, sum } = D;
    const badge = cls.grashof === "Grashof" ? "g" : cls.grashof === "non-Grashof" ? "x" : "n";
    const rel = cls.grashof === "Grashof" ? "<" : cls.grashof === "non-Grashof" ? ">" : "=";
    let rows = "";
    if (!D.ok) {
      rows = `<dt>Assembly</dt><dd class="bad">impossible</dd>`;
    } else {
      const inMotion = range.full ? "full rotation"
        : `rocks ${f1(D.interval[0] / DEG)}° → ${f1(D.interval[1] / DEG)}°`;
      const outMotion = sum.outputFull ? "full rotation" : `${f1(sum.swing / DEG)}° swing`;
      const muOk = sum.muEffMin >= 40 * DEG;
      rows = `
        <dt>Input (crank)</dt><dd>${inMotion}</dd>
        <dt>Output (rocker)</dt><dd>${outMotion}</dd>
        ${sum.timeRatio ? `<dt>Time ratio Q</dt><dd>${sum.timeRatio.toFixed(3)}</dd>` : ""}
        <dt>μ range</dt><dd>${f1(sum.muMin / DEG)}° – ${f1(sum.muMax / DEG)}°</dd>
        <dt>Worst μ</dt><dd class="${muOk ? "good" : "bad"}">${f1(sum.muEffMin / DEG)}° ${muOk ? "✓" : "< 40°"}</dd>
        ${S.L.p > 0 ? `<dt>Max speed of P${range.full ? "" : "*"}</dt><dd>${(sum.vPmax / 1000).toFixed(3)} m/s</dd>` : ""}`;
      if (!range.full) rows += `<dd class="foot">* The input can only rock. At each end of its swing the coupler and rocker line up (a toggle position): μ drops to 0° and speeds go to infinity, so a motor can't drive this input. Speeds leave out the last 3% at each end.</dd>`;
    }
    el.innerHTML = `
      <div class="type"><b>${cls.type}</b><span class="badge ${badge}">${cls.grashof}</span></div>
      <div class="ineq">s + l = ${f1(cls.s)} + ${f1(cls.l)} = ${f1(cls.lhs)} ${rel} p + q = ${f1(cls.rhs)}</div>
      <p class="note">${cls.note}</p>
      <dl class="stats">${rows}</dl>`;
    const warn = $("#warn");
    if (!D.ok) {
      const { a, b, c, d } = S.L;
      warn.hidden = false;
      warn.innerHTML = `<b>These lengths can't be assembled.</b><br>A is always ${f1(Math.abs(a - d))}–${f1(a + d)} mm from O₄, but the coupler and rocker can only span ${f1(Math.abs(b - c))}–${f1(b + c)} mm. Change the lengths so these two ranges overlap.`;
    } else warn.hidden = true;
  }

  // ---------------------------------------------------------------- canvas setup
  const cv = $("#view"), ctx = cv.getContext("2d");
  const plots = [...document.querySelectorAll("canvas[data-plot]")].map((c) => ({ c, ctx: c.getContext("2d"), kind: c.dataset.plot }));
  let W = 0, H = 0, dpr = 1;
  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    const r = cv.getBoundingClientRect();
    W = r.width; H = r.height;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    for (const p of plots) {
      const pr = p.c.getBoundingClientRect();
      p.w = pr.width; p.h = pr.height;
      p.c.width = Math.round(p.w * dpr); p.c.height = Math.round(p.h * dpr);
    }
    fit(true);
  }

  function fit(snap = false) {
    let x0 = Math.min(0, S.L.d), x1 = Math.max(0, S.L.d), y0 = 0, y1 = 0;
    const add = (P) => { x0 = Math.min(x0, P[0]); x1 = Math.max(x1, P[0]); y0 = Math.min(y0, P[1]); y1 = Math.max(y1, P[1]); };
    if (D.ok) for (const r of D.pts) { add(r.A); add(r.B); add(r.P); }
    else { add([S.L.a, S.L.a]); add([-S.L.a, -S.L.a]); }
    const wide = W > 700;
    const padL = wide ? 210 : 30, pad = 50, padB = wide ? 50 : 70;
    const padT = wide ? pad : $("#readout").offsetHeight + 40;
    const aw = Math.max(50, W - padL - pad), ah = Math.max(50, H - padT - padB);
    const s = Math.min(aw / Math.max(1, x1 - x0), ah / Math.max(1, y1 - y0), 12);
    target.s = s;
    target.ox = padL + aw / 2 - s * (x0 + x1) / 2;
    target.oy = padT + ah / 2 + s * (y0 + y1) / 2;
    if (snap) Object.assign(view, target);
  }
  const toS = (P) => [view.ox + view.s * P[0], view.oy - view.s * P[1]];
  const toW = (x, y) => [(x - view.ox) / view.s, (view.oy - y) / view.s];

  // ---------------------------------------------------------------- drawing
  function niceStep(raw) {
    const e = Math.pow(10, Math.floor(Math.log10(raw)));
    const m = raw / e;
    return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * e;
  }

  function drawGrid() {
    const step = niceStep(56 / view.s);
    const [wx0, wy1] = toW(0, 0), [wx1, wy0] = toW(W, H);
    ctx.lineWidth = 1;
    for (let x = Math.floor(wx0 / step) * step; x <= wx1; x += step) {
      const sx = Math.round(view.ox + view.s * x) + 0.5;
      ctx.strokeStyle = Math.abs(x) < step / 2 ? "#26365a" : "#152038";
      ctx.beginPath(); ctx.moveTo(sx, 0); ctx.lineTo(sx, H); ctx.stroke();
    }
    for (let y = Math.floor(wy0 / step) * step; y <= wy1; y += step) {
      const sy = Math.round(view.oy - view.s * y) + 0.5;
      ctx.strokeStyle = Math.abs(y) < step / 2 ? "#26365a" : "#152038";
      ctx.beginPath(); ctx.moveTo(0, sy); ctx.lineTo(W, sy); ctx.stroke();
    }
    // scale bar
    const px = step * view.s;
    ctx.strokeStyle = COL.muted; ctx.fillStyle = COL.muted; ctx.lineWidth = 2;
    const bx = W - 24 - px, by = H - (W > 700 ? 46 : 40);
    ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx + px, by);
    ctx.moveTo(bx, by - 5); ctx.lineTo(bx, by + 5); ctx.moveTo(bx + px, by - 5); ctx.lineTo(bx + px, by + 5); ctx.stroke();
    ctx.font = "11px " + css("--mono"); ctx.textAlign = "center";
    ctx.fillText(`${+step.toPrecision(3)} mm`, bx + px / 2, by - 8);
  }

  function groundPivot(P) {
    const [x, y] = toS(P);
    ctx.fillStyle = "#334155"; ctx.strokeStyle = "#64748b"; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 14, y + 20); ctx.lineTo(x + 14, y + 20); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.strokeStyle = "#64748b"; ctx.beginPath();
    ctx.moveTo(x - 20, y + 20); ctx.lineTo(x + 20, y + 20);
    for (let i = -18; i <= 14; i += 6) { ctx.moveTo(x + i, y + 26); ctx.lineTo(x + i + 6, y + 20); }
    ctx.stroke();
  }

  function link(P, Q, color, w = 9) {
    const [x1, y1] = toS(P), [x2, y2] = toS(Q);
    ctx.lineCap = "round";
    ctx.strokeStyle = "rgba(0,0,0,.45)"; ctx.lineWidth = w + 4;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    ctx.strokeStyle = color; ctx.lineWidth = w;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,.22)"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  }

  function joint(P, key, ring = "#0b1120") {
    const [x, y] = toS(P);
    const hot = hover === key || (drag && drag.key === key);
    ctx.fillStyle = hot ? "#fff" : "#e2e8f0"; ctx.strokeStyle = ring; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(x, y, hot ? 8 : 6, 0, TAU); ctx.fill(); ctx.stroke();
    if (hot) { ctx.strokeStyle = "rgba(255,255,255,.35)"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, 14, 0, TAU); ctx.stroke(); }
  }

  function label(P, text, color, dx = 12, dy = -12) {
    if (!S.show.labels) return;
    const [x, y] = toS(P);
    ctx.font = "600 13px system-ui, sans-serif"; ctx.textAlign = "left";
    ctx.fillStyle = "rgba(11,17,32,.75)";
    const w = ctx.measureText(text).width;
    ctx.fillRect(x + dx - 3, y + dy - 12, w + 6, 16);
    ctx.fillStyle = color; ctx.fillText(text, x + dx, y + dy);
  }

  function polyline(points, color, width, dash = []) {
    if (points.length < 2) return;
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dash); ctx.lineJoin = "round";
    ctx.beginPath();
    points.forEach((P, i) => { const [x, y] = toS(P); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
    ctx.stroke(); ctx.setLineDash([]);
  }

  function drawScene(r) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (S.show.grid) drawGrid();
    const O2 = [0, 0], O4 = [S.L.d, 0];

    // ground line
    const [g1x, g1y] = toS(O2), [g2x, g2y] = toS(O4);
    ctx.strokeStyle = "#475569"; ctx.lineWidth = 2; ctx.setLineDash([8, 6]);
    ctx.beginPath(); ctx.moveTo(g1x, g1y); ctx.lineTo(g2x, g2y); ctx.stroke(); ctx.setLineDash([]);

    if (S.show.apath) {
      if (D.range.full) {
        ctx.strokeStyle = "rgba(245,158,11,.28)"; ctx.lineWidth = 1.5; ctx.setLineDash([4, 5]);
        ctx.beginPath(); ctx.arc(g1x, g1y, S.L.a * view.s, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
      } else if (D.ok) polyline(D.pts.map((q) => q.A), "rgba(245,158,11,.35)", 1.5, [4, 5]);
    }
    if (D.ok && S.show.bpath) polyline(D.pts.map((q) => q.B), "rgba(167,139,250,.45)", 1.5, [4, 5]);
    if (D.ok && S.show.curve && S.L.p > 0) {
      ctx.shadowColor = "rgba(244,114,182,.6)"; ctx.shadowBlur = 8;
      polyline(D.pts.map((q) => q.P), COL.curve, 2.2);
      ctx.shadowBlur = 0;
    }

    groundPivot(O2); groundPivot(O4);

    if (!r) {
      link(O2, [S.L.a * Math.cos(S.th2), S.L.a * Math.sin(S.th2)], COL.crank);
      joint(O2, "O2"); joint(O4, "O4");
      return;
    }

    // transmission angle arc
    if (S.show.mu) {
      const [bx, by] = toS(r.B), [ax, ay] = toS(r.A), [ox, oy] = toS(O4);
      const a1 = Math.atan2(ay - by, ax - bx), a2 = Math.atan2(oy - by, ox - bx);
      let diff = Math.atan2(Math.sin(a2 - a1), Math.cos(a2 - a1));
      const good = r.muEff >= 40 * DEG;
      ctx.fillStyle = good ? "rgba(52,211,153,.18)" : "rgba(248,113,113,.22)";
      ctx.strokeStyle = good ? COL.good : COL.bad; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(bx, by); ctx.arc(bx, by, 30, a1, a1 + diff, diff < 0); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.arc(bx, by, 30, a1, a1 + diff, diff < 0); ctx.stroke();
      if (S.show.labels) {
        const mid = a1 + diff / 2;
        ctx.font = "12px " + css("--mono"); ctx.textAlign = "center"; ctx.fillStyle = good ? COL.good : COL.bad;
        ctx.fillText(`μ ${(r.mu / DEG).toFixed(0)}°`, bx + Math.cos(mid) * 48, by + Math.sin(mid) * 48 + 4);
      }
    }

    // coupler plate
    const hasPlate = S.L.p > 0;
    if (hasPlate) {
      const tri = [r.A, r.B, r.P].map(toS);
      ctx.fillStyle = "rgba(45,212,191,.13)"; ctx.strokeStyle = "rgba(45,212,191,.55)"; ctx.lineWidth = 2; ctx.lineJoin = "round";
      ctx.beginPath(); ctx.moveTo(...tri[0]); ctx.lineTo(...tri[1]); ctx.lineTo(...tri[2]); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    link(O4, r.B, COL.rocker);
    link(r.A, r.B, COL.coupler);
    link(O2, r.A, COL.crank);

    joint(O2, "O2"); joint(O4, "O4"); joint(r.A, "A"); joint(r.B, "B");
    if (hasPlate) {
      const [px, py] = toS(r.P);
      const hot = hover === "P" || (drag && drag.key === "P");
      ctx.fillStyle = COL.curve; ctx.strokeStyle = "#0b1120"; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(px, py, hot ? 8 : 6, 0, TAU); ctx.fill(); ctx.stroke();
      if (hot) { ctx.strokeStyle = "rgba(244,114,182,.45)"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(px, py, 14, 0, TAU); ctx.stroke(); }
    }

    label(O2, "O₂", COL.muted, -26, 34);
    label(O4, "O₄", COL.muted, 14, 34);
    label(r.A, "A", COL.crank);
    label(r.B, "B", COL.rocker);
    if (hasPlate) label(r.P, "P", COL.curve);

    // crank angle arc at O2
    ctx.strokeStyle = "rgba(245,158,11,.7)"; ctx.lineWidth = 1.5;
    const t = K.wrap(S.th2);
    ctx.beginPath(); ctx.arc(g1x, g1y, 22, 0, -t, true); ctx.stroke();
  }

  // ---------------------------------------------------------------- plots
  const PLOTS = {
    angle: { series: [["th3u", COL.coupler, "θ₃", 1 / DEG], ["th4u", COL.rocker, "θ₄", 1 / DEG]] },
    vel: { series: [["w3", COL.coupler, "ω₃", 1], ["w4", COL.rocker, "ω₄", 1]] },
    acc: { series: [["al3", COL.coupler, "α₃", 1], ["al4", COL.rocker, "α₄", 1]] },
    mu: { series: [["mu", "#fbbf24", "μ", 1 / DEG]], band: [40, 140] },
  };

  function drawPlot(pl, r) {
    const g = pl.ctx, w = pl.w, h = pl.h, cfg = PLOTS[pl.kind];
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    if (!D.ok || w < 20 || h < 20) return;
    const pts = D.pts;
    const L = 40, R = 16, T = 6, B = 18;
    const x0 = D.interval[0], x1 = D.interval[1];
    // y range: robust to spikes near toggle positions
    // a rocking input has toggle positions at its ends (values -> infinity), so the
    // y-range ignores the outer 3% of the swing; the curves still run to the ends
    const trim = D.range.full ? 0 : Math.ceil(pts.length * 0.03);
    let lo = Infinity, hi = -Infinity;
    for (const [k, , , m] of cfg.series) for (let i = trim; i < pts.length - trim; i++) {
      const v = pts[i][k] * m;
      if (Number.isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    }
    if (!Number.isFinite(lo)) { lo = -1; hi = 1; }
    if (cfg.band) { lo = Math.min(lo, 0); hi = Math.max(hi, 180); }
    if (hi - lo < 1e-9) { hi += 1; lo -= 1; }
    const padY = (hi - lo) * 0.08; lo -= padY; hi += padY;
    const X = (t) => L + ((t - x0) / (x1 - x0)) * (w - L - R);
    const Y = (v) => T + (1 - (v - lo) / (hi - lo)) * (h - T - B);

    g.font = "10px " + css("--mono"); g.lineWidth = 1;
    // bands and axes
    if (cfg.band) {
      g.fillStyle = "rgba(52,211,153,.08)";
      g.fillRect(L, Y(cfg.band[1]), w - L - R, Y(cfg.band[0]) - Y(cfg.band[1]));
    }
    const ys = niceStep((hi - lo) / 4);
    g.textAlign = "right"; g.fillStyle = COL.muted;
    for (let v = Math.ceil(lo / ys) * ys; v <= hi; v += ys) {
      const y = Math.round(Y(v)) + 0.5;
      g.strokeStyle = Math.abs(v) < ys / 2 ? "#334766" : "#1a2540";
      g.beginPath(); g.moveTo(L, y); g.lineTo(w - R, y); g.stroke();
      g.fillText(+v.toPrecision(3), L - 5, y + 3);
    }
    g.textAlign = "center";
    const xs = (x1 - x0) / DEG > 200 ? 90 : 45;
    for (let dd = Math.ceil(x0 / DEG / xs) * xs; dd <= x1 / DEG + 1e-9; dd += xs) {
      const x = Math.round(X(dd * DEG)) + 0.5;
      g.strokeStyle = "#1a2540"; g.beginPath(); g.moveTo(x, T); g.lineTo(x, h - B); g.stroke();
      g.fillText(dd + "°", x, h - 5);
    }
    // series
    g.save(); g.beginPath(); g.rect(L, T, w - L - R, h - T - B); g.clip();
    for (const [k, color, , m] of cfg.series) {
      g.strokeStyle = color; g.lineWidth = 1.8; g.beginPath();
      let pen = false;
      for (const q of pts) {
        const v = q[k] * m;
        if (!Number.isFinite(v)) { pen = false; continue; }
        const x = X(q.th2), y = Y(v);
        pen ? g.lineTo(x, y) : g.moveTo(x, y); pen = true;
      }
      g.stroke();
    }
    g.restore();
    // cursor
    if (r) {
      const t = intervalFor(S.th2, D.interval) ?? S.th2;
      const cx = X(t);
      g.strokeStyle = "rgba(245,158,11,.75)"; g.setLineDash([3, 3]);
      g.beginPath(); g.moveTo(cx, T); g.lineTo(cx, h - B); g.stroke(); g.setLineDash([]);
      // nearest sample gives the unwrapped angle values
      let near = pts[0], best = Infinity;
      for (const q of pts) { const dd = Math.abs(q.th2 - t); if (dd < best) { best = dd; near = q; } }
      let lx = w - R - 4;
      g.textAlign = "right";
      for (const [k, color, name, m] of [...cfg.series].reverse()) {
        // unwrapped angles come from the sweep; everything else from the live solve
        const vv = (k.endsWith("u") ? near[k] : r[k]) * m;
        const y = Y(vv);
        if (y > T && y < h - B) { g.fillStyle = color; g.beginPath(); g.arc(cx, y, 3.5, 0, TAU); g.fill(); }
        const txt = `${name} ${Number.isFinite(vv) ? (+vv.toFixed(Math.abs(vv) < 10 ? 2 : 1)) : "–"}`;
        g.fillStyle = color; g.fillText(txt, lx, T + 11);
        lx -= g.measureText(txt).width + 10;
      }
    }
  }

  // ---------------------------------------------------------------- readout
  function renderReadout(r) {
    const el = $("#readout");
    if (!r) { el.innerHTML = `<span>θ₂</span><span>${(K.wrap(S.th2) / DEG).toFixed(1)}°</span>`; return; }
    const a = (x) => `${(K.wrap(x) / DEG).toFixed(1)}°`;
    const n = (x) => (Number.isFinite(x) ? (Math.abs(x) >= 1000 ? x.toExponential(2) : x.toFixed(2)) : "–");
    el.innerHTML = `
      <span>θ₂ crank</span><span>${a(r.th2)}</span>
      <span>θ₃ coupler</span><span>${a(r.th3)}</span>
      <span>θ₄ rocker</span><span>${a(r.th4)}</span>
      <span>ω₂</span><span>${n(r.w2)} rad/s</span>
      <span>ω₃</span><span>${n(r.w3)} rad/s</span>
      <span>ω₄</span><span>${n(r.w4)} rad/s</span>
      <span>α₃</span><span>${n(r.al3)} rad/s²</span>
      <span>α₄</span><span>${n(r.al4)} rad/s²</span>
      <span>μ</span><span style="color:${r.muEff >= 40 * DEG ? COL.good : COL.bad}">${(r.mu / DEG).toFixed(1)}°</span>
      ${S.L.p > 0 ? `<span>|v<sub>P</sub>|</span><span>${(r.vP / 1000).toFixed(3)} m/s</span>` : ""}`;
  }

  // ---------------------------------------------------------------- loop
  let last = performance.now(), readoutT = 0;
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (S.playing && !drag && D.ok) step(S.speed * (TAU / 4) * dt);
    // ease the view toward the fitted target
    const k = 1 - Math.exp(-dt * 10);
    view.s += (target.s - view.s) * k; view.ox += (target.ox - view.ox) * k; view.oy += (target.oy - view.oy) * k;

    const r = D.ok ? K.solve(S.L, S.th2, S.branch, w2() * S.dir) : null;
    drawScene(r);
    // plots are drawn for a forward-turning crank, so the cursor uses +w2
    const rp = r && S.dir < 0 ? K.solve(S.L, S.th2, S.branch, w2()) : r;
    for (const pl of plots) drawPlot(pl, rp);
    readoutT += dt;
    if (readoutT > 0.06 || !S.playing) { renderReadout(r); readoutT = 0; }
    requestAnimationFrame(frame);
  }

  function step(dth) {
    if (D.range.full) { S.th2 = K.wrap(S.th2 + dth * S.dir); return; }
    const [s, e] = D.interval, pad = 1e-6 * (e - s);
    S.th2 += dth * S.dir;
    if (S.th2 >= e - pad) { S.th2 = e - pad; S.dir = -1; }
    if (S.th2 <= s + pad) { S.th2 = s + pad; S.dir = 1; }
  }

  // ---------------------------------------------------------------- dragging
  function handles() {
    const r = D.ok ? K.solve(S.L, S.th2, S.branch) : null;
    const hs = [["O4", [S.L.d, 0]]];
    if (r) { hs.push(["A", r.A], ["B", r.B]); if (S.L.p > 0) hs.push(["P", r.P]); }
    else hs.push(["A", [S.L.a * Math.cos(S.th2), S.L.a * Math.sin(S.th2)]]);
    return { r, hs };
  }
  function pick(x, y) {
    const { hs } = handles();
    let best = null, bd = 18;
    for (const [k, P] of hs) {
      const [sx, sy] = toS(P); const dd = Math.hypot(sx - x, sy - y);
      if (dd < bd) { bd = dd; best = k; }
    }
    return best;
  }
  const evXY = (e) => { const b = cv.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  const r1 = (x) => Math.round(x * 2) / 2; // snap lengths to 0.5 mm

  cv.addEventListener("pointerdown", (e) => {
    const [x, y] = evXY(e);
    const key = pick(x, y);
    if (!key) return;
    drag = { key }; wasPlaying = S.playing; S.playing = false;
    cv.setPointerCapture(e.pointerId); cv.style.cursor = "grabbing";
  });
  cv.addEventListener("pointermove", (e) => {
    const [x, y] = evXY(e);
    if (!drag) { hover = pick(x, y); cv.style.cursor = hover ? "grab" : "default"; return; }
    const w = toW(x, y);
    const { r } = handles();
    const L = S.L;
    if (drag.key === "O4") L.d = Math.max(5, r1(w[0]));
    else if (drag.key === "A") { L.a = Math.max(5, r1(Math.hypot(w[0], w[1]))); S.th2 = Math.atan2(w[1], w[0]); }
    else if (drag.key === "B") {
      const A = r ? r.A : [L.a * Math.cos(S.th2), L.a * Math.sin(S.th2)];
      L.b = Math.max(5, r1(Math.hypot(w[0] - A[0], w[1] - A[1])));
      L.c = Math.max(5, r1(Math.hypot(w[0] - L.d, w[1])));
      const cross = (L.d - A[0]) * (w[1] - A[1]) - (0 - A[1]) * (w[0] - A[0]);
      S.branch = cross >= 0 ? 1 : -1;
    } else if (drag.key === "P" && r) {
      L.p = r1(Math.hypot(w[0] - r.A[0], w[1] - r.A[1]));
      let dl = Math.atan2(w[1] - r.A[1], w[0] - r.A[0]) - r.th3;
      L.delta = Math.round(Math.atan2(Math.sin(dl), Math.cos(dl)) / DEG) * DEG;
    }
    changed(true);
  });
  const endDrag = () => {
    if (!drag) return;
    drag = null; S.playing = wasPlaying; cv.style.cursor = "default";
    updatePlayBtn(); fit();
  };
  cv.addEventListener("pointerup", endDrag);
  cv.addEventListener("pointercancel", endDrag);

  // ---------------------------------------------------------------- top bar actions
  function updatePlayBtn() {
    const b = $("#play");
    b.querySelector(".ico").textContent = S.playing ? "❚❚" : "▶";
    b.querySelector(".lbl").textContent = S.playing ? "Pause" : "Play";
  }
  $("#play").addEventListener("click", () => { S.playing = !S.playing; updatePlayBtn(); });
  $("#fit").addEventListener("click", () => fit());
  window.addEventListener("keydown", (e) => {
    if (e.target.tagName === "INPUT" || e.target.tagName === "SELECT") return;
    if (e.code === "Space") { e.preventDefault(); S.playing = !S.playing; updatePlayBtn(); }
    if (e.code === "ArrowRight" || e.code === "ArrowLeft") {
      e.preventDefault(); S.playing = false; updatePlayBtn();
      const sgn = e.code === "ArrowRight" ? 1 : -1;
      const saveDir = S.dir; S.dir = 1; step(sgn * (e.shiftKey ? 10 : 1) * DEG); if (D.range.full) S.dir = saveDir;
    }
  });

  function toast(msg) {
    const t = $("#toast"); t.textContent = msg; t.classList.add("show");
    clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 1800);
  }

  function encodeState() {
    const L = S.L;
    return new URLSearchParams({
      a: L.a, b: L.b, c: L.c, d: L.d, p: L.p, delta: +(L.delta / DEG).toFixed(2),
      br: S.branch, rpm: S.rpm,
    }).toString();
  }
  function decodeState() {
    const q = new URLSearchParams(location.hash.slice(1));
    if (!q.has("a")) return false;
    const n = (k, def) => (Number.isFinite(+q.get(k)) && q.get(k) !== null ? +q.get(k) : def);
    Object.assign(S.L, {
      a: Math.max(5, n("a", 40)), b: Math.max(5, n("b", 120)), c: Math.max(5, n("c", 80)), d: Math.max(5, n("d", 100)),
      p: Math.max(0, n("p", 0)), delta: n("delta", 0) * DEG,
    });
    S.branch = n("br", 1) < 0 ? -1 : 1;
    S.rpm = Math.min(600, Math.max(1, n("rpm", 60)));
    return true;
  }

  $("#share").addEventListener("click", async () => {
    history.replaceState(null, "", "#" + encodeState());
    try { await navigator.clipboard.writeText(location.href); toast("Link copied"); }
    catch { toast("Copy the link from the address bar"); }
  });

  $("#csv").addEventListener("click", () => {
    if (!D.ok) return toast("Nothing to export: this linkage can't be assembled");
    const head = "theta2_deg,theta3_deg,theta4_deg,omega3_rad_s,omega4_rad_s,alpha3_rad_s2,alpha4_rad_s2,mu_deg,Ax_mm,Ay_mm,Bx_mm,By_mm,Px_mm,Py_mm,vP_m_s";
    const rows = D.pts.map((r) => [
      r.th2 / DEG, r.th3u / DEG, r.th4u / DEG, r.w3, r.w4, r.al3, r.al4, r.mu / DEG,
      ...r.A, ...r.B, ...r.P, r.vP / 1000,
    ].map((v) => +v.toFixed(6)).join(","));
    const L = S.L;
    const meta = `# Four-bar linkage: a=${L.a} b=${L.b} c=${L.c} d=${L.d} mm, p=${L.p} mm, delta=${(L.delta / DEG).toFixed(1)} deg, ${S.branch > 0 ? "open" : "crossed"}, ${S.rpm} rpm; ${D.cls.type}`;
    const blob = new Blob([meta + "\n" + head + "\n" + rows.join("\n")], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = "four-bar-linkage.csv"; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast("CSV downloaded");
  });

  // ---------------------------------------------------------------- boot
  buildControls();
  if (!decodeState()) loadPreset("crank-rocker");
  recompute(); syncControls(); renderAnalysis(); updatePlayBtn();
  $("#preset").value = matchPreset() || "";
  new ResizeObserver(resize).observe(document.body);
  resize();
  requestAnimationFrame(frame);
})();
