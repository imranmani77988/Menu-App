import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import {
  auth,
  db,
  firebaseConfig,
  handleFirestoreError,
  isOfflineError,
  isPermissionDeniedError,
  OperationType,
  OWNER_ADMIN_EMAIL,
  testConnection,
} from './firebase';
import {
  AdminStats,
  AdminUser,
  BLUEPRINT_LIMITS,
  DatabaseStatusInfo,
  DEFAULT_DESIGN_SETTINGS,
  DEFAULT_HOMEPAGE_CONFIG,
  EMPTY_RESTAURANT_SETTINGS,
  HomepageCard,
  HomepageConfig,
  MediaAsset,
  MenuBackup,
  MenuCategory,
  MenuItem,
  ParsedSpreadsheetRow,
  PublishConfig,
  RestaurantSettings,
} from '../types/menu';

// ------------------------------------------------------------------
// Reactive Database Status & Retry State
// ------------------------------------------------------------------
let dbStatus: DatabaseStatusInfo = {
  connectionState: 'connecting',
  lastSavedAtMs: null,
  lastSyncedAtMs: null,
  lastSaveError: null,
  lastActionLabel: null,
  pendingRetryLabel: null,
  projectId: firebaseConfig.projectId,
  databaseId: firebaseConfig.firestoreDatabaseId,
  storageBucket: firebaseConfig.storageBucket,
};

let lastFailedOperation: (() => Promise<unknown>) | null = null;
const statusListeners = new Set<(status: DatabaseStatusInfo) => void>();

function updateDbStatus(patch: Partial<DatabaseStatusInfo>) {
  dbStatus = { ...dbStatus, ...patch };
  statusListeners.forEach((cb) => cb(dbStatus));
}

export function getDbStatusSnapshot(): DatabaseStatusInfo {
  return dbStatus;
}

export function subscribeDbStatus(cb: (status: DatabaseStatusInfo) => void): () => void {
  statusListeners.add(cb);
  cb(dbStatus);
  return () => {
    statusListeners.delete(cb);
  };
}

export async function refreshFirebaseConnection(): Promise<boolean> {
  updateDbStatus({ connectionState: 'connecting' });
  const res = await testConnection();
  if (res.ok) {
    updateDbStatus({
      connectionState: 'connected',
      lastSyncedAtMs: Date.now(),
      lastSaveError: null,
    });
    return true;
  }
  updateDbStatus({
    connectionState: res.offline ? 'offline' : 'error',
    lastSaveError: res.error || 'Unable to verify Firebase connection.',
  });
  return false;
}

export async function retryLastFailedOperation(): Promise<boolean> {
  if (!lastFailedOperation) return false;
  await lastFailedOperation();
  return true;
}

async function runTrackedWrite<T>(label: string, fn: () => Promise<T>): Promise<T> {
  try {
    const result = await fn();
    lastFailedOperation = null;
    updateDbStatus({
      connectionState: 'connected',
      lastSavedAtMs: Date.now(),
      lastSyncedAtMs: Date.now(),
      lastSaveError: null,
      lastActionLabel: label,
      pendingRetryLabel: null,
    });
    return result;
  } catch (err) {
    const msg = isOfflineError(err)
      ? 'Not Saved — Connection Error (Offline). Check your internet connection and retry.'
      : isPermissionDeniedError(err)
      ? 'Not Saved — Missing Firebase Admin Permissions. Verify your signed-in admin account.'
      : err instanceof Error
      ? err.message
      : 'Not Saved — Connection Error.';

    lastFailedOperation = () => runTrackedWrite(label, fn);
    updateDbStatus({
      connectionState: isOfflineError(err) ? 'offline' : 'error',
      lastSaveError: msg,
      lastActionLabel: label,
      pendingRetryLabel: label,
    });
    throw new Error(msg);
  }
}

// ------------------------------------------------------------------
// Helpers & Timestamp Sanitizers
// ------------------------------------------------------------------
function genId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

