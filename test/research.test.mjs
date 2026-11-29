import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { markDown } from '../lib/cli.mjs';
import { localDate, parsePrompt, publicationDay, slices, windowFor } from '../lib/dates.mjs';
import { collect, normalizeImport, reportFor, setup, signature } from '../lib/research.mjs';
import { allowedByRobots, pageMetadata, safeUrl, sourceDefinitions } from '../lib/sources.mjs';

const now = new Date('2024-03-01T02:30:00Z');
const config = (options = {}, name = 'global', env = {}) => setup({ topic: 'Python runtime',
  asOf: '2024-03-01', ...options }, name, env, now);
const imported = (url, overrides = {}) => ({
  source: 'authorized', public: true, basis: 'Synthetic fixture', url,
  title: 'Python runtime performance changes', published: '2024-02-29', ...overrides,
});
const json = (body, init) => new Response(JSON.stringify(body), init);

test('recent days, leap day, inclusive single day and dates across DST', () => {
  assert.equal(localDate(now, 'America/Los_Angeles'), '2024-02-29');
  assert.equal(localDate(now, 'Asia/Shanghai'), '2024-03-01');
  assert.deepEqual(windowFor({ days: '1' }, 'America/Los_Angeles', now),
    { from: '2024-02-29', to: '2024-02-29', asOf: '2024-02-29' });
  assert.deepEqual(windowFor({ from: '2024-02-29', to: '2024-02-29' }, 'UTC', now),
    { from: '2024-02-29', to: '2024-02-29', asOf: '2024-03-01' });
  assert.equal(publicationDay('2024-03-10T07:59:59Z', 'America/Los_Angeles'), '2024-03-09');
  assert.equal(publicationDay('2024-03-10T08:00:00Z', 'America/Los_Angeles'), '2024-03-10');
  assert.equal(publicationDay('2024-03-10T08:00:00', 'America/Los_Angeles'), null);
  assert.equal(publicationDay('2024-02-30T08:00:00Z', 'UTC'), null);
  assert.equal(publicationDay('2024-02-29', 'America/Los_Angeles'), '2024-02-29');
  assert.throws(() => windowFor({ days: '0' }, 'UTC', now), /positive integer/);
  assert.throws(() => windowFor({ days: '2.5' }, 'UTC', now), /positive integer/);
  assert.throws(() => windowFor({ from: '2023-02-29', to: '2023-03-01' }, 'UTC', now), /Invalid Gregorian/);
  assert.throws(() => windowFor({ from: '2024-03-01', to: '2024-02-29' }, 'UTC', now), /ordered/);
  assert.throws(() => windowFor({ days: '1' }, 'fake/zone', now), /time zone/i);
});

test('long window, historical shards, unlimited date mode and civil calendar boundary', () => {
  assert.equal(windowFor({ days: '5000' }, 'UTC', now).from, '2010-06-24');
  assert.equal(windowFor({ from: '0001-01-01', to: '1700-08-19' }, 'UTC', now).from, '0001-01-01');
  assert.throws(() => windowFor({ days: '99999999999999999999' }, 'UTC', now), /year 0001/);
  const history = windowFor({ from: '1900-01-01', to: '1900-03-15' }, 'UTC', now);
  assert.deepEqual([...slices(history, 30)], [
    { from: '1900-02-14', to: '1900-03-15' }, { from: '1900-01-15', to: '1900-02-13' },
    { from: '1900-01-01', to: '1900-01-14' },
  ]);
  assert.deepEqual([...slices(windowFor({ allTime: true }, 'UTC', now), 30)], [{ from: null, to: null }]);
});

test('Chinese and English prompts, named dates, relative dates and conflicting expressions', () => {
  assert.deepEqual(parsePrompt('研究最近90天的 Python'), { topic: 'Python', days: '90' });
  assert.deepEqual(parsePrompt('Research Python over the past 90 days'), { topic: 'Python', days: '90' });
  assert.deepEqual(parsePrompt('查找2024年2月29日至2024年3月2日的技术新闻'),
    { topic: '技术新闻', from: '2024-02-29', to: '2024-03-02' });
  assert.deepEqual(parsePrompt('Research Python from February 29, 2024 to Mar. 2, 2024'),
    { topic: 'Python', from: '2024-02-29', to: '2024-03-02' });
  assert.deepEqual(parsePrompt('从 2024-02-29 到 2024-03-01 查询小红书笔记'),
    { topic: '小红书笔记', from: '2024-02-29', to: '2024-03-01' });
  assert.deepEqual(parsePrompt('Research Python between 2024-02-29 and 2024-03-01'),
    { topic: 'Python', from: '2024-02-29', to: '2024-03-01' });
  assert.deepEqual(parsePrompt('查询昨天的 Python'), { topic: 'Python', relative: -1 });
  assert.deepEqual(parsePrompt('研究不限时间的遥感'), { topic: '遥感', allTime: true });
  assert.throws(() => parsePrompt('Research Python last -1 days'), /positive/);
  assert.throws(() => parsePrompt('研究最近1.5天的陨石'), /positive/);
  assert.throws(() => parsePrompt('研究昨天最近7天的相机'), /Multiple/);
});

