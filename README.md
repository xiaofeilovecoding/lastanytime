# lastanytime

Research a topic in English or Chinese across public sources. Use a single day, a rolling window of any positive integer length within the Gregorian calendar, an explicit historical interval, or an all-time search. The CLI returns a Markdown evidence report or structured JSON. The Skill uses that evidence to compose a cited answer in the requested language.

## Install and run

Requires Node.js 22 or newer. The CLI uses the standard library and does not require an npm install. Clone the repository anywhere for CLI use. For project-local discovery in Codex, clone it under the target project's `.agents/skills` directory and invoke `$lastanytime` in that project.

```sh
git clone https://github.com/xiaofeilovecoding/lastanytime.git .agents/skills/lastanytime
cd .agents/skills/lastanytime
node bin/research.mjs --help
node bin/research.mjs --prompt "Research Python from October 2, 2023 to October 2, 2023" --evidence evidence.local.json
node bin/research.mjs --prompt "研究最近90天的开源数据库" --lang zh --timezone Asia/Shanghai --query "开源数据库 性能对比" --budget 12
```

Standalone examples and flags run in Bash and PowerShell. Offline fixture and real-source commands are in [examples/README.md](examples/README.md).

### 日期与语言

- `--days N` 从选定时区的当天向前数 N 个自然日，包含当天。默认 30 天，支持 1、90、5000 等。可用 `--as-of` 指定相对日期基准。年月日使用公历，支持 0001–9999 年。
- `--from 2024-02-29 --to 2024-02-29` 表示同日区间。起止都包含。带时区的发布时间先转换到选定时区。仅有日期的记录保留来源给出的日期精度。默认 UTC，可用 `--timezone Asia/Shanghai` 等 IANA 名称覆盖。
- `--all-time` 搜索时不加时间过滤。各种来源仍有自身的数据年代和结果上限。
- `--prompt` 支持“最近 90 天”“昨天”“2024年2月29日至2024年3月2日”“不限时间”，以及 `past 90 days`、`yesterday`、`from February 29, 2024 to March 2, 2024`、`all time` 等英文表达。歧义请求可用 `--topic` 加日期参数表达。
- `--lang zh` 或 `--lang en` 控制报告界面。含汉字的请求默认用中文，其他默认英文。原始标题和摘要保留来源语言。查询可用重复 `--query` 提供中英文关键词。其他语种可尝试作为查询文本，未测试其自然语言日期识别、报告界面及召回质量。

## Sources and budgets

| Source | Access | Dates and coverage |
| --- | --- | --- |
| Hacker News via Algolia | Public API | Discussion posting time. The window query uses a conservative UTC envelope, then the CLI filters evidence by the selected timezone. |
| Crossref | Public API | Publisher-deposited publication date. Partial dates stay unknown and deposit index time stays separate. The CLI filters obvious title mismatches in bibliographic results. |
| Brave Web Search | `BRAVE_SEARCH_API_KEY` in the environment | Broad web discovery with an index-age filter. Page age and crawl metadata cannot establish publication. Coverage depends on the web index. |
| Public original URLs | Repeat `--url` | Reads title, description, and explicit publication metadata where accessible after robots checks. Reports access restrictions and redirects. |
| External public index or permitted public export | `--import FILE` | Accepts documented public observations. Import does not count as a source/window query. |

Use repeatable `--source` to choose a subset. Names are `hacker-news`, `crossref`, `brave-web` and, for the explicitly selected Chinese official integration, `douyin-official`. Use `--source none` for links or imports only. The public indexes with no keys are discussion and publication indexes, so general web coverage requires a Brave key or the host's permitted public search tool.

Windows are processed newest-first in shards of `--shard-days` days (default 30). The default budget is 18 request units per invocation. A provider query reserves one unit and a direct URL reserves two for robots.txt and the page. Requests to different providers can overlap. The same provider stays serial. Each query samples only its first page. A 429 stops that source during the run and saves any retry deadline in the optional checkpoint. Failed queries do not prevent independent sources from finishing.

```sh
node bin/research.mjs --topic "Python 3.12" --from 2023-08-01 --to 2023-12-01 --state run.local.json --shard-days 30 --budget 4
node bin/research.mjs --topic "Python 3.12" --from 2023-08-01 --to 2023-12-01 --state run.local.json --shard-days 30 --budget 12 --resume
```

Resume retains the initial relative-date reference, skips completed tasks, and tries untouched tasks before eligible transient failures. Budget, timeout, concurrency and output limit can change on resume. The checkpoint is a local ledger of public results. Use a new path to rerun completed tasks or change the search scope.

## Evidence

Use `--evidence evidence.local.json` alongside Markdown, or `--format json` for JSON output. `--output` selects a file instead of stdout. Successful date-filtered queries mark sampled intervals. The remainder appears under gaps. Index age, broad relative filters and direct links have their own coverage and cannot fill publication-window gaps.

The JSON records a stable evidence ID, clickable original URL, date status, observations by discovery channel, and optional related IDs. `published` is a source assertion, `publishedDay` is its validated day used for filtering, `indexed` is an index timestamp, `crawled` is a retrieval timestamp, and `providerAge` is an ambiguous provider field. Bounded runs label out-of-window publications and keep conflicting or unknown dates away from in-window evidence. Duplicate normalized URLs share an ID. Similar titles on independent hosts suggest comparisons. Verify the source text and independence before treating any match as confirmation.

An imported file is a UTF-8 JSON array. Use `source: "public-index"` with `basis`, `title`, a public `url` and optional `basisUrl`, `excerpt`, `indexed` or `crawled`. Use `source: "authorized"` with `public: true` for public metadata the user may share, including `published` when confirmed explicitly by the source. An index import leaves publication unknown.

Use public HTTPS URLs without credential-bearing query strings. The direct request path checks robots.txt and public DNS, stops at redirects or access errors, and does not send cookies. The tool runs no scripts from source pages. Keep API keys in the environment. The examples use no credentials.

## Tests and research

```sh
node --test
node examples/smoke-live.mjs
```

See [Design and source research](docs/research.md) for pinned upstream versions, trade-offs, and API references. See [CHECKPOINT](CHECKPOINT.md) for recorded local and CI evidence.