function toMillis(val: unknown): number | undefined {
  if (!val) return undefined;
  if (typeof val === 'number') return val;
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof (val as { toMillis?: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  return undefined;
}

function clampStr(val: unknown, max: number): string {
  return String(val ?? '').trim().slice(0, max);
}

function normalizeUrlValue(val: unknown, max: number): string {
  const s = String(val ?? '').trim();
  return s.length > max ? s.slice(0, max) : s;
}

function toValidId(raw: string, prefix: string): string {
  const clean = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return clean || genId(prefix);
}

export function buildSettingsDocPayload(input: Partial<RestaurantSettings>) {
  const merged = {
    ...EMPTY_RESTAURANT_SETTINGS,
    ...DEFAULT_DESIGN_SETTINGS,
    ...input,
  };
  return {
    name: clampStr(merged.name, BLUEPRINT_LIMITS.RESTAURANT_NAME_MAX),
    tagline: clampStr(merged.tagline, BLUEPRINT_LIMITS.TAGLINE_MAX),
    description: clampStr(merged.description, BLUEPRINT_LIMITS.RESTAURANT_DESC_MAX),
    logoUrl: normalizeUrlValue(merged.logoUrl, BLUEPRINT_LIMITS.IMAGE_DATA_MAX),
    coverUrl: normalizeUrlValue(merged.coverUrl, BLUEPRINT_LIMITS.IMAGE_DATA_MAX),
    phone: clampStr(merged.phone, BLUEPRINT_LIMITS.PHONE_MAX),
    whatsapp: clampStr(merged.whatsapp, BLUEPRINT_LIMITS.PHONE_MAX),
    deliveryUrl: clampStr(merged.deliveryUrl, BLUEPRINT_LIMITS.URL_MAX),
    address: clampStr(merged.address, BLUEPRINT_LIMITS.ADDRESS_MAX),
    mapsUrl: clampStr(merged.mapsUrl, BLUEPRINT_LIMITS.URL_MAX),
    openingHours: clampStr(merged.openingHours, BLUEPRINT_LIMITS.HOURS_MAX),
    closingHours: clampStr(merged.closingHours, BLUEPRINT_LIMITS.CLOSING_MAX),
    currencySymbol: clampStr(merged.currencySymbol, BLUEPRINT_LIMITS.CURRENCY_MAX) || 'Rs.',
    defaultTheme: merged.defaultTheme === 'light' ? 'light' : 'dark',
    allowThemeToggle: merged.allowThemeToggle !== false,
    showBestsellersSection: merged.showBestsellersSection !== false,
    showRecommendedSection: merged.showRecommendedSection !== false,
    showSpecialOffersSection: merged.showSpecialOffersSection !== false,
    specialOfferTitle: clampStr(merged.specialOfferTitle, BLUEPRINT_LIMITS.SPECIAL_TITLE_MAX),
    specialOfferDescription: clampStr(
      merged.specialOfferDescription,
      BLUEPRINT_LIMITS.SPECIAL_DESC_MAX
    ),
    footerText: clampStr(merged.footerText, BLUEPRINT_LIMITS.FOOTER_MAX),
    instagramUrl: clampStr(merged.instagramUrl, BLUEPRINT_LIMITS.SOCIAL_URL_MAX),
    facebookUrl: clampStr(merged.facebookUrl, BLUEPRINT_LIMITS.SOCIAL_URL_MAX),
    tiktokUrl: clampStr(merged.tiktokUrl, BLUEPRINT_LIMITS.SOCIAL_URL_MAX),
    websiteUrl: clampStr(merged.websiteUrl, BLUEPRINT_LIMITS.SOCIAL_URL_MAX),
    accentColor: clampStr(merged.accentColor || DEFAULT_DESIGN_SETTINGS.accentColor, 24),
    backgroundColor: clampStr(
      merged.backgroundColor || DEFAULT_DESIGN_SETTINGS.backgroundColor,
      24
    ),
    surfaceColor: clampStr(merged.surfaceColor || DEFAULT_DESIGN_SETTINGS.surfaceColor, 24),
    textColor: clampStr(merged.textColor || DEFAULT_DESIGN_SETTINGS.textColor, 24),
    cardRadius:
      merged.cardRadius === 'subtle' || merged.cardRadius === 'rounded'
        ? merged.cardRadius
        : 'sharp',
    headingFont:
      merged.headingFont === 'classic' || merged.headingFont === 'modern'
        ? merged.headingFont
        : 'editorial',
    showGrainTexture: merged.showGrainTexture !== false,
    updatedAt: serverTimestamp(),
  };
}

function mapSettingsDoc(data: Record<string, unknown> | undefined): RestaurantSettings | null {
  if (!data) return null;
  return {
    ...EMPTY_RESTAURANT_SETTINGS,
    ...DEFAULT_DESIGN_SETTINGS,
    name: String(data.name || ''),
    tagline: String(data.tagline || ''),
    description: String(data.description || ''),
    logoUrl: String(data.logoUrl || ''),
    coverUrl: String(data.coverUrl || ''),
    phone: String(data.phone || ''),
    whatsapp: String(data.whatsapp || ''),
    deliveryUrl: String(data.deliveryUrl || ''),
    address: String(data.address || ''),
    mapsUrl: String(data.mapsUrl || ''),
    openingHours: String(data.openingHours || ''),
    closingHours: String(data.closingHours || ''),
    currencySymbol: String(data.currencySymbol || 'Rs.'),
    defaultTheme: data.defaultTheme === 'light' ? 'light' : 'dark',
    allowThemeToggle: data.allowThemeToggle !== false,
    showBestsellersSection: data.showBestsellersSection !== false,
    showRecommendedSection: data.showRecommendedSection !== false,
    showSpecialOffersSection: data.showSpecialOffersSection !== false,
    specialOfferTitle: String(data.specialOfferTitle || ''),
    specialOfferDescription: String(data.specialOfferDescription || ''),
    footerText: String(data.footerText || ''),
    instagramUrl: String(data.instagramUrl || ''),
    facebookUrl: String(data.facebookUrl || ''),
    tiktokUrl: String(data.tiktokUrl || ''),
    websiteUrl: String(data.websiteUrl || ''),
    accentColor: String(data.accentColor || DEFAULT_DESIGN_SETTINGS.accentColor),
    backgroundColor: String(data.backgroundColor || DEFAULT_DESIGN_SETTINGS.backgroundColor),
    surfaceColor: String(data.surfaceColor || DEFAULT_DESIGN_SETTINGS.surfaceColor),
    textColor: String(data.textColor || DEFAULT_DESIGN_SETTINGS.textColor),
    cardRadius:
      data.cardRadius === 'subtle' || data.cardRadius === 'rounded'
        ? data.cardRadius
        : 'sharp',
    headingFont:
      data.headingFont === 'classic' || data.headingFont === 'modern'
        ? data.headingFont
        : 'editorial',
    showGrainTexture: data.showGrainTexture !== false,
  };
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

export function sanitizeHomepageConfig(input: Partial<HomepageConfig>): HomepageConfig {
  const rawCards = Array.isArray(input.cards) ? input.cards : [];
  if (rawCards.length > 12) {
    throw new Error('Homepage supports up to 12 navigation cards.');
  }

  const cards: HomepageCard[] = rawCards.map((c, idx) => {
    const title = clampStr(c.title, 80);
    const description = clampStr(c.description, 220);
    const imageUrl = normalizeUrlValue(c.imageUrl, BLUEPRINT_LIMITS.IMAGE_DATA_MAX);
    const destinationType = c.destinationType === 'internal' ? 'internal' : 'external';
    const rawInternal = clampStr(c.internalTarget || '/menu', 120);
    const internalTarget = rawInternal.startsWith('/') ? rawInternal : '/menu';
    const externalUrl = clampStr(c.externalUrl, 500);
    const openInNewTab = c.openInNewTab !== false;
    const buttonLabel = clampStr(c.buttonLabel, 40);
    const isEnabled = c.isEnabled !== false;
    const order = typeof c.order === 'number' ? c.order : idx;

    if (isEnabled && !title) {
      throw new Error(`Card ${idx + 1} requires a title while enabled.`);
    }
    if (isEnabled && destinationType === 'external' && !validateExternalUrl(externalUrl)) {
      throw new Error(
        `Card ${idx + 1} ("${title || 'Untitled'}") requires a valid external URL starting with https:// or http://.`
      );
    }

    return {
      id: toValidId(String(c.id || `card_${idx + 1}`), 'card').slice(0, 40),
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

  cards.sort((a, b) => a.order - b.order);
  cards.forEach((c, idx) => {
    c.order = idx;
  });

  return {
    heroTitle: clampStr(input.heroTitle, 160),
    heroImageUrl: normalizeUrlValue(input.heroImageUrl, BLUEPRINT_LIMITS.MEDIA_DATA_MAX),
    welcomeMessage: clampStr(input.welcomeMessage, 180),
    introText: clampStr(input.introText, 600),
    showIntro: input.showIntro !== false,
    cards,
  };
}

function buildHomepageDocPayload(hp: HomepageConfig) {
  const clean = sanitizeHomepageConfig(hp);
  return {
    heroTitle: clean.heroTitle || '',
    heroImageUrl: clean.heroImageUrl || '',
    welcomeMessage: clean.welcomeMessage,
    introText: clean.introText,
    showIntro: clean.showIntro,
    cards: clean.cards,
    updatedAt: serverTimestamp(),
  };
}

function mapHomepageDoc(data: Record<string, unknown> | undefined): HomepageConfig {
  if (!data) return DEFAULT_HOMEPAGE_CONFIG;
  const cards = Array.isArray(data.cards) ? (data.cards as HomepageCard[]) : DEFAULT_HOMEPAGE_CONFIG.cards;
  return {
    heroTitle: String(data.heroTitle || ''),
    heroImageUrl: String(data.heroImageUrl || ''),
    welcomeMessage: String(data.welcomeMessage || ''),
    introText: String(data.introText || ''),
    showIntro: data.showIntro !== false,
    cards: [...cards].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
  };
}

function mapPublishConfigDoc(data: Record<string, unknown> | undefined): PublishConfig {
  if (!data) {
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
    isPublished: Boolean(data.isPublished),
    version: Number(data.version || 0),
    hasUnpublishedChanges: Boolean(data.hasUnpublishedChanges),
    publishedAtMs: toMillis(data.publishedAt) ?? null,
    publishedBy: String(data.publishedBy || ''),
    lastEditedAtMs: toMillis(data.lastEditedAt) ?? Date.now(),
  };
}

function mapCategoryDoc(id: string, data: Record<string, unknown>): MenuCategory {
  return {
    id,
    name: String(data.name || ''),
    description: String(data.description || ''),
    imageUrl: String(data.imageUrl || ''),
    order: Number(data.order || 0),
    isActive: data.isActive !== false,
    isVisible: data.isVisible !== false,
    isSample: Boolean(data.isSample),
    createdAtMs: toMillis(data.createdAt),
    updatedAtMs: toMillis(data.updatedAt),
  };
}

function mapItemDoc(id: string, data: Record<string, unknown>): MenuItem {
  return {
    id,
    categoryId: String(data.categoryId || ''),
    name: String(data.name || ''),
    subtitle: String(data.subtitle || ''),
    description: String(data.description || ''),
    price: Math.max(0, Number(data.price || 0)),
    compareAtPrice: Math.max(0, Number(data.compareAtPrice || 0)),
    imageUrl: String(data.imageUrl || ''),
    labels: Array.isArray(data.labels) ? (data.labels as string[]) : [],
    dietary: Array.isArray(data.dietary) ? (data.dietary as string[]) : [],
    allergens: Array.isArray(data.allergens) ? (data.allergens as string[]) : [],
    variations: Array.isArray(data.variations) ? (data.variations as MenuItem['variations']) : [],
    addons: Array.isArray(data.addons) ? (data.addons as MenuItem['addons']) : [],
    isBestseller: Boolean(data.isBestseller),
    isPopular: Boolean(data.isPopular),
    isRecommended: Boolean(data.isRecommended),
    isSpecialOffer: Boolean(data.isSpecialOffer),
    isAvailable: data.isAvailable !== false,
    isVisible: data.isVisible !== false,
    isSample: Boolean(data.isSample),
    order: Number(data.order || 0),
    createdAtMs: toMillis(data.createdAt),
    updatedAtMs: toMillis(data.updatedAt),
  };
}

function mapMediaDoc(id: string, data: Record<string, unknown>): MediaAsset {
  return {
    id,
    name: String(data.name || ''),
    url: String(data.url || ''),
    storagePath: String(data.storagePath || ''),
    mimeType: String(data.mimeType || 'image/webp'),
    sizeBytes: Number(data.sizeBytes || 0),
    width: Number(data.width || 0),
    height: Number(data.height || 0),
    usage: (data.usage as MediaAsset['usage']) || 'general',
    uploadedBy: String(data.uploadedBy || ''),
    createdAtMs: toMillis(data.createdAt),
  };
}

function mapBackupDoc(id: string, data: Record<string, unknown>): MenuBackup {
  return {
    id,
    note: String(data.note || ''),
    createdByUid: String(data.createdByUid || ''),
    createdByEmail: String(data.createdByEmail || ''),
    categoryCount: Number(data.categoryCount || 0),
    itemCount: Number(data.itemCount || 0),
    snapshotJson: String(data.snapshotJson || '{}'),
    createdAtMs: toMillis(data.createdAt),
  };
}

async function markDraftDirtyInFirestore(): Promise<void> {
  const refDoc = doc(db, 'published', 'config');
  const snap = await getDoc(refDoc);
  if (!snap.exists()) {
    await setDoc(refDoc, {
      isPublished: false,
      version: 0,
      hasUnpublishedChanges: true,
      publishedAt: null,
      publishedBy: '',
      lastEditedAt: serverTimestamp(),
    });
  } else {
    await updateDoc(refDoc, {
      hasUnpublishedChanges: true,
      lastEditedAt: serverTimestamp(),
    });
  }
}

// Chunk batched Firestore operations safely under the 500-op transaction cap
type BatchOp =
  | { type: 'set'; path: string; id: string; data: Record<string, unknown> }
  | { type: 'update'; path: string; id: string; data: Record<string, unknown> }
  | { type: 'delete'; path: string; id: string };

async function commitBatchedOps(ops: BatchOp[]): Promise<void> {
  const CHUNK_SIZE = 400;
  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const chunk = ops.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const op of chunk) {
      const refDoc = doc(db, op.path, op.id);
      if (op.type === 'set') {
        batch.set(refDoc, op.data);
      } else if (op.type === 'update') {
        batch.update(refDoc, op.data);
      } else {
        batch.delete(refDoc);
      }
    }
    await batch.commit();
  }
}

// ------------------------------------------------------------------
// Admin Authorization Verification & Owner Bootstrap
// ------------------------------------------------------------------
export async function verifyAuthorizedAdmin(user: User | null): Promise<{
  authorized: boolean;
  reason?: string;
  role?: 'owner' | 'admin';
}> {
  if (!user) return { authorized: false, reason: 'Not signed in.' };
  if (!user.emailVerified) {
    return {
      authorized: false,
      reason: 'Your email address must be verified before accessing the admin panel.',
    };
  }
  const emailLower = (user.email || '').toLowerCase();
  if (emailLower === OWNER_ADMIN_EMAIL.toLowerCase()) {
    // Ensure owner admin record exists in /admins/{uid}
    const adminRef = doc(db, 'admins', user.uid);
    try {
      const snap = await getDocFromServer(adminRef);
      if (!snap.exists()) {
        await setDoc(adminRef, {
          uid: user.uid,
          email: user.email || OWNER_ADMIN_EMAIL,
          displayName: clampStr(user.displayName || 'Restaurant Owner', 120),
          role: 'owner',
          createdAt: serverTimestamp(),
        });
      }
    } catch {
      // Non-fatal if already authorized via email rule
    }
    return { authorized: true, role: 'owner' };
  }

  try {
    const snap = await getDocFromServer(doc(db, 'admins', user.uid));
    if (snap.exists()) {
      const role = snap.data()?.role === 'owner' ? 'owner' : 'admin';
      return { authorized: true, role };
    }
    return {
      authorized: false,
      reason: `Signed-in account (${user.email || user.uid}) is not authorized in /admins. Sign in as ${OWNER_ADMIN_EMAIL} or ask the owner to grant admin access.`,
    };
  } catch (err) {
    if (isOfflineError(err)) {
      return {
        authorized: false,
        reason: 'Unable to reach Firebase to verify admin permissions (offline).',
      };
    }
    return {
      authorized: false,
      reason: `Signed-in account (${user.email || user.uid}) is not authorized as an administrator.`,
    };
  }
}

export async function listAdmins(): Promise<AdminUser[]> {
  try {
    const snap = await getDocs(collection(db, 'admins'));
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        uid: String(data.uid || d.id),
        email: String(data.email || ''),
        displayName: String(data.displayName || ''),
        role: data.role === 'owner' ? 'owner' : 'admin',
        createdAtMs: toMillis(data.createdAt),
      };
    });
  } catch (err) {
    if (isPermissionDeniedError(err)) handleFirestoreError(err, OperationType.LIST, 'admins');
    throw err;
  }
}

export async function addAuthorizedAdmin(payload: {
  uid: string;
  email: string;
  displayName: string;
  role: 'owner' | 'admin';
}): Promise<void> {
  const cleanUid = payload.uid.trim();
  if (!BLUEPRINT_LIMITS.ID_PATTERN.test(cleanUid) || cleanUid.length > 128) {
    throw new Error('Firebase User UID must contain only letters, numbers, hyphens, or underscores.');
  }
  await runTrackedWrite('Add Authorized Admin', async () => {
    try {
      await setDoc(doc(db, 'admins', cleanUid), {
        uid: cleanUid,
        email: clampStr(payload.email, 254),
        displayName: clampStr(payload.displayName || 'Admin User', 120),
        role: payload.role === 'owner' ? 'owner' : 'admin',
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        handleFirestoreError(err, OperationType.CREATE, `admins/${cleanUid}`);
      }
      throw err;
    }
  });
}

export async function removeAuthorizedAdmin(uid: string): Promise<void> {
  await runTrackedWrite('Remove Authorized Admin', async () => {
    try {
      await deleteDoc(doc(db, 'admins', uid));
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        handleFirestoreError(err, OperationType.DELETE, `admins/${uid}`);
      }
      throw err;
    }
  });
}

// ------------------------------------------------------------------
// Public Real-Time Subscriptions (Read-Only for Customers)
// ------------------------------------------------------------------
export interface PublicSiteData {
  settings: RestaurantSettings | null;
  config: PublishConfig | null;
  homepage: HomepageConfig;
  categories: MenuCategory[];
  items: MenuItem[];
}

export function subscribePublicSite(
  onData: (data: PublicSiteData, meta: { fromFirestore: boolean }) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const state: {
    settings: RestaurantSettings | null;
    config: PublishConfig | null;
    homepage: HomepageConfig;
    categories: MenuCategory[];
    items: MenuItem[];
    settingsLoaded: boolean;
    configLoaded: boolean;
    homepageLoaded: boolean;
    catsLoaded: boolean;
    itemsLoaded: boolean;
    settingsExists: boolean;
    configExists: boolean;
    homepageExists: boolean;
    checkedLegacyFallback: boolean;
    legacyFallback: PublicSiteData | null;
  } = {
    settings: null,
    config: null,
    homepage: DEFAULT_HOMEPAGE_CONFIG,
    categories: [],
    items: [],
    settingsLoaded: false,
    configLoaded: false,
    homepageLoaded: false,
    catsLoaded: false,
    itemsLoaded: false,
    settingsExists: false,
    configExists: false,
    homepageExists: false,
    checkedLegacyFallback: false,
    legacyFallback: null,
  };

  let cancelled = false;

  const maybeEmit = async () => {
    if (cancelled) return;
    if (
      !state.settingsLoaded ||
      !state.configLoaded ||
      !state.homepageLoaded ||
      !state.catsLoaded ||
      !state.itemsLoaded
    ) {
      return;
    }

    const firestoreHasAnyPublished =
      state.settingsExists || state.configExists || state.homepageExists || state.categories.length > 0;

    if (firestoreHasAnyPublished) {
      updateDbStatus({
        connectionState: 'connected',
        lastSyncedAtMs: Date.now(),
      });
      const isLive = state.config ? state.config.isPublished : true;
      onData(
        {
          settings: state.settings,
          config: state.config,
          homepage: state.homepage,
          categories: isLive ? state.categories : [],
          items: isLive ? state.items : [],
        },
        { fromFirestore: true }
      );
      return;
    }

    // Firestore has never been initialized yet — inspect read-only legacy export once if available
    if (!state.checkedLegacyFallback) {
      state.checkedLegacyFallback = true;
      try {
        const res = await fetch('/api/legacy-export', { cache: 'no-store' });
        if (res.ok) {
          const legacy = (await res.json()) as {
            hasData?: boolean;
            settings?: RestaurantSettings | null;
            publishConfig?: PublishConfig;
            homepage?: HomepageConfig;
            categories?: MenuCategory[];
            items?: MenuItem[];
          };
          if (legacy.hasData && legacy.settings) {
            state.legacyFallback = {
              settings: legacy.settings,
              config: legacy.publishConfig || null,
              homepage: legacy.homepage || DEFAULT_HOMEPAGE_CONFIG,
              categories: (legacy.categories || []).filter((c) => c.isActive && c.isVisible),
              items: (legacy.items || []).filter((i) => i.isVisible),
            };
          }
        }
      } catch {
        // Ignore if no legacy endpoint
      }
    }

    if (state.legacyFallback && !cancelled) {
      onData(state.legacyFallback, { fromFirestore: false });
      return;
    }

    onData(
      {
        settings: null,
        config: null,
        homepage: DEFAULT_HOMEPAGE_CONFIG,
        categories: [],
        items: [],
      },
      { fromFirestore: true }
    );
  };

  const handleListenerErr = (path: string) => (err: unknown) => {
    if (isOfflineError(err)) {
      updateDbStatus({
        connectionState: 'offline',
        lastSaveError: 'Offline — showing cached view if available.',
      });
      onError(new Error('Unable to connect to Firebase database. Please check your connection.'));
      return;
    }
    if (isPermissionDeniedError(err)) {
      handleFirestoreError(err, OperationType.GET, path);
    }
    onError(err instanceof Error ? err : new Error(String(err)));
  };

  const unsubs: Unsubscribe[] = [];

  unsubs.push(
    onSnapshot(
      doc(db, 'published', 'restaurant'),
      (snap) => {
        state.settingsExists = snap.exists();
        state.settings = snap.exists() ? mapSettingsDoc(snap.data()) : null;
        state.settingsLoaded = true;
        void maybeEmit();
      },
      handleListenerErr('published/restaurant')
    )
  );

  unsubs.push(
    onSnapshot(
      doc(db, 'published', 'homepage'),
      (snap) => {
        state.homepageExists = snap.exists();
        state.homepage = snap.exists() ? mapHomepageDoc(snap.data()) : DEFAULT_HOMEPAGE_CONFIG;
        state.homepageLoaded = true;
        void maybeEmit();
      },
      handleListenerErr('published/homepage')
    )
  );

  unsubs.push(
    onSnapshot(
      doc(db, 'published', 'config'),
      (snap) => {
        state.configExists = snap.exists();
        state.config = snap.exists() ? mapPublishConfigDoc(snap.data()) : null;
        state.configLoaded = true;
        void maybeEmit();
      },
      handleListenerErr('published/config')
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'published_categories'), where('isVisible', '==', true)),
      (snap) => {
        state.categories = snap.docs
          .map((d) => mapCategoryDoc(d.id, d.data()))
          .filter((c) => c.isActive && c.isVisible)
          .sort((a, b) => a.order - b.order);
        state.catsLoaded = true;
        void maybeEmit();
      },
      handleListenerErr('published_categories')
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'published_items'), where('isVisible', '==', true)),
      (snap) => {
        state.items = snap.docs
          .map((d) => mapItemDoc(d.id, d.data()))
          .filter((i) => i.isVisible)
          .sort((a, b) => a.order - b.order);
        state.itemsLoaded = true;
        void maybeEmit();
      },
      handleListenerErr('published_items')
    )
  );

  return () => {
    cancelled = true;
    unsubs.forEach((u) => u());
  };
}

