const express = require('express');
const router = express.Router();

// Mock product data for MVP
let products = [
  { id: 1, name: '黎苗药膏 经典款', price: 128.00, stock: 100, 
    images: ['https://via.placeholder.com/400'], 
    description: '传承海南黎苗民族古方，百年配方精心熬制。适用于关节不适、肌肉酸痛。',
    category: '药膏' },
  { id: 2, name: '黎苗药膏 加强款', price: 198.00, stock: 50,
    images: ['https://via.placeholder.com/400'],
    description: '经典配方升级版，浓度更高，见效更快。',
    category: '药膏' },
  { id: 3, name: '黎苗药油 旅行装', price: 68.00, stock: 200,
    images: ['https://via.placeholder.com/400'],
    description: '便携装设计，随身携带，随时舒缓。',
    category: '药油' },
];

let orders = [];
let orderIdCounter = 1;

// GET /api/v1/shop/products - 商品列表
router.get('/products', (req, res) => {
  const { category } = req.query;
  let result = products;
  if (category) result = result.filter(p => p.category === category);
  res.json({ code: 0, data: result });
});

// GET /api/v1/shop/products/:id - 商品详情
router.get('/products/:id', (req, res) => {
  const p = products.find(x => x.id === parseInt(req.params.id));
  if (!p) return res.json({ code: 404, message: '商品不存在' });
  res.json({ code: 0, data: p });
});

// POST /api/v1/shop/orders - 创建订单
router.post('/orders', (req, res) => {
  const { product_id, quantity, address_id, remark } = req.body;
  const p = products.find(x => x.id === product_id);
  if (!p) return res.json({ code: 404, message: '商品不存在' });
  const orderNo = 'DT' + Date.now() + String(Math.random()).slice(2,8);
  const order = {
    id: orderIdCounter++,
    order_no: orderNo,
    user_id: req.body.openid || req.body.user_id || 'anonymous',
    items: [{ product_id: p.id, name: p.name, price: p.price, quantity: quantity || 1 }],
    total: p.price * (quantity || 1),
    status: 'pending',
    created_at: new Date().toISOString()
  };
  orders.push(order);
  res.json({ code: 0, data: order });
});

// GET /api/v1/shop/orders - 我的订单
router.get('/orders', (req, res) => {
  const uid = req.query.openid || req.query.user_id;
  const userOrders = orders.filter(o => o.user_id === uid);
  res.json({ code: 0, data: userOrders });
});

// POST /api/v1/shop/orders/:id/pay - 支付（mock模式）
router.post('/orders/:id/pay', (req, res) => {
  const order = orders.find(o => o.id === parseInt(req.params.id));
  if (!order) return res.json({ code: 404, message: '订单不存在' });
  // Mock支付成功
  order.status = 'paid';
  order.pay_no = 'MOCK' + Date.now();
  order.pay_time = new Date().toISOString();
  res.json({ code: 0, data: { order_no: order.order_no, status: 'paid', pay_no: order.pay_no } });
});

// POST /api/v1/shop/orders/:id/cancel - 取消订单
router.post('/orders/:id/cancel', (req, res) => {
  const order = orders.find(o => o.id === parseInt(req.params.id));
  if (!order) return res.json({ code: 404, message: '订单不存在' });
  order.status = 'cancelled';
  res.json({ code: 0, data: order });
});


// ═══════════════════════════════════════
// 商户管理 API（唐总管理后台）
// ═══════════════════════════════════════

// PUT /api/v1/shop/products/:id — 编辑商品
router.put('/products/:id', (req, res) => {
  const id = parseInt(req.params.id);
  const idx = products.findIndex(p => p.id === id);
  if (idx === -1) return res.json({ code: 404, message: '商品不存在' });
  const upd = req.body;
  if (upd.name !== undefined) products[idx].name = upd.name;
  if (upd.price !== undefined) products[idx].price = upd.price;
  if (upd.stock !== undefined) products[idx].stock = upd.stock;
  if (upd.description !== undefined) products[idx].description = upd.description;
  if (upd.category !== undefined) products[idx].category = upd.category;
  if (upd.images !== undefined) products[idx].images = upd.images;
  if (upd.status !== undefined) products[idx].status = upd.status;
  products[idx].updated_at = new Date().toISOString();
  res.json({ code: 0, data: products[idx] });
});

// POST /api/v1/shop/products — 新增商品
router.post('/products', (req, res) => {
  const { name, price, stock, description, category, images } = req.body;
  if (!name || !price) return res.json({ code: 400, message: '名称和价格必填' });
  const maxId = products.reduce((max, p) => Math.max(max, p.id), 0);
  const product = {
    id: maxId + 1,
    name,
    price: parseFloat(price),
    stock: stock || 0,
    description: description || '',
    category: category || '',
    images: images || ['https://via.placeholder.com/400'],
    status: 'active',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };
  products.push(product);
  res.json({ code: 0, data: product });
});

// DELETE /api/v1/shop/products/:id — 删除商品
router.delete('/products/:id', (req, res) => {
  const id = parseInt(req.params.id);
  const idx = products.findIndex(p => p.id === id);
  if (idx === -1) return res.json({ code: 404, message: '商品不存在' });
  const deleted = products.splice(idx, 1)[0];
  res.json({ code: 0, data: deleted });
});

// POST /api/v1/shop/products/:id/onsale — 上架
router.post('/products/:id/onsale', (req, res) => {
  const p = products.find(x => x.id === parseInt(req.params.id));
  if (!p) return res.json({ code: 404, message: '商品不存在' });
  p.status = 'active';
  p.updated_at = new Date().toISOString();
  res.json({ code: 0, data: p });
});

// POST /api/v1/shop/products/:id/offsale — 下架
router.post('/products/:id/offsale', (req, res) => {
  const p = products.find(x => x.id === parseInt(req.params.id));
  if (!p) return res.json({ code: 404, message: '商品不存在' });
  p.status = 'inactive';
  p.updated_at = new Date().toISOString();
  res.json({ code: 0, data: p });
});

// PATCH /api/v1/shop/orders/:id/status — 订单状态变更
router.patch('/orders/:id/status', (req, res) => {
  const order = orders.find(o => o.id === parseInt(req.params.id));
  if (!order) return res.json({ code: 404, message: '订单不存在' });
  const { status, logistics_no, logistics_company } = req.body;
  if (status) order.status = status;
  if (logistics_no) order.logistics_no = logistics_no;
  if (logistics_company) order.logistics_company = logistics_company;
  order.updated_at = new Date().toISOString();
  res.json({ code: 0, data: order });
});

// GET /api/v1/shop/orders/all — 商户查看所有订单
router.get('/orders/all', (req, res) => {
  const { status, page = 1, limit = 20 } = req.query;
  let result = [...orders];
  if (status && status !== 'all') result = result.filter(o => o.status === status);
  result.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  const total = result.length;
  const p = parseInt(page);
  const l = parseInt(limit);
  const paged = result.slice((p-1)*l, p*l);
  res.json({ code: 0, data: { list: paged, total, page: p, limit: l } });
});

// GET /api/v1/shop/orders/:id — 订单详情（商户用）
router.get('/orders/:id', (req, res) => {
  const order = orders.find(o => o.id === parseInt(req.params.id) || o.order_no === req.params.id);
  if (!order) return res.json({ code: 404, message: '订单不存在' });
  res.json({ code: 0, data: order });
});


module.exports = router;
