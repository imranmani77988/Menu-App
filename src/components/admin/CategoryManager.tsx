import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Edit3,
  Eye,
  EyeOff,
  GripVertical,
  ImagePlus,
  Images,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { MediaAsset, MenuCategory, MenuItem } from '../../types/menu';
import {
  createCategory,
  deleteCategory,
  reorderAdminCategories,
  updateCategory,
} from '../../lib/apiClient';
import { useToast } from '../ToastProvider';
import { ConfirmModal } from '../ConfirmModal';
import { ImageCropModal } from '../ImageCropModal';
import { MediaPickerModal } from './MediaPickerModal';

interface CategoryManagerProps {
  categories: MenuCategory[];
  items: MenuItem[];
  media?: MediaAsset[];
  onRefresh: () => Promise<void>;
  openCreateSignal?: number;
}

export function CategoryManager({
  categories,
  items,
  media = [],
  onRefresh,
  openCreateSignal = 0,
}: CategoryManagerProps) {
  const { notify } = useToast();
  const [editing, setEditing] = useState<MenuCategory | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [isVisible, setIsVisible] = useState(true);
  const [saving, setSaving] = useState(false);

  const [cropOpen, setCropOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<MenuCategory | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  React.useEffect(() => {
    if (openCreateSignal > 0) {
      openNew();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openCreateSignal]);

  const openNew = () => {
    setEditing(null);
    setName('');
    setDescription('');
    setImageUrl('');
    setIsActive(true);
    setIsVisible(true);
    setModalOpen(true);
  };

  const openEdit = (cat: MenuCategory) => {
    setEditing(cat);
    setName(cat.name);
    setDescription(cat.description || '');
    setImageUrl(cat.imageUrl || '');
    setIsActive(cat.isActive);
    setIsVisible(cat.isVisible);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      notify('Category name is required.', 'error');
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        await updateCategory(editing.id, {
          name: name.trim(),
          description: description.trim(),
          imageUrl,
          isActive,
          isVisible,
          isSample: false,
        });
      } else {
        await createCategory({
          name: name.trim(),
          description: description.trim(),
          imageUrl,
          order: categories.length,
          isActive,
          isVisible,
        });
      }
      await onRefresh();
      notify(editing ? 'Category updated.' : 'Category created.');
      setModalOpen(false);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save category.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleMove = async (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= categories.length) return;
    const copy = [...categories];
    const [moved] = copy.splice(index, 1);
    copy.splice(targetIdx, 0, moved);
    setBusyId(moved.id);
    try {
      await reorderAdminCategories(copy.map((c) => c.id));
      await onRefresh();
      notify('Category order updated.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Reorder failed.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDrop = async (dropIdx: number) => {
    if (dragIdx === null || dragIdx === dropIdx) {
      setDragIdx(null);
      return;
    }
    const copy = [...categories];
    const [moved] = copy.splice(dragIdx, 1);
    copy.splice(dropIdx, 0, moved);
    setDragIdx(null);
    setBusyId(moved.id);
    try {
      await reorderAdminCategories(copy.map((c) => c.id));
      await onRefresh();
      notify('Category order saved.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Reorder failed.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const toggleFlag = async (cat: MenuCategory, field: 'isActive' | 'isVisible') => {
    setBusyId(cat.id);
    try {
      await updateCategory(cat.id, {
        [field]: !cat[field],
        isSample: Boolean(cat.isSample),
      });
      await onRefresh();
      notify(`${cat.name} updated.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Update failed.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteCategory(deleteTarget.id);
      await onRefresh();
      notify(`Deleted "${deleteTarget.name}".`);
      setDeleteTarget(null);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to delete category.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-editorial text-3xl font-semibold text-[#F2ECE1]">
            Menu Categories ({categories.length})
          </h1>
          <p className="text-sm text-[#9D9281] mt-1">
            Create unlimited categories, upload pictures, drag-and-drop to reorder, or hide/delete sections.
          </p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium bg-[#C8B89A] text-[#0D0D0C] hover:bg-[#DFCFAF] transition-colors whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          Add New Category
        </button>
      </div>

      {categories.length === 0 ? (
        <div className="border border-[#C8B89A]/20 bg-[#141311] p-12 text-center">
          <h3 className="font-editorial text-2xl font-semibold mb-2">No Categories Yet</h3>
          <p className="text-sm text-[#9D9281] mb-6 max-w-md mx-auto">
            Create categories like Breakfast, Starters, BBQ, Karahi, Handi, Burgers, Beverages, or Desserts.
          </p>
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium bg-[#C8B89A] text-[#0D0D0C] hover:bg-[#DFCFAF]"
          >
            <Plus className="w-4 h-4" />
            Create First Category
          </button>
        </div>
      ) : (
        <div className="border border-[#C8B89A]/20 bg-[#141311] divide-y divide-[#C8B89A]/15">
          {categories.map((cat, idx) => {
            const count = items.filter((i) => i.categoryId === cat.id).length;
            return (
              <div
                key={cat.id}
                draggable
                onDragStart={() => setDragIdx(idx)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => handleDrop(idx)}
                className={`p-4 flex flex-wrap sm:flex-nowrap items-center justify-between gap-4 transition-colors ${
                  dragIdx === idx ? 'bg-[#C8B89A]/10' : 'hover:bg-white/[0.02]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <span
                    className="cursor-grab text-[#8C8170] hover:text-[#C8B89A] hidden sm:inline-flex"
                    title="Drag to reorder"
                  >
                    <GripVertical className="w-4 h-4" />
                  </span>

                  {cat.imageUrl ? (
                    <img
                      src={cat.imageUrl}
                      alt={cat.name}
                      referrerPolicy="no-referrer"
                      className="w-12 h-12 object-cover border border-[#C8B89A]/25 shrink-0"
                    />
                  ) : (
                    <div className="w-12 h-12 border border-[#C8B89A]/20 bg-[#1C1A17] flex items-center justify-center text-xs font-numeric text-[#8C8170] shrink-0">
                      #{idx + 1}
                    </div>
                  )}

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-editorial text-xl font-semibold text-[#F2ECE1] truncate">
                        {cat.name}
                      </span>
                      {cat.isSample && (
                        <span className="text-[10px] uppercase tracking-wider text-[#C8B89A] font-medium">
                          SAMPLE
                        </span>
                      )}
                      {!cat.isActive && (
                        <span className="text-[11px] uppercase tracking-wider text-amber-400">
                          Inactive
                        </span>
                      )}
                      {!cat.isVisible && (
                        <span className="text-[11px] uppercase tracking-wider text-[#9D9281]">
                          Hidden
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-[#9D9281] truncate">
                      {count} {count === 1 ? 'dish' : 'dishes'}
                      {cat.description ? ` · ${cat.description}` : ''}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <div className="flex items-center border border-[#C8B89A]/20">
                    <button
                      type="button"
                      onClick={() => handleMove(idx, -1)}
                      disabled={idx === 0 || busyId === cat.id}
                      aria-label="Move category up"
                      className="p-1.5 text-[#9D9281] hover:text-[#F2ECE1] disabled:opacity-30"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMove(idx, 1)}
                      disabled={idx === categories.length - 1 || busyId === cat.id}
                      aria-label="Move category down"
                      className="p-1.5 text-[#9D9281] hover:text-[#F2ECE1] border-l border-[#C8B89A]/20 disabled:opacity-30"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={busyId === cat.id}
                    onClick={() => toggleFlag(cat, 'isActive')}
                    className={`px-2.5 py-1.5 text-xs border transition-colors disabled:opacity-50 ${
                      cat.isActive
                        ? 'border-emerald-400/35 text-emerald-300'
                        : 'border-amber-400/35 text-amber-300'
                    }`}
                  >
                    {cat.isActive ? 'Active' : 'Inactive'}
                  </button>

                  <button
                    type="button"
                    disabled={busyId === cat.id}
                    onClick={() => toggleFlag(cat, 'isVisible')}
                    title={cat.isVisible ? 'Hide category' : 'Display category'}
                    className="p-1.5 border border-[#C8B89A]/25 text-[#C8B89A] hover:bg-white/5 disabled:opacity-50"
                  >
                    {cat.isVisible ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => openEdit(cat)}
                    aria-label={`Edit ${cat.name}`}
                    className="p-1.5 border border-[#C8B89A]/25 text-[#F2ECE1] hover:bg-white/5"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setDeleteTarget(cat)}
                    aria-label={`Delete ${cat.name}`}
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

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-lg bg-[#151412] border border-[#C8B89A]/30 text-[#F2ECE1] shadow-2xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#C8B89A]/20">
              <h3 className="font-editorial text-2xl font-semibold">
                {editing ? 'Edit Category' : 'New Menu Category'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-[#9D9281] hover:text-[#F2ECE1]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 space-y-4">
              <div>
                <label className="block text-xs uppercase tracking-wider text-[#B8AE9E] mb-1.5">
                  Category Name *
                </label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Charcoal BBQ, Starters, Beverages"
                  className="w-full px-3.5 py-2.5 text-sm bg-[#1B1917] border border-[#C8B89A]/25 text-[#F2ECE1] focus:outline-none focus:border-[#C8B89A]"
                />
              </div>

              <div>
                <label className="block text-xs uppercase tracking-wider text-[#B8AE9E] mb-1.5">
                  Short Description (Optional)
                </label>
                <input
                  type="text"
                  maxLength={300}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="e.g. Skewers cooked over live white oak embers"
                  className="w-full px-3.5 py-2.5 text-sm bg-[#1B1917] border border-[#C8B89A]/25 text-[#F2ECE1] focus:outline-none focus:border-[#C8B89A]"
                />
              </div>

              <div>
                <label className="block text-xs uppercase tracking-wider text-[#B8AE9E] mb-1.5">
                  Category Picture (Optional)
                </label>
                <div className="flex items-center gap-3">
                  {imageUrl ? (
                    <img
                      src={imageUrl}
                      alt="Category preview"
                      referrerPolicy="no-referrer"
                      className="w-16 h-16 object-cover border border-[#C8B89A]/30"
                    />
                  ) : (
                    <div className="w-16 h-16 border border-dashed border-[#C8B89A]/25 bg-[#1B1917] flex items-center justify-center text-xs text-[#8C8170]">
                      None
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setCropOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-[#C8B89A]/35 text-[#F2ECE1] hover:bg-white/5"
                    >
                      <ImagePlus className="w-3.5 h-3.5" />
                      {imageUrl ? 'Replace Picture' : 'Upload Picture'}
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
              </div>

              <div className="grid grid-cols-2 gap-3 pt-1">
                <label className="flex items-center gap-2 text-sm text-[#D8CEBE] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                    className="accent-[#C8B89A]"
                  />
                  <span>Active Category</span>
                </label>
                <label className="flex items-center gap-2 text-sm text-[#D8CEBE] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isVisible}
                    onChange={(e) => setIsVisible(e.target.checked)}
                    className="accent-[#C8B89A]"
                  />
                  <span>Visible to Customers</span>
                </label>
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-[#C8B89A]/15">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm border border-[#C8B89A]/25 text-[#D8CEBE] hover:bg-white/5"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-sm font-medium bg-[#C8B89A] text-[#0D0D0C] hover:bg-[#DFCFAF] disabled:opacity-50"
                >
                  {saving ? 'Saving...' : editing ? 'Save Changes' : 'Create Category'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ImageCropModal
        open={cropOpen}
        title="Upload Category Picture"
        usage="category"
        defaultAspect={1}
        onClose={() => setCropOpen(false)}
        onSaved={(asset) => {
          setImageUrl(asset.url);
          void onRefresh();
        }}
      />

      <MediaPickerModal
        open={pickerOpen}
        media={media}
        title="Choose Category Picture"
        selectedUrl={imageUrl}
        onClose={() => setPickerOpen(false)}
        onSelect={(asset) => setImageUrl(asset.url)}
      />

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title={`Delete "${deleteTarget?.name}"?`}
        description={`Deleting this category will also remove ${
          items.filter((i) => i.categoryId === deleteTarget?.id).length
        } menu item(s) inside it. You can move items to another category first or hide this category instead.`}
        confirmLabel="Delete Category"
        destructive
        busy={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
