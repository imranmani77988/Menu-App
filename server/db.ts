import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'restaurant.db');
export const sqlite = new DatabaseSync(DB_PATH);

sqlite.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS admin_accounts (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS settings (
    scope TEXT PRIMARY KEY,
    payload_json TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS publish_config (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    is_published INTEGER NOT NULL DEFAULT 0,
    version INTEGER NOT NULL DEFAULT 0,
    has_unpublished_changes INTEGER NOT NULL DEFAULT 0,
    published_at INTEGER,
    published_by TEXT NOT NULL DEFAULT '',
    last_edited_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS categories (
    id TEXT NOT NULL,
    scope TEXT NOT NULL,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    image_url TEXT NOT NULL DEFAULT '',
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 1,
    is_visible INTEGER NOT NULL DEFAULT 1,
    is_sample INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (id, scope)
  );

  CREATE TABLE IF NOT EXISTS items (
    id TEXT NOT NULL,
    scope TEXT NOT NULL,
    category_id TEXT NOT NULL,
    name TEXT NOT NULL,
    subtitle TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    price REAL NOT NULL DEFAULT 0,
    compare_at_price REAL NOT NULL DEFAULT 0,
    image_url TEXT NOT NULL DEFAULT '',
    labels_json TEXT NOT NULL DEFAULT '[]',
    dietary_json TEXT NOT NULL DEFAULT '[]',
    allergens_json TEXT NOT NULL DEFAULT '[]',
    variations_json TEXT NOT NULL DEFAULT '[]',
    addons_json TEXT NOT NULL DEFAULT '[]',
    is_bestseller INTEGER NOT NULL DEFAULT 0,
    is_popular INTEGER NOT NULL DEFAULT 0,
    is_recommended INTEGER NOT NULL DEFAULT 0,
    is_special_offer INTEGER NOT NULL DEFAULT 0,
    is_available INTEGER NOT NULL DEFAULT 1,
    is_visible INTEGER NOT NULL DEFAULT 1,
    is_sample INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (id, scope)
  );

  CREATE TABLE IF NOT EXISTS media_assets (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    url TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL DEFAULT 0,
    width INTEGER NOT NULL DEFAULT 0,
    height INTEGER NOT NULL DEFAULT 0,
    usage TEXT NOT NULL DEFAULT 'general',
    uploaded_by TEXT NOT NULL DEFAULT 'admin',
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS homepage_config (
    scope TEXT PRIMARY KEY,
    payload_json TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  );
`);

export const DEFAULT_DESIGN_SETTINGS = {
  accentColor: '#C8B89A',
  backgroundColor: '#0D0D0C',
  surfaceColor: '#141311',
  textColor: '#F3ECE1',
  cardRadius: 'sharp',
  headingFont: 'editorial',
  showGrainTexture: true,
};

export function getDefaultHomepageConfig() {
  return {
    heroTitle: '',
    heroImageUrl: '',
    welcomeMessage: 'Welcome to an Evening of Craft & Flavour',
    introText:
      'Explore our digital menu, reserve a table, order fresh from our kitchen, or find directions to our dining room.',
    showIntro: true,
    cards: [
      {
        id: 'card_1',
        title: 'Explore Our Menu',
        description:
          'Browse signature charcoal grills, clay-pot classics, and seasonal courses.',
        imageUrl: '/src/assets/images/sample_charcoal_bbq_1795118514135.jpg',
        destinationType: 'internal',
        internalTarget: '/menu',
        externalUrl: '',
        openInNewTab: false,
        buttonLabel: 'Open Menu',
        isEnabled: true,
        order: 0,
      },
      {
        id: 'card_2',
        title: 'Table Reservations',
        description: 'Reserve an intimate dining table or family lounge for tonight.',
        imageUrl: '/src/assets/images/hub_dining_reservations_1795167705289.jpg',
        destinationType: 'external',
        internalTarget: '/menu',
        externalUrl: 'https://example.com/reservations',
        openInNewTab: true,
        buttonLabel: 'Book a Table',
        isEnabled: true,
        order: 1,
      },
      {
        id: 'card_3',
        title: 'Order Online',
        description: 'Freshly prepared dishes packaged for direct home delivery.',
        imageUrl: '/src/assets/images/hub_artisan_delivery_1795167704686.jpg',
        destinationType: 'external',
        internalTarget: '/menu',
        externalUrl: 'https://example.com/order',
        openInNewTab: true,
        buttonLabel: 'Order Now',
        isEnabled: true,
        order: 2,
      },
      {
        id: 'card_4',
        title: 'Private Events & Directions',
        description: 'Bespoke banquet catering, opening hours, and directions.',
        imageUrl: '/src/assets/images/hub_private_events_1795167703285.jpg',
        destinationType: 'external',
        internalTarget: '/menu',
        externalUrl: 'https://maps.google.com',
        openInNewTab: true,
        buttonLabel: 'Explore',
        isEnabled: true,
        order: 3,
      },
    ],
  };
}

export function ensureHomepageConfigSeeded(): void {
  const now = Date.now();
  const defaults = JSON.stringify(getDefaultHomepageConfig());
  sqlite
    .prepare(
      `INSERT OR IGNORE INTO homepage_config (scope, payload_json, updated_at) VALUES ('draft', ?, ?)`
    )
    .run(defaults, now);
  sqlite
    .prepare(
      `INSERT OR IGNORE INTO homepage_config (scope, payload_json, updated_at) VALUES ('published', ?, ?)`
    )
    .run(defaults, now);
}

export function getOrCreateSessionSecret(): string {
  const row = sqlite.prepare(`SELECT value FROM meta WHERE key = 'session_secret'`).get() as
    | { value: string }
    | undefined;
  if (row?.value) return row.value;
  const secret = crypto.randomBytes(32).toString('hex');
  sqlite.prepare(`INSERT INTO meta (key, value) VALUES ('session_secret', ?)`).run(secret);
  return secret;
}

export function seedInitialSampleMenuIfFresh(): void {
  ensureHomepageConfigSeeded();
  const seeded = sqlite.prepare(`SELECT value FROM meta WHERE key = 'initial_sample_seeded'`).get() as
    | { value: string }
    | undefined;
  if (seeded?.value === '1') return;

  const now = Date.now();

  const defaultSettings = {
    name: 'Zafraan & Ember',
    tagline: 'Charcoal Grill, Slow-Simmered Handi & Artisanal Kitchen',
    description:
      'Sample demonstration menu showcasing dark editorial dining cards, multiple portions, and PKR pricing. Sign in to the Admin Dashboard to customize your restaurant and import your own 350+ dishes.',
    logoUrl: '',
    coverUrl: '',
    phone: '+92 300 5550192',
    whatsapp: '923005550192',
    deliveryUrl: '',
    address: '42 Clifton Block 4, Marine Promenade, Karachi',
    mapsUrl: 'https://maps.google.com/?q=Clifton+Block+4+Karachi',
    openingHours: 'Mon – Sun · 12:30 PM – 12:00 AM',
    closingHours: '12:00 AM',
    currencySymbol: 'Rs.',
    defaultTheme: 'dark',
    allowThemeToggle: true,
    showBestsellersSection: true,
    showRecommendedSection: true,
    showSpecialOffersSection: true,
    specialOfferTitle: 'Chef’s Evening Tasting',
    specialOfferDescription: 'Complimentary saffron cardamom chai with any signature charcoal grill platter.',
    footerText: 'Sample demonstration menu · Customize all items & branding in the Admin Dashboard',
    instagramUrl: '',
    facebookUrl: '',
    tiktokUrl: '',
    websiteUrl: '',
    ...DEFAULT_DESIGN_SETTINGS,
  };

  const sampleCategories = [
    {
      id: 'sample_cat_starters',
      name: 'Starters',
      description: 'Crisp wood-oven appetizers and small sharing plates',
      imageUrl: '/src/assets/images/sample_artisan_starter_1795118514973.jpg',
      order: 0,
    },
    {
      id: 'sample_cat_bbq',
      name: 'Charcoal BBQ',
      description: 'Live-fire skewers marinated for 24 hours over white oak embers',
      imageUrl: '/src/assets/images/sample_charcoal_bbq_1795118514135.jpg',
      order: 1,
    },
    {
      id: 'sample_cat_karahi',
      name: 'Karahi & Handi',
      description: 'Traditional iron-wok and clay-pot specialties cooked to order',
      imageUrl: '/src/assets/images/sample_karahi_handi_1795118515546.jpg',
      order: 2,
    },
    {
      id: 'sample_cat_burgers',
      name: 'Burgers',
      description: 'Toasted brioche smash burgers and artisan sandwiches',
      imageUrl: '/src/assets/images/sample_gourmet_burger_1795118517586.jpg',
      order: 3,
    },
    {
      id: 'sample_cat_beverages',
      name: 'Beverages',
      description: 'Cold-pressed botanical coolers and spiced house infusions',
      imageUrl: '',
      order: 4,
    },
    {
      id: 'sample_cat_desserts',
      name: 'Desserts',
      description: 'Saffron confections, warm puddings, and artisanal sweets',
      imageUrl: '/src/assets/images/sample_saffron_dessert_1795118515714.jpg',
      order: 5,
    },
  ];

  const sampleItems = [
    {
      id: 'sample_item_1',
      categoryId: 'sample_cat_starters',
      name: 'Crispy Lamb Sambousa & Mint Labneh',
      subtitle: 'Hand-folded flaky pastries with smoked aubergine',
      description: 'Golden pastry parcels stuffed with spiced braised lamb, toasted pine nuts, and sumac-dusted yogurt dip.',
      price: 950,
      compareAtPrice: 0,
      imageUrl: '/src/assets/images/sample_artisan_starter_1795118514973.jpg',
      labels: ['Popular', "Chef's Special"],
      dietary: ['Halal'],
      allergens: ['Gluten', 'Dairy'],
      variations: [
        { id: 'v1', name: 'Half Plate (3 pcs)', price: 950 },
        { id: 'v2', name: 'Sharing Plate (6 pcs)', price: 1750 },
      ],
      addons: [{ id: 'a1', name: 'Extra Smoked Aubergine Dip', price: 240 }],
      isBestseller: false,
      isPopular: true,
      isRecommended: true,
      isSpecialOffer: false,
      isAvailable: true,
      order: 0,
    },
    {
      id: 'sample_item_2',
      categoryId: 'sample_cat_starters',
      name: 'Truffle & Roasted Garlic Hummus',
      subtitle: 'Warm sesame flatbread with sumac olive oil',
      description: 'Velvety chickpea puree finished with black truffle oil, toasted chickpeas, and wood-fired flatbread.',
      price: 780,
      compareAtPrice: 0,
      imageUrl: '',
      labels: ['New'],
      dietary: ['Vegetarian', 'Vegan', 'Halal'],
      allergens: ['Sesame', 'Gluten'],
      variations: [],
      addons: [{ id: 'a2', name: 'Extra Warm Flatbread', price: 180 }],
      isBestseller: false,
      isPopular: false,
      isRecommended: false,
      isSpecialOffer: false,
      isAvailable: true,
      order: 1,
    },
    {
      id: 'sample_item_3',
      categoryId: 'sample_cat_bbq',
      name: 'Peshawari Charcoal Lamb Chops',
      subtitle: 'Crushed coriander & black peppercorn crust',
      description: 'Prime pasture-raised lamb chops seared over white oak embers with charred lime and rosemary jus.',
      price: 2950,
      compareAtPrice: 0,
      imageUrl: '/src/assets/images/sample_charcoal_bbq_1795118514135.jpg',
      labels: ['Bestseller', 'Spicy'],
      dietary: ['Halal', 'Gluten-Free'],
      allergens: [],
      variations: [
        { id: 'v3', name: 'Half Rack (4 pcs)', price: 2950 },
        { id: 'v4', name: 'Full Rack (8 pcs)', price: 5600 },
      ],
      addons: [{ id: 'a3', name: 'Roghni Naan', price: 190 }],
      isBestseller: true,
      isPopular: true,
      isRecommended: true,
      isSpecialOffer: false,
      isAvailable: true,
      order: 2,
    },
    {
      id: 'sample_item_4',
      categoryId: 'sample_cat_bbq',
      name: 'Saffron Malai Chicken Boti',
      subtitle: 'Hung yogurt & green cardamom charcoal skewers',
      description: 'Boneless chicken thigh marinated for 24 hours in cream, Kashmiri saffron, and crushed white pepper.',
      price: 1650,
      compareAtPrice: 1890,
      imageUrl: '/src/assets/images/sample_charcoal_bbq_1795118514135.jpg',
      labels: ['Bestseller', 'Special Offer'],
      dietary: ['Halal', 'Gluten-Free'],
      allergens: ['Dairy'],
      variations: [
        { id: 'v5', name: 'Single Skewer (6 pcs)', price: 1650 },
        { id: 'v6', name: 'Family Platter (12 pcs)', price: 3100 },
      ],
      addons: [{ id: 'a4', name: 'Mint Tamarind Chutney', price: 120 }],
      isBestseller: true,
      isPopular: true,
      isRecommended: false,
      isSpecialOffer: true,
      isAvailable: true,
      order: 3,
    },
    {
      id: 'sample_item_5',
      categoryId: 'sample_cat_karahi',
      name: 'Khyber Smoked Mutton Karahi',
      subtitle: 'Vine-ripened tomato & julienne ginger reduction',
      description: 'Cooked fresh in a traditional hammered iron wok with bone-in mutton, crushed red chillies, and fresh coriander.',
      price: 2800,
      compareAtPrice: 0,
      imageUrl: '/src/assets/images/sample_karahi_handi_1795118515546.jpg',
      labels: ['Bestseller', 'Spicy'],
      dietary: ['Halal'],
      allergens: [],
      variations: [
        { id: 'v7', name: 'Half Karahi (500g)', price: 2800 },
        { id: 'v8', name: 'Full Karahi (1kg)', price: 5200 },
      ],
      addons: [{ id: 'a5', name: 'Garlic Herb Naan', price: 220 }],
      isBestseller: true,
      isPopular: true,
      isRecommended: true,
      isSpecialOffer: false,
      isAvailable: true,
      order: 4,
    },
    {
      id: 'sample_item_6',
      categoryId: 'sample_cat_karahi',
      name: 'Mughlai Makhani Chicken Handi',
      subtitle: 'Slow-simmered clay-pot cashew tomato gravy',
      description: 'Charcoal-roasted chicken simmered in smoked fenugreek butter, cream, and roasted cashew velvety sauce.',
      price: 2150,
      compareAtPrice: 0,
      imageUrl: '/src/assets/images/sample_karahi_handi_1795118515546.jpg',
      labels: ['Popular'],
      dietary: ['Halal'],
      allergens: ['Dairy', 'Nuts'],
      variations: [
        { id: 'v9', name: 'Half Handi', price: 2150 },
        { id: 'v10', name: 'Full Handi', price: 3950 },
      ],
      addons: [],
      isBestseller: false,
      isPopular: true,
      isRecommended: false,
      isSpecialOffer: false,
      isAvailable: true,
      order: 5,
    },
    {
      id: 'sample_item_7',
      categoryId: 'sample_cat_burgers',
      name: 'Truffle Aged Cheddar Smash Burger',
      subtitle: 'Double beef patty on butter-toasted brioche',
      description: 'Two crisp-edged beef patties layered with aged sharp cheddar, caramelized shallots, arugula, and black truffle aioli.',
      price: 1590,
      compareAtPrice: 1790,
      imageUrl: '/src/assets/images/sample_gourmet_burger_1795118517586.jpg',
      labels: ['Popular', 'Special Offer'],
      dietary: ['Halal'],
      allergens: ['Gluten', 'Dairy', 'Eggs'],
      variations: [
        { id: 'v11', name: 'Single Patty', price: 1290 },
        { id: 'v12', name: 'Double Patty', price: 1590 },
      ],
      addons: [{ id: 'a6', name: 'Rosemary Sea Salt Fries', price: 390 }],
      isBestseller: false,
      isPopular: true,
      isRecommended: true,
      isSpecialOffer: true,
      isAvailable: true,
      order: 6,
    },
    {
      id: 'sample_item_8',
      categoryId: 'sample_cat_beverages',
      name: 'Pomegranate & Mint Shikanji',
      subtitle: 'Black salt citrus botanical spritz',
      description: 'Cold-pressed ruby pomegranate muddled with garden mint, lime zest, and sparkling mineral water.',
      price: 540,
      compareAtPrice: 0,
      imageUrl: '',
      labels: ['New'],
      dietary: ['Vegetarian', 'Vegan', 'Gluten-Free'],
      allergens: [],
      variations: [
        { id: 'v13', name: 'Glass', price: 540 },
        { id: 'v14', name: 'Table Pitcher', price: 1650 },
      ],
      addons: [],
      isBestseller: false,
      isPopular: false,
      isRecommended: false,
      isSpecialOffer: false,
      isAvailable: true,
      order: 7,
    },
    {
      id: 'sample_item_9',
      categoryId: 'sample_cat_desserts',
      name: 'Warm Pistachio Shahi Tukda',
      subtitle: 'Cardamom rabri & toasted Iranian pistachios',
      description: 'Ghee-crisped brioche steeped in saffron syrup, finished with clotted cream and crushed green pistachios.',
      price: 850,
      compareAtPrice: 0,
      imageUrl: '/src/assets/images/sample_saffron_dessert_1795118515714.jpg',
      labels: ['Bestseller', "Chef's Special"],
      dietary: ['Vegetarian', 'Halal'],
      allergens: ['Dairy', 'Nuts', 'Gluten'],
      variations: [],
      addons: [{ id: 'a7', name: 'Vanilla Bean Gelato Scoop', price: 290 }],
      isBestseller: true,
      isPopular: false,
      isRecommended: true,
      isSpecialOffer: false,
      isAvailable: true,
      order: 8,
    },
  ];

  sqlite.exec('BEGIN');
  try {
    const insertSetting = sqlite.prepare(
      `INSERT INTO settings (scope, payload_json, updated_at) VALUES (?, ?, ?)`
    );
    insertSetting.run('draft', JSON.stringify(defaultSettings), now);
    insertSetting.run('published', JSON.stringify(defaultSettings), now);

    sqlite
      .prepare(
        `INSERT INTO publish_config (id, is_published, version, has_unpublished_changes, published_at, published_by, last_edited_at)
         VALUES (1, 1, 1, 0, ?, 'sample-seed', ?)`
      )
      .run(now, now);

    const insertCat = sqlite.prepare(
      `INSERT INTO categories (id, scope, name, description, image_url, sort_order, is_active, is_visible, is_sample, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, 1, 1, ?, ?)`
    );
    for (const c of sampleCategories) {
      insertCat.run(c.id, 'draft', c.name, c.description, c.imageUrl, c.order, now, now);
      insertCat.run(c.id, 'published', c.name, c.description, c.imageUrl, c.order, now, now);
    }

    const insertItem = sqlite.prepare(
      `INSERT INTO items (
         id, scope, category_id, name, subtitle, description, price, compare_at_price, image_url,
         labels_json, dietary_json, allergens_json, variations_json, addons_json,
         is_bestseller, is_popular, is_recommended, is_special_offer, is_available, is_visible, is_sample,
         sort_order, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?, ?)`
    );
    for (const it of sampleItems) {
      for (const scope of ['draft', 'published'] as const) {
        insertItem.run(
          it.id,
          scope,
          it.categoryId,
          it.name,
          it.subtitle,
          it.description,
          it.price,
          it.compareAtPrice,
          it.imageUrl,
          JSON.stringify(it.labels),
          JSON.stringify(it.dietary),
          JSON.stringify(it.allergens),
          JSON.stringify(it.variations),
          JSON.stringify(it.addons),
          it.isBestseller ? 1 : 0,
          it.isPopular ? 1 : 0,
          it.isRecommended ? 1 : 0,
          it.isSpecialOffer ? 1 : 0,
          it.isAvailable ? 1 : 0,
          it.order,
          now,
          now
        );
      }
    }

    sqlite.prepare(`INSERT INTO meta (key, value) VALUES ('initial_sample_seeded', '1')`).run();
    sqlite.exec('COMMIT');
  } catch (err) {
    sqlite.exec('ROLLBACK');
    throw err;
  }
}
