import { lookup } from 'node:dns/promises';
import { addAbortListener } from 'node:events';
import https from 'node:https';
import { isIP } from 'node:net';
import { dateString, dayNumber, localDate } from './dates.mjs';

export const platforms = {
  xiaohongshu: ['xiaohongshu.com', '小红书'],
  douyin: ['douyin.com', '抖音'],
  bilibili: ['bilibili.com', '哔哩哔哩'],
  zhihu: ['zhihu.com', '知乎'],
  weibo: ['weibo.com', '微博'],
  wechat: ['mp.weixin.qq.com', '微信公众号'],
};

const identity = 'WindowResearch';
const userAgent = identity + '/1.0 (public evidence research)';
const sensitive = /^(?:(?:xsec|access|refresh|auth)[_-]?)?token$|^(?:access[_-]?key|api[_-]?key|authorization|auth|cookie|password|secret|signature|sig|session|sessionid|ticket|key|x-amz-.+)$/i;
const tracking = /^(?:utm_.+|fbclid|gclid|spm|from)$/i;

export function safeUrl(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.port ||
        !url.hostname.includes('.') || isIP(url.hostname) ||
        /(?:^|\.)(?:local|localhost|internal|test|invalid|onion|lan)$/i.test(url.hostname) ||
        [...url.searchParams.keys()].some(key => sensitive.test(key))) return null;
    for (const key of [...url.searchParams.keys()]) if (tracking.test(key)) url.searchParams.delete(key);
    url.hash = '';
    return url;
  } catch {
    return null;
  }
}

export function platformOf(url) {
  const host = url.hostname.toLowerCase();
  return Object.entries(platforms).find(([, [domain]]) =>
    host === domain || host.endsWith('.' + domain))?.[0] ?? null;
}

export function plain(text, limit = 420) {
  const entities = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' };
  return String(text ?? '').slice(0, 16000).replace(/<[^>]*>/g, ' ')
    .replace(/&(#x[\da-f]+|#\d+|amp|quot|apos|lt|gt|nbsp);/gi, (raw, code) => {
      if (!code.startsWith('#')) return entities[code.toLowerCase()] ?? raw;
      const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : Number(code.slice(1));
      return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : ' ';
    }).replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ')
    .replace(/\s+/gu, ' ').trim().slice(0, limit);
}

export class SourceError extends Error {
  constructor(code, retryAt = null) {
    super(code);
    this.code = code;
    this.retryAt = retryAt;
  }
}

function responseError(status, retryAfter) {
  if (status === 429) {
    const now = Date.now();
    const until = /^\d+$/.test(retryAfter ?? '') ? now + Number(retryAfter) * 1000 : Date.parse(retryAfter);
    return new SourceError('rate_limited', Number.isFinite(until) ? until : now + 60_000);
  }
  if ([401, 403].includes(status)) return new SourceError('access_denied');
  if (status >= 300 && status < 400) return new SourceError('redirect_not_followed');
  return new SourceError('http_' + status);
}

function endpoint(base, params) {
  const url = new URL(base);
  url.search = new URLSearchParams(params);
  return url;
}

const MAX_BYTES = 2_000_000;
async function api(url, { signal, fetcher, headers = {} }) {
  const response = await fetcher(url, { signal, redirect: 'manual', credentials: 'omit',
    headers: { 'User-Agent': userAgent, Accept: 'application/json', ...headers } });
  if (!response.ok) {
    await response.body?.cancel();
    throw responseError(response.status, response.headers.get('retry-after'));
  }
  const parts = [];
  let bytes = 0;
  for await (const chunk of response.body ?? []) {
    bytes += chunk.length;
    if (bytes > MAX_BYTES) throw new SourceError('response_too_large');
    parts.push(Buffer.from(chunk));
  }
  try {
    return JSON.parse(Buffer.concat(parts).toString('utf8'));
  } catch {
    throw new SourceError('invalid_response');
  }
}

function list(value) {
  if (!Array.isArray(value)) throw new SourceError('invalid_response');
  return value;
}

