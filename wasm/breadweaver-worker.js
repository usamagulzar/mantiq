/**
 * Runs the BreadWeaver engine, which finds the chips and the wiring for a function.
 * It has its own worker because one search takes seconds and must not hold up the
 * main engine. The page stops a search by ending this worker.
 *
 *   Main → Worker:  { text, seconds }   the function as a BreadWeaver circuit file
 *   Worker → Main:  { board }           the finished board, or { error }
 */
'use strict';

const ready = new Promise((resolve, reject) => {
    self.Module = {
        locateFile: (path) => path + '?v=2.7.0',
        onRuntimeInitialized: resolve,
        onAbort: reject
    };
});

importScripts('./breadweaver.js?v=2.7.0');

onmessage = async ({ data }) => {
    try {
        await ready;
        const ptr = Module.ccall('bw_solve', 'number', ['string', 'number'], [data.text, data.seconds]);
        const answer = JSON.parse(Module.UTF8ToString(ptr));
        Module._free(ptr);
        postMessage(answer.error ? { error: answer.error } : { board: answer });
    } catch (err) {
        postMessage({ error: String((err && err.message) || err) });
    }
};
