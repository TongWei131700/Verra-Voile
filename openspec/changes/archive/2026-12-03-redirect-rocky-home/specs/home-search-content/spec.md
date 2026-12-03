## ADDED Requirements

### Requirement: Rocky 旧入口永久重定向

站点 SHALL 将 HTTPS 路径 `/rocky/` 永久重定向到 `https://europewedding.cn/`，适用于站点的两个主机名。

#### Scenario: 从搜索结果访问旧地址

- **WHEN** 用户通过正式域名或 www 子域访问该旧入口
- **THEN** 首次响应为 HTTP 301，Location 指向规范首页