// ------------------------------------------------------------------
// Non-Destructive One-Time Migration from Legacy SQLite
// ------------------------------------------------------------------
let migrationAttemptedThisSession = false;

export async function migrateLegacyDataToFirestoreIfFresh(options?: {
  forceManual?: boolean;
}): Promise<{ migrated: boolean; message: string }> {
  if (migrationAttemptedThisSession && !options?.forceManual) {
    return { migrated: false, message: 'Migration check already completed for this session.' };
  }
  migrationAttemptedThisSession = true;

  // NEVER overwrite existing Firestore data
  const [settingsSnap, configSnap, catsSnap] = await Promise.all([
    getDocFromServer(doc(db, 'settings', 'restaurant')),
    getDocFromServer(doc(db, 'published', 'config')),
    getDocs(collection(db, 'categories')),
  ]);

  if (settingsSnap.exists() || configSnap.exists() || !catsSnap.empty) {
    return {
      migrated: false,
      message: 'Firestore already contains saved restaurant data. Existing data was preserved.',
    };
  }

  let legacy: {
    hasData?: boolean;
    settings?: RestaurantSettings | null;
    homepage?: HomepageConfig;
    publishConfig?: PublishConfig;
    categories?: MenuCategory[];
    items?: MenuItem[];
  } | null = null;

  try {
    const res = await fetch('/api/legacy-export', { cache: 'no-store' });
    if (res.ok) {
      legacy = await res.json();
    }
  } catch {
    legacy = null;
  }

  const nowEmail = auth.currentUser?.email || 'admin';
  if (!legacy?.hasData) {
    // Initialize minimal baseline documents cleanly without inventing fake items if none exist
    await setDoc(doc(db, 'settings', 'restaurant'), buildSettingsDocPayload(EMPTY_RESTAURANT_SETTINGS));
    await setDoc(doc(db, 'settings', 'homepage'), buildHomepageDocPayload(DEFAULT_HOMEPAGE_CONFIG));
    await setDoc(doc(db, 'published', 'config'), {
      isPublished: false,
      version: 0,
      hasUnpublishedChanges: false,
      publishedAt: null,
      publishedBy: '',
      lastEditedAt: serverTimestamp(),
    });
    return { migrated: true, message: 'Initialized clean Firestore settings workspace.' };
  }

  const ops: BatchOp[] = [];
  const legacySettings = legacy.settings || EMPTY_RESTAURANT_SETTINGS;
  const legacyHomepage = legacy.homepage || DEFAULT_HOMEPAGE_CONFIG;
  const legacyCats = legacy.categories || [];
  const legacyItems = legacy.items || [];

  // Write draft settings & homepage
  await setDoc(doc(db, 'settings', 'restaurant'), buildSettingsDocPayload(legacySettings));
  await setDoc(doc(db, 'settings', 'homepage'), buildHomepageDocPayload(legacyHomepage));

  // Create draft categories first so /items parent existence check passes!
  const catOps: BatchOp[] = legacyCats.map((cat, idx) => ({
    type: 'set',
    path: 'categories',
    id: toValidId(cat.id, 'cat'),
    data: {
      id: toValidId(cat.id, 'cat'),
      name: clampStr(cat.name, 80) || 'Category',
      description: clampStr(cat.description, 300),
      imageUrl: normalizeUrlValue(cat.imageUrl, BLUEPRINT_LIMITS.IMAGE_DATA_MAX),
      order: typeof cat.order === 'number' ? cat.order : idx,
      isActive: cat.isActive !== false,
      isVisible: cat.isVisible !== false,
      isSample: Boolean(cat.isSample),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    },
  }));
  await commitBatchedOps(catOps);

  const validCatIds = new Set(catOps.map((c) => c.id));
  const itemOps: BatchOp[] = legacyItems
    .filter((i) => validCatIds.has(toValidId(i.categoryId, 'cat')))
    .map((item, idx) => {
      const id = toValidId(item.id, 'item');
      return {
        type: 'set',
        path: 'items',
        id,
        data: {
          id,
          categoryId: toValidId(item.categoryId, 'cat'),
          name: clampStr(item.name, 120) || 'Dish',
          subtitle: clampStr(item.subtitle, 160),
          description: clampStr(item.description, 800),
          price: Math.max(0, Number(item.price) || 0),
          compareAtPrice: Math.max(0, Number(item.compareAtPrice) || 0),
          imageUrl: normalizeUrlValue(item.imageUrl, BLUEPRINT_LIMITS.IMAGE_DATA_MAX),
          labels: Array.isArray(item.labels) ? item.labels.slice(0, 8) : [],
          dietary: Array.isArray(item.dietary) ? item.dietary.slice(0, 6) : [],
          allergens: Array.isArray(item.allergens) ? item.allergens.slice(0, 10) : [],
          variations: Array.isArray(item.variations) ? item.variations.slice(0, 12) : [],
          addons: Array.isArray(item.addons) ? item.addons.slice(0, 15) : [],
          isBestseller: Boolean(item.isBestseller),
          isPopular: Boolean(item.isPopular),
          isRecommended: Boolean(item.isRecommended),
          isSpecialOffer: Boolean(item.isSpecialOffer),
          isAvailable: item.isAvailable !== false,
          isVisible: item.isVisible !== false,
          isSample: Boolean(item.isSample),
          order: typeof item.order === 'number' ? item.order : idx,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      };
    });
  await commitBatchedOps(itemOps);

  // Also publish snapshot if legacy site was live
  const wasPublished = legacy.publishConfig?.isPublished !== false;
  if (wasPublished) {
    ops.push({
      type: 'set',
      path: 'published',
      id: 'restaurant',
      data: buildSettingsDocPayload(legacySettings),
    });
    ops.push({
      type: 'set',
      path: 'published',
      id: 'homepage',
      data: buildHomepageDocPayload(legacyHomepage),
    });
    for (const c of catOps) {
      if (c.type === 'set' && c.data.isActive && c.data.isVisible) {
        ops.push({ type: 'set', path: 'published_categories', id: c.id, data: c.data });
      }
    }
    for (const it of itemOps) {
      if (it.type === 'set' && it.data.isVisible) {
        ops.push({ type: 'set', path: 'published_items', id: it.id, data: it.data });
      }
    }
    ops.push({
      type: 'set',
      path: 'published',
      id: 'config',
      data: {
        isPublished: true,
        version: Math.max(1, Number(legacy.publishConfig?.version || 1)),
        hasUnpublishedChanges: false,
        publishedAt: serverTimestamp(),
        publishedBy: clampStr(nowEmail, 128),
        lastEditedAt: serverTimestamp(),
      },
    });
    await commitBatchedOps(ops);
  } else {
    await setDoc(doc(db, 'published', 'config'), {
      isPublished: false,
      version: 0,
      hasUnpublishedChanges: false,
      publishedAt: null,
      publishedBy: '',
      lastEditedAt: serverTimestamp(),
    });
  }

  return {
    migrated: true,
    message: `Imported "${legacySettings.name || 'Restaurant'}" (${legacyCats.length} categories, ${legacyItems.length} items) permanently into Firebase Firestore.`,
  };
}

// ------------------------------------------------------------------
// Admin Workspace Read & Stats
// ------------------------------------------------------------------
export interface AdminWorkspaceData {
  settings: RestaurantSettings;
  publishConfig: PublishConfig;
  homepage: HomepageConfig;
  categories: MenuCategory[];
  items: MenuItem[];
  media: MediaAsset[];
  backups: MenuBackup[];
  stats: AdminStats;
}

export async function fetchAdminWorkspaceFromFirestore(): Promise<AdminWorkspaceData> {
  try {
    await migrateLegacyDataToFirestoreIfFresh();

    const [
      settingsSnap,
      homepageSnap,
      configSnap,
      catsSnap,
      itemsSnap,
      mediaSnap,
      pubItemsSnap,
      backupsSnap,
    ] = await Promise.all([
      getDocFromServer(doc(db, 'settings', 'restaurant')).catch((e) => {
        if (isPermissionDeniedError(e))
          handleFirestoreError(e, OperationType.GET, 'settings/restaurant');
        throw e;
      }),
      getDocFromServer(doc(db, 'settings', 'homepage')).catch((e) => {
        if (isPermissionDeniedError(e))
          handleFirestoreError(e, OperationType.GET, 'settings/homepage');
        throw e;
      }),
      getDocFromServer(doc(db, 'published', 'config')).catch((e) => {
        if (isPermissionDeniedError(e))
          handleFirestoreError(e, OperationType.GET, 'published/config');
        throw e;
      }),
      getDocs(collection(db, 'categories')).catch((e) => {
        if (isPermissionDeniedError(e)) handleFirestoreError(e, OperationType.LIST, 'categories');
        throw e;
      }),
      getDocs(collection(db, 'items')).catch((e) => {
        if (isPermissionDeniedError(e)) handleFirestoreError(e, OperationType.LIST, 'items');
        throw e;
      }),
      getDocs(collection(db, 'media')).catch((e) => {
        if (isPermissionDeniedError(e)) handleFirestoreError(e, OperationType.LIST, 'media');
        throw e;
      }),
      getDocs(collection(db, 'published_items')).catch((e) => {
        if (isPermissionDeniedError(e))
          handleFirestoreError(e, OperationType.LIST, 'published_items');
        throw e;
      }),
      getDocs(collection(db, 'backups')).catch((e) => {
        if (isPermissionDeniedError(e)) handleFirestoreError(e, OperationType.LIST, 'backups');
        throw e;
      }),
    ]);

    const settings = settingsSnap.exists()
      ? mapSettingsDoc(settingsSnap.data()) || EMPTY_RESTAURANT_SETTINGS
      : EMPTY_RESTAURANT_SETTINGS;
    const homepage = homepageSnap.exists()
      ? mapHomepageDoc(homepageSnap.data())
      : DEFAULT_HOMEPAGE_CONFIG;
    const publishConfig = mapPublishConfigDoc(
      configSnap.exists() ? configSnap.data() : undefined
    );

    const categories = catsSnap.docs
      .map((d) => mapCategoryDoc(d.id, d.data()))
      .sort((a, b) => a.order - b.order);
    const items = itemsSnap.docs
      .map((d) => mapItemDoc(d.id, d.data()))
      .sort((a, b) => a.order - b.order);
    const media = mediaSnap.docs
      .map((d) => mapMediaDoc(d.id, d.data()))
      .sort((a, b) => (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0));
    const backups = backupsSnap.docs
      .map((d) => mapBackupDoc(d.id, d.data()))
      .sort((a, b) => (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0));

    const publishedItemsCount = publishConfig.isPublished
      ? pubItemsSnap.docs.filter((d) => d.data().isVisible !== false).length
      : 0;

    updateDbStatus({
      connectionState: 'connected',
      lastSyncedAtMs: Date.now(),
      lastSaveError: null,
    });

    return {
      settings,
      publishConfig,
      homepage,
      categories,
      items,
      media,
      backups,
      stats: {
        totalCategories: categories.length,
        totalItems: items.length,
        availableItems: items.filter((i) => i.isAvailable).length,
        unavailableItems: items.filter((i) => !i.isAvailable).length,
        sampleItems: items.filter((i) => Boolean(i.isSample)).length,
        publishedItems: publishedItemsCount,
        hasDraftChanges: publishConfig.hasUnpublishedChanges,
      },
    };
  } catch (err) {
    updateDbStatus({
      connectionState: isOfflineError(err) ? 'offline' : 'error',
      lastSaveError: err instanceof Error ? err.message : 'Unable to sync from Firebase.',
    });
    throw err;
  }
}

// ------------------------------------------------------------------
// Draft Settings & Homepage Saves
// ------------------------------------------------------------------
export async function saveSettingsToFirestore(
  settings: RestaurantSettings
): Promise<RestaurantSettings> {
  return runTrackedWrite('Save Restaurant Settings', async () => {
    const payload = buildSettingsDocPayload(settings);
    try {
      await setDoc(doc(db, 'settings', 'restaurant'), payload);
      await markDraftDirtyInFirestore();
      return {
        ...EMPTY_RESTAURANT_SETTINGS,
        ...DEFAULT_DESIGN_SETTINGS,
        ...settings,
        accentColor: payload.accentColor,
        backgroundColor: payload.backgroundColor,
        surfaceColor: payload.surfaceColor,
        textColor: payload.textColor,
        cardRadius: payload.cardRadius as RestaurantSettings['cardRadius'],
        headingFont: payload.headingFont as RestaurantSettings['headingFont'],
        showGrainTexture: payload.showGrainTexture,
      };
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        handleFirestoreError(err, OperationType.WRITE, 'settings/restaurant');
      }
      throw err;
    }
  });
}

