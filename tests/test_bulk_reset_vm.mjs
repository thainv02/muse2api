import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const load = (f) => import(pathToFileURL(path.join(ROOT, 'web', 'src', 'lib', f)));
const { runBulkResetVm, isLeaseFailure } = await load('bulkResetVm.ts');
const { translateServerMessage } = await load('i18n.ts');

const targets = ['a', 'b', 'c', 'd'].map((id) => ({ id, label: id.toUpperCase() }));

// Harmless failure (VM untouched): continue with the rest, one at a time
{
  let active = 0;
  const seen = [];
  const res = await runBulkResetVm(targets, async (id) => {
    active += 1;
    assert.equal(active, 1, 'resets must run sequentially');
    seen.push(id);
    await new Promise((r) => setTimeout(r, 1));
    active -= 1;
    if (id === 'b') throw new Error('Account requires Meta age verification, reset aborted to protect workspace');
  });
  assert.deepEqual(seen, ['a', 'b', 'c', 'd']);
  assert.equal(res.ok, 3);
  assert.equal(res.failed.length, 1);
  assert.equal(res.notRun, 0);
}

// Lease failures (old VM may be gone): stop immediately, in both languages
for (const raw of [
  'New VM lease rejected (HTTP 403): proxy IP blocked by Muse region check',
  'New VM lease rejected (HTTP 403): verification or region gate',
  'Old VM deleted but new VM was not assigned (HTTP 500)',
  'Proxy request failed during lease-vm (ConnectTimeout)',
]) {
  for (const lang of ['vi', 'en']) {
    const msg = translateServerMessage(raw, lang);
    assert.ok(isLeaseFailure(msg), `not detected (${lang}): ${msg}`);
    const seen = [];
    const res = await runBulkResetVm(targets, async (id) => {
      seen.push(id);
      if (id === 'b') throw new Error(msg);
    });
    assert.deepEqual(seen, ['a', 'b']);
    assert.equal(res.notRun, 2);
  }
}

for (const raw of [
  'Account requires Meta age verification, reset aborted to protect workspace',
  'Muse refused VM reset',
  'Switch to a healthy supported-region proxy before resetting VM',
]) {
  for (const lang of ['vi', 'en']) assert.ok(!isLeaseFailure(translateServerMessage(raw, lang)), raw);
}

console.log('bulk reset VM tests passed');
