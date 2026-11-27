import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Edit3,
  Eye,
  EyeOff,
  FolderInput,
  Plus,
  Search,
  Star,
  Trash2,
} from 'lucide-react';
import {
  DEFAULT_DISH_PLACEHOLDER,
  MediaAsset,
  MenuCategory,
  MenuItem,
} from '../../types/menu';
import {
  bulkUpdateAdminItems,
  createMenuItem,
  deleteAdminMenuItem,
  reorderAdminItems,
  updateMenuItem,
} from '../../lib/apiClient';
import { formatPrice } from '../MenuItemCard';
import { useToast } from '../ToastProvider';
import { ConfirmModal } from '../ConfirmModal';
import { ItemFormModal } from './ItemFormModal';

interface MenuItemManagerProps {
  categories: MenuCategory[];
  items: MenuItem[];
  media?: MediaAsset[];
  currencySymbol: string;
  onRefresh: () => Promise<void>;
  openCreateSignal?: number;
  externalEditItem?: MenuItem | null;
  onClearExternalEdit?: () => void;
}

export function MenuItemManager({
  categories,
  items,
  media = [],
  currencySymbol,
  onRefresh,
  openCreateSignal = 0,
  externalEditItem = null,
  onClearExternalEdit,
}: MenuItemManagerProps) {
  const { notify } = useToast();
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<
    'order' | 'name' | 'category' | 'price-asc' | 'price-desc'
  >('order');

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [moveTargetCatId, setMoveTargetCatId] = useState<string>('');
  const [movingBulk, setMovingBulk] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<MenuItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MenuItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [editingPriceId, setEditingPriceId] = useState<string | null>(null);
  const [inlinePrice, setInlinePrice] = useState<string>('');
  const [busyId, setBusyId] = useState<string | null>(null);

  React.useEffect(() => {
    if (openCreateSignal > 0) {
      setEditingItem(null);
      setFormOpen(true);
    }
  }, [openCreateSignal]);

  React.useEffect(() => {
    if (externalEditItem) {
      setEditingItem(externalEditItem);
      setFormOpen(true);
      onClearExternalEdit?.();
    }
  }, [externalEditItem, onClearExternalEdit]);

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories]
  );

  const hasSamples = useMemo(() => items.some((i) => Boolean(i.isSample)), [items]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = items.filter((item) => {
      if (categoryFilter !== 'all' && item.categoryId !== categoryFilter) return false;
      if (statusFilter === 'available' && !item.isAvailable) return false;
      if (statusFilter === 'unavailable' && item.isAvailable) return false;
      if (statusFilter === 'hidden' && item.isVisible) return false;
      if (statusFilter === 'bestseller' && !item.isBestseller) return false;
      if (statusFilter === 'sample' && !item.isSample) return false;
      if (q && !`${item.name} ${item.subtitle}`.toLowerCase().includes(q)) return false;
      return true;
    });

    if (sortBy === 'name') return [...list].sort((a, b) => a.name.localeCompare(b.name));
    if (sortBy === 'category') {
      return [...list].sort((a, b) => {
        const ca = categoryMap.get(a.categoryId) || '';
        const cb = categoryMap.get(b.categoryId) || '';
        const cmp = ca.localeCompare(cb);
        return cmp !== 0 ? cmp : a.name.localeCompare(b.name);
      });
    }
    if (sortBy === 'price-asc') return [...list].sort((a, b) => a.price - b.price);
    if (sortBy === 'price-desc') return [...list].sort((a, b) => b.price - a.price);
    return [...list].sort((a, b) => a.order - b.order);
  }, [items, search, categoryFilter, statusFilter, sortBy, categoryMap]);

  const toggleFlag = async (
    item: MenuItem,
    field: 'isAvailable' | 'isVisible' | 'isBestseller'
  ) => {
    setBusyId(item.id);
    try {
      await updateMenuItem(item.id, {
        [field]: !item[field],
        keepSample: Boolean(item.isSample),
      });
      await onRefresh();
      notify(`Updated "${item.name}".`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Update failed.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const moveSingleItemCategory = async (item: MenuItem, nextCategoryId: string) => {
    if (!nextCategoryId || nextCategoryId === item.categoryId) return;
    setBusyId(item.id);
    try {
      await updateMenuItem(item.id, {
        categoryId: nextCategoryId,
        keepSample: Boolean(item.isSample),
      });
      await onRefresh();
      notify(`Moved "${item.name}" to ${categoryMap.get(nextCategoryId) || 'category'}.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Move failed.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleBulkMoveCategory = async () => {
    if (selectedIds.length === 0 || !moveTargetCatId) return;
    setMovingBulk(true);
    try {
      await bulkUpdateAdminItems(
        selectedIds.map((id) => ({ id, patch: { categoryId: moveTargetCatId } }))
      );
      await onRefresh();
      notify(
        `Moved ${selectedIds.length} item(s) to "${categoryMap.get(moveTargetCatId) || 'category'}".`
      );
      setSelectedIds([]);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to move items.', 'error');
    } finally {
      setMovingBulk(false);
    }
  };

  const commitInlinePrice = async (item: MenuItem) => {
    const val = Number(inlinePrice);
    setEditingPriceId(null);
    if (Number.isNaN(val) || val < 0 || val === item.price) return;
    setBusyId(item.id);
    try {
      await updateMenuItem(item.id, {
        price: val,
        keepSample: Boolean(item.isSample),
      });
      await onRefresh();
      notify(`Price updated for "${item.name}".`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Price update failed.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const duplicateItem = async (item: MenuItem) => {
    setBusyId(item.id);
    try {
      await createMenuItem({
        categoryId: item.categoryId,
        name: `${item.name} (Copy)`,
        subtitle: item.subtitle,
        description: item.description,
        price: item.price,
        compareAtPrice: item.compareAtPrice,
        imageUrl: item.imageUrl,
        labels: item.labels,
        dietary: item.dietary,
        allergens: item.allergens,
        variations: item.variations,
        addons: item.addons,
        isBestseller: item.isBestseller,
        isPopular: item.isPopular,
        isRecommended: item.isRecommended,
        isSpecialOffer: item.isSpecialOffer,
        isAvailable: item.isAvailable,
        isVisible: item.isVisible,
        order: items.length,
        autoClearSamples: false,
      });
      await onRefresh();
      notify(`Duplicated "${item.name}".`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Duplicate failed.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const moveOrder = async (idx: number, direction: -1 | 1) => {
    const target = idx + direction;
    if (target < 0 || target >= filtered.length) return;
    const copy = [...items].sort((a, b) => a.order - b.order);
    const aId = filtered[idx].id;
    const bId = filtered[target].id;
    const aIndex = copy.findIndex((i) => i.id === aId);
    const bIndex = copy.findIndex((i) => i.id === bId);
    if (aIndex === -1 || bIndex === -1) return;
    const [moved] = copy.splice(aIndex, 1);
    copy.splice(bIndex, 0, moved);
    setBusyId(aId);
    try {
      await reorderAdminItems(copy.map((i) => i.id));
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Reorder failed.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteAdminMenuItem(deleteTarget.id);
      await onRefresh();
      notify(`Deleted "${deleteTarget.name}".`);
      setSelectedIds((prev) => prev.filter((id) => id !== deleteTarget.id));
      setDeleteTarget(null);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Delete failed.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-editorial text-3xl font-semibold text-[#F2ECE1]">
            Menu Items ({items.length})
          </h1>
          <p className="text-sm text-[#9D9281] mt-1">
            Search, sort, edit prices inline, duplicate dishes, or move items between categories.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            if (categories.length === 0) {
              notify('Create at least one category before adding menu items.', 'info');
              return;
            }
            setEditingItem(null);
            setFormOpen(true);
          }}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium bg-[#C8B89A] text-[#0D0D0C] hover:bg-[#DFCFAF] transition-colors whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          Add New Item
        </button>
      </div>

      {/* Filters & Sort Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-[#8C8170] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search dish name..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-[#141311] border border-[#C8B89A]/25 text-[#F2ECE1] placeholder:text-[#8C8170] focus:outline-none focus:border-[#C8B89A]"
          />
        </div>

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="px-3 py-2 text-sm bg-[#141311] border border-[#C8B89A]/25 text-[#F2ECE1] focus:outline-none focus:border-[#C8B89A]"
        >
          <option value="all">All Categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 text-sm bg-[#141311] border border-[#C8B89A]/25 text-[#F2ECE1] focus:outline-none focus:border-[#C8B89A]"
        >
          <option value="all">All Statuses</option>
          <option value="available">Available Only</option>
          <option value="unavailable">Unavailable (Out of Stock)</option>
          <option value="hidden">Hidden Items</option>
          <option value="bestseller">Bestsellers</option>
          <option value="sample">Sample Items Only</option>
        </select>

        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
          className="px-3 py-2 text-sm bg-[#141311] border border-[#C8B89A]/25 text-[#F2ECE1] focus:outline-none focus:border-[#C8B89A]"
        >
          <option value="order">Sort: Menu Order</option>
          <option value="name">Sort: Name (A–Z)</option>
          <option value="category">Sort: Category</option>
          <option value="price-asc">Sort: Price Low–High</option>
          <option value="price-desc">Sort: Price High–Low</option>
        </select>
      </div>

      {/* Multi-Select Move Category Toolbar */}
      {selectedIds.length > 0 && (
        <div className="border border-[#C8B89A]/35 bg-[#191714] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-[#DFCFAF]">
            <span className="font-numeric font-semibold">{selectedIds.length}</span> dish(es) selected
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={moveTargetCatId}
              onChange={(e) => setMoveTargetCatId(e.target.value)}
              className="px-3 py-1.5 text-xs bg-[#141311] border border-[#C8B89A]/30 text-[#F2ECE1]"
            >
              <option value="">Move to category...</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={!moveTargetCatId || movingBulk}
              onClick={handleBulkMoveCategory}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#C8B89A] text-[#0D0D0C] hover:bg-[#DFCFAF] disabled:opacity-40"
            >
              <FolderInput className="w-3.5 h-3.5" />
              {movingBulk ? 'Moving...' : 'Move Selected'}
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="px-2.5 py-1.5 text-xs border border-[#C8B89A]/25 text-[#9D9281] hover:text-[#F2ECE1]"
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {/* Items List */}
      {filtered.length === 0 ? (
        <div className="border border-[#C8B89A]/20 bg-[#141311] p-12 text-center">
          <h3 className="font-editorial text-2xl font-semibold mb-2">
            {items.length === 0 ? 'No Dishes Added Yet' : 'No Matching Dishes'}
          </h3>
          <p className="text-sm text-[#9D9281] mb-5">
            {categories.length === 0
              ? 'First create a category in Categories, then add your dishes.'
              : items.length === 0
              ? 'Click "Add New Item" or use the Bulk Excel Importer to add your dishes.'
              : 'Adjust your search or filters to see more dishes.'}
          </p>
        </div>
      ) : (
        <div className="border border-[#C8B89A]/20 bg-[#141311] divide-y divide-[#C8B89A]/15">
          {filtered.map((item, idx) => {
            const isChecked = selectedIds.includes(item.id);
            return (
              <div
                key={item.id}
                className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-white/[0.02]"
              >
                <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                  <input
                    type="checkbox"
                    checked={isChecked}
                    onChange={() =>
                      setSelectedIds((prev) =>
                        prev.includes(item.id)
                          ? prev.filter((x) => x !== item.id)
                          : [...prev, item.id]
                      )
                    }
                    aria-label={`Select ${item.name}`}
                    className="accent-[#C8B89A] mt-2 sm:mt-0 shrink-0"
                  />
                  <img
                    src={item.imageUrl || DEFAULT_DISH_PLACEHOLDER}
                    alt={item.name}
                    referrerPolicy="no-referrer"
                    className={`w-16 h-14 object-cover border border-[#C8B89A]/20 shrink-0 ${
                      !item.isAvailable ? 'grayscale opacity-70' : ''
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="font-editorial text-xl font-semibold text-[#F2ECE1] truncate">
                        {item.name}
                      </span>
                      {item.isSample && (
                        <span className="text-[10px] uppercase tracking-wider text-[#C8B89A] font-medium">
                          SAMPLE
                        </span>
                      )}
                      {!item.isVisible && (
                        <span className="text-[11px] uppercase tracking-wider text-[#9D9281]">
                          Hidden
                        </span>
                      )}
                      {item.isBestseller && (
                        <span className="text-[11px] uppercase tracking-wider text-[#C8B89A]">
                          Bestseller
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-[#9D9281] truncate mt-0.5">
                      {categoryMap.get(item.categoryId) || 'Uncategorized'}
                      {item.variations.length > 0 ? ` · ${item.variations.length} portions` : ''}
                      {item.subtitle ? ` · ${item.subtitle}` : ''}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {/* Inline Category Switcher (Move Item Between Categories) */}
                  <select
                    value={item.categoryId}
                    disabled={busyId === item.id}
                    onChange={(e) => moveSingleItemCategory(item, e.target.value)}
                    aria-label={`Category for ${item.name}`}
                    title="Move item to another category"
                    className="px-2 py-1.5 text-xs bg-[#1B1917] border border-[#C8B89A]/20 text-[#D8CEBE] max-w-[140px] disabled:opacity-50"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>

                  {/* Inline Quick Price Edit */}
                  {editingPriceId === item.id ? (
                    <input
                      type="number"
                      autoFocus
                      value={inlinePrice}
                      onChange={(e) => setInlinePrice(e.target.value)}
                      onBlur={() => commitInlinePrice(item)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') commitInlinePrice(item);
                        if (e.key === 'Escape') setEditingPriceId(null);
                      }}
                      className="w-24 px-2 py-1 text-sm font-numeric bg-[#1B1917] border border-[#C8B89A] text-[#F2ECE1]"
                    />
                  ) : (
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => {
                        setEditingPriceId(item.id);
                        setInlinePrice(String(item.price));
                      }}
                      title="Click to quick-edit price"
                      className="px-2.5 py-1 text-sm font-numeric border border-[#C8B89A]/20 text-[#DFCFAF] hover:border-[#C8B89A]/60 disabled:opacity-50"
                    >
                      {formatPrice(item.price, currencySymbol)}
                    </button>
                  )}

                  {sortBy === 'order' && (
                    <div className="flex items-center border border-[#C8B89A]/20">
                      <button
                        type="button"
                        onClick={() => moveOrder(idx, -1)}
                        disabled={idx === 0 || busyId === item.id}
                        aria-label="Move item up"
                        className="p-1.5 text-[#9D9281] hover:text-[#F2ECE1] disabled:opacity-30"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveOrder(idx, 1)}
                        disabled={idx === filtered.length - 1 || busyId === item.id}
                        aria-label="Move item down"
                        className="p-1.5 text-[#9D9281] hover:text-[#F2ECE1] border-l border-[#C8B89A]/20 disabled:opacity-30"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={busyId === item.id}
                    onClick={() => toggleFlag(item, 'isAvailable')}
                    className={`px-2.5 py-1.5 text-xs border transition-colors disabled:opacity-50 ${
                      item.isAvailable
                        ? 'border-emerald-400/35 text-emerald-300'
                        : 'border-amber-400/35 text-amber-300'
                    }`}
                  >
                    {item.isAvailable ? 'Available' : 'Unavailable'}
                  </button>

                  <button
                    type="button"
                    disabled={busyId === item.id}
                    onClick={() => toggleFlag(item, 'isBestseller')}
                    title="Toggle Bestseller"
                    className={`p-1.5 border transition-colors disabled:opacity-50 ${
                      item.isBestseller
                        ? 'border-[#C8B89A] text-[#C8B89A] bg-[#C8B89A]/15'
                        : 'border-[#C8B89A]/20 text-[#8C8170] hover:text-[#C8B89A]'
                    }`}
                  >
                    <Star className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    disabled={busyId === item.id}
                    onClick={() => toggleFlag(item, 'isVisible')}
                    title={item.isVisible ? 'Hide item' : 'Show item'}
                    className="p-1.5 border border-[#C8B89A]/25 text-[#C8B89A] hover:bg-white/5 disabled:opacity-50"
                  >
                    {item.isVisible ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                  </button>

                  <button
                    type="button"
                    disabled={busyId === item.id}
                    onClick={() => duplicateItem(item)}
                    title="Duplicate dish"
                    className="p-1.5 border border-[#C8B89A]/25 text-[#D8CEBE] hover:bg-white/5 disabled:opacity-50"
                  >
                    <Copy className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setEditingItem(item);
                      setFormOpen(true);
                    }}
                    title="Edit dish"
                    className="p-1.5 border border-[#C8B89A]/25 text-[#F2ECE1] hover:bg-white/5"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setDeleteTarget(item)}
                    title="Delete dish"
                    className="p-1.5 border border-red-400/30 text-red-400 hover:bg-red-950/30"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ItemFormModal
        open={formOpen}
        item={editingItem}
        categories={categories}
        media={media}
        defaultCategoryId={categoryFilter !== 'all' ? categoryFilter : categories[0]?.id}
        nextOrder={items.length}
        currencySymbol={currencySymbol}
        hasSamples={hasSamples}
        onSaved={onRefresh}
        onClose={() => setFormOpen(false)}
      />

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title={`Delete "${deleteTarget?.name}"?`}
        description="This permanently removes the dish from your draft menu. You can hide it instead if you plan to serve it again later."
        confirmLabel="Delete Dish"
        destructive
        busy={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