export async function saveHomepageToFirestore(homepage: HomepageConfig): Promise<HomepageConfig> {
  const clean = sanitizeHomepageConfig(homepage);
  return runTrackedWrite('Save Homepage Configuration', async () => {
    const payload = buildHomepageDocPayload(clean);
    try {
      await setDoc(doc(db, 'settings', 'homepage'), payload);
      await markDraftDirtyInFirestore();
      return clean;
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        handleFirestoreError(err, OperationType.WRITE, 'settings/homepage');
      }
      throw err;
    }
  });
}

// ------------------------------------------------------------------
// Categories CRUD
// ------------------------------------------------------------------
export async function createCategoryInFirestore(payload: {
  name: string;
  description?: string;
  imageUrl?: string;
  order?: number;
  isActive?: boolean;
  isVisible?: boolean;
}): Promise<{ id: string }> {
  const name = clampStr(payload.name, BLUEPRINT_LIMITS.CATEGORY_NAME_MAX);
  if (!name) throw new Error('Category name is required.');
  const id = genId('cat');

  return runTrackedWrite(`Create Category "${name}"`, async () => {
    try {
      const existingCats = await getDocs(collection(db, 'categories'));
      const order = typeof payload.order === 'number' ? payload.order : existingCats.size;
      await setDoc(doc(db, 'categories', id), {
        id,
        name,
        description: clampStr(payload.description, BLUEPRINT_LIMITS.CATEGORY_DESC_MAX),
        imageUrl: normalizeUrlValue(payload.imageUrl, BLUEPRINT_LIMITS.IMAGE_DATA_MAX),
        order: Math.max(0, order),
        isActive: payload.isActive !== false,
        isVisible: payload.isVisible !== false,
        isSample: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await markDraftDirtyInFirestore();
      return { id };
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        handleFirestoreError(err, OperationType.CREATE, `categories/${id}`);
      }
      throw err;
    }
  });
}

export async function updateCategoryInFirestore(
  id: string,
  patch: Partial<MenuCategory>
): Promise<void> {
  return runTrackedWrite('Update Category', async () => {
    const refDoc = doc(db, 'categories', id);
    try {
      const snap = await getDocFromServer(refDoc);
      if (!snap.exists()) throw new Error('Category not found.');
      const cur = snap.data();
      const nextName =
        patch.name !== undefined
          ? clampStr(patch.name, BLUEPRINT_LIMITS.CATEGORY_NAME_MAX)
          : String(cur.name || '');
      if (!nextName) throw new Error('Category name cannot be empty.');

      await setDoc(refDoc, {
        id,
        name: nextName,
        description:
          patch.description !== undefined
            ? clampStr(patch.description, BLUEPRINT_LIMITS.CATEGORY_DESC_MAX)
            : String(cur.description || ''),
        imageUrl:
          patch.imageUrl !== undefined
            ? normalizeUrlValue(patch.imageUrl, BLUEPRINT_LIMITS.IMAGE_DATA_MAX)
            : String(cur.imageUrl || ''),
        order:
          patch.order !== undefined ? Math.max(0, Number(patch.order)) : Number(cur.order || 0),
        isActive: patch.isActive !== undefined ? Boolean(patch.isActive) : cur.isActive !== false,
        isVisible:
          patch.isVisible !== undefined ? Boolean(patch.isVisible) : cur.isVisible !== false,
        isSample: patch.isSample !== undefined ? Boolean(patch.isSample) : false,
        createdAt: cur.createdAt,
        updatedAt: serverTimestamp(),
      });
      await markDraftDirtyInFirestore();
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        handleFirestoreError(err, OperationType.UPDATE, `categories/${id}`);
      }
      throw err;
    }
  });
}

