import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const child = spawnSync(process.execPath, ['bin/research.mjs', '--prompt', '研究2024年2月29日的 Python',
  '--source', 'none', '--import', 'examples/public-fixture.json', '--format', 'json'],
{ cwd: root, encoding: 'utf8', timeout: 15000 });
assert.equal(child.status, 0, child.stderr);
const report = JSON.parse(child.stdout);
assert.equal(report.skill, 'lastanytime');
assert.equal(report.lang, 'zh');
assert.equal(report.coverage.spent, 0);
assert.deepEqual(report.evidence.map(item => item.status), ['in_window', 'unknown']);
console.log('lastanytime offline fixture passed');
