const DAY = 86_400_000;
const ISO = /^\d{4}-\d{2}-\d{2}$/;

export function dayNumber(value) {
  if (typeof value !== 'string' || !ISO.test(value) || value.startsWith('0000')) {
    throw new Error('Expected a Gregorian date in YYYY-MM-DD (years 0001–9999)');
  }
  const ms = Date.parse(value + 'T00:00:00Z');
  if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 10) !== value) {
    throw new Error('Invalid Gregorian date: ' + value);
  }
  return ms / DAY;
}

export const dateString = day => new Date(day * DAY).toISOString().slice(0, 10);

export function localDate(value, zone) {
  const fields = Object.fromEntries(new Intl.DateTimeFormat('en', {
    timeZone: zone, calendar: 'gregory', numberingSystem: 'latn',
    year: 'numeric', month: '2-digit', day: '2-digit', era: 'short',
  }).formatToParts(value).map(part => [part.type, part.value]));
  if (fields.era === 'BC' || Number(fields.year) > 9999) return null;
  return fields.year.padStart(4, '0') + '-' + fields.month + '-' + fields.day;
}

const recent = /(?:\b(?:in the |over the )?(?:last|past)\s+(\d+)\s+days?\b|(?:最近|近|过去)\s*(\d+)\s*天)/gi;
const range = /(?:\bfrom\s+|[从自]\s*)?(\d{4}-\d{2}-\d{2})\s*(?:\.\.|\bto\b|\bthrough\b|\buntil\b|至|到|~|～|—|–)\s*(\d{4}-\d{2}-\d{2})/gi;
const between = /\bbetween\s+(\d{4}-\d{2}-\d{2})\s+and\s+(\d{4}-\d{2}-\d{2})/gi;
const unlimited = /\b(?:all[ -]time|any[ -]time|no date limit)\b|不限时(?:间)?|全时段/gi;
const single = /(?:\b(?:on|date:)\s*|(?:在|日期[:：]?|单日[:：]?))?(\d{4}-\d{2}-\d{2})(?![\d-])/gi;
const relative = /\b(today|yesterday)\b|今天|昨天/gi;
const months = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
const namedDate = /\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s+(\d{1,2})(?:st|nd|rd|th)?[,]?\s+(\d{4})\b/gi;
const isoDate = (year, month, day) => year + '-' + String(month).padStart(2, '0') + '-' + day.padStart(2, '0');

export function parsePrompt(prompt) {
  const matches = [];
  let query = prompt.normalize('NFKC')
    .replace(/(\d{4})年\s*(\d{1,2})月\s*(\d{1,2})[日号]/g,
      (_match, year, month, day) => isoDate(year, month, day))
    .replace(namedDate, (_match, month, day, year) => isoDate(year, months.indexOf(month.slice(0, 3).toLowerCase()) + 1, day));
  for (const [pattern, extract] of [
    [range, m => ({ from: m[1], to: m[2] })],
    [between, m => ({ from: m[1], to: m[2] })],
    [recent, m => ({ days: m[1] ?? m[2] })],
    [unlimited, () => ({ allTime: true })],
    [single, m => ({ from: m[1], to: m[1] })],
    [relative, m => ({ relative: /yesterday|昨天/i.test(m[0]) ? -1 : 0 })],
  ]) {
    query = query.replace(pattern, (...match) => {
      matches.push(extract(match));
      return ' ';
    });
  }
  if (matches.length > 1) throw new Error('Multiple date expressions. Use explicit options and a topic.');
  if (/(?:最近|过去)\s*(?:[-−.]\d|\d+[.,]\d)|\b(?:last|past)\s+(?:[-−.]\d|\d+[.,]\d)/i.test(query)) {
    throw new Error('Days must be a positive integer');
  }
  query = query.replace(/^[\s,，:：的]+/u, '')
    .replace(/^(?:please\s+)?(?:research|search for|find)\s+|^(?:请)?(?:研究|查询|搜索|查找)\s*/i, '')
    .replace(/^[\s,，:：的]+|[\s,，:：。？?]+$/gu, '').replace(/\s+/g, ' ');
  return { topic: query, ...matches[0] };
}

export function windowFor(options, zone, now = new Date()) {
  const today = localDate(now, zone);
  const asOf = options.asOf ?? today;
  const end = dayNumber(asOf);
  const selectors = [options.days !== undefined, options.from !== undefined || options.to !== undefined,
    options.allTime, options.relative !== undefined].filter(Boolean).length;
  if (selectors > 1) throw new Error('Date selectors are mutually exclusive');
  if (options.allTime) return { from: null, to: null, asOf };
  if (options.from !== undefined || options.to !== undefined) {
    if (!options.from || !options.to || dayNumber(options.from) > dayNumber(options.to)) {
      throw new Error('Provide ordered --from and --to dates');
    }
    return { from: options.from, to: options.to, asOf };
  }
  if (options.relative !== undefined) {
    const day = dateString(end + options.relative);
    dayNumber(day);
    return { from: day, to: day, asOf };
  }
  const raw = String(options.days ?? 30);
  if (!/^\d+$/.test(raw) || BigInt(raw) <= 0n) throw new Error('Days must be a positive integer');
  if (BigInt(raw) > BigInt(end - dayNumber('0001-01-01') + 1)) {
    throw new Error('Window starts before Gregorian year 0001');
  }
  return { from: dateString(end - Number(raw) + 1), to: asOf, asOf };
}

export function* slices(window, size) {
  if (!window.from) {
    yield { from: null, to: null };
    return;
  }
  const first = dayNumber(window.from);
  for (let end = dayNumber(window.to); end >= first; end -= size) {
    yield { from: dateString(Math.max(first, end - size + 1)), to: dateString(end) };
  }
}

export function publicationDay(value, zone) {
  if (!value || typeof value !== 'string') return null;
  try {
    dayNumber(value.slice(0, 10));
    if (ISO.test(value)) return value;
    if (!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,9})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/i.test(value)) return null;
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? localDate(new Date(ms), zone) : null;
  } catch {
    return null;
  }
}
