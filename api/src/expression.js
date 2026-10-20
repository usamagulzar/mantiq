'use strict';

// Pre-processing applied in the API layer, before an expression reaches the engine.
// The compiled engine silently mis-handles several things its docs say it supports
// (see README "Known engine issues"), so we normalize or reject them here.

class ExpressionError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

const LETTERS = /^[A-Za-z]$/;

// ---- minterm shorthand: "m(1,2,3)", "M(0,2)", "m(1,3) d(5,7)", "A,B,C: m(1,2) d(0)" -----
// Same grammar as the web app / engine. Parsed and range-checked here because the engine
// returns garbage for out-of-range terms (e.g. "A,B: m(5)").
const SHORTHAND = /^\s*(?:([A-Za-z0-9_,'\s]+?)\s*:)?\s*(?:([mM])\s*\(([\d,\s]*)\))?\s*(?:[dD]\s*\(([\d,\s]*)\))?\s*$/;
const list = (s) => (s || '').split(/[,\s]+/).filter(Boolean).map(Number);
const uniqSorted = (a) => [...new Set(a)].sort((x, y) => x - y);

function variableNames(spec) {
  let names = spec.includes(',') ? spec.split(',').map((x) => x.trim()) : /^[A-Za-z]+$/.test(spec.trim()) ? spec.trim().split('') : [spec.trim()];
  if (!names.length || names.some((n) => !LETTERS.test(n)) || new Set(names).size !== names.length) {
    throw new ExpressionError('BAD_VARIABLES', 'Variables must be distinct single letters, e.g. "A,B,C".');
  }
  return names;
}

// Returns null if `s` is not shorthand, else { canonical, n, names }.
function parseShorthand(s, maxVariables = 6) {
  const m = SHORTHAND.exec(s);
  if (!m || (m[2] === undefined && m[4] === undefined)) return null;
  const names = m[1] !== undefined ? variableNames(m[1]) : null;
  const terms = uniqSorted(list(m[3])), dc = uniqSorted(list(m[4]));
  const all = [...terms, ...dc];
  if (!all.length) throw new ExpressionError('EMPTY_TERMS', 'Provide at least one term.');
  const max = Math.max(...all);
  const n = names ? names.length : Math.max(1, max.toString(2).length);
  if (n > maxVariables) {
    throw new ExpressionError('TOO_MANY_VARIABLES', `This needs ${n} variables; this server allows at most ${maxVariables}.`);
  }
  if (max >= 2 ** n) {
    throw new ExpressionError('TERM_OUT_OF_RANGE', `Term ${max} is out of range for ${n} variable${n === 1 ? '' : 's'} (valid: 0..${2 ** n - 1}).`);
  }
  const both = terms.filter((t) => dc.includes(t));
  if (both.length) throw new ExpressionError('OVERLAPPING_TERMS', `Term(s) ${both.join(', ')} are listed as both required and don't-care.`);
  const kind = m[2] || null;
  const canonical = [
    names ? names.join(',') + ':' : '',
    kind && terms.length ? `${kind}(${terms.join(',')})` : '',
    dc.length ? `d(${dc.join(',')})` : '',
  ].filter(Boolean).join(' ');
  return { canonical, n, names };
}

// Structured input -> shorthand string. `variables` may be a count (3), letters ("ABC"),
// "A,B,C" or an array.
function termsToShorthand({ minterms, maxterms, dontCares, variables }) {
  let names = null;
  if (variables !== undefined && variables !== '') {
    if (typeof variables === 'number' || /^\d+$/.test(String(variables))) {
      const n = Number(variables);
      if (!Number.isInteger(n) || n < 1 || n > 6) throw new ExpressionError('BAD_VARIABLES', '`variables` as a number must be 1..6.');
      names = 'ABCDEF'.slice(0, n).split('');
    } else if (Array.isArray(variables)) names = variableNames(variables.join(','));
    else names = variableNames(String(variables));
  }
  return [
    names ? names.join(',') + ':' : '',
    maxterms ? `M(${maxterms.join(',')})` : minterms ? `m(${minterms.join(',')})` : '',
    dontCares ? `d(${dontCares.join(',')})` : '',
  ].filter(Boolean).join(' ');
}

// Distinct variable letters in an ordinary expression, ignoring the keyword operators.
function variableLetters(expression) {
  const letters = expression.replace(/\b(AND|OR|XOR|XNOR)\b/gi, ' ').match(/[A-Za-z]/g) || [];
  return [...new Set(letters)].sort();
}

// Characters the engine understands: letters, constants 0/1, operators, parens, whitespace.
const ALLOWED = /^[A-Za-z01\s+*&|^!'()\u00b7=<>-]+$/;

// -> { expression, variableCount, kind: 'terms'|'expression' }
function prepare(raw, { maxVariables = 6 } = {}) {
  let s = String(raw).trim().replace(/[\t\r\n]+/g, ' ');
  // Any other control char (e.g. NUL) would be silently truncated by the engine's C strings.
  if (/[\u0000-\u001f\u007f]/.test(s)) throw new ExpressionError('UNSUPPORTED_CHARACTER', 'Expression contains a control character.');

  const sh = parseShorthand(s, maxVariables);
  if (sh) return { expression: sh.canonical, variableCount: sh.n, kind: 'terms' };

  if (/\bKMAP\b/i.test(s)) {
    throw new ExpressionError('KMAP_NOT_SUPPORTED', 'KMAP(...) is a UI-only shorthand. Send an expression or minterms instead.');
  }

  // Notations the README documents but the engine gets wrong:
  s = s.replace(/([A-Za-z)])\u0305/g, "$1'");        // combining overline  A̅  -> A'
  s = s.replace(/~/g, '!');                           // ~A   (engine returns A)
  s = s.replace(/\bNOT\b\s*/gi, '!');                 // NOT A (engine reads N·O·T·A)

  const bad = s.match(/[^A-Za-z01\s+*&|^!'()\u00b7=<>-]/u);
  if (bad || !ALLOWED.test(s)) {
    const ch = bad ? bad[0] : '?';
    const hint = /[2-9]/.test(ch) ? ' Digits are only valid as 0/1 constants or inside m(...)/M(...)/d(...).' : '';
    throw new ExpressionError('UNSUPPORTED_CHARACTER', `Unsupported character ${JSON.stringify(ch)}.${hint}`);
  }
  s = s.replace(/\s+/g, ' ').trim();
  const n = variableLetters(s).length;
  if (n > maxVariables) throw new ExpressionError('TOO_MANY_VARIABLES', `Expression uses ${n} variables; this server allows at most ${maxVariables}.`);
  return { expression: s, variableCount: n, kind: 'expression' };
}

module.exports = { prepare, ExpressionError, variableLetters, parseShorthand, termsToShorthand };
