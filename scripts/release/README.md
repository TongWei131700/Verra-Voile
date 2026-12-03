# 生产部署

在前端仓库运行 `npm run deploy`，按后端、前端顺序发布两边当前已提交的版本。也可运行 `npm run deploy:frontend` 或 `npm run deploy:backend`。在后端仓库运行 `npm run deploy` 会单独部署后端。

命令以本机 `~/.ssh/verra-deploy-ed25519` 签署请求，使用仓库现有的 GitHub 推送权限提交标签，并等待服务器返回同一请求和提交的结果。需要部署指定提交时，可以在命令后追加 `-- <commit>`，适用于单端部署。返回码为 0 表示服务器完成上线验证。

生产服务器使用 `verra-deploy.timer` 定时检查签名发布标签，从 GitHub 官方 API 取回标签签名，并按完整提交号下载 GitHub 官方归档。服务端公钥位于 `/etc/verra-deploy/allowed_signers`。每次发布的日志可通过 `journalctl -u verra-deploy.service` 查看，公网回执只含目标、版本、状态、编号和时间。

Ubuntu 上的首页浏览器测试使用 `/etc/apparmor.d/verra-deploy-chrome` 为生产构建缓存中的 Chrome 启用自身沙箱。升级锁文件中的 Puppeteer Chrome 版本时，把该配置中的 Chrome 路径更新为新版本，并使用 `apparmor_parser -r` 重新加载后再运行浏览器测试。

前端构建检查通过后原子切换 Nginx 的站点目录。后端通过 `verra-api.service` 启动，读取原有服务器配置和上传文件。上线验证失败时，发布脚本会尝试恢复上一版本。
