import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const original = 'https://www.python.org/downloads/release/python-3120/';
function run(args) {
  const child = spawnSync(process.execPath, ['bin/research.mjs', ...args, '--timeout-ms', '9000', '--format', 'json'],
    { cwd: root, encoding: 'utf8', timeout: 30000 });
  assert.equal(child.status, 0, child.stderr);
  const report = JSON.parse(child.stdout);
  console.log(report.coverage.tasks.map(task => [task.source, task.status, task.resultCount].join(' ')).join('\n'));
  return report;
}

const report = run(['--prompt', 'Research Python 3.12 from October 2, 2023 to October 2, 2023',
  '--source', 'hacker-news', '--url', original]);
assert.equal(report.lang, 'en');
assert.ok(report.evidence.some(row => row.status === 'in_window' && row.url.startsWith('https://news.ycombinator.com/item?')));
if (report.coverage.tasks.some(task => task.url === original && task.status === 'ok')) {
  assert.ok(report.evidence.some(row => row.url === original && /Python 3.12.0/.test(row.title)));
}

const gov = 'https://www.gov.cn/zhengce/content/202508/content_7037861.htm';
const chinese = run(['--prompt', '查询2025年8月26日的人工智能政策', '--query', '人工智能 政策',
  '--timezone', 'Asia/Shanghai', '--source', 'crossref', '--url', gov]);
assert.equal(chinese.lang, 'zh');
assert.ok(chinese.coverage.tasks.some(task => task.source === 'crossref' && task.query === '人工智能 政策'));
assert.ok(chinese.evidence.some(row => row.url === gov && row.publishedDay === '2025-08-26' && row.status === 'in_window'));
console.log('lastanytime English and Chinese public-source smoke passed');