test('request budget, partial date coverage and resume advance to unattempted shards', async () => {
  const options = config({ source: ['hacker-news'], days: '90', budget: '1' });
  const fetcher = async () => json({ hits: [], nbPages: 0 });
  const initial = await collect(options, { env: {}, fetcher });
  const initialReport = reportFor(options, initial);
  assert.equal(initial.spent, 1);
  assert.equal(initial.budgetStopped, true);
  assert.deepEqual(initialReport.coverage.publication.sampled, [{ from: '2024-02-01', to: '2024-03-01' }]);
  assert.deepEqual(initialReport.coverage.publication.uncovered, [{ from: '2023-12-03', to: '2024-01-31' }]);
  const resumed = await collect({ ...options, budget: 2 }, { env: {}, fetcher, ledger: initial.ledger });
  assert.equal(resumed.spent, 2);
  assert.equal(resumed.budgetStopped, false);
  assert.equal(Object.values(resumed.ledger).length, 3);
  assert.deepEqual(reportFor(options, resumed).coverage.publication.uncovered, []);
});

test('rate limiting, timeouts, partial failure and durable Retry-After', async () => {
  const options = config({ days: '40', budget: '6', timeout: '30', query: ['runtime'] });
  let hnCalls = 0;
  let crossrefCalls = 0;
  let prior;
  const broken = await collect(options, { env: {},
    save: async ledger => { prior = JSON.parse(JSON.stringify(ledger)); },
    fetcher: async (url, { signal }) => {
      if (url.hostname === 'hn.algolia.com') {
        hnCalls++;
        return json({}, { status: 429, headers: { 'Retry-After': '30' } });
      }
      crossrefCalls++;
      if (crossrefCalls === 1) await sleep(200, undefined, { signal });
      return json({ message: { items: [], 'total-results': 0 } });
    },
  });
  assert.equal(hnCalls, 1);
  const entries = Object.values(prior);
  assert.ok(entries.some(entry => entry.status === 'timeout'));
  assert.ok(entries.some(entry => entry.status === 'ok'));
  assert.ok(entries.some(entry => entry.status === 'rate_limited' && entry.retryAt > Date.now()));
  assert.deepEqual(broken.paused, ['hacker-news']);
  const resumed = await collect(options, { env: {}, ledger: prior, fetcher: async url => {
    assert.equal(url.hostname, 'api.crossref.org');
    return json({ message: { items: [], 'total-results': 0 } });
  } });
  assert.equal(resumed.calls, 1);
  assert.deepEqual(reportFor(options, resumed).coverage.publication.uncovered, []);
});

test('independent providers overlap while each provider stays serial', async () => {
  const options = config({ days: '60', budget: '4', source: ['hacker-news', 'crossref'] });
  const running = new Set();
  let concurrent = 0;
  await collect(options, { env: {}, fetcher: async url => {
    assert.equal(running.has(url.hostname), false);
    running.add(url.hostname);
    concurrent = Math.max(concurrent, running.size);
    await sleep(10);
    running.delete(url.hostname);
    return url.hostname === 'hn.algolia.com' ? json({ hits: [] }) : json({ message: { items: [] } });
  } });
  assert.equal(concurrent, 2);
});

test('new shards precede retried failures and successful calls are not duplicated', async () => {
  const options = config({ days: '40', source: ['hacker-news'], budget: '1' });
  const initial = await collect(options, { env: {}, fetcher: async () => { throw new Error('network down'); } });
  const result = await collect(options, { env: {}, ledger: initial.ledger, fetcher: async () => json({ hits: [] }) });
  assert.equal(Object.values(result.ledger).length, 2);
  assert.deepEqual(reportFor(options, result).coverage.publication.sampled, [{ from: '2024-01-22', to: '2024-01-31' }]);
  const again = await collect(options, { env: {}, ledger: result.ledger, fetcher: async () => json({ hits: [] }) });
  assert.deepEqual(reportFor(options, again).coverage.publication.uncovered, []);
});

