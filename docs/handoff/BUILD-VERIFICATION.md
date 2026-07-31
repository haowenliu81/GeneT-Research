# Hermes Research 构建验证记录

版本：`0.17.0-internal.6`  
日期：`2026-07-30`  
目标平台：macOS Apple Silicon (`arm64`)

## 构建结果

| 检查项 | 结果 |
|---|---|
| Desktop TypeScript：应用、Electron、E2E 三套配置 | 通过 |
| Biomedical Runtime 0.2.1 构建 | 通过 |
| Vite 前端构建 | 通过 |
| Electron 主进程与 Preload 构建 | 通过 |
| Canvas Host 与 Canvas Preload 构建 | 通过 |
| `node-pty` arm64 原生依赖装配 | 通过 |
| Electron Builder arm64 App 生成 | 通过 |
| App ad-hoc 深度签名 | 通过 |
| `codesign --verify --deep --strict` | 通过 |
| DMG 创建与 `hdiutil verify` | 通过 |
| 从 DMG 只读挂载后再次验证 App 签名 | 通过 |
| GNT/Canvas/预览相关 Desktop 测试：40 项 | 通过 |
| Gateway、持久化任务与 Guardrail 相关 Python 测试：118 项 | 通过 |
| GNT Pipeline Plugin 测试：11 项 | 通过 |
| Canvas Artifact Plugin：5 项测试与 4 项子测试 | 通过 |

验证后的应用信息：

- App 名称：`Hermes Research.app`
- Display Name：`Hermes Research AI`
- Bundle ID：`com.hermesresearch.desktop.internal`
- Version：`0.17.0-internal.6`

## Biomedical Runtime 验证

使用隔离的临时 Hermes Home 执行安装验证，没有修改正式 `~/.hermes` 用户目录。

验证结果：

- Distribution：`Hermes Research Internal 0.2.1`
- Canvas Artifact Plugin：已安装并启用
- GNT Pipeline Plugin：已安装并启用
- 默认 Pipeline URL：已写入隔离环境
- 第二次安装不产生变化，幂等性通过
- Runtime Manifest SHA-256：`8f247f6b73a03719358a67b2ae01c6a0492f0292b1c8998ccda95f673f73d732`

## 文档验证

- Word 手册通过 LibreOffice 转 PDF，并逐页渲染为 PNG 检查。
- 最终版本 33 页。
- 中文、英文、代码块、表格、架构图和页脚无截断。
- 可访问性审计：高优先级问题 `0`。
- 三个中优先级提示来自封面信息表、内容导航表和页脚布局表；它们不是需要列标题的数据表，因此保留。

## 凭据与隐私检查

对 App Resources、解包后的 `app.asar` 和净化源码快照执行了以下检查：

- `.env`、私钥、证书私钥、用户数据库文件名扫描；
- DeepSeek/OpenAI 风格高置信度 API Key 模式扫描；
- PEM 私钥头扫描；
- 源码归档排除规则复核。

结果：

- App 中未发现 `.env`、用户数据库、API Key 或私钥。
- App 仅包含 GNT Plugin 的 `.env.example`，其中只有变量名和示例值。
- 源码快照仅保留 `.env.example`。
- 源码中命中的 `sk-...` 字符串均位于密钥脱敏实现或自动化测试夹具，不是可用凭据。
- 未打包用户会话、患者 VCF、Canvas 用户产物或个人 Hermes 配置。

## 分发限制

当前 App 使用 ad-hoc 签名，未使用 Apple Developer ID，未完成 Apple Notary Service 公证。该包适合公司内部开发和测试；公开分发前必须完成正式签名、公证、`stapler` 装订和独立测试机验收。
