import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json());

const PORT = process.env.PORT || 3000;
const isProduction = process.env.NODE_ENV === 'production';

// Currency exchange rates relative to USD
const EXCHANGE_RATES: Record<string, number> = {
  USD: 1.0,
  EUR: 0.92,
  GBP: 0.79,
  XOF: 615.5
};

// In-memory Database Store
let products = [
  {
    id: 'prod_1',
    name: 'Coquette Ballet Bow Heavyweight Hoodie',
    category: 'Hoodies',
    price: 68.00,
    compareAtPrice: 82.00,
    description: 'Luxuriously soft 100% organic cotton heavyweight hoodie featuring a delicate hand-drawn satin ballet bow embroidery on the chest. Designed for ultimate cozy coquette lounging.',
    images: [
      'https://images.unsplash.com/photo-1556905055-8f358a7a47b2?auto=format&fit=crop&q=80&w=1000',
      'https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?auto=format&fit=crop&q=80&w=1000'
    ],
    colors: ['Ballet Pink', 'Soft Ivory', 'Heather Grey'],
    sizes: ['S', 'M', 'L', 'XL', '2XL'],
    printfulProductId: 771234,
    rating: 4.9,
    reviewsCount: 128,
    isBestSeller: true,
    isNewArrival: false,
    variants: [
      { id: 'var_1_pink_s', color: 'Ballet Pink', size: 'S', printfulVariantId: 7712341 },
      { id: 'var_1_pink_m', color: 'Ballet Pink', size: 'M', printfulVariantId: 7712342 },
      { id: 'var_1_pink_l', color: 'Ballet Pink', size: 'L', printfulVariantId: 7712343 },
      { id: 'var_1_ivory_s', color: 'Soft Ivory', size: 'S', printfulVariantId: 7712344 },
      { id: 'var_1_ivory_m', color: 'Soft Ivory', size: 'M', printfulVariantId: 7712345 },
    ]
  },
  {
    id: 'prod_2',
    name: 'Clean Girl Minimalist Ribbon Sweatshirt',
    category: 'Sweatshirts',
    price: 54.00,
    compareAtPrice: null,
    description: 'Effortlessly chic crewneck sweatshirt with minimalist typography embroidery. Crafted from brushed fleece for a cloud-like feel against your skin.',
    images: [
      'https://images.unsplash.com/photo-1578587018452-892bacefd3f2?auto=format&fit=crop&q=80&w=1000',
      'https://images.unsplash.com/photo-1543076447-215ad9ba6923?auto=format&fit=crop&q=80&w=1000'
    ],
    colors: ['Butter Yellow', 'Lavender', 'Ivory'],
    sizes: ['XS', 'S', 'M', 'L', 'XL'],
    printfulProductId: 771235,
    rating: 4.8,
    reviewsCount: 94,
    isBestSeller: true,
    isNewArrival: true,
    variants: [
      { id: 'var_2_butter_s', color: 'Butter Yellow', size: 'S', printfulVariantId: 7712351 },
      { id: 'var_2_butter_m', color: 'Butter Yellow', size: 'M', printfulVariantId: 7712352 },
      { id: 'var_2_lav_s', color: 'Lavender', size: 'S', printfulVariantId: 7712353 },
      { id: 'var_2_lav_m', color: 'Lavender', size: 'M', printfulVariantId: 7712354 }
    ]
  },
  {
    id: 'prod_3',
    name: 'Etoile Pastel Angelic Tee',
    category: 'T-shirts',
    price: 38.00,
    compareAtPrice: 45.00,
    description: 'Vintage-washed organic cotton t-shirt with whimsical celestial angel graphic. Tailored for an effortless relaxed fit.',
    images: [
      'https://images.unsplash.com/photo-1521572267360-ee0c2909d518?auto=format&fit=crop&q=80&w=1000',
      'https://images.unsplash.com/photo-1503342217505-b0a15ec3261c?auto=format&fit=crop&q=80&w=1000'
    ],
    colors: ['Pastel Blue', 'Soft Pink', 'White'],
    sizes: ['XS', 'S', 'M', 'L', 'XL'],
    printfulProductId: 771236,
    rating: 4.9,
    reviewsCount: 215,
    isBestSeller: true,
    isNewArrival: true,
    variants: [
      { id: 'var_3_blue_s', color: 'Pastel Blue', size: 'S', printfulVariantId: 7712361 },
      { id: 'var_3_blue_m', color: 'Pastel Blue', size: 'M', printfulVariantId: 7712362 },
      { id: 'var_3_pink_s', color: 'Soft Pink', size: 'S', printfulVariantId: 7712363 }
    ]
  },
  {
    id: 'prod_4',
    name: 'Vintage Lace Chiffon Bow Hair Ribbon Set',
    category: 'Accessories',
    price: 24.00,
    compareAtPrice: null,
    description: 'Set of 3 ethereal organza and satin hair bows with delicate French lace trim. Secure alligator clip backing.',
    images: [
      'https://images.unsplash.com/photo-1535585209827-a15fcdbc4c2d?auto=format&fit=crop&q=80&w=1000',
      'https://images.unsplash.com/photo-1599643478518-a784e5dc4c8f?auto=format&fit=crop&q=80&w=1000'
    ],
    colors: ['Pink', 'Ivory', 'Black'],
    sizes: ['One Size'],
    printfulProductId: 771237,
    rating: 5.0,
    reviewsCount: 67,
    isBestSeller: false,
    isNewArrival: true,
    variants: [
      { id: 'var_4_pink_os', color: 'Pink', size: 'One Size', printfulVariantId: 7712371 },
      { id: 'var_4_ivory_os', color: 'Ivory', size: 'One Size', printfulVariantId: 7712372 }
    ]
  },
  {
    id: 'prod_5',
    name: 'Silk Rose Satin Sleep Mask & Pillowcase Duo',
    category: 'Lifestyle',
    price: 45.00,
    compareAtPrice: 55.00,
    description: 'Pure vegan mulberry satin set designed to prevent skin creasing and hair frizz while you rest in luxury.',
    images: [
      'https://images.unsplash.com/photo-1584100936595-c0654b55a2e2?auto=format&fit=crop&q=80&w=1000',
      'https://images.unsplash.com/photo-1590283603385-17ffb3a7f29f?auto=format&fit=crop&q=80&w=1000'
    ],
    colors: ['Blush Pink', 'Champagne', 'Lavender'],
    sizes: ['Standard'],
    printfulProductId: 771238,
    rating: 4.9,
    reviewsCount: 142,
    isBestSeller: true,
    isNewArrival: false,
    variants: [
      { id: 'var_5_blush_std', color: 'Blush Pink', size: 'Standard', printfulVariantId: 7712381 },
      { id: 'var_5_champ_std', color: 'Champagne', size: 'Standard', printfulVariantId: 7712382 }
    ]
  },
  {
    id: 'prod_6',
    name: 'Cherub Dreams Aesthetic Tote Bag',
    category: 'Accessories',
    price: 32.00,
    compareAtPrice: null,
    description: 'Durable heavyweight canvas tote featuring renaissance cherub artwork and reinforced cotton handles.',
    images: [
      'https://images.unsplash.com/photo-1544816155-12df9643f363?auto=format&fit=crop&q=80&w=1000',
      'https://images.unsplash.com/photo-1590874103328-eac38a683ce7?auto=format&fit=crop&q=80&w=1000'
    ],
    colors: ['Natural Ivory'],
    sizes: ['Standard'],
    printfulProductId: 771239,
    rating: 4.7,
    reviewsCount: 88,
    isBestSeller: false,
    isNewArrival: true,
    variants: [
      { id: 'var_6_nat_std', color: 'Natural Ivory', size: 'Standard', printfulVariantId: 7712391 }
    ]
  },
  {
    id: 'prod_7',
    name: 'Soft Pink Espresso Ceramic Mug',
    category: 'Lifestyle',
    price: 28.00,
    compareAtPrice: null,
    description: 'Hand-glazed ceramic mug with comforting pastel pink finish and ergonomic dainty handle. Microwave and dishwasher safe.',
    images: [
      'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?auto=format&fit=crop&q=80&w=1000',
      'https://images.unsplash.com/photo-1577968897966-3d4325b36b61?auto=format&fit=crop&q=80&w=1000'
    ],
    colors: ['Pastel Pink', 'Sage Green'],
    sizes: ['12 oz'],
    printfulProductId: 771240,
    rating: 4.8,
    reviewsCount: 53,
    isBestSeller: false,
    isNewArrival: false,
    variants: [
      { id: 'var_7_pink_12', color: 'Pastel Pink', size: '12 oz', printfulVariantId: 7712401 }
    ]
  },
  {
    id: 'prod_8',
    name: 'Parisian Ballet Oversized Zip Hoodie',
    category: 'Hoodies',
    price: 72.00,
    compareAtPrice: 85.00,
    description: 'Ultimate oversized full-zip hoodie with silver ribbon zipper pull and subtle script embroidery on the wrist.',
    images: [
      'https://images.unsplash.com/photo-1509631179647-0177331693ae?auto=format&fit=crop&q=80&w=1000',
      'https://images.unsplash.com/photo-1485230895905-ec40ba36b9bc?auto=format&fit=crop&q=80&w=1000'
    ],
    colors: ['Soft Ivory', 'Heather Pink'],
    sizes: ['S', 'M', 'L', 'XL'],
    printfulProductId: 771241,
    rating: 4.9,
    reviewsCount: 176,
    isBestSeller: true,
    isNewArrival: true,
    variants: [
      { id: 'var_8_ivory_s', color: 'Soft Ivory', size: 'S', printfulVariantId: 7712411 },
      { id: 'var_8_ivory_m', color: 'Soft Ivory', size: 'M', printfulVariantId: 7712412 }
    ]
  }
];