test('deduplicated and conflicting dates, independent comparisons, index separation and citation consistency', async () => {
  const options = config({ from: '2024-02-29', to: '2024-02-29', source: ['none'] });
  const sources = normalizeImport([
    imported('https://example.com/python?utm_source=one'),
    imported('https://example.com/python#tracking', { published: '2024-02-29T20:00:00Z' }),
    imported('https://example.org/python', { title: 'Python runtime performance evaluation' }),
    imported('https://example.co/python', { title: 'Python runtime performance changes' }),
    imported('https://example.net/index', { source: 'public-index', indexed: '2024-02-29T12:34:00Z' }),
    imported('https://example.net/outside', { published: '2024-02-28' }),
    imported('https://example.net/conflict'),
    imported('https://example.net/conflict', { published: '2024-03-01' }),
  ], {});
  const report = reportFor(options, await collect(options, { env: {} }), sources);
  assert.equal(report.evidence.length, 6);
  assert.equal(report.evidence.filter(row => row.url === 'https://example.com/python').length, 1);
  const original = report.evidence.find(row => row.url.includes('example.com'));
  assert.equal(original.observations.length, 2);
  assert.ok(original.relatedEvidence.includes(report.evidence.find(row => row.url.includes('example.org')).id));
  assert.ok(!original.relatedEvidence.includes(report.evidence.find(row => row.url.includes('example.co/')).id));
  assert.equal(report.evidence.find(row => row.url.endsWith('/index')).status, 'unknown');
  assert.equal(report.evidence.find(row => row.url.endsWith('/outside')).status, 'outside');
  assert.equal(report.evidence.find(row => row.url.endsWith('/conflict')).status, 'conflicting');
  const markdown = markDown(report);
  assert.match(markdown, /Indexed · 2024-02-29T12:34:00Z/);
  for (const row of report.evidence) {
    assert.ok(markdown.includes(row.id) && markdown.includes('](<' + row.url + '>)'));
    for (const id of row.relatedEvidence) assert.ok(report.evidence.some(candidate => candidate.id === id));
  }
  const repeated = reportFor(options, await collect(options, { env: {} }), sources.toReversed());
  assert.deepEqual(repeated.evidence, report.evidence);
});

test('Chinese priority, expansions, locale, and failure coverage without credentials', async () => {
  const options = config({ topic: '国产相机', asOf: '2024-03-01' }, 'china');
  assert.equal(options.zone, 'Asia/Shanghai');
  assert.equal(options.window.from, '2024-02-01');
  assert.deepEqual(options.queries, ['国产相机', '国产相机 实测 亲测', '国产相机 使用体验 评测']);
  assert.throws(() => config({ lang: 'en' }, 'china'), /仅支持/);
  const collected = await collect(options, { env: {}, fetcher: async () => json({ message: { items: [] } }) });
  const report = reportFor(options, collected);
  assert.deepEqual(Object.keys(report.coverage.platforms), ['xiaohongshu', 'douyin', 'bilibili', 'zhihu', 'weibo', 'wechat']);
  assert.equal(report.coverage.platforms.xiaohongshu.index.available, false);
  assert.equal(report.coverage.platforms.douyin.official.available, false);
  assert.match(markDown(report), /小红书/);
});

test('Brave index timestamps and official Douyin payload stay in separate lanes', async () => {
  const env = { BRAVE_SEARCH_API_KEY: 'fixture-brave-key', DOUYIN_DEVICE_ID: '3141592653589793238',
    DOUYIN_ACCESS_TOKEN: 'fixture-douyin-secret' };
  const options = config({ topic: '国产相机', source: ['douyin-official', 'brave-web'], budget: '2' }, 'china', env);
  const collected = await collect(options, { env, fetcher: async (url, { headers }) => {
    if (url.hostname === 'open.douyin.com') {
      assert.equal(url.pathname, '/dy_open_api/v1/search/video/');
      assert.equal(url.searchParams.get('device_id'), env.DOUYIN_DEVICE_ID);
      assert.equal(url.searchParams.get('cursor'), '0');
      assert.equal(headers['access-token'], env.DOUYIN_ACCESS_TOKEN);
      const create_time = Date.parse('2024-02-28T20:00:00Z') / 1000;
      return json({ err_no: 0, data: { data: { has_more: true, video_list: [
        { item_id: '12345', title: '国产相机真实样例', create_time,
          high_quality_text: 'secret ' + env.DOUYIN_ACCESS_TOKEN },
      ] } } });
    }
    assert.equal(headers['X-Subscription-Token'], env.BRAVE_SEARCH_API_KEY);
    assert.match(url.searchParams.get('q'), /site:xiaohongshu\.com$/);
    assert.equal(url.searchParams.get('freshness'), '2024-02-01to2024-03-01');
    return json({ web: { results: [
      { url: 'https://www.xiaohongshu.com/explore/fixture', title: '国产相机笔记',
        fetched_content_timestamp: 1709193600, page_age: '2024-02-28T00:00:00Z' },
      { url: 'https://example.org/irrelevant', title: 'Other domain' },
    ] } });
  } });
  const report = reportFor(options, collected);
  assert.equal(report.evidence.find(row => row.platform === 'douyin').publishedDay, '2024-02-29');
  assert.equal(report.evidence.find(row => row.platform === 'xiaohongshu').status, 'unknown');
  assert.equal(report.evidence.find(row => row.platform === 'xiaohongshu').observations[0].crawled, '2024-02-29T08:00:00.000Z');
  assert.equal(report.coverage.platforms.douyin.official.cappedQueries, 1);
  assert.equal(report.coverage.platforms.xiaohongshu.index.successfulQueries, 1);
  assert.equal(report.evidence.length, 2);
  for (const value of Object.values(env)) assert.ok(!JSON.stringify(report).includes(value));
});

