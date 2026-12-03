# home-search-content Specification

## Purpose

让用户和搜索系统通过首页预渲染 HTML 理解欧婚纪提供的欧洲婚礼规划内容，找到相应分类，并获得一致的搜索摘要和分享预览。

## Requirements

### Requirement: 首页输出一致的搜索和分享信息

首页 SHALL 输出与可见内容一致的标题、摘要、规范链接、分享图及关联的品牌与网站结构化数据。

#### Scenario: 读取首页搜索元数据

- **WHEN** 搜索系统读取预渲染的首页 HTML
- **THEN** 标题和摘要明确描述欧洲目的地婚礼，分享图为绝对地址，结构化数据解析成功并使用一致的首页规范地址

### Requirement: 首页保持分类布局

桌面端和移动端首页 SHALL 使用原有封面、标题和分类导航。首页 SHALL 在元数据中提供搜索摘要和预览图片，并省略正文中的摘要面板与筹备指南。

#### Scenario: 直接加载首页预渲染 HTML
- **WHEN** 用户打开首页或浏览其分类
- **THEN** 可以浏览原有分类并使用导航，页面不出现额外的摘要面板或筹备指南

### Requirement: Rocky 旧入口永久重定向

站点 SHALL 将 HTTPS 路径 `/rocky/` 永久重定向到 `https://europewedding.cn/`，适用于站点的两个主机名。

#### Scenario: 从搜索结果访问旧地址

- **WHEN** 用户通过正式域名或 www 子域访问该旧入口
- **THEN** 首次响应为 HTTP 301，Location 指向规范首页
