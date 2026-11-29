# Examples

```sh
node examples/smoke-fixture.mjs
node examples/smoke-live.mjs
node bin/research.mjs --topic "Python runtimes" --all-time --format json
node bin/research.mjs --prompt "研究2024年2月29日的 Python" --source none --import examples/public-fixture.json
```

The offline example uses clearly marked synthetic records on reserved example domains to show citations and date classification. The English network smoke uses HN search and attempts the official Python page. The Chinese network smoke uses the Chinese government source and runs Chinese queries against Crossref. Provider results can change. Both examples call the same CLI entry point used by the Skill.
