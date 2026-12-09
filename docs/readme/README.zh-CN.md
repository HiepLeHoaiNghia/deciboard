<p align="left">
  <a href="https://hieplehoainghia.github.io/deciboard/">
    <img src="https://raw.githubusercontent.com/HiepLeHoaiNghia/deciboard/main/docs/assets/deciboard-logo.svg" width="68" height="68" alt="Deciboard logo" />
  </a>
</p>

# deciboard

[![Deciboard MCP server](https://glama.ai/mcp/servers/HiepLeHoaiNghia/deciboard/badges/score.svg)](https://glama.ai/mcp/servers/HiepLeHoaiNghia/deciboard)
[![npm version](https://img.shields.io/npm/v/deciboard.svg)](https://www.npmjs.com/package/deciboard)
[![MIT License](https://img.shields.io/badge/license-MIT-blue.svg)](../../LICENSE)

> **面向 AI 编程 Agent 的可视化决策看板。**
> 告别在终端里回复没完没了的 `1A, 2B, 3C` 文字选择题 — 直接在真实运行页面预览 UI 修改、并排对比架构图与数据库 ERD 差异，一键将结构化决策返回给 Agent。

<p>
  <a href="https://hieplehoainghia.github.io/deciboard/"><strong>在线体验（无需安装）</strong></a> &nbsp;·&nbsp;
  <a href="#1-分钟快速安装">快速安装</a> &nbsp;·&nbsp;
  <a href="#1-真实页面实时-ui--dom-预览">实时 UI 预览</a> &nbsp;·&nbsp;
  <a href="#2-架构图与数据库-erd-可视化对比compare-options">架构图对比</a> &nbsp;·&nbsp;
  <a href="https://glama.ai/mcp/servers/HiepLeHoaiNghia/deciboard">Glama MCP</a>
</p>

<p>
  <sub>
    <a href="../../README.md">English</a> &nbsp;·&nbsp;
    <strong>简体中文</strong> &nbsp;·&nbsp;
    <a href="README.ja.md">日本語</a> &nbsp;·&nbsp;
    <a href="README.vi.md">Tiếng Việt</a>
  </sub>
</p>

开箱支持 **Claude Code**、**Codex**、**Gemini CLI**、**Cursor** 和 **omp**（支持 MCP 工具与阻塞式 CLI）。

![Deciboard 实时 UI 预览界面：高亮目标元素、点击选项实时变更页面、提交后将决策返回给 Agent](https://raw.githubusercontent.com/HiepLeHoaiNghia/deciboard/main/docs/assets/demo-ui-live.gif)

> **为什么做这个工具：** 在真实项目中使用 Claude Code 和 Cursor 时，每次涉及设计方案，终端都会甩出一大段编号选项（`1A, 2B, 3C`），人只能在脑子里空想页面效果和表结构取舍。Deciboard 让 Agent 在写第一行代码之前，直接把改动展示在真实运行的页面和架构图上。

---

## 1 分钟快速安装

需要 **Node.js 22+**。推荐使用 **npm** 安装：

```sh
npm install -g deciboard
deciboard setup           # 自动检测本机所有 AI Agent，询问一次并配置规则、Skill 与 MCP
```

也可以不全局安装直接运行：`npx deciboard setup`。

**升级**到最新版本（npm 页面：[npmjs.com/package/deciboard](https://www.npmjs.com/package/deciboard)），然后再运行一次 `setup`，让 Agent 读取的规则与 Skill 同步更新（已是最新的内容不会改动）：

```sh
npm install -g deciboard@latest
deciboard --version       # 当前版本
deciboard setup
```

使用 `npx` 时总会取最新版：`npx deciboard@latest setup`。版本列表与更新内容见 [npm 页面](https://www.npmjs.com/package/deciboard?activeTab=versions) 和 [CHANGELOG.md](../../CHANGELOG.md)。

### 3 条命令：安装并生成可发给 PM 的预览链接

```sh
npm install -g deciboard
deciboard doctor          # 检查 Node、构建状态与各 Agent 配置，缺失项会给出单条修复命令
deciboard example ui > round.json
deciboard open round.json --target http://127.0.0.1:3000 --share
```

最后一条命令会在你本地运行的应用旁打开决策看板，启动临时隧道并输出 `Share: https://….trycloudflare.com/s/<token>`（**7 天只读链接**），可直接发给 PM 评审；关闭看板时隧道自动结束。

**在干净的机器上会发生什么**（需要 **Node.js 22 或更高版本**；已在干净的 Windows、Ubuntu 和 macOS 上验证）：

1. 第一次 `--share` 会在**下载前**询问 `Proceed? [y/N]`，要下载 cloudflared（macOS 约 20 MB，Linux 38–40 MB，Windows 56 MB）。回答 `y`。文件放在 `~/.deciboard/bin`，会**校验 sha256**，不需要 `sudo`。没有终端可询问（Agent、脚本）或你回答 `n`：不会下载任何东西。
2. 命令会输出 `Board:`、`Public:`、`Share:` 几行。没有链接时公网地址返回 **401**（关闭）；带链接时 PM 可只读查看看板。
3. **新地址可能需要一两分钟才能打开**（全新 `trycloudflare.com` 域名的 DNS 生效需要时间）：链接暂时打不开就稍等再试。
4. 隧道通过 http2（TCP）运行，因此在屏蔽 UDP 的网络中也能连通。
5. Cloudflare 会限制连续创建快速隧道的次数（HTTP 429）：请等几分钟，或改用 `--share-cmd "<你的隧道命令，含 {port}>"`。
6. **完全不需要隧道：** `deciboard share round.json --answerable` 会生成**一个 HTML 文件**，内含整个看板和这一轮决策。通过邮件或聊天发送；对方直接用浏览器从磁盘打开（无需联网、账号或安装），选择、点击提交，然后把一个小的回复文件发回给你。你运行 `deciboard receive reply.json round.json`，再运行 `deciboard ask round.json --reuse` 即可拿到决策。文件无法显示正在运行的页面（`--target`）：这种情况请用 `--share`。

完整说明见[英文 README](../../README.md) 与 [docs/sharing.md](../sharing.md)。

---

## 核心能力

### 1. 真实页面实时 UI & DOM 预览

不画假原型图。通过 `--target http://127.0.0.1:3000` 指向本地开发服务：

- **Show me** 直接在真实页面高亮定位目标元素。
- 点击不同选项实时应用 DOM 操作（`setText`、`setAttr`、`addClass`、`removeClass`、`insert`、`hide`、`show`、`reorder`、`replaceWith`），React 重新渲染后也能自动保持。
- 支持登录态页面（`--cookie`、`--header`、`--inject-cookie`）与公网隧道分享（`--public-url`、`--public-frame-url`）。
- 自动检测所有 CSS 选择器，若存在 `unmatched` 会原样回传给 Agent，让其在写代码前先修正选择器。

### 2. 架构图与数据库 ERD 可视化对比（`Compare options`）

为每个选项附上 `flow` 或 `er` 图，点击 **Compare options** 即可直观看到新增（`+`）、删除（`−`）、变更（`~`）的节点、连线和表字段：

![Deciboard 架构流程与数据库 ERD 差异对比演示](https://raw.githubusercontent.com/HiepLeHoaiNghia/deciboard/main/docs/assets/demo-diagram-compare.gif)

### 3. 冲突拦截、修订退回与审计记录

- **冲突检测（Conflict Guard）**：当两个选项互相矛盾时，自动标红并禁用提交按钮，直到冲突解决。
- **逐项表决**：每张卡片支持 `✓ Decided`、`✎ Decided + note` 与 `↻ Request change`（修订请求作为草稿保存，提交时返回 `status: "revision-requested"` / 退出码 `6`，指示 Agent 先不要写代码，仅修改被标记项）。
- **历史与导出**：所有变更自动保存在 `<round>.answers.json`，支持 `deciboard hub`、`deciboard history`、`deciboard export`（Markdown / HTML）与 `deciboard share`。

---

## 30 秒本地体验

```sh
# 1. 生成标准示例（architecture | database | ui）
npx deciboard example architecture > round.json

# 2. 校验 Schema 与质量规则
npx deciboard validate round.json --strict

# 3. 打开交互式看板
npx deciboard open round.json --port 0 --open
```

AI Agent 调用时使用单条阻塞命令（或 MCP 工具 `deciboard_present_round`）：

```sh
npx deciboard ask round.json --target http://127.0.0.1:3000
```

`ask` 会输出 `Board: <url>` 并等待你确认所有选项且无冲突后点击提交，随后在 stdout 输出标准 JSON 并以状态码 `0` 退出。

---

## 文档与扩展

- 完整英文文档、CLI 参数、退出码契约与 React 组件集成：请参阅 [English README](../../README.md)
- 专题文档：[架构说明](../architecture.md) · [图表对比](../diagram-compare.md) · [分享与隧道](../sharing.md) · [安全说明](../../SECURITY.md)
- 已收录于 [Official MCP Registry](https://registry.modelcontextprotocol.io/v0.1/servers/io.github.HiepLeHoaiNghia%2Fdeciboard/versions/latest) 与 [Glama MCP](https://glama.ai/mcp/servers/HiepLeHoaiNghia/deciboard)

## License

MIT © [HiepLeHoaiNghia](https://github.com/HiepLeHoaiNghia). 详见 [LICENSE](../../LICENSE)。
