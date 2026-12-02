# Proposal

## Why

客户端可以先保留商品选择，也可以向服务端同步。修改任意一条路径，都需要知道同一商品的识别方式、登录后的合并顺序，以及失败时用户还能看到哪些选择。

## What Changes

为现有婚礼购物车建立可验证的行为基线，供后续修改及评审核对。

## Capabilities

### New Capabilities

- `wedding-cart` 涵盖已选商品的识别、本地保存、全量同步和登录恢复。

## Impact

本仓库依据 `src/utils/selectedProducts.ts` 记录行为。前后端均以 `wedding-cart` 为能力名，共同约定 `GET /api/cart` 和 `POST /api/cart/sync`。
