import { useEffect, useMemo, useState } from 'react';
import {
  Clock,
  ExternalLink,
  MapPin,
  MessageCircle,
  Moon,
  Phone,
  Printer,
  Search,
  ShoppingBag,
  Sun,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import {
  DEFAULT_AMBIENT_BANNER,
  MenuCategory,
  MenuItem,
  PublishConfig,
  RestaurantSettings,
} from '../types/menu';
import { MenuItemCard } from './MenuItemCard';
import { ItemDetailModal } from './ItemDetailModal';
import { usePublicBrandTheme } from '../lib/themeStyles';

interface PublicMenuProps {
  settings: RestaurantSettings | null;
  config: PublishConfig | null;
  categories: MenuCategory[];
  items: MenuItem[];
  loading: boolean;
  isPreview?: boolean;
  onExitPreview?: () => void;
  onPublishFromPreview?: () => void;
  onNavigateHome?: () => void;
  onNavigateAdmin: () => void;
}

export function PublicMenu({
  settings,
  config,
  categories,
  items,
  loading,
  isPreview = false,
  onExitPreview,
  onPublishFromPreview,
  onNavigateHome,
  onNavigateAdmin,
}: PublicMenuProps) {
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [dietaryFilter, setDietaryFilter] = useState<string>('all');
  const [activeItem, setActiveItem] = useState<MenuItem | null>(null);

  const defaultTheme = settings?.defaultTheme || 'dark';
  const [theme, setTheme] = useState<'dark' | 'light'>(defaultTheme);

  useEffect(() => {
    setTheme(defaultTheme);
  }, [defaultTheme]);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  const { radiusClass, headingClass, grainClass } = usePublicBrandTheme(
    settings,
    theme
  );

  // Dynamic SEO & Schema.org Restaurant JSON-LD
  useEffect(() => {
    const brandName = settings?.name || 'Restaurant Digital Menu';
    const desc =
      settings?.description ||
      settings?.tagline ||
      'Explore our curated digital restaurant menu.';

    document.title = `${brandName} — Digital Menu`;
    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc) metaDesc.setAttribute('content', desc);
    const ogTitle = document.querySelector('meta[property="og:title"]');
    if (ogTitle) ogTitle.setAttribute('content', `${brandName} — Digital Menu`);
    const ogDesc = document.querySelector('meta[property="og:description"]');
    if (ogDesc) ogDesc.setAttribute('content', desc);

    const ldId = 'restaurant-jsonld';
    let scriptEl = document.getElementById(ldId) as HTMLScriptElement | null;
    if (!scriptEl) {
      scriptEl = document.createElement('script');
      scriptEl.id = ldId;
      scriptEl.type = 'application/ld+json';
      document.head.appendChild(scriptEl);
    }
    scriptEl.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'Restaurant',
      name: brandName,
      description: desc,
      telephone: settings?.phone || undefined,
      address: settings?.address
        ? {
            '@type': 'PostalAddress',
            streetAddress: settings.address,
          }
        : undefined,
      openingHours: settings?.openingHours || undefined,
      url: window.location.origin,
    });
  }, [settings]);

  const currencySymbol = settings?.currencySymbol || 'Rs.';
  const restaurantName = settings?.name || 'Culinary House';

  const visibleCategories = useMemo(
    () => categories.filter((c) => c.isActive && c.isVisible).sort((a, b) => a.order - b.order),
    [categories]
  );

  const visibleCategoryIds = useMemo(
    () => new Set(visibleCategories.map((c) => c.id)),
    [visibleCategories]
  );

  const visibleItems = useMemo(
    () =>
      items
        .filter((i) => i.isVisible && visibleCategoryIds.has(i.categoryId))
        .sort((a, b) => a.order - b.order),
    [items, visibleCategoryIds]
  );

  const availableDietaryTags = useMemo(() => {
    const set = new Set<string>();
    visibleItems.forEach((i) => i.dietary.forEach((d) => set.add(d)));
    return Array.from(set);
  }, [visibleItems]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return visibleItems.filter((item) => {
      if (selectedCategoryId !== 'all' && item.categoryId !== selectedCategoryId) {
        return false;
      }
      if (dietaryFilter !== 'all' && !item.dietary.includes(dietaryFilter)) {
        return false;
      }
      if (q) {
        const hay = `${item.name} ${item.subtitle} ${item.description} ${item.labels.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [visibleItems, selectedCategoryId, dietaryFilter, searchQuery]);

  const specialOfferItems = useMemo(
    () => visibleItems.filter((i) => i.isSpecialOffer),
    [visibleItems]
  );
  const bestsellerItems = useMemo(
    () => visibleItems.filter((i) => i.isBestseller),
    [visibleItems]
  );
  const recommendedItems = useMemo(
    () => visibleItems.filter((i) => i.isRecommended),
    [visibleItems]
  );

  const categoryNameMap = useMemo(
    () => new Map(visibleCategories.map((c) => [c.id, c.name])),
    [visibleCategories]
  );

  const cleanPhone = (settings?.phone || '').replace(/[^0-9+]/g, '');
  const cleanWhatsapp = (settings?.whatsapp || '').replace(/[^0-9]/g, '');
  const mapsHref =
    settings?.mapsUrl ||
    (settings?.address
      ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(settings.address)}`
      : '');

  const isMenuOffline = !isPreview && config !== null && !config.isPublished;
  const isDatabaseEmpty = !loading && visibleCategories.length === 0 && visibleItems.length === 0;

  if (loading) {
    return (
      <div
        className={`min-h-screen bg-[#FAF7F2] dark:bg-[var(--brand-bg,#0D0D0C)] text-[#1B1814] dark:text-[var(--brand-text,#F3ECE1)] ${grainClass}`}
      >
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-16 space-y-8 animate-pulse">
          <div className="h-14 w-64 mx-auto bg-[#C8B89A]/15" />
          <div className="h-4 w-96 mx-auto bg-[#C8B89A]/10" />
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 pt-8">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className={`h-36 border border-[#C8B89A]/15 bg-[#141311]/50 ${radiusClass}`}
              />
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`min-h-screen bg-[#FAF7F2] dark:bg-[var(--brand-bg,#0D0D0C)] text-[#1B1814] dark:text-[var(--brand-text,#F3ECE1)] ${grainClass} transition-colors duration-200 flex flex-col`}
    >
      {/* Draft Preview Ribbon (Only shown to Admin in Preview Mode) */}
      {isPreview && (
        <div className="no-print sticky top-0 z-40 bg-[#1B1814] text-[#F3ECE1] border-b border-[#C8B89A]/40 px-4 py-2.5">
          <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm">
            <div className="flex items-center gap-2">
              <span className="font-medium text-[#DFCFAF]">Draft Preview Mode</span>
              <span className="text-[#9D9281] hidden sm:inline">
                — Showing unpublished admin changes
              </span>
            </div>
            <div className="flex items-center gap-2.5">
              {onPublishFromPreview && (
                <button
                  type="button"
                  onClick={onPublishFromPreview}
                  className="px-3.5 py-1.5 bg-[#C8B89A] text-[#0D0D0C] font-medium hover:bg-[#DFCFAF] transition-colors whitespace-nowrap"
                >
                  Publish Live
                </button>
              )}
              {onExitPreview && (
                <button
                  type="button"
                  onClick={onExitPreview}
                  className="px-3.5 py-1.5 border border-[#C8B89A]/40 text-[#F3ECE1] hover:bg-white/10 transition-colors whitespace-nowrap"
                >
                  Back to Admin
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Compact Top Utility Bar (3-zone contract) */}
      <header className="no-print border-b border-[#8A7455]/20 dark:border-[color-mix(in_srgb,var(--brand-accent,#C8B89A)_18%,transparent)] bg-[#FAF7F2]/90 dark:bg-[var(--brand-bg,#0D0D0C)]/90 backdrop-blur-xs">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-6">
          {onNavigateHome ? (
            <button
              type="button"
              onClick={onNavigateHome}
              className={`${headingClass} text-xl font-semibold tracking-wide whitespace-nowrap shrink-0 truncate max-w-[200px] sm:max-w-xs text-left`}
            >
              {restaurantName}
            </button>
          ) : (
            <a
              href="#top"
              className={`${headingClass} text-xl font-semibold tracking-wide whitespace-nowrap shrink-0 truncate max-w-[200px] sm:max-w-xs`}
            >
              {restaurantName}
            </a>
          )}

          <nav className="hidden md:flex items-center gap-6 text-xs uppercase tracking-widest text-[#6D6255] dark:text-[#BFB4A2]">
            {onNavigateHome && (
              <button
                type="button"
                onClick={onNavigateHome}
                className="hover:text-[#1B1814] dark:hover:text-[#F3ECE1] whitespace-nowrap"
              >
                Home
              </button>
            )}
            {specialOfferItems.length > 0 && settings?.showSpecialOffersSection && (
              <a href="#offers" className="hover:text-[#1B1814] dark:hover:text-[#F3ECE1] whitespace-nowrap">
                Offers
              </a>
            )}
            {bestsellerItems.length > 0 && settings?.showBestsellersSection && (
              <a href="#bestsellers" className="hover:text-[#1B1814] dark:hover:text-[#F3ECE1] whitespace-nowrap">
                Bestsellers
              </a>
            )}
            <a href="#menu-catalog" className="hover:text-[#1B1814] dark:hover:text-[#F3ECE1] whitespace-nowrap">
              Menu
            </a>
            <a href="#visit-us" className="hover:text-[#1B1814] dark:hover:text-[#F3ECE1] whitespace-nowrap">
              Contact
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => window.print()}
              title="Print Menu"
              aria-label="Print Menu"
              className="p-2 border border-[#8A7455]/25 dark:border-[#C8B89A]/25 text-[#5B5247] dark:text-[#C8B89A] hover:border-[#8A7455]/60 dark:hover:border-[#C8B89A]/60 transition-colors"
            >
              <Printer className="w-4 h-4" />
            </button>
            {(settings?.allowThemeToggle ?? true) && (
              <button
                type="button"
                onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
                title={theme === 'dark' ? 'Switch to Light Theme' : 'Switch to Dark Theme'}
                aria-label="Toggle color theme"
                className="p-2 border border-[#8A7455]/25 dark:border-[#C8B89A]/25 text-[#5B5247] dark:text-[#C8B89A] hover:border-[#8A7455]/60 dark:hover:border-[#C8B89A]/60 transition-colors"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Editorial Restaurant Hero Header */}
      <section
        id="top"
        className="relative border-b border-[#8A7455]/25 dark:border-[color-mix(in_srgb,var(--brand-accent,#C8B89A)_22%,transparent)] overflow-hidden"
      >
        <div className="absolute inset-0 pointer-events-none">
          <img
            src={settings?.coverUrl || DEFAULT_AMBIENT_BANNER}
            alt=""
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover opacity-20 dark:opacity-30"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-[#FAF7F2]/75 via-[#FAF7F2]/90 to-[#FAF7F2] dark:from-[var(--brand-bg,#0D0D0C)]/70 dark:via-[var(--brand-bg,#0D0D0C)]/85 dark:to-[var(--brand-bg,#0D0D0C)]" />
        </div>

        <div className="relative max-w-4xl mx-auto px-4 sm:px-6 py-10 sm:py-16 text-center">
          {/* Logo */}
          {settings?.logoUrl ? (
            <div className="mb-5 flex justify-center">
              <img
                src={settings.logoUrl}
                alt={`${restaurantName} logo`}
                referrerPolicy="no-referrer"
                className="h-20 sm:h-24 w-auto max-w-[220px] object-contain"
              />
            </div>
          ) : (
            <div className="mb-4 flex justify-center">
              <div
                className={`w-14 h-14 border border-[#8A7455]/45 dark:border-[var(--brand-accent,#C8B89A)]/45 flex items-center justify-center ${radiusClass}`}
              >
                <UtensilsCrossed className="w-6 h-6 text-[#7A5E3B] dark:text-[var(--brand-accent,#C8B89A)]" />
              </div>
            </div>
          )}

          <h1
            className={`${headingClass} text-4xl sm:text-5xl md:text-6xl font-semibold tracking-tight text-balance`}
          >
            {restaurantName}
          </h1>

          {settings?.tagline && (
            <p className="mt-2.5 text-xs sm:text-sm uppercase tracking-[0.2em] text-[#7A6A56] dark:text-[var(--brand-accent,#C8B89A)]">
              {settings.tagline}
            </p>
          )}

          {settings?.description && (
            <p className="mt-4 max-w-2xl mx-auto text-sm sm:text-base text-[#5B5247] dark:text-[#BFB4A2] leading-relaxed">
              {settings.description}
            </p>
          )}

          {/* Unboxed Contact & Hours Info */}
          {(settings?.openingHours || settings?.address || settings?.phone) && (
            <div className="mt-6 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs sm:text-sm text-[#5B5247] dark:text-[#C8B89A]">
              {settings.openingHours && (
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 opacity-80" />
                  {settings.openingHours}
                </span>
              )}
              {settings.address && (
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 opacity-80" />
                  {settings.address}
                </span>
              )}
              {settings.phone && (
                <span className="inline-flex items-center gap-1.5 font-numeric">
                  <Phone className="w-3.5 h-3.5 opacity-80" />
                  {settings.phone}
                </span>
              )}
            </div>
          )}

          {/* Primary Customer Quick Actions */}
          {(cleanPhone || mapsHref || cleanWhatsapp || settings?.deliveryUrl) && (
            <div className="no-print mt-7 flex flex-wrap items-center justify-center gap-2.5 sm:gap-3">
              {cleanPhone && (
                <a
                  href={`tel:${cleanPhone}`}
                  className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm border border-[#8A7455]/45 dark:border-[color-mix(in_srgb,var(--brand-accent,#C8B89A)_42%,transparent)] hover:border-[#8A7455] dark:hover:border-[var(--brand-accent,#C8B89A)] bg-[#FAF7F2]/80 dark:bg-[var(--brand-surface,#141311)]/90 transition-colors whitespace-nowrap ${radiusClass}`}
                >
                  <Phone className="w-3.5 h-3.5" />
                  Call
                </a>
              )}
              {mapsHref && (
                <a
                  href={mapsHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm border border-[#8A7455]/45 dark:border-[color-mix(in_srgb,var(--brand-accent,#C8B89A)_42%,transparent)] hover:border-[#8A7455] dark:hover:border-[var(--brand-accent,#C8B89A)] bg-[#FAF7F2]/80 dark:bg-[var(--brand-surface,#141311)]/90 transition-colors whitespace-nowrap ${radiusClass}`}
                >
                  <MapPin className="w-3.5 h-3.5" />
                  Get Directions
                </a>
              )}
              {cleanWhatsapp && (
                <a
                  href={`https://wa.me/${cleanWhatsapp}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm bg-[#1B1814] dark:bg-[var(--brand-accent,#C8B89A)] text-[#FAF7F2] dark:text-[#0D0D0C] font-medium hover:opacity-90 transition-opacity whitespace-nowrap ${radiusClass}`}
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  WhatsApp
                </a>
              )}
              {settings?.deliveryUrl && (
                <a
                  href={settings.deliveryUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm border border-[#8A7455]/45 dark:border-[color-mix(in_srgb,var(--brand-accent,#C8B89A)_42%,transparent)] hover:border-[#8A7455] dark:hover:border-[var(--brand-accent,#C8B89A)] bg-[#FAF7F2]/80 dark:bg-[var(--brand-surface,#141311)]/90 transition-colors whitespace-nowrap ${radiusClass}`}
                >
                  <ShoppingBag className="w-3.5 h-3.5" />
                  Order Online
                  <ExternalLink className="w-3 h-3 opacity-70" />
                </a>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Main Body */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12">
        {isMenuOffline ? (
          <div className="max-w-lg mx-auto text-center border border-[#8A7455]/30 dark:border-[#C8B89A]/25 bg-[#FAF7F2] dark:bg-[#141311] p-10 my-8">
            <UtensilsCrossed className="w-8 h-8 text-[#7A5E3B] dark:text-[#C8B89A] mx-auto mb-4" />
            <h2 className="font-editorial text-3xl font-semibold mb-2">Menu Currently Offline</h2>
            <p className="text-sm text-[#5B5247] dark:text-[#9D9281] leading-relaxed">
              Our kitchen team is updating tonight&apos;s selections. Please check back shortly or contact us directly.
            </p>
          </div>
        ) : isDatabaseEmpty ? (
          <div className="max-w-lg mx-auto text-center border border-[#8A7455]/30 dark:border-[#C8B89A]/25 bg-[#FAF7F2] dark:bg-[#141311] p-10 my-8">
            <UtensilsCrossed className="w-8 h-8 text-[#7A5E3B] dark:text-[#C8B89A] mx-auto mb-4" />
            <h2 className="font-editorial text-3xl font-semibold mb-2">
              {isPreview ? 'Your Draft Menu is Empty' : 'Digital Menu Coming Soon'}
            </h2>
            <p className="text-sm text-[#5B5247] dark:text-[#9D9281] leading-relaxed mb-6">
              {isPreview
                ? 'Add categories and dishes in the Admin Dashboard, or load the optional demo layout to preview your styling.'
                : 'The restaurant has not published menu items yet. If you are the restaurant administrator, sign in to set up your menu.'}
            </p>
            <button
              type="button"
              onClick={onNavigateAdmin}
              className="px-5 py-2.5 text-sm font-medium bg-[#1B1814] dark:bg-[#C8B89A] text-[#FAF7F2] dark:text-[#0D0D0C] hover:opacity-90 transition-opacity"
            >
              Open Admin Dashboard
            </button>
          </div>
        ) : (
          <div className="space-y-12">
            {/* Search & Dietary Controls */}
            <div className="no-print space-y-5">
              <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
                <div className="relative flex-1 max-w-md">
                  <Search className="w-4 h-4 text-[#7A6A56] dark:text-[#9D9281] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search dishes, ingredients, or specialties..."
                    className="w-full pl-10 pr-9 py-2.5 text-sm bg-[#FAF7F2] dark:bg-[#141311] border border-[#8A7455]/30 dark:border-[#C8B89A]/25 text-[#1B1814] dark:text-[#F3ECE1] placeholder:text-[#8C8170] focus:outline-none focus:border-[#7A5E3B] dark:focus:border-[#C8B89A]"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Clear search"
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8C8170] hover:text-[#F3ECE1]"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {availableDietaryTags.length > 0 && (
                  <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 sm:pb-0">
                    <span className="text-xs uppercase tracking-wider text-[#7A6A56] dark:text-[#9D9281] shrink-0">
                      Dietary:
                    </span>
                    <button
                      type="button"
                      onClick={() => setDietaryFilter('all')}
                      className={`px-3 py-1.5 text-xs border transition-colors whitespace-nowrap shrink-0 ${
                        dietaryFilter === 'all'
                          ? 'border-[#7A5E3B] dark:border-[#C8B89A] bg-[#7A5E3B]/10 dark:bg-[#C8B89A]/15 font-medium'
                          : 'border-[#8A7455]/25 dark:border-[#C8B89A]/20 text-[#6D6255] dark:text-[#9D9281]'
                      }`}
                    >
                      All
                    </button>
                    {availableDietaryTags.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => setDietaryFilter(tag)}
                        className={`px-3 py-1.5 text-xs border transition-colors whitespace-nowrap shrink-0 ${
                          dietaryFilter === tag
                            ? 'border-[#7A5E3B] dark:border-[#C8B89A] bg-[#7A5E3B]/10 dark:bg-[#C8B89A]/15 font-medium'
                            : 'border-[#8A7455]/25 dark:border-[#C8B89A]/20 text-[#6D6255] dark:text-[#9D9281]'
                        }`}
                      >
                        {tag}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Horizontal Menu Category Navigation */}
              <div className="border-y border-[#8A7455]/25 dark:border-[color-mix(in_srgb,var(--brand-accent,#C8B89A)_22%,transparent)] py-2.5">
                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
                  <button
                    type="button"
                    onClick={() => setSelectedCategoryId('all')}
                    className={`px-4 py-2 text-xs sm:text-sm tracking-wide transition-colors whitespace-nowrap shrink-0 border ${radiusClass} ${
                      selectedCategoryId === 'all'
                        ? 'bg-[#1B1814] dark:bg-[var(--brand-accent,#C8B89A)] text-[#FAF7F2] dark:text-[#0D0D0C] border-transparent font-medium'
                        : 'border-transparent text-[#5B5247] dark:text-[#BFB4A2] hover:text-[#1B1814] dark:hover:text-[var(--brand-text,#F3ECE1)] hover:border-[#8A7455]/30 dark:hover:border-[var(--brand-accent,#C8B89A)]/30'
                    }`}
                  >
                    All Menu
                  </button>

                  {visibleCategories.map((cat) => {
                    const active = selectedCategoryId === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setSelectedCategoryId(cat.id)}
                        className={`inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm tracking-wide transition-colors whitespace-nowrap shrink-0 border ${radiusClass} ${
                          active
                            ? 'bg-[#1B1814] dark:bg-[var(--brand-accent,#C8B89A)] text-[#FAF7F2] dark:text-[#0D0D0C] border-transparent font-medium'
                            : 'border-transparent text-[#5B5247] dark:text-[#BFB4A2] hover:text-[#1B1814] dark:hover:text-[var(--brand-text,#F3ECE1)] hover:border-[#8A7455]/30 dark:hover:border-[var(--brand-accent,#C8B89A)]/30'
                        }`}
                      >
                        {cat.imageUrl && (
                          <img
                            src={cat.imageUrl}
                            alt=""
                            referrerPolicy="no-referrer"
                            className="w-5 h-5 object-cover"
                          />
                        )}
                        <span>{cat.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Featured Sections (only when browsing All Menu with no search/dietary filter) */}
            {selectedCategoryId === 'all' && !searchQuery && dietaryFilter === 'all' && (
              <>
                {settings?.showSpecialOffersSection &&
                  (specialOfferItems.length > 0 || settings.specialOfferTitle) && (
                    <section id="offers" className="space-y-4">
                      <div className="border border-[#8A7455]/35 dark:border-[#C8B89A]/35 bg-[#F4EEE4] dark:bg-[#161412] p-5 sm:p-6">
                        <span className="text-[11px] uppercase tracking-[0.2em] text-[#7A5E3B] dark:text-[#C8B89A]">
                          Special Offers
                        </span>
                        {settings.specialOfferTitle && (
                          <h2 className="font-editorial text-2xl sm:text-3xl font-semibold mt-1">
                            {settings.specialOfferTitle}
                          </h2>
                        )}
                        {settings.specialOfferDescription && (
                          <p className="text-sm text-[#5B5247] dark:text-[#BFB4A2] mt-1.5 max-w-2xl">
                            {settings.specialOfferDescription}
                          </p>
                        )}
                        {specialOfferItems.length > 0 && (
                          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-5">
                            {specialOfferItems.map((item) => (
                              <MenuItemCard
                                key={`offer_${item.id}`}
                                item={item}
                                currencySymbol={currencySymbol}
                                categoryName={categoryNameMap.get(item.categoryId)}
                                radiusClass={radiusClass}
                                headingClass={headingClass}
                                onSelect={setActiveItem}
                              />
                            ))}
                          </div>
                        )}
                      </div>
                    </section>
                  )}

                {settings?.showBestsellersSection && bestsellerItems.length > 0 && (
                  <section id="bestsellers" className="space-y-4">
                    <div className="flex items-baseline justify-between border-b border-[#8A7455]/25 dark:border-[color-mix(in_srgb,var(--brand-accent,#C8B89A)_22%,transparent)] pb-2.5">
                      <h2 className={`${headingClass} text-2xl sm:text-3xl font-semibold`}>
                        House Bestsellers
                      </h2>
                      <span className="text-xs uppercase tracking-widest text-[#7A6A56] dark:text-[#9D9281]">
                        Guest Favorites
                      </span>
                    </div>
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
                      {bestsellerItems.map((item) => (
                        <MenuItemCard
                          key={`best_${item.id}`}
                          item={item}
                          currencySymbol={currencySymbol}
                          categoryName={categoryNameMap.get(item.categoryId)}
                          radiusClass={radiusClass}
                          headingClass={headingClass}
                          onSelect={setActiveItem}
                        />
                      ))}
                    </div>
                  </section>
                )}

                {settings?.showRecommendedSection && recommendedItems.length > 0 && (
                  <section id="recommended" className="space-y-4">
                    <div className="flex items-baseline justify-between border-b border-[#8A7455]/25 dark:border-[color-mix(in_srgb,var(--brand-accent,#C8B89A)_22%,transparent)] pb-2.5">
                      <h2 className={`${headingClass} text-2xl sm:text-3xl font-semibold`}>
                        Chef&apos;s Recommendations
                      </h2>
                      <span className="text-xs uppercase tracking-widest text-[#7A6A56] dark:text-[#9D9281]">
                        Curated Picks
                      </span>
                    </div>
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
                      {recommendedItems.map((item) => (
                        <MenuItemCard
                          key={`rec_${item.id}`}
                          item={item}
                          currencySymbol={currencySymbol}
                          categoryName={categoryNameMap.get(item.categoryId)}
                          radiusClass={radiusClass}
                          headingClass={headingClass}
                          onSelect={setActiveItem}
                        />
                      ))}
                    </div>
                  </section>
                )}
              </>
            )}

            {/* Main Menu Catalog Grouped by Category */}
            <section id="menu-catalog" className="space-y-10">
              {filteredItems.length === 0 ? (
                <div className="text-center border border-[#8A7455]/25 dark:border-[#C8B89A]/20 py-14 px-6">
                  <p className="font-editorial text-2xl font-semibold mb-1">
                    No matching dishes found
                  </p>
                  <p className="text-sm text-[#6D6255] dark:text-[#9D9281] mb-4">
                    Try clearing your search or selecting another category.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setDietaryFilter('all');
                      setSelectedCategoryId('all');
                    }}
                    className="px-4 py-2 text-xs uppercase tracking-wider border border-[#8A7455]/40 dark:border-[#C8B89A]/40 hover:bg-black/5 dark:hover:bg-white/5"
                  >
                    Reset Filters
                  </button>
                </div>
              ) : (
                visibleCategories
                  .filter((cat) => selectedCategoryId === 'all' || cat.id === selectedCategoryId)
                  .map((cat) => {
                    const catItems = filteredItems.filter((i) => i.categoryId === cat.id);
                    if (catItems.length === 0) return null;
                    return (
                      <div key={cat.id} className="space-y-4">
                        <div className="flex items-center justify-between gap-4 border-b border-[#8A7455]/25 dark:border-[#C8B89A]/20 pb-3">
                          <div className="flex items-center gap-3.5">
                            {cat.imageUrl && (
                              <img
                                src={cat.imageUrl}
                                alt={cat.name}
                                referrerPolicy="no-referrer"
                                className="w-11 h-11 object-cover border border-[#8A7455]/30 dark:border-[#C8B89A]/30 shrink-0"
                              />
                            )}
                              <div>
                                <h2 className={`${headingClass} text-2xl sm:text-3xl font-semibold leading-none`}>
                                  {cat.name}
                                </h2>
                                {cat.description && (
                                  <p className="text-xs sm:text-sm text-[#6D6255] dark:text-[#9D9281] mt-1">
                                    {cat.description}
                                  </p>
                                )}
                              </div>
                            </div>
                            <span className="font-numeric text-xs text-[#7A6A56] dark:text-[#9D9281] shrink-0">
                              {catItems.length} {catItems.length === 1 ? 'dish' : 'dishes'}
                            </span>
                          </div>

                          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
                            {catItems.map((item) => (
                              <MenuItemCard
                                key={item.id}
                                item={item}
                                currencySymbol={currencySymbol}
                                categoryName={cat.name}
                                radiusClass={radiusClass}
                                headingClass={headingClass}
                                onSelect={setActiveItem}
                              />
                            ))}
                          </div>
                      </div>
                    );
                  })
              )}
            </section>
          </div>
        )}
      </main>

      {/* Customizable Editorial Footer */}
      <footer
        id="visit-us"
        className="border-t border-[#8A7455]/25 dark:border-[#C8B89A]/20 bg-[#F2ECE2] dark:bg-[#090908] mt-12"
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-1.5">
            <div className="font-editorial text-2xl font-semibold">{restaurantName}</div>
            {settings?.footerText && (
              <p className="text-xs sm:text-sm text-[#5B5247] dark:text-[#9D9281]">
                {settings.footerText}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#6D6255] dark:text-[#8C8170] pt-1">
              {settings?.address && <span>{settings.address}</span>}
              {settings?.openingHours && <span>{settings.openingHours}</span>}
              {settings?.phone && <span className="font-numeric">{settings.phone}</span>}
            </div>
          </div>

          <div className="no-print flex flex-wrap items-center gap-4 text-xs uppercase tracking-wider text-[#6D6255] dark:text-[#BFB4A2]">
            {settings?.instagramUrl && (
              <a
                href={settings.instagramUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-[#1B1814] dark:hover:text-[#F3ECE1]"
              >
                Instagram
              </a>
            )}
            {settings?.facebookUrl && (
              <a
                href={settings.facebookUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-[#1B1814] dark:hover:text-[#F3ECE1]"
              >
                Facebook
              </a>
            )}
            {settings?.tiktokUrl && (
              <a
                href={settings.tiktokUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-[#1B1814] dark:hover:text-[#F3ECE1]"
              >
                TikTok
              </a>
            )}
            {settings?.websiteUrl && (
              <a
                href={settings.websiteUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-[#1B1814] dark:hover:text-[#F3ECE1]"
              >
                Website
              </a>
            )}
            {onNavigateHome && (
              <button
                type="button"
                onClick={onNavigateHome}
                className="text-[#7A6A56] dark:text-[#BFB4A2] hover:text-[#1B1814] dark:hover:text-[#F3ECE1] transition-colors"
              >
                Home
              </button>
            )}
            <button
              type="button"
              onClick={onNavigateAdmin}
              className="text-[#7A6A56] dark:text-[#8C8170] hover:text-[#1B1814] dark:hover:text-[#C8B89A] transition-colors"
            >
              Admin Portal
            </button>
          </div>
        </div>
      </footer>

      {/* Item Details Modal */}
      <ItemDetailModal
        item={activeItem}
        categoryName={activeItem ? categoryNameMap.get(activeItem.categoryId) : undefined}
        currencySymbol={currencySymbol}
        restaurantName={restaurantName}
        whatsappNumber={settings?.whatsapp}
        onClose={() => setActiveItem(null)}
      />
    </div>
  );
}