export async function reorderCategoriesInFirestore(orderedIds: string[]): Promise<void> {
  return runTrackedWrite('Reorder Categories', async () => {
    try {
      const ops: BatchOp[] = orderedIds.map((id, idx) => ({
        type: 'update',
        path: 'categories',
        id,
        data: { order: idx, updatedAt: serverTimestamp() },
      }));
      await commitBatchedOps(ops);
      await markDraftDirtyInFirestore();
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        handleFirestoreError(err, OperationType.UPDATE, 'categories');
      }
      throw err;
    }
  });
}

export async function deleteCategoryInFirestore(id: string): Promise<void> {
  return runTrackedWrite('Delete Category', async () => {
    try {
      const itemsSnap = await getDocs(
        query(collection(db, 'items'), where('categoryId', '==', id))
      );
      if (itemsSnap.size > 0) {
        await createMenuBackup(`Before deleting category (${itemsSnap.size} items)`).catch(
          () => undefined
        );
      }
      const ops: BatchOp[] = itemsSnap.docs.map((d) => ({
        type: 'delete',
        path: 'items',
        id: d.id,
      }));
      ops.push({ type: 'delete', path: 'categories', id });
      await commitBatchedOps(ops);
      await markDraftDirtyInFirestore();
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        handleFirestoreError(err, OperationType.DELETE, `categories/${id}`);
      }
      throw err;
    }
  });
}

// ------------------------------------------------------------------
// Menu Items CRUD
// ------------------------------------------------------------------
async function clearUntouchedSamplesInternal(): Promise<void> {
  const [catsSnap, itemsSnap] = await Promise.all([
    getDocs(collection(db, 'categories')),
    getDocs(collection(db, 'items')),
  ]);

  const sampleItems = itemsSnap.docs.filter((d) => Boolean(d.data().isSample));
  const remainingCatIds = new Set(
    itemsSnap.docs
      .filter((d) => !d.data().isSample)
      .map((d) => String(d.data().categoryId || ''))
  );
  const sampleCatsToDelete = catsSnap.docs.filter(
    (d) => Boolean(d.data().isSample) && !remainingCatIds.has(d.id)
  );

  const ops: BatchOp[] = [
    ...sampleItems.map((d) => ({ type: 'delete' as const, path: 'items', id: d.id })),
    ...sampleCatsToDelete.map((d) => ({ type: 'delete' as const, path: 'categories', id: d.id })),
  ];
  if (ops.length > 0) {
    await commitBatchedOps(ops);
  }
}

export async function clearSampleMenuDataInFirestore(): Promise<void> {
  return runTrackedWrite('Clear Sample Menu Data', async () => {
    try {
      await clearUntouchedSamplesInternal();
      await markDraftDirtyInFirestore();
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        handleFirestoreError(err, OperationType.DELETE, 'items');
      }
      throw err;
    }
  });
}

