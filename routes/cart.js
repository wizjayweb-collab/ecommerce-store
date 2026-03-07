const express = require('express');
const router = express.Router();
const db = require('../db');

async function getSettings() {
  const res = await db.query("SELECT key,value FROM settings");
  const cfg = {};
  res.rows.forEach(r => cfg[r.key] = r.value);
  return cfg;
}

async function getCartWithProducts(cart) {
  if (!cart || !cart.length) return [];
  const ids = cart.map(i => i.id);
  const res = await db.query("SELECT * FROM products WHERE id = ANY($1)", [ids]);
  return cart.map(item => {
    const prod = res.rows.find(p => p.id === item.id);
    if (!prod) return null;
    return { ...prod, qty: item.qty, lineTotal: (prod.price * item.qty).toFixed(2) };
  }).filter(Boolean);
}

// ADD TO CART — fixes the 404
router.post('/add', async (req, res) => {
  const { product_id, qty=1 } = req.body;
  try {
    const prod = await db.query("SELECT * FROM products WHERE id=$1 AND active=true",[product_id]);
    if (!prod.rows[0]) {
      req.flash('error','Product not found');
      return res.redirect('back');
    }
    if (!req.session.cart) req.session.cart = [];
    const existing = req.session.cart.find(i => i.id === parseInt(product_id));
    if (existing) {
      existing.qty += parseInt(qty);
    } else {
      req.session.cart.push({ id: parseInt(product_id), qty: parseInt(qty) });
    }
    req.flash('success', `✅ ${prod.rows[0].name} added to cart!`);
    // Redirect back to where user was — NOT to /cart
    const referer = req.headers.referer || '/shop';
    res.redirect(referer);
  } catch(e) {
    console.error('Cart add error:', e);
    req.flash('error','Could not add to cart');
    res.redirect('back');
  }
});

router.get('/', async (req, res) => {
  const cfg = await getSettings();
  const cart = req.session.cart || [];
  const items = await getCartWithProducts(cart);
  const subtotal = items.reduce((s,i) => s + Number(i.lineTotal), 0);
  const shipping = subtotal > Number(cfg.free_shipping_above) ? 0 : Number(cfg.shipping_fee);
  const total = subtotal + shipping;
  res.render('shop/cart', {
    title:'Cart — '+cfg.store_name, cfg, items,
    subtotal: subtotal.toFixed(2),
    shipping: shipping.toFixed(2),
    total: total.toFixed(2),
    freeShippingAbove: cfg.free_shipping_above,
    isEmpty: items.length === 0,
  });
});

router.post('/update', (req, res) => {
  const { product_id, qty } = req.body;
  if (!req.session.cart) return res.redirect('/cart');
  const item = req.session.cart.find(i => i.id === parseInt(product_id));
  if (item) {
    if (parseInt(qty) <= 0) {
      req.session.cart = req.session.cart.filter(i => i.id !== parseInt(product_id));
    } else {
      item.qty = parseInt(qty);
    }
  }
  res.redirect('/cart');
});

router.post('/remove', (req, res) => {
  const { product_id } = req.body;
  req.session.cart = (req.session.cart || []).filter(i => i.id !== parseInt(product_id));
  req.flash('success','Item removed from cart');
  res.redirect('/cart');
});

router.get('/checkout', async (req, res) => {
  const cfg = await getSettings();
  const cart = req.session.cart || [];
  if (!cart.length) { req.flash('error','Your cart is empty'); return res.redirect('/cart'); }
  const items = await getCartWithProducts(cart);
  const subtotal = items.reduce((s,i) => s + Number(i.lineTotal), 0);
  const shipping = subtotal > Number(cfg.free_shipping_above) ? 0 : Number(cfg.shipping_fee);
  const total = subtotal + shipping;
  res.render('shop/checkout', {
    title:'Checkout', cfg, items,
    subtotal: subtotal.toFixed(2),
    shipping: shipping.toFixed(2),
    total: total.toFixed(2),
  });
});

router.post('/checkout', async (req, res) => {
  const cfg = await getSettings();
  const cart = req.session.cart || [];
  if (!cart.length) return res.redirect('/cart');
  try {
    const items = await getCartWithProducts(cart);
    const subtotal = items.reduce((s,i) => s + Number(i.lineTotal), 0);
    const shipping = subtotal > Number(cfg.free_shipping_above) ? 0 : Number(cfg.shipping_fee);
    const total = subtotal + shipping;
    const { name, email, phone, address, city, state, notes, payment_method } = req.body;
    const shippingAddress = { address, city, state };
    const orderItems = items.map(i => ({ id:i.id, name:i.name, price:i.price, qty:i.qty, total:i.lineTotal }));
    const result = await db.query(
      `INSERT INTO orders (user_id,guest_name,guest_email,guest_phone,items,subtotal,shipping,total,shipping_address,payment_method,notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
      [req.session.user?.id||null,name,email,phone,JSON.stringify(orderItems),subtotal,shipping,total,JSON.stringify(shippingAddress),payment_method||'pay_on_delivery',notes||'']
    );
    req.session.cart = [];
    res.redirect(`/orders/success/${result.rows[0].id}`);
  } catch(e) {
    console.error('Checkout error:', e);
    req.flash('error','Order failed. Please try again.');
    res.redirect('/cart/checkout');
  }
});

module.exports = router;
