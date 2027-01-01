// Breadboard view: the fewest chips for the current function and the wiring.
// The search runs in the BreadWeaver engine (wasm/breadweaver-worker.js), only while
// this view is open. This file turns its answer into a drawing and the equations of the circuit.
(function () {
    'use strict';

    const MAX_INPUTS = 6;
    // Aim for the search, small functions finish much sooner and hard ones need longer for the wiring
    const SEARCH_SECONDS = 15;
    // When to say that a search will take a while
    const SLOW_AFTER = 6000;
    // Wait for typing to pause before a search starts
    const START_DELAY = 350;
    const OUTPUT = 'Y';
    const COLOURS = ['#2f6fdb', '#d9822b', '#8e44ad', '#00897b', '#c2185b', '#7cb342', '#0097a7', '#6d4c41', '#5e6ad2', '#b7950b'];

    // The chips the engine knows, and how many of one kind may be entered
    const PARTS = [['7400', 'NAND'], ['7402', 'NOR'], ['7404', 'NOT'], ['7408', 'AND'], ['7432', 'OR'], ['7486', 'XOR']];
    const MAX_STOCK = 9;
    const STOCK_KEY = 'mantiq-my-chips';

    const $ = (id) => document.getElementById(id);
    const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

    // Finished boards by function, so going back to one is instant
    const done = new Map();
    let worker = null;
    let timer = null;
    // The function on screen: { key, vars, board }
    let shown = null;
    let wantedKey = null;
    // What is picked on the board: { nets, holes, gate }, or null
    let picked = null;
    let box = null;

    // ── My chips ─────────────────────────────────────────────────────────────

    // Whether only these chips may be used, and how many of each there are
    const stock = { on: false, count: Object.fromEntries(PARTS.map(([part]) => [part, 0])) };
    try {
        const saved = JSON.parse(localStorage.getItem(STOCK_KEY)) || {};
        stock.on = saved.on === true;
        for (const [part] of PARTS) stock.count[part] = clampStock(saved.count && saved.count[part]);
    } catch (_) { /* nothing saved, or storage is off */ }

    function clampStock(n) {
        return Math.min(Math.max(Math.floor(Number(n)) || 0, 0), MAX_STOCK);
    }

    const stockText = () => stock.on ? PARTS.map(([part]) => `${part}:${stock.count[part]}`).join(' ') : '';

    function buildStock() {
        $('bb-stock').innerHTML = `<label class="bb-only"><input type="checkbox" id="bb-only"><span>Only use the chips I have</span></label><ul>${
            PARTS.map(([part, kind]) => `<li data-part="${part}"><span><b>${part}</b> ${kind}</span>
                <span class="bb-count"><button type="button" data-by="-1" aria-label="One ${part} less">−</button><output>0</output><button type="button" data-by="1" aria-label="One ${part} more">+</button></span></li>`).join('')
        }</ul><button type="button" class="bb-done">Done</button>`;
        showStock();
    }

    function showStock() {
        $('bb-only').checked = stock.on;
        $('bb-stock').classList.toggle('off', !stock.on);
        $('bb-stock-btn').classList.toggle('on', stock.on);
        document.querySelectorAll('#bb-stock li').forEach((li) => {
            const n = stock.count[li.dataset.part];
            li.querySelector('output').textContent = n;
            li.classList.toggle('none', !n);
            li.querySelector('[data-by="-1"]').disabled = n === 0;
            li.querySelector('[data-by="1"]').disabled = n === MAX_STOCK;
        });
    }

    function stockChanged() {
        try { localStorage.setItem(STOCK_KEY, JSON.stringify(stock)); } catch (_) { /* not saved */ }
        showStock();
        window.renderBreadboard();
    }

    function openStock(open) {
        $('bb-stock').hidden = !open;
        $('bb-stock-btn').setAttribute('aria-expanded', open);
    }

    // The chips are not enough: say so, and offer what would do
    function showShort({ impossible, add }) {
        const more = Object.entries(add || {}).filter(([part, n]) => stock.count[part] + n <= MAX_STOCK);
        const whole = more.length > 0 && more.length === Object.keys(add).length;
        showMessage(impossible ? 'This function cannot be made from your chips.' : 'No way found to make this function from your chips.');
        const list = more.map(([part, n]) => `${n} more ${part}`).join(' and ');
        $('bb-board').firstChild.insertAdjacentHTML('beforeend', `<div class="bb-choices">${
            whole ? `<button type="button" id="bb-add">Try with ${list}</button>` : ''}<button type="button" id="bb-any">Use any chips</button></div>`);
        if (whole) $('bb-add').addEventListener('click', () => {
            more.forEach(([part, n]) => { stock.count[part] += n; });
            stockChanged();
        });
        $('bb-any').addEventListener('click', () => { stock.on = false; stockChanged(); });
    }

    // ── Search ───────────────────────────────────────────────────────────────

    function stopSearch() {
        clearTimeout(timer);
        if (worker) worker.terminate();
        worker = null;
    }

    // The engine gets plain names, so no variable name can clash with its own words
    function circuitText(n, minterms, dontCares) {
        const inputs = Array.from({ length: n }, (_, i) => `x${i}`).join(' ');
        return `name board\ninputs ${inputs}\noutputs ${OUTPUT}\nminterms ${OUTPUT} ${minterms.join(' ')}\ndontcares ${OUTPUT} ${dontCares.join(' ')}\n`;
    }

    function search(key, vars, text, chips) {
        showMessage(chips ? 'Building it from your chips…' : 'Finding the fewest chips and wiring them up…', true);
        timer = setTimeout(() => {
            const finish = (answer) => {
                stopSearch();
                if (key !== wantedKey) return;
                if (answer.stock) {
                    done.set(key, answer);
                    showShort(answer.stock);
                    return;
                }
                if (answer.error) {
                    wantedKey = null;
                    const tooBig = /fit|board/.test(answer.error);
                    if (!tooBig) console.error('[BreadWeaver]', answer.error);
                    showMessage(tooBig
                        ? 'No wiring found that fits on one breadboard. This function needs too many chips.'
                        : 'The breadboard could not be made. Reopen this view to try again.');
                    if (tooBig) wantedKey = key;
                    return;
                }
                if (done.size >= 30) done.delete(done.keys().next().value);
                done.set(key, answer);
                showBoard(key, vars, answer.board);
            };
            timer = setTimeout(() => {
                const note = document.querySelector('#bb-board .bb-message span:last-child');
                if (note) note.textContent = 'This is a hard one. It can take about half a minute…';
            }, SLOW_AFTER);
            worker = new Worker('wasm/breadweaver-worker.js?v=2.8.1');
            worker.onmessage = (e) => finish(e.data);
            worker.onerror = (e) => finish({ error: e.message || 'worker failed to start' });
            worker.postMessage({ text, seconds: SEARCH_SECONDS, stock: chips });
        }, START_DELAY);
    }

    // Called whenever this view is opened or the function changes while it is open
    window.renderBreadboard = function () {
        // Wait for the engine's answer to the text as it is now
        const current = normalizeExprForCompare(_state.computedForExpr) === normalizeExprForCompare(_state.expression);
        if (!current || !_state.hasResult || !_state.kMapJSON) {
            if (!shown && !wantedKey) showMessage(current && !_state.hasResult ? 'Enter a valid expression to see its breadboard.' : 'Thinking…', !current || _state.hasResult);
            return;
        }
        let map;
        try { map = JSON.parse(_state.kMapJSON); } catch (_) { return; }
        const vars = map.variables || [];
        const n = vars.length;
        const always = _state.isAlwaysTrue ? 1 : _state.isAlwaysFalse ? 0 : null;
        const text = always === null && n >= 1 && n <= MAX_INPUTS ? circuitText(n, map.minterms, map.dontCares) : '';
        const chips = stockText();
        const key = JSON.stringify([vars, always, text, text && chips]);
        if (key === wantedKey) return;
        stopSearch();
        wantedKey = key;
        if (always !== null) {
            showMessage(`The output is always ${always}, so there is nothing to build.`);
        } else if (!text) {
            showMessage(`A breadboard can be made for functions of up to ${MAX_INPUTS} variables.`);
        } else if (done.has(key)) {
            const answer = done.get(key);
            if (answer.stock) showShort(answer.stock);
            else showBoard(key, vars, answer.board);
        } else {
            search(key, vars, text, chips);
        }
    };

    function showMessage(text, busy) {
        shown = null;
        $('breadboard-container').classList.add('bb-empty');
        $('bb-board').innerHTML = `<div class="bb-message" role="status">${busy ? '<span class="bb-spinner"></span>' : ''}<span>${esc(text)}</span></div>`;
        $('bb-equations').innerHTML = '';
        $('bb-chips').innerHTML = '';
    }

    // ── Names ────────────────────────────────────────────────────────────────

    // Chips are numbered from left to right, as they sit on the board. The wires between
    // gates get a letter no variable uses and a number, in the order the signals come about
    function prepare(vars, board) {
        const order = board.chips.map((_, i) => i).sort((a, b) => board.chips[a].col - board.chips[b].col);
        const names = { VCC: '5 V', GND: '0 V' };
        vars.forEach((v, i) => { names[`x${i}`] = v; });
        const byOut = {};
        board.chips.forEach((chip, ci) => {
            chip.name = `U${order.indexOf(ci) + 1}`;
            chip.gates.forEach((g) => { byOut[g.out] = { ...g, chip }; });
        });
        const gates = [];
        const visit = (net) => {
            const g = byOut[net];
            if (!g || gates.includes(g)) return;
            visit(g.a);
            visit(g.b);
            gates.push(g);
        };
        Object.keys(byOut).forEach(visit);
        const letter = [...'NWTGKP'].find((c) => !vars.some((v) => v[0].toUpperCase() === c)) || 'N_';
        let count = 0;
        gates.forEach((g) => { names[g.out] = g.out === OUTPUT ? OUTPUT : `${letter}${++count}`; });
        names[OUTPUT] = OUTPUT;
        const colours = { VCC: 'var(--bb-vcc)', GND: 'var(--bb-gnd)' };
        let k = 0;
        board.wires.forEach((w) => { colours[w.net] = colours[w.net] || COLOURS[k++ % COLOURS.length]; });
        return { names, colours, gates, chips: order.map((i) => board.chips[i]) };
    }

    const bit = (mask, row) => (parseInt(mask.charAt(mask.length - 1 - (row >> 2)) || '0', 16) >> (row & 3)) & 1;
    const currentRow = () => shown.vars.reduce((row, v) => row * 2 + (simInputStates[v] ? 1 : 0), 0);
    const netValue = (net, row) => net === 'VCC' ? 1 : net === 'GND' ? 0 : bit(shown.board.signals[net] || '0', row);

    function holeName([row, col]) {
        if (row.length === 1) return `${row}${col}`;
        return `${row[0] === 'T' ? 'top' : 'bottom'} ${row[1]} rail, column ${col}`;
    }

    const pinHole = (col, pin) => pin <= 7 ? ['f', col + pin - 1] : ['e', col + 14 - pin];

    // ── Equations ────────────────────────────────────────────────────────────

    const ATOM = 3, AND = 2, XOR = 1, OR = 0;
    // Longest whole equation worth reading, past it the gate equations say it better
    const MAX_EQUATION = 160;

    // The expression of one gate from those of its inputs, each as { text, level }
    function gateExpr(kind, a, b) {
        // The order of the inputs makes no difference, so variables go by the alphabet and brackets last
        const rank = (x) => (x.text[0] === '(' ? '~' : '') + x.text;
        if (kind !== 'NOT' && rank(a) > rank(b)) [a, b] = [b, a];
        const wrap = (x, level) => x.level < level ? `(${x.text})` : x.text;
        const not = (x) => ({ text: x.level === ATOM && !x.text.endsWith("'") ? `${x.text}'` : `(${x.text})'`, level: ATOM });
        const and = () => ({ text: wrap(a, AND) + wrap(b, AND), level: AND });
        const or = () => ({ text: [a, b].map((x) => x.level === XOR ? `(${x.text})` : x.text).join(' + '), level: OR });
        switch (kind) {
            case 'AND': return and();
            case 'NAND': return not(and());
            case 'OR': return or();
            case 'NOR': return not(or());
            case 'XOR': return { text: `${wrap(a, XOR)} ⊕ ${wrap(b, XOR)}`, level: XOR };
            default: return not(a);
        }
    }

    function gateText(g) {
        const leaf = (net) => ({ text: shown.names[net] || '', level: ATOM });
        return gateExpr(g.kind, leaf(g.a), leaf(g.b)).text;
    }

    // The output written with the variables only, or '' when that gets too long
    function wholeEquation() {
        const made = {};
        for (const g of shown.gates) {
            const of = (net) => made[net] || { text: shown.names[net] || '', level: ATOM };
            made[g.out] = gateExpr(g.kind, of(g.a), of(g.b));
            if (made[g.out].text.length > MAX_EQUATION) return '';
        }
        return made[OUTPUT] ? made[OUTPUT].text : '';
    }

    const gateHoles = (g) => g.pins.map((pin) => pinHole(g.chip.col, pin));

    function renderSide() {
        const { board, chips, gates, names } = shown;
        const counts = {};
        chips.forEach((c) => { (counts[c.part] = counts[c.part] || { kind: c.kind, n: 0 }).n++; });
        const list = Object.entries(counts).map(([part, c]) => `<li><b>${c.n} × ${part}</b><span>${c.kind}</span></li>`).join('');
        const total = chips.length;
        $('bb-chips').innerHTML = `<div class="bb-total"><strong>${total ? `${total} chip${total > 1 ? 's' : ''}` : 'No chips needed'}</strong>${
            total ? `<span class="bb-badge${board.proven ? ' proven' : ''}">${!board.proven ? 'Best found' : stock.on ? 'Fewest from yours' : 'Fewest possible'}</span>` : ''}</div>${list ? `<ul>${list}</ul>` : ''}`;
        if (!gates.length) {
            $('bb-equations').innerHTML = '';
            return;
        }
        const whole = gates.length > 1 ? wholeEquation() : '';
        $('bb-equations').innerHTML = `${whole ? `<h3>Circuit equation</h3><p class="bb-whole">${OUTPUT} = ${formatExprHtml(whole)}</p>` : ''}<h3>${gates.length > 1 ? 'Gate by gate' : 'Circuit equation'}</h3><ol>${
            gates.map((g, i) => `<li><button type="button" class="bb-eq" data-gate="${i}" aria-pressed="false"><i style="background:${shown.colours[g.out] || 'var(--bb-lead)'}"></i><span>${formatExprHtml(names[g.out])} = ${formatExprHtml(gateText(g))}</span><em>${g.chip.name} pin ${g.pins[g.pins.length - 1]}</em><b></b></button></li>`).join('')}</ol>`;
    }

    // The value of every gate for the switches as they are
    function showValues() {
        const row = currentRow();
        document.querySelectorAll('.bb-eq').forEach((el) => {
            const value = netValue(shown.gates[el.dataset.gate].out, row);
            el.querySelector('b').textContent = value;
            el.classList.toggle('live', !!value);
            el.setAttribute('aria-pressed', !!picked && picked.gate === Number(el.dataset.gate));
        });
    }

    // ── Drawing ──────────────────────────────────────────────────────────────

    const P = 16, MX = 46, MY = 46;
    const ROWS = ['T+', 'T-', 'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'B-', 'B+'];
    const ROW_Y = { 'T+': -0.7, 'T-': 0.3, a: 2, b: 3, c: 4, d: 5, e: 6, f: 8, g: 9, h: 10, i: 11, j: 12, 'B-': 13.7, 'B+': 14.7 };
    const W = MX * 2 + 62 * P, H = MY * 2 + 14 * P;
    const hx = (col) => MX + (col - 1) * P;

    // A wire may also run half way between two rows, or just outside the outer rails
    function hy(row) {
        let y = ROW_Y[row];
        if (row === 'top.5') y = ROW_Y['T+'] - 0.5;
        else if (y === undefined) {
            const base = row.slice(0, -2);
            const next = ROWS[ROWS.indexOf(base) + 1];
            y = next ? (ROW_Y[base] + ROW_Y[next]) / 2 : ROW_Y[base] + 0.5;
        }
        return MY + y * P;
    }

    function boardSvg() {
        const { board, names, colours, chips } = shown;
        const row = currentRow();
        const onChip = picked && picked.gate >= 0 ? shown.gates[picked.gate].chip : null;
        const out = [`<svg id="bb-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" role="group" aria-label="Breadboard">`];
        const text = (x, y, size, cls, s) => out.push(`<text x="${x}" y="${y}" font-size="${size}" class="${cls}" text-anchor="middle">${esc(s)}</text>`);
        out.push(`<rect class="bb-base" x="${MX - 32}" y="${MY - 34}" width="${W - 2 * MX + 64}" height="${H - 2 * MY + 68}" rx="10"/>`);
        out.push(`<rect class="bb-gap" x="${MX - 22}" y="${hy('e') + 7}" width="${W - 2 * MX + 44}" height="${P * 1.12}" rx="3"/>`);
        for (const r of ['T+', 'T-', 'B-', 'B+']) {
            const plus = r[1] === '+';
            const y = hy(r) + (r === 'T+' || r === 'B-' ? -7 : 7);
            out.push(`<line class="${plus ? 'bb-plus' : 'bb-minus'}" x1="${MX - 12}" y1="${y}" x2="${W - MX + 12}" y2="${y}"/>`);
            for (const x of [MX - 21, W - MX + 21]) text(x, hy(r) + 4, 12, plus ? 'bb-plus-t' : 'bb-minus-t', plus ? '+' : '−');
        }
        for (const r of 'abcdefghij') for (const x of [MX - 20, W - MX + 20]) text(x, hy(r) + 3, 9, 'bb-mark', r);
        for (let col = 1; col <= 63; col++) {
            if (col === 1 || col % 5 === 0) {
                text(hx(col), hy('a') - 9, 8, 'bb-mark', col);
                text(hx(col), hy('j') + 14, 8, 'bb-mark', col);
            }
            for (const r of ROWS) out.push(`<rect class="bb-hole" x="${hx(col) - 2.3}" y="${hy(r) - 2.3}" width="4.6" height="4.6" rx="1"/>`);
        }
        for (const c of chips) {
            const x0 = hx(c.col) - 7, x1 = hx(c.col + 6) + 7, y0 = hy('e') - 6, y1 = hy('f') + 6;
            out.push(`<g class="bb-chip${onChip === c ? ' on' : ''}"><title>${c.name}, ${c.part}, ${c.kind} gates</title>`);
            out.push(`<rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" rx="2.5"/><path d="M ${x0} ${(y0 + y1) / 2 - 5} a 5 5 0 0 1 0 10"/>`);
            text((x0 + x1) / 2, (y0 + y1) / 2 + 3.8, 11, 'bb-part', `${c.name}  ${c.part}`);
            for (let pin = 1; pin <= 14; pin++) text(hx(pinHole(c.col, pin)[1]), pin <= 7 ? y1 - 3 : y0 + 8, 6.5, 'bb-pin', pin);
            out.push('</g>');
        }
        board.wires.forEach((w, i) => {
            const points = w.path.map((h) => `${hx(h[1])},${hy(h[0])}`).join(' ');
            const colour = colours[w.net];
            const live = w.net !== 'VCC' && w.net !== 'GND' && netValue(w.net, row);
            const dim = picked && !picked.nets.includes(w.net);
            out.push(`<g class="bb-wire${live ? ' live' : ''}${dim ? ' dim' : ''}"><title>${esc(formatSubscript(names[w.net] || w.net))}: ${holeName(w.a)} to ${holeName(w.b)}</title>`);
            if (live) out.push(`<polyline class="bb-glow" points="${points}"/>`);
            out.push(`<polyline class="bb-line" points="${points}" style="stroke:${colour}"/>`);
            for (const h of [w.a, w.b]) out.push(`<circle cx="${hx(h[1])}" cy="${hy(h[0])}" r="2.8" style="fill:${colour}"/>`);
            out.push(`<polyline class="bb-hit" data-wire="${i}" points="${points}"/></g>`);
        });
        for (const x of board.io) {
            const cx = hx(x.hole[1]), cy = hy(x.hole[0]);
            // Parts point away from the middle, so they never cover the wires there
            const s = 'abcde'.includes(x.hole[0]) ? -1 : 1;
            if (x.kind === 'switch') {
                const i = Number(x.name.slice(1));
                const on = !!simInputStates[shown.vars[i]];
                out.push(`<g class="bb-switch${on ? ' on' : ''}" data-input="${i}" tabindex="0" role="switch" aria-checked="${on}" aria-label="Switch ${esc(names[x.name])}">`);
                out.push(`<line x1="${cx}" y1="${cy}" x2="${cx}" y2="${cy + s * 14}"/><circle class="bb-lead" cx="${cx}" cy="${cy}" r="3"/>`);
                out.push(`<circle class="bb-key" cx="${cx}" cy="${cy + s * 21}" r="7.2"/>`);
                text(cx, cy + s * 21 + 3.4, 9.5, 'bb-bit', on ? 1 : 0);
                text(cx, s < 0 ? cy - 32 : cy + 40, 12, 'bb-name', formatSubscript(names[x.name]));
                out.push(`<rect class="bb-hit-box" x="${cx - 13}" y="${s < 0 ? cy - 44 : cy - 4}" width="26" height="48"/></g>`);
            } else {
                const on = bit(x.mask, row);
                out.push(`<g class="bb-led${on ? ' on' : ''}" role="img" aria-label="LED ${OUTPUT} is ${on ? 'on' : 'off'}"><line x1="${cx}" y1="${cy}" x2="${cx}" y2="${cy + s * 14}"/><circle class="bb-lead" cx="${cx}" cy="${cy}" r="3"/>`);
                if (on) out.push(`<circle class="bb-halo" cx="${cx}" cy="${cy + s * 21}" r="12"/>`);
                out.push(`<circle class="bb-bulb" cx="${cx}" cy="${cy + s * 21}" r="7"/>`);
                text(cx, s < 0 ? cy - 32 : cy + 41, 12, 'bb-name', OUTPUT);
                out.push('</g>');
            }
        }
        for (const h of picked ? picked.holes : []) out.push(`<circle class="bb-ring" cx="${hx(h[1])}" cy="${hy(h[0])}" r="7"/>`);
        out.push('</svg>');
        return out.join('');
    }

    function draw() {
        $('bb-board').innerHTML = boardSvg();
        applyBox();
        showValues();
    }

    function showBoard(key, vars, board) {
        shown = { key, vars, board, ...prepare(vars, board) };
        picked = null;
        $('breadboard-container').classList.remove('bb-empty');
        renderSide();
        box = null;
        draw();
    }

    // Light up one gate with its wires, or only one net when no gate makes it. Again turns it off
    function pick(next) {
        const same = picked && next && picked.gate === next.gate && picked.nets[0] === next.nets[0];
        picked = same ? null : next;
        draw();
    }

    function pickGate(i) {
        const g = shown.gates[i];
        pick({ gate: i, nets: [g.out, g.a, g.b], holes: gateHoles(g) });
    }

    function pickNet(net) {
        const i = shown.gates.findIndex((g) => g.out === net);
        if (i >= 0) pickGate(i);
        else pick({ gate: -1, nets: [net], holes: [] });
    }

    // ── Zoom and pan ─────────────────────────────────────────────────────────

    // The part of the board in use, with a little room around it
    function usedBox() {
        const { board, chips } = shown;
        const cols = [...chips.flatMap((c) => [c.col, c.col + 6]), ...board.wires.flatMap((w) => w.path.map((h) => h[1])), ...board.io.map((x) => x.hole[1])];
        const from = Math.min(...cols) <= 5 ? 0 : hx(Math.min(...cols) - 2);
        const to = Math.max(...cols) >= 59 ? W : hx(Math.max(...cols) + 2);
        return { x: from, y: 0, w: Math.max(to - from, 260), h: H };
    }

    function applyBox() {
        const svg = $('bb-svg');
        if (!svg || !shown) return;
        const rect = $('bb-board').getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        if (!box) {
            const used = usedBox();
            const w = Math.max(used.w, used.h * rect.width / rect.height);
            box = { x: used.x + used.w / 2 - w / 2, y: 0, w };
            box.y = H / 2 - w * rect.height / rect.width / 2;
        }
        // Between a close look and the whole board, and never off the board
        box.w = Math.min(Math.max(box.w, 140), Math.max(W, H * rect.width / rect.height));
        const h = box.w * rect.height / rect.width;
        const keep = (at, size, whole) => size >= whole ? (whole - size) / 2 : Math.min(Math.max(at, 0), whole - size);
        box.x = keep(box.x, box.w, W);
        box.y = keep(box.y, h, H);
        svg.setAttribute('viewBox', `${box.x} ${box.y} ${box.w} ${h}`);
    }

    // Zoom about a point of the screen, a factor below 1 zooms in
    function zoomAt(clientX, clientY, factor) {
        if (!box) return;
        const rect = $('bb-board').getBoundingClientRect();
        const fx = (clientX - rect.left) / rect.width, fy = (clientY - rect.top) / rect.height;
        const ratio = rect.height / rect.width;
        const w = Math.min(Math.max(box.w * factor, 140), Math.max(W, H / ratio));
        box.x += (box.w - w) * fx;
        box.y += (box.w - w) * ratio * fy;
        box.w = w;
        applyBox();
    }

    function zoomCentre(factor) {
        const r = $('bb-board').getBoundingClientRect();
        zoomAt(r.left + r.width / 2, r.top + r.height / 2, factor);
    }

    function flip(input) {
        const name = shown.vars[input];
        simInputStates[name] = !simInputStates[name];
        draw();
        const el = document.querySelector(`.bb-switch[data-input="${input}"]`);
        if (el) el.focus({ preventScroll: true });
    }

    function bindBoard() {
        const host = $('bb-board');
        const pointers = new Map();
        let moved = 0;
        let target = null;
        const gap = () => { const [a, b] = [...pointers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };

        host.addEventListener('wheel', (e) => {
            if (!shown) return;
            e.preventDefault();
            zoomAt(e.clientX, e.clientY, Math.exp(e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)));
        }, { passive: false });
        host.addEventListener('pointerdown', (e) => {
            if (!shown || !box) return;
            if (!pointers.size) { moved = 0; target = e.target; }
            pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
            host.setPointerCapture(e.pointerId);
        });
        host.addEventListener('pointermove', (e) => {
            const p = pointers.get(e.pointerId);
            if (!p || !box) return;
            const dx = e.clientX - p.x, dy = e.clientY - p.y;
            const before = pointers.size === 2 ? gap() : 0;
            p.x = e.clientX;
            p.y = e.clientY;
            moved += Math.abs(dx) + Math.abs(dy);
            if (pointers.size === 2) {
                const [a, b] = [...pointers.values()];
                if (before && gap()) zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, before / gap());
            } else if (moved > 5) {
                const scale = box.w / host.getBoundingClientRect().width;
                box.x -= dx * scale;
                box.y -= dy * scale;
                applyBox();
            }
        });
        const end = (e) => {
            if (!pointers.delete(e.pointerId) || pointers.size || e.type !== 'pointerup' || moved > 5 || !shown) return;
            // A tap: flip a switch, or pick a wire
            const sw = target.closest('.bb-switch');
            const wire = target.closest('[data-wire]');
            if (sw) flip(Number(sw.dataset.input));
            else if (wire) {
                pickNet(shown.board.wires[Number(wire.dataset.wire)].net);
                const button = document.querySelector('.bb-eq[aria-pressed="true"]');
                if (button) button.scrollIntoView({ block: 'nearest' });
            } else if (picked) pick(null);
        };
        host.addEventListener('pointerup', end);
        host.addEventListener('pointercancel', end);
        host.addEventListener('keydown', (e) => {
            const sw = e.target.closest('.bb-switch');
            if (!sw || (e.key !== ' ' && e.key !== 'Enter')) return;
            e.preventDefault();
            flip(Number(sw.dataset.input));
        });
        new ResizeObserver(() => { box = null; applyBox(); }).observe(host);
    }

    // ── PNG ──────────────────────────────────────────────────────────────────

    function exportPng() {
        let svg = $('bb-svg');
        if (!svg) {
            showToast('No breadboard to export', 'error');
            return;
        }
        // The picture shows every wire, not only the picked ones
        if (picked) {
            pick(null);
            svg = $('bb-svg');
        }
        const copy = svg.cloneNode(true);
        const from = svg.querySelectorAll('*');
        const props = ['fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'opacity', 'font-family', 'font-weight'];
        copy.querySelectorAll('*').forEach((el, i) => {
            const style = getComputedStyle(from[i]);
            el.setAttribute('style', props.map((p) => `${p}:${style.getPropertyValue(p)}`).join(';'));
        });
        const used = usedBox();
        copy.setAttribute('viewBox', `${used.x} 0 ${used.w} ${H}`);
        copy.setAttribute('width', used.w);
        copy.setAttribute('height', H);
        exportSvgToPng(copy, `mantiq_breadboard_${new Date().toISOString().slice(0, 19).replace(/[-T:]/g, '_')}.png`);
    }

    bindBoard();
    buildStock();
    $('bb-stock-btn').addEventListener('click', () => openStock($('bb-stock').hidden));
    $('bb-only').addEventListener('change', (e) => { stock.on = e.target.checked; stockChanged(); });
    $('bb-stock').addEventListener('click', (e) => {
        if (e.target.closest('.bb-done')) { openStock(false); $('bb-stock-btn').focus(); return; }
        const button = e.target.closest('[data-by]');
        if (!button) return;
        const { part } = button.closest('li').dataset;
        stock.count[part] = clampStock(stock.count[part] + Number(button.dataset.by));
        // Entering a chip means you want to use it
        if (button.dataset.by === '1') stock.on = true;
        stockChanged();
    });
    $('bb-stock').addEventListener('keydown', (e) => {
        if (e.key === 'Escape') { openStock(false); $('bb-stock-btn').focus(); }
    });
    $('bb-equations').addEventListener('click', (e) => {
        const button = e.target.closest('.bb-eq');
        if (button) pickGate(Number(button.dataset.gate));
    });
    $('bb-zoom-in').addEventListener('click', () => zoomCentre(0.75));
    $('bb-zoom-out').addEventListener('click', () => zoomCentre(1 / 0.75));
    $('bb-zoom-fit').addEventListener('click', () => { box = null; applyBox(); });
    $('bb-export').addEventListener('click', exportPng);
})();
