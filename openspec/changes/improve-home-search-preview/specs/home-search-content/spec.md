# Spec Delta

## ADDED Requirements

### Requirement: 首屏简介和代表性照片

首页 SHALL 在预渲染 HTML 中提供与搜索摘要一致的首屏介绍，并在规划指南中提供带替代文本的代表性婚礼照片。图片预览地址 SHALL 与指南照片一致。

#### Scenario: 在桌面与移动端读取首页

- **WHEN** 浏览器直接打开预渲染的首页且客户端 JavaScript 尚未启动
- **THEN** 首屏介绍可见，原分类入口仍可操作，指南照片可通过 HTML 图片地址读取
