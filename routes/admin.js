const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const multer = require('multer');
const db = require('../db');

const upload = multer({ storage: multer.memoryStorage(), limits:{fileSize:3*1024*1024} });

function requireAdmin(req, res, next) {
  if (req.session.isAdmin) return next();
  res.redirect('/admin/login');
}

async function getSettings() {
  const res = await db.query("SELECT key,value FROM settings");
  const cfg = {};
  res.rows.forEach(r => cfg[r.key] = r.value);
  return cfg;
}

// /admin → login page
router.get('/', (req, res) => res.redirect('/admin/login'));

router.get('/login', (req, res) => {
  if (req.session.isAdmin) return res.redirect('/admin/dashboard');
  res.render('admin/login', { layout:'admin', title:'Admin Login' });
});

router.post('/login', async (req, res) => {
  const { email, password } = req.body;
  try {
    const result = await db.query("SELECT * FROM users WHERE email=$1 AND role='admin'", [email]);
    const user = result.rows[0];
    if (!user || !bcrypt.compareSync(password, user.password)) {
      req.flash('error', 'Invalid credentials');
      return res.redirect('/admin/login');
    }
    req.session.isAdmin = true;
    req.session.adminUser = user.name;
    req.session.user = { id:user.id, name:user.name, email:user.email, role:user.role };
    res.redirect('/admin/dashboard');
  } catch(e) { req.flash('error','Something went wrong'); res.redirect('/admin/login'); }
});

router.post('/logout', (req, res) => { req.session.destroy(); res.redirect('/admin/login'); });

router.get('/dashboard', requireAdmin, async (req, res) => {
  const cfg = await getSettings();
  const totalOrders = (await db.query("SELECT COUNT(*) FROM orders")).rows[0].count;
  const pendingOrders = (await db.query("SELECT COUNT(*) FROM orders WHERE status='pending'")).rows[0].count;
  const totalProducts = (await db.query("SELECT COUNT(*) FROM products")).rows[0].count;
  const totalUsers = (await db.query("SELECT COUNT(*) FROM users WHERE role='customer'")).rows[0].count;
  const revenue = (await db.query("SELECT COALESCE(SUM(total),0) as rev FROM orders WHERE status!='cancelled'")).rows[0].rev;
  const recentOrders = (await db.query("SELECT * FROM orders ORDER BY created_at DESC LIMIT 6")).rows;
  res.render('admin/dashboard', {
    layout:'admin', title:'Dashboard', active:'dashboard', cfg,
    stats:{ totalOrders, pendingOrders, totalProducts, totalUsers, revenue:Number(revenue).toFixed(2) },
    recentOrders
  });
});

router.get('/products', requireAdmin, async (req, res) => {
  const products = (await db.query("SELECT p.*,c.name as cat_name FROM products p LEFT JOIN categories c ON p.category_id=c.id ORDER BY p.created_at DESC")).rows;
  const categories = (await db.query("SELECT * FROM categories")).rows;
  res.render('admin/products', { layout:'admin', title:'Products', active:'products', products, categories });
});

router.post('/products', requireAdmin, upload.single('image'), async (req, res) => {
  const { name, description, price, compare_price, stock, category_id, tags, featured, active } = req.body;
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/(^-|-$)/g,'') + '-' + Date.now();
  let images = [];
  if (req.file) images = ['data:'+req.file.mimetype+';base64,'+req.file.buffer.toString('base64')];
  await db.query(
    "INSERT INTO products (name,slug,description,price,compare_price,stock,category_id,images,tags,featured,active) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)",
    [name,slug,description||'',Number(price),compare_price?Number(compare_price):null,Number(stock),category_id||null,images,tags?tags.split(',').map(t=>t.trim()):[],featured==='on',active!=='off']
  );
  req.flash('success','Product added!');
  res.redirect('/admin/products');
});

router.get('/products/:id/edit', requireAdmin, async (req, res) => {
  const product = (await db.query("SELECT * FROM products WHERE id=$1",[req.params.id])).rows[0];
  const categories = (await db.query("SELECT * FROM categories")).rows;
  res.render('admin/product-edit', { layout:'admin', title:'Edit Product', active:'products', product, categories });
});

router.post('/products/:id/edit', requireAdmin, upload.single('image'), async (req, res) => {
  const { name, description, price, compare_price, stock, category_id, tags, featured, active } = req.body;
  const existing = (await db.query("SELECT images FROM products WHERE id=$1",[req.params.id])).rows[0];
  let images = existing?.images || [];
  if (req.file) images = ['data:'+req.file.mimetype+';base64,'+req.file.buffer.toString('base64')];
  await db.query(
    "UPDATE products SET name=$1,description=$2,price=$3,compare_price=$4,stock=$5,category_id=$6,images=$7,tags=$8,featured=$9,active=$10 WHERE id=$11",
    [name,description||'',Number(price),compare_price?Number(compare_price):null,Number(stock),category_id||null,images,tags?tags.split(',').map(t=>t.trim()):[],featured==='on',active!=='off',req.params.id]
  );
  req.flash('success','Product updated!');
  res.redirect('/admin/products');
});

