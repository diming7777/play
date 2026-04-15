# 星潮商城（可卖货平台）

这是一个可直接运行的轻量电商平台模板，包含：

- 商城前台：商品展示、分类筛选、搜索、购物车、提交订单
- 商家后台：管理员密钥登录、商品上架/改价/改库存/下架/删除、订单状态管理
- 后端 API：商品接口 + 订单接口（Node.js 原生 `http`，无需安装第三方依赖）

## 启动项目

```bash
node server.js
```

默认地址：

- 前台商城: `http://127.0.0.1:3000/`
- 商家后台: `http://127.0.0.1:3000/admin.html`

## 管理员密钥

默认管理员密钥：

- `demo-admin-123`

可通过环境变量覆盖：

```bash
ADMIN_KEY=your-secret-key node server.js
```

## 目录结构

```text
.
├── data/
│   ├── orders.json
│   └── products.json
├── public/
│   ├── admin.html
│   ├── admin.js
│   ├── app.js
│   ├── index.html
│   └── styles.css
├── package.json
└── server.js
```

## 主要接口

- `GET /api/products` 获取上架商品
- `GET /api/products/all` 获取全部商品（需管理员密钥）
- `POST /api/products` 新增商品（需管理员密钥）
- `PUT /api/products/:id` 修改商品（需管理员密钥）
- `DELETE /api/products/:id` 删除商品（需管理员密钥）
- `POST /api/orders` 创建订单
- `GET /api/orders` 获取订单（需管理员密钥）
- `PATCH /api/orders/:id/status` 更新订单状态（需管理员密钥）

管理员密钥支持放在 Header：

- `x-admin-key: your-key`

## 说明

- 当前支付流程为“模拟下单”，用于业务演示和二次开发
- 订单创建后会自动扣减库存
- 数据存储在本地 JSON 文件，适合 MVP 或原型阶段