test('direct public URLs obey robots and do not follow redirects or accept credentials', async () => {
  assert.equal(safeUrl('http://example.org'), null);
  assert.equal(safeUrl('https://127.0.0.1/a'), null);
  assert.equal(safeUrl('https://example.org/?access_token=fixture'), null);
  assert.equal(safeUrl('https://user:password@example.org/'), null);
  assert.equal(allowedByRobots('User-agent: *\nDisallow: /notes\nAllow: /notes/allowed$', new URL('https://example.org/notes/allowed')), true);
  assert.equal(allowedByRobots('User-agent: *\nDisallow: /notes*\nAllow: /notes/allowed$', new URL('https://example.org/notes/allowed/more')), false);
  assert.equal(allowedByRobots('User-agent: *\nDisallow: /notes', new URL('https://example.org/%6Eotes')), false);
  const options = config({ source: ['none'], url: ['https://example.com/notes/a', 'https://example.org/released',
    'https://example.net/redirect'] });
  const visited = [];
  const result = await collect(options, { env: {}, publicReader: async url => {
    visited.push(url.href);
    if (url.pathname === '/robots.txt') return { status: 200, headers: { 'content-type': 'text/plain' },
      text: 'User-agent: *\nDisallow: /notes' };
    if (url.pathname === '/redirect') return { status: 302, headers: { location: 'https://somewhere-else.org' } };
    return { status: 200, headers: { 'content-type': 'text/html' },
      text: '<title>Fixture page</title><meta content="2024-02-29" property="article:published_time">' };
  } });
  assert.equal(visited.length, 5);
  const report = reportFor(options, result);
  assert.equal(report.evidence[0].publishedDay, '2024-02-29');
  assert.deepEqual(report.coverage.tasks.map(task => task.status).sort(), ['ok', 'redirect_not_followed', 'robots_excluded']);
  assert.equal(pageMetadata('<meta name="firstpublishedtime" content="2025-08-26-17:00:00">', 'www.gov.cn').published,
    '2025-08-26T17:00:00+08:00');
  assert.equal(pageMetadata('<meta name="modified" content="2024-02-29">').published, null);
  await assert.rejects(sourceDefinitions['public-link'].run({ url: 'https://localhost/a' }, {
    publicReader: async () => { throw new Error('invalid URL must fail'); },
  }));
});

test('normal CLI entry writes UTF-8 Markdown and matching JSON, pins relative dates for resume', () => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const directory = mkdtempSync(join(tmpdir(), 'window-research-test-'));
  const state = join(directory, 'checkpoint.json');
  const data = join(directory, 'evidence.json');
  const output = join(directory, 'report.md');
  const run = (...extra) => spawnSync(process.execPath, ['bin/research.mjs', '--prompt', '研究最近60天的 Python',
    '--source', 'none', '--state', state, '--output', output, '--evidence', data, ...extra],
  { cwd: root, encoding: 'utf8', timeout: 15_000 });
  try {
    const first = run('--as-of', '2024-03-01');
    assert.equal(first.status, 0, first.stderr);
    assert.match(readFileSync(output, 'utf8'), /# 研究报告 · Python/);
    const report = JSON.parse(readFileSync(data, 'utf8'));
    assert.equal(report.window.from, '2024-01-02');
    assert.equal(report.lang, 'zh');
    assert.equal(run().status, 2);
    const second = run('--resume');
    assert.equal(second.status, 0, second.stderr);
    assert.equal(JSON.parse(readFileSync(data, 'utf8')).window.to, '2024-03-01');
    assert.equal(run('--resume', '--as-of', '2024-03-02').status, 2);
    assert.equal(signature(config({ budget: '1' })), signature(config({ budget: '2' })));
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
