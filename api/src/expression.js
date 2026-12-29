'use strict';

// Pre-processing applied in the API layer, before an expression reaches the engine.
// It gives precise errors and one spelling of NOT, and rejects what the API doesn't offer.

class ExpressionError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

const NAME = /^[A-Za-z]\d*$/;   // A, x, B1, X10

// ---- minterm shorthand: "m(1,2,3)", "M(0,2)", "m(1,3) d(5,7)", "A,B,C: m(1,2) d(0)" -----
// Same grammar as the web app / engine. Parsed and range-checked here so the caller
// gets an error that names the bad term.
const SHORTHAND = /^\s*(?:([A-Za-z0-9_,'\s]+?)\s*:)?\s*(?:([mM])\s*\(([\d,\s]*)\))?\s*(?:[dD]\s*\(([\d,\s]*)\))?\s*$/;
const list = (s) => (s || '').split(/[,\s]+/).filter(Boolean).map(Number);
const uniqSorted = (a) => [...new Set(a)].sort((x, y) => x - y);

function variableNames(spec) {
  let names = spec.includes(',') ? spec.split(',').map((x) => x.trim()) : spec.trim().match(/[A-Za-z]\d*|[^A-Za-z]+/g) || [];
  if (!names.length || names.some((n) => !NAME.test(n)) || new Set(names).size !== names.length) {
    throw new ExpressionError('BAD_VARIABLES', 'Variables must be distinct, each a letter with optional digits, e.g. "A,B,C" or "X1,X0".');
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

// Distinct variable names in an ordinary expression, ignoring the keyword operators.
function variablesIn(expression) {
  const names = expression.replace(/\b(AND|OR|XOR|XNOR|NAND|NOR|NOT)\b/gi, ' ').match(/[A-Za-z]\d*/g) || [];
  return [...new Set(names)].sort();
}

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

  // One spelling of NOT:
  s = s.replace(/([A-Za-z)])\u0305/g, "$1'");        // combining overline  A̅  -> A'
  s = s.replace(/~/g, '!');                           // ~A
  s = s.replace(/\bNOT\b\s*/gi, '!');                 // NOT A

  // Digits after a letter belong to its name. On their own, only the constants 0 and 1 are allowed.
  const bad = s.replace(/[A-Za-z]\d+/g, 'A').match(/[^A-Za-z01\s+*&|^!'()\u00b7=<>-]/u);
  if (bad) {
    const ch = bad[0];
    const hint = /[2-9]/.test(ch) ? ' Digits are only valid as 0/1 constants, after a letter (X10), or inside m(...)/M(...)/d(...).' : '';
    throw new ExpressionError('UNSUPPORTED_CHARACTER', `Unsupported character ${JSON.stringify(ch)}.${hint}`);
  }
  s = s.replace(/\s+/g, ' ').trim();
  const n = variablesIn(s).length;
  if (n > maxVariables) throw new ExpressionError('TOO_MANY_VARIABLES', `Expression uses ${n} variables; this server allows at most ${maxVariables}.`);
  return { expression: s, variableCount: n, kind: 'expression' };
}

module.exports = { prepare, ExpressionError, variablesIn, parseShorthand, termsToShorthand };
