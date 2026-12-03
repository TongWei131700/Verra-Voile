---
name: deploy-frontend
description: 签名发布并验证 Verra Voile 前端 SSG 版本，或通过 Workbench 恢复生产服务。
---

# 前端部署

日常发布从前端仓库运行 `npm run deploy:frontend`。前后端一起发布运行 `npm run deploy`。命令签署已提交的版本，等待生产服务器返回实际结果。详见 [生产部署](../../../scripts/release/README.md)。

## Workbench 恢复

生产站点为 https://www.europewedding.cn/。使用已有的阿里云 Workbench 终端，以 `admin` 公钥会话操作。发布根目录为 `/var/www/verra-voile-releases`，站点配置为 `/etc/nginx/sites-enabled/verra-voile`。发布前用 `sudo -n nginx -T` 核对当前站点的 root。公网 SSH 若在认证前断开，直接使用 Workbench。服务器禁用 root 和密码登录。

1. 检查工作区与规格，提交本次发布文件，推送发布提交到 GitHub。记下完整 SHA。若 GitHub 连接在 TLS 阶段中断，可保持证书校验并有限重试，例如使用 `git -c http.version=HTTP/1.1 fetch`。只有核对预期提交 SHA 后才开始构建。
2. 在 Workbench 的临时目录中拉取前端仓库并核对提交 SHA。以普通用户用 Node 24 安装锁定依赖，执行 `npm run spec:check`、`VITE_API_URL=https://europewedding.cn npm run build:seo` 和本次相关回归测试。可用 `npm exec --yes --package=node@24 -- bash -c '…'` 使用隔离 Node 24。长构建用 `nohup` 写入日志，跟踪到完成。生产机已有隔离的 Chrome 运行库。构建前设置 `export LD_LIBRARY_PATH="$HOME/.cache/verra-ssg/ubuntu24/root/usr/lib/x86_64-linux-gnu"`，并用 `ldd` 确认 Puppeteer Chrome 没有缺失依赖。
3. 验证 SSG manifest 的全部计划页面均已生成，首页及主要栏目 HTML 和静态资源齐全。前端从生产 API 读数据。单独的数据库迁移按该迁移的授权和流程执行。
4. 将产物复制到以日期和 SHA 命名的独立发布目录。保留上线前的发布目录，必要时合入仍可能被旧页面引用的哈希资源。备份 Nginx 配置到 sites-enabled 之外。只更新站点的前端 root，保留 API、雷达和其他路由。先执行 `sudo -n nginx -t`，通过后再 reload。
5. reload 后旧 worker 可能短暂响应。用生产域名结合 `curl --resolve www.europewedding.cn:443:127.0.0.1` 直连源站，在有限时间内重试，直到首页与新产物一致。逐个请求新版入口 JS/CSS 并核对内容，确认主要 SSG 页面可访问，再从公网复验。超过等待窗口仍有差异时恢复配置备份并重新加载 Nginx。
