const express = require('express');
const router = express.Router();
const db = require('../db');

async function getSettings() {
  const res = await db.query("SELECT key,value FROM settings");
  const cfg = {};
  res.rows.forEach(r => cfg[r.key] = r.value);
  return cfg;
}

// HOME
router.get('/', async (req, res) => {
  try {
    const cfg = await getSettings();
    const featured = await db.query("SELECT p.*,c.name as cat_name FROM products p LEFT JOIN categories c ON p.category_id=c.id WHERE p.featured=true AND p.active=true LIMIT 8");
    const categories = await db.query("SELECT * FROM categories LIMIT 6");
    const newArrivals = await db.query("SELECT p.*,c.name as cat_name FROM products p LEFT JOIN categories c ON p.category_id=c.id WHERE p.active=true ORDER BY p.created_at DESC LIMIT 8");
    res.render('shop/home', {
      title: cfg.store_name + ' — ' + cfg.store_tagline,
      cfg, 
      featured: featured.rows,
      categories: categories.rows,
      newArrivals: newArrivals.rows,
    });
  } catch(e) { console.error(e); res.render('404', {layout:'main', title:'Error'}); }
});

// SHOP / PRODUCTS
router.get('/shop', async (req, res) => {
  try {
    const cfg = await getSettings();
    const { cat, search, sort, min, max, page=1 } = req.query;
    const limit = 12;
    const offset = (page-1)*limit;
    let where = ['p.active=true'];
    let params = [];
    let i = 1;
    if (cat) { where.push(`c.slug=$${i++}`); params.push(cat); }
    if (search) { where.push(`(p.name ILIKE $${i} OR p.description ILIKE $${i})`); params.push(`%${search}%`); i++; }
    if (min) { where.push(`p.price>=$${i++}`); params.push(min); }
    if (max) { where.push(`p.price<=$${i++}`); params.push(max); }
    let orderBy = 'p.created_at DESC';
    if (sort === 'price_asc') orderBy = 'p.price ASC';
    if (sort === 'price_desc') orderBy = 'p.price DESC';
    if (sort === 'name') orderBy = 'p.name ASC';
    const whereStr = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const products = await db.query(
      `SELECT p.*,c.name as cat_name FROM products p LEFT JOIN categories c ON p.category_id=c.id ${whereStr} ORDER BY ${orderBy} LIMIT ${limit} OFFSET ${offset}`,
      params
    );
    const countRes = await db.query(
      `SELECT COUNT(*) FROM products p LEFT JOIN categories c ON p.category_id=c.id ${whereStr}`,
      params
    );
    const total = parseInt(countRes.rows[0].count);
    const totalPages = Math.ceil(total/limit);
    const categories = await db.query("SELECT * FROM categories");
    const wishlist = req.session.user ? 
      (await db.query("SELECT product_id FROM wishlist WHERE user_id=$1", [req.session.user.id])).rows.map(r=>r.product_id) : [];
    res.render('shop/products', {
      title: 'Shop — '+cfg.store_name, cfg,
      products: products.rows,
      categories: categories.rows,
      wishlist,
      currentCat: cat, search, sort, min, max,
      currentPage: parseInt(page), totalPages, total,
      hasPrev: page > 1, hasNext: page < totalPages,
      prevPage: parseInt(page)-1, nextPage: parseInt(page)+1,
    });
  } catch(e) { console.error(e); res.render('404',{layout:'main',title:'Error'}); }
});