function publicIPv4(address) {
  if (isIP(address) !== 4) return false;
  const [a, b, c] = address.split('.').map(Number);
  return a > 0 && a < 224 && a !== 10 && a !== 127 &&
    !(a === 100 && b >= 64 && b <= 127) && !(a === 169 && b === 254) &&
    !(a === 172 && b >= 16 && b <= 31) && !(a === 192 && [0, 168].includes(b)) &&
    !(a === 198 && [18, 19].includes(b)) && !(a === 198 && b === 51 && c === 100) &&
    !(a === 203 && b === 0 && c === 113);
}

export async function readPublic(url, signal) {
  signal.throwIfAborted();
  const pending = Promise.withResolvers();
  const listener = addAbortListener(signal, () => pending.reject(signal.reason));
  let entries;
  try {
    entries = await Promise.race([lookup(url.hostname, { all: true, family: 4 }), pending.promise]);
  } finally {
    listener[Symbol.dispose]();
  }
  if (!entries.length || entries.some(entry => !publicIPv4(entry.address))) throw new SourceError('non_public_address');
  return new Promise((resolve, reject) => {
    const pinned = entries[0];
    const request = https.get(url, {
      signal, agent: false, family: 4, headers: { 'User-Agent': userAgent, Accept: 'text/html,text/plain' },
      lookup: (_host, options, callback) => {
        if (options.all) callback(null, [pinned]);
        else callback(null, pinned.address, pinned.family);
      },
    }, response => {
      const chunks = [];
      let count = 0;
      response.on('error', reject);
      response.on('data', chunk => {
        count += chunk.length;
        if (count > MAX_BYTES) {
          response.destroy(new SourceError('response_too_large'));
          return;
        }
        chunks.push(chunk);
      });
      response.on('end', () => resolve({ status: response.statusCode, headers: response.headers,
        text: Buffer.concat(chunks).toString('utf8') }));
    });
    request.on('error', reject);
  });
}

export function allowedByRobots(robots, url) {
  const groups = [];
  let group;
  for (const line of robots.split(/\r?\n/)) {
    const match = line.split('#')[0].trim().match(/^([^:]+):\s*(.*)$/);
    if (!match) continue;
    const [, rawKey, value] = match;
    const key = rawKey.trim().toLowerCase();
    if (key === 'user-agent' && value) {
      if (!group || group.rules.length) {
        group = { products: [], rules: [] };
        groups.push(group);
      }
      group.products.push(value.toLowerCase());
    } else if (group && ['allow', 'disallow'].includes(key) && value) {
      group.rules.push([key, value]);
    }
  }
  const exact = groups.filter(item => item.products.includes(identity.toLowerCase()));
  const relevant = exact.length ? exact : groups.filter(item => item.products.includes('*'));
  const path = url.pathname + url.search;
  const normalize = s => s.replace(/%[\da-f]{2}/gi, encoded =>
    /[\w.~-]/.test(String.fromCharCode(parseInt(encoded.slice(1), 16)))
      ? String.fromCharCode(parseInt(encoded.slice(1), 16)) : encoded.toUpperCase());
  const hits = relevant.flatMap(item => item.rules).filter(([, value]) => {
    const end = value.endsWith('$') ? '$' : '';
    const rule = normalize(end ? value.slice(0, -1) : value);
    const escaped = rule.split('*').map(part => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*');
    return new RegExp('^' + escaped + end).test(normalize(path));
  }).sort((a, b) => b[1].replace(/[*$]/g, '').length - a[1].replace(/[*$]/g, '').length ||
    Number(b[0] === 'allow') - Number(a[0] === 'allow'));
  return !hits.length || hits[0][0] === 'allow';
}

function publicationMeta(raw, host) {
  if (typeof raw !== 'string') return null;
  const text = raw.trim();
  const naive = /^(\d{4}-\d{2}-\d{2})[-T ](\d{2}:\d{2})(:\d{2})?$/.exec(text);
  if (!naive) return text;
  if (host === 'gov.cn' || host.endsWith('.gov.cn')) {
    return naive[1] + 'T' + naive[2] + (naive[3] ?? ':00') + '+08:00';
  }
  return naive[1];
}

export function pageMetadata(html, host = '') {
  const meta = {};
  for (const [tag] of html.matchAll(/<meta\b[^>]*>/gi)) {
    const attributes = Object.fromEntries([...tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)]
      .map(([, name, double, single, bare]) => [name.toLowerCase(), double ?? single ?? bare]));
    const key = attributes.property ?? attributes.name ?? attributes.itemprop;
    if (key && attributes.content && !Object.hasOwn(meta, key)) {
      Object.defineProperty(meta, key, { value: attributes.content });
    }
  }
  const title = meta['og:title'] ?? html.match(/<title\b[^>]*>([^]*?)<\/title>/i)?.[1];
  const field = ['article:published_time', 'datePublished', 'pubdate', 'pubtime', 'PubDate', 'publishdate',
    'firstpublishedtime', 'citation_publication_date'].find(key => meta[key]);
  return { title: plain(title), excerpt: plain(meta['og:description'] ?? meta.description),
    published: publicationMeta(meta[field], host), dateSource: field ? 'page.' + field : null };
}