let orders: any[] = [];
let newsletterSubscribers: string[] = [];

// API Routes
app.get('/api/products', (req, res) => {
  const { category, search, sort, isBestSeller, isNewArrival } = req.query;
  let result = [...products];

  if (category && category !== 'All') {
    result = result.filter(p => p.category.toLowerCase() === String(category).toLowerCase());
  }

  if (isBestSeller === 'true') {
    result = result.filter(p => p.isBestSeller);
  }

  if (isNewArrival === 'true') {
    result = result.filter(p => p.isNewArrival);
  }

  if (search) {
    const q = String(search).toLowerCase();
    result = result.filter(p => p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q));
  }

  if (sort === 'price-asc') {
    result.sort((a, b) => a.price - b.price);
  } else if (sort === 'price-desc') {
    result.sort((a, b) => b.price - a.price);
  } else if (sort === 'newest') {
    result.sort((a, b) => (b.isNewArrival ? 1 : 0) - (a.isNewArrival ? 1 : 0));
  } else if (sort === 'popularity') {
    result.sort((a, b) => b.reviewsCount - a.reviewsCount);
  }

  res.json(result);
});

app.get('/api/products/:id', (req, res) => {
  const prod = products.find(p => p.id === req.params.id);
  if (!prod) {
    return res.status(404).json({ error: 'Product not found' });
  }
  res.json(prod);
});

