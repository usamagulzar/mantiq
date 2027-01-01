<div align="center">

<img src="icons/icon-192.png" alt="Mantiq logo" width="88" height="88" />

# Mantiq

**Type a logic expression and see it simplified, proved step by step, mapped,
simulated and wired up on a breadboard. Free, and it works offline.**

[Open Mantiq](https://mantiq.usamagulzar.com/) · [Report a bug](../../issues/new) · [Suggest a feature](../../issues/new?template=feature_request.md)

<br/>

<img src="banner.jpg" alt="Mantiq banner" width="100%" />

</div>

## What is Mantiq?

*Mantiq* (منطق) means *logic* in Arabic and Urdu. It is a workbench for Digital Logic Design
and Discrete Mathematics, the subjects where you simplify an expression on paper and then
wonder whether it is right. Type it into Mantiq and you get the answer, the reason for each
step, and the circuit that comes out of it.

The work is done on your own device by a small WebAssembly program. There is no account, and
nothing you type is sent to a server.

## One expression, seven views

Change the expression, or a single cell of the K-map, and every view follows.

| View | What it shows |
|---|---|
| **Simulation** | The original and the simplified circuit side by side, sharing the same switches. |
| **Diagram** | Both circuits in standard gate symbols. Set the most inputs a gate may have, or use only NAND or only NOR. |
| **Breadboard** | The fewest 74-series chips Mantiq can find for the job, every wire between them, and the equation of each gate. It can also build from only the chips you have. Powered by BreadWeaver. |
| **Verilog** | Gate-level and dataflow modules, with a testbench if you want one. |
| **K-Map** | Coloured groups for 2 to 6 variables, wrapping groups, and a 3D view for 5 and 6. Click cells to edit. |
| **Truth Table** | Every row, with a waveform beside it. |
| **Proofs** | The algebra one named law at a time, and the Quine-McCluskey tables. Choose which laws the proof may use. |

Answers come as sum of products or product of sums. When several answers are equally short,
Mantiq lists them all.

<table>
<tr>
<td width="50%"><img src="assets/shots/proofs.jpg" alt="Algebraic proof with the law beside each step" /><br/><sub>Proofs</sub></td>
<td width="50%"><img src="assets/shots/kmap.jpg" alt="Karnaugh map with coloured groups" /><br/><sub>K-Map</sub></td>
</tr>
<tr>
<td><img src="assets/shots/breadboard.jpg" alt="Two chips wired on a breadboard, beside the equation of every gate" /><br/><sub>Breadboard</sub></td>
<td><img src="assets/shots/simulation.jpg" alt="Original and simplified circuits with switches and lights" /><br/><sub>Simulation</sub></td>
</tr>
</table>

## Learn with it

The **Learn** button in the app opens twelve short lessons, from what 0 and 1 mean to building
the circuit on a breadboard. Each has examples you can open in the view it talks about. The
`?` beside a view's title explains that view, and the help button has a tour, the input
formats and a list of ready-made examples.

## How to write an expression

NOT goes first, then AND, NAND, XOR and XNOR, OR and NOR, and last `->` and `=`. Use brackets
when in doubt. An expression can have up to 6 variables, and names can carry a number, as in
`A1B0`.

| Meaning | Type any of | Example |
|---|---|---|
| NOT | `A'` `!A` `~A` `NOT A` | `(A+B)'` |
| AND | `AB` `A*B` `A&B` `A AND B` | `AB'C` |
| OR | `A+B` `A\|B` `A OR B` | `AB + C'` |
| XOR | `A^B` `A XOR B` | `A^B^C` |
| XNOR | `A XNOR B` `A=B` `A<->B` | `AB = C` |
| NAND, NOR | `A NAND B` `A NOR B` | `(A NAND B)C` |
| Implies | `A->B` | `AB -> C` |
| Rows of the table | `m(...)` for ones, `M(...)` for zeros, `d(...)` for don't-cares | `m(1,3) d(5,7)` |
| An empty K-map | `KMAP(n)` or `KMAP(names)` | `KMAP(4)`, `KMAP(W,X,Y,Z)` |

## Install it

- **Computer:** open [Mantiq](https://mantiq.usamagulzar.com/app.html) in Chrome or Edge and
  use the install icon in the address bar.
- **iPhone and iPad:** in Safari, tap Share, then Add to Home Screen.
- **Android:** choose Install app in the browser menu, or download the
  [APK](mantiq-app-release.apk).

After the first visit it opens without internet.

## What it does not do

Mantiq handles one output, up to 6 variables, and circuits without memory. For flip-flops,
counters or a whole processor, use a circuit designer such as
[Logisim-evolution](https://github.com/logisim-evolution/logisim-evolution). Now and
then an irregular function of 5 or 6 variables does not fit on one breadboard, and Mantiq says
so when that happens.

## Run it on your computer

There is nothing to build. Serve the folder with any web server:

```bash
git clone https://github.com/usamagulzar/mantiq.git
cd mantiq
python3 -m http.server 8080
```

Then open <http://localhost:8080/> for the home page, or <http://localhost:8080/app.html> for
the app. Opening the files directly does not work, because browsers block WebAssembly and
service workers on `file://` pages.

The [`api`](api) folder has a small REST API around the same engine, with its own
[README](api/README.md).

## How it is put together

The interface is plain HTML, CSS and JavaScript with no framework. The logic engine is written
in C++ and compiled to WebAssembly. It runs in a Web Worker, so the page stays responsive, and
the breadboard finder runs in a worker of its own. A service worker saves the app for offline
use. The repository holds the compiled engines, not their C++ source.

```
index.html            Home page
app.html              The app: views, menus and info pages
sw.js                 Offline copy of the app
css/                  Styles (landing.css is for the home page)
js/
  app-core.js         Start-up and shared state
  ui-core.js          Input bar and switching between views
  worker-bridge.js    Messages to and from the engine
  kmap.js             K-map, including 3D
  truth-table.js      Truth table and waveform
  circuit.js          Diagram and simulation drawing
  breadboard.js       Breadboard view
  proof-view.js       Algebraic proofs and the law picker
  learn-content.js    Text of the lessons and view guides
  tutorial.js         Tour, Learn window and help button
wasm/                 Compiled engines and their workers
api/                  REST API and tests
android/              Android app (Capacitor)
```

## Privacy

Expressions are worked out on your device. The app uses Google Analytics to count visits. It
does not pass on what you type, and the part of a shared link that holds the expression is
left out. The full policy is in the app under Privacy Policy.

## Questions

**My answer is different. Is it wrong?** Not always. Many functions have more than one shortest
form. Check the other answers Mantiq lists, or type both expressions with `=` between them:
if they mean the same, the result is 1.

**Can I use it for homework?** Use it to check your work and to find the step where you went
another way. Follow your course's rules, and do not hand in its output as your own.

## Contributing

Bug reports, ideas and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) and
the [Code of Conduct](CODE_OF_CONDUCT.md) first. For a security problem, follow
[SECURITY.md](SECURITY.md) instead of opening an issue.

## Thanks

To the [Quine-McCluskey algorithm](https://en.wikipedia.org/wiki/Quine%E2%80%93McCluskey_algorithm),
[Emscripten](https://emscripten.org/), [Three.js](https://threejs.org/), and everyone who has
reported a mistake or shared Mantiq with a classmate.

Made by [Usama Gulzar](https://usamagulzar.com).
