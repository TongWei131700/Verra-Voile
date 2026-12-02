# Proposal

## Why

线上首页的预渲染 HTML 已有正文。浏览器启动 React 时，首页异步模块可能触发路由转圈，首页挂载后还会用整页骨架屏等待七张封面图。

## What Changes

- 首页组件随应用入口同步加载。
- 首次渲染直接展示分类标题和链接。每张封面图独立加载，等待期间显示对应卡片的底色。

## Capabilities

### New Capabilities

- `home-first-paint` 约定首页在预渲染、客户端启动、慢图及图片失败时的可见行为。

## Impact

涉及前端首页路由和封面样式。使用首页 SSG 产物验证首次访问。
