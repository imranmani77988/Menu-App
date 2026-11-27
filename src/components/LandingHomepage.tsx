import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Clock,
  MapPin,
  Moon,
  Phone,
  Sun,
  UtensilsCrossed,
} from 'lucide-react';
import {
  DEFAULT_AMBIENT_BANNER,
  DEFAULT_HOMEPAGE_CONFIG,
  HomepageCard,
  HomepageConfig,
  RestaurantSettings,
} from '../types/menu';
import { usePublicBrandTheme } from '../lib/themeStyles';

interface LandingHomepageProps {
  settings: RestaurantSettings | null;
  homepage: HomepageConfig | null;
  loading: boolean;
  isPreview?: boolean;
  onExitPreview?: () => void;
  onPublishFromPreview?: () => void;
  onNavigateInternal: (path: string) => void;
  onNavigateAdmin: () => void;
}

export function LandingHomepage({
  settings,
  homepage,
  loading,
  isPreview = false,
  onExitPreview,
  onPublishFromPreview,
  onNavigateInternal,
  onNavigateAdmin,
}: LandingHomepageProps) {
  const defaultTheme = settings?.defaultTheme || 'dark';
  const [theme, setTheme] = useState<'dark' | 'light'>(defaultTheme);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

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

  const activeHomepage = homepage || DEFAULT_HOMEPAGE_CONFIG;
  const restaurantName = settings?.name || 'Zafraan & Ember';
  const heroHeading = activeHomepage.heroTitle?.trim() || restaurantName;
  const heroBackdrop =
    activeHomepage.heroImageUrl?.trim() ||
    settings?.coverUrl?.trim() ||
    DEFAULT_AMBIENT_BANNER;
  const welcomeMessage =
    activeHomepage.welcomeMessage || 'Welcome to an Evening of Craft & Flavour';
  const introText = activeHomepage.introText || settings?.description || '';

  useEffect(() => {
    setBrokenImages({});
  }, [activeHomepage]);

  // Dynamic Page Title & Meta Sync
  useEffect(() => {
    document.title = `${restaurantName} — Official Website`;
    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc && (introText || welcomeMessage)) {
      metaDesc.setAttribute('content', introText || welcomeMessage);
    }
  }, [restaurantName, introText, welcomeMessage]);

  const enabledCards = useMemo(
    () =>
      [...(activeHomepage.cards || [])]
        .filter((c) => c.isEnabled)
        .sort((a, b) => a.order - b.order),
    [activeHomepage.cards]
  );

  if (loading) {
    return (
      <div
        className={`min-h-screen bg-[#FAF7F2] dark:bg-[var(--brand-bg,#0D0D0C)] text-[#1B1814] dark:text-[var(--brand-text,#F3ECE1)] ${grainClass}`}
      >
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-16 space-y-10 animate-pulse">
          <div className="h-14 w-64 mx-auto bg-[#C8B89A]/15" />
          <div className="h-4 w-80 mx-auto bg-[#C8B89A]/10" />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-4">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className={`aspect-[4/3] border border-[#C8B89A]/15 bg-[#141311]/50 ${radiusClass}`}
              />
            ))}
          </div>
        </div>
      </div>
    );
  }

  const renderCardVisual = (card: HomepageCard) => {
    const imgKey = `${card.id}:${card.imageUrl}`;
    const hasValidImg = Boolean(card.imageUrl) && !brokenImages[imgKey];
    const ctaText =
      card.buttonLabel?.trim() ||
      (card.destinationType === 'internal' ? 'View Menu' : 'Open Link');

    return (
      <>
        <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#191714] border-b border-[#8A7455]/20 dark:border-[color-mix(in_srgb,var(--brand-accent,#C8B89A)_18%,transparent)]">
          {hasValidImg ? (
            <img
              src={card.imageUrl}
              alt={card.title}
              referrerPolicy="no-referrer"
              onError={() =>
                setBrokenImages((prev) => ({ ...prev, [imgKey]: true }))
              }
              className="w-full h-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-[#1B1916] to-[#11100E] text-[var(--brand-accent,#C8B89A)]/60 px-4 text-center">
              <UtensilsCrossed className="w-7 h-7 mb-2" />
              <span className={`${headingClass} text-lg text-[#DFCFAF]`}>
                {card.title}
              </span>
            </div>
          )}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/55 via-black/10 to-transparent opacity-80 transition-opacity duration-200 group-hover:opacity-65" />
        </div>

        <div className="p-5 sm:p-6 flex-1 flex flex-col justify-between gap-4">
          <div className="space-y-1.5">
            <h2
              className={`${headingClass} text-2xl sm:text-[1.65rem] font-semibold leading-tight text-[#1B1814] dark:text-[var(--brand-text,#F3ECE1)] group-hover:text-[#7A5E3B] dark:group-hover:text-[var(--brand-accent,#DFCFAF)] transition-colors`}
            >
              {card.title}
            </h2>
            {card.description && (
              <p className="text-sm text-[#5B5247] dark:text-[#BFB4A2] leading-relaxed line-clamp-2">
                {card.description}
              </p>
            )}
          </div>

          <div className="pt-2 border-t border-[#8A7455]/15 dark:border-[color-mix(in_srgb,var(--brand-accent,#C8B89A)_18%,transparent)] flex items-center justify-between text-xs uppercase tracking-[0.16em] text-[#7A5E3B] dark:text-[var(--brand-accent,#C8B89A)] font-medium">
            <span>{ctaText}</span>
            {card.destinationType === 'external' ? (
              <ArrowUpRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            ) : (
              <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-1" />
            )}
          </div>
        </div>
      </>
    );
  };

  return (
    <div
      className={`min-h-screen bg-[#FAF7F2] dark:bg-[var(--brand-bg,#0D0D0C)] text-[#1B1814] dark:text-[var(--brand-text,#F3ECE1)] ${grainClass} transition-colors duration-200 flex flex-col`}
    >
      {/* Draft Preview Ribbon */}
      {isPreview && (
        <div className="sticky top-0 z-40 bg-[#1B1814] text-[#F3ECE1] border-b border-[#C8B89A]/40 px-4 py-2.5">
          <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm">
            <div className="flex items-center gap-2">
              <span className="font-medium text-[#DFCFAF]">Homepage Draft Preview</span>
              <span className="text-[#9D9281] hidden sm:inline">
                — Showing unpublished homepage cards &amp; welcome copy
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

      {/* Clean 3-Zone Top Bar */}
      <header className="border-b border-[#8A7455]/20 dark:border-[color-mix(in_srgb,var(--brand-accent,#C8B89A)_18%,transparent)] bg-[#FAF7F2]/90 dark:bg-[var(--brand-bg,#0D0D0C)]/90 backdrop-blur-xs">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => onNavigateInternal('/')}
            className={`${headingClass} text-xl font-semibold tracking-wide whitespace-nowrap shrink-0 truncate max-w-[200px] sm:max-w-xs text-left`}
          >
            {restaurantName}
          </button>

          <nav className="hidden md:flex items-center gap-6 text-xs uppercase tracking-widest text-[#6D6255] dark:text-[#BFB4A2]">
            <button
              type="button"
              onClick={() => onNavigateInternal('/')}
              className="text-[#1B1814] dark:text-[var(--brand-text,#F3ECE1)] font-medium whitespace-nowrap shrink-0"
            >
              Home
            </button>
            <button
              type="button"
              onClick={() => onNavigateInternal('/menu')}
              className="hover:text-[#1B1814] dark:hover:text-[var(--brand-text,#F3ECE1)] whitespace-nowrap shrink-0"
            >
              Online Menu
            </button>
            <a
              href="#visit-footer"
              className="hover:text-[#1B1814] dark:hover:text-[var(--brand-text,#F3ECE1)] whitespace-nowrap shrink-0"
            >
              Contact
            </a>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            {(settings?.allowThemeToggle ?? true) && (
              <button
                type="button"
                onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
                title={theme === 'dark' ? 'Switch to Light Theme' : 'Switch to Dark Theme'}
                aria-label="Toggle color theme"
                className={`p-2 border border-[#8A7455]/25 dark:border-[color-mix(in_srgb,var(--brand-accent,#C8B89A)_28%,transparent)] text-[#5B5247] dark:text-[var(--brand-accent,#C8B89A)] hover:border-[#8A7455]/60 transition-colors ${radiusClass}`}
              >
                {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigateInternal('/menu')}
              className={`px-4 py-2 text-xs uppercase tracking-wider font-medium bg-[#1B1814] dark:bg-[var(--brand-accent,#C8B89A)] text-[#FAF7F2] dark:text-[#0D0D0C] hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 ${radiusClass}`}
            >
              Online Menu
            </button>
          </div>
        </div>
      </header>

      {/* Editorial Welcome Header */}
      <section className="relative border-b border-[#8A7455]/25 dark:border-[color-mix(in_srgb,var(--brand-accent,#C8B89A)_22%,transparent)] overflow-hidden">
        <div className="absolute inset-0 pointer-events-none">
          <img
            src={heroBackdrop}
            alt=""
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover opacity-20 dark:opacity-35"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-[#FAF7F2]/75 via-[#FAF7F2]/90 to-[#FAF7F2] dark:from-[var(--brand-bg,#0D0D0C)]/65 dark:via-[var(--brand-bg,#0D0D0C)]/82 dark:to-[var(--brand-bg,#0D0D0C)]" />
        </div>

        <div className="relative max-w-4xl mx-auto px-4 sm:px-6 py-10 sm:py-14 text-center">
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
            {heroHeading}
          </h1>

          {welcomeMessage && (
            <p className="mt-3 text-xs sm:text-sm uppercase tracking-[0.2em] text-[#7A6A56] dark:text-[var(--brand-accent,#C8B89A)]">
              {welcomeMessage}
            </p>
          )}

          {activeHomepage.showIntro && introText && (
            <p className="mt-4 max-w-2xl mx-auto text-sm sm:text-base text-[#5B5247] dark:text-[#BFB4A2] leading-relaxed">
              {introText}
            </p>
          )}

          {(settings?.openingHours || settings?.address || settings?.phone) && (
            <div className="mt-6 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs sm:text-sm text-[#5B5247] dark:text-[var(--brand-accent,#C8B89A)]">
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
        </div>
      </section>

      {/* Customizable Link Hub Cards */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-10 sm:py-14">
        {enabledCards.length === 0 ? (
          <div
            className={`max-w-lg mx-auto text-center border border-[#8A7455]/30 dark:border-[color-mix(in_srgb,var(--brand-accent,#C8B89A)_25%,transparent)] bg-[#FAF7F2] dark:bg-[var(--brand-surface,#141311)] p-10 space-y-4 ${radiusClass}`}
          >
            <h2 className={`${headingClass} text-2xl font-semibold`}>
              Explore Our Dining Experience
            </h2>
            <p className="text-sm text-[#5B5247] dark:text-[#9D9281]">
              View our full culinary selection in our interactive digital menu.
            </p>
            <button
              type="button"
              onClick={() => onNavigateInternal('/menu')}
              className={`px-5 py-2.5 text-sm font-medium bg-[#1B1814] dark:bg-[var(--brand-accent,#C8B89A)] text-[#FAF7F2] dark:text-[#0D0D0C] ${radiusClass}`}
            >
              Open Online Menu
            </button>
          </div>
        ) : (
          <div
            className={`grid gap-5 sm:gap-7 ${
              enabledCards.length === 1
                ? 'grid-cols-1 max-w-xl mx-auto'
                : 'grid-cols-1 sm:grid-cols-2'
            }`}
          >
            {enabledCards.map((card) => {
              const cardClasses = `group text-left border border-[#8A7455]/30 dark:border-[color-mix(in_srgb,var(--brand-accent,#C8B89A)_28%,transparent)] hover:border-[#8A7455] dark:hover:border-[var(--brand-accent,#C8B89A)] bg-[#F5EFE5] dark:bg-[var(--brand-surface,#141311)] flex flex-col overflow-hidden transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-[var(--brand-accent,#C8B89A)] ${radiusClass}`;

              if (card.destinationType === 'internal') {
                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => onNavigateInternal(card.internalTarget || '/menu')}
                    className={cardClasses}
                  >
                    {renderCardVisual(card)}
                  </button>
                );
              }

              return (
                <a
                  key={card.id}
                  href={card.externalUrl || '#'}
                  target={card.openInNewTab ? '_blank' : undefined}
                  rel={card.openInNewTab ? 'noopener noreferrer' : undefined}
                  className={cardClasses}
                >
                  {renderCardVisual(card)}
                </a>
              );
            })}
          </div>
        )}
      </main>

      {/* Editorial Footer */}
      <footer
        id="visit-footer"
        className="border-t border-[#8A7455]/25 dark:border-[color-mix(in_srgb,var(--brand-accent,#C8B89A)_22%,transparent)] bg-[#F2ECE2] dark:bg-[#090908]"
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-1">
            <div className={`${headingClass} text-2xl font-semibold`}>{restaurantName}</div>
            {settings?.footerText && (
              <p className="text-xs sm:text-sm text-[#5B5247] dark:text-[#9D9281]">
                {settings.footerText}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs uppercase tracking-wider text-[#6D6255] dark:text-[#BFB4A2]">
            <button
              type="button"
              onClick={() => onNavigateInternal('/menu')}
              className="hover:text-[#1B1814] dark:hover:text-[var(--brand-text,#F3ECE1)]"
            >
              Online Menu
            </button>
            {settings?.instagramUrl && (
              <a
                href={settings.instagramUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-[#1B1814] dark:hover:text-[var(--brand-text,#F3ECE1)]"
              >
                Instagram
              </a>
            )}
            {settings?.facebookUrl && (
              <a
                href={settings.facebookUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-[#1B1814] dark:hover:text-[var(--brand-text,#F3ECE1)]"
              >
                Facebook
              </a>
            )}
            {settings?.websiteUrl && (
              <a
                href={settings.websiteUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-[#1B1814] dark:hover:text-[var(--brand-text,#F3ECE1)]"
              >
                Website
              </a>
            )}
            <button
              type="button"
              onClick={onNavigateAdmin}
              className="text-[#7A6A56] dark:text-[#8C8170] hover:text-[#1B1814] dark:hover:text-[var(--brand-accent,#C8B89A)] transition-colors"
            >
              Admin Portal
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