async function link(task, context) {
  const url = safeUrl(task.url);
  if (!url) throw new SourceError('invalid_public_url');
  const reader = context.publicReader;
  const robots = await reader(new URL('/robots.txt', url), context.signal);
  if (robots.status !== 200 && robots.status !== 404 && robots.status !== 410) {
    throw responseError(robots.status, robots.headers['retry-after']);
  }
  if (robots.status === 200 && (!/^text\/plain\b/i.test(robots.headers['content-type'] ?? '') ||
      !allowedByRobots(robots.text, url))) throw new SourceError('robots_excluded');
  const page = await reader(url, context.signal);
  if (page.status !== 200) throw responseError(page.status, page.headers['retry-after']);
  if (!/^(?:text\/html|application\/xhtml\+xml)\b/i.test(page.headers['content-type'] ?? '')) {
    throw new SourceError('non_html');
  }
  const metadata = pageMetadata(page.text, url.hostname);
  if (!metadata.title || /^(?:登录|访问受限|验证码|安全验证|安全检查|access denied|sign in|log in|just a moment|verify)/i.test(metadata.title)) {
    throw new SourceError('no_public_metadata');
  }
  return { rows: [{ ...metadata, url: url.href }] };
}

function epoch(seconds) {
  const n = Number(seconds);
  return n > 0 && n < 253402300800 ? new Date(n * 1000).toISOString() : null;
}

async function hn(task, context) {
  const params = { query: task.query, tags: 'story', hitsPerPage: '20' };
  if (task.from) {
    const min = (dayNumber(task.from) - 1) * 86400;
    const max = (dayNumber(task.to) + 2) * 86400;
    params.numericFilters = 'created_at_i>=' + min + ',created_at_i<' + max;
  }
  const body = await api(endpoint('https://hn.algolia.com/api/v1/search', params), context);
  const rows = list(body.hits).filter(item => /^\d+$/.test(item.objectID)).map(item => ({
    title: item.title, excerpt: item.story_text, published: item.created_at, dateSource: 'hn.created_at',
    url: 'https://news.ycombinator.com/item?id=' + item.objectID, relatedUrl: item.url,
  }));
  return { rows, capped: body.nbPages > 1 };
}

function crossrefDate(parts) {
  if (!parts || parts.length !== 3 || !parts.every(Number.isInteger)) return null;
  return parts.map((part, index) => String(part).padStart(index === 0 ? 4 : 2, '0')).join('-');
}

