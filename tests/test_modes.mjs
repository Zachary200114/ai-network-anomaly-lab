// Render the actual React entry under both Vite modes to prevent accidentally
// shipping hosted controls to the original Docker dashboard (or vice versa).
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../web-dashboard/', import.meta.url));
const require = createRequire(new URL('../web-dashboard/package.json', import.meta.url));
const { createServer } = await import(require.resolve('vite'));
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

for (const mode of ['development', 'production', 'hosted']) {
  const server = await createServer({ root, mode, server: { middlewareMode: true, hmr: false }, optimizeDeps: { noDiscovery: true, include: [] }, appType: 'custom' });
  try {
    const { default: App } = await server.ssrLoadModule('/src/App.jsx');
    const html = renderToStaticMarkup(React.createElement(App));
    assert.ok(html.includes('AI Network Anomaly Lab Dashboard'));
    assert.ok(html.includes('Recent Alerts'));
    assert.ok(html.includes('Recent Events'));
    assert.equal(html.includes('Generate normal traffic'), mode === 'hosted');
    assert.equal(html.includes('Submit a custom flow'), mode === 'hosted');
    assert.equal(html.includes('kept in this browser'), mode === 'hosted');
    console.log(`${mode}: original dashboard rendered; hosted controls ${mode === 'hosted' ? 'enabled' : 'absent'}`);
  } finally {
    await server.close();
  }
}