router.post('/products/:id/delete', requireAdmin, async (req, res) => {
  await db.query("DELETE FROM products WHERE id=$1",[req.params.id]);
  req.flash('success','Product deleted.');
  res.redirect('/admin/products');
});

router.get('/categories', requireAdmin, async (req, res) => {
  const categories = (await db.query("SELECT c.*,COUNT(p.id) as product_count FROM categories c LEFT JOIN products p ON c.id=p.category_id GROUP BY c.id ORDER BY c.name")).rows;
  res.render('admin/categories', { layout:'admin', title:'Categories', active:'categories', categories });
});

router.post('/categories', requireAdmin, async (req, res) => {
  const { name, description } = req.body;
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/(^-|-$)/g,'');
  await db.query("INSERT INTO categories (name,slug,description) VALUES ($1,$2,$3)",[name,slug,description||'']);
  req.flash('success','Category added!');
  res.redirect('/admin/categories');
});

router.post('/categories/:id/delete', requireAdmin, async (req, res) => {
  await db.query("DELETE FROM categories WHERE id=$1",[req.params.id]);
  req.flash('success','Category deleted.');
  res.redirect('/admin/categories');
});

router.get('/orders', requireAdmin, async (req, res) => {
  const orders = (await db.query("SELECT * FROM orders ORDER BY created_at DESC")).rows;
  res.render('admin/orders', { layout:'admin', title:'Orders', active:'orders', orders });
});

router.get('/orders/:id', requireAdmin, async (req, res) => {
  const order = (await db.query("SELECT * FROM orders WHERE id=$1",[req.params.id])).rows[0];
  if (!order) return res.redirect('/admin/orders');
  res.render('admin/order-detail', { layout:'admin', title:'Order #'+req.params.id, active:'orders', order });
});

router.post('/orders/:id/status', requireAdmin, async (req, res) => {
  await db.query("UPDATE orders SET status=$1 WHERE id=$2",[req.body.status,req.params.id]);
  req.flash('success','Status updated!');
  res.redirect('/admin/orders');
});

router.get('/customers', requireAdmin, async (req, res) => {
  const customers = (await db.query("SELECT u.*,COUNT(o.id) as order_count FROM users u LEFT JOIN orders o ON u.id=o.user_id WHERE u.role='customer' GROUP BY u.id ORDER BY u.created_at DESC")).rows;
  res.render('admin/customers', { layout:'admin', title:'Customers', active:'customers', customers });
});

router.get('/reviews', requireAdmin, async (req, res) => {
  const reviews = (await db.query("SELECT r.*,p.name as product_name,COALESCE(u.name,r.guest_name,'Guest') as guest_name FROM reviews r LEFT JOIN products p ON r.product_id=p.id LEFT JOIN users u ON r.user_id=u.id ORDER BY r.created_at DESC")).rows;
  res.render('admin/reviews', { layout:'admin', title:'Reviews', active:'reviews', reviews });
});

router.post('/reviews/:id/approve', requireAdmin, async (req, res) => {
  await db.query("UPDATE reviews SET approved=true WHERE id=$1",[req.params.id]);
  req.flash('success','Review approved!');
  res.redirect('/admin/reviews');
});

router.post('/reviews/:id/delete', requireAdmin, async (req, res) => {
  await db.query("DELETE FROM reviews WHERE id=$1",[req.params.id]);
  req.flash('success','Review deleted.');
  res.redirect('/admin/reviews');
});

router.get('/coupons', requireAdmin, async (req, res) => {
  const coupons = (await db.query("SELECT * FROM coupons ORDER BY created_at DESC")).rows;
  res.render('admin/coupons', { layout:'admin', title:'Coupons', active:'coupons', coupons });
});

router.post('/coupons', requireAdmin, async (req, res) => {
  const { code, type, value, min_order, max_uses } = req.body;
  await db.query(
    "INSERT INTO coupons (code,type,value,min_order,max_uses) VALUES ($1,$2,$3,$4,$5)",
    [code.toUpperCase(),type,Number(value),Number(min_order)||0,Number(max_uses)||100]
  );
  req.flash('success','Coupon created!');
  res.redirect('/admin/coupons');
});

router.post('/coupons/:id/delete', requireAdmin, async (req, res) => {
  await db.query("DELETE FROM coupons WHERE id=$1",[req.params.id]);
  req.flash('success','Coupon deleted.');
  res.redirect('/admin/coupons');
});

router.get('/settings', requireAdmin, async (req, res) => {
  const cfg = await getSettings();
  res.render('admin/settings', { layout:'admin', title:'Settings', active:'settings', cfg });
});

router.post('/settings', requireAdmin, async (req, res) => {
  for (const [key, value] of Object.entries(req.body)) {
    await db.query("INSERT INTO settings (key,value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=$2",[key,value]);
  }
  req.flash('success','Settings saved!');
  res.redirect('/admin/settings');
});

module.exports = router;
