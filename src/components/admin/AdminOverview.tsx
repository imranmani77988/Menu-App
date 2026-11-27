import { useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FolderPlus,
  Globe,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  AdminStats,
  DatabaseStatusInfo,
  DEFAULT_DISH_PLACEHOLDER,
  MenuBackup,
  MenuCategory,
  MenuItem,
  PublishConfig,
} from '../../types/menu';
import { formatPrice } from '../MenuItemCard';
import { ConfirmModal } from '../ConfirmModal';
import { useToast } from '../ToastProvider';
import { clearSampleMenuData, updateMenuItem } from '../../lib/apiClient';
import { DatabaseStatusPanel } from './DatabaseStatusPanel';

interface AdminOverviewProps {
  categories: MenuCategory[];
  items: MenuItem[];
  stats: AdminStats;
  mediaCount: number;
  backups: MenuBackup[];
  dbStatus: DatabaseStatusInfo;
  publishConfig: PublishConfig;
  currencySymbol: string;
  refreshing?: boolean;
  onNavigateTab: (tab: 'categories' | 'items' | 'bulk' | 'publish' | 'settings') => void;
  onOpenAddCategory: () => void;
  onOpenAddItem: () => void;
  onEditItem: (item: MenuItem) => void;
  onPreviewMenu: () => void;
  onPublishMenu: () => void;
  onRefresh: () => Promise<void>;
  onRefreshFromDb: () => Promise<void>;
  onRetryLastError: () => Promise<void>;
  onCreateBackup: (note: string) => Promise<void>;
  onRestoreBackup: (backupId: string) => Promise<void>;
  onDeleteBackup: (backupId: string) => Promise<void>;
  publishing: boolean;
}

