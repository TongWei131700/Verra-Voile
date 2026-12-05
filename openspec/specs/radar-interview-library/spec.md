# radar-interview-library Specification

## Purpose

在每周雷达提供独立的 AI 面试题库。用户可以把手头的 Markdown 面试题保存为独立文档，并在同一浏览器中随时重新打开阅读。

## Requirements

### Requirement: 导入面试题
AI 面试题标签 MUST 接受粘贴 Markdown 或选择单个 Markdown 文件，每份文档生成一个条目。

#### Scenario: 粘贴后保存
- **WHEN** 用户粘贴非空 Markdown 并保存
- **THEN** 页面新增并打开一条包含该文档的记录

#### Scenario: 上传单个 Markdown 文件
- **WHEN** 用户选择一个可读取且非空的 Markdown 文件
- **THEN** 页面新增并打开一条包含该文档的记录

#### Scenario: 导入失败
- **WHEN** 文档为空、格式不支持或本地存储写入失败
- **THEN** 页面给出错误提示并保留已有记录

### Requirement: 本地持久化和阅读
系统 MUST 在当前站点和浏览器保存条目并以 Markdown 格式展示正文，文档中的原始 HTML MUST NOT 执行。

#### Scenario: 刷新后打开记录
- **WHEN** 用户刷新页面并展开已保存的条目
- **THEN** 页面显示保存的正文及其 Markdown 排版