// SINGLE PRODUCT
router.get('/product/:slug', async (req, res) => {
  try {
    const cfg = await getSettings();
    const prod = await db.query(
      "SELECT p.*,c.name as cat_name FROM products p LEFT JOIN categories c ON p.category_id=c.id WHERE p.slug=$1",
      [req.params.slug]
    );
    if (!prod.rows[0]) return res.render('404',{layout:'main',title:'Not Found'});
    const product = prod.rows[0];
    const reviews = await db.query(
      "SELECT r.*,u.name as user_name FROM reviews r LEFT JOIN users u ON r.user_id=u.id WHERE r.product_id=$1 AND r.approved=true ORDER BY r.created_at DESC",
      [product.id]
    );
    const avgRating = reviews.rows.length ? 
      (reviews.rows.reduce((s,r)=>s+r.rating,0)/reviews.rows.length).toFixed(1) : 0;
    const related = await db.query(
      "SELECT * FROM products WHERE category_id=$1 AND id!=$2 AND active=true LIMIT 4",
      [product.category_id, product.id]
    );
    const inWishlist = req.session.user ?
      (await db.query("SELECT id FROM wishlist WHERE user_id=$1 AND product_id=$2",[req.session.user.id,product.id])).rows.length > 0 : false;
    res.render('shop/product', {
      title: product.name+' — '+cfg.store_name, cfg,
      product, reviews: reviews.rows, avgRating,
      related: related.rows, inWishlist,
      reviewCount: reviews.rows.length,
    });
  } catch(e) { console.error(e); res.render('404',{layout:'main',title:'Error'}); }
});

// SUBMIT REVIEW
router.post('/product/:id/review', async (req, res) => {
  try {
    const { rating, comment } = req.body;
    const userId = req.session.user?.id || null;
    const guestName = req.session.user?.name || 'Guest';
    await db.query(
      "INSERT INTO reviews (product_id,user_id,guest_name,rating,comment) VALUES ($1,$2,$3,$4,$5)",
      [req.params.id, userId, guestName, rating, comment]
    );
    req.flash('success', 'Review submitted! It will appear after approval.');
    res.redirect('back');
  } catch(e) { res.redirect('back'); }
});

// WISHLIST
router.post('/wishlist/:id', async (req, res) => {
  if (!req.session.user) return res.json({error:'Login required'});
  try {
    const exists = await db.query("SELECT id FROM wishlist WHERE user_id=$1 AND product_id=$2",[req.session.user.id,req.params.id]);
    if (exists.rows.length) {
      await db.query("DELETE FROM wishlist WHERE user_id=$1 AND product_id=$2",[req.session.user.id,req.params.id]);
      res.json({action:'removed'});
    } else {
      await db.query("INSERT INTO wishlist (user_id,product_id) VALUES ($1,$2)",[req.session.user.id,req.params.id]);
      res.json({action:'added'});
    }
  } catch(e) { res.json({error:'Failed'}); }
});

// WISHLIST PAGE
router.get('/wishlist', async (req, res) => {
  if (!req.session.user) { req.flash('error','Please login first'); return res.redirect('/auth/login'); }
  const cfg = await getSettings();
  const items = await db.query(
    "SELECT p.* FROM wishlist w JOIN products p ON w.product_id=p.id WHERE w.user_id=$1",
    [req.session.user.id]
  );
  res.render('shop/wishlist', { title:'Wishlist', cfg, items: items.rows });
});

// CATEGORY PAGE
router.get('/category/:slug', async (req, res) => {
  try {
    const cfg = await getSettings();
    const cat = await db.query("SELECT * FROM categories WHERE slug=$1", [req.params.slug]);
    if (!cat.rows[0]) return res.render('404',{layout:'main',title:'Not Found'});
    const products = await db.query(
      "SELECT p.*,c.name as cat_name FROM products p LEFT JOIN categories c ON p.category_id=c.id WHERE c.slug=$1 AND p.active=true ORDER BY p.created_at DESC",
      [req.params.slug]
    );
    res.render('shop/products', {
      title: cat.rows[0].name+' — '+cfg.store_name, cfg,
      products: products.rows, categories: [],
      currentCat: req.params.slug, total: products.rows.length,
      currentPage:1, totalPages:1,
    });
  } catch(e) { res.render('404',{layout:'main',title:'Error'}); }
});

module.exports = router;