async function crossref(task, context) {
  const params = { 'query.bibliographic': task.query, rows: '12',
    select: 'DOI,URL,title,published,published-online,published-print,indexed' };
  if (task.from) params.filter = 'from-pub-date:' + task.from + ',until-pub-date:' + task.to;
  const body = await api(endpoint('https://api.crossref.org/works', params), context);
  const rows = list(body.message?.items).map(item => {
    const dateField = ['published', 'published-online', 'published-print']
      .find(field => crossrefDate(item[field]?.['date-parts']?.[0]));
    return { title: item.title?.[0], url: item.URL, published: crossrefDate(item[dateField]?.['date-parts']?.[0]),
      indexed: item.indexed?.['date-time'], dateSource: dateField ? 'crossref.' + dateField : null };
  });
  return { rows, capped: body.message['total-results'] > rows.length };
}

async function brave(task, context) {
  const params = { q: task.query, count: '15', result_filter: 'web', spellcheck: 'false',
    include_fetch_metadata: 'true', text_decorations: 'false' };
  if (/\p{Script=Han}/u.test(task.query)) params.q += ' lang:zh';
  if (task.platform) params.q += ' site:' + platforms[task.platform][0];
  if (task.from) params.freshness = task.from + 'to' + task.to;
  const body = await api(endpoint('https://api.search.brave.com/res/v1/web/search', params),
    { ...context, headers: { 'X-Subscription-Token': context.env.BRAVE_SEARCH_API_KEY } });
  const rows = list(body.web?.results ?? []).map(item => ({
    title: item.title, url: item.url, excerpt: item.description,
    crawled: item.page_fetched ?? epoch(item.fetched_content_timestamp), providerAge: item.page_age,
  })).filter(item => !task.platform || (safeUrl(item.url) && platformOf(safeUrl(item.url)) === task.platform));
  return { rows, capped: Boolean(body.query?.more_results_available) || (body.web?.results?.length ?? 0) >= 15 };
}

async function douyin(task, context) {
  // The API accepts relative buckets only. Exact historical boundaries use local filtering.
  const today = localDate(new Date(), 'Asia/Shanghai');
  const age = task.from ? dayNumber(today) - dayNumber(task.from) + 1 : Infinity;
  const bucket = [1, 7, 180].find(days => age > 0 && age <= days) ?? 0;
  const url = endpoint('https://open.douyin.com/dy_open_api/v1/search/video/', {
    count: '10', cursor: '0', device_id: context.env.DOUYIN_DEVICE_ID, keyword: task.query,
    publish_time: String(bucket), sort_type: '0',
  });
  const body = await api(url, { ...context, headers: {
    'Content-Type': 'application/json', 'access-token': context.env.DOUYIN_ACCESS_TOKEN,
  } });
  const code = Number(body.err_no ?? body.data?.err_no);
  if (code === 28003017) throw new SourceError('rate_limited', Date.now() + 60_000);
  if ([28001003, 28001008, 28001014, 28001016, 28001018, 28001019].includes(code)) {
    throw new SourceError('access_denied');
  }
  if (code !== 0) throw new SourceError('provider_error');
  const page = body.data?.data;
  return { capped: Boolean(page?.has_more), rows: list(page?.video_list).map(item => ({
    title: item.title, url: item.link ?? (/^\d+$/.test(item.item_id ?? '')
      ? 'https://www.douyin.com/video/' + item.item_id : null),
    excerpt: item.high_quality_text, published: epoch(item.create_time), dateSource: 'douyin.create_time',
  })).filter(item => safeUrl(item.url) && platformOf(safeUrl(item.url)) === 'douyin') };
}

export const sourceDefinitions = {
  'hacker-news': { run: hn, scope: 'publication_window' },
  crossref: { run: crossref, scope: 'publication_window' },
  'brave-web': { run: brave, scope: 'index_age', enabled: env => Boolean(env.BRAVE_SEARCH_API_KEY) },
  'douyin-official': { run: douyin, scope: 'relative_filter', once: true,
    enabled: env => Boolean(env.DOUYIN_ACCESS_TOKEN && /^\d{1,19}$/.test(env.DOUYIN_DEVICE_ID ?? '')) },
  'public-link': { run: link, scope: 'direct' },
};