export async function createMenuItemInFirestore(
  payload: Omit<MenuItem, 'id' | 'createdAtMs' | 'updatedAtMs'> & { autoClearSamples?: boolean }
): Promise<{ id: string }> {
  const name = clampStr(payload.name, BLUEPRINT_LIMITS.ITEM_NAME_MAX);
  const categoryId = clampStr(payload.categoryId, BLUEPRINT_LIMITS.ID_MAX);
  if (!name || !categoryId) throw new Error('Dish name and category are required.');

  const id = genId('item');
  return runTrackedWrite(`Create Dish "${name}"`, async () => {
    try {
      if (payload.autoClearSamples !== false) {
        await clearUntouchedSamplesInternal();
      }
      const existingItems = await getDocs(collection(db, 'items'));
      const order = typeof payload.order === 'number' ? payload.order : existingItems.size;

      await setDoc(doc(db, 'items', id), {
        id,
        categoryId,
        name,
        subtitle: clampStr(payload.subtitle, BLUEPRINT_LIMITS.ITEM_SUBTITLE_MAX),
        description: clampStr(payload.description, BLUEPRINT_LIMITS.ITEM_DESC_MAX),
        price: Math.max(0, Number(payload.price) || 0),
        compareAtPrice: Math.max(0, Number(payload.compareAtPrice) || 0),
        imageUrl: normalizeUrlValue(payload.imageUrl, BLUEPRINT_LIMITS.IMAGE_DATA_MAX),
        labels: Array.isArray(payload.labels)
          ? payload.labels.slice(0, BLUEPRINT_LIMITS.LABELS_MAX)
          : [],
        dietary: Array.isArray(payload.dietary)
          ? payload.dietary.slice(0, BLUEPRINT_LIMITS.DIETARY_MAX)
          : [],
        allergens: Array.isArray(payload.allergens)
          ? payload.allergens.slice(0, BLUEPRINT_LIMITS.ALLERGENS_MAX)
          : [],
        variations: Array.isArray(payload.variations)
          ? payload.variations.slice(0, BLUEPRINT_LIMITS.VARIATIONS_MAX)
          : [],
        addons: Array.isArray(payload.addons)
          ? payload.addons.slice(0, BLUEPRINT_LIMITS.ADDONS_MAX)
          : [],
        isBestseller: Boolean(payload.isBestseller),
        isPopular: Boolean(payload.isPopular),
        isRecommended: Boolean(payload.isRecommended),
        isSpecialOffer: Boolean(payload.isSpecialOffer),
        isAvailable: payload.isAvailable !== false,
        isVisible: payload.isVisible !== false,
        isSample: false,
        order: Math.max(0, order),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await markDraftDirtyInFirestore();
      return { id };
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        handleFirestoreError(err, OperationType.CREATE, `items/${id}`);
      }
      throw err;
    }
  });
}

export async function updateMenuItemInFirestore(
  id: string,
  patch: Partial<MenuItem> & { keepSample?: boolean }
): Promise<void> {
  return runTrackedWrite('Update Menu Item', async () => {
    const refDoc = doc(db, 'items', id);
    try {
      const snap = await getDocFromServer(refDoc);
      if (!snap.exists()) throw new Error('Menu item not found.');
      const cur = snap.data();

      const nextName =
        patch.name !== undefined
          ? clampStr(patch.name, BLUEPRINT_LIMITS.ITEM_NAME_MAX)
          : String(cur.name || '');
      if (!nextName) throw new Error('Item name cannot be empty.');

      const nextCategoryId =
        patch.categoryId !== undefined ? String(patch.categoryId) : String(cur.categoryId);
      const isSample = patch.keepSample === true ? Boolean(cur.isSample) : false;

      await setDoc(refDoc, {
        id,
        categoryId: nextCategoryId,
        name: nextName,
        subtitle:
          patch.subtitle !== undefined
            ? clampStr(patch.subtitle, BLUEPRINT_LIMITS.ITEM_SUBTITLE_MAX)
            : String(cur.subtitle || ''),
        description:
          patch.description !== undefined
            ? clampStr(patch.description, BLUEPRINT_LIMITS.ITEM_DESC_MAX)
            : String(cur.description || ''),
        price:
          patch.price !== undefined
            ? Math.max(0, Number(patch.price) || 0)
            : Math.max(0, Number(cur.price || 0)),
        compareAtPrice:
          patch.compareAtPrice !== undefined
            ? Math.max(0, Number(patch.compareAtPrice) || 0)
            : Math.max(0, Number(cur.compareAtPrice || 0)),
        imageUrl:
          patch.imageUrl !== undefined
            ? normalizeUrlValue(patch.imageUrl, BLUEPRINT_LIMITS.IMAGE_DATA_MAX)
            : String(cur.imageUrl || ''),
        labels:
          patch.labels !== undefined
            ? patch.labels.slice(0, BLUEPRINT_LIMITS.LABELS_MAX)
            : Array.isArray(cur.labels)
            ? cur.labels
            : [],
        dietary:
          patch.dietary !== undefined
            ? patch.dietary.slice(0, BLUEPRINT_LIMITS.DIETARY_MAX)
            : Array.isArray(cur.dietary)
            ? cur.dietary
            : [],
        allergens:
          patch.allergens !== undefined
            ? patch.allergens.slice(0, BLUEPRINT_LIMITS.ALLERGENS_MAX)
            : Array.isArray(cur.allergens)
            ? cur.allergens
            : [],
        variations:
          patch.variations !== undefined
            ? patch.variations.slice(0, BLUEPRINT_LIMITS.VARIATIONS_MAX)
            : Array.isArray(cur.variations)
            ? cur.variations
            : [],
        addons:
          patch.addons !== undefined
            ? patch.addons.slice(0, BLUEPRINT_LIMITS.ADDONS_MAX)
            : Array.isArray(cur.addons)
            ? cur.addons
            : [],
        isBestseller:
          patch.isBestseller !== undefined ? Boolean(patch.isBestseller) : Boolean(cur.isBestseller),
        isPopular:
          patch.isPopular !== undefined ? Boolean(patch.isPopular) : Boolean(cur.isPopular),
        isRecommended:
          patch.isRecommended !== undefined
            ? Boolean(patch.isRecommended)
            : Boolean(cur.isRecommended),
        isSpecialOffer:
          patch.isSpecialOffer !== undefined
            ? Boolean(patch.isSpecialOffer)
            : Boolean(cur.isSpecialOffer),
        isAvailable:
          patch.isAvailable !== undefined ? Boolean(patch.isAvailable) : cur.isAvailable !== false,
        isVisible:
          patch.isVisible !== undefined ? Boolean(patch.isVisible) : cur.isVisible !== false,
        isSample,
        order:
          patch.order !== undefined ? Math.max(0, Number(patch.order)) : Number(cur.order || 0),
        createdAt: cur.createdAt,
        updatedAt: serverTimestamp(),
      });

      if (!isSample) {
        await updateDoc(doc(db, 'categories', nextCategoryId), {
          isSample: false,
          updatedAt: serverTimestamp(),
        }).catch(() => undefined);
      }
      await markDraftDirtyInFirestore();
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        handleFirestoreError(err, OperationType.UPDATE, `items/${id}`);
      }
      throw err;
    }
  });
}

export async function deleteMenuItemInFirestore(id: string): Promise<void> {
  return runTrackedWrite('Delete Menu Item', async () => {
    try {
      await deleteDoc(doc(db, 'items', id));
      await markDraftDirtyInFirestore();
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        handleFirestoreError(err, OperationType.DELETE, `items/${id}`);
      }
      throw err;
    }
  });
}

export async function reorderItemsInFirestore(orderedIds: string[]): Promise<void> {
  return runTrackedWrite('Reorder Menu Items', async () => {
    try {
      const ops: BatchOp[] = orderedIds.map((id, idx) => ({
        type: 'update',
        path: 'items',
        id,
        data: { order: idx, updatedAt: serverTimestamp() },
      }));
      await commitBatchedOps(ops);
      await markDraftDirtyInFirestore();
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        handleFirestoreError(err, OperationType.UPDATE, 'items');
      }
      throw err;
    }
  });
}

export async function bulkUpdateItemsInFirestore(
  updates: { id: string; patch: Partial<MenuItem> }[]
): Promise<{ ok: boolean; count: number }> {
  return runTrackedWrite(`Bulk Update ${updates.length} Items`, async () => {
    try {
      const ops: BatchOp[] = updates.map((u) => {
        const cleanPatch: Record<string, unknown> = { updatedAt: serverTimestamp() };
        if (typeof u.patch.price === 'number') {
          cleanPatch.price = Math.max(0, u.patch.price);
        }
        if (typeof u.patch.isAvailable === 'boolean') {
          cleanPatch.isAvailable = u.patch.isAvailable;
        }
        if (typeof u.patch.isVisible === 'boolean') {
          cleanPatch.isVisible = u.patch.isVisible;
        }
        if (typeof u.patch.categoryId === 'string' && u.patch.categoryId) {
          cleanPatch.categoryId = u.patch.categoryId;
        }
        return { type: 'update', path: 'items', id: u.id, data: cleanPatch };
      });
      await commitBatchedOps(ops);
      await markDraftDirtyInFirestore();
      return { ok: true, count: updates.length };
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        handleFirestoreError(err, OperationType.UPDATE, 'items');
      }
      throw err;
    }
  });
}

export async function bulkDeleteItemsInFirestore(
  ids: string[]
): Promise<{ ok: boolean; count: number }> {
  return runTrackedWrite(`Bulk Delete ${ids.length} Items`, async () => {
    try {
      const allItemsSnap = await getDocs(collection(db, 'items'));
      if (ids.length >= allItemsSnap.size && allItemsSnap.size > 1) {
        await createMenuBackup(`Safety backup before deleting ${ids.length} items`).catch(
          () => undefined
        );
      }
      const ops: BatchOp[] = ids.map((id) => ({
        type: 'delete',
        path: 'items',
        id,
      }));
      await commitBatchedOps(ops);
      await markDraftDirtyInFirestore();
      return { ok: true, count: ids.length };
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        handleFirestoreError(err, OperationType.DELETE, 'items');
      }
      throw err;
    }
  });
}

