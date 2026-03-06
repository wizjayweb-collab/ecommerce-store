require('dotenv').config();
const express = require('express');
const { engine } = require('express-handlebars');
const session = require('express-session');
const flash = require('connect-flash');
const path = require('path');
const multer = require('multer');

const app = express();

app.engine('hbs', engine({
  extname: '.hbs',
  defaultLayout: 'main',
  helpers: {
    eq: (a, b) => a === b,
    ne: (a, b) => a !== b,
    gt: (a, b) => a > b,
    lt: (a, b) => a < b,
    add: (a, b) => Number(a) + Number(b),
    subtract: (a, b) => Number(a) - Number(b),
    multiply: (a, b) => Number(a) * Number(b),
    includes: (arr, val) => Array.isArray(arr) && arr.includes(val),
    firstChar: str => str ? str.charAt(0).toUpperCase() : '?',
    formatPrice: (price, currency) => `${currency || '$'}${Number(price).toFixed(2)}`,
    formatDate: date => date ? new Date(date).toLocaleDateString('en-US', {year:'numeric',month:'short',day:'numeric'}) : '',
    stars: rating => '⭐'.repeat(Math.round(rating || 0)),
    json: obj => JSON.stringify(obj),
    or: (a, b) => a || b,
    and: (a, b) => a && b,
    not: a => !a,
    times: (n, block) => { let out=''; for(let i=0;i<n;i++) out+=block.fn(i); return out; },
  }
}));

app.set('view engine', 'hbs');
app.set('views', './views');
app.use(express.static('public'));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(express.json({ limit: '10mb' }));

app.use(session({
  secret: process.env.SESSION_SECRET || 'shopwave-secret',
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 7 * 24 * 60 * 60 * 1000 }
}));
app.use(flash());

// Global middleware
app.use((req, res, next) => {
  res.locals.success = req.flash('success')[0];
  res.locals.error = req.flash('error')[0];
  res.locals.user = req.session.user || null;
  res.locals.isAdmin = req.session.user?.role === 'admin';
  // Cart count
  const cart = req.session.cart || [];
  res.locals.cartCount = cart.reduce((sum, item) => sum + item.qty, 0);
  next();
});

// Routes
app.use('/', require('./routes/shop'));
app.use('/auth', require('./routes/auth'));
app.use('/cart', require('./routes/cart'));
app.post('/cart/add', (req,res)=>res.redirect('back'));
app.use('/orders', require('./routes/orders'));
app.use('/admin', require('./routes/admin'));

// 404
app.use((req, res) => {
  res.status(404).render('404', { layout: 'main', title: 'Page Not Found' });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`ShopWave running on port ${PORT}`));

// Keep alive
setInterval(() => {
  const https = require('https');
  https.get('https://shopwave-store.onrender.com', () => {}).on('error', () => {});
}, 14 * 60 * 1000);
