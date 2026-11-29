# CHECKPOINT

## 工作区与调研
- 在 D:/code 下建立独立仓库，本地分支 main。
- GitHub 凭据与连接器均核验为 xiaofeilovecoding；同名仓库查询返回 404。
- 下一步：记录上游源码与接口核验结果，实现命令行、来源适配器和 DSH 包。
- 远端分支与 SHA：尚未创建。

## 2026-11-30 范围更新
- 交付范围为两个独立 Skill 仓库。lastanytime 支持中英输入、查询和报告。last30days4cn-skill 面向中文生态，优先小红书、抖音。
- 验收顺序为上游调研、CLI 与 Skill 实现、可复现测试与真实公开来源试跑、文档、Windows/Linux CI 与普通 push。
- DSH 工作终止。
- 本地 main，远端分支和 SHA 待建立。

## 上游和实现

- 阅读 last30days-skill v4 的 CLI、日期辅助函数、Discovery Handoff、并行流水线、去重和引用说明。对照 GPT Researcher 和 smolagents 的子查询与证据流程。版本、许可证和取舍见 [调研](docs/research.md)。
- 完成中英文 Skill 与 CLI，包含自然语言日期、任意公历起止、分片、请求预算、断点续跑、覆盖区间、链接和结构化证据。
- 远端为 `xiaofeilovecoding/lastanytime` 私有仓库。目标为 `origin/main`，此里程碑记录时远端分支为空。

## 本地验收

- Windows Node.js v24.18.0 的 12 项测试、离线 CLI 样例和 UTF-8 Skill 校验通过。Codex CLI 0.171.0-alpha.13.2 的 `skills/list` 从隔离项目的 `.agents/skills` 发现并启用该 Skill。
- 英文联网 CLI 样例在 2023-10-02 历史单日查到 Hacker News 记录，样例返回 8 个候选。Python 官网元数据在一次手动运行中返回，最终 smoke 的该链接请求超时。
- 中文联网 CLI 样例从中国政府网获得 2025-08-26 的范围内发布证据，并向 Crossref 发送两条中文查询。其中一次成功返回并筛至零条，另一次被限流，报告保留两种状态。
- Brave 依赖凭据，未做认证联网测试。英文和简体中文已实测。其他语种未做召回测试。
- 下一步是普通 push 到 `origin/main` 并核查 Windows 与 Ubuntu CI 的实际结果。

## 远端验收

- 已普通推送到私有仓库的 `origin/main`，通过 GitHub 分支接口核对功能提交 `5cf4e6803ce8fb5167f334f8cc86dba46725d897`。
- Windows Node 24 与 Ubuntu Node 22 均通过 12 项测试、CLI 帮助和离线样例。[推送 CI](https://github.com/xiaofeilovecoding/lastanytime/actions/runs/46284151184)
- 两个平台的英文和中文公开联网样例均通过。[联网 CI](https://github.com/xiaofeilovecoding/lastanytime/actions/runs/46284272364)
- 剩余的认证验证取决于 Brave 凭据。功能版本的公开验收已完成。本节为验收记录更新。
