// The app's files must all ask for the same release, or a browser can mix two of them.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '../..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('every file asks for the release in sw.js, and offline storage has all of them', () => {
  const sw = read('sw.js');
  const version = sw.match(/VERSION = '([\d.]+)'/)[1];
  const wanted = [];
  for (const [file, folder] of [['app.html', ''], ['js/worker-bridge.js', ''], ['wasm/mantiq-worker.js', 'wasm/'],
    ['js/breadboard.js', ''], ['wasm/breadweaver-worker.js', 'wasm/']]) {
    const uses = [...read(file).matchAll(/([\w./-]*)(?:'\s*\+\s*)?\?v=([\d.]+)|path \+ '\?v=([\d.]+)/g)];
    assert.ok(uses.length, file);
    for (const [, name, a, b] of uses) {
      assert.equal(a ?? b, version, `${file} ${name ?? ''}`);
      if (name) wanted.push(path.posix.normalize(folder + name));
    }
  }
  const stored = [...sw.matchAll(/`\.\/([^`?]+)\?v=\$\{VERSION\}`/g)].map((m) => m[1]);
  for (const file of stored) assert.ok(fs.existsSync(path.join(root, file)), file);
  for (const file of [...wanted, 'wasm/index.wasm', 'wasm/breadweaver.wasm']) assert.ok(stored.includes(file), `${file} is not stored`);
});
