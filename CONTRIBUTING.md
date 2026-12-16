# 贡献指南

## 开发环境

- Python 3.10+
- Node.js 20+
- Git

核心功能和测试无需安装第三方依赖。可选 Chroma RAG 依赖见 `requirements-rag.txt`。

## 开发流程

1. Fork 或创建功能分支。
2. 修改 `web/`、`api/`、`scripts/` 或测试。
3. 若改变页面资源、版本号或模拟数据，按需运行构建并提交生成产物。
4. 添加或更新对应自动化测试。
5. 本地运行部署指南中的验证命令。
6. 提交 Pull Request，说明动机、实现、验证结果、兼容性和已知限制。

## 代码与数据约定

- 不在前端代码中写入 API Key 或其他秘密。
- 不提交原始市场数据、未经授权的商品文本、私有向量库或可识别个人的实验记录。
- 不将模拟商品或模拟需求描述为真实交易样本。
- 风险证据必须能追溯到商品原始文本；模型输出需要经过校验。
- 统计结论应说明分析单位、样本量、缺失数据、配对条件和推断限制。
- 变更数据结构时，保留兼容性说明与测试。
- 版本发布前检查 `docs/RELEASE_CHECKLIST.md`。

## 测试

```bash
python -m compileall -q api scripts tests
python -m unittest discover -s tests -v
node --test tests/*.test.js
python scripts/build.py
git diff --exit-code -- docs/index.html docs/assets index.html
```

## 许可证

当前仓库尚未选择并附加开源许可证。贡献者提交代码前应确认其有权授权项目使用；不要擅自将仓库标记为 MIT、Apache-2.0 或其他许可证。
