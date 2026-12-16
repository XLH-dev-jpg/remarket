<div align="center">

# RE:MARKET

**好选择。有依据。**

二手商品消费者认知决策辅助研究原型

[在线体验](https://xlh-dev-jpg.github.io/remarket/) · [快速开始](docs/USER_GUIDE.md) · [系统架构](docs/ARCHITECTURE.md) · [部署指南](docs/DEPLOYMENT.md)

![CI](https://github.com/XLH-dev-jpg/remarket/actions/workflows/ci.yml/badge.svg)
![Version](https://img.shields.io/badge/version-2.0.0-0071e3)
![Demo](https://img.shields.io/badge/demo-GitHub%20Pages-success)
![License](https://img.shields.io/badge/license-not%20specified-lightgrey)

</div>

> **v2.0.0 项目交付版。** 将自然语言需求解析、二手商品匹配与风险解释、消费者决策交互、A/B/C 实验、人工标注和探索性统计分析整合为一个可公开浏览、可本地运行、可自动测试的研究原型。

## 快速导航

- [项目简介与核心能力](#1-项目简介)
- [公开 Demo 与本地 GLM 模式](#3-公开-demo-与本地-glm-模式)
- [本地运行与构建](#4-本地运行与构建)
- [实验设计与数据边界](#7-实验设计与数据边界)
- [用户操作指南](docs/USER_GUIDE.md)
- [系统架构](docs/ARCHITECTURE.md)
- [部署说明](docs/DEPLOYMENT.md)
- [统计方法](docs/STATISTICS.md)
- [数据治理](docs/DATA_GOVERNANCE.md)
- [发布验收清单](docs/RELEASE_CHECKLIST.md)
- [更新日志](CHANGELOG.md)

---

> **买二手，不靠猜。** 将自然语言购物需求转化为结构化条件，并把商品匹配依据、已知风险与原文证据放在同一决策界面中。

[在线 Demo](https://xlh-dev-jpg.github.io/remarket/) · [GitHub 仓库](https://github.com/XLH-dev-jpg/remarket) · [项目规格](docs/PROJECT_SPEC.md) · [实验协议](docs/EXPERIMENT.md)

## 1. 项目简介

RE:MARKET 面向二手交易中的信息不对称问题，围绕“需求解析—商品特征与风险挖掘—多因素评分排序—可解释生成”构建消费者决策辅助研究原型。系统不是电商平台，不提供真实下单、实物鉴定、市场报价或真实卖家信息。

### 四个核心模块

1. **需求解析**：把自然语言拆解为预算上限、商品品类、重点偏好、不在意因素、风险敏感度五个字段。
2. **商品特征与风险挖掘**：从商品名称、成色、卖家描述和买家评论中提取 features 与 risks；每条风险要求保留原文 evidence。
3. **多因素评分排序**：品类与预算先进行规则粗筛（预算上限的 1.2 倍容差，最多 30 个候选），再按五维评分排序，输出 Top 20。
4. **可解释生成**：对 Top 5 生成推荐理由；风险提示保留商品记录中的原文，不将模型推测写成事实。

### 五维基准权重

| 评分维度 | 基准权重 |
| --- | ---: |
| 需求功能匹配 | 30% |
| 预算符合度 | 25% |
| 风险匹配度 | 20% |
| 成色质量 | 15% |
| 品牌态度 | 10% |

风险敏感度高时，风险维度权重调整为 30%；低时调整为 10%；其余维度按比例缩放，保证权重总和为 100%。总分由程序端重新计算，不直接采信模型返回的总分。推荐等级为：≥90 强烈推荐、80–89 推荐、70–79 谨慎推荐、<70 不推荐。评分不是购买概率、质量认证或实验准确率。

## 2. 三种推荐模式

| 模式 | 逻辑 | 输出 |
| --- | --- | --- |
| A · 无 AI | 按商品池原始顺序展示，不进行评分和解释 | 商品列表、基础字段 |
| B · 传统推荐 | 手动按品类、品牌、成色、最低价和最高价筛选；可选择价格或成色单一维度排序，默认保留原始顺序 | 条件筛选结果 |
| C · AI 辅助 | 需求解析、候选粗筛、五维评分、Top 20 排序、Top 5 解释 | 匹配分、评分明细、推荐理由、风险提示 |

## 3. 公开 Demo 与本地 GLM 模式

### GitHub Pages 公开演示

**https://xlh-dev-jpg.github.io/remarket/**

- 纯静态网页，无需安装、登录或 API Key。
- 浏览器端使用可复现的规则引擎演示三种模式。
- 使用 `data/demo-products.json` 中的 20 条模拟商品。
- 不会在公开网页中调用大模型，也不暴露任何服务端密钥。

### A/B/C 实验工作台、分析与人工标注（v1.4）

- 内置 20 条固定模拟需求，可按 Q01–Q20 载入同一条需求，分别记录 A/B/C 三种模式。
- 记录包含用例 ID、场景、需求文本、模式、引擎、商品池版本、币种、筛选条件、Top-6 商品 ID、风险输出和页面操作时长。
- 记录保存在当前浏览器 `localStorage`，刷新后可恢复；同一用例同一模式重复记录时可选择覆盖。
- 提供 A/B/C 完成进度、用例完成矩阵和 CSV 导出；数据不上传服务器。
- 页面计时仅表示按钮计时区间，不等同于规范受试者实验中的决策时长。不要在需求文本中输入姓名、手机号等身份信息。
- v1.3 新增本地 CSV 分析、A/B/C 描述统计、同商品池配对比较、Top-6 Jaccard 重合度、人工标注模板，以及 Markdown 报告和汇总 CSV 导出。

v1.4 新增人工金标准标注工作台：逐件判定 20 条固定需求与公开商品的适配关系，逐条审核商品风险原文，并复核实际实验记录。全部商品完成某需求的人工判定后才计算该需求的 Top-6 命中标签；正确识别风险数量和需求解析字段正确数由人工填写。可导出复核 CSV 至分析面板，以及 JSON 标注草稿备份。未提供预填金标准，不宣称实验有效性。

支持 P001 等匿名参与者编号、六种 A/B/C 模式顺序轮换建议、按参与者查看进度与导出全部浏览器记录。顺序轮换是确定性分配而非随机化；仍需研究人员执行正式实验流程。v1.2 本地记录继续保留，未编号旧记录归入匿名演示组。新增记录保存 C 模式的结构化解析快照。

### 本地 GLM 服务

运行本地 Python 服务后，可以调用智谱 GLM 完成需求解析、候选评分和 Top 5 解释。API Key 只从环境变量读取。

**Windows PowerShell**

```powershell
$env:ZHIPU_API_KEY="YOUR_NEW_KEY"
$env:ZHIPU_MODEL="glm-4-flash"
python api/server.py
```

**macOS / Linux**

```bash
export ZHIPU_API_KEY='YOUR_NEW_KEY'
export ZHIPU_MODEL='glm-4-flash'
python api/server.py
```

打开 `http://127.0.0.1:8501`。服务未配置密钥时，页面仍可使用规则演示；配置后会出现“使用 GLM 实时解析与推荐”按钮。模型调用、计费和可用额度取决于智谱账户；本仓库未代替用户执行真实 API 联调。

> 默认只监听 `127.0.0.1`。不要将开发服务器或含密钥的实例直接暴露到公网。

## 4. 本地运行与构建

核心运行和测试只使用 Python、Node.js 标准工具，无需安装第三方依赖。

```bash
# Python 3.10+ / Node.js 20+
python scripts/build.py
python -m http.server 8080 --directory docs
```

访问 `http://127.0.0.1:8080/`。

### Docker

```bash
docker build -t remarket .
docker run --rm -p 127.0.0.1:8080:8080 remarket
```

容器提供静态网页和本地 API 服务。若需 GLM，请通过运行环境注入 `ZHIPU_API_KEY`，不要写入镜像或 Dockerfile。

## 5. 数据清洗与风险标注

原始 CSV 不随公开仓库发布。请先确认数据集许可、币种和商品文本再分发权限；脚本不会擅自换算货币。默认输出写入已被 `.gitignore` 排除的 `data/private/`。

```bash
# 清洗、按固定随机种子抽样，输出 cleaned-sample.json 和 cleaning-stats.json
python scripts/prepare_data.py /path/to/train2.csv --encoding latin1 --sample-size 10000 --seed 42 --currency CNY

# 使用自己的智谱 Key 离线抽取 features / risks；证据必须是原文子串
python scripts/tag_risks.py data/private/cleaned-sample.json data/private/risk-tags.jsonl --limit 20 --resume
```

清洗脚本支持常见列名别名，也可通过 `--name-col`、`--price-col`、`--category-col`、`--currency-col` 等参数指定实际列名。价格币种必须由源数据币种列、明确货币符号或经核实的 `--currency` 指定；仅有数字或含义不明确的 `¥` 时不会猜测。单个商品库不允许混合币种，系统不做自动汇率换算。默认规则：按名称、价格、币种、成色去重；剔除名称、价格、类别缺失；过滤价格 `<=0` 或超过 100,000（以源币种计）；文本去除首尾空格；成色编码 1–5 映射为全新、几乎全新、良好、一般、较差。

### 可选 Chroma 语义检索

如持有获准使用的清洗后商品库，可在本机安装可选依赖并构建双集合向量库：

```bash
pip install -r requirements-rag.txt
python scripts/build_vector_db.py --goods data/private/cleaned-sample.json --requirements data/demo-queries.json --persist-dir data/private/chroma
```

默认嵌入模型为 `sentence-transformers/all-MiniLM-L6-v2`；集合为 `goods_kb` 与 `user_req_kb`。本地服务配置 `CHROMA_PERSIST_DIR=data/private/chroma` 后会尝试从 `goods_kb` 召回候选；若本地向量库或依赖不可用，会回退到商品目录。`user_req_kb` 目前用于相似需求检索扩展，不参与当前在线评分。

## 6. 目录结构

```text
remarket/
├── .github/workflows/ci.yml   # Python / Node 测试与构建检查
├── api/                       # GLM 客户端、Prompt、校验、评分、服务端
├── data/
│   ├── demo-products.json     # 20 条公开模拟商品
│   └── demo-queries.json      # 20 条新编写的模拟测试需求
├── docs/
│   ├── index.html             # GitHub Pages 发布入口
│   ├── assets/                # 构建生成的 CSS、JS、模拟商品与测试需求
│   ├── PROJECT_SPEC.md        # 与项目汇报对齐的功能规格
│   ├── PROMPTS.md             # 四阶段 Prompt 设计说明
│   ├── EXPERIMENT.md          # 配对对照实验协议
│   ├── DATA_GOVERNANCE.md     # 数据治理与发布边界
│   ├── ARCHITECTURE.md        # 系统架构与数据流
│   ├── USER_GUIDE.md          # 购物助手与研究工作台操作指南
│   ├── DEPLOYMENT.md          # 本地 / Docker / Pages 部署
│   ├── RELEASE_CHECKLIST.md  # 发布验收清单
│   └── RELEASE_NOTES_v2.0.0.md # 2.0.0 交付说明
│   └── source-audit.json      # PPT 汇报统计与公开数据审计
├── scripts/                   # 数据清洗、风险标注、向量库构建、网页构建
├── tests/                      # Python / JavaScript 自动化测试
├── web/                        # HTML 模板、CSS、交互与推荐引擎
├── Dockerfile
├── requirements-rag.txt       # 可选 RAG 依赖
├── README.md
├── VERSION                    # 单一版本号来源
├── CONTRIBUTING.md            # 贡献流程与数据约定
└── SECURITY.md                # 安全策略
```

## 7. 实验设计与数据边界

`data/demo-queries.json` 提供 20 条新编写的模拟测试需求，覆盖需求表达、预算约束、核心偏好、成色与风险、信息完整度五类场景。可按同一需求分别运行 A/B/C，计划形成 20 × 3 = 60 条模式记录。v1.2 页面支持固定用例选择、A/B/C 完成矩阵、浏览器本地持久化、手动计时、记录 Top-6 ID 与风险输出、导出 CSV；v1.3 新增本地分析面板，可读取当前浏览器记录或导入 CSV，输出分模式描述统计、配对页面操作时长差、Top-6 ID 集合 Jaccard 重合度，并导出 Markdown 报告与汇总 CSV。

分析面板全程在浏览器本地处理数据，不上传 CSV。可下载人工标注模板并填写 `top6_hit`、`gold_risk_count`、`matched_risk_count`、`parse_fields_correct`、`parse_fields_total` 后重新导入，才会计算 Top-6 命中率、风险召回率和解析字段准确率；缺少金标准时不推断这些指标。配对比较要求同一参与者（如提供）、同一用例、相同需求文本、相同商品池版本和相同币种。页面 `task_seconds` 仅表示按钮计时区间，不等同于规范受试者实验中的决策用时。具体口径见 [`docs/EXPERIMENT.md`](docs/EXPERIMENT.md)。

### 数据来源说明

项目汇报 PPT 报告原始记录 148,253 条、去重后 147,028 条、清洗后 146,283 条、抽样 10,000 条。原始 CSV 与万条商品库未纳入本公开仓库；因此这些数字是 PPT 汇报口径，尚未由当前公开仓库对同一份源数据重新复现。当前公开演示仅包含 20 条模拟商品和 20 条新编写的模拟需求，不能将其称为万条知识库或原项目的完整 40 条需求集。

## 8. 测试

```bash
python -m compileall -q api scripts tests
python -m unittest discover -s tests -v
node --test tests/*.test.js
python scripts/build.py
```

GitHub Actions 会在 push / pull request 时执行 Python 测试、JavaScript 测试和静态网页构建一致性检查。真实 GLM API 联调和完整用户实验不属于自动化测试范围。

## 9. 安全与开源说明

- 不要提交 `.env`、API Key、原始 CSV、私有商品库、向量库、未匿名化实验记录。
- 若真实密钥曾进入旧压缩包、聊天记录或 Git 历史，应立即在服务商控制台撤销并重新生成。
- 模型输出的风险证据必须是原文子串；即便通过字符串校验，也不等于专业验机或事实认证。
- 本仓库暂不附加开源许可证。公开前请由 D-4 项目组确认代码、素材、模拟数据和团队署名的发布授权；在授权明确前，不应将其描述为已获 OSI 许可的开源项目。


### v1.5 探索性配对统计

05 分析面板新增配对统计与参与者差值分布图。完整 A/B/C 数据按商品池版本、币种与 C 模式引擎（rule / glm）分层；只有格式有效的匿名编号（P001 等）参与推断。每个参与者先对可比较用例求平均差，再按参与者等权计算。

- 两项结果指标：页面操作时长（秒）、人工标注 Top-6 命中率差（百分点）。
- 三个预设对比：B−A、C−A、C−B；报告平均差、中位差、双侧精确符号检验、非参数中位差置信区间、配对标准化差 dz 和 Holm 校正 p 值。
- 每项指标要求该用例三个模式均有有效值；匿名数据、缺失值和不可比商品池不用于推断。小样本、全零差或零方差时，无法估计的指标留空。
- 图表展示参与者平均差的分布；可导出独立 Markdown 统计报告。现有描述统计与 CSV 导出保持兼容。

以上是分析能力，而非实证结果。当前仓库没有真实受试者数据；编号不证明参与者独立性，页面计时不等于决策时长。具体方法和限制见 [统计方法](docs/STATISTICS.md)。


### v1.6 产品体验与界面

默认进入购物助手，顶部可切换研究实验室。新版使用银白、石墨灰、蓝色交互、原生系统字体与响应式卡片布局；商品插图是 CSS 绘制的通用品类示意，并非真实商品照片。

购物助手支持公开模拟商品的本地收藏、最多三件商品并列对比、独立五维权重试算及 Markdown 购买前核查清单。权重试算只使用规则引擎的原始维度分数，不修改推荐排序、GLM 返回值或研究记录。收藏仅记录公开商品 ID，不储存私有商品库内容。研究实验室保留 A/B/C 实验、人工标注和统计模块。

详见 [界面与决策交互说明](docs/PRODUCT_UI.md)。


### v1.7 视觉与研究工作台细化

新增浅色、深色、跟随系统三种外观选择，浏览器本地记忆主题。优化商品详情弹窗、空状态、首页入场过渡和快捷导航。研究实验室增加当前参与者的固定用例记录进度、完整 A/B/C 组数量与模块跳转入口；完成度仅表示记录覆盖，不表示数据质量或统计可比性。保留键盘焦点、减少动态效果偏好和窄屏适配。推荐、收藏、标注、统计和实验记录的数据口径不变。


## 10. v2.0.0 项目交付

v2.0.0 将项目整理为完整的公开演示与本地开发交付结构：

- `VERSION` 作为唯一版本号来源，构建脚本生成带版本标记的 Pages 页面。
- 新增系统架构、用户指南、部署指南、发布验收清单和正式交付说明。
- 增加 HTTP 服务基础测试与发布完整性测试，检查状态接口不泄露密钥、错误请求处理、响应安全头、静态资源引用、源文件与发布资产同步及演示数据结构。
- CI 增加 Python 编译检查，保留 Python / JavaScript 测试与构建产物一致性检查。

**验收边界：** 自动化 CI 不替代真实浏览器视觉验收、智谱 GLM 账户联调、正式受试者实验、数据授权审查或团队署名授权。当前仓库没有附加开源许可证；公开可浏览不代表允许他人自由复制、修改或再发布。详见 [v2.0.0 交付说明](docs/RELEASE_NOTES_v2.0.0.md)。