export async function commitSpreadsheetImportToFirestore(payload: {
  rows: ParsedSpreadsheetRow[];
  duplicateStrategy: 'skip' | 'update';
  clearSamples: boolean;
}): Promise<{
  createdCategories: number;
  createdItems: number;
  updatedItems: number;
  skippedDuplicates: number;
}> {
  const validRows = payload.rows.filter((r) => !r.error && r.name && !r.isDuplicateInFile);
  if (validRows.length === 0) {
    throw new Error('No valid rows available to import.');
  }

  return runTrackedWrite(`Import ${validRows.length} Menu Items`, async () => {
    try {
      if (payload.clearSamples) {
        await clearUntouchedSamplesInternal();
      }

      const [catsSnap, itemsSnap] = await Promise.all([
        getDocs(collection(db, 'categories')),
        getDocs(collection(db, 'items')),
      ]);

      const catByName = new Map<string, string>();
      catsSnap.docs.forEach((d) => {
        catByName.set(String(d.data().name || '').toLowerCase().trim(), d.id);
      });

      let nextCatOrder = catsSnap.size;
      let createdCategories = 0;
      const newCatOps: BatchOp[] = [];

      for (const r of validRows) {
        const catName = clampStr(r.categoryName || 'General', 80) || 'General';
        const catKey = catName.toLowerCase();
        if (!catByName.has(catKey)) {
          const catId = genId('cat');
          newCatOps.push({
            type: 'set',
            path: 'categories',
            id: catId,
            data: {
              id: catId,
              name: catName,
              description: '',
              imageUrl: '',
              order: nextCatOrder++,
              isActive: true,
              isVisible: true,
              isSample: false,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            },
          });
          catByName.set(catKey, catId);
          createdCategories++;
        }
      }

      // Commit new categories FIRST so every item passes parent category existence rule
      if (newCatOps.length > 0) {
        await commitBatchedOps(newCatOps);
      }

      const existingItemsMap = new Map<string, { id: string; data: Record<string, unknown> }>();
      itemsSnap.docs.forEach((d) => {
        const data = d.data();
        const key = `${String(data.categoryId)}::${String(data.name || '').toLowerCase().trim()}`;
        existingItemsMap.set(key, { id: d.id, data });
      });

      let nextItemOrder = itemsSnap.size;
      let createdItems = 0;
      let updatedItems = 0;
      let skippedDuplicates = 0;
      const itemOps: BatchOp[] = [];

      for (const r of validRows) {
        const catKey = (r.categoryName || 'General').toLowerCase().trim();
        const catId = catByName.get(catKey)!;
        const itemKey = `${catId}::${r.name.toLowerCase().trim()}`;
        const existing = existingItemsMap.get(itemKey);

        if (existing) {
          if (payload.duplicateStrategy === 'update') {
            itemOps.push({
              type: 'update',
              path: 'items',
              id: existing.id,
              data: {
                subtitle: clampStr(r.subtitle, 160),
                description: clampStr(r.description, 800),
                price: Math.max(0, Number(r.price) || 0),
                compareAtPrice: Math.max(0, Number(r.compareAtPrice) || 0),
                labels: r.labels.slice(0, BLUEPRINT_LIMITS.LABELS_MAX),
                dietary: r.dietary.slice(0, BLUEPRINT_LIMITS.DIETARY_MAX),
                allergens: r.allergens.slice(0, BLUEPRINT_LIMITS.ALLERGENS_MAX),
                variations: r.variations.slice(0, BLUEPRINT_LIMITS.VARIATIONS_MAX),
                addons: r.addons.slice(0, BLUEPRINT_LIMITS.ADDONS_MAX),
                isBestseller: Boolean(r.isBestseller),
                isPopular: Boolean(r.isPopular),
                isRecommended: Boolean(r.isRecommended),
                isSpecialOffer: Boolean(r.isSpecialOffer),
                isAvailable: Boolean(r.isAvailable),
                isVisible: Boolean(r.isVisible),
                isSample: false,
                updatedAt: serverTimestamp(),
              },
            });
            updatedItems++;
          } else {
            skippedDuplicates++;
          }
          continue;
        }

        const itemId = genId('item');
        itemOps.push({
          type: 'set',
          path: 'items',
          id: itemId,
          data: {
            id: itemId,
            categoryId: catId,
            name: clampStr(r.name, 120),
            subtitle: clampStr(r.subtitle, 160),
            description: clampStr(r.description, 800),
            price: Math.max(0, Number(r.price) || 0),
            compareAtPrice: Math.max(0, Number(r.compareAtPrice) || 0),
            imageUrl: '',
            labels: r.labels.slice(0, BLUEPRINT_LIMITS.LABELS_MAX),
            dietary: r.dietary.slice(0, BLUEPRINT_LIMITS.DIETARY_MAX),
            allergens: r.allergens.slice(0, BLUEPRINT_LIMITS.ALLERGENS_MAX),
            variations: r.variations.slice(0, BLUEPRINT_LIMITS.VARIATIONS_MAX),
            addons: r.addons.slice(0, BLUEPRINT_LIMITS.ADDONS_MAX),
            isBestseller: Boolean(r.isBestseller),
            isPopular: Boolean(r.isPopular),
            isRecommended: Boolean(r.isRecommended),
            isSpecialOffer: Boolean(r.isSpecialOffer),
            isAvailable: Boolean(r.isAvailable),
            isVisible: Boolean(r.isVisible),
            isSample: false,
            order: nextItemOrder++,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        });
        existingItemsMap.set(itemKey, { id: itemId, data: {} });
        createdItems++;
      }

      if (itemOps.length > 0) {
        await commitBatchedOps(itemOps);
      }
      await markDraftDirtyInFirestore();

      return { createdCategories, createdItems, updatedItems, skippedDuplicates };
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        handleFirestoreError(err, OperationType.WRITE, 'items');
      }
      throw err;
    }
  });
}

