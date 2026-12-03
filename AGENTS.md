# 前端开发约定

本仓库负责婚礼商城的 React、TypeScript 和 Vite 客户端。路由在 `src/App.tsx`，页面在 `src/pages/`，跨页面的购物车和 API 逻辑在 `src/utils/`。后端位于同级仓库 `../Verra-Voile-End`。项目技能见 [SKILLS.md](SKILLS.md)。

## 生产发布

用户说「部署」时，从本仓库运行 `npm run deploy`，依次部署后端和前端。用户指定一端时，运行 `npm run deploy:frontend` 或 `npm run deploy:backend`。核对目标提交后提交签名请求并等待公网回执，详见 [生产部署](scripts/release/README.md)。Workbench 用于安装和故障恢复。

## 规格驱动开发（SDD）

使用 Node.js 22.20 或更高版本（推荐 24）。首次开发或锁文件更新后运行 `npm ci`。通过 `npm run spec -- <命令>` 调用本仓库锁定的 OpenSpec CLI。

1. 修改前阅读 `openspec/specs/<能力>/spec.md` 和 `openspec/changes/` 下相关的进行中变更。正式规格记录当前行为，进行中的变更描述要交付的行为。
2. 新增或改变用户可见行为、接口契约时，先运行 `npm run spec -- new change <变更名>`。使用简短的连字符英文名称，如 `add-cart-quantity`。运行 `npm run spec -- status --change <变更名>` 查看所需产物，用 `npm run spec -- instructions specs --change <变更名>` 获取规格模板。在变更目录写明动机、相对现状的差异和实现任务。每条要求用 MUST 或 SHALL 表达，并给出可验证的 WHEN / THEN 场景。
3. 前后端共同改变 HTTP 或 Socket.IO 契约时，两边使用同一变更名。前端规格写明用户可见结果和客户端对请求或响应的处理。字段、鉴权、错误和兼容要求与后端规格对齐。
4. 先运行 `npm run spec -- validate <变更名> --strict` 检查变更规格，再对照场景实现并验证。仅调整内部结构、修正说明文字，或修复实现使其符合已有规格时，可沿用现有规格。修复行为偏差时，用对应的场景验证回归。
5. 在仓库根目录执行 `npm run spec:check`。前端代码改动运行 `npm run build`，并按影响范围运行 `package.json` 中的浏览器测试。浏览器测试需要先启动开发服务，使用 `BASE_URL` 指向实际地址。交付完成后运行 `npm run spec -- archive <变更名> --yes` 更新正式规格，再运行 `npm run spec:check` 验证归档结果。

## 提交与 CI

每次 push 和 PR 都会校验 OpenSpec 结构。涉及业务代码的 PR 同时检查变更与规格之间的关联。改变行为时，随 PR 提交相应能力的正式规格或活动变更的 `spec.md`。如果先前提交的规格已覆盖本次实现，在 PR 正文单独写一行引用实际路径。购物车功能可引用下面这行。

```text
OpenSpec: openspec/specs/wedding-cart/spec.md
```

同一格式也可引用 `openspec/changes/<变更名>/specs/<能力>/spec.md`。纯内部调整可在正文单独写一行 `无行为变化: <实际理由>`，说明原有行为如何保持。
