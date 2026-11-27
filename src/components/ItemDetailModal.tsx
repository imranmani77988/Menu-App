import { useEffect, useState } from 'react';
import { MessageCircle, X } from 'lucide-react';
import { DEFAULT_DISH_PLACEHOLDER, MenuItem } from '../types/menu';
import { formatPrice } from './MenuItemCard';

interface ItemDetailModalProps {
  item: MenuItem | null;
  categoryName?: string;
  currencySymbol: string;
  restaurantName: string;
  whatsappNumber?: string;
  onClose: () => void;
}

export function ItemDetailModal({
  item,
  categoryName,
  currencySymbol,
  restaurantName,
  whatsappNumber,
  onClose,
}: ItemDetailModalProps) {
  const [selectedVarId, setSelectedVarId] = useState<string>('');
  const [selectedAddonIds, setSelectedAddonIds] = useState<string[]>([]);

  useEffect(() => {
    if (!item) return;
    setSelectedVarId(item.variations[0]?.id ?? '');
    setSelectedAddonIds([]);
  }, [item]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    if (item) {
      window.addEventListener('keydown', onKeyDown);
    }
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [item, onClose]);

  if (!item) return null;

  const activeVariation = item.variations.find((v) => v.id === selectedVarId) || null;
  const basePrice = activeVariation ? activeVariation.price : item.price;
  const addonsTotal = item.addons
    .filter((a) => selectedAddonIds.includes(a.id))
    .reduce((sum, a) => sum + a.price, 0);
  const totalPrice = basePrice + addonsTotal;

  const toggleAddon = (id: string) => {
    setSelectedAddonIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const cleanWhatsapp = (whatsappNumber || '').replace(/[^0-9]/g, '');
  const buildWhatsappHref = () => {
    const chosenAddons = item.addons
      .filter((a) => selectedAddonIds.includes(a.id))
      .map((a) => a.name);
    const lines = [
      `Hello ${restaurantName || 'Team'}, I would like to order:`,
      `• ${item.name}${activeVariation ? ` (${activeVariation.name})` : ''}`,
      chosenAddons.length > 0 ? `• Add-ons: ${chosenAddons.join(', ')}` : '',
      `• Price: ${formatPrice(totalPrice, currencySymbol)}`,
    ].filter(Boolean);
    return `https://wa.me/${cleanWhatsapp}?text=${encodeURIComponent(lines.join('\n'))}`;
  };

  const allMeta = [categoryName, ...item.labels, ...item.dietary].filter(Boolean);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-xs sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-xl bg-[#FAF7F2] dark:bg-[#141311] border border-[#8A7455]/35 dark:border-[#C8B89A]/30 text-[#1B1814] dark:text-[#F3ECE1] shadow-2xl max-h-[92vh] flex flex-col overflow-hidden"
      >
        {/* Dish Hero Photo */}
        <div className="relative h-56 sm:h-72 bg-[#1A1816] shrink-0 overflow-hidden">
          <img
            src={item.imageUrl || DEFAULT_DISH_PLACEHOLDER}
            alt={item.name}
            referrerPolicy="no-referrer"
            className={`w-full h-full object-cover ${!item.isAvailable ? 'grayscale opacity-75' : ''}`}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/30 pointer-events-none" />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dish details"
            className="absolute top-3.5 right-3.5 w-9 h-9 flex items-center justify-center bg-[#0D0D0C]/80 border border-[#C8B89A]/40 text-[#F3ECE1] hover:bg-[#0D0D0C] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="p-5 sm:p-7 overflow-y-auto space-y-5">
          <div>
            {allMeta.length > 0 && (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] uppercase tracking-widest text-[#7A6A56] dark:text-[#C8B89A] mb-2">
                {allMeta.map((tag, idx) => (
                  <span key={`${tag}_${idx}`} className="inline-flex items-center gap-2">
                    {idx > 0 && <span aria-hidden="true">·</span>}
                    <span>{tag}</span>
                  </span>
                ))}
              </div>
            )}

            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="font-editorial text-3xl font-semibold leading-tight text-balance">
                  {item.name}
                </h2>
                {item.subtitle && (
                  <p className="text-sm text-[#6D6255] dark:text-[#BFB4A2] mt-1">
                    {item.subtitle}
                  </p>
                )}
              </div>
              <div className="text-right shrink-0">
                <div className="font-numeric text-xl font-semibold text-[#6B5335] dark:text-[#DFCFAF]">
                  {formatPrice(totalPrice, currencySymbol)}
                </div>
                {item.compareAtPrice > basePrice && (
                  <div className="font-numeric text-xs text-[#8C8170] line-through">
                    {formatPrice(item.compareAtPrice, currencySymbol)}
                  </div>
                )}
              </div>
            </div>

            {!item.isAvailable && (
              <p className="mt-2 text-xs uppercase tracking-wider text-red-600 dark:text-red-400 font-medium">
                Currently Unavailable
              </p>
            )}
          </div>

          {item.description && (
            <p className="text-sm text-[#4D453B] dark:text-[#C5BBAE] leading-relaxed border-t border-[#8A7455]/20 dark:border-[#C8B89A]/15 pt-4">
              {item.description}
            </p>
          )}

          {/* Variations / Sizes / Portions */}
          {item.variations.length > 0 && (
            <div className="border-t border-[#8A7455]/20 dark:border-[#C8B89A]/15 pt-4">
              <h4 className="text-xs uppercase tracking-widest text-[#7A6A56] dark:text-[#C8B89A] mb-2.5">
                Select Size / Portion
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {item.variations.map((v) => {
                  const selected = v.id === selectedVarId;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => setSelectedVarId(v.id)}
                      className={`flex items-center justify-between px-3.5 py-2.5 border text-sm transition-colors ${
                        selected
                          ? 'border-[#7A5E3B] dark:border-[#C8B89A] bg-[#7A5E3B]/10 dark:bg-[#C8B89A]/15 text-[#1B1814] dark:text-[#F3ECE1]'
                          : 'border-[#8A7455]/25 dark:border-[#C8B89A]/20 text-[#5B5247] dark:text-[#BFB4A2] hover:border-[#8A7455]/50 dark:hover:border-[#C8B89A]/45'
                      }`}
                    >
                      <span className="truncate pr-2">{v.name}</span>
                      <span className="font-numeric text-xs font-medium shrink-0">
                        {formatPrice(v.price, currencySymbol)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Optional Add-ons */}
          {item.addons.length > 0 && (
            <div className="border-t border-[#8A7455]/20 dark:border-[#C8B89A]/15 pt-4">
              <h4 className="text-xs uppercase tracking-widest text-[#7A6A56] dark:text-[#C8B89A] mb-2.5">
                Optional Add-Ons
              </h4>
              <div className="space-y-2">
                {item.addons.map((addon) => {
                  const checked = selectedAddonIds.includes(addon.id);
                  return (
                    <label
                      key={addon.id}
                      className={`flex items-center justify-between px-3.5 py-2.5 border text-sm cursor-pointer transition-colors ${
                        checked
                          ? 'border-[#7A5E3B] dark:border-[#C8B89A] bg-[#7A5E3B]/10 dark:bg-[#C8B89A]/15'
                          : 'border-[#8A7455]/25 dark:border-[#C8B89A]/20 hover:border-[#8A7455]/50 dark:hover:border-[#C8B89A]/45'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleAddon(addon.id)}
                          className="accent-[#C8B89A]"
                        />
                        <span>{addon.name}</span>
                      </span>
                      <span className="font-numeric text-xs text-[#6B5335] dark:text-[#C8B89A]">
                        + {formatPrice(addon.price, currencySymbol)}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {/* Optional Allergen Info */}
          {item.allergens.length > 0 && (
            <div className="border-t border-[#8A7455]/20 dark:border-[#C8B89A]/15 pt-4 text-xs text-[#6D6255] dark:text-[#9D9281]">
              <span className="uppercase tracking-wider font-medium text-[#7A6A56] dark:text-[#C8B89A]">
                Allergens:{' '}
              </span>
              {item.allergens.join(', ')}
            </div>
          )}
        </div>

        {/* Footer Action */}
        <div className="px-5 sm:px-7 py-4 border-t border-[#8A7455]/25 dark:border-[#C8B89A]/20 bg-[#F2ECE2] dark:bg-[#100F0E] flex items-center justify-between gap-4">
          <div>
            <span className="block text-[11px] uppercase tracking-wider text-[#7A6A56] dark:text-[#9D9281]">
              Item Total
            </span>
            <span className="font-numeric text-lg font-semibold">
              {formatPrice(totalPrice, currencySymbol)}
            </span>
          </div>

          {cleanWhatsapp && item.isAvailable ? (
            <a
              href={buildWhatsappHref()}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium bg-[#1B1814] dark:bg-[#C8B89A] text-[#FAF7F2] dark:text-[#0D0D0C] hover:opacity-90 transition-opacity whitespace-nowrap"
            >
              <MessageCircle className="w-4 h-4" />
              Order via WhatsApp
            </a>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 text-sm border border-[#8A7455]/40 dark:border-[#C8B89A]/40 hover:bg-black/5 dark:hover:bg-white/5 transition-colors whitespace-nowrap"
            >
              Close Details
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
