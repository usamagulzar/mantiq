/**
 * Runs the BreadWeaver engine, which finds the chips and the wiring for a function.
 * It has its own worker because one search takes seconds and must not hold up the
 * main engine. The page stops a search by ending this worker.
 *
 *   Main → Worker:  { text, seconds, stock }   the function as a BreadWeaver circuit file, and
 *                   the chips it may use, like "7400:2 7404:1", or "" for any
 *   Worker → Main:  { board }           the finished board, or { error }. When the chips are not
 *                   enough it is { error, stock: { impossible, add } }
 */
'use strict';

const ready = new Promise((resolve, reject) => {
    self.Module = {
        locateFile: (path) => path + '?v=2.8.0',
        onRuntimeInitialized: resolve,
        onAbort: reject
    };
});

importScripts('./breadweaver.js?v=2.8.0');

onmessage = async ({ data }) => {
    try {
        await ready;
        const ptr = Module.ccall('bw_solve', 'number', ['string', 'number', 'string'], [data.text, data.seconds, data.stock || '']);
        const answer = JSON.parse(Module.UTF8ToString(ptr));
        Module._free(ptr);
        postMessage(answer.stock ? { error: answer.error, stock: { impossible: answer.impossible, add: answer.add } }
            : answer.error ? { error: answer.error } : { board: answer });
    } catch (err) {
        postMessage({ error: String((err && err.message) || err) });
    }
};
