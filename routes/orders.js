const express = require('express');
const router = express.Router();
const db = require('../db');

async function getSettings() {
  const res = await db.query("SELECT key,value FROM settings");
  const cfg = {};
  res.rows.forEach(r => cfg[r.key] = r.value);
  return cfg;
}

router.get('/success/:id', async (req, res) => {
  const cfg = await getSettings();
  const order = await db.query("SELECT * FROM orders WHERE id=$1",[req.params.id]);
  if (!order.rows[0]) return res.redirect('/');
  res.render('shop/order-success', {
    title:'Order Confirmed!', cfg, order: order.rows[0]
  });
});

router.get('/track', async (req, res) => {
  const cfg = await getSettings();
  res.render('shop/track-order', { title:'Track Order', cfg });
});

router.post('/track', async (req, res) => {
  const cfg = await getSettings();
  const { order_id, email } = req.body;
  const order = await db.query(
    "SELECT * FROM orders WHERE id=$1 AND guest_email=$2",
    [order_id, email]
  );
  res.render('shop/track-order', {
    title:'Track Order', cfg,
    order: order.rows[0] || null,
    searched: true,
    notFound: !order.rows[0]
  });
});

module.exports = router;
