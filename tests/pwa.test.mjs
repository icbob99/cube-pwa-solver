import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const root = new URL('../', import.meta.url);
const manifest = JSON.parse(await readFile(new URL('manifest.json', root), 'utf8'));
const swSource = await readFile(new URL('sw.js', root), 'utf8');

test('PWA identities and assets remain distinct in separate GitHub Pages project paths', async () => {
  const identities = [];
  for (const project of ['cube-pwa-solver', 'other-cube']) {
    const base = new URL(`https://example.github.io/${project}/`);
    const start = new URL(manifest.start_url, base);
    // Web App Manifest identity processing: explicit id is origin-relative.
    const identity = manifest.id ? new URL(manifest.id, start.origin) : start;
    identities.push(identity.href);
    assert.equal(start.pathname, `/${project}/`);
    assert.equal(identity.pathname, `/${project}/`);
    for (const icon of manifest.icons) {
      assert.ok(new URL(icon.src, base).pathname.startsWith(`/${project}/`));
      const png = await readFile(new URL(icon.src, root));
      assert.equal(png.readUInt32BE(16), Number(icon.sizes.split('x')[0]));
    }
  }
  assert.notEqual(identities[0], identities[1]);
});

test('both dictionaries cover every diagnostic and static UI label', async () => {
  const ru = JSON.parse(await readFile(new URL('i18n/ru.json', root), 'utf8'));
  const en = JSON.parse(await readFile(new URL('i18n/en.json', root), 'utf8'));
  const flatten = (obj, prefix = '') => Object.entries(obj).flatMap(([key, value]) =>
    typeof value === 'object' ? flatten(value, `${prefix}${key}.`) : [`${prefix}${key}`]);
  assert.deepEqual(flatten(ru).sort(), flatten(en).sort());
  const html = await readFile(new URL('index.html', root), 'utf8');
  for (const [, key] of html.matchAll(/data-i18n(?:-aria)?="([^"]+)"/g)) {
    assert.ok(ru[key] && en[key], key);
  }
  for (const code of ['INVALID_STRUCTURE', 'INCOMPLETE', 'INVALID_COLOR', 'CENTERS_NOT_UNIQUE', 'COLOR_COUNT',
    'INVALID_CORNER', 'INVALID_EDGE', 'CORNER_SET', 'EDGE_SET', 'CORNER_TWIST', 'EDGE_FLIP', 'PERMUTATION_PARITY', 'BASE_ORIENTATION']) {
    assert.ok(ru.errors[code] && en.errors[code], code);
  }
});

test('worker serves its complete static bundle offline and retains other apps caches', async () => {
  // Browser API boundary double; execute the real worker and read actual assets.
  const scope = 'https://example.github.io/cube-pwa-solver/';
  const handlers = {}, storage = new Map();
  const installRequests = [];
  let networkAvailable = true, missingAsset = null;
  const network = async request => {
    if (!networkAvailable) throw new Error('OFFLINE');
    const url = new URL(typeof request === 'string' ? request : request.url, scope);
    const path = url.pathname.slice('/cube-pwa-solver/'.length);
    if (path === missingAsset) throw new Error('MISSING_ASSET');
    return new Response(await readFile(new URL(path || 'index.html', root)));
  };
  const open = async name => {
    if (!storage.has(name)) storage.set(name, new Map());
    const entries = storage.get(name);
    return {
      addAll: async paths => {
        installRequests.push(...paths);
        const responses = await Promise.all(paths.map(path => network(typeof path === 'string' ? new URL(path, scope).href : path)));
        paths.forEach((path, i) => entries.set(typeof path === 'string' ? new URL(path, scope).href : path.url, responses[i]));
      },
      match: async key => entries.get(typeof key === 'string' ? key : key.url)?.clone(),
    };
  };
  storage.set('unrelated-app-cache', new Map());
  storage.set('cube-pwa-solver:https://example.github.io/other-project/:old', new Map());
  const oldCache = `cube-pwa-solver:${scope}:1.3.1`;
  storage.set(oldCache, new Map([[scope, new Response('phase 1.3.1')]]));
  vm.runInNewContext(swSource, {
    URL, Request,
    self: { registration: { scope }, clients: { claim: async () => {} }, addEventListener: (type, fn) => { handlers[type] = fn; } },
    caches: { open, keys: async () => [...storage.keys()], delete: async key => storage.delete(key) },
    fetch: network,
  });
  const lifecycle = async type => {
    let pending;
    handlers[type]({ waitUntil: promise => { pending = promise; } });
    await pending;
  };
  missingAsset = 'lib/three/three.core.min.js';
  await assert.rejects(lifecycle('install'), /MISSING_ASSET/);
  assert.equal(await storage.get(oldCache).get(scope).clone().text(), 'phase 1.3.1');
  missingAsset = null;
  await lifecycle('install');
  assert.ok(installRequests.every(request => request.cache === 'reload'), 'New releases must bypass fresh old HTTP-cache responses');
  // A successful install waits; the old cache survives until actual activation.
  assert.ok(storage.has(oldCache));
  await lifecycle('activate');
  assert.ok(storage.has('unrelated-app-cache'));
  assert.ok(storage.has('cube-pwa-solver:https://example.github.io/other-project/:old'));
  assert.ok(!storage.has(oldCache));
  networkAvailable = false;
  const fetchEvent = async (path, mode = 'cors', method = 'GET') => {
    let response;
    handlers.fetch({ request: { url: new URL(path, scope).href, mode, method }, respondWith: promise => { response = promise; } });
    return response;
  };
  for (const path of ['./', './?from=pwa', './index.html']) {
    const response = await fetchEvent(path, 'navigate');
    assert.match(await response.text(), /id="cube-net"/);
  }
  for (const path of ['js/app.js', 'js/state.js', 'js/notation.js', 'js/validator.js',
    'js/scanner.js', 'js/scanner-colors.js',
    'js/cube3d.js', 'js/guide-3d.js', 'lib/three/three.module.min.js', 'lib/three/three.core.min.js',
    'js/solver-worker.js', 'js/solver-engine.js', 'js/solver-client.js', 'js/guide.js', 'js/guide-session.js', 'js/share-card.js',
    'lib/cubejs/cube.js', 'lib/cubejs/solve.js', 'css/styles.css', 'i18n/ru.json', 'i18n/en.json', 'manifest.json', ...manifest.icons.map(icon => icon.src), 'icons/cube.svg']) {
    const response = await fetchEvent(path);
    assert.equal(response.status, 200, path);
    assert.ok((await response.arrayBuffer()).byteLength > 0, path);
  }
  assert.equal(await fetchEvent('https://example.github.io/other-project/'), undefined);
  assert.equal(await fetchEvent('https://third-party.example/asset.js'), undefined);
  assert.equal(await fetchEvent('js/app.js', 'cors', 'POST'), undefined);
});
