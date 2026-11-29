// Run with: node test/kinematics.test.js
const K = require("../kinematics.js");
let fails = 0;
const check = (name, ok, extra = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name} ${extra}`);
  if (!ok) fails++;
};
const deg = Math.PI / 180;

const L = { a: 40, b: 120, c: 80, d: 100, p: 60, delta: 30 * deg };

// 1. loop closure: |AB| = b and |O4B| = c at every angle, both branches
let worst = 0;
for (const br of [1, -1]) {
  for (let t = 0; t < 360; t += 1) {
    const r = K.solve(L, t * deg, br);
    const ab = Math.hypot(r.B[0] - r.A[0], r.B[1] - r.A[1]);
    const cb = Math.hypot(r.B[0] - L.d, r.B[1]);
    worst = Math.max(worst, Math.abs(ab - L.b), Math.abs(cb - L.c));
  }
}
check("loop closure", worst < 1e-9, `(max error ${worst.toExponential(2)} mm)`);

// 2. velocities and accelerations against finite differences
const w2 = 10, h = 1e-6;
let wErr = 0, aErr = 0;
for (let t = 5; t < 360; t += 7) {
  const th = t * deg;
  const r = K.solve(L, th, 1, w2);
  const rp = K.solve(L, th + h, 1, w2);
  const rm = K.solve(L, th - h, 1, w2);
  const dAng = (x, y) => Math.atan2(Math.sin(x - y), Math.cos(x - y));
  const w3fd = (dAng(rp.th3, rm.th3) / (2 * h)) * w2;
  const w4fd = (dAng(rp.th4, rm.th4) / (2 * h)) * w2;
  const a3fd = ((rp.w3 - rm.w3) / (2 * h)) * w2;
  const a4fd = ((rp.w4 - rm.w4) / (2 * h)) * w2;
  wErr = Math.max(wErr, Math.abs(w3fd - r.w3), Math.abs(w4fd - r.w4));
  aErr = Math.max(aErr, Math.abs(a3fd - r.al3) / (1 + Math.abs(r.al3)), Math.abs(a4fd - r.al4) / (1 + Math.abs(r.al4)));
}
check("velocity vs finite difference", wErr < 1e-4, `(max err ${wErr.toExponential(2)} rad/s)`);
check("acceleration vs finite difference", aErr < 1e-3, `(max rel err ${aErr.toExponential(2)})`);

// 3. coupler-point speed against finite difference
{
  const th = 77 * deg;
  const r = K.solve(L, th, 1, w2), rp = K.solve(L, th + h, 1, w2), rm = K.solve(L, th - h, 1, w2);
  const v = (Math.hypot(rp.P[0] - rm.P[0], rp.P[1] - rm.P[1]) / (2 * h)) * w2;
  check("coupler point speed", Math.abs(v - r.vP) < 1e-4, `(${r.vP.toFixed(3)} vs ${v.toFixed(3)} mm/s)`);
}

// 4. Grashof classification
const cases = [
  [{ a: 40, b: 120, c: 80, d: 100 }, "Crank-rocker"],
  [{ a: 60, b: 80, c: 70, d: 30 }, "Double-crank (drag link)"],
  [{ a: 80, b: 30, c: 90, d: 100 }, "Double-rocker (Grashof)"],
  [{ a: 90, b: 80, c: 30, d: 100 }, "Rocker-crank"],
  [{ a: 70, b: 60, c: 90, d: 50 }, "Triple-rocker"],
  [{ a: 50, b: 100, c: 50, d: 100 }, "Change-point linkage"],
];
for (const [l, want] of cases) {
  const got = K.classify(l).type;
  check(`classify ${JSON.stringify(l)}`, got === want, `-> ${got}`);
}

// 5. input range: crank-rocker is full; triple rocker is limited and exact at limits
check("crank-rocker crank turns fully", K.inputRange(L).full === true);
{
  const T = { a: 70, b: 60, c: 90, d: 50 };
  const R = K.inputRange(T);
  const [t0, t1] = R.intervals[0];
  const inside = K.solve(T, t0 + 1e-4, 1) && K.solve(T, t1 - 1e-4, 1);
  const outside = !K.solve(T, t0 - 1e-3, 1) && !K.solve(T, t1 + 1e-3, 1);
  check("triple-rocker limits are exact", !R.full && inside && outside,
    `(${(t0 / deg).toFixed(2)} deg to ${(t1 / deg).toFixed(2)} deg)`);
}

// 6. quick-return ratio, crank-rocker: textbook check via the toggle positions
{
  const pts = K.sweep(L, 1, 1, [0, K.TAU], 7200);
  const S = K.summary(L, 1, pts, true);
  // toggle positions: crank + coupler collinear (extended / folded)
  const { a, b, c, d } = L;
  const ang = (x, y, z) => Math.acos((x * x + y * y - z * z) / (2 * x * y));
  const t1 = ang(d, a + b, c), t2 = ang(d, b - a, c);
  const alpha = Math.abs(t1 - t2);
  const Q = (Math.PI + alpha) / (Math.PI - alpha);
  check("quick-return time ratio", Math.abs(S.timeRatio - Q) < 2e-3, `(${S.timeRatio.toFixed(4)} vs ${Q.toFixed(4)})`);
}

// 7. Hoeken straight-line linkage: part of the coupler curve should be nearly straight
{
  const H = { a: 30, b: 75, c: 75, d: 60, p: 150, delta: 0 };
  const pts = K.sweep(H, 1, 1, [0, K.TAU], 720);
  // look at the 120-degree crank window with the smallest y-spread
  let best = Infinity, by = 0;
  for (let s = 0; s < 720; s++) {
    let lo = Infinity, hi = -Infinity, xlo = Infinity, xhi = -Infinity;
    for (let k = 0; k < 240; k++) {
      const P = pts[(s + k) % 720].P;
      lo = Math.min(lo, P[1]); hi = Math.max(hi, P[1]);
      xlo = Math.min(xlo, P[0]); xhi = Math.max(xhi, P[0]);
    }
    if (hi - lo < best) { best = hi - lo; by = xhi - xlo; }
  }
  check("Hoeken straight segment", best / by < 0.01, `(deviation ${(100 * best / by).toFixed(3)}% of length ${by.toFixed(1)} mm)`);
}

console.log(fails ? `\n${fails} test(s) failed` : "\nAll tests passed");
process.exit(fails ? 1 : 0);
