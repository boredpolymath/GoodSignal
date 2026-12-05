const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const app = readFileSync(path.join(__dirname, '../app.js'), 'utf8');

function loadApp() {
  const indexedDB = { open: () => ({}) };
  const context = vm.createContext({
    document: { addEventListener() {} },
    indexedDB,
    location: { hash: '' },
    window: { indexedDB, addEventListener() {}, matchMedia: () => ({ matches: false }) },
  });
  vm.runInContext(app, context);
  return vm.runInContext('({ valid, guideHistoryMarkup })', context);
}

function makeDevice(index = 0) {
  return { id: `display-${index}`, category: 'tv', nickname: '', manufacturer: 'Example', model: 'Display', progress: {} };
}

function makeBackup(devices) {
  return { schemaVersion: 1, devices };
}

test('valid prior history survives while invalid history cannot be restored from a backup', () => {
  const { valid, guideHistoryMarkup } = loadApp();
  const device = makeDevice();
  const previousStep = {
    step: { id: 'old-check', title: 'Older guide step' },
    progress: { status: 'complete', note: 'Reviewed safely.' },
    removedIn: '2.0',
  };
  device.guideHistory = [previousStep];
  assert.match(guideHistoryMarkup(valid(makeBackup([device]))[0]), /Reviewed safely/);
  device.guideHistory.push(null);
  assert.throws(() => valid(makeBackup([device])), /invalid guide history/);
  const [localCopy] = valid(makeBackup([device]), { fromStorage: true });
  assert.equal(localCopy.guideHistory.length, 2);
  assert.match(guideHistoryMarkup(localCopy), /Previous guide steps and saved progress \(1\)/);
});

test('historical inventories above the creation limit stay accessible', () => {
  const { valid } = loadApp();
  const devices = Array.from({length: 501}, (_, index) => makeDevice(index));
  assert.equal(valid(makeBackup(devices.slice(0, 500))).length, 500);
  assert.throws(() => valid(makeBackup(devices)), /up to 500 devices/);
  assert.equal(valid(makeBackup(devices), { fromStorage: true }).length, 501);
});