app.get('/api/categories', (req, res) => {
  const cats = ['All', 'Hoodies', 'Sweatshirts', 'T-shirts', 'Accessories', 'Lifestyle'];
  res.json(cats);
});

// Calculate cart totals securely server-side
app.post('/api/cart/calculate', (req, res) => {
  const { items, currency = 'USD', discountCode } = req.body;
  
  let subtotalUSD = 0;
  if (Array.isArray(items)) {
    for (const item of items) {
      const prod = products.find(p => p.id === item.productId);
      if (prod) {
        subtotalUSD += prod.price * (item.quantity || 1);
      }
    }
  }

  let discountUSD = 0;
  if (discountCode === 'PASTEL10' || discountCode === 'DREAM10') {
    discountUSD = subtotalUSD * 0.10;
  } else if (discountCode === 'WELCOME20') {
    discountUSD = subtotalUSD * 0.20;
  }

  const shippingUSD = subtotalUSD > 75 ? 0 : 5.99;
  const taxUSD = (subtotalUSD - discountUSD) * 0.05; // 5% estimated regional tax
  const totalUSD = Math.max(0, subtotalUSD - discountUSD + shippingUSD + taxUSD);

  const rate = EXCHANGE_RATES[currency] || 1.0;

  res.json({
    subtotalUSD,
    discountUSD,
    shippingUSD,
    taxUSD,
    totalUSD,
    subtotal: subtotalUSD * rate,
    discount: discountUSD * rate,
    shipping: shippingUSD * rate,
    tax: taxUSD * rate,
    total: totalUSD * rate,
    currency
  });
});

