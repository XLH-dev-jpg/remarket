# 四阶段 Prompt 设计说明

> 说明：以下模板是依据 D-4 汇报 PPT 中四个模块的输入、输出约束重新整理的工程版，不声称是团队原始 Prompt 的逐字复刻。项目组应在取得原始 Prompt 后逐项核对。

## Prompt 1：用户需求解析

**输入**：用户自然语言购物需求。

**输出 JSON 字段**：

```json
{
  "budget_max": 2500,
  "category": "手机",
  "key_factors": ["电池健康度", "续航"],
  "indifferent_factors": ["外观轻微划痕"],
  "risk_sensitivity": "高"
}
```

要求：只输出 JSON；无预算用 `null`；不确定字段不擅自补齐；风险敏感度仅为低/中/高。

## Prompt 2：商品特征与风险挖掘

**输入**：商品名称、成色、卖家描述、买家评论。

**输出 JSON 字段**：`features` 字符串数组；`risks` 数组，每项包含 `description`、`severity`（Low/Medium/High）和 `evidence`。

约束：`evidence` 必须是输入原文的逐字子串；没有证据时风险数组为空；不得根据品牌、型号常识推断商品故障。

## Prompt 3：多因素评分

输出每个候选商品的五个 0–100 维度分：`functionality_match`、`budget_fit`、`risk_match`、`condition_quality`、`brand_attitude`。基准权重为 30%、25%、20%、15%、10%。风险敏感度高时加大风险维度权重，低时降低；总分由程序端按权重重新计算，模型不得直接决定最终总分。

## Prompt 4：推荐解释

对 Top 5 输出 `id`、`reason`、`risk_warning`。理由需同时说明匹配依据与明显短板；风险提示必须能回溯到商品原文。若没有明确风险证据，应写“当前样本未提供明确风险记录，仍需自行验机”，不得写“无风险”。
