const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const worker = readFileSync(path.join(__dirname, '../sw.js'), 'utf8');

test('offline preparation repairs the same scoped cache that handles navigation', async () => {
  const scope = 'https://example.test/GoodSignal/';
  const prefix = `good-signal:${scope}:`;
  const sibling = 'good-signal:https://example.test/other/:shell-v72';
  const previous = prefix + 'shell-v71';
  const stores = new Map([[sibling, new Map()], [previous, new Map()]]);
  const listeners = new Map();
  let status = 200;
  vm.runInNewContext(worker, {
    self: {
      registration: { scope },
      clients: { claim: async () => {} },
      addEventListener: (type, listener) => listeners.set(type, listener),
    },
    URL, Request, Response,
    fetch: async () => new Response('network', { status }),
    caches: {
      keys: async () => [...stores.keys()],
      delete: async key => stores.delete(key),
      async open(key) {
        assert(key.startsWith(prefix));
        if (!stores.has(key)) stores.set(key, new Map());
        const store = stores.get(key);
        return {
          async addAll(files) {
            for (const file of files) store.set(file.url, new Response('offline ' + file.url));
          },
          async match(file) {
            return store.get(typeof file === 'string' ? file : file.url)?.clone();
          },
          async put(file, response) { store.set(file.url, response); },
        };
      },
    },
  });

  function dispatch(type, options = {}) {
    let result;
    const capture = promise => { result = promise; };
    listeners.get(type)({ ...options, waitUntil: capture, respondWith: capture });
    return result;
  }
  await dispatch('install');
  await dispatch('activate');
  assert(stores.has(sibling));
  assert(!stores.has(previous));

  function request(url, mode = 'same-origin') {
    return dispatch('fetch', { request: { url, mode, method: 'GET' } });
  }
  assert.equal(request('https://example.test/other/'), undefined);
  const catalog = scope + 'guide-catalog.json';
  status = 503;
  assert.equal(await (await request(catalog)).text(), 'offline ' + catalog);

  const shell = [...stores.keys()].find(key => key.startsWith(prefix));
  stores.delete(shell);
  let prepared;
  function prepare(allowDownload) {
    return dispatch('message', {
      data: { type: 'PREPARE_OFFLINE', allowDownload },
      ports: [{ postMessage: result => { prepared = result; } }],
    });
  }
  await prepare(false);
  assert.equal(prepared, false);
  await prepare(true);
  assert.equal(prepared, true);
  assert.equal(await (await request(scope, 'navigate')).text(), 'offline ' + scope + 'index.html');
});
