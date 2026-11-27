import { DEFAULT_DISH_PLACEHOLDER, MenuItem } from '../types/menu';

interface MenuItemCardProps {
  item: MenuItem;
  currencySymbol: string;
  categoryName?: string;
  radiusClass?: string;
  headingClass?: string;
  onSelect: (item: MenuItem) => void;
}

export function formatPrice(amount: number, currencySymbol = 'Rs.'): string {
  const formatted = new Intl.NumberFormat('en-PK', {
    maximumFractionDigits: 0,
  }).format(amount);
  return `${currencySymbol} ${formatted}`;
}

export function MenuItemCard({
  item,
  currencySymbol,
  categoryName,
  radiusClass = 'rounded-none',
  headingClass = 'font-editorial',
  onSelect,
}: MenuItemCardProps) {
  const displayPrice =
    item.variations.length > 0
      ? Math.min(...item.variations.map((v) => v.price))
      : item.price;

  const hasRange =
    item.variations.length > 1 &&
    new Set(item.variations.map((v) => v.price)).size > 1;

  const editorialTags = [...item.labels, ...item.dietary].slice(0, 3);
  const imgSrc = item.imageUrl || DEFAULT_DISH_PLACEHOLDER;

  return (
    <button
      type="button"
      onClick={() => onSelect(item)}
      className={`group text-left w-full border transition-all duration-200 p-3.5 sm:p-4 flex gap-4 items-stretch print-break-avoid focus-visible:outline-2 focus-visible:outline-[var(--brand-accent,#C8B89A)] bg-[#FAF7F2] dark:bg-[var(--brand-surface,#141311)] border-[#8A7455]/25 dark:border-[color-mix(in_srgb,var(--brand-accent,#C8B89A)_25%,transparent)] hover:border-[#8A7455]/65 dark:hover:border-[var(--brand-accent,#C8B89A)] hover:-translate-y-0.5 ${radiusClass} ${
        !item.isAvailable ? 'opacity-70' : ''
      }`}
    >
      <div
        className={`relative w-26 h-26 sm:w-32 sm:h-32 shrink-0 overflow-hidden bg-[#1D1B18] border border-[#8A7455]/15 dark:border-[color-mix(in_srgb,var(--brand-accent,#C8B89A)_18%,transparent)] ${radiusClass}`}
      >
        <img
          src={imgSrc}
          alt={item.name}
          referrerPolicy="no-referrer"
          loading="lazy"
          className={`w-full h-full object-cover transition-transform duration-300 group-hover:scale-105 ${
            !item.isAvailable ? 'grayscale opacity-75' : ''
          }`}
        />
      </div>

      <div className="flex-1 min-w-0 flex flex-col justify-between py-0.5">
        <div>
          <div className="flex items-start justify-between gap-3">
            <h3
              className={`${headingClass} text-xl sm:text-[22px] font-semibold leading-snug text-[#1B1814] dark:text-[var(--brand-text,#F3ECE1)] group-hover:text-[#7A5E3B] dark:group-hover:text-[var(--brand-accent,#D8C7A8)] transition-colors`}
            >
              {item.name}
            </h3>
            <div className="text-right shrink-0">
              <div className="font-numeric text-sm sm:text-[15px] font-medium text-[#6B5335] dark:text-[var(--brand-accent,#D8C7A8)] whitespace-nowrap">
                {hasRange ? 'From ' : ''}
                {formatPrice(displayPrice, currencySymbol)}
              </div>
              {item.compareAtPrice > displayPrice && (
                <div className="font-numeric text-xs text-[#8C8170] line-through whitespace-nowrap">
                  {formatPrice(item.compareAtPrice, currencySymbol)}
                </div>
              )}
            </div>
          </div>

          {item.subtitle && (
            <p className="text-xs sm:text-[13px] text-[#6D6255] dark:text-[#BFB4A2] mt-0.5 line-clamp-1">
              {item.subtitle}
            </p>
          )}

          {item.description && (
            <p className="text-xs sm:text-[13px] text-[#5B5247] dark:text-[#9D9281] mt-1.5 line-clamp-2 leading-relaxed">
              {item.description}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-2.5 text-[11px] tracking-wide uppercase text-[#7A6A56] dark:text-[var(--brand-accent,#B9A789)]">
          {item.isSample && (
            <span className="text-[#8A7455] dark:text-[var(--brand-accent,#DFCFAF)] font-semibold">
              SAMPLE
            </span>
          )}
          {item.isSample &&
            (!item.isAvailable || editorialTags.length > 0 || item.variations.length > 0) && (
              <span aria-hidden="true">·</span>
            )}
          {!item.isAvailable && (
            <span className="text-red-600 dark:text-red-400 font-medium">Unavailable</span>
          )}
          {!item.isAvailable && (editorialTags.length > 0 || categoryName) && (
            <span aria-hidden="true">·</span>
          )}
          {editorialTags.map((tag, idx) => (
            <span key={tag} className="inline-flex items-center gap-2">
              {idx > 0 && <span aria-hidden="true">·</span>}
              <span>{tag}</span>
            </span>
          ))}
          {item.variations.length > 0 && (
            <>
              {(editorialTags.length > 0 || !item.isAvailable) && (
                <span aria-hidden="true">·</span>
              )}
              <span>{item.variations.length} portions</span>
            </>
          )}
        </div>
      </div>
    </button>
  );
}
