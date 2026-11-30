# lastanytime

Find what was published **during the dates you care about**. Give this research skill a single day, a historical interval or a rolling window. It returns original links and separates dated evidence from pages whose publication date is still unknown.

English or Chinese · Node.js 22+ · CLI and Codex skill · [中文入门](README.zh-CN.md)

## Try a one-day investigation

From a checkout, run this offline example. It uses two synthetic Python articles and needs no keys or npm dependencies.

```sh
node bin/research.mjs --topic Python --from 2024-02-29 --to 2024-02-29 --source none --import examples/public-fixture.json --lang en
```

| Record | What you see in the report |
| --- | --- |
| Python Runtime Performance Note | The publisher supplied February 29. The item appears under *Dated evidence in scope*. |
| Python Runtime Benchmark | The index saw the page that day. Its publication date stays *unknown*. |

The report shows **two imports and zero requests**. A link can establish when one article appeared while the rest of the date range still needs a search.

## Research a real question

In your project's root directory, install the skill and open that project in Codex.

```sh
git clone https://github.com/xiaofeilovecoding/lastanytime.git .agents/skills/lastanytime
```

> $lastanytime What did developers say about Python 3.12 during October 2023? Separate dated discussions from publications and link the originals.

For standalone use, run the following from the skill checkout. This searches the first page of Hacker News results for the interval, using the public API.

```sh
node bin/research.mjs --topic "Python 3.12" --source hacker-news --from 2023-10-01 --to 2023-10-31 --evidence evidence.local.json
```

Hacker News supplies discussion timestamps and Crossref supplies publication metadata. Wider web discovery needs a supported search provider or a search-enabled host. Reports record sampled intervals, unavailable sources and gaps. Use a checkpoint to continue a long search within a request budget.

[Date options, sources and resume commands](docs/cli-guide.md) · [Runnable examples](examples/README.md) · [Source research](docs/research.md) · [Verification record](CHECKPOINT.md)
