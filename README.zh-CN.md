# lastanytime

研究某一天、某个月或最近一段时间发生了什么。每条发现可回到原链接核对；报告把有明确发布日期的材料、日期未知的线索和未查到的时间段分开。[English](README.md)

## 用两条记录看懂报告

需要 Node.js 22 或更高版本。在仓库根目录运行，使用自带的合成样例，无需联网或配置密钥。

```sh
node bin/research.mjs --prompt "研究2024年2月29日的 Python" --source none --import examples/public-fixture.json
```

两篇样例文章都与 Python 有关。第一篇标明 2 月 29 日发布，会进入当天的证据；第二篇只有索引时间，发布日期仍为未知。报告显示 2 条导入记录、本次请求用量为 0。

## 研究自己的问题

在项目根目录安装，然后在该项目的 Codex 会话里调用。

```sh
git clone https://github.com/xiaofeilovecoding/lastanytime.git .agents/skills/lastanytime
```

> $lastanytime 研究 2023 年 10 月开发者对 Python 3.12 的讨论，区分讨论帖和出版物，并附原链接。

也可以直接从 CLI 搜 Hacker News、Crossref 等公开来源。默认时区是 UTC，可用 `--timezone Asia/Shanghai` 切到北京时间；宽泛网页搜索需要相应搜索服务或宿主能力。长时间段可用 `--budget` 控制单次请求，结合 `--state` 与 `--resume` 分次完成。

[时间窗口与命令参考](docs/cli-guide.md) · [运行示例](examples/README.md)
