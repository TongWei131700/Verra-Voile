## ADDED Requirements

### Requirement: 首页保持分类布局

桌面端和移动端首页 SHALL 使用原有封面、标题和分类导航。首页 SHALL 在元数据中提供搜索摘要和预览图片，并省略正文中的摘要面板与筹备指南。

#### Scenario: 直接加载首页预渲染 HTML
- **WHEN** 用户打开首页或浏览其分类
- **THEN** 可以浏览原有分类并使用导航，页面不出现额外的摘要面板或筹备指南

## REMOVED Requirements

### Requirement: 首页提供可访问的婚礼规划说明
**Reason**: 用户要求恢复原有分类页面。
**Migration**: 使用首页分类导航进入相应栏目。

### Requirement: 首屏简介和代表性照片
**Reason**: 用户要求移除额外可见内容。
**Migration**: 搜索摘要和预览图片由首页元数据提供。
