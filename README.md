# Four-Bar Linkage Designer

An interactive four-bar linkage designer and analyser that runs in the browser. Drag the joints to change the design. As you drag, it redraws the coupler curve, works out the Grashof type, and plots the position, velocity, acceleration and transmission angle over a full cycle.

![Demo](docs/demo.gif)

**Live demo:** _coming soon_ · No install and no build step: it's plain HTML, CSS and JavaScript.

## Features

- **Drag to design.** Grab joint A, joint B, ground pivot O₄ or coupler point P on the canvas, and the link lengths update as you move.
- **Coupler curves.** Trace the path of any point on the coupler plate. The presets include Hoeken's and Chebyshev's straight-line linkages.
- **Grashof classification.** Identifies crank-rocker, double-crank (drag link), double-rocker, rocker-crank, triple-rocker and change-point linkages. It shows the s + l vs p + q check with your numbers.
- **Full kinematic analysis.** Gives θ₃ and θ₄, ω₃ and ω₄, and α₃ and α₄ at any crank angle, plus plots over the whole cycle. The velocities and accelerations use closed-form equations, not numerical differentiation.
- **Transmission angle.** Draws μ live at joint B and flags designs where μ comes within 40° of 0° or 180°.
- **Quick-return time ratio.** Calculates Q for crank-rockers.
- **Limited input motion.** For non-Grashof linkages it finds the exact crank limits and rocks the input between them. It also explains the toggle positions at the ends of the swing.
- **Open and crossed assemblies.** Switch between them, or drag B across the line from A to O₄.
- **Share and export.** Every design has a shareable URL, and you can download one full cycle as CSV for MATLAB or Excel.

![Screenshot](docs/screenshot.png)

## The maths

The vector loop is **R₂ + R₃ − R₄ − R₁ = 0**. O₂ sits at the origin and O₄ at (d, 0), and the links are a (crank), b (coupler), c (rocker) and d (ground).

**Position.** Joint B is where a circle of radius b around A meets a circle of radius c around O₄. Taking one intersection or the other gives the open or crossed assembly. The linkage can only be assembled when

```
|b − c| ≤ |A − O₄| ≤ b + c,   where |A − O₄|² = a² + d² − 2ad·cos θ₂
```

Solving that inequality for cos θ₂ gives the exact range of crank angles.

**Velocity.** Differentiate the loop once with respect to time:

```
ω₃ = a·ω₂·sin(θ₄ − θ₂) / (b·sin(θ₃ − θ₄))
ω₄ = a·ω₂·sin(θ₂ − θ₃) / (c·sin(θ₄ − θ₃))
```

**Acceleration.** Differentiate twice and solve the resulting 2×2 linear system for α₃ and α₄, using Norton's A to F coefficients with α₂ = 0 (constant crank speed).

**Coupler point.** P = A + p·(cos(θ₃ + δ), sin(θ₃ + δ)). Its velocity is v_A plus ω₃ × r_P/A.

**Grashof condition.** With s the shortest link, l the longest and p, q the other two: if s + l < p + q, at least one link can turn all the way round, and which one depends on which link is shortest.

## Tests

The kinematics are tested on their own, with no browser needed:

```bash
node test/kinematics.test.js
```

The tests check loop closure to 1e-13 mm, compare the closed-form velocities and accelerations against finite differences, and check all six Grashof classes, the exact limits of the input swing, the quick-return ratio against the textbook toggle-position formula, and that Hoeken's linkage traces a straight line to within 0.4%.

## Run it locally

Open `index.html` in a browser. Or serve the folder:

```bash
python -m http.server 8000
```

## Presets

| Preset | a | b | c | d | Notes |
|---|---|---|---|---|---|
| Crank-rocker | 30 | 90 | 70 | 110 | Good transmission angle (μ stays within 58°–122°) |
| Drag link | 60 | 80 | 70 | 30 | Both cranks turn all the way round |
| Double-rocker | 80 | 30 | 90 | 100 | The coupler is the shortest link |
| Hoeken straight-line | 30 | 75 | 75 | 60 | P at 150 mm along the coupler |
| Chebyshev straight-line | 100 | 40 | 100 | 80 | Crossed, P at the midpoint of the coupler |
| Quick-return | 30 | 80 | 90 | 90 | Q ≈ 1.27 |
| Triple-rocker | 70 | 60 | 90 | 50 | Non-Grashof, so the input only rocks |

## Project structure

```
index.html            layout
style.css             styling
kinematics.js         all the maths (works in the browser and in Node)
app.js                drawing, plots, dragging, sharing, CSV export
test/                 kinematics tests
docs/                 screenshots and demo GIF
```

## Related

- [Gear Train Designer](https://github.com/pk-left/gear-train-designer): an animated involute spur gear designer
- [Harmattan](https://github.com/pk-left/harmattan): a virtual wind tunnel in the browser

## License

MIT