export function AdminOverview({
  categories,
  items,
  stats,
  mediaCount,
  backups,
  dbStatus,
  publishConfig,
  currencySymbol,
  refreshing = false,
  onNavigateTab,
  onOpenAddCategory,
  onOpenAddItem,
  onEditItem,
  onPreviewMenu,
  onPublishMenu,
  onRefresh,
  onRefreshFromDb,
  onRetryLastError,
  onCreateBackup,
  onRestoreBackup,
  onDeleteBackup,
  publishing,
}: AdminOverviewProps) {
  const { notify } = useToast();
  const [confirmClearSamples, setConfirmClearSamples] = useState(false);
  const [busyClear, setBusyClear] = useState(false);

  const categoryMap = new Map(categories.map((c) => [c.id, c.name]));

  const recentItems = [...items]
    .sort((a, b) => (b.updatedAtMs ?? 0) - (a.updatedAtMs ?? 0))
    .slice(0, 6);

  const handleClearSamples = async () => {
    setBusyClear(true);
    try {
      await clearSampleMenuData();
      await onRefresh();
      setConfirmClearSamples(false);
      notify('Saved Successfully — All SAMPLE items and sample-only categories removed.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Not Saved — Connection Error', 'error');
    } finally {
      setBusyClear(false);
    }
  };

  const toggleItemFlag = async (item: MenuItem, field: 'isAvailable' | 'isVisible') => {
    try {
      await updateMenuItem(item.id, {
        [field]: !item[field],
        keepSample: Boolean(item.isSample),
      });
      await onRefresh();
      notify(`Saved Successfully — "${item.name}" updated.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Not Saved — Connection Error', 'error');
    }
  };

  return (
    <div className="space-y-8">
      {/* Header Row with Prominent Add Buttons */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="font-editorial text-3xl font-semibold text-[#F2ECE1]">
            Menu Dashboard
          </h1>
          <p className="text-sm text-[#9D9281] mt-1">
            Manage unlimited categories and 350+ dishes, monitor Firebase persistence, and publish live updates.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenAddCategory}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm border border-[#C8B89A]/40 text-[#F2ECE1] hover:bg-white/5 transition-colors whitespace-nowrap"
          >
            <FolderPlus className="w-4 h-4 text-[#C8B89A]" />
            Add New Category
          </button>
          <button
            type="button"
            onClick={onOpenAddItem}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium bg-[#C8B89A] text-[#0D0D0C] hover:bg-[#DFCFAF] transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Add New Item
          </button>
          <button
            type="button"
            onClick={onPreviewMenu}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 text-sm border border-[#C8B89A]/30 text-[#D8CEBE] hover:bg-white/5 transition-colors whitespace-nowrap"
          >
            <Eye className="w-4 h-4" />
            Preview
          </button>
          <button
            type="button"
            onClick={onPublishMenu}
            disabled={publishing}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm border border-emerald-400/40 text-emerald-300 hover:bg-emerald-950/30 transition-colors whitespace-nowrap disabled:opacity-50"
          >
            <Globe className="w-4 h-4" />
            {publishing ? 'Publishing...' : 'Publish'}
          </button>
        </div>
      </div>

      {/* Sample Notice Banner */}
      {stats.sampleItems > 0 && (
        <div className="border border-[#C8B89A]/35 bg-[#191714] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs uppercase tracking-widest text-[#C8B89A] font-medium">
              Sample Demonstration Menu Active
            </div>
            <p className="text-sm text-[#D8CEBE]">
              You currently have <span className="font-numeric font-semibold">{stats.sampleItems}</span>{' '}
              item(s) marked as <span className="font-semibold text-[#F2ECE1]">SAMPLE</span>. When you add or import your real menu items, untouched sample items are kept separate and cleared automatically so they never mix.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigateTab('bulk')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#C8B89A] text-[#0D0D0C] hover:bg-[#DFCFAF] whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Bulk Import 350+ Items
            </button>
            <button
              type="button"
              onClick={() => setConfirmClearSamples(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs border border-red-400/35 text-red-300 hover:bg-red-950/30 whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete Sample Items
            </button>
          </div>
        </div>
      )}

      {/* 7 Requested KPI Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 gap-3">
        <div className="border border-[#C8B89A]/20 bg-[#141311] p-4">
          <div className="text-[11px] uppercase tracking-wider text-[#9D9281]">Categories</div>
          <div className="font-numeric text-2xl font-semibold text-[#F2ECE1] mt-1.5">
            {stats.totalCategories}
          </div>
        </div>

        <div className="border border-[#C8B89A]/20 bg-[#141311] p-4">
          <div className="text-[11px] uppercase tracking-wider text-[#9D9281]">Total Items</div>
          <div className="font-numeric text-2xl font-semibold text-[#F2ECE1] mt-1.5">
            {stats.totalItems}
          </div>
        </div>

        <div className="border border-[#C8B89A]/20 bg-[#141311] p-4">
          <div className="text-[11px] uppercase tracking-wider text-[#9D9281]">Available</div>
          <div className="font-numeric text-2xl font-semibold text-emerald-400 mt-1.5">
            {stats.availableItems}
          </div>
        </div>

        <div className="border border-[#C8B89A]/20 bg-[#141311] p-4">
          <div className="text-[11px] uppercase tracking-wider text-[#9D9281]">Unavailable</div>
          <div className="font-numeric text-2xl font-semibold text-amber-400 mt-1.5">
            {stats.unavailableItems}
          </div>
        </div>

        <div className="border border-[#C8B89A]/20 bg-[#141311] p-4">
          <div className="text-[11px] uppercase tracking-wider text-[#9D9281]">Sample Items</div>
          <div className="font-numeric text-2xl font-semibold text-[#C8B89A] mt-1.5">
            {stats.sampleItems}
          </div>
        </div>

        <div className="border border-[#C8B89A]/20 bg-[#141311] p-4">
          <div className="text-[11px] uppercase tracking-wider text-[#9D9281]">Published</div>
          <div className="font-numeric text-2xl font-semibold text-[#F2ECE1] mt-1.5">
            {stats.publishedItems}
          </div>
        </div>

        <div className="border border-[#C8B89A]/20 bg-[#141311] p-4 col-span-2 sm:col-span-1">
          <div className="text-[11px] uppercase tracking-wider text-[#9D9281]">Draft Changes</div>
          <div
            className={`text-sm font-medium mt-2.5 ${
              stats.hasDraftChanges ? 'text-amber-300' : 'text-emerald-400'
            }`}
          >
            {stats.hasDraftChanges ? 'Pending Publish' : 'In Sync (v' + publishConfig.version + ')'}
          </div>
        </div>
      </div>

      {/* Quick Import Callout & Recent Items */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="border border-[#C8B89A]/20 bg-[#141311] p-5 flex flex-col justify-between space-y-4">
          <div>
            <h2 className="font-editorial text-2xl font-semibold">Import 350+ Menu Items</h2>
            <p className="text-sm text-[#9D9281] mt-2 leading-relaxed">
              Download our Excel template, paste all your categories, dishes, PKR prices, and portion sizes, preview for duplicates, and import in seconds.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('bulk')}
            className="w-full py-2.5 px-4 text-sm font-medium bg-[#C8B89A] text-[#0D0D0C] hover:bg-[#DFCFAF] transition-colors inline-flex items-center justify-center gap-2"
          >
            <FileSpreadsheet className="w-4 h-4" />
            Open Excel / CSV Importer
          </button>
        </div>

        <div className="lg:col-span-2 border border-[#C8B89A]/20 bg-[#141311]">
          <div className="px-5 py-4 border-b border-[#C8B89A]/15 flex items-center justify-between">
            <h2 className="font-editorial text-2xl font-semibold">Recently Updated Dishes</h2>
            <button
              type="button"
              onClick={() => onNavigateTab('items')}
              className="text-xs text-[#C8B89A] hover:underline"
            >
              Manage All ({stats.totalItems})
            </button>
          </div>

          {recentItems.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#9D9281]">
              No menu items yet. Add a dish or import your Excel spreadsheet.
            </div>
          ) : (
            <div className="divide-y divide-[#C8B89A]/10">
              {recentItems.map((item) => (
                <div
                  key={item.id}
                  className="px-5 py-3 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 hover:bg-white/[0.02]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={item.imageUrl || DEFAULT_DISH_PLACEHOLDER}
                      alt={item.name}
                      referrerPolicy="no-referrer"
                      className="w-10 h-10 object-cover border border-[#C8B89A]/20 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-sm text-[#F2ECE1] truncate">
                          {item.name}
                        </span>
                        {item.isSample && (
                          <span className="text-[10px] uppercase tracking-wider text-[#C8B89A]">
                            SAMPLE
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-[#9D9281] truncate">
                        {categoryMap.get(item.categoryId) || 'Uncategorized'} ·{' '}
                        <span className="font-numeric text-[#C8B89A]">
                          {formatPrice(item.price, currencySymbol)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => toggleItemFlag(item, 'isAvailable')}
                      className={`px-2.5 py-1 text-xs border transition-colors ${
                        item.isAvailable
                          ? 'border-emerald-400/35 text-emerald-300'
                          : 'border-amber-400/35 text-amber-300'
                      }`}
                    >
                      {item.isAvailable ? 'Available' : 'Unavailable'}
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleItemFlag(item, 'isVisible')}
                      title={item.isVisible ? 'Hide item' : 'Show item'}
                      className="p-1.5 border border-[#C8B89A]/20 text-[#C8B89A] hover:bg-white/5"
                    >
                      {item.isVisible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => onEditItem(item)}
                      className="px-3 py-1 text-xs border border-[#C8B89A]/30 text-[#F2ECE1] hover:bg-white/5"
                    >
                      Edit
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Firebase Database Status + Backup & Recovery */}
      <DatabaseStatusPanel
        dbStatus={dbStatus}
        stats={stats}
        mediaCount={mediaCount}
        backups={backups}
        publishConfig={publishConfig}
        refreshing={refreshing}
        onRefreshFromDb={onRefreshFromDb}
        onRetryLastError={onRetryLastError}
        onCreateBackup={onCreateBackup}
        onRestoreBackup={onRestoreBackup}
        onDeleteBackup={onDeleteBackup}
      />

      {publishConfig.isPublished && !stats.hasDraftChanges && stats.totalItems > 0 && (
        <div className="flex items-center gap-2 text-xs text-emerald-400">
          <CheckCircle2 className="w-4 h-4" />
          <span>Your published customer menu is completely up to date.</span>
        </div>
      )}

      <ConfirmModal
        open={confirmClearSamples}
        title="Delete All Sample Items?"
        description="This removes all untouched SAMPLE dishes and sample-only categories from your draft workspace. Any real items you added will be kept."
        confirmLabel="Delete Sample Data"
        destructive
        busy={busyClear}
        onConfirm={handleClearSamples}
        onCancel={() => setConfirmClearSamples(false)}
      />
    </div>
  );
}
