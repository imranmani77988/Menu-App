export const BLUEPRINT_LIMITS = {
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  ID_MAX: 128,
  RESTAURANT_NAME_MAX: 120,
  TAGLINE_MAX: 200,
  RESTAURANT_DESC_MAX: 1000,
  PHONE_MAX: 40,
  ADDRESS_MAX: 300,
  URL_MAX: 500,
  SOCIAL_URL_MAX: 300,
  HOURS_MAX: 200,
  CLOSING_MAX: 100,
  CURRENCY_MAX: 12,
  SPECIAL_TITLE_MAX: 140,
  SPECIAL_DESC_MAX: 400,
  FOOTER_MAX: 300,
  CATEGORY_NAME_MAX: 80,
  CATEGORY_DESC_MAX: 300,
  ITEM_NAME_MAX: 120,
  ITEM_SUBTITLE_MAX: 160,
  ITEM_DESC_MAX: 800,
  IMAGE_DATA_MAX: 600000,
  MEDIA_DATA_MAX: 750000,
  LABELS_MAX: 8,
  DIETARY_MAX: 6,
  ALLERGENS_MAX: 10,
  VARIATIONS_MAX: 12,
  ADDONS_MAX: 15,
} as const;

export const DEFAULT_DISH_PLACEHOLDER = '/src/assets/images/default_dish_placeholder_1795117418980.jpg';
export const DEFAULT_AMBIENT_BANNER = '/src/assets/images/default_ambient_banner_1795117419405.jpg';

export const PRESET_LABELS = [
  'Bestseller',
  'Popular',
  'New',
  'Spicy',
  "Chef's Special",
  'Signature',
  'Limited',
  'Special Offer',
] as const;

export const PRESET_DIETARY = [
  'Vegetarian',
  'Vegan',
  'Halal',
  'Gluten-Free',
  'Dairy-Free',
  'Keto-Friendly',
] as const;

export const PRESET_ALLERGENS = [
  'Dairy',
  'Nuts',
  'Peanuts',
  'Gluten',
  'Wheat',
  'Eggs',
  'Soy',
  'Shellfish',
  'Fish',
  'Sesame',
] as const;

export interface ItemVariation {
  id: string;
  name: string;
  price: number;
}

export interface ItemAddon {
  id: string;
  name: string;
  price: number;
}

export type CardRadiusStyle = 'sharp' | 'subtle' | 'rounded';
export type HeadingFontStyle = 'editorial' | 'classic' | 'modern';

export const DEFAULT_DESIGN_SETTINGS = {
  accentColor: '#C8B89A',
  backgroundColor: '#0D0D0C',
  surfaceColor: '#141311',
  textColor: '#F3ECE1',
  cardRadius: 'sharp' as CardRadiusStyle,
  headingFont: 'editorial' as HeadingFontStyle,
  showGrainTexture: true,
} as const;

export interface RestaurantSettings {
  name: string;
  tagline: string;
  description: string;
  logoUrl: string;
  coverUrl: string;
  phone: string;
  whatsapp: string;
  deliveryUrl: string;
  address: string;
  mapsUrl: string;
  openingHours: string;
  closingHours: string;
  currencySymbol: string;
  defaultTheme: 'dark' | 'light';
  allowThemeToggle: boolean;
  showBestsellersSection: boolean;
  showRecommendedSection: boolean;
  showSpecialOffersSection: boolean;
  specialOfferTitle: string;
  specialOfferDescription: string;
  footerText: string;
  instagramUrl: string;
  facebookUrl: string;
  tiktokUrl: string;
  websiteUrl: string;
  accentColor?: string;
  backgroundColor?: string;
  surfaceColor?: string;
  textColor?: string;
  cardRadius?: CardRadiusStyle;
  headingFont?: HeadingFontStyle;
  showGrainTexture?: boolean;
}

export interface PublishConfig {
  isPublished: boolean;
  version: number;
  hasUnpublishedChanges: boolean;
  publishedAtMs: number | null;
  publishedBy: string;
  lastEditedAtMs: number;
}

