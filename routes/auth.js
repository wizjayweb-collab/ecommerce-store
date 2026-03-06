const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const db = require('../db');

async function getSettings() {
  const res = await db.query("SELECT key,value FROM settings");
  const cfg = {};
  res.rows.forEach(r => cfg[r.key] = r.value);
  return cfg;
}

router.get('/login', async (req, res) => {
  if (req.session.user) return res.redirect('/');
  const cfg = await getSettings();
  res.render('auth/login', { title:'Login', cfg, layout:'auth' });
});

router.post('/login', async (req, res) => {
  const { email, password } = req.body;
  try {
    const result = await db.query("SELECT * FROM users WHERE email=$1", [email]);
    const user = result.rows[0];
    if (!user || !bcrypt.compareSync(password, user.password)) {
      req.flash('error', 'Invalid email or password');
      return res.redirect('/auth/login');
    }
    req.session.user = { id:user.id, name:user.name, email:user.email, role:user.role };
    if (user.role === 'admin') return res.redirect('/admin/dashboard');
    req.flash('success', `Welcome back, ${user.name}!`);
    res.redirect(req.session.returnTo || '/');
  } catch(e) { req.flash('error','Something went wrong'); res.redirect('/auth/login'); }
});

router.get('/register', async (req, res) => {
  if (req.session.user) return res.redirect('/');
  const cfg = await getSettings();
  res.render('auth/register', { title:'Register', cfg, layout:'auth' });
});

router.post('/register', async (req, res) => {
  const { name, email, password, confirm_password } = req.body;
  if (password !== confirm_password) {
    req.flash('error', 'Passwords do not match');
    return res.redirect('/auth/register');
  }
  try {
    const exists = await db.query("SELECT id FROM users WHERE email=$1", [email]);
    if (exists.rows.length) {
      req.flash('error', 'Email already registered');
      return res.redirect('/auth/register');
    }
    const hash = bcrypt.hashSync(password, 10);
    const result = await db.query(
      "INSERT INTO users (name,email,password) VALUES ($1,$2,$3) RETURNING *",
      [name, email, hash]
    );
    const user = result.rows[0];
    req.session.user = { id:user.id, name:user.name, email:user.email, role:user.role };
    req.flash('success', `Welcome to ShopWave, ${name}!`);
    res.redirect('/');
  } catch(e) { req.flash('error','Registration failed'); res.redirect('/auth/register'); }
});

router.get('/logout', (req, res) => {
  req.session.destroy();
  res.redirect('/');
});

router.get('/account', async (req, res) => {
  if (!req.session.user) { req.flash('error','Please login'); return res.redirect('/auth/login'); }
  const cfg = await getSettings();
  const orders = await db.query(
    "SELECT * FROM orders WHERE user_id=$1 ORDER BY created_at DESC LIMIT 10",
    [req.session.user.id]
  );
  res.render('auth/account', { title:'My Account', cfg, orders: orders.rows });
});

router.post('/account', async (req, res) => {
  const { name, email } = req.body;
  await db.query("UPDATE users SET name=$1,email=$2 WHERE id=$3",[name,email,req.session.user.id]);
  req.session.user.name = name;
  req.session.user.email = email;
  req.flash('success','Profile updated!');
  res.redirect('/auth/account');
});

module.exports = router;
