# agent-reply-rendering Specification

## Purpose

让用户在婚礼灵感助手中横向比较场地、位置、人数和报价，并在刷新后继续以相同的表格形式查看当前会话的历史回复。

## Requirements

### Requirement: 原始标记表格的回复渲染

婚礼灵感助手 SHALL 将原始表格标记后的完整 Markdown 表格行显示为多列表格，并在原单元格内显示场地卡片。

#### Scenario: 缺失结束标记的场地对比

- **WHEN** 回复包含 `[TABLE]` 及连续的 Markdown 表头和数据行，且没有结束标记
- **THEN** 表头、数据与卡片显示在对应的列中，起始标记隐藏，后续正文正常显示

#### Scenario: 刷新已保存的回复

- **WHEN** 用户刷新并恢复带原始表格标记的历史回复
- **THEN** 场地对比仍显示为表格
