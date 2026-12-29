/**
 * proof-view.js
 * The Algebraic Proof panel: the steps, the laws the proof may use, and other
 * ways to the same answer. The engine finds the proofs (mantiq_getProofJSON).
 */

// Same order as `enum class Law` in the engine: position = bit in the law mask.
const PROOF_LAWS = [
    { name: 'Identity & constants', formula: 'A + 0 = A,  A + 1 = 1' },
    { name: 'Complement', formula: "A + A' = 1,  AA' = 0" },
    { name: 'Idempotent', formula: 'A + A = A' },
    { name: 'Double negation', formula: "A'' = A" },
    { name: "De Morgan", formula: "(AB)' = A' + B'" },
    { name: 'Distributive', formula: 'A(B + C) = AB + AC' },
    { name: 'Absorption', formula: 'A + AB = A' },
    { name: 'Redundant literal', formula: "A + A'B = A + B" },
    { name: 'Combining', formula: "AB + AB' = A" },
    { name: 'Consensus', formula: "AB + A'C + BC = AB + A'C" },
    { name: 'XOR & implication', formula: "A ⊕ B = AB' + A'B" }
];
const ALL_PROOF_LAWS = (1 << PROOF_LAWS.length) - 1;

let _proofLaws = ALL_PROOF_LAWS;
let _proofWay = 0;       // which of the ways is shown
let _proofWaysOf = '';   // the proof data that choice belongs to

function setProofLaws(mask) {
    _proofLaws = mask & ALL_PROOF_LAWS;
    renderLawPicker();
    const body = document.getElementById('alg-body');
    if (body && _state.proofJSON) body.classList.add('is-updating');
    Module.ccall('mantiq_setProofLaws', null, ['number'], [_proofLaws]);
}

function renderLawPicker() {
    const list = document.getElementById('proof-law-list');
    const button = document.getElementById('proof-laws-btn');
    if (!list || !button) return;
    list.innerHTML = PROOF_LAWS.map((law, i) => {
        const on = !!(_proofLaws >> i & 1);
        return `<button type="button" class="law-chip" data-law="${i}" aria-pressed="${on}" title="${escapeHtml(law.formula)}">${escapeHtml(law.name)}</button>`;
    }).join('');
    const count = PROOF_LAWS.filter((_, i) => _proofLaws >> i & 1).length;
    button.classList.toggle('is-limited', count < PROOF_LAWS.length);
    button.querySelector('span').textContent = count < PROOF_LAWS.length ? `Laws ${count}/${PROOF_LAWS.length}` : 'Laws';
}

function _proofStepHtml(step) {
    return `
        <div class="algebraic-step" data-rule="${escapeHtml(step.rule)}" data-law="${step.law}" data-expr="${escapeHtml(step.text)}" title="See how this law works">
            <div class="alg-expr">${formatExprHtml(step.text)}</div>
            <div class="alg-reason">
                <span class="alg-note">${step.note ? formatExprHtml(step.note) : ''}</span>
                <span class="alg-rule">${escapeHtml(step.rule.replace(/ \((SOP Expansion|POS Factorization)\)$/, ''))}</span>
            </div>
        </div>`;
}

/** Fills the panel. Returns false when this input can have no proof (minterm lists, KMAP). */
function renderProofPanel() {
    const body = document.getElementById('alg-body');
    const ways = document.getElementById('proof-ways');
    const picker = document.getElementById('proof-laws');
    const given = (_state.expression || (elements.input && elements.input.value) || '').trim();
    body.classList.remove('is-updating');
    body.dataset.rawProof = '';
    ways.innerHTML = '';
    if (!given || _isShorthandInput(given)) {
        body.innerHTML = '';
        return false;
    }

    let proof = null;
    try { proof = JSON.parse(_state.proofJSON || 'null'); } catch (_) {}
    if (!proof) {
        body.innerHTML = '<div class="solution-empty thinking-spinner"><span class="thinking-dots">Thinking</span></div>';
        return true;
    }

    if (_proofWaysOf !== _state.proofJSON) {
        _proofWaysOf = _state.proofJSON;
        _proofWay = 0;
        body.scrollTop = 0;
    }
    const way = proof.ways[_proofWay];
    const steps = way ? way.steps : proof.partial;
    if (proof.ways.length > 1) {
        ways.innerHTML = proof.ways.map((w, i) => {
            const label = w.without < 0 ? 'Easiest' : `No ${PROOF_LAWS[w.without].name.toLowerCase()}`;
            return `<button type="button" class="proof-way" data-way="${i}" aria-pressed="${i === _proofWay}">${escapeHtml(label)} <small>${w.steps.length}</small></button>`;
        }).join('');
    }

    let shown = given;
    if (typeof applySymbolReplacements === 'function') {
        shown = applySymbolReplacements(shown).replace(/\bXNOR\b/gi, '⊙').replace(/\bXOR\b/gi, '⊕').replace(/\bNOR\b/gi, '⊽').replace(/\bOR\b/gi, '+').replace(/\bNOT\b/gi, '!');
    }
    let html = `
        <div class="algebraic-step no-rule-dialog" data-rule="Given" data-expr="${escapeHtml(shown)}">
            <div class="alg-expr">${formatExprHtml(shown)}</div>
            <div class="alg-reason"><span class="alg-note"></span><span class="alg-rule is-quiet">Given</span></div>
        </div>` + steps.map(_proofStepHtml).join('');

    if (way && !steps.length) {
        html += '<div class="proof-message">This is already in its simplest form.</div>';
    } else if (!way) {
        const names = proof.needs.map(i => PROOF_LAWS[i].name);
        html = `
            <div class="proof-message">
                <strong>No proof found with only these laws.</strong>
                ${steps.length ? 'The steps below are as close as it got.' : 'None of them led anywhere from here.'}
                ${names.length ? `<button type="button" class="proof-allow" data-laws="${proof.needs.join(',')}">Also allow ${escapeHtml(names.join(', '))}</button>` : ''}
            </div>` + html;
    }
    body.innerHTML = html;
    if (picker) renderLawPicker();

    body.dataset.rawProof = [shown, ...steps.map(s => `= ${s.text}    [${s.rule}]`)].join('\n') +
        (way ? '' : '\n(not finished: no proof found with the chosen laws)');
    return true;
}

document.addEventListener('click', (e) => {
    const chip = e.target.closest('.law-chip');
    if (chip) return setProofLaws(_proofLaws ^ (1 << Number(chip.dataset.law)));

    const way = e.target.closest('.proof-way');
    if (way) {
        _proofWay = Number(way.dataset.way);
        renderProofPanel();
        document.getElementById('alg-body').scrollTop = 0;
        return;
    }
    const allow = e.target.closest('.proof-allow');
    if (allow) return setProofLaws(allow.dataset.laws.split(',').reduce((mask, i) => mask | 1 << Number(i), _proofLaws));

    if (e.target.closest('#proof-laws-btn')) {
        const picker = document.getElementById('proof-laws');
        picker.hidden = !picker.hidden;
        document.getElementById('proof-laws-btn').setAttribute('aria-expanded', String(!picker.hidden));
        return;
    }
    if (e.target.closest('#proof-laws-all')) return setProofLaws(ALL_PROOF_LAWS);
    if (e.target.closest('#proof-laws-none')) return setProofLaws(0);
});
renderLawPicker();
