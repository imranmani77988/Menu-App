import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import {
  DEFAULT_DESIGN_SETTINGS,
  getDefaultHomepageConfig,
  seedInitialSampleMenuIfFresh,
  sqlite,
} from './server/db.ts';
import {
  clearSessionCookie,
  getSessionAdmin,
  hashPassword,
  requireAdmin,
  setSessionCookie,
  verifyPassword,
  type AuthedRequest,
} from './server/auth.ts';
import {
  exportMenuToExcelBuffer,
  generateExcelTemplateBuffer,
  parseSpreadsheetBuffer,
  type ParsedSpreadsheetRow,
} from './server/excel.ts';

seedInitialSampleMenuIfFresh();

const UPLOADS_DIR = path.resolve(process.cwd(), 'data', 'uploads');
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '16mb' }));

// Serve persisted uploaded images directly from disk
app.use(
  '/uploads',
  express.static(UPLOADS_DIR, {
    maxAge: '365d',
    immutable: true,
  })
);

// Prevent browser/proxy caching of dynamic API endpoints so admin edits appear immediately
app.use('/api', (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  next();
});

// Simple login rate-limiting map
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

function genId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
}

function mapCategoryRow(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    name: String(row.name),
    description: String(row.description || ''),
    imageUrl: String(row.image_url || ''),
    order: Number(row.sort_order || 0),
    isActive: Boolean(row.is_active),
    isVisible: Boolean(row.is_visible),
    isSample: Boolean(row.is_sample),
    createdAtMs: Number(row.created_at || 0),
    updatedAtMs: Number(row.updated_at || 0),
  };
}

function mapItemRow(row: Record<string, unknown>) {
  const safeJson = <T,>(raw: unknown, fallback: T): T => {
    try {
      return JSON.parse(String(raw)) as T;
    } catch {
      return fallback;
    }
  };
  return {
    id: String(row.id),
    categoryId: String(row.category_id),
    name: String(row.name),
    subtitle: String(row.subtitle || ''),
    description: String(row.description || ''),
    price: Number(row.price || 0),
    compareAtPrice: Number(row.compare_at_price || 0),
    imageUrl: String(row.image_url || ''),
    labels: safeJson<string[]>(row.labels_json, []),
    dietary: safeJson<string[]>(row.dietary_json, []),
    allergens: safeJson<string[]>(row.allergens_json, []),
    variations: safeJson<{ id: string; name: string; price: number }[]>(row.variations_json, []),
    addons: safeJson<{ id: string; name: string; price: number }[]>(row.addons_json, []),
    isBestseller: Boolean(row.is_bestseller),
    isPopular: Boolean(row.is_popular),
    isRecommended: Boolean(row.is_recommended),
    isSpecialOffer: Boolean(row.is_special_offer),
    isAvailable: Boolean(row.is_available),
    isVisible: Boolean(row.is_visible),
    isSample: Boolean(row.is_sample),
    order: Number(row.sort_order || 0),
    createdAtMs: Number(row.created_at || 0),
    updatedAtMs: Number(row.updated_at || 0),
  };
}

function getPublishConfig() {
  const row = sqlite.prepare(`SELECT * FROM publish_config WHERE id = 1`).get() as
    | Record<string, unknown>
    | undefined;
  if (!row) {
    return {
      isPublished: false,
      version: 0,
      hasUnpublishedChanges: false,
      publishedAtMs: null,
      publishedBy: '',
      lastEditedAtMs: Date.now(),
    };
  }
  return {
    isPublished: Boolean(row.is_published),
    version: Number(row.version || 0),
    hasUnpublishedChanges: Boolean(row.has_unpublished_changes),
    publishedAtMs: row.published_at ? Number(row.published_at) : null,
    publishedBy: String(row.published_by || ''),
    lastEditedAtMs: Number(row.last_edited_at || Date.now()),
  };
}

function markDraftDirty() {
  sqlite
    .prepare(`UPDATE publish_config SET has_unpublished_changes = 1, last_edited_at = ? WHERE id = 1`)
    .run(Date.now());
}

function clearUntouchedSamples() {
  sqlite.prepare(`DELETE FROM items WHERE scope = 'draft' AND is_sample = 1`).run();
  sqlite
    .prepare(
      `DELETE FROM categories
       WHERE scope = 'draft' AND is_sample = 1
       AND id NOT IN (SELECT DISTINCT category_id FROM items WHERE scope = 'draft')`
    )
    .run();
}

function getHomepageConfig(scope: 'draft' | 'published') {
  const defaults = getDefaultHomepageConfig();
  const row = sqlite
    .prepare(`SELECT payload_json FROM homepage_config WHERE scope = ?`)
    .get(scope) as { payload_json: string } | undefined;
  if (!row) return defaults;
  try {
    const parsed = JSON.parse(row.payload_json) as Record<string, unknown>;
    return {
      ...defaults,
      ...parsed,
      heroTitle: String(parsed?.heroTitle || ''),
      heroImageUrl: String(parsed?.heroImageUrl || ''),
      cards: Array.isArray(parsed?.cards) ? parsed.cards : defaults.cards,
    };
  } catch {
    return defaults;
  }
}

function validateExternalUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('tel:') || trimmed.startsWith('mailto:')) {
    return trimmed.length > 5;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function sanitizeHomepagePayload(body: Record<string, unknown>) {
  const cardsInput = Array.isArray(body?.cards) ? body.cards : [];
  if (cardsInput.length > 12) {
    throw new Error('Homepage supports up to 12 link cards.');
  }

  const sanitizedCards = cardsInput.map((rawCard, idx) => {
    const card = (rawCard || {}) as Record<string, unknown>;
    const title = String(card.title || '').trim().slice(0, 80);
    const description = String(card.description || '').trim().slice(0, 220);
    const imageUrl = String(card.imageUrl || '').trim();
    const destinationType = card.destinationType === 'internal' ? 'internal' : 'external';
    const internalTargetRaw = String(card.internalTarget || '/menu').trim();
    const internalTarget = internalTargetRaw.startsWith('/') ? internalTargetRaw.slice(0, 120) : '/menu';
    const externalUrl = String(card.externalUrl || '').trim().slice(0, 500);
    const openInNewTab = card.openInNewTab !== false;
    const buttonLabel = String(card.buttonLabel || '').trim().slice(0, 40);
    const isEnabled = card.isEnabled !== false;
    const order = typeof card.order === 'number' ? card.order : idx;

    if (isEnabled && !title) {
      throw new Error(`Card ${idx + 1} requires a title while enabled.`);
    }
    if (isEnabled && destinationType === 'external' && !validateExternalUrl(externalUrl)) {
      throw new Error(
        `Card ${idx + 1} ("${title || 'Untitled'}") requires a valid external URL starting with https:// or http://.`
      );
    }

    return {
      id: String(card.id || `card_${idx + 1}`).slice(0, 40),
      title: title || `Card ${idx + 1}`,
      description,
      imageUrl,
      destinationType,
      internalTarget,
      externalUrl,
      openInNewTab,
      buttonLabel,
      isEnabled,
      order,
    };
  });

  sanitizedCards.sort((a, b) => a.order - b.order);
  sanitizedCards.forEach((c, idx) => {
    c.order = idx;
  });

  return {
    heroTitle: String(body?.heroTitle || '').trim().slice(0, 160),
    heroImageUrl: String(body?.heroImageUrl || '').trim().slice(0, 750000),
    welcomeMessage: String(body?.welcomeMessage || '').trim().slice(0, 180),
    introText: String(body?.introText || '').trim().slice(0, 600),
    showIntro: body?.showIntro !== false,
    cards: sanitizedCards,
  };
}

// ====================================================================
// 1. AUTHENTICATION ENDPOINTS (Server-side scrypt + HttpOnly sessions)
// ====================================================================
app.get('/api/auth/status', (req, res) => {
  const countRow = sqlite.prepare(`SELECT COUNT(*) as cnt FROM admin_accounts`).get() as {
    cnt: number;
  };
  const setupRequired = countRow.cnt === 0;
  const admin = getSessionAdmin(req);
  res.json({
    setupRequired,
    authenticated: Boolean(admin),
    admin,
  });
});

app.post('/api/auth/setup', (req, res) => {
  const countRow = sqlite.prepare(`SELECT COUNT(*) as cnt FROM admin_accounts`).get() as {
    cnt: number;
  };
  if (countRow.cnt > 0) {
    res.status(403).json({
      error: 'Initial admin setup is already complete. Public registration is disabled.',
    });
    return;
  }

  const username = String(req.body?.username || '').trim();
  const password = String(req.body?.password || '');
  const rememberMe = Boolean(req.body?.rememberMe);

  if (username.length < 3 || username.length > 50 || !/^[a-zA-Z0-9_.-]+$/.test(username)) {
    res.status(400).json({
      error: 'Username must be 3–50 characters (letters, numbers, dot, underscore, or hyphen).',
    });
    return;
  }
  if (password.length < 8) {
    res.status(400).json({ error: 'Password must be at least 8 characters long.' });
    return;
  }

  const id = genId('adm');
  const now = Date.now();
  const hash = hashPassword(password);

  sqlite
    .prepare(
      `INSERT INTO admin_accounts (id, username, password_hash, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run(id, username, hash, now, now);

  const admin = { id, username };
  setSessionCookie(req, res, admin, rememberMe);
  res.status(201).json({ admin });
});

app.post('/api/auth/login', (req, res) => {
  const ip = req.ip || 'unknown';
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (entry && entry.resetAt > now && entry.count >= 12) {
    res.status(429).json({ error: 'Too many login attempts. Please wait a few minutes.' });
    return;
  }

  const username = String(req.body?.username || '').trim();
  const password = String(req.body?.password || '');
  const rememberMe = Boolean(req.body?.rememberMe);

  const row = sqlite
    .prepare(`SELECT id, username, password_hash FROM admin_accounts WHERE username = ?`)
    .get(username) as { id: string; username: string; password_hash: string } | undefined;

  if (!row || !verifyPassword(password, row.password_hash)) {
    const prev = entry && entry.resetAt > now ? entry.count : 0;
    loginAttempts.set(ip, { count: prev + 1, resetAt: now + 5 * 60 * 1000 });
    res.status(401).json({ error: 'Invalid username or password.' });
    return;
  }

  loginAttempts.delete(ip);
  const admin = { id: row.id, username: row.username };
  setSessionCookie(req, res, admin, rememberMe);
  res.json({ admin });
});

app.post('/api/auth/logout', (req, res) => {
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

app.put('/api/auth/credentials', requireAdmin, (req: AuthedRequest, res) => {
  const currentPassword = String(req.body?.currentPassword || '');
  const newUsername = String(req.body?.newUsername || '').trim();
  const newPassword = String(req.body?.newPassword || '');

  const row = sqlite
    .prepare(`SELECT id, username, password_hash FROM admin_accounts WHERE id = ?`)
    .get(req.admin!.id) as { id: string; username: string; password_hash: string } | undefined;

  if (!row || !verifyPassword(currentPassword, row.password_hash)) {
    res.status(403).json({ error: 'Current password is incorrect.' });
    return;
  }

  const targetUsername = newUsername || row.username;
  if (
    targetUsername.length < 3 ||
    targetUsername.length > 50 ||
    !/^[a-zA-Z0-9_.-]+$/.test(targetUsername)
  ) {
    res.status(400).json({ error: 'New username must be 3–50 valid characters.' });
    return;
  }

  let nextHash = row.password_hash;
  if (newPassword) {
    if (newPassword.length < 8) {
      res.status(400).json({ error: 'New password must be at least 8 characters long.' });
      return;
    }
    nextHash = hashPassword(newPassword);
  }

  sqlite
    .prepare(
      `UPDATE admin_accounts SET username = ?, password_hash = ?, updated_at = ? WHERE id = ?`
    )
    .run(targetUsername, nextHash, Date.now(), row.id);

  const updatedAdmin = { id: row.id, username: targetUsername };
  setSessionCookie(req, res, updatedAdmin, true);
  res.json({ admin: updatedAdmin });
});

// ====================================================================
// 2. PUBLIC CUSTOMER MENU ENDPOINT (Published read-only data only)
// ====================================================================
app.get('/api/public/menu', (_req, res) => {
  const config = getPublishConfig();
  const settingsRow = sqlite
    .prepare(`SELECT payload_json FROM settings WHERE scope = 'published'`)
    .get() as { payload_json: string } | undefined;

  const settings = settingsRow
    ? { ...DEFAULT_DESIGN_SETTINGS, ...JSON.parse(settingsRow.payload_json) }
    : null;
  const homepage = getHomepageConfig('published');

  if (!config.isPublished) {
    res.json({
      settings,
      config,
      homepage,
      categories: [],
      items: [],
    });
    return;
  }

  const catRows = sqlite
    .prepare(
      `SELECT * FROM categories
       WHERE scope = 'published' AND is_active = 1 AND is_visible = 1
       ORDER BY sort_order ASC`
    )
    .all() as Record<string, unknown>[];

  const itemRows = sqlite
    .prepare(
      `SELECT * FROM items
       WHERE scope = 'published' AND is_visible = 1
       ORDER BY sort_order ASC`
    )
    .all() as Record<string, unknown>[];

  res.json({
    settings,
    config,
    homepage,
    categories: catRows.map(mapCategoryRow),
    items: itemRows.map(mapItemRow),
  });
});

// ====================================================================
// 3. PROTECTED ADMIN WORKSPACE ENDPOINTS
// ====================================================================
app.get('/api/admin/workspace', requireAdmin, (_req, res) => {
  const settingsRow = sqlite
    .prepare(`SELECT payload_json FROM settings WHERE scope = 'draft'`)
    .get() as { payload_json: string } | undefined;
  const settings = settingsRow
    ? { ...DEFAULT_DESIGN_SETTINGS, ...JSON.parse(settingsRow.payload_json) }
    : { ...DEFAULT_DESIGN_SETTINGS };
  const publishConfig = getPublishConfig();

  const catRows = sqlite
    .prepare(`SELECT * FROM categories WHERE scope = 'draft' ORDER BY sort_order ASC`)
    .all() as Record<string, unknown>[];
  const itemRows = sqlite
    .prepare(`SELECT * FROM items WHERE scope = 'draft' ORDER BY sort_order ASC`)
    .all() as Record<string, unknown>[];
  const mediaRows = sqlite
    .prepare(`SELECT * FROM media_assets ORDER BY created_at DESC`)
    .all() as Record<string, unknown>[];

  const pubItemsCountRow = sqlite
    .prepare(`SELECT COUNT(*) as cnt FROM items WHERE scope = 'published' AND is_visible = 1`)
    .get() as { cnt: number };

  const categories = catRows.map(mapCategoryRow);
  const items = itemRows.map(mapItemRow);
  const media = mediaRows.map((m) => ({
    id: String(m.id),
    name: String(m.name),
    url: String(m.url),
    mimeType: String(m.mime_type),
    sizeBytes: Number(m.size_bytes || 0),
    width: Number(m.width || 0),
    height: Number(m.height || 0),
    usage: String(m.usage || 'general'),
    uploadedBy: String(m.uploaded_by || ''),
    createdAtMs: Number(m.created_at || 0),
  }));

  res.json({
    settings,
    publishConfig,
    homepage: getHomepageConfig('draft'),
    categories,
    items,
    media,
    stats: {
      totalCategories: categories.length,
      totalItems: items.length,
      availableItems: items.filter((i) => i.isAvailable).length,
      unavailableItems: items.filter((i) => !i.isAvailable).length,
      sampleItems: items.filter((i) => i.isSample).length,
      publishedItems: publishConfig.isPublished ? pubItemsCountRow.cnt : 0,
      hasDraftChanges: publishConfig.hasUnpublishedChanges,
    },
  });
});

app.put('/api/admin/settings', requireAdmin, (req, res) => {
  const now = Date.now();
  const body = (req.body || {}) as Record<string, unknown>;
  const normalized = {
    ...DEFAULT_DESIGN_SETTINGS,
    ...body,
    accentColor: String(body.accentColor || DEFAULT_DESIGN_SETTINGS.accentColor).slice(0, 24),
    backgroundColor: String(body.backgroundColor || DEFAULT_DESIGN_SETTINGS.backgroundColor).slice(0, 24),
    surfaceColor: String(body.surfaceColor || DEFAULT_DESIGN_SETTINGS.surfaceColor).slice(0, 24),
    textColor: String(body.textColor || DEFAULT_DESIGN_SETTINGS.textColor).slice(0, 24),
    cardRadius:
      body.cardRadius === 'subtle' || body.cardRadius === 'rounded' ? body.cardRadius : 'sharp',
    headingFont:
      body.headingFont === 'classic' || body.headingFont === 'modern'
        ? body.headingFont
        : 'editorial',
    showGrainTexture: body.showGrainTexture !== false,
  };
  const payload = JSON.stringify(normalized);
  sqlite
    .prepare(
      `INSERT INTO settings (scope, payload_json, updated_at) VALUES ('draft', ?, ?)
       ON CONFLICT(scope) DO UPDATE SET payload_json = excluded.payload_json, updated_at = excluded.updated_at`
    )
    .run(payload, now);
  markDraftDirty();
  res.json({ ok: true, settings: normalized });
});

app.put('/api/admin/homepage', requireAdmin, (req, res) => {
  try {
    const validated = sanitizeHomepagePayload((req.body || {}) as Record<string, unknown>);
    const now = Date.now();
    sqlite
      .prepare(
        `INSERT INTO homepage_config (scope, payload_json, updated_at) VALUES ('draft', ?, ?)
         ON CONFLICT(scope) DO UPDATE SET payload_json = excluded.payload_json, updated_at = excluded.updated_at`
      )
      .run(JSON.stringify(validated), now);
    markDraftDirty();
    res.json({ ok: true, homepage: validated });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid homepage settings.' });
  }
});

// Categories CRUD
app.post('/api/admin/categories', requireAdmin, (req, res) => {
  const name = String(req.body?.name || '').trim().slice(0, 80);
  if (!name) {
    res.status(400).json({ error: 'Category name is required.' });
    return;
  }
  const id = genId('cat');
  const now = Date.now();
  const countRow = sqlite
    .prepare(`SELECT COUNT(*) as cnt FROM categories WHERE scope = 'draft'`)
    .get() as { cnt: number };

  sqlite
    .prepare(
      `INSERT INTO categories (id, scope, name, description, image_url, sort_order, is_active, is_visible, is_sample, created_at, updated_at)
       VALUES (?, 'draft', ?, ?, ?, ?, ?, ?, 0, ?, ?)`
    )
    .run(
      id,
      name,
      String(req.body?.description || '').trim().slice(0, 300),
      String(req.body?.imageUrl || ''),
      typeof req.body?.order === 'number' ? req.body.order : countRow.cnt,
      req.body?.isActive === false ? 0 : 1,
      req.body?.isVisible === false ? 0 : 1,
      now,
      now
    );

  markDraftDirty();
  res.status(201).json({ id });
});

app.put('/api/admin/categories/reorder', requireAdmin, (req, res) => {
  const orderedIds = Array.isArray(req.body?.orderedIds) ? (req.body.orderedIds as string[]) : [];
  const now = Date.now();
  sqlite.exec('BEGIN');
  try {
    const stmt = sqlite.prepare(
      `UPDATE categories SET sort_order = ?, updated_at = ? WHERE id = ? AND scope = 'draft'`
    );
    orderedIds.forEach((id, idx) => stmt.run(idx, now, id));
    markDraftDirty();
    sqlite.exec('COMMIT');
    res.json({ ok: true });
  } catch (err) {
    sqlite.exec('ROLLBACK');
    res.status(500).json({ error: err instanceof Error ? err.message : 'Reorder failed.' });
  }
});

app.put('/api/admin/categories/:id', requireAdmin, (req, res) => {
  const id = req.params.id;
  const existing = sqlite
    .prepare(`SELECT * FROM categories WHERE id = ? AND scope = 'draft'`)
    .get(id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Category not found.' });
    return;
  }

  const name =
    req.body?.name !== undefined ? String(req.body.name).trim().slice(0, 80) : String(existing.name);
  if (!name) {
    res.status(400).json({ error: 'Category name cannot be empty.' });
    return;
  }

  const isSample = req.body?.isSample !== undefined ? (req.body.isSample ? 1 : 0) : 0; // Editing converts sample category to real unless explicitly kept

  sqlite
    .prepare(
      `UPDATE categories
       SET name = ?, description = ?, image_url = ?, sort_order = ?, is_active = ?, is_visible = ?, is_sample = ?, updated_at = ?
       WHERE id = ? AND scope = 'draft'`
    )
    .run(
      name,
      req.body?.description !== undefined
        ? String(req.body.description).trim().slice(0, 300)
        : String(existing.description),
      req.body?.imageUrl !== undefined ? String(req.body.imageUrl) : String(existing.image_url),
      req.body?.order !== undefined ? Number(req.body.order) : Number(existing.sort_order),
      req.body?.isActive !== undefined ? (req.body.isActive ? 1 : 0) : Number(existing.is_active),
      req.body?.isVisible !== undefined ? (req.body.isVisible ? 1 : 0) : Number(existing.is_visible),
      isSample,
      Date.now(),
      id
    );

  markDraftDirty();
  res.json({ ok: true });
});

app.delete('/api/admin/categories/:id', requireAdmin, (req, res) => {
  const id = req.params.id;
  sqlite.exec('BEGIN');
  try {
    sqlite.prepare(`DELETE FROM items WHERE category_id = ? AND scope = 'draft'`).run(id);
    sqlite.prepare(`DELETE FROM categories WHERE id = ? AND scope = 'draft'`).run(id);
    markDraftDirty();
    sqlite.exec('COMMIT');
    res.json({ ok: true });
  } catch (err) {
    sqlite.exec('ROLLBACK');
    res.status(500).json({ error: err instanceof Error ? err.message : 'Delete failed.' });
  }
});

// Items CRUD
app.post('/api/admin/items', requireAdmin, (req, res) => {
  const name = String(req.body?.name || '').trim().slice(0, 120);
  const categoryId = String(req.body?.categoryId || '').trim();
  if (!name || !categoryId) {
    res.status(400).json({ error: 'Dish name and category are required.' });
    return;
  }

  const autoClearSamples = req.body?.autoClearSamples !== false;
  const now = Date.now();
  const id = genId('item');

  sqlite.exec('BEGIN');
  try {
    if (autoClearSamples) {
      clearUntouchedSamples();
    }

    const countRow = sqlite
      .prepare(`SELECT COUNT(*) as cnt FROM items WHERE scope = 'draft'`)
      .get() as { cnt: number };

    sqlite
      .prepare(
        `INSERT INTO items (
           id, scope, category_id, name, subtitle, description, price, compare_at_price, image_url,
           labels_json, dietary_json, allergens_json, variations_json, addons_json,
           is_bestseller, is_popular, is_recommended, is_special_offer, is_available, is_visible, is_sample,
           sort_order, created_at, updated_at
         ) VALUES (?, 'draft', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`
      )
      .run(
        id,
        categoryId,
        name,
        String(req.body?.subtitle || '').trim().slice(0, 160),
        String(req.body?.description || '').trim().slice(0, 800),
        Math.max(0, Number(req.body?.price) || 0),
        Math.max(0, Number(req.body?.compareAtPrice) || 0),
        String(req.body?.imageUrl || ''),
        JSON.stringify(Array.isArray(req.body?.labels) ? req.body.labels.slice(0, 8) : []),
        JSON.stringify(Array.isArray(req.body?.dietary) ? req.body.dietary.slice(0, 6) : []),
        JSON.stringify(Array.isArray(req.body?.allergens) ? req.body.allergens.slice(0, 10) : []),
        JSON.stringify(Array.isArray(req.body?.variations) ? req.body.variations.slice(0, 12) : []),
        JSON.stringify(Array.isArray(req.body?.addons) ? req.body.addons.slice(0, 15) : []),
        req.body?.isBestseller ? 1 : 0,
        req.body?.isPopular ? 1 : 0,
        req.body?.isRecommended ? 1 : 0,
        req.body?.isSpecialOffer ? 1 : 0,
        req.body?.isAvailable === false ? 0 : 1,
        req.body?.isVisible === false ? 0 : 1,
        typeof req.body?.order === 'number' ? req.body.order : countRow.cnt,
        now,
        now
      );

    markDraftDirty();
    sqlite.exec('COMMIT');
    res.status(201).json({ id });
  } catch (err) {
    sqlite.exec('ROLLBACK');
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create item.' });
  }
});

app.put('/api/admin/items/reorder', requireAdmin, (req, res) => {
  const orderedIds = Array.isArray(req.body?.orderedIds) ? (req.body.orderedIds as string[]) : [];
  const now = Date.now();
  sqlite.exec('BEGIN');
  try {
    const stmt = sqlite.prepare(
      `UPDATE items SET sort_order = ?, updated_at = ? WHERE id = ? AND scope = 'draft'`
    );
    orderedIds.forEach((id, idx) => stmt.run(idx, now, id));
    markDraftDirty();
    sqlite.exec('COMMIT');
    res.json({ ok: true });
  } catch (err) {
    sqlite.exec('ROLLBACK');
    res.status(500).json({ error: err instanceof Error ? err.message : 'Reorder failed.' });
  }
});

app.put('/api/admin/items/:id', requireAdmin, (req, res) => {
  const id = req.params.id;
  const existing = sqlite
    .prepare(`SELECT * FROM items WHERE id = ? AND scope = 'draft'`)
    .get(id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Menu item not found.' });
    return;
  }

  const name =
    req.body?.name !== undefined ? String(req.body.name).trim().slice(0, 120) : String(existing.name);
  if (!name) {
    res.status(400).json({ error: 'Item name cannot be empty.' });
    return;
  }

  const nextCategoryId =
    req.body?.categoryId !== undefined ? String(req.body.categoryId) : String(existing.category_id);

  // When an admin edits a sample item's content, mark it as real (unless explicitly marked sample)
  const keepSample =
    req.body?.keepSample === true ? Number(existing.is_sample) : 0;

  sqlite
    .prepare(
      `UPDATE items SET
         category_id = ?, name = ?, subtitle = ?, description = ?,
         price = ?, compare_at_price = ?, image_url = ?,
         labels_json = ?, dietary_json = ?, allergens_json = ?,
         variations_json = ?, addons_json = ?,
         is_bestseller = ?, is_popular = ?, is_recommended = ?, is_special_offer = ?,
         is_available = ?, is_visible = ?, is_sample = ?, sort_order = ?, updated_at = ?
       WHERE id = ? AND scope = 'draft'`
    )
    .run(
      nextCategoryId,
      name,
      req.body?.subtitle !== undefined
        ? String(req.body.subtitle).trim().slice(0, 160)
        : String(existing.subtitle),
      req.body?.description !== undefined
        ? String(req.body.description).trim().slice(0, 800)
        : String(existing.description),
      req.body?.price !== undefined ? Math.max(0, Number(req.body.price) || 0) : Number(existing.price),
      req.body?.compareAtPrice !== undefined
        ? Math.max(0, Number(req.body.compareAtPrice) || 0)
        : Number(existing.compare_at_price),
      req.body?.imageUrl !== undefined ? String(req.body.imageUrl) : String(existing.image_url),
      req.body?.labels !== undefined
        ? JSON.stringify(req.body.labels.slice(0, 8))
        : String(existing.labels_json),
      req.body?.dietary !== undefined
        ? JSON.stringify(req.body.dietary.slice(0, 6))
        : String(existing.dietary_json),
      req.body?.allergens !== undefined
        ? JSON.stringify(req.body.allergens.slice(0, 10))
        : String(existing.allergens_json),
      req.body?.variations !== undefined
        ? JSON.stringify(req.body.variations.slice(0, 12))
        : String(existing.variations_json),
      req.body?.addons !== undefined
        ? JSON.stringify(req.body.addons.slice(0, 15))
        : String(existing.addons_json),
      req.body?.isBestseller !== undefined
        ? req.body.isBestseller
          ? 1
          : 0
        : Number(existing.is_bestseller),
      req.body?.isPopular !== undefined
        ? req.body.isPopular
          ? 1
          : 0
        : Number(existing.is_popular),
      req.body?.isRecommended !== undefined
        ? req.body.isRecommended
          ? 1
          : 0
        : Number(existing.is_recommended),
      req.body?.isSpecialOffer !== undefined
        ? req.body.isSpecialOffer
          ? 1
          : 0
        : Number(existing.is_special_offer),
      req.body?.isAvailable !== undefined
        ? req.body.isAvailable
          ? 1
          : 0
        : Number(existing.is_available),
      req.body?.isVisible !== undefined
        ? req.body.isVisible
          ? 1
          : 0
        : Number(existing.is_visible),
      keepSample,
      req.body?.order !== undefined ? Number(req.body.order) : Number(existing.sort_order),
      Date.now(),
      id
    );

  // Also ensure its target category is promoted from sample if moved into it
  sqlite
    .prepare(`UPDATE categories SET is_sample = 0 WHERE id = ? AND scope = 'draft' AND ? = 0`)
    .run(nextCategoryId, keepSample);

  markDraftDirty();
  res.json({ ok: true });
});

app.delete('/api/admin/items/:id', requireAdmin, (req, res) => {
  sqlite.prepare(`DELETE FROM items WHERE id = ? AND scope = 'draft'`).run(req.params.id);
  markDraftDirty();
  res.json({ ok: true });
});

// Bulk Actions
app.post('/api/admin/items/bulk-update', requireAdmin, (req, res) => {
  const updates = Array.isArray(req.body?.updates)
    ? (req.body.updates as { id: string; patch: Record<string, unknown> }[])
    : [];
  const now = Date.now();

  sqlite.exec('BEGIN');
  try {
    for (const u of updates) {
      const p = u.patch || {};
      if (typeof p.price === 'number') {
        sqlite
          .prepare(`UPDATE items SET price = ?, updated_at = ? WHERE id = ? AND scope = 'draft'`)
          .run(Math.max(0, p.price), now, u.id);
      }
      if (typeof p.isAvailable === 'boolean') {
        sqlite
          .prepare(`UPDATE items SET is_available = ?, updated_at = ? WHERE id = ? AND scope = 'draft'`)
          .run(p.isAvailable ? 1 : 0, now, u.id);
      }
      if (typeof p.isVisible === 'boolean') {
        sqlite
          .prepare(`UPDATE items SET is_visible = ?, updated_at = ? WHERE id = ? AND scope = 'draft'`)
          .run(p.isVisible ? 1 : 0, now, u.id);
      }
      if (typeof p.categoryId === 'string' && p.categoryId) {
        sqlite
          .prepare(`UPDATE items SET category_id = ?, updated_at = ? WHERE id = ? AND scope = 'draft'`)
          .run(p.categoryId, now, u.id);
      }
    }
    markDraftDirty();
    sqlite.exec('COMMIT');
    res.json({ ok: true, count: updates.length });
  } catch (err) {
    sqlite.exec('ROLLBACK');
    res.status(500).json({ error: err instanceof Error ? err.message : 'Bulk update failed.' });
  }
});

app.post('/api/admin/items/bulk-delete', requireAdmin, (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? (req.body.ids as string[]) : [];
  sqlite.exec('BEGIN');
  try {
    const stmt = sqlite.prepare(`DELETE FROM items WHERE id = ? AND scope = 'draft'`);
    for (const id of ids) stmt.run(id);
    markDraftDirty();
    sqlite.exec('COMMIT');
    res.json({ ok: true, count: ids.length });
  } catch (err) {
    sqlite.exec('ROLLBACK');
    res.status(500).json({ error: err instanceof Error ? err.message : 'Bulk delete failed.' });
  }
});

app.post('/api/admin/sample/clear', requireAdmin, (_req, res) => {
  sqlite.exec('BEGIN');
  try {
    clearUntouchedSamples();
    markDraftDirty();
    sqlite.exec('COMMIT');
    res.json({ ok: true });
  } catch (err) {
    sqlite.exec('ROLLBACK');
    res.status(500).json({ error: err instanceof Error ? err.message : 'Sample cleanup failed.' });
  }
});

// ====================================================================
// 3B. READ-ONLY LEGACY SQLITE EXPORT (For One-Time Firestore Migration)
// ====================================================================
app.get('/api/legacy-export', (_req, res) => {
  try {
    const settingsRow = sqlite
      .prepare(`SELECT payload_json FROM settings WHERE scope = 'draft'`)
      .get() as { payload_json: string } | undefined;
    const pubSettingsRow = sqlite
      .prepare(`SELECT payload_json FROM settings WHERE scope = 'published'`)
      .get() as { payload_json: string } | undefined;
    const publishConfig = getPublishConfig();
    const catRows = sqlite
      .prepare(`SELECT * FROM categories WHERE scope = 'draft' ORDER BY sort_order ASC`)
      .all() as Record<string, unknown>[];
    const itemRows = sqlite
      .prepare(`SELECT * FROM items WHERE scope = 'draft' ORDER BY sort_order ASC`)
      .all() as Record<string, unknown>[];
    const mediaRows = sqlite
      .prepare(`SELECT * FROM media_assets ORDER BY created_at DESC`)
      .all() as Record<string, unknown>[];

    const settings = settingsRow
      ? { ...DEFAULT_DESIGN_SETTINGS, ...JSON.parse(settingsRow.payload_json) }
      : pubSettingsRow
      ? { ...DEFAULT_DESIGN_SETTINGS, ...JSON.parse(pubSettingsRow.payload_json) }
      : null;

    res.json({
      hasData: Boolean(settings || catRows.length > 0 || itemRows.length > 0),
      settings,
      publishConfig,
      homepage: getHomepageConfig('draft'),
      categories: catRows.map(mapCategoryRow),
      items: itemRows.map(mapItemRow),
      media: mediaRows.map((m) => ({
        id: String(m.id),
        name: String(m.name),
        url: String(m.url),
        mimeType: String(m.mime_type),
        sizeBytes: Number(m.size_bytes || 0),
        width: Number(m.width || 0),
        height: Number(m.height || 0),
        usage: String(m.usage || 'general'),
        uploadedBy: String(m.uploaded_by || ''),
        createdAtMs: Number(m.created_at || 0),
      })),
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Unable to read legacy data.',
    });
  }
});

// ====================================================================
// 4. EXCEL (.xlsx) & CSV BULK IMPORT / EXPORT ENDPOINTS (Stateless)
// ====================================================================
app.get('/api/admin/bulk/template.xlsx', async (_req, res) => {
  const buf = await generateExcelTemplateBuffer();
  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  );
  res.setHeader('Content-Disposition', 'attachment; filename="restaurant-menu-template.xlsx"');
  res.send(buf);
});

app.post('/api/admin/bulk/export.xlsx', async (req, res) => {
  try {
    const categoriesInput = Array.isArray(req.body?.categories) ? req.body.categories : [];
    const itemsInput = Array.isArray(req.body?.items) ? req.body.items : [];
    const buf = await exportMenuToExcelBuffer(categoriesInput, itemsInput);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', 'attachment; filename="restaurant-menu-export.xlsx"');
    res.send(buf);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Excel export failed.' });
  }
});

app.get('/api/admin/bulk/export.xlsx', requireAdmin, async (_req, res) => {
  const catRows = sqlite
    .prepare(`SELECT * FROM categories WHERE scope = 'draft' ORDER BY sort_order ASC`)
    .all() as Record<string, unknown>[];
  const itemRows = sqlite
    .prepare(`SELECT * FROM items WHERE scope = 'draft' ORDER BY sort_order ASC`)
    .all() as Record<string, unknown>[];

  const buf = await exportMenuToExcelBuffer(
    catRows.map(mapCategoryRow),
    itemRows.map(mapItemRow)
  );
  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  );
  res.setHeader('Content-Disposition', 'attachment; filename="restaurant-menu-export.xlsx"');
  res.send(buf);
});

app.post('/api/admin/bulk/parse-spreadsheet', async (req, res) => {
  try {
    const fileName = String(req.body?.fileName || 'upload.csv');
    const fileBase64 = String(req.body?.fileBase64 || '');
    if (!fileBase64) {
      res.status(400).json({ error: 'No spreadsheet file data received.' });
      return;
    }

    const buffer = Buffer.from(fileBase64, 'base64');
    const existingKeysArray = Array.isArray(req.body?.existingKeys)
      ? (req.body.existingKeys as string[])
      : [];
    const existingKeys = new Set(existingKeysArray.map((k) => String(k).toLowerCase().trim()));

    const parsed = await parseSpreadsheetBuffer(buffer, fileName, existingKeys);
    res.json(parsed);
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Unable to parse spreadsheet file.',
    });
  }
});

app.post('/api/admin/bulk/commit-import', requireAdmin, (req, res) => {
  const rows = Array.isArray(req.body?.rows) ? (req.body.rows as ParsedSpreadsheetRow[]) : [];
  const duplicateStrategy =
    req.body?.duplicateStrategy === 'update' ? 'update' : 'skip';
  const clearSamples = req.body?.clearSamples !== false;

  const validRows = rows.filter((r) => !r.error && r.name && !r.isDuplicateInFile);
  if (validRows.length === 0) {
    res.status(400).json({ error: 'No valid rows available to import.' });
    return;
  }

  const now = Date.now();
  sqlite.exec('BEGIN');
  try {
    if (clearSamples) {
      clearUntouchedSamples();
    }

    const existingCats = sqlite
      .prepare(`SELECT id, name, sort_order FROM categories WHERE scope = 'draft' ORDER BY sort_order ASC`)
      .all() as { id: string; name: string; sort_order: number }[];
    const catByName = new Map(existingCats.map((c) => [c.name.toLowerCase().trim(), c.id]));
    let nextCatOrder = existingCats.length;
    let createdCategories = 0;

    const insertCat = sqlite.prepare(
      `INSERT INTO categories (id, scope, name, description, image_url, sort_order, is_active, is_visible, is_sample, created_at, updated_at)
       VALUES (?, 'draft', ?, '', '', ?, 1, 1, 0, ?, ?)`
    );

    for (const r of validRows) {
      const catKey = (r.categoryName || 'General').toLowerCase().trim();
      if (!catByName.has(catKey)) {
        const catId = genId('cat');
        insertCat.run(catId, r.categoryName.trim().slice(0, 80) || 'General', nextCatOrder++, now, now);
        catByName.set(catKey, catId);
        createdCategories++;
      }
    }

    const existingItems = sqlite
      .prepare(`SELECT id, category_id, name FROM items WHERE scope = 'draft'`)
      .all() as { id: string; category_id: string; name: string }[];
    const itemByKey = new Map(
      existingItems.map((i) => [`${i.category_id}::${i.name.toLowerCase().trim()}`, i.id])
    );
    let nextItemOrder = existingItems.length;

    const insertItem = sqlite.prepare(
      `INSERT INTO items (
         id, scope, category_id, name, subtitle, description, price, compare_at_price, image_url,
         labels_json, dietary_json, allergens_json, variations_json, addons_json,
         is_bestseller, is_popular, is_recommended, is_special_offer, is_available, is_visible, is_sample,
         sort_order, created_at, updated_at
       ) VALUES (?, 'draft', ?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`
    );

    const updateItem = sqlite.prepare(
      `UPDATE items SET
         subtitle = ?, description = ?, price = ?, compare_at_price = ?,
         labels_json = ?, dietary_json = ?, allergens_json = ?, variations_json = ?, addons_json = ?,
         is_bestseller = ?, is_popular = ?, is_recommended = ?, is_special_offer = ?,
         is_available = ?, is_visible = ?, is_sample = 0, updated_at = ?
       WHERE id = ? AND scope = 'draft'`
    );

    let createdItems = 0;
    let updatedItems = 0;
    let skippedDuplicates = 0;

    for (const r of validRows) {
      const catId = catByName.get((r.categoryName || 'General').toLowerCase().trim())!;
      const itemKey = `${catId}::${r.name.toLowerCase().trim()}`;
      const existingId = itemByKey.get(itemKey);

      if (existingId) {
        if (duplicateStrategy === 'update') {
          updateItem.run(
            r.subtitle.slice(0, 160),
            r.description.slice(0, 800),
            Math.max(0, Number(r.price) || 0),
            Math.max(0, Number(r.compareAtPrice) || 0),
            JSON.stringify(r.labels.slice(0, 8)),
            JSON.stringify(r.dietary.slice(0, 6)),
            JSON.stringify(r.allergens.slice(0, 10)),
            JSON.stringify(r.variations.slice(0, 12)),
            JSON.stringify(r.addons.slice(0, 15)),
            r.isBestseller ? 1 : 0,
            r.isPopular ? 1 : 0,
            r.isRecommended ? 1 : 0,
            r.isSpecialOffer ? 1 : 0,
            r.isAvailable ? 1 : 0,
            r.isVisible ? 1 : 0,
            now,
            existingId
          );
          updatedItems++;
        } else {
          skippedDuplicates++;
        }
        continue;
      }

      const itemId = genId('item');
      insertItem.run(
        itemId,
        catId,
        r.name.slice(0, 120),
        r.subtitle.slice(0, 160),
        r.description.slice(0, 800),
        Math.max(0, Number(r.price) || 0),
        Math.max(0, Number(r.compareAtPrice) || 0),
        JSON.stringify(r.labels.slice(0, 8)),
        JSON.stringify(r.dietary.slice(0, 6)),
        JSON.stringify(r.allergens.slice(0, 10)),
        JSON.stringify(r.variations.slice(0, 12)),
        JSON.stringify(r.addons.slice(0, 15)),
        r.isBestseller ? 1 : 0,
        r.isPopular ? 1 : 0,
        r.isRecommended ? 1 : 0,
        r.isSpecialOffer ? 1 : 0,
        r.isAvailable ? 1 : 0,
        r.isVisible ? 1 : 0,
        nextItemOrder++,
        now,
        now
      );
      itemByKey.set(itemKey, itemId);
      createdItems++;
    }

    markDraftDirty();
    sqlite.exec('COMMIT');
    res.json({ createdCategories, createdItems, updatedItems, skippedDuplicates });
  } catch (err) {
    sqlite.exec('ROLLBACK');
    res.status(500).json({ error: err instanceof Error ? err.message : 'Bulk import failed.' });
  }
});

// ====================================================================
// 5. MEDIA LIBRARY ENDPOINTS (Persistent Disk Storage + DB Index)
// ====================================================================
app.post('/api/admin/media', requireAdmin, (req: AuthedRequest, res) => {
  const id = genId('img');
  const now = Date.now();
  const rawUrl = String(req.body?.url || '').trim();
  if (!rawUrl) {
    res.status(400).json({ error: 'Image payload is required.' });
    return;
  }

  let persistedUrl = rawUrl;
  let mimeType = String(req.body?.mimeType || 'image/webp').slice(0, 60);
  let sizeBytes = Number(req.body?.sizeBytes || 0);

  const dataMatch = /^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/i.exec(rawUrl);
  if (dataMatch) {
    mimeType = dataMatch[1].toLowerCase();
    const ext =
      mimeType === 'image/png'
        ? 'png'
        : mimeType === 'image/jpeg' || mimeType === 'image/jpg'
        ? 'jpg'
        : mimeType === 'image/gif'
        ? 'gif'
        : 'webp';
    const buffer = Buffer.from(dataMatch[2], 'base64');
    if (buffer.length === 0) {
      res.status(400).json({ error: 'Uploaded image file was empty.' });
      return;
    }
    const fileNameOnDisk = `${id}.${ext}`;
    fs.writeFileSync(path.join(UPLOADS_DIR, fileNameOnDisk), buffer);
    persistedUrl = `/uploads/${fileNameOnDisk}?v=${now}`;
    sizeBytes = buffer.length;
  }

  const asset = {
    id,
    name: String(req.body?.name || `${id}.webp`).slice(0, 160),
    url: persistedUrl,
    mimeType,
    sizeBytes,
    width: Number(req.body?.width || 0),
    height: Number(req.body?.height || 0),
    usage: String(req.body?.usage || 'general'),
    uploadedBy: req.admin!.username,
    createdAtMs: now,
  };

  sqlite
    .prepare(
      `INSERT INTO media_assets (id, name, url, mime_type, size_bytes, width, height, usage, uploaded_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      asset.id,
      asset.name,
      asset.url,
      asset.mimeType,
      asset.sizeBytes,
      asset.width,
      asset.height,
      asset.usage,
      asset.uploadedBy,
      now
    );

  res.status(201).json(asset);
});

app.delete('/api/admin/media/:id', requireAdmin, (req, res) => {
  const existing = sqlite
    .prepare(`SELECT url FROM media_assets WHERE id = ?`)
    .get(req.params.id) as { url: string } | undefined;
  sqlite.prepare(`DELETE FROM media_assets WHERE id = ?`).run(req.params.id);

  if (existing?.url && existing.url.startsWith('/uploads/')) {
    const cleanName = path.basename(existing.url.split('?')[0]);
    const filePath = path.join(UPLOADS_DIR, cleanName);
    if (filePath.startsWith(UPLOADS_DIR) && fs.existsSync(filePath)) {
      try {
        fs.unlinkSync(filePath);
      } catch {
        // Ignore non-fatal unlink error
      }
    }
  }
  res.json({ ok: true });
});

// ====================================================================
// 6. PUBLISH / UNPUBLISH ENDPOINTS (Atomic Draft -> Public Snapshot)
// ====================================================================
app.post('/api/admin/publish', requireAdmin, (req: AuthedRequest, res) => {
  const now = Date.now();
  const config = getPublishConfig();
  const nextVersion = config.version + 1;

  sqlite.exec('BEGIN');
  try {
    const draftSetting = sqlite
      .prepare(`SELECT payload_json FROM settings WHERE scope = 'draft'`)
      .get() as { payload_json: string } | undefined;

    if (draftSetting) {
      sqlite
        .prepare(
          `INSERT INTO settings (scope, payload_json, updated_at) VALUES ('published', ?, ?)
           ON CONFLICT(scope) DO UPDATE SET payload_json = excluded.payload_json, updated_at = excluded.updated_at`
        )
        .run(draftSetting.payload_json, now);
    }

    const draftHomepage = sqlite
      .prepare(`SELECT payload_json FROM homepage_config WHERE scope = 'draft'`)
      .get() as { payload_json: string } | undefined;

    if (draftHomepage) {
      sqlite
        .prepare(
          `INSERT INTO homepage_config (scope, payload_json, updated_at) VALUES ('published', ?, ?)
           ON CONFLICT(scope) DO UPDATE SET payload_json = excluded.payload_json, updated_at = excluded.updated_at`
        )
        .run(draftHomepage.payload_json, now);
    }

    sqlite.prepare(`DELETE FROM categories WHERE scope = 'published'`).run();
    sqlite.prepare(`DELETE FROM items WHERE scope = 'published'`).run();

    sqlite
      .prepare(
        `INSERT INTO categories (id, scope, name, description, image_url, sort_order, is_active, is_visible, is_sample, created_at, updated_at)
         SELECT id, 'published', name, description, image_url, sort_order, is_active, is_visible, is_sample, created_at, ?
         FROM categories
         WHERE scope = 'draft' AND is_active = 1 AND is_visible = 1`
      )
      .run(now);

    sqlite
      .prepare(
        `INSERT INTO items (
           id, scope, category_id, name, subtitle, description, price, compare_at_price, image_url,
           labels_json, dietary_json, allergens_json, variations_json, addons_json,
           is_bestseller, is_popular, is_recommended, is_special_offer, is_available, is_visible, is_sample,
           sort_order, created_at, updated_at
         )
         SELECT
           id, 'published', category_id, name, subtitle, description, price, compare_at_price, image_url,
           labels_json, dietary_json, allergens_json, variations_json, addons_json,
           is_bestseller, is_popular, is_recommended, is_special_offer, is_available, is_visible, is_sample,
           sort_order, created_at, ?
         FROM items
         WHERE scope = 'draft' AND is_visible = 1
         AND category_id IN (SELECT id FROM categories WHERE scope = 'published')`
      )
      .run(now);

    sqlite
      .prepare(
        `UPDATE publish_config
         SET is_published = 1, version = ?, has_unpublished_changes = 0, published_at = ?, published_by = ?, last_edited_at = ?
         WHERE id = 1`
      )
      .run(nextVersion, now, req.admin!.username, now);

    sqlite.exec('COMMIT');
    res.json({ version: nextVersion, publishConfig: getPublishConfig() });
  } catch (err) {
    sqlite.exec('ROLLBACK');
    res.status(500).json({ error: err instanceof Error ? err.message : 'Publish failed.' });
  }
});

app.post('/api/admin/unpublish', requireAdmin, (_req, res) => {
  sqlite
    .prepare(`UPDATE publish_config SET is_published = 0, last_edited_at = ? WHERE id = 1`)
    .run(Date.now());
  res.json({ ok: true });
});

// ====================================================================
// 7. VITE DEV MIDDLEWARE / PRODUCTION STATIC SERVER
// ====================================================================
async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Restaurant Menu Server running at http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
