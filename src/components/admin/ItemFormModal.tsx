import React, { useEffect, useState } from 'react';
import { ImagePlus, Images, Plus, Trash2, X } from 'lucide-react';
import {
  DEFAULT_DISH_PLACEHOLDER,
  ItemAddon,
  ItemVariation,
  MediaAsset,
  MenuCategory,
  MenuItem,
  PRESET_ALLERGENS,
  PRESET_DIETARY,
  PRESET_LABELS,
} from '../../types/menu';
import { createMenuItem, updateMenuItem } from '../../lib/apiClient';
import { useToast } from '../ToastProvider';
import { ImageCropModal } from '../ImageCropModal';
import { MediaPickerModal } from './MediaPickerModal';

interface ItemFormModalProps {
  open: boolean;
  item: MenuItem | null;
  categories: MenuCategory[];
  media?: MediaAsset[];
  defaultCategoryId?: string;
  nextOrder: number;
  currencySymbol: string;
  hasSamples: boolean;
  onSaved: () => Promise<void>;
  onClose: () => void;
}

export function ItemFormModal({
  open,
  item,
  categories,
  media = [],
  defaultCategoryId,
  nextOrder,
  currencySymbol,
  hasSamples,
  onSaved,
  onClose,
}: ItemFormModalProps) {
  const { notify } = useToast();

  const [name, setName] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [price, setPrice] = useState('');
  const [compareAtPrice, setCompareAtPrice] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [labels, setLabels] = useState<string[]>([]);
  const [customLabel, setCustomLabel] = useState('');
  const [dietary, setDietary] = useState<string[]>([]);
  const [allergens, setAllergens] = useState<string[]>([]);
  const [variations, setVariations] = useState<ItemVariation[]>([]);
  const [addons, setAddons] = useState<ItemAddon[]>([]);
  const [isBestseller, setIsBestseller] = useState(false);
  const [isPopular, setIsPopular] = useState(false);
  const [isRecommended, setIsRecommended] = useState(false);
  const [isSpecialOffer, setIsSpecialOffer] = useState(false);
  const [isAvailable, setIsAvailable] = useState(true);
  const [isVisible, setIsVisible] = useState(true);
  const [clearSamplesOnAdd, setClearSamplesOnAdd] = useState(true);

  const [saving, setSaving] = useState(false);
  const [cropOpen, setCropOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (item) {
      setName(item.name);
      setSubtitle(item.subtitle || '');
      setDescription(item.description || '');
      setCategoryId(item.categoryId);
      setPrice(String(item.price));
      setCompareAtPrice(item.compareAtPrice ? String(item.compareAtPrice) : '');
      setImageUrl(item.imageUrl || '');
      setLabels(item.labels || []);
      setDietary(item.dietary || []);
      setAllergens(item.allergens || []);
      setVariations(item.variations || []);
      setAddons(item.addons || []);
      setIsBestseller(item.isBestseller);
      setIsPopular(item.isPopular);
      setIsRecommended(item.isRecommended);
      setIsSpecialOffer(item.isSpecialOffer);
      setIsAvailable(item.isAvailable);
      setIsVisible(item.isVisible);
    } else {
      setName('');
      setSubtitle('');
      setDescription('');
      setCategoryId(defaultCategoryId || categories[0]?.id || '');
      setPrice('');
      setCompareAtPrice('');
      setImageUrl('');
      setLabels([]);
      setDietary([]);
      setAllergens([]);
      setVariations([]);
      setAddons([]);
      setIsBestseller(false);
      setIsPopular(false);
      setIsRecommended(false);
      setIsSpecialOffer(false);
      setIsAvailable(true);
      setIsVisible(true);
      setClearSamplesOnAdd(true);
    }
    setCustomLabel('');
  }, [open, item, categories, defaultCategoryId]);

  if (!open) return null;

  const toggleArr = (list: string[], setList: (v: string[]) => void, val: string, max: number) => {
    if (list.includes(val)) {
      setList(list.filter((x) => x !== val));
    } else if (list.length < max) {
      setList([...list, val]);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!categoryId) {
      notify('Please create or select a category first.', 'error');
      return;
    }
    if (!name.trim()) {
      notify('Dish name is required.', 'error');
      return;
    }
    const numPrice = Number(price || 0);
    if (Number.isNaN(numPrice) || numPrice < 0) {
      notify('Please enter a valid price.', 'error');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        categoryId,
        name: name.trim(),
        subtitle: subtitle.trim(),
        description: description.trim(),
        price: numPrice,
        compareAtPrice: Number(compareAtPrice || 0) || 0,
        imageUrl,
        labels,
        dietary,
        allergens,
        variations,
        addons,
        isBestseller,
        isPopular,
        isRecommended,
        isSpecialOffer,
        isAvailable,
        isVisible,
        order: item ? item.order : nextOrder,
      };

      if (item) {
        await updateMenuItem(item.id, payload);
      } else {
        await createMenuItem({ ...payload, autoClearSamples: clearSamplesOnAdd });
      }
      await onSaved();
      notify(item ? `"${name.trim()}" updated.` : `"${name.trim()}" added to menu.`);
      onClose();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save menu item.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xs p-3 sm:p-4">
        <div className="w-full max-w-3xl bg-[#151412] border border-[#C8B89A]/30 text-[#F2ECE1] shadow-2xl max-h-[94vh] flex flex-col">
          <div className="flex items-center justify-between px-6 py-4 border-b border-[#C8B89A]/20">
            <h3 className="font-editorial text-2xl font-semibold">
              {item ? `Edit Dish — ${item.name}` : 'Add New Menu Item'}
            </h3>
            <button
              type="button"
              onClick={onClose}
              className="text-[#9D9281] hover:text-[#F2ECE1] p-1"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-6">
            {!item && hasSamples && (
              <label className="flex items-center gap-2.5 p-3 border border-[#C8B89A]/25 bg-[#1B1917] text-xs text-[#D8CEBE] cursor-pointer">
                <input
                  type="checkbox"
                  checked={clearSamplesOnAdd}
                  onChange={(e) => setClearSamplesOnAdd(e.target.checked)}
                  className="accent-[#C8B89A]"
                />
                <span>
                  Automatically clear untouched SAMPLE demo items when saving my real item (recommended so sample items never mix with your real menu).
                </span>
              </label>
            )}

            <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
              <div className="md:col-span-4 space-y-2.5">
                <label className="block text-xs uppercase tracking-wider text-[#B8AE9E]">
                  Food Picture
                </label>
                <div className="aspect-[4/3] border border-[#C8B89A]/25 bg-[#1B1917] overflow-hidden">
                  <img
                    src={imageUrl || DEFAULT_DISH_PLACEHOLDER}
                    alt="Dish preview"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setCropOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-[#C8B89A]/35 text-[#F2ECE1] hover:bg-white/5"
                  >
                    <ImagePlus className="w-3.5 h-3.5" />
                    {imageUrl ? 'Replace Photo' : 'Upload Photo'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPickerOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-[#C8B89A]/25 text-[#D8CEBE] hover:bg-white/5"
                  >
                    <Images className="w-3.5 h-3.5" />
                    Library
                  </button>
                  {imageUrl && (
                    <button
                      type="button"
                      onClick={() => setImageUrl('')}
                      className="px-3 py-1.5 text-xs border border-red-400/30 text-red-300 hover:bg-red-950/30"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>

              <div className="md:col-span-8 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs uppercase tracking-wider text-[#B8AE9E] mb-1.5">
                      Dish Name *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Peshawari Lamb Chops"
                      className="w-full px-3.5 py-2.5 text-sm bg-[#1B1917] border border-[#C8B89A]/25 text-[#F2ECE1] focus:outline-none focus:border-[#C8B89A]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs uppercase tracking-wider text-[#B8AE9E] mb-1.5">
                      Category *
                    </label>
                    <select
                      required
                      value={categoryId}
                      onChange={(e) => setCategoryId(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm bg-[#1B1917] border border-[#C8B89A]/25 text-[#F2ECE1] focus:outline-none focus:border-[#C8B89A]"
                    >
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs uppercase tracking-wider text-[#B8AE9E] mb-1.5">
                    Subtitle (Optional)
                  </label>
                  <input
                    type="text"
                    maxLength={160}
                    value={subtitle}
                    onChange={(e) => setSubtitle(e.target.value)}
                    placeholder="e.g. Slow-grilled over charcoal with crushed coriander"
                    className="w-full px-3.5 py-2.5 text-sm bg-[#1B1917] border border-[#C8B89A]/25 text-[#F2ECE1] focus:outline-none focus:border-[#C8B89A]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs uppercase tracking-wider text-[#B8AE9E] mb-1.5">
                      Price ({currencySymbol}) *
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      required
                      value={price}
                      onChange={(e) => setPrice(e.target.value)}
                      placeholder="1450"
                      className="w-full px-3.5 py-2.5 text-sm font-numeric bg-[#1B1917] border border-[#C8B89A]/25 text-[#F2ECE1] focus:outline-none focus:border-[#C8B89A]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs uppercase tracking-wider text-[#B8AE9E] mb-1.5">
                      Original Price (Optional)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={compareAtPrice}
                      onChange={(e) => setCompareAtPrice(e.target.value)}
                      placeholder="For strike-through offers"
                      className="w-full px-3.5 py-2.5 text-sm font-numeric bg-[#1B1917] border border-[#C8B89A]/25 text-[#F2ECE1] focus:outline-none focus:border-[#C8B89A]"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs uppercase tracking-wider text-[#B8AE9E] mb-1.5">
                Full Description
              </label>
              <textarea
                rows={3}
                maxLength={800}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe key ingredients, preparation style, and serving notes..."
                className="w-full px-3.5 py-2.5 text-sm bg-[#1B1917] border border-[#C8B89A]/25 text-[#F2ECE1] focus:outline-none focus:border-[#C8B89A]"
              />
            </div>

            <div className="border-t border-[#C8B89A]/15 pt-4 grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isAvailable}
                  onChange={(e) => setIsAvailable(e.target.checked)}
                  className="accent-[#C8B89A]"
                />
                <span>Available (In Stock)</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isVisible}
                  onChange={(e) => setIsVisible(e.target.checked)}
                  className="accent-[#C8B89A]"
                />
                <span>Visible on Menu</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isBestseller}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setIsBestseller(checked);
                    if (checked && !labels.includes('Bestseller')) {
                      setLabels((prev) => [...prev.slice(0, 7), 'Bestseller']);
                    }
                  }}
                  className="accent-[#C8B89A]"
                />
                <span>Bestseller Section</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isRecommended}
                  onChange={(e) => setIsRecommended(e.target.checked)}
                  className="accent-[#C8B89A]"
                />
                <span>Chef&apos;s Recommended</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isPopular}
                  onChange={(e) => setIsPopular(e.target.checked)}
                  className="accent-[#C8B89A]"
                />
                <span>Popular Dish</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isSpecialOffer}
                  onChange={(e) => setIsSpecialOffer(e.target.checked)}
                  className="accent-[#C8B89A]"
                />
                <span>Special Offer</span>
              </label>
            </div>

            <div className="border-t border-[#C8B89A]/15 pt-4 space-y-2.5">
              <label className="block text-xs uppercase tracking-wider text-[#B8AE9E]">
                Dish Labels (Max 8)
              </label>
              <div className="flex flex-wrap gap-2">
                {PRESET_LABELS.map((lbl) => {
                  const active = labels.includes(lbl);
                  return (
                    <button
                      key={lbl}
                      type="button"
                      onClick={() => toggleArr(labels, setLabels, lbl, 8)}
                      className={`px-3 py-1.5 text-xs border transition-colors ${
                        active
                          ? 'border-[#C8B89A] bg-[#C8B89A]/20 text-[#F2ECE1]'
                          : 'border-[#C8B89A]/20 text-[#9D9281] hover:border-[#C8B89A]/50'
                      }`}
                    >
                      {lbl}
                    </button>
                  );
                })}
              </div>
              <div className="flex gap-2 max-w-xs pt-1">
                <input
                  type="text"
                  value={customLabel}
                  onChange={(e) => setCustomLabel(e.target.value)}
                  placeholder="Custom label..."
                  className="flex-1 px-3 py-1.5 text-xs bg-[#1B1917] border border-[#C8B89A]/25 text-[#F2ECE1]"
                />
                <button
                  type="button"
                  onClick={() => {
                    const t = customLabel.trim();
                    if (t && !labels.includes(t) && labels.length < 8) {
                      setLabels([...labels, t]);
                      setCustomLabel('');
                    }
                  }}
                  className="px-3 py-1.5 text-xs border border-[#C8B89A]/35 text-[#C8B89A]"
                >
                  Add
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 border-t border-[#C8B89A]/15 pt-4">
              <div>
                <label className="block text-xs uppercase tracking-wider text-[#B8AE9E] mb-2">
                  Dietary Information
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {PRESET_DIETARY.map((d) => {
                    const active = dietary.includes(d);
                    return (
                      <button
                        key={d}
                        type="button"
                        onClick={() => toggleArr(dietary, setDietary, d, 6)}
                        className={`px-2.5 py-1 text-xs border transition-colors ${
                          active
                            ? 'border-[#C8B89A] bg-[#C8B89A]/20 text-[#F2ECE1]'
                            : 'border-[#C8B89A]/20 text-[#9D9281]'
                        }`}
                      >
                        {d}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs uppercase tracking-wider text-[#B8AE9E] mb-2">
                  Allergen Notice
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {PRESET_ALLERGENS.map((a) => {
                    const active = allergens.includes(a);
                    return (
                      <button
                        key={a}
                        type="button"
                        onClick={() => toggleArr(allergens, setAllergens, a, 10)}
                        className={`px-2.5 py-1 text-xs border transition-colors ${
                          active
                            ? 'border-amber-400/60 bg-amber-500/15 text-amber-200'
                            : 'border-[#C8B89A]/20 text-[#9D9281]'
                        }`}
                      >
                        {a}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="border-t border-[#C8B89A]/15 pt-4 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-xs uppercase tracking-wider text-[#B8AE9E]">
                    Portions / Size Variations (Optional)
                  </h4>
                  <p className="text-xs text-[#8C8170]">
                    e.g. Half Karahi / Full Karahi or Regular / Large
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setVariations([
                      ...variations,
                      { id: `var_${Date.now()}`, name: '', price: Number(price) || 0 },
                    ])
                  }
                  disabled={variations.length >= 12}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs border border-[#C8B89A]/35 text-[#C8B89A] hover:bg-white/5"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Portion
                </button>
              </div>
              {variations.map((v, idx) => (
                <div key={v.id} className="flex items-center gap-2">
                  <input
                    type="text"
                    placeholder="Portion name (e.g. Full 1kg)"
                    value={v.name}
                    onChange={(e) => {
                      const next = [...variations];
                      next[idx] = { ...v, name: e.target.value };
                      setVariations(next);
                    }}
                    className="flex-1 px-3 py-2 text-sm bg-[#1B1917] border border-[#C8B89A]/25 text-[#F2ECE1]"
                  />
                  <input
                    type="number"
                    min="0"
                    placeholder="Price"
                    value={v.price}
                    onChange={(e) => {
                      const next = [...variations];
                      next[idx] = { ...v, price: Number(e.target.value) || 0 };
                      setVariations(next);
                    }}
                    className="w-32 px-3 py-2 text-sm font-numeric bg-[#1B1917] border border-[#C8B89A]/25 text-[#F2ECE1]"
                  />
                  <button
                    type="button"
                    onClick={() => setVariations(variations.filter((_, i) => i !== idx))}
                    aria-label="Remove portion"
                    className="p-2 text-red-400 hover:bg-red-950/30 border border-red-400/25"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>

            <div className="border-t border-[#C8B89A]/15 pt-4 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-xs uppercase tracking-wider text-[#B8AE9E]">
                    Optional Add-ons &amp; Extras
                  </h4>
                  <p className="text-xs text-[#8C8170]">e.g. Extra Cheese, Garlic Naan, Raita</p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setAddons([...addons, { id: `add_${Date.now()}`, name: '', price: 0 }])
                  }
                  disabled={addons.length >= 15}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs border border-[#C8B89A]/35 text-[#C8B89A] hover:bg-white/5"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Extra
                </button>
              </div>
              {addons.map((a, idx) => (
                <div key={a.id} className="flex items-center gap-2">
                  <input
                    type="text"
                    placeholder="Add-on name"
                    value={a.name}
                    onChange={(e) => {
                      const next = [...addons];
                      next[idx] = { ...a, name: e.target.value };
                      setAddons(next);
                    }}
                    className="flex-1 px-3 py-2 text-sm bg-[#1B1917] border border-[#C8B89A]/25 text-[#F2ECE1]"
                  />
                  <input
                    type="number"
                    min="0"
                    placeholder="Price"
                    value={a.price}
                    onChange={(e) => {
                      const next = [...addons];
                      next[idx] = { ...a, price: Number(e.target.value) || 0 };
                      setAddons(next);
                    }}
                    className="w-32 px-3 py-2 text-sm font-numeric bg-[#1B1917] border border-[#C8B89A]/25 text-[#F2ECE1]"
                  />
                  <button
                    type="button"
                    onClick={() => setAddons(addons.filter((_, i) => i !== idx))}
                    aria-label="Remove add-on"
                    className="p-2 text-red-400 hover:bg-red-950/30 border border-red-400/25"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-3 pt-4 border-t border-[#C8B89A]/20">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm border border-[#C8B89A]/25 text-[#D8CEBE] hover:bg-white/5"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-6 py-2 text-sm font-medium bg-[#C8B89A] text-[#0D0D0C] hover:bg-[#DFCFAF] disabled:opacity-50"
              >
                {saving ? 'Saving...' : item ? 'Save Dish Changes' : 'Add Dish to Menu'}
              </button>
            </div>
          </form>
        </div>
      </div>

      <ImageCropModal
        open={cropOpen}
        title="Upload & Adjust Dish Photo"
        usage="item"
        defaultAspect={4 / 3}
        onClose={() => setCropOpen(false)}
        onSaved={(asset) => setImageUrl(asset.url)}
      />

      <MediaPickerModal
        open={pickerOpen}
        media={media}
        title="Choose Dish Photo"
        selectedUrl={imageUrl}
        onClose={() => setPickerOpen(false)}
        onSelect={(asset) => setImageUrl(asset.url)}
      />
    </>
  );
}