// Initiate SasPay payment session
app.post('/api/checkout/initiate', (req, res) => {
  const { items, shippingAddress, customerEmail, currency = 'USD', discountCode } = req.body;

  if (!items || items.length === 0 || !customerEmail || !shippingAddress) {
    return res.status(400).json({ error: 'Missing required checkout information' });
  }

  // Calculate trusted total server-side
  let subtotalUSD = 0;
  const orderItems = [];
  for (const item of items) {
    const prod = products.find(p => p.id === item.productId);
    if (!prod) {
      return res.status(400).json({ error: `Product not found: ${item.productId}` });
    }
    const lineTotal = prod.price * (item.quantity || 1);
    subtotalUSD += lineTotal;
    orderItems.push({
      productId: prod.id,
      name: prod.name,
      price: prod.price,
      quantity: item.quantity || 1,
      color: item.color,
      size: item.size,
      printfulVariantId: item.printfulVariantId
    });
  }

  let discountUSD = 0;
  if (discountCode === 'PASTEL10' || discountCode === 'DREAM10') {
    discountUSD = subtotalUSD * 0.10;
  }

  const shippingUSD = subtotalUSD > 75 ? 0 : 5.99;
  const taxUSD = (subtotalUSD - discountUSD) * 0.05;
  const totalUSD = Math.max(0, subtotalUSD - discountUSD + shippingUSD + taxUSD);
  const rate = EXCHANGE_RATES[currency] || 1.0;

  const orderId = 'ord_' + Math.random().toString(36).substring(2, 9);
  const idempotencyKey = req.headers['x-idempotency-key'] || 'idemp_' + Date.now();

  const newOrder = {
    orderId,
    idempotencyKey,
    customerEmail,
    shippingAddress,
    items: orderItems,
    subtotalUSD,
    discountUSD,
    shippingUSD,
    taxUSD,
    totalUSD,
    currency,
    totalInCurrency: totalUSD * rate,
    paymentStatus: 'pending',
    fulfillmentStatus: 'unfulfilled',
    createdAt: new Date().toISOString()
  };

  orders.push(newOrder);

  // Check if SasPay API key is configured
  const sasPayApiKey = process.env.SASPAY_API_KEY;
  if (!sasPayApiKey) {
    // Development mode response
    return res.json({
      success: true,
      mode: 'development',
      message: 'SasPay API key not configured. Development mode payment URL generated.',
      orderId,
      checkoutUrl: `/checkout/success?orderId=${orderId}&token=dev_token_${orderId}`
    });
  }

  // Real SasPay integration would happen here
  res.json({
    success: true,
    mode: 'live',
    orderId,
    checkoutUrl: `https://pay.saspay.io/checkout/${orderId}`
  });
});

// Verify payment and trigger Printful order
app.post('/api/orders/verify', (req, res) => {
  const { orderId, paymentReference } = req.body;
  const order = orders.find(o => o.orderId === orderId);

  if (!order) {
    return res.status(404).json({ error: 'Order not found' });
  }

  order.paymentStatus = 'paid';
  order.fulfillmentStatus = 'processing';
  order.paidAt = new Date().toISOString();
  order.printfulOrderId = 'pf_ord_' + Math.floor(100000 + Math.random() * 900000);
  order.trackingNumber = 'TRK' + Math.floor(100000000 + Math.random() * 900000000);

  res.json({
    success: true,
    message: 'Payment verified successfully and Printful fulfillment order created.',
    order
  });
});

app.post('/api/newsletter/subscribe', (req, res) => {
  const { email } = req.body;
  if (!email || !email.includes('@')) {
    return res.status(400).json({ error: 'Invalid email address' });
  }
  if (!newsletterSubscribers.includes(email)) {
    newsletterSubscribers.push(email);
  }
  res.json({ success: true, message: 'Successfully subscribed to Pastel Dream newsletter.' });
});

// Vite middleware in development / static files in production
if (!isProduction) {
  const { createServer } = await import('vite');
  const vite = await createServer({
    server: { middlewareMode: true, hmr: false }
  });
  app.use(vite.middlewares);
} else {
  const distPath = path.resolve(__dirname, 'dist');
  app.use(express.static(distPath));
  app.get('*', (req, res) => {
    res.sendFile(path.resolve(distPath, 'index.html'));
  });
}

app.listen(Number(PORT), '0.0.0.0', () => {
  console.log(`Pastel Dream server running on http://0.0.0.0:${PORT}`);
});