export interface MenuCategory {
  id: string;
  name: string;
  description: string;
  imageUrl: string;
  order: number;
  isActive: boolean;
  isVisible: boolean;
  isSample?: boolean;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface MenuItem {
  id: string;
  categoryId: string;
  name: string;
  subtitle: string;
  description: string;
  price: number;
  compareAtPrice: number;
  imageUrl: string;
  labels: string[];
  dietary: string[];
  allergens: string[];
  variations: ItemVariation[];
  addons: ItemAddon[];
  isBestseller: boolean;
  isPopular: boolean;
  isRecommended: boolean;
  isSpecialOffer: boolean;
  isAvailable: boolean;
  isVisible: boolean;
  isSample?: boolean;
  order: number;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface MediaAsset {
  id: string;
  name: string;
  url: string;
  storagePath?: string;
  mimeType: string;
  sizeBytes: number;
  width: number;
  height: number;
  usage: 'logo' | 'cover' | 'category' | 'item' | 'general';
  uploadedBy: string;
  createdAtMs?: number;
}

export interface AdminUser {
  uid: string;
  email: string;
  displayName: string;
  role: 'owner' | 'admin';
  createdAtMs?: number;
}

export interface MenuBackup {
  id: string;
  note: string;
  createdByUid: string;
  createdByEmail: string;
  categoryCount: number;
  itemCount: number;
  snapshotJson: string;
  createdAtMs?: number;
}

export interface DatabaseStatusInfo {
  connectionState: 'connecting' | 'connected' | 'offline' | 'error';
  lastSavedAtMs: number | null;
  lastSyncedAtMs: number | null;
  lastSaveError: string | null;
  lastActionLabel: string | null;
  pendingRetryLabel: string | null;
  projectId: string;
  databaseId: string;
  storageBucket: string;
}

export interface AdminStats {
  totalCategories: number;
  totalItems: number;
  availableItems: number;
  unavailableItems: number;
  sampleItems: number;
  publishedItems: number;
  hasDraftChanges: boolean;
}

export interface ParsedSpreadsheetRow {
  rowNumber: number;
  categoryName: string;
  name: string;
  subtitle: string;
  description: string;
  price: number;
  compareAtPrice: number;
  variations: ItemVariation[];
  addons: ItemAddon[];
  labels: string[];
  dietary: string[];
  allergens: string[];
  isBestseller: boolean;
  isPopular: boolean;
  isRecommended: boolean;
  isSpecialOffer: boolean;
  isAvailable: boolean;
  isVisible: boolean;
  isDuplicateInFile: boolean;
  isDuplicateExisting: boolean;
  error: string | null;
}

export type HomepageCardDestinationType = 'internal' | 'external';

export interface HomepageCard {
  id: string;
  title: string;
  description: string;
  imageUrl: string;
  destinationType: HomepageCardDestinationType;
  internalTarget: string;
  externalUrl: string;
  openInNewTab: boolean;
  buttonLabel: string;
  isEnabled: boolean;
  order: number;
}

export interface HomepageConfig {
  heroTitle?: string;
  heroImageUrl?: string;
  welcomeMessage: string;
  introText: string;
  showIntro: boolean;
  cards: HomepageCard[];
}

export const DEFAULT_HOMEPAGE_CONFIG: HomepageConfig = {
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
      description: 'Browse signature charcoal grills, clay-pot classics, and seasonal courses.',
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

export const EMPTY_RESTAURANT_SETTINGS: RestaurantSettings = {
  name: '',
  tagline: '',
  description: '',
  logoUrl: '',
  coverUrl: '',
  phone: '',
  whatsapp: '',
  deliveryUrl: '',
  address: '',
  mapsUrl: '',
  openingHours: '',
  closingHours: '',
  currencySymbol: 'Rs.',
  defaultTheme: 'dark',
  allowThemeToggle: true,
  showBestsellersSection: true,
  showRecommendedSection: true,
  showSpecialOffersSection: true,
  specialOfferTitle: '',
  specialOfferDescription: '',
  footerText: '',
  instagramUrl: '',
  facebookUrl: '',
  tiktokUrl: '',
  websiteUrl: '',
  ...DEFAULT_DESIGN_SETTINGS,
};
