/**
 * universal-gates.js
 *
 * Rewrites the engine's AND/OR/NOT circuit using only NAND or only NOR gates.
 *
 * The engine always runs in its default (AND/OR/NOT) mode, whose circuits are
 * correct. Its own NAND/NOR modes returned wrong original diagrams and wrong
 * gate-level Verilog, so the conversion is done here instead.
 *
 * Tree nodes are the ones in circuitJSON: { type, value, isGate, children }.
 * A one-input NAND/NOR is an inverter (drawn as a gate with tied inputs).
 */
(function (scope) {
    'use strict';

    const leaf = value => ({ type: 'VAR', value, isGate: false, children: [] });

    /** Build `node` (or its complement when `invert` is set) from `gate` alone. */
    function convert(node, gate, invert) {
        const make = children => ({ type: gate, value: '', isGate: true, children });
        const build = (n, inv) => convert(n, gate, inv);

        if (!node.isGate) {
            if (!invert) return { ...node, children: [] };
            if (node.value === '0' || node.value === '1') return leaf(node.value === '0' ? '1' : '0');
            return make([{ ...node, children: [] }]);
        }

        const kids = node.children;
        switch (node.type) {
            case 'NOT':  return build(kids[0], !invert);
            case 'NAND': return build({ ...node, type: 'AND' }, !invert);
            case 'NOR':  return build({ ...node, type: 'OR' }, !invert);
            case 'AND':
            case 'OR': {
                if (kids.length === 1) return build(kids[0], invert);
                // NAND gives the complement of AND directly, and OR from inverted
                // inputs (De Morgan). NOR is the exact dual.
                const direct = (gate === 'NAND') === (node.type === 'AND');
                const out = make(kids.map(k => build(k, !direct)));
                return direct === invert ? out : make([out]);
            }
            case 'XOR':
            case 'XNOR': {
                const a = kids.length > 2 ? { ...node, children: kids.slice(0, -1) } : kids[0];
                const b = kids[kids.length - 1];
                const wantXor = (node.type === 'XOR') !== invert;
                // NAND: sum of products. NOR: product of sums. Both are two levels.
                const same = (gate === 'NAND') !== wantXor;
                return make([
                    make([build(a, false), build(b, !same)]),
                    make([build(a, true), build(b, same)])
                ]);
            }
            default:
                throw new Error('Unknown gate type: ' + node.type);
        }
    }

    /** circuitJSON string in, circuitJSON string out. */
    function convertCircuitJSON(json, gate) {
        if (!json) return json;
        const data = JSON.parse(json);
        for (const key of ['original', 'simplified']) {
            if (data[key]) data[key] = convert(data[key], gate, false);
        }
        return JSON.stringify(data);
    }

    /**
     * Replace the gate list inside the engine's `logic_function` module. The
     * port list and the testbench are kept exactly as the engine wrote them.
     */
    function convertGateVerilog(code, circuitJSON, gate) {
        const root = circuitJSON && JSON.parse(circuitJSON).simplified;
        const module = /(module logic_function\([\s\S]*?output out;[^\n]*\n)[\s\S]*?(endmodule)/;
        if (!code || !root || !root.isGate || !module.test(code)) return code;

        const lines = [], wires = [], seen = new Map();
        const emit = (node, out) => {
            if (!node.isGate) return /^[01]$/.test(node.value) ? `1'b${node.value}` : node.value.toLowerCase();
            const inputs = node.children.map(child => emit(child));
            if (inputs.length === 1) inputs.push(inputs[0]); // tie both pins
            const key = inputs.join(', ');
            if (!out && seen.has(key)) return seen.get(key);
            const name = out || `w${wires.push(0)}`;
            seen.set(key, name);
            lines.push(`${gate.toLowerCase()} g${lines.length + 1}(${name}, ${key});`);
            return name;
        };
        emit(convert(root, gate, false), 'out');

        const decl = wires.length ? `\nwire ${wires.map((_, i) => 'w' + (i + 1)).join(', ')};\n` : '';
        return code.replace(module, (_, head, end) => `${head}${decl}\n${lines.join('\n')}\n${end}`);
    }

    scope.UniversalGates = { convert, convertCircuitJSON, convertGateVerilog };
})(typeof self !== 'undefined' ? self : globalThis);
