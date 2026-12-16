# RE:MARKET 系统架构

## 1. 系统边界

RE:MARKET 是二手商品消费者认知决策辅助研究原型。公开 GitHub Pages 只发布静态前端与模拟数据；可选 GLM 能力仅在用户本机启动 Python 服务后使用。公开 Demo 不连接 GLM，不接收用户上传的私有商品库或实验记录。

## 2. 总体架构

\`\`\`mermaid
flowchart TB
  U[用户浏览器]
  GH[GitHub Pages / docs]
  HTML[HTML + CSS + 静态 JS]
  DATA[20 条模拟商品 + 20 条模拟需求]
  LS[(浏览器 localStorage)]
  U --> GH --> HTML
  HTML --> DATA
  HTML <--> LS
  subgraph Browser[浏览器本地执行]
    APP[应用与视图状态]
    RULE[规则解析 / 五维评分]
    SHOP[收藏 / 商品比较 / 权重试算]
    LAB[A/B/C 记录 / 人工标注 / 数据分析]
  end
  HTML --> APP
  APP --> RULE
  APP --> SHOP
  APP --> LAB
\`\`\`

## 3. 本地 GLM 服务（可选）

\`\`\`mermaid
flowchart TD
  B[本机浏览器] -->|POST /api/recommend| S[api/server.py]
  S --> V[输入校验与币种校验]
  V --> P[GLM 需求解析]
  P --> C[候选商品召回]
  C --> R{本地 Chroma 可用?}
  R -->|是| CH[goods_kb 语义召回]
  R -->|否| CAT[本地商品目录]
  CH --> FILTER[品类 / 预算硬筛]
  FILTER -->|不足 30 件| FALLBACK[商品目录按原序补足]
  FILTER -->|达到候选上限| SCORE[GLM 五维评分]
  FALLBACK --> SCORE
  CAT --> SCORE
  SCORE --> VAL[商品 ID / 偏好与风险原文证据校验]
  VAL --> DET[程序端确定性加权总分]
  DET --> EX[Top-5 原文摘录 + 程序化评分摘要]
  EX --> B
\`\`\`

Chroma 候选先按相关性排序，再执行品类与预算硬筛；不足 30 件时按商品目录原始顺序补足，并在 API 的 retrieval_mode 中标记 chroma、chroma+catalog、catalog_fallback 或 catalog。实验记录保留该字段以便审计召回来源。本地服务默认监听 \`127.0.0.1:8501\`。智谱 API Key 仅从服务端环境变量 \`ZHIPU_API_KEY\` 读取。模型输出的总分不会直接作为最终总分；服务端按经过校验的五维分数重新计算。匹配证据必须同时属于用户明确提出的偏好项、且是商品源文本的连续子串；风险与解释摘录也必须通过源文本校验。模型自由文本理由不会直接展示，程序使用维度分数和已校验摘录生成摘要。GLM 五维分数仍是模型估计，不等于经人工金标准验证的准确率。

## 4. 前端模块职责

| 文件 | 职责 |
|---|---|
| \`web/template.html\` | 页面结构、购物/研究工作空间、语义化控件 |
| \`web/style.css\` | Apple-inspired 银白/石墨/蓝色视觉、响应式与深色主题 |
| \`web/engine.js\` | 规则需求解析、候选筛选、五维评分 |
| \`web/app.js\` | 页面状态、商品卡片、模式切换、详情与可选本地 API 调用 |
| \`web/decision.js\` | 浏览器本地收藏、最多三件商品对比、权重试算与清单导出 |
| \`web/experiment.js\` | A/B/C 用例、匿名参与者记录、计时与 CSV 导出 |
| \`web/gold.js\` | 人工适配标签、风险证据和实验记录复核 |
| \`web/analysis.js\` / \`web/stats.js\` | CSV 解析、描述统计、参与者级配对推断与报告 |
| \`web/ui.js\` | 主题偏好、研究概览与视图辅助交互 |

## 5. 构建与发布

\`scripts/build.py\` 以 \`web/template.html\` 和 \`web/*.js\` 为源文件，读取 \`VERSION\`，生成 \`docs/index.html\` 并同步静态资源到 \`docs/assets/\`。生成文件必须提交到 GitHub；CI 会重新构建并检查 Git 工作区是否产生差异。

## 6. 数据流与隐私

- 公开商品、测试需求均为仓库内模拟数据。
- 收藏、主题、实验记录和标注草稿写入当前浏览器 localStorage。
- CSV 导入、统计、标注与报告导出均在当前浏览器完成。
- 浏览器 localStorage 不是跨设备云同步，也不等同于受控研究数据仓库。
- 不应在需求文本或实验记录中输入姓名、手机号、账号等直接身份信息。
- 不要公开上传原始商品数据、私有向量库、API Key 或未经授权的实验数据。
