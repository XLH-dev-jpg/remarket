# RE:MARKET · 二手商品消费者认知决策辅助系统

> **买二手，不靠猜。** 一个围绕二手商品信息不对称、需求理解与风险解释的消费者决策研究原型。源自 D-4 小组 2026 年 11 月项目汇报与原始 Demo。

![项目界面](docs/preview.png)

## 1. 项目价值与功能

将自然语言购物需求结构化为预算、品类、关注项、忽略项、风险敏感度；以同一商品池对照三种推荐模式，帮助用户识别预算匹配和需要核验的风险。

| 模式 | 实现 | 使用条件 |
| --- | --- | --- |
| A 无 AI | 原始列表、分页、详情 | 无需密钥 |
| B 传统推荐 | 品类 / 品牌 / 成色 / 最高价筛选，价格或成色排序 | 无需密钥 |
| C 辅助推荐 | 硬约束筛选、五维动态评分、匹配依据、风险提示 | 浏览器可复现规则版 |
| C GLM 实时模式 | 服务端需求解析与候选评分、ID/预算/分数校验、源风险展示 | 本地 Python 服务 + 自有 API Key |

公开演示包含原 Demo 的 12 部手机、8 台笔记本（均为模拟商品），另附原始 40 条模拟需求。它不是电商平台，不提供真实下单、实物鉴定、市场报价或真实卖家信息。公开演示**不调用 LLM**；本地 GLM 模式保留可选真实调用。匹配分是启发式评分或模型判断，不是准确率、概率或实验提升百分比。

## 2. 运行

### 直接浏览（零依赖）

打开 `docs/index.html` 即可，无需网络、安装、密钥；所有资源内嵌。也可运行：

```bash
python -m http.server 8080 --directory docs
```

然后访问 `http://localhost:8080/`。

### 本地真实 LLM 模式（Python 3.10+）

Windows PowerShell：

```powershell
$env:ZHIPU_API_KEY="YOUR_NEW_KEY"
python api/server.py
```

macOS / Linux：

```bash
export ZHIPU_API_KEY='YOUR_NEW_KEY'
python api/server.py
```

访问 `http://127.0.0.1:8501`。有密钥时会出现实时 GLM 按钮；模型名可通过 `ZHIPU_MODEL` 设置。不配置密钥亦可正常使用规则版。请求只从本地服务发送至智谱 API；不要输入隐私或敏感信息。API 是否可用、计费与配额取决于你的服务账户。本服务默认仅绑定本机，不是公网生产后端。

### Docker 静态演示

```bash
docker build -t remarket .
docker run --rm -p 127.0.0.1:8080:8080 remarket
```

## 3. 系统结构

```mermaid
flowchart TD
    Q[用户自然语言需求] --> P[结构化解析]
    P --> F[品类与预算硬约束]
    K[模拟商品库 / 已有风险描述] --> F
    F --> R[五维规则评分 或 本地 GLM]
    R --> V[校验 ID、预算、分数]
    V --> O[排序 / 推荐理由 / 风险 / 详情]
    O --> E[三模式记录与 CSV 导出]
    E --> Q
    D[私有原始 CSV] --> C[可复现清洗与抽样]
    C --> T[可选 LLM 风险标签与原文证据校验]
```

独立离线预处理脚本与在线演示隔离，避免原始英文商品的未核实币种被当成人民币。原项目的四阶段 Prompt 模板保留于 `docs/original-prompts/`。原 PPT 中提出 Chroma 与 all-MiniLM-L6-v2 双库语义召回；本发布版本未集成该向量检索，不将其列为已上线功能。

规则版使用五个维度（预算、成色、品类、偏好、风险），默认权重 20%、15%、10%、30%、25%。风险敏感度高时风险权重上升至 35%、偏好降至 20%；低时分别为 15%、40%。评分公式和规则在 `web/engine.js` 中公开，详情页显示每项分数和权重。具体风险来自模拟样本而非自动验机，未匹配文本不代表不存在风险。当前支持手机、笔记本、平板、耳机、相机的关键词解析，只有前两类有样本；其它自然语言表达和隐含需求可能无法正确识别。严格预算约束比原方案 1.2 倍宽筛更适合直接展示，但与原实验口径不同。