// ------------------------------------------------------------------
// Publish / Unpublish Live Website Snapshot
// ------------------------------------------------------------------
export async function publishMenuToFirestore(): Promise<{
  version: number;
  publishConfig: PublishConfig;
}> {
  return runTrackedWrite('Publish Live Website & Menu', async () => {
    try {
      const [
        draftSettingsSnap,
        draftHomepageSnap,
        configSnap,
        draftCatsSnap,
        draftItemsSnap,
        pubCatsSnap,
        pubItemsSnap,
      ] = await Promise.all([
        getDocFromServer(doc(db, 'settings', 'restaurant')),
        getDocFromServer(doc(db, 'settings', 'homepage')),
        getDocFromServer(doc(db, 'published', 'config')),
        getDocs(collection(db, 'categories')),
        getDocs(collection(db, 'items')),
        getDocs(collection(db, 'published_categories')),
        getDocs(collection(db, 'published_items')),
      ]);

      const currentVersion = configSnap.exists() ? Number(configSnap.data().version || 0) : 0;
      const nextVersion = currentVersion + 1;
      const adminEmail = clampStr(auth.currentUser?.email || 'admin', 128);

      // Safeguard against accidentally publishing an unintended empty wipe if published already had >=3 items
      const visibleDraftCats = draftCatsSnap.docs.filter(
        (d) => d.data().isActive !== false && d.data().isVisible !== false
      );
      const visibleCatIds = new Set(visibleDraftCats.map((d) => d.id));
      const visibleDraftItems = draftItemsSnap.docs.filter(
        (d) => d.data().isVisible !== false && visibleCatIds.has(String(d.data().categoryId || ''))
      );

      if (pubItemsSnap.size >= 3 && draftItemsSnap.size === 0) {
        throw new Error(
          'Safety check: Your draft menu has 0 items while live menu had dishes. Restore a backup or add items before publishing.'
        );
      }

      const ops: BatchOp[] = [];

      const draftSettings = draftSettingsSnap.exists()
        ? mapSettingsDoc(draftSettingsSnap.data()) || EMPTY_RESTAURANT_SETTINGS
        : EMPTY_RESTAURANT_SETTINGS;
      ops.push({
        type: 'set',
        path: 'published',
        id: 'restaurant',
        data: buildSettingsDocPayload(draftSettings),
      });

      const draftHomepage = draftHomepageSnap.exists()
        ? mapHomepageDoc(draftHomepageSnap.data())
        : DEFAULT_HOMEPAGE_CONFIG;
      ops.push({
        type: 'set',
        path: 'published',
        id: 'homepage',
        data: buildHomepageDocPayload(draftHomepage),
      });

      // Diff published categories (targeted writes + clean deletions of removed categories)
      const nextPubCatIds = new Set(visibleDraftCats.map((d) => d.id));
      for (const oldDoc of pubCatsSnap.docs) {
        if (!nextPubCatIds.has(oldDoc.id)) {
          ops.push({ type: 'delete', path: 'published_categories', id: oldDoc.id });
        }
      }
      for (const d of visibleDraftCats) {
        const data = d.data();
        ops.push({
          type: 'set',
          path: 'published_categories',
          id: d.id,
          data: {
            id: d.id,
            name: String(data.name || ''),
            description: String(data.description || ''),
            imageUrl: String(data.imageUrl || ''),
            order: Number(data.order || 0),
            isActive: true,
            isVisible: true,
            isSample: Boolean(data.isSample),
            createdAt: data.createdAt || serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        });
      }

      // Diff published items
      const nextPubItemIds = new Set(visibleDraftItems.map((d) => d.id));
      for (const oldDoc of pubItemsSnap.docs) {
        if (!nextPubItemIds.has(oldDoc.id)) {
          ops.push({ type: 'delete', path: 'published_items', id: oldDoc.id });
        }
      }
      for (const d of visibleDraftItems) {
        const data = d.data();
        ops.push({
          type: 'set',
          path: 'published_items',
          id: d.id,
          data: {
            id: d.id,
            categoryId: String(data.categoryId || ''),
            name: String(data.name || ''),
            subtitle: String(data.subtitle || ''),
            description: String(data.description || ''),
            price: Math.max(0, Number(data.price || 0)),
            compareAtPrice: Math.max(0, Number(data.compareAtPrice || 0)),
            imageUrl: String(data.imageUrl || ''),
            labels: Array.isArray(data.labels) ? data.labels : [],
            dietary: Array.isArray(data.dietary) ? data.dietary : [],
            allergens: Array.isArray(data.allergens) ? data.allergens : [],
            variations: Array.isArray(data.variations) ? data.variations : [],
            addons: Array.isArray(data.addons) ? data.addons : [],
            isBestseller: Boolean(data.isBestseller),
            isPopular: Boolean(data.isPopular),
            isRecommended: Boolean(data.isRecommended),
            isSpecialOffer: Boolean(data.isSpecialOffer),
            isAvailable: data.isAvailable !== false,
            isVisible: true,
            isSample: Boolean(data.isSample),
            order: Number(data.order || 0),
            createdAt: data.createdAt || serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        });
      }

      ops.push({
        type: 'set',
        path: 'published',
        id: 'config',
        data: {
          isPublished: true,
          version: nextVersion,
          hasUnpublishedChanges: false,
          publishedAt: serverTimestamp(),
          publishedBy: adminEmail,
          lastEditedAt: serverTimestamp(),
        },
      });

      await commitBatchedOps(ops);

      return {
        version: nextVersion,
        publishConfig: {
          isPublished: true,
          version: nextVersion,
          hasUnpublishedChanges: false,
          publishedAtMs: Date.now(),
          publishedBy: adminEmail,
          lastEditedAtMs: Date.now(),
        },
      };
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        handleFirestoreError(err, OperationType.WRITE, 'published');
      }
      throw err;
    }
  });
}

export async function unpublishMenuInFirestore(): Promise<void> {
  return runTrackedWrite('Unpublish Live Menu', async () => {
    try {
      const configRef = doc(db, 'published', 'config');
      const snap = await getDocFromServer(configRef);
      if (!snap.exists()) {
        await setDoc(configRef, {
          isPublished: false,
          version: 0,
          hasUnpublishedChanges: false,
          publishedAt: null,
          publishedBy: '',
          lastEditedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(configRef, {
          isPublished: false,
          lastEditedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        handleFirestoreError(err, OperationType.UPDATE, 'published/config');
      }
      throw err;
    }
  });
}

// ------------------------------------------------------------------
// Backup & Recovery System (/backups/{backupId})
// ------------------------------------------------------------------
function compactInlineImageForBackup(url: string): string {
  // Preserve all Firebase Storage HTTPS URLs & normal paths untouched;
  // only trim massive raw data URIs inside backup JSON if needed to fit 1MB doc limit
  if (!url.startsWith('data:') || url.length < 40000) return url;
  return url;
}

export async function createMenuBackup(note = 'Manual Backup'): Promise<MenuBackup> {
  return runTrackedWrite('Create Firebase Backup', async () => {
    const uid = auth.currentUser?.uid;
    const email = auth.currentUser?.email || 'admin';
    if (!uid) throw new Error('Must be signed in as admin to create a backup.');

    try {
      const [settingsSnap, homepageSnap, catsSnap, itemsSnap] = await Promise.all([
        getDocFromServer(doc(db, 'settings', 'restaurant')),
        getDocFromServer(doc(db, 'settings', 'homepage')),
        getDocs(collection(db, 'categories')),
        getDocs(collection(db, 'items')),
      ]);

      const settings = settingsSnap.exists()
        ? mapSettingsDoc(settingsSnap.data()) || EMPTY_RESTAURANT_SETTINGS
        : EMPTY_RESTAURANT_SETTINGS;
      const homepage = homepageSnap.exists()
        ? mapHomepageDoc(homepageSnap.data())
        : DEFAULT_HOMEPAGE_CONFIG;
      const categories = catsSnap.docs
        .map((d) => mapCategoryDoc(d.id, d.data()))
        .sort((a, b) => a.order - b.order);
      const items = itemsSnap.docs
        .map((d) => mapItemDoc(d.id, d.data()))
        .sort((a, b) => a.order - b.order);

      let snapshotJson = JSON.stringify({
        version: 1,
        settings,
        homepage,
        categories,
        items,
      });

      // Safety trim if inline base64 data URIs ever bloat snapshot above 850KB
      if (snapshotJson.length > 850000) {
        snapshotJson = JSON.stringify({
          version: 1,
          settings: {
            ...settings,
            logoUrl: compactInlineImageForBackup(settings.logoUrl),
            coverUrl: compactInlineImageForBackup(settings.coverUrl),
          },
          homepage: {
            ...homepage,
            heroImageUrl: homepage.heroImageUrl?.startsWith('data:') ? '' : homepage.heroImageUrl,
            cards: homepage.cards.map((c) => ({
              ...c,
              imageUrl: c.imageUrl.startsWith('data:') ? '' : c.imageUrl,
            })),
          },
          categories: categories.map((c) => ({
            ...c,
            imageUrl: c.imageUrl.startsWith('data:') ? '' : c.imageUrl,
          })),
          items: items.map((i) => ({
            ...i,
            imageUrl: i.imageUrl.startsWith('data:') ? '' : i.imageUrl,
          })),
        }).slice(0, 899000);
      }

      const id = genId('bkp');
      await setDoc(doc(db, 'backups', id), {
        id,
        note: clampStr(note, 200) || 'Backup',
        createdByUid: uid,
        createdByEmail: clampStr(email, 254),
        categoryCount: categories.length,
        itemCount: items.length,
        snapshotJson,
        createdAt: serverTimestamp(),
      });

      return {
        id,
        note: clampStr(note, 200) || 'Backup',
        createdByUid: uid,
        createdByEmail: email,
        categoryCount: categories.length,
        itemCount: items.length,
        snapshotJson,
        createdAtMs: Date.now(),
      };
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        handleFirestoreError(err, OperationType.CREATE, 'backups');
      }
      throw err;
    }
  });
}

export async function restoreMenuBackupFromFirestore(backupId: string): Promise<{
  categoriesRestored: number;
  itemsRestored: number;
}> {
  return runTrackedWrite('Restore Menu Backup', async () => {
    try {
      const snap = await getDocFromServer(doc(db, 'backups', backupId));
      if (!snap.exists()) throw new Error('Backup snapshot not found.');

      const parsed = JSON.parse(String(snap.data().snapshotJson || '{}')) as {
        settings?: RestaurantSettings;
        homepage?: HomepageConfig;
        categories?: MenuCategory[];
        items?: MenuItem[];
      };

      // Always create a safety backup of current state before overwriting draft
      await createMenuBackup(`Pre-restore snapshot (before restoring ${backupId})`).catch(
        () => undefined
      );

      const [existingCatsSnap, existingItemsSnap] = await Promise.all([
        getDocs(collection(db, 'categories')),
        getDocs(collection(db, 'items')),
      ]);

      const targetCats = parsed.categories || [];
      const targetItems = parsed.items || [];

      if (parsed.settings) {
        await setDoc(doc(db, 'settings', 'restaurant'), buildSettingsDocPayload(parsed.settings));
      }
      if (parsed.homepage) {
        await setDoc(doc(db, 'settings', 'homepage'), buildHomepageDocPayload(parsed.homepage));
      }

      // 1. Write restored categories first
      const catOps: BatchOp[] = targetCats.map((cat, idx) => ({
        type: 'set',
        path: 'categories',
        id: cat.id,
        data: {
          id: cat.id,
          name: clampStr(cat.name, 80) || 'Category',
          description: clampStr(cat.description, 300),
          imageUrl: normalizeUrlValue(cat.imageUrl, BLUEPRINT_LIMITS.IMAGE_DATA_MAX),
          order: typeof cat.order === 'number' ? cat.order : idx,
          isActive: cat.isActive !== false,
          isVisible: cat.isVisible !== false,
          isSample: Boolean(cat.isSample),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      }));
      await commitBatchedOps(catOps);

      // 2. Write restored items
      const validCatIds = new Set(targetCats.map((c) => c.id));
      const itemOps: BatchOp[] = targetItems
        .filter((i) => validCatIds.has(i.categoryId))
        .map((item, idx) => ({
          type: 'set',
          path: 'items',
          id: item.id,
          data: {
            id: item.id,
            categoryId: item.categoryId,
            name: clampStr(item.name, 120) || 'Dish',
            subtitle: clampStr(item.subtitle, 160),
            description: clampStr(item.description, 800),
            price: Math.max(0, Number(item.price) || 0),
            compareAtPrice: Math.max(0, Number(item.compareAtPrice) || 0),
            imageUrl: normalizeUrlValue(item.imageUrl, BLUEPRINT_LIMITS.IMAGE_DATA_MAX),
            labels: Array.isArray(item.labels) ? item.labels.slice(0, 8) : [],
            dietary: Array.isArray(item.dietary) ? item.dietary.slice(0, 6) : [],
            allergens: Array.isArray(item.allergens) ? item.allergens.slice(0, 10) : [],
            variations: Array.isArray(item.variations) ? item.variations.slice(0, 12) : [],
            addons: Array.isArray(item.addons) ? item.addons.slice(0, 15) : [],
            isBestseller: Boolean(item.isBestseller),
            isPopular: Boolean(item.isPopular),
            isRecommended: Boolean(item.isRecommended),
            isSpecialOffer: Boolean(item.isSpecialOffer),
            isAvailable: item.isAvailable !== false,
            isVisible: item.isVisible !== false,
            isSample: Boolean(item.isSample),
            order: typeof item.order === 'number' ? item.order : idx,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        }));
      await commitBatchedOps(itemOps);

      // 3. Remove draft docs not in the restored backup
      const targetCatSet = new Set(targetCats.map((c) => c.id));
      const targetItemSet = new Set(targetItems.map((i) => i.id));
      const cleanupOps: BatchOp[] = [];
      for (const d of existingItemsSnap.docs) {
        if (!targetItemSet.has(d.id)) {
          cleanupOps.push({ type: 'delete', path: 'items', id: d.id });
        }
      }
      for (const d of existingCatsSnap.docs) {
        if (!targetCatSet.has(d.id)) {
          cleanupOps.push({ type: 'delete', path: 'categories', id: d.id });
        }
      }
      if (cleanupOps.length > 0) {
        await commitBatchedOps(cleanupOps);
      }

      await markDraftDirtyInFirestore();
      return {
        categoriesRestored: targetCats.length,
        itemsRestored: itemOps.length,
      };
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        handleFirestoreError(err, OperationType.WRITE, 'backups');
      }
      throw err;
    }
  });
}

export async function deleteBackupFromFirestore(backupId: string): Promise<void> {
  return runTrackedWrite('Delete Backup', async () => {
    try {
      await deleteDoc(doc(db, 'backups', backupId));
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        handleFirestoreError(err, OperationType.DELETE, `backups/${backupId}`);
      }
      throw err;
    }
  });
}
