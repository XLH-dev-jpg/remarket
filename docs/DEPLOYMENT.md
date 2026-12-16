# RE:MARKET 部署指南

## 1. 环境要求

- Python 3.10 或更高版本。
- Node.js 20（仅用于运行 JavaScript 自动化测试）。
- 核心规则引擎、静态前端和测试使用 Python / Node 标准库；可选 RAG 需要额外依赖。

## 2. 本地构建与预览

在仓库根目录执行：

```bash
python scripts/build.py
python -m http.server 8080 --directory docs
```

浏览器访问 `http://127.0.0.1:8080/`。此方式仅预览静态站点，不启动 GLM API。

## 3. 可选 GLM 服务

安装 Python 后，在本地 shell 设置环境变量：

**macOS / Linux**

```bash
export ZHIPU_API_KEY='替换为自己的密钥'
export ZHIPU_MODEL='glm-4-flash'
# Optional private catalog; must be a cleaned JSON array with one declared currency
export REMARKET_PRODUCTS_PATH='data/private/cleaned-sample.json'
# Optional manual version override; update it whenever the catalog contents change
# export REMARKET_CATALOG_VERSION='catalog-2026-12-v1'
python api/server.py
```

**Windows PowerShell**

```powershell
$env:ZHIPU_API_KEY='替换为自己的密钥'
$env:ZHIPU_MODEL='glm-4-flash'
# Optional private catalog; must be a cleaned JSON array with one declared currency
$env:REMARKET_PRODUCTS_PATH='data/private/cleaned-sample.json'
# Optional manual version override; update it whenever the catalog contents change
# $env:REMARKET_CATALOG_VERSION='catalog-2026-12-v1'
python api/server.py
```

默认监听 `127.0.0.1:8501`。若设置 `REMARKET_PRODUCTS_PATH`，服务会读取该 JSON 商品数组，并默认根据规范化后的商品内容计算 `private-sha256-<16位摘要>` 作为商品池版本。也可设置 `REMARKET_CATALOG_VERSION` 使用人工版本号；人工覆盖时，商品内容一旦改变必须同步更新版本号，否则实验分析可能错误地把不同商品池视为同一版本。打开 `http://127.0.0.1:8501`，本地服务检测到密钥后才会显示 GLM 操作入口。API 调用可能产生费用，具体取决于智谱账户、模型和服务政策。

不要把 API Key 写入 `.env` 并提交仓库、前端 JavaScript、浏览器 localStorage 或截图。若密钥曾公开，应立即撤销并轮换。

## 4. Docker（可选）

```bash
docker build -t remarket .
docker run --rm -p 127.0.0.1:8080:8080 remarket
```

以上端口绑定将服务限制在宿主机回环地址。容器内部服务监听 `0.0.0.0:8080` 是容器网络所需行为，不代表应将该开发服务直接暴露到公网。

需要 GLM 时，通过容器运行环境注入 `ZHIPU_API_KEY`，不要写入 Dockerfile 或镜像层。该服务没有生产级身份认证、速率限制、TLS 终止和租户隔离，不适合直接部署为公开多用户 API。

## 5. GitHub Pages

仓库当前公开站点由 GitHub Pages 发布，站点文件位于 `docs/`。构建流程：

1. 修改 `web/` 中的源文件。
2. 更新 `VERSION`（仅在正式发布版本时）。
3. 执行 `python scripts/build.py`。
4. 将生成的 `docs/index.html`、`docs/assets/` 与源文件一并提交。
5. CI 运行 Python / JavaScript 测试、站点构建及生成文件一致性检查。
6. 推送至 `main` 后，GitHub Pages 自动发布配置的站点目录。

不要只修改 `docs/assets/` 或 `docs/index.html`；它们是构建产物，下一次构建会被源文件覆盖。

## 6. 验证命令

```bash
python -m compileall -q api scripts tests
python -m unittest discover -s tests -v
node --test tests/*.test.js
python scripts/build.py
git diff --exit-code -- docs/index.html docs/assets index.html
```

GitHub Actions 执行同等的自动化质量门禁。自动化测试不覆盖真实 GLM 账户联调、真实浏览器视觉验收或正式受试者实验。
