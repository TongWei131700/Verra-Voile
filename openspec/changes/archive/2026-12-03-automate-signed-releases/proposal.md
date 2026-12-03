## Why

目前前端发布依赖人工打开远程终端。需要从开发机签署指定版本，由服务器执行并回报结果。

## What Changes

- 引入固定目标、签名校验和发布回执。
- 增加前端的发布前验证、上线验证和失败恢复流程。

## Capabilities

### New Capabilities
- `signed-release`：从本机命令触发前端生产发布。

## Impact

发布命令、生产服务和运维流程。
