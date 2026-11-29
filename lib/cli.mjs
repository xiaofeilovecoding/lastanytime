import { randomUUID } from 'node:crypto';
import { mkdir, open, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { parsePrompt } from './dates.mjs';
import { collect, normalizeImport, reportFor, secretValues, setup, signature, variants } from './research.mjs';

const stringOptions = ['topic', 'prompt', 'days', 'from', 'to', 'as-of', 'timezone', 'lang', 'shard-days',
  'budget', 'jobs', 'timeout-ms', 'limit', 'state', 'import', 'format', 'output', 'evidence'];
const repeatOptions = ['query', 'source', 'url'];
const boolOptions = ['all-time', 'resume', 'help'];
const options = Object.fromEntries([
  ...stringOptions.map(name => [name, { type: 'string' }]),
  ...repeatOptions.map(name => [name, { type: 'string', multiple: true }]),
  ...boolOptions.map(name => [name, { type: 'boolean', ...(name === 'help' ? { short: 'h' } : {}) }]),
]);

function help(variant) {
  return `Usage / 用法  node bin/research.mjs [topic | --topic TOPIC | --prompt TEXT] [options]

Examples / 示例
  node bin/research.mjs --prompt "Research Python over the past 90 days"
  node bin/research.mjs --prompt "研究2024-02-29至2024-02-29的人工智能政策"
  node bin/research.mjs --topic "AI" --from 2024-01-01 --to 2024-04-30 --evidence evidence.json

Dates / 日期
  --days N | --from YYYY-MM-DD --to YYYY-MM-DD | --all-time
  --as-of YYYY-MM-DD    Reference day for relative dates / 相对日期基准日
  --timezone IANA       Default / 默认 ${variant.zone}
  --lang en|zh          Report language / 报告语言

Sources and limits / 来源和预算
  --source NAME         Repeat to override defaults / 可重复指定来源
  --query TERMS         Add an independent query / 增加子查询
  --url PUBLIC_HTTPS     Read a public original link when permitted / 可重复指定公开原链接
  --import JSON          Import public-index or authorized public evidence / 导入公开证据
  --shard-days N         Inclusive local days per shard / 分片天数
  --budget N --jobs N --timeout-ms N --limit N
  --state FILE [--resume]    Save and reuse the search ledger / 断点续跑
  --format markdown|json --output FILE --evidence FILE
`;
}

const md = value => String(value ?? '').replace(/[\\`*_[\]<>|]/g, '\\$&');
const mdLink = (label, url) => '[' + md(label) + '](<' + url + '>)';
const langLabels = {
  en: {
    title: 'Research', window: 'Date window', all: 'All time', queries: 'Queries',
    coverage: 'Source coverage', sampled: 'Publication-window queries succeeded', gaps: 'Publication-window gaps',
    unknownScope: 'Publication sources queried without a date filter', no: 'none', budget: 'Request budget used',
    partial: 'A successful query samples a provider. First-page caps, index-age filtering, access failures and gaps limit coverage.',
    positive: 'Dated evidence in scope', uncertain: 'Publication unknown or conflicting', outside: 'Outside the date window',
    current: 'Publication date', unknown: 'unknown', related: 'Compare with', omitted: 'Additional evidence omitted',
    observations: 'Discovery channels', platform: 'Platform', direct: 'Direct link attempts', unavailable: 'unavailable (check credentials)',
    provenance: 'Provenance',
    success: 'successful queries', capped: 'capped', import: 'Imported evidence', unopened: 'Unattempted links',
    platformCount: 'dated / total evidence', fetched: 'Crawled', indexed: 'Indexed', age: 'Provider page age',
    budgetLimit: 'Request budget stopped discovery. Resume with another allocation.',
  },
  zh: {
    title: '研究报告', window: '日期范围', all: '不限时', queries: '子查询',
    coverage: '来源覆盖', sampled: '已成功查询的发布时间区间', gaps: '未覆盖的发布时间区间',
    unknownScope: '已执行不限时查询的出版与讨论索引', no: '无', budget: '请求预算已用',
    partial: '成功查询表示已抽样。结果受首屏上限、索引年龄、访问失败和未覆盖区间影响。',
    positive: '日期符合范围的证据', uncertain: '发布时间未知或冲突', outside: '不在日期范围内',
    current: '发布日期', unknown: '未知', related: '可交叉核对', omitted: '因条数上限省略的证据',
    observations: '发现渠道', platform: '平台', direct: '原链接尝试', unavailable: '不可用（请检查凭据）',
    provenance: '证据出处',
    success: '次查询成功', capped: '次触及结果上限', import: '导入证据', unopened: '未尝试原链接',
    platformCount: '有范围内日期的证据 / 全部证据', fetched: '抓取时间', indexed: '索引时间', age: '索引页面年龄字段',
    budgetLimit: '发现请求达到预算限制。可继续使用断点续跑。',
  },
};
const zhPlatforms = { xiaohongshu: '小红书', douyin: '抖音', bilibili: 'B 站', zhihu: '知乎', weibo: '微博',
  wechat: '微信公众号' };
const zhStatuses = {
  timeout: '超时', rate_limited: '被限流', access_denied: '无权限', robots_excluded: 'robots.txt 禁止访问',
  redirect_not_followed: '遇到跳转', network_error: '网络错误', ok: '成功', provider_error: '服务端错误',
  no_public_metadata: '无可用的公开元数据', invalid_response: '响应无法解析', aborted: '取消',
};

export function markDown(report) {
  const labels = langLabels[report.lang];
  const range = (from, to) => from ? from + ' — ' + to : labels.all;
  const list = spans => spans?.map(({ from, to }) => range(from, to)).join(', ') || labels.no;
  const { coverage } = report;
  const errorLabel = code => report.lang === 'zh' ? zhStatuses[code] ?? code : code;
  const lines = ['# ' + labels.title + ' · ' + md(report.topic), '',
    '- ' + labels.window + ' · ' + range(report.window.from, report.window.to) + ' (' + report.timezone + ')',
    '- ' + labels.queries + ' · ' + report.queries.map(md).join(' / '), '',
    '## ' + labels.coverage, '', labels.partial, '',
    '- ' + labels.budget + ' · ' + coverage.spent + ' / ' + coverage.budget,
    '- ' + labels.import + ' · ' + coverage.imported];
  if (coverage.budgetStopped) lines.push('- ' + labels.budgetLimit);
  if (coverage.unattemptedLinks.length) lines.push('- ' + labels.unopened + ' · ' + coverage.unattemptedLinks.length);
  if (report.window.from) {
    lines.push('- ' + labels.sampled + ' · ' + list(coverage.publication.sampled),
      '- ' + labels.gaps + ' · ' + list(coverage.publication.uncovered));
  } else {
    lines.push('- ' + labels.unknownScope + ' · ' + (coverage.publication.searched ? '✓' : labels.no));
  }
  for (const lane of coverage.lanes) {
    const coverageText = lane.available
      ? lane.successfulQueries + ' ' + labels.success + ' · ' + lane.cappedQueries + ' ' + labels.capped
      : labels.unavailable;
    lines.push('- ' + lane.lane + ' · ' + coverageText +
      (lane.errors.length ? ' · ' + lane.errors.map(errorLabel).join(', ') : '') +
      (report.window.from && ['publication_window', 'index_age'].includes(lane.scope) && lane.available
        ? ' · ' + labels.sampled.replace(/Publication-window queries succeeded|已成功查询的发布时间区间/,
          lane.scope === 'index_age' ? (report.lang === 'zh' ? '已查询的索引年龄区间' : 'Sampled index-age ranges') : labels.sampled) +
          ' · ' + list(lane.sampled) : ''));
  }
  for (const [platform, data] of Object.entries(coverage.platforms)) {
    lines.push('- ' + zhPlatforms[platform] + ' · ' + data.datedInWindowInReport + ' / ' + data.observationsInReport +
      ' ' + labels.platformCount + (data.direct.length ? ' · ' + labels.direct + ' · ' + data.direct.map(errorLabel).join(', ') : ''));
  }
  for (const entry of coverage.tasks.filter(task => task.source === 'public-link')) {
    lines.push('- ' + mdLink(new URL(entry.url).hostname, entry.url) + ' · ' + errorLabel(entry.status));
  }
  const sections = [
    [labels.positive, ['dated', 'in_window']],
    [labels.uncertain, ['unknown', 'conflicting']],
    [labels.outside, ['outside']],
  ];
  for (const [heading, statuses] of sections) {
    lines.push('', '## ' + heading, '');
    const found = report.evidence.filter(item => statuses.includes(item.status));
    if (!found.length) lines.push(labels.no);
    for (const item of found) {
      const date = item.publishedDay ?? (item.publicationDays.join(' / ') || labels.unknown);
      lines.push('- **' + item.id + '** ' + mdLink(item.title, item.url) + ' · ' + labels.current + ' ' + date);
      if (item.excerpt) lines.push('  > ' + md(item.excerpt));
      const channels = [...new Set(item.observations.map(row => row.lane))];
      lines.push('  - ' + labels.observations + ' · ' + channels.join(', '));
      const provenance = [...new Set(item.observations.filter(row => row.basis)
        .map(row => row.basisUrl ? mdLink(row.basis, row.basisUrl) : md(row.basis)))];
      if (provenance.length) lines.push('  - ' + labels.provenance + ' · ' + provenance.join(', '));
      for (const [field, title] of [['indexed', labels.indexed], ['crawled', labels.fetched], ['providerAge', labels.age]]) {
        const dates = [...new Set(item.observations.map(row => row[field]).filter(Boolean))];
        if (dates.length) lines.push('  - ' + title + ' · ' + dates.map(md).join(', '));
      }
      if (item.relatedEvidence.length) lines.push('  - ' + labels.related + ' · ' + item.relatedEvidence.join(', '));
    }
  }
  if (report.totalEvidence > report.evidence.length) lines.push('', labels.omitted + ' · ' + (report.totalEvidence - report.evidence.length));
  return lines.join('\n') + '\n';
}

async function atomic(file, contents) {
  const temp = file + '.' + randomUUID() + '.tmp';
  await mkdir(dirname(file), { recursive: true });
  try {
    await writeFile(temp, contents, { encoding: 'utf8', flag: 'wx' });
    await rename(temp, file);
  } finally {
    await unlink(temp).catch(error => {
      if (error.code !== 'ENOENT') throw error;
    });
  }
}

async function lock(file) {
  const lockFile = file + '.lock';
  await mkdir(dirname(file), { recursive: true });
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const handle = await open(lockFile, 'wx');
      try {
        await handle.writeFile(String(process.pid), 'utf8');
      } finally {
        await handle.close();
      }
      return () => unlink(lockFile);
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      const owner = Number(await readFile(lockFile, 'utf8').catch(() => ''));
      if (Number.isInteger(owner) && owner > 0) {
        try {
          process.kill(owner, 0);
        } catch (probe) {
          if (probe.code === 'ESRCH') {
            await unlink(lockFile);
            continue;
          }
        }
      }
      throw new Error('The checkpoint is locked by another run');
    }
  }
  throw new Error('Could not acquire the checkpoint lock');
}

const jsonText = data => JSON.stringify(data, null, 2) + '\n';

export async function runCli(variant, args = process.argv.slice(2)) {
  const { values, positionals } = parseArgs({ args, options, allowPositionals: true });
  if (values.help) {
    process.stdout.write(help(variants[variant]));
    return;
  }
  const inputCount = Number(values.topic !== undefined) + Number(values.prompt !== undefined) + Number(positionals.length > 0);
  if (inputCount !== 1) throw new Error('Provide one topic or one natural-language prompt');
  if (values.resume && !values.state) throw new Error('--resume needs --state');
  const format = values.format ?? 'markdown';
  if (!['json', 'markdown'].includes(format)) throw new Error('Use --format markdown or json');
  const paths = [values.state, values.state && values.state + '.lock', values.output, values.evidence, values.import]
    .filter(Boolean).map(path => process.platform === 'win32' ? resolve(path).toLowerCase() : resolve(path));
  if (new Set(paths).size !== paths.length) throw new Error('Use distinct paths for state, report, evidence and import');
  const raw = values.prompt ?? values.topic ?? positionals.join(' ');
  if (secretValues(process.env).some(secret => raw.includes(secret))) throw new Error('Keep credentials in environment variables');
  let requested = values.topic !== undefined ? { topic: raw } : parsePrompt(raw);
  if ([values.days, values.from, values.to, values['all-time']].some(value => value !== undefined)) {
    if (Object.keys(requested).length > 1) throw new Error('Use --topic for text containing a date and explicit date options');
    requested = { ...requested, days: values.days, from: values.from, to: values.to, allTime: values['all-time'] };
  }
  const statePath = values.state && resolve(values.state);
  const unlock = statePath ? await lock(statePath) : async () => {};
  try {
    let checkpoint;
    if (statePath) {
      const existing = await readFile(statePath, 'utf8').catch(error => {
        if (error.code !== 'ENOENT') throw error;
      });
      if (values.resume && !existing) throw new Error('Checkpoint not found');
      if (!values.resume && existing !== undefined) throw new Error('Checkpoint exists. Use --resume or choose another file');
      checkpoint = existing && JSON.parse(existing);
      if (checkpoint && (checkpoint.version !== 1 || !checkpoint.ledger || !checkpoint.asOf)) {
        throw new Error('Invalid checkpoint version or content');
      }
    }
    const config = setup({ ...requested, asOf: values['as-of'] ?? checkpoint?.asOf, zone: values.timezone,
      lang: values.lang ?? (/\p{Script=Han}/u.test(raw) ? 'zh' : undefined),
      query: values.query, source: values.source, url: values.url,
      shardDays: values['shard-days'], budget: values.budget, jobs: values.jobs, timeout: values['timeout-ms'],
      limit: values.limit }, variant);
    const imported = values.import
      ? normalizeImport(JSON.parse((await readFile(values.import, 'utf8')).replace(/^\uFEFF/, ''))) : [];
    const hash = signature(config);
    if (checkpoint && checkpoint.signature !== hash) throw new Error('Checkpoint parameters differ from this research request');
    const save = statePath
      ? ledger => atomic(statePath, jsonText({ version: 1, signature: hash, asOf: config.window.asOf, ledger }))
      : async () => {};
    const ledger = checkpoint?.ledger ?? {};
    if (!checkpoint) await save(ledger);
    const controller = new AbortController();
    const interrupt = () => controller.abort();
    process.once('SIGINT', interrupt);
    let collection;
    try {
      collection = await collect(config, { ledger, save, signal: controller.signal });
    } finally {
      process.removeListener('SIGINT', interrupt);
    }
    const report = reportFor(config, collection, imported);
    if (values.evidence) await atomic(resolve(values.evidence), jsonText(report));
    const output = format === 'json' ? jsonText(report) : markDown(report);
    if (values.output) await atomic(resolve(values.output), output);
    else process.stdout.write(output);
    if (controller.signal.aborted) process.exitCode = 130;
  } finally {
    await unlock();
  }
}
