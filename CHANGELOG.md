# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this
project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- **My chips** in the Breadboard view: enter how many of each chip you have, and Mantiq builds
  the circuit from those only. If they are not enough, it says so and names chips that would do.
- **Learn**: twelve short lessons, from 0 and 1 to a circuit on a breadboard, with examples
  that open in the view they are about. `app.html#learn` opens the list.
- **Breadboard** view: finds the fewest 74-series chips for a function, places them on a
  breadboard and wires them. It runs offline, powered by BreadWeaver.
- In-app **About Mantiq** page, accessible from the Help FAB, giving a user- and
  student-facing overview of the app's features, quick-start steps, and links.
- Standard open-source repository documentation: `README.md`, `LICENSE`, `CONTRIBUTING.md`,
  `CODE_OF_CONDUCT.md`, `SECURITY.md`, issue templates, and a pull request template.
- Algebraic proofs can be solved in different ways: pick the laws the proof may use, switch
  between several proofs, or solve again without a law from its details. When the chosen laws
  are not enough, Mantiq says which one to add.
- Every proof step shows what it changed, and expressions that are always 0 or 1 have proofs.
- `NAND`, `NOR`, `&&` and `||` in expressions, and numbered variables such as `X10` in the API.

### Changed
- The Breadboard view has two panels like the K-map. Beside the board are the equations of the
  circuit it built, gate by gate with live values, in place of the list of wiring steps.
- The Breadboard view finds circuits for irregular functions of 5 and 6 variables that it gave up
  on before, with any chips or with only yours.
- Rewrote the home page, What's Mantiq, Why Mantiq, the formats, examples, privacy, terms and
  contact pages, the tour, the view guides and the README, and took new screenshots.
- Google Analytics no longer receives the part of a shared link that holds the expression.
- New proof search that finds much shorter proofs.
- The dark theme uses neutral greys instead of blue.
- Rewrote the WebAssembly engine. The file is less than half the size, and any 6-variable
  function is solved in milliseconds.
- XOR now binds tighter than OR, as the docs say: `A+B^C` means `A+(B^C)`.
- Only answers with the fewest terms and then the fewest literals are listed.

### Fixed
- Wrong facts in the guides, such as a garbled K-map example, a consensus example that was not
  one, and XNOR of three inputs described as even parity.
- The K-map guide shows the notes for the wrap and 3D views.
- Switching views quickly no longer jumps back to the earlier view.
- Tables had their phone size on every screen.
- After an update the browser could mix files of two releases and crash the engine
  (`Program terminated with exit(142)`). A page now only gets files of its own release.
- Tied inputs on NAND and NOR inverters are drawn as one wire that splits at a joint.
- Numbered variables: `A1B0 + A1B0'` gives `A1`, not `AB`.
- Proof steps keep their brackets, and every proof ends at the selected answer.
- NAND-only and NOR-only circuits and Verilog match the expression.
- `A AND B OR C` is no longer reported as too many variables, and unknown characters are
  reported instead of skipped.

## [2.0.0]

### Added
- Complete redesign: new premium modern design system with light/dark theming.
- Live circuit **Simulation** view with interactive input switches and real-time LED output.
- Auto-generated, interactive **Circuit Diagram** view.
- **Verilog** HDL export view.
- **Karnaugh Map (K-Map)** view with auto-grouping and prime implicant highlighting for
  2–5 variables, including `KMAP(n)` shorthand input syntax.
- **Truth Table** view with minterm/maxterm callouts.
- Step-by-step **Algebraic Proof** view naming every Boolean law applied.
- Alternative simplified solutions listing.
- Shareable-link generation for reproducing a specific expression and result.
- Guided product tour, Pro Tips, Learn Formats guide, and curated Examples library.
- Full **Progressive Web App** support: installable, offline-first via Service Worker
  precaching, custom app icons (including maskable variants), and install prompts for both
  Android/Desktop and iOS Safari.
- WebAssembly-powered logic engine (compiled from C++) running inside a dedicated Web Worker
  for non-blocking computation.

---

### Versioning Notes

Given this project has no prior published changelog, entries prior to `2.0.0` are not
individually itemized. Future releases should append new sections above, following the
`[MAJOR.MINOR.PATCH] - YYYY-MM-DD` heading convention, e.g.:

```
## [2.1.0] - 2026-08-01

### Added
- ...

### Fixed
- ...
```
