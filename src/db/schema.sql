-- KILNIE PostgreSQL / Supabase Database Schema
-- Normalized schema with UUIDs, foreign keys, timestamps, indexes, constraints, and strict RLS policies.

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Private store management config (service_role only, RLS enabled with no public policies)
CREATE TABLE IF NOT EXISTS admin_config (
    id TEXT PRIMARY KEY DEFAULT 'primary',
    password_hash TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

-- Store settings (public read for storefront settings, writable only via service_role)
CREATE TABLE IF NOT EXISTS store_settings (
    id TEXT PRIMARY KEY DEFAULT 'primary',
    store_name TEXT NOT NULL DEFAULT 'KILNIE',
    tagline TEXT NOT NULL DEFAULT 'Wear your little dream.',
    announcement_en TEXT NOT NULL DEFAULT 'Complimentary worldwide shipping on orders over $75 | Code KILNIE10 for 10% off',
    announcement_fr TEXT NOT NULL DEFAULT 'Livraison internationale offerte dès 75$ | Code KILNIE10 (-10%)',
    free_shipping_threshold_usd DECIMAL(10, 2) NOT NULL DEFAULT 75.00,
    support_email TEXT DEFAULT '',
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

-- Profiles table (extends Supabase auth.users)
CREATE TABLE IF NOT EXISTS profiles (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
    first_name TEXT NOT NULL DEFAULT '',
    last_name TEXT NOT NULL DEFAULT '',
    email TEXT UNIQUE NOT NULL,
    avatar_url TEXT,
    country TEXT DEFAULT 'United States',
    currency TEXT DEFAULT 'USD',
    language TEXT DEFAULT 'en',
    newsletter_subscribed BOOLEAN DEFAULT FALSE,
    deletion_requested_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

-- Categories & Collections tables
CREATE TABLE IF NOT EXISTS categories (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name TEXT UNIQUE NOT NULL,
    slug TEXT UNIQUE NOT NULL,
    description TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

CREATE TABLE IF NOT EXISTS collections (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name TEXT UNIQUE NOT NULL,
    slug TEXT UNIQUE NOT NULL,
    description TEXT,
    image_url TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

-- Products table (synced from Printful; selling prices managed by store owner)
CREATE TABLE IF NOT EXISTS products (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name TEXT NOT NULL,
    slug TEXT UNIQUE NOT NULL,
    category_id UUID REFERENCES categories(id) ON DELETE SET NULL,
    category_name TEXT NOT NULL DEFAULT 'Apparel',
    collection_name TEXT DEFAULT 'Signature',
    price DECIMAL(10, 2) NOT NULL DEFAULT 0.00 CHECK (price >= 0),
    compare_at_price DECIMAL(10, 2) CHECK (compare_at_price IS NULL OR compare_at_price >= 0),
    printful_product_id BIGINT UNIQUE NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    material_info TEXT DEFAULT '',
    care_instructions TEXT DEFAULT '',
    is_published BOOLEAN DEFAULT FALSE,
    is_best_seller BOOLEAN DEFAULT FALSE,
    is_new_arrival BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

-- Private Printful production costs (never readable via public anon client)
CREATE TABLE IF NOT EXISTS product_costs (
    product_id UUID PRIMARY KEY REFERENCES products(id) ON DELETE CASCADE,
    cost_price DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

-- Product Images table
CREATE TABLE IF NOT EXISTS product_images (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    image_url TEXT NOT NULL,
    position INT DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL,
    UNIQUE(product_id, image_url)
);

-- Product Variants table (keyed on actual Printful catalog variant_id & sync_variant_id)
CREATE TABLE IF NOT EXISTS product_variants (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    printful_variant_id BIGINT NOT NULL,
    printful_sync_variant_id BIGINT UNIQUE NOT NULL,
    sku TEXT,
    color TEXT NOT NULL,
    size TEXT NOT NULL,
    price DECIMAL(10, 2) CHECK (price IS NULL OR price >= 0),
    in_stock BOOLEAN DEFAULT TRUE,
    availability_status TEXT DEFAULT 'active',
    preview_image_url TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

-- Private variant production costs (service_role only)
CREATE TABLE IF NOT EXISTS variant_costs (
    variant_id UUID PRIMARY KEY REFERENCES product_variants(id) ON DELETE CASCADE,
    cost_price DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

-- Shipping Addresses table
CREATE TABLE IF NOT EXISTS shipping_addresses (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    profile_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    full_name TEXT NOT NULL,
    address_line TEXT NOT NULL,
    city TEXT NOT NULL,
    postal_code TEXT NOT NULL,
    country TEXT NOT NULL,
    phone TEXT,
    is_default BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

-- Orders table
CREATE TABLE IF NOT EXISTS orders (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    order_id TEXT UNIQUE NOT NULL,
    idempotency_key TEXT UNIQUE NOT NULL,
    profile_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
    customer_email TEXT NOT NULL,
    shipping_address JSONB NOT NULL,
    subtotal_usd DECIMAL(10, 2) NOT NULL,
    discount_usd DECIMAL(10, 2) DEFAULT 0.00,
    shipping_usd DECIMAL(10, 2) NOT NULL,
    tax_usd DECIMAL(10, 2) NOT NULL,
    total_usd DECIMAL(10, 2) NOT NULL,
    currency TEXT DEFAULT 'USD',
    language TEXT DEFAULT 'en',
    payment_status TEXT DEFAULT 'pending' CHECK (payment_status IN ('pending', 'paid', 'failed', 'cancelled', 'refunded')),
    fulfillment_status TEXT DEFAULT 'unfulfilled' CHECK (fulfillment_status IN ('unfulfilled', 'pending_config', 'processing', 'fulfilled', 'cancelled')),
    printful_order_id TEXT,
    tracking_number TEXT,
    tracking_url TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

-- Order Items table
CREATE TABLE IF NOT EXISTS order_items (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    product_id UUID REFERENCES products(id) ON DELETE SET NULL,
    printful_variant_id BIGINT NOT NULL,
    printful_sync_variant_id BIGINT,
    product_name TEXT NOT NULL,
    color TEXT NOT NULL,
    size TEXT NOT NULL,
    quantity INT NOT NULL CHECK (quantity > 0),
    price DECIMAL(10, 2) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

-- Checkout Sessions table (links internal KILNIE order & payment reference to SasPay hosted checkout)
CREATE TABLE IF NOT EXISTS checkout_sessions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    session_id TEXT UNIQUE NOT NULL,
    idempotency_key TEXT UNIQUE NOT NULL,
    payment_reference TEXT UNIQUE NOT NULL,
    customer_email TEXT NOT NULL,
    shipping_address JSONB NOT NULL,
    items JSONB NOT NULL,
    subtotal_usd DECIMAL(10, 2) NOT NULL,
    discount_usd DECIMAL(10, 2) DEFAULT 0.00,
    shipping_usd DECIMAL(10, 2) NOT NULL,
    tax_usd DECIMAL(10, 2) NOT NULL,
    total_usd DECIMAL(10, 2) NOT NULL,
    display_currency TEXT NOT NULL DEFAULT 'USD',
    payable_display_amount DECIMAL(12, 2) NOT NULL,
    payable_xof BIGINT NOT NULL,
    charge_currency TEXT NOT NULL DEFAULT 'USD',
    charge_amount DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
    language TEXT DEFAULT 'en',
    payment_provider TEXT NOT NULL DEFAULT 'saspay',
    saspay_session_id TEXT UNIQUE,
    saspay_payment_id TEXT,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'failed', 'cancelled')),
    created_order_id TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

-- Payments table
CREATE TABLE IF NOT EXISTS payments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    provider TEXT NOT NULL DEFAULT 'saspay',
    payment_reference TEXT UNIQUE,
    saspay_session_id TEXT,
    saspay_payment_id TEXT,
    amount_usd DECIMAL(10, 2) NOT NULL,
    currency TEXT NOT NULL DEFAULT 'USD',
    status TEXT NOT NULL DEFAULT 'pending',
    raw_payload JSONB,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

-- Webhook delivery deduplication / replay guard
CREATE TABLE IF NOT EXISTS processed_webhooks (
    event_key TEXT PRIMARY KEY,
    provider TEXT NOT NULL DEFAULT 'saspay',
    event_type TEXT NOT NULL,
    payment_id TEXT,
    processed_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

-- Wishlists table
CREATE TABLE IF NOT EXISTS wishlists (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    profile_id UUID UNIQUE NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

CREATE TABLE IF NOT EXISTS wishlist_items (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    wishlist_id UUID NOT NULL REFERENCES wishlists(id) ON DELETE CASCADE,
    product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL,
    UNIQUE(wishlist_id, product_id)
);

-- Genuine customer reviews (only displayed when real verified reviews exist)
CREATE TABLE IF NOT EXISTS product_reviews (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    profile_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
    author_name TEXT NOT NULL,
    rating INT NOT NULL CHECK (rating >= 1 AND rating <= 5),
    comment TEXT NOT NULL,
    verified_purchase BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

-- Newsletter Subscribers table
CREATE TABLE IF NOT EXISTS newsletter_subscribers (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    email TEXT UNIQUE NOT NULL,
    subscribed_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

-- Contact Inquiries table
CREATE TABLE IF NOT EXISTS contact_messages (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    message TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

-- Discount Codes table
CREATE TABLE IF NOT EXISTS discount_codes (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    code TEXT UNIQUE NOT NULL,
    discount_percent DECIMAL(5, 2) NOT NULL CHECK (discount_percent > 0 AND discount_percent <= 100),
    active BOOLEAN DEFAULT TRUE,
    expires_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

-- Indexes for fast queries
CREATE INDEX IF NOT EXISTS idx_products_published ON products(is_published);
CREATE INDEX IF NOT EXISTS idx_products_category ON products(category_name);
CREATE INDEX IF NOT EXISTS idx_products_collection ON products(collection_name);
CREATE INDEX IF NOT EXISTS idx_products_printful_id ON products(printful_product_id);
CREATE INDEX IF NOT EXISTS idx_variants_product_id ON product_variants(product_id);
CREATE INDEX IF NOT EXISTS idx_variants_printful_variant_id ON product_variants(printful_variant_id);
CREATE INDEX IF NOT EXISTS idx_orders_profile_id ON orders(profile_id);
CREATE INDEX IF NOT EXISTS idx_orders_order_id ON orders(order_id);
CREATE INDEX IF NOT EXISTS idx_orders_customer_email ON orders(customer_email);
CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_saspay_payment_id_unique ON payments(saspay_payment_id) WHERE saspay_payment_id IS NOT NULL;

-- Enable Row Level Security (RLS) on all tables
ALTER TABLE admin_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE store_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE collections ENABLE ROW LEVEL SECURITY;
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_costs ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE variant_costs ENABLE ROW LEVEL SECURITY;
ALTER TABLE shipping_addresses ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE checkout_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE processed_webhooks ENABLE ROW LEVEL SECURITY;
ALTER TABLE wishlists ENABLE ROW LEVEL SECURITY;
ALTER TABLE wishlist_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE newsletter_subscribers ENABLE ROW LEVEL SECURITY;
ALTER TABLE contact_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE discount_codes ENABLE ROW LEVEL SECURITY;

-- RLS Policies
CREATE POLICY "Users can view own profile" ON profiles FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own profile" ON profiles FOR INSERT WITH CHECK (
    auth.uid() = user_id AND
    (NULLIF(auth.jwt() ->> 'email', '') IS NULL OR lower(email) = lower(auth.jwt() ->> 'email'))
);
CREATE POLICY "Users can update own profile" ON profiles FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (
    auth.uid() = user_id AND
    (NULLIF(auth.jwt() ->> 'email', '') IS NULL OR lower(email) = lower(auth.jwt() ->> 'email'))
);

CREATE POLICY "Users can manage own shipping addresses" ON shipping_addresses FOR ALL USING (
    profile_id IN (SELECT id FROM profiles WHERE user_id = auth.uid())
) WITH CHECK (
    profile_id IN (SELECT id FROM profiles WHERE user_id = auth.uid())
);

-- Orders & Order Items & Payments: users can ONLY view their own orders
CREATE POLICY "Users can view own orders" ON orders FOR SELECT USING (
    profile_id IN (SELECT id FROM profiles WHERE user_id = auth.uid())
);
CREATE POLICY "Users can view own order items" ON order_items FOR SELECT USING (
    order_id IN (SELECT id FROM orders WHERE profile_id IN (SELECT id FROM profiles WHERE user_id = auth.uid()))
);
CREATE POLICY "Users can view own payments" ON payments FOR SELECT USING (
    order_id IN (SELECT id FROM orders WHERE profile_id IN (SELECT id FROM profiles WHERE user_id = auth.uid()))
);

CREATE POLICY "Users can manage own wishlist" ON wishlists FOR ALL USING (
    profile_id IN (SELECT id FROM profiles WHERE user_id = auth.uid())
) WITH CHECK (
    profile_id IN (SELECT id FROM profiles WHERE user_id = auth.uid())
);
CREATE POLICY "Users can manage own wishlist items" ON wishlist_items FOR ALL USING (
    wishlist_id IN (SELECT id FROM wishlists WHERE profile_id IN (SELECT id FROM profiles WHERE user_id = auth.uid()))
) WITH CHECK (
    wishlist_id IN (SELECT id FROM wishlists WHERE profile_id IN (SELECT id FROM profiles WHERE user_id = auth.uid()))
);

-- Public catalog & store settings read policies
CREATE POLICY "Public read store settings" ON store_settings FOR SELECT USING (true);
CREATE POLICY "Public read published products" ON products FOR SELECT USING (is_published = TRUE);
CREATE POLICY "Public read published product images" ON product_images FOR SELECT USING (
    product_id IN (SELECT id FROM products WHERE is_published = TRUE)
);
CREATE POLICY "Public read published product variants" ON product_variants FOR SELECT USING (
    product_id IN (SELECT id FROM products WHERE is_published = TRUE)
);
CREATE POLICY "Public read categories" ON categories FOR SELECT USING (true);
CREATE POLICY "Public read collections" ON collections FOR SELECT USING (true);
CREATE POLICY "Public read reviews" ON product_reviews FOR SELECT USING (true);

-- Supabase Storage: Customer Avatars Bucket & Policies
INSERT INTO storage.buckets (id, name, public)
VALUES ('avatars', 'avatars', true)
ON CONFLICT (id) DO NOTHING;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Public read avatars'
    ) THEN
        CREATE POLICY "Public read avatars"
            ON storage.objects FOR SELECT
            USING (bucket_id = 'avatars');
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Users upload own avatar'
    ) THEN
        CREATE POLICY "Users upload own avatar"
            ON storage.objects FOR INSERT TO authenticated
            WITH CHECK (
                bucket_id = 'avatars' AND
                (storage.foldername(name))[1] = auth.uid()::text
            );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Users update own avatar'
    ) THEN
        CREATE POLICY "Users update own avatar"
            ON storage.objects FOR UPDATE TO authenticated
            USING (
                bucket_id = 'avatars' AND
                (storage.foldername(name))[1] = auth.uid()::text
            );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Users delete own avatar'
    ) THEN
        CREATE POLICY "Users delete own avatar"
            ON storage.objects FOR DELETE TO authenticated
            USING (
                bucket_id = 'avatars' AND
                (storage.foldername(name))[1] = auth.uid()::text
            );
    END IF;
END $$;