## 4. 目录

```text
remarket/
├── api/server.py              # 可选 GLM 服务端接口
├── data/                      # 20 个模拟商品、40 条模拟需求
├── docs/                      # 可部署的单文件网站、项目原 Prompt、数据审计
├── scripts/prepare_data.py     # 原始数据清洗和固定种子抽样
├── scripts/tag_risks.py        # 可选私有数据风险标注与逐字证据校验
├── scripts/build.py            # 生成可部署的 HTML
├── web/                       # HTML 模板、CSS、推荐引擎与交互
├── tests/                     # JS/Python 单元测试
├── .github/workflows/ci.yml    # 自动测试与构建一致性检查
├── Dockerfile                 # 静态容器部署
└── README.md
```

## 5. 数据治理与复现

原 PPT 报告：原始记录 148,253、去重 147,028、清洗 146,283、抽样 10,000；本次原始包中实际全量 JSON 有 10,002 条，带标签全量文件只有 215 条，抽样 JSON 1,000 条。不能将这些不同口径混称为已完成万条风险标注。新清洗脚本按更严格的空值/文本处理规则重跑后的实际统计见 `docs/source-audit.json`。原始数据许可、币种和商品描述转载权未确认，原始 CSV、原商品库、媒体素材、实验输出与真实密钥不进入公开仓库。40 条需求为原项目模拟需求，并不是用户访谈。

持有原始 `train2.csv` 的项目成员可运行：

```bash
python scripts/prepare_data.py /path/to/train2.csv --encoding latin1
# 仅本机运行，需要自己的密钥，默认每次处理 20 条，支持断点
python scripts/tag_risks.py data/private/kb.json data/private/annotations.jsonl --limit 20
```

离线标注检查 evidence 是否为描述原文子串，但不保证语义判定正确。禁止将私人数据与 API Key 提交 Git。**原始 ZIP 包含真实 `.env` 文件，原密钥应在服务方控制台撤销并重新生成。** 示例 `.env.example` 仅为变量说明，运行时从环境变量读取。

## 6. 实验与测试

参见 [实验协议](docs/EXPERIMENT.md)。页面可逐次记录 A/B/C 的 Top-6 ID、风险输出、筛选条件、引擎和页面交互耗时并导出 CSV；无真实人工标注的情况下不报告命中率和认知效率增益。

```bash
node --test tests/engine.test.js
python -m unittest discover -s tests
python scripts/build.py
```

本地验证：JavaScript 与 Python 单元测试、模拟模型响应（无效 ID、超预算、重复及无效分数）、浏览器端模式切换、分页、筛选、详情、CSV 导出、空结果及移动端布局。未调用真实 GLM 接口，未验证真实用户实验，未验证公网部署。CI 已配置但需上传 GitHub 后运行。

## 7. 发布 GitHub Pages

1. 在自己的 GitHub 新建一个名为 `remarket` 的 Public 仓库（建议空仓库）。
2. 将项目根目录全部文件提交至 `main`，包含隐藏目录 `.github` 和 `.gitignore`。
3. 仓库 Settings → Pages → Build and deployment，选择 **Deploy from a branch**，分支 `main`、目录 `/docs`，Save。
4. 在 Pages 页面查看实际部署地址和部署状态；常规项目地址为 `https://<你的GitHub用户名>.github.io/remarket/`，仅成功部署后有效。

有 Git 环境时也可在解压后的项目根目录使用：

```bash
git init -b main
git add .
git commit -m "Release RE:MARKET v1.0"
git remote add origin https://github.com/<你的GitHub用户名>/remarket.git
git push -u origin main
```

正式公开前应由原项目团队确认署名、代码及模拟数据的发布权限。当前未擅自授予开源许可；确认后可补充 LICENSE。
