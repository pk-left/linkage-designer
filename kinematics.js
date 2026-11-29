/*
 * Four-bar linkage kinematics.
 *
 * Vector loop (Norton convention):  R2 + R3 - R4 - R1 = 0
 *   O2 at the origin, O4 at (d, 0)
 *   a = crank (O2-A), b = coupler (A-B), c = rocker (O4-B), d = ground (O2-O4)
 *   Coupler point P sits at distance p from A, at angle delta from the line A->B.
 *
 * Works in the browser (window.Kin) and in Node (module.exports) so the maths
 * can be unit-tested on its own.
 */
(function (root) {
  "use strict";
  const TAU = Math.PI * 2;

  const wrap = (x) => ((x % TAU) + TAU) % TAU;

  /** Position, velocity and acceleration at crank angle th2.
   *  w2 = crank angular velocity (rad/s), branch = +1 open, -1 crossed.
   *  Returns null if the linkage cannot be assembled at this angle. */
  function solve(L, th2, branch = 1, w2 = 1) {
    const { a, b, c, d, p = 0, delta = 0 } = L;
    const Ax = a * Math.cos(th2);
    const Ay = a * Math.sin(th2);
    const dx = d - Ax;
    const dy = -Ay;
    const s = Math.hypot(dx, dy); // distance A -> O4
    if (s < 1e-12) return null;
    const tol = 1e-9 * (b + c);
    if (s > b + c + tol || s < Math.abs(b - c) - tol) return null;

    // circle-circle intersection: centre A radius b, centre O4 radius c
    const l = (b * b - c * c + s * s) / (2 * s);
    const h = Math.sqrt(Math.max(0, b * b - l * l));
    const ux = dx / s;
    const uy = dy / s;
    const Bx = Ax + l * ux - branch * h * uy;
    const By = Ay + l * uy + branch * h * ux;

    const th3 = Math.atan2(By - Ay, Bx - Ax);
    const th4 = Math.atan2(By, Bx - d);

    // velocities
    const w3 = (a * w2 * Math.sin(th4 - th2)) / (b * Math.sin(th3 - th4));
    const w4 = (a * w2 * Math.sin(th2 - th3)) / (c * Math.sin(th4 - th3));

    // accelerations (crank at constant speed, alpha2 = 0)
    const al2 = 0;
    const A_ = c * Math.sin(th4);
    const B_ = b * Math.sin(th3);
    const C_ =
      a * al2 * Math.sin(th2) + a * w2 * w2 * Math.cos(th2) +
      b * w3 * w3 * Math.cos(th3) - c * w4 * w4 * Math.cos(th4);
    const D_ = c * Math.cos(th4);
    const E_ = b * Math.cos(th3);
    const F_ =
      a * al2 * Math.cos(th2) - a * w2 * w2 * Math.sin(th2) -
      b * w3 * w3 * Math.sin(th3) + c * w4 * w4 * Math.sin(th4);
    const den = A_ * E_ - B_ * D_;
    const al3 = (C_ * D_ - A_ * F_) / den;
    const al4 = (C_ * E_ - B_ * F_) / den;

    // coupler point
    const phi = th3 + delta;
    const Px = Ax + p * Math.cos(phi);
    const Py = Ay + p * Math.sin(phi);
    const VAx = -a * w2 * Math.sin(th2);
    const VAy = a * w2 * Math.cos(th2);
    const VPx = VAx - p * w3 * Math.sin(phi);
    const VPy = VAy + p * w3 * Math.cos(phi);

    // transmission angle: angle at B between coupler and rocker
    let mu = Math.abs(th3 - th4) % TAU;
    if (mu > Math.PI) mu = TAU - mu;

    return {
      th2, th3, th4, w2, w3, w4, al3, al4, mu,
      muEff: Math.min(mu, Math.PI - mu), // deviation-from-collinear measure
      A: [Ax, Ay], B: [Bx, By], P: [Px, Py],
      vP: Math.hypot(VPx, VPy),
    };
  }

  /** Grashof classification. */
  function classify(L) {
    const links = [
      { k: "crank", v: L.a },
      { k: "coupler", v: L.b },
      { k: "rocker", v: L.c },
      { k: "ground", v: L.d },
    ];
    const sorted = [...links].sort((x, y) => x.v - y.v);
    const S = sorted[0].v, Lg = sorted[3].v;
    const P = sorted[1].v, Q = sorted[2].v;
    const lhs = S + Lg, rhs = P + Q;
    const eps = 1e-9 * rhs;
    // which link is shortest (prefer input/ground on ties so the name is stable)
    const shortest = links.filter((x) => Math.abs(x.v - S) < eps).map((x) => x.k);

    let grashof, type, note;
    if (Math.abs(lhs - rhs) < eps) {
      grashof = "change point";
      type = "Change-point linkage";
      note = "s + l = p + q. The links can line up flat, where the mechanism can flip between open and crossed.";
    } else if (lhs < rhs) {
      grashof = "Grashof";
      if (shortest.includes("ground")) {
        type = "Double-crank (drag link)";
        note = "Ground is the shortest link, so both the crank and the rocker turn all the way round.";
      } else if (shortest.includes("crank")) {
        type = "Crank-rocker";
        note = "The crank is the shortest link: it turns all the way round while the rocker swings back and forth.";
      } else if (shortest.includes("rocker")) {
        type = "Rocker-crank";
        note = "The output is the shortest link: the output turns all the way round while the input can only rock.";
      } else {
        type = "Double-rocker (Grashof)";
        note = "The coupler is the shortest link: it can turn all the way round, but the crank and rocker can only rock.";
      }
    } else {
      grashof = "non-Grashof";
      type = "Triple-rocker";
      note = "s + l > p + q. No link can turn all the way round, so all three moving links rock.";
    }
    return { grashof, type, note, s: S, l: Lg, p: P, q: Q, lhs, rhs };
  }

  /** Crank-angle intervals where the linkage can be assembled.
   *  Returns { full: true } or { full: false, intervals: [[start, end], ...] }
   *  (angles in radians; start < end; start may be negative). */
  function inputRange(L) {
    const { a, b, c, d } = L;
    // s^2 = a^2 + d^2 - 2ad cos(th2) must lie in [(b-c)^2, (b+c)^2]
    const cLo = (a * a + d * d - (b + c) ** 2) / (2 * a * d);
    const cHi = (a * a + d * d - (b - c) ** 2) / (2 * a * d);
    const lo = Math.max(-1, cLo);
    const hi = Math.min(1, cHi);
    if (lo > hi) return { full: false, intervals: [] };
    if (lo <= -1 && hi >= 1) return { full: true, intervals: [[0, TAU]] };
    const tLo = Math.acos(hi); // smallest |th2| allowed
    const tHi = Math.acos(lo); // largest |th2| allowed
    if (hi >= 1) return { full: false, intervals: [[-tHi, tHi]] }; // arc around 0
    if (lo <= -1) return { full: false, intervals: [[tLo, TAU - tLo]] }; // arc around pi
    return { full: false, intervals: [[tLo, tHi], [TAU - tHi, TAU - tLo]] };
  }

  /** Sample a whole motion cycle. */
  function sweep(L, branch, w2, interval, n = 720) {
    const [t0, t1] = interval;
    const full = Math.abs(t1 - t0 - TAU) < 1e-9;
    const pad = full ? 0 : 1e-7 * (t1 - t0);
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const t = t0 + pad + ((t1 - t0 - 2 * pad) * i) / n;
      const r = solve(L, t, branch, w2);
      if (r) pts.push(r);
    }
    // unwrap th3 / th4 so plots are continuous
    for (const key of ["th3", "th4"]) {
      let off = 0;
      for (let i = 0; i < pts.length; i++) {
        pts[i][key + "u"] = pts[i][key] + off;
        if (i > 0) {
          const diff = pts[i][key + "u"] - pts[i - 1][key + "u"];
          if (diff > Math.PI) { off -= TAU; pts[i][key + "u"] -= TAU; }
          else if (diff < -Math.PI) { off += TAU; pts[i][key + "u"] += TAU; }
        }
      }
    }
    return pts;
  }

  /** Output swing, quick-return time ratio and transmission-angle extremes. */
  function summary(L, branch, pts, fullInput) {
    if (!pts.length) return null;
    let i4max = 0, i4min = 0, muMin = Infinity, muMax = -Infinity, vMax = 0;
    // a rocking input reaches toggle positions at its ends, where speeds go to
    // infinity; leave the outer 3% of the swing out of the speed figure
    const trim = fullInput ? 0 : Math.ceil(pts.length * 0.03);
    for (let i = 0; i < pts.length; i++) {
      if (pts[i].th4u > pts[i4max].th4u) i4max = i;
      if (pts[i].th4u < pts[i4min].th4u) i4min = i;
      muMin = Math.min(muMin, pts[i].mu);
      muMax = Math.max(muMax, pts[i].mu);
      if (i >= trim && i < pts.length - trim) vMax = Math.max(vMax, pts[i].vP);
    }
    const swing = pts[i4max].th4u - pts[i4min].th4u;
    const outputFull = swing > TAU - 1e-3;
    let timeRatio = null;
    if (fullInput && !outputFull) {
      const fwd = wrap(pts[i4max].th2 - pts[i4min].th2);
      const back = TAU - fwd;
      timeRatio = Math.max(fwd, back) / Math.min(fwd, back);
    }
    const muEffMin = Math.min(...pts.map((r) => r.muEff));
    return {
      th4min: pts[i4min].th4u, th4max: pts[i4max].th4u, swing, outputFull,
      timeRatio, muMin, muMax, muEffMin, vPmax: vMax,
    };
  }

  const api = { solve, classify, inputRange, sweep, summary, wrap, TAU };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Kin = api;
})(typeof window !== "undefined" ? window : globalThis);
