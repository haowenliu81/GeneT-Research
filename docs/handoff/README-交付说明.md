# Hermes Research 交付说明

交付版本：`0.17.0-internal.6`  
交付日期：`2026-07-30`  
适用范围：公司内部研发与测试

## 建议阅读顺序

1. 先阅读 `Hermes-Research-Developer-Handoff.pdf`，快速了解产品边界、总体架构和后续开发路线。
2. 需要复制命令或继续维护文档时，使用同名 `.md`；需要正式归档或评审时，使用 `.docx`。
3. macOS Apple Silicon 开发机安装 `Hermes-Research-Internal-0.17.0-internal.6-mac-arm64-20260730.dmg`。
4. 需要继续开发时，解压 `Hermes-Research-Source-0.17.0-internal.6-20260730.zip`，并先阅读 `SOURCE-STATE.md`。
5. 服务器部署使用 `gnt-pipeline-0.2.1.zip`；Canvas 能力使用 `canvas-artifact-0.3.1.zip`。
6. 若需要把同一套定制应用到新的 Hermes 源码副本，使用 `Hermes-Biomedical-Research-Theme-Kit.zip`。

## 安装说明

1. 打开 DMG。
2. 把 `Hermes Research.app` 拖入 `Applications`。
3. 首次打开若被 macOS 阻止，可在 Finder 中右键应用并选择“打开”，或在“系统设置 → 隐私与安全性”中允许打开。
4. 该包使用 ad-hoc 签名，未使用公司 Apple Developer ID，也未公证；适合内部测试，不适合直接公开分发。
5. 安装包不会包含个人 DeepSeek/OpenAI API Key、Cookie、Token、患者数据或用户会话数据库。模型凭据应由每位开发者在自己的 Hermes 配置中设置。

## 已验证项目

- Desktop TypeScript 三套配置检查通过。
- Vite、Electron 主进程、Preload、Canvas Host 和 Biomedical Runtime 构建通过。
- App 深度代码签名验证通过。
- DMG 完整性校验通过。
- 从 DMG 只读挂载后的 App Bundle ID、版本和签名验证通过。
- Biomedical Runtime 在隔离 Hermes Home 中安装两次，幂等性验证通过。
- GNT Pipeline 与 Canvas Artifact 两个内置插件启用验证通过。
- 安装包和源码交付物执行高置信度密钥扫描；未发现真实 API Key、私钥或用户数据库。
- 交接 Word 文档完成 37 页渲染检查；无高优先级可访问性问题。

## 交付边界

- 这是当前定制工作区的完整内部快照，不是已经整理成单一 Git commit 的公开发行版。
- 源码基于上游 `NousResearch/hermes-agent` 的 `477c08b44766ace8b890faa72bf82ecbcf2b3ba8`，包含尚未提交到上游的公司定制改动。
- `GNT_PIPELINE_URL` 默认指向公司内网服务 `http://10.49.35.235:9809`；离开相应网络环境后，罕见病管道不可用。
- MedReason、BioReason 等模块的实际运行能力取决于服务器端依赖与配置。Desktop 已支持 `partial_success` 展示，单模块失败不应抹掉已经完成的结果。
- 科研结果不构成临床诊断，真实患者数据必须遵守公司安全、授权和合规要求。

## 完整性校验

在交付目录执行：

```bash
shasum -a 256 -c SHA256SUMS.txt
```

如校验失败，不要继续安装或部署，应重新获取交付包。
