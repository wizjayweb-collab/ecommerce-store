require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

async function initDB() {
  const client = await pool.connect();
  try {
    console.log('Creating tables...');

    await client.query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT UNIQUE NOT NULL,
        password TEXT NOT NULL,
        role TEXT DEFAULT 'customer',
        avatar TEXT,
        created_at TIMESTAMP DEFAULT NOW()
      )
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS categories (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL,
        slug TEXT UNIQUE NOT NULL,
        description TEXT,
        image TEXT,
        created_at TIMESTAMP DEFAULT NOW()
      )
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS products (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL,
        slug TEXT UNIQUE NOT NULL,
        description TEXT,
        price DECIMAL(10,2) NOT NULL,
        compare_price DECIMAL(10,2),
        stock INTEGER DEFAULT 0,
        category_id INTEGER REFERENCES categories(id),
        images TEXT[],
        tags TEXT[],
        featured BOOLEAN DEFAULT false,
        active BOOLEAN DEFAULT true,
        created_at TIMESTAMP DEFAULT NOW()
      )
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS orders (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id),
        guest_name TEXT,
        guest_email TEXT,
        guest_phone TEXT,
        items JSONB NOT NULL,
        subtotal DECIMAL(10,2) NOT NULL,
        shipping DECIMAL(10,2) DEFAULT 0,
        total DECIMAL(10,2) NOT NULL,
        status TEXT DEFAULT 'pending',
        shipping_address JSONB,
        payment_method TEXT DEFAULT 'pay_on_delivery',
        notes TEXT,
        created_at TIMESTAMP DEFAULT NOW()
      )
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS reviews (
        id SERIAL PRIMARY KEY,
        product_id INTEGER REFERENCES products(id) ON DELETE CASCADE,
        user_id INTEGER REFERENCES users(id),
        guest_name TEXT,
        rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
        comment TEXT,
        approved BOOLEAN DEFAULT false,
        created_at TIMESTAMP DEFAULT NOW()
      )
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS wishlist (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        product_id INTEGER REFERENCES products(id) ON DELETE CASCADE,
        created_at TIMESTAMP DEFAULT NOW(),
        UNIQUE(user_id, product_id)
      )
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT
      )
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS coupons (
        id SERIAL PRIMARY KEY,
        code TEXT UNIQUE NOT NULL,
        type TEXT DEFAULT 'percent',
        value DECIMAL(10,2) NOT NULL,
        min_order DECIMAL(10,2) DEFAULT 0,
        uses INTEGER DEFAULT 0,
        max_uses INTEGER DEFAULT 100,
        active BOOLEAN DEFAULT true,
        expires_at TIMESTAMP,
        created_at TIMESTAMP DEFAULT NOW()
      )
    `);

    // Default admin user
    const bcrypt = require('bcryptjs');
    const adminExists = await client.query("SELECT id FROM users WHERE email='admin@store.com'");
    if (adminExists.rows.length === 0) {
      const hash = bcrypt.hashSync('admin123', 10);
      await client.query(
        "INSERT INTO users (name,email,password,role) VALUES ($1,$2,$3,$4)",
        ['Admin', 'admin@store.com', hash, 'admin']
      );
      console.log('✅ Admin created — email: admin@store.com / password: admin123');
    }

    // Default settings
    const defaults = [
      ['store_name', 'ShopWave'],
      ['store_tagline', 'Everything You Need, Delivered Fast'],
      ['store_email', 'info@shopwave.com'],
      ['store_phone', '+234 800 000 0000'],
      ['store_address', 'Lagos, Nigeria'],
      ['currency', '$'],
      ['shipping_fee', '5'],
      ['free_shipping_above', '50'],
      ['hero_title', 'Shop The Latest Trends'],
      ['hero_desc', 'Discover thousands of products at unbeatable prices. Fast delivery, easy returns.'],
      ['facebook', '#'], ['instagram', '#'], ['twitter', '#'],
    ];
    for (const [key, value] of defaults) {
      await client.query(
        "INSERT INTO settings (key,value) VALUES ($1,$2) ON CONFLICT (key) DO NOTHING",
        [key, value]
      );
    }

    // Default categories
    const catExists = await client.query("SELECT id FROM categories LIMIT 1");
    if (catExists.rows.length === 0) {
      const cats = [
        ['Electronics', 'electronics', 'Phones, laptops, gadgets and more'],
        ['Fashion', 'fashion', 'Clothing, shoes and accessories'],
        ['Home & Living', 'home-living', 'Furniture, decor and kitchen'],
        ['Beauty', 'beauty', 'Skincare, makeup and grooming'],
        ['Sports', 'sports', 'Equipment, clothing and accessories'],
        ['Books', 'books', 'Fiction, non-fiction and textbooks'],
      ];
      for (const [name, slug, desc] of cats) {
        await client.query(
          "INSERT INTO categories (name,slug,description) VALUES ($1,$2,$3)",
          [name, slug, desc]
        );
      }
      console.log('✅ Default categories created');
    }

    // Default products
    const prodExists = await client.query("SELECT id FROM products LIMIT 1");
    if (prodExists.rows.length === 0) {
      const products = [
        ['iPhone 15 Pro', 'iphone-15-pro', 'Latest Apple flagship with titanium design', 999.99, 1199.99, 50, 1, true],
        ['Nike Air Max', 'nike-air-max', 'Premium running shoes with air cushioning', 129.99, 159.99, 100, 2, true],
        ['Samsung 4K TV', 'samsung-4k-tv', '55 inch 4K Smart TV with HDR', 599.99, 799.99, 20, 1, true],
        ['Leather Handbag', 'leather-handbag', 'Genuine leather handbag for women', 89.99, 120.00, 75, 2, true],
        ['Coffee Maker', 'coffee-maker', 'Automatic drip coffee maker 12 cups', 49.99, 69.99, 60, 3, false],
        ['Yoga Mat', 'yoga-mat', 'Non-slip premium yoga mat 6mm thick', 29.99, 39.99, 200, 5, false],
      ];
      for (const [name, slug, desc, price, compare, stock, catId, featured] of products) {
        await client.query(
          "INSERT INTO products (name,slug,description,price,compare_price,stock,category_id,featured) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)",
          [name, slug, desc, price, compare, stock, catId, featured]
        );
      }
      console.log('✅ Default products created');
    }

    console.log('✅ All tables ready!');
  } catch (err) {
    console.error('❌ Error:', err.message);
  } finally {
    client.release();
    pool.end();
  }
}

initDB();
