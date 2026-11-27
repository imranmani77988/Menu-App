import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CheckSquare,
  Download,
  FileSpreadsheet,
  FolderInput,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { MenuCategory, MenuItem, ParsedSpreadsheetRow } from '../../types/menu';
import {
  bulkDeleteAdminItems,
  bulkUpdateAdminItems,
  commitSpreadsheetImport,
  exportMenuWorkbookBlob,
  parseSpreadsheetUpload,
} from '../../lib/apiClient';
import { formatPrice } from '../MenuItemCard';
import { useToast } from '../ToastProvider';
import { ConfirmModal } from '../ConfirmModal';

interface BulkManagerProps {
  categories: MenuCategory[];
  items: MenuItem[];
  currencySymbol: string;
  onRefresh: () => Promise<void>;
}

interface QuickAddRow {
  key: string;
  categoryName: string;
  name: string;
  subtitle: string;
  price: string;
  portionsText: string;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function BulkManager({
  categories,
  items,
  currencySymbol,
  onRefresh,
}: BulkManagerProps) {
  const { notify } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [subTab, setSubTab] = useState<'import' | 'actions' | 'quick-add'>('import');

  // Spreadsheet Import State
  const [uploadedFileName, setUploadedFileName] = useState<string>('');
  const [parsingFile, setParsingFile] = useState(false);
  const [headerError, setHeaderError] = useState<string | null>(null);
  const [parsedRows, setParsedRows] = useState<ParsedSpreadsheetRow[]>([]);
  const [duplicateStrategy, setDuplicateStrategy] = useState<'skip' | 'update'>('skip');
  const [clearSamples, setClearSamples] = useState<boolean>(true);
  const [downloadingTemplate, setDownloadingTemplate] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);

  // Selection & Bulk Actions
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [filterCat, setFilterCat] = useState<string>('all');
  const [moveCategoryId, setMoveCategoryId] = useState<string>('');
  const [priceMode, setPriceMode] = useState<'percent' | 'fixed'>('percent');
  const [priceDelta, setPriceDelta] = useState<string>('10');
  const [busyBulk, setBusyBulk] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  // Quick Add Rows
  const [quickRows, setQuickRows] = useState<QuickAddRow[]>([
    {
      key: 'r1',
      categoryName: categories[0]?.name || '',
      name: '',
      subtitle: '',
      price: '',
      portionsText: '',
    },
    {
      key: 'r2',
      categoryName: categories[0]?.name || '',
      name: '',
      subtitle: '',
      price: '',
      portionsText: '',
    },
    {
      key: 'r3',
      categoryName: categories[0]?.name || '',
      name: '',
      subtitle: '',
      price: '',
      portionsText: '',
    },
  ]);

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories]
  );

  const hasSamples = useMemo(() => items.some((i) => Boolean(i.isSample)), [items]);

  const visibleItems = useMemo(
    () => items.filter((i) => filterCat === 'all' || i.categoryId === filterCat),
    [items, filterCat]
  );

  const importSummary = useMemo(() => {
    const total = parsedRows.length;
    const errors = parsedRows.filter((r) => Boolean(r.error)).length;
    const dupInFile = parsedRows.filter((r) => !r.error && r.isDuplicateInFile).length;
    const dupExisting = parsedRows.filter(
      (r) => !r.error && !r.isDuplicateInFile && r.isDuplicateExisting
    ).length;
    const ready = parsedRows.filter((r) => !r.error && !r.isDuplicateInFile).length;
    const actionable =
      duplicateStrategy === 'skip' ? ready - dupExisting : ready;
    return { total, errors, dupInFile, dupExisting, ready, actionable };
  }, [parsedRows, duplicateStrategy]);

  const triggerBlobDownload = (blob: Blob, filename: string) => {
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(blobUrl);
  };

  const handleDownloadTemplate = async () => {
    setDownloadingTemplate(true);
    try {
      const res = await fetch('/api/admin/bulk/template.xlsx');
      if (!res.ok) {
        throw new Error(`Template download failed (${res.status}).`);
      }
      const blob = await res.blob();
      triggerBlobDownload(blob, 'restaurant-menu-template.xlsx');
      notify('Excel sample template downloaded.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Download failed.', 'error');
    } finally {
      setDownloadingTemplate(false);
    }
  };

  const handleExportExcel = async () => {
    setExportingExcel(true);
    try {
      const blob = await exportMenuWorkbookBlob(categories, items);
      triggerBlobDownload(blob, 'restaurant-menu-export.xlsx');
      notify('Complete menu exported to Excel (.xlsx).');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Export failed.', 'error');
    } finally {
      setExportingExcel(false);
    }
  };

  const handleSpreadsheetSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setParsingFile(true);
    setHeaderError(null);
    setParsedRows([]);
    setUploadedFileName(file.name);

    try {
      const buf = await file.arrayBuffer();
      const base64 = arrayBufferToBase64(buf);
      const existingKeys = items
        .filter((i) => !i.isSample)
        .map((i) => {
          const catName = (categoryMap.get(i.categoryId) || '').trim().toLowerCase();
          return `${catName}::${i.name.trim().toLowerCase()}`;
        });
      const res = await parseSpreadsheetUpload({
        fileName: file.name,
        fileBase64: base64,
        existingKeys,
      });
      setHeaderError(res.headerError);
      setParsedRows(res.rows);
      if (res.headerError) {
        notify(res.headerError, 'error');
      } else {
        notify(`Parsed ${res.rows.length} row(s) from "${file.name}". Review preview below.`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not read spreadsheet.';
      setHeaderError(msg);
      notify(msg, 'error');
    } finally {
      setParsingFile(false);
    }
  };

  const handleCommitImport = async () => {
    if (importSummary.actionable <= 0) {
      notify('No actionable valid rows to import.', 'error');
      return;
    }
    setBusyBulk(true);
    try {
      const res = await commitSpreadsheetImport({
        rows: parsedRows,
        duplicateStrategy,
        clearSamples,
      });
      await onRefresh();
      notify(
        `Import complete: ${res.createdItems} added, ${res.updatedItems} updated, ${res.skippedDuplicates} skipped, ${res.createdCategories} new category(ies).`
      );
      setParsedRows([]);
      setUploadedFileName('');
      setHeaderError(null);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Bulk import failed.', 'error');
    } finally {
      setBusyBulk(false);
    }
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === visibleItems.length && visibleItems.length > 0) {
      setSelectedIds([]);
    } else {
      setSelectedIds(visibleItems.map((i) => i.id));
    }
  };

  const toggleId = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const runBulkPatch = async (patch: Partial<MenuItem>, label: string) => {
    if (selectedIds.length === 0) return;
    setBusyBulk(true);
    try {
      await bulkUpdateAdminItems(selectedIds.map((id) => ({ id, patch })));
      await onRefresh();
      notify(`${label} applied to ${selectedIds.length} item(s).`);
      setSelectedIds([]);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Bulk update failed.', 'error');
    } finally {
      setBusyBulk(false);
    }
  };

  const applyBulkMoveCategory = async () => {
    if (selectedIds.length === 0 || !moveCategoryId) return;
    await runBulkPatch(
      { categoryId: moveCategoryId },
      `Moved to "${categoryMap.get(moveCategoryId) || 'category'}"`
    );
    setMoveCategoryId('');
  };

  const applyBulkPrice = async () => {
    if (selectedIds.length === 0) return;
    const delta = Number(priceDelta);
    if (Number.isNaN(delta)) {
      notify('Enter a valid numeric adjustment.', 'error');
      return;
    }
    setBusyBulk(true);
    try {
      const targetItems = items.filter((i) => selectedIds.includes(i.id));
      const updates = targetItems.map((item) => {
        const nextPrice =
          priceMode === 'percent'
            ? Math.max(0, Math.round(item.price * (1 + delta / 100)))
            : Math.max(0, Math.round(item.price + delta));
        return { id: item.id, patch: { price: nextPrice } };
      });
      await bulkUpdateAdminItems(updates);
      await onRefresh();
      notify(`Updated prices for ${updates.length} item(s).`);
      setSelectedIds([]);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Bulk price update failed.', 'error');
    } finally {
      setBusyBulk(false);
    }
  };

  const handleBulkDelete = async () => {
    setBusyBulk(true);
    try {
      await bulkDeleteAdminItems(selectedIds);
      await onRefresh();
      notify(`Deleted ${selectedIds.length} item(s).`);
      setSelectedIds([]);
      setConfirmDeleteOpen(false);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Bulk delete failed.', 'error');
    } finally {
      setBusyBulk(false);
    }
  };

  const handleQuickAddSubmit = async () => {
    const valid = quickRows.filter(
      (r) => r.name.trim() && Number(r.price) >= 0 && r.price !== ''
    );
    if (valid.length === 0) {
      notify('Fill in at least one row with Dish Name and Price.', 'error');
      return;
    }
    setBusyBulk(true);
    try {
      const rows: ParsedSpreadsheetRow[] = valid.map((r, idx) => {
        const variations = r.portionsText
          .split(/[;|]/)
          .map((part, pIdx) => {
            const [pName, pPrice] = part.split(':').map((s) => s.trim());
            const num = Number(pPrice);
            if (!pName || Number.isNaN(num)) return null;
            return { id: `v_${Date.now()}_${idx}_${pIdx}`, name: pName, price: num };
          })
          .filter((x): x is { id: string; name: string; price: number } => Boolean(x));

        return {
          rowNumber: idx + 1,
          categoryName: r.categoryName.trim() || 'General',
          name: r.name.trim(),
          subtitle: r.subtitle.trim(),
          description: '',
          price: Number(r.price),
          compareAtPrice: 0,
          variations,
          addons: [],
          labels: [],
          dietary: [],
          allergens: [],
          isBestseller: false,
          isPopular: false,
          isRecommended: false,
          isSpecialOffer: false,
          isAvailable: true,
          isVisible: true,
          isDuplicateInFile: false,
          isDuplicateExisting: false,
          error: null,
        };
      });

      const res = await commitSpreadsheetImport({
        rows,
        duplicateStrategy: 'skip',
        clearSamples,
      });
      await onRefresh();
      notify(
        `Added ${res.createdItems} item(s)${
          res.createdCategories ? ` and ${res.createdCategories} new category(ies)` : ''
        }${res.skippedDuplicates ? ` (${res.skippedDuplicates} duplicate skipped)` : ''}.`
      );
      setQuickRows([
        {
          key: `${Date.now()}_1`,
          categoryName: categories[0]?.name || '',
          name: '',
          subtitle: '',
          price: '',
          portionsText: '',
        },
        {
          key: `${Date.now()}_2`,
          categoryName: categories[0]?.name || '',
          name: '',
          subtitle: '',
          price: '',
          portionsText: '',
        },
        {
          key: `${Date.now()}_3`,
          categoryName: categories[0]?.name || '',
          name: '',
          subtitle: '',
          price: '',
          portionsText: '',
        },
      ]);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Quick add failed.', 'error');
    } finally {
      setBusyBulk(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-editorial text-3xl font-semibold text-[#F2ECE1]">
            Bulk Import &amp; Export (Excel / CSV)
          </h1>
          <p className="text-sm text-[#9D9281] mt-1">
            Import 350+ menu items together from Excel (.xlsx) or CSV, preview errors &amp; duplicates, or export your full menu.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportExcel}
          disabled={items.length === 0 || exportingExcel}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm border border-[#C8B89A]/35 text-[#F2ECE1] hover:bg-white/5 disabled:opacity-40 whitespace-nowrap self-start sm:self-auto"
        >
          <Download className="w-4 h-4" />
          {exportingExcel ? 'Exporting...' : 'Export Complete Menu (.xlsx)'}
        </button>
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2 border-b border-[#C8B89A]/20 pb-3">
        {[
          { id: 'import', label: 'Excel (.xlsx) & CSV Importer' },
          { id: 'actions', label: 'Bulk Prices, Status & Move' },
          { id: 'quick-add', label: 'Add Multiple Items Grid' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id as typeof subTab)}
            className={`px-4 py-2 text-sm border transition-colors whitespace-nowrap ${
              subTab === t.id
                ? 'bg-[#C8B89A] text-[#0D0D0C] border-transparent font-medium'
                : 'border-[#C8B89A]/25 text-[#D8CEBE] hover:border-[#C8B89A]/50'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: EXCEL (.xlsx) & CSV IMPORTER */}
      {subTab === 'import' && (
        <div className="border border-[#C8B89A]/20 bg-[#141311] p-6 space-y-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[#C8B89A]/15 pb-5">
            <div className="space-y-1">
              <h2 className="font-editorial text-2xl font-semibold">
                Bulk Import 350+ Items from Excel or CSV
              </h2>
              <p className="text-xs text-[#9D9281] max-w-2xl leading-relaxed">
                Supports <span className="text-[#DFCFAF]">.xlsx</span> and{' '}
                <span className="text-[#DFCFAF]">.csv</span> files with columns:{' '}
                <span className="font-numeric text-[#C8B89A]">
                  Category, Item Name, Price, Portion/Size, Description, Availability
                </span>{' '}
                (plus optional Subtitle, Labels, Dietary, Add-ons). Missing categories are created automatically.
              </p>
            </div>

            <div className="flex flex-wrap gap-2.5 shrink-0">
              <button
                type="button"
                onClick={handleDownloadTemplate}
                disabled={downloadingTemplate}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs border border-[#C8B89A]/35 text-[#C8B89A] hover:bg-white/5 disabled:opacity-50"
              >
                <FileSpreadsheet className="w-4 h-4" />
                {downloadingTemplate ? 'Downloading...' : 'Download Excel Sample Template (.xlsx)'}
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={parsingFile}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#C8B89A] text-[#0D0D0C] hover:bg-[#DFCFAF] disabled:opacity-50"
              >
                <Upload className="w-4 h-4" />
                {parsingFile ? 'Reading File...' : 'Upload Excel / CSV File'}
              </button>
            </div>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv,.tsv,.txt"
            className="hidden"
            onChange={handleSpreadsheetSelect}
          />

          {!uploadedFileName && parsedRows.length === 0 && !headerError && (
            <div
              onClick={() => fileInputRef.current?.click()}
              className="border border-dashed border-[#C8B89A]/30 bg-[#1B1917] p-10 text-center cursor-pointer hover:border-[#C8B89A]/60 transition-colors"
            >
              <FileSpreadsheet className="w-9 h-9 text-[#C8B89A] mx-auto mb-3" />
              <div className="text-sm font-medium text-[#F2ECE1]">
                Click to choose an Excel (.xlsx) or CSV (.csv) menu file
              </div>
              <p className="text-xs text-[#9D9281] mt-1.5 max-w-md mx-auto">
                All rows are previewed with full validation and duplicate detection before anything is saved to your menu.
              </p>
            </div>
          )}

          {headerError && (
            <div className="p-4 border border-red-400/40 bg-red-950/25 text-red-200 text-xs flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>{headerError}</div>
            </div>
          )}

          {parsedRows.length > 0 && (
            <div className="space-y-4">
              {/* Summary & Import Options */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
                <div className="border border-[#C8B89A]/20 bg-[#1B1917] p-3">
                  <div className="text-[#9D9281]">Total Rows</div>
                  <div className="font-numeric text-lg text-[#F2ECE1] mt-0.5">
                    {importSummary.total}
                  </div>
                </div>
                <div className="border border-[#C8B89A]/20 bg-[#1B1917] p-3">
                  <div className="text-[#9D9281]">Valid Rows</div>
                  <div className="font-numeric text-lg text-emerald-400 mt-0.5">
                    {importSummary.ready}
                  </div>
                </div>
                <div className="border border-[#C8B89A]/20 bg-[#1B1917] p-3">
                  <div className="text-[#9D9281]">Row Errors</div>
                  <div className="font-numeric text-lg text-red-400 mt-0.5">
                    {importSummary.errors}
                  </div>
                </div>
                <div className="border border-[#C8B89A]/20 bg-[#1B1917] p-3">
                  <div className="text-[#9D9281]">Duplicates in File</div>
                  <div className="font-numeric text-lg text-amber-300 mt-0.5">
                    {importSummary.dupInFile}
                  </div>
                </div>
                <div className="border border-[#C8B89A]/20 bg-[#1B1917] p-3 col-span-2 sm:col-span-1">
                  <div className="text-[#9D9281]">Already in Menu</div>
                  <div className="font-numeric text-lg text-[#C8B89A] mt-0.5">
                    {importSummary.dupExisting}
                  </div>
                </div>
              </div>

              <div className="border border-[#C8B89A]/25 bg-[#1B1917] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 text-xs">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-4">
                    <span className="text-[#B8AE9E] uppercase tracking-wider">
                      Existing Duplicate Items:
                    </span>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer text-[#F2ECE1]">
                      <input
                        type="radio"
                        name="dupStrategy"
                        checked={duplicateStrategy === 'skip'}
                        onChange={() => setDuplicateStrategy('skip')}
                        className="accent-[#C8B89A]"
                      />
                      <span>Skip duplicates (prevent accidental duplicates)</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer text-[#F2ECE1]">
                      <input
                        type="radio"
                        name="dupStrategy"
                        checked={duplicateStrategy === 'update'}
                        onChange={() => setDuplicateStrategy('update')}
                        className="accent-[#C8B89A]"
                      />
                      <span>Update matching dishes</span>
                    </label>
                  </div>

                  {hasSamples && (
                    <label className="flex items-center gap-2 cursor-pointer text-[#D8CEBE]">
                      <input
                        type="checkbox"
                        checked={clearSamples}
                        onChange={(e) => setClearSamples(e.target.checked)}
                        className="accent-[#C8B89A]"
                      />
                      <span>
                        Clear untouched SAMPLE demo items &amp; sample categories so my real menu stays clean
                      </span>
                    </label>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setParsedRows([]);
                      setUploadedFileName('');
                      setHeaderError(null);
                    }}
                    className="px-3.5 py-2 border border-[#C8B89A]/25 text-[#D8CEBE] hover:bg-white/5"
                  >
                    Discard Preview
                  </button>
                  <button
                    type="button"
                    onClick={handleCommitImport}
                    disabled={busyBulk || importSummary.actionable <= 0}
                    className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-medium bg-[#C8B89A] text-[#0D0D0C] hover:bg-[#DFCFAF] disabled:opacity-40"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {busyBulk
                      ? 'Importing...'
                      : `Import ${importSummary.actionable} Item(s)`}
                  </button>
                </div>
              </div>

              {/* Full Preview Table of All Parsed Rows */}
              <div className="max-h-[420px] overflow-auto border border-[#C8B89A]/20">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#C8B89A]/20 text-[#9D9281] bg-[#1B1917] sticky top-0">
                    <tr>
                      <th className="p-2.5 w-12">Row</th>
                      <th className="p-2.5">Category</th>
                      <th className="p-2.5">Item Name</th>
                      <th className="p-2.5 text-right">Price</th>
                      <th className="p-2.5">Portions</th>
                      <th className="p-2.5">Availability</th>
                      <th className="p-2.5">Validation / Duplicate Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#C8B89A]/10">
                    {parsedRows.map((r) => {
                      const hasErr = Boolean(r.error);
                      const isDupFile = !hasErr && r.isDuplicateInFile;
                      const isDupExisting = !hasErr && !isDupFile && r.isDuplicateExisting;
                      return (
                        <tr
                          key={r.rowNumber}
                          className={
                            hasErr
                              ? 'bg-red-950/20'
                              : isDupFile
                              ? 'bg-amber-950/15 opacity-75'
                              : ''
                          }
                        >
                          <td className="p-2.5 font-numeric text-[#8C8170]">{r.rowNumber}</td>
                          <td className="p-2.5 text-[#C8B89A]">{r.categoryName || '—'}</td>
                          <td className="p-2.5 text-[#F2ECE1] font-medium">
                            {r.name || '—'}
                            {r.description && (
                              <div className="text-[11px] text-[#8C8170] font-normal truncate max-w-xs">
                                {r.description}
                              </div>
                            )}
                          </td>
                          <td className="p-2.5 text-right font-numeric text-[#DFCFAF]">
                            {formatPrice(r.price, currencySymbol)}
                          </td>
                          <td className="p-2.5 text-[#9D9281]">
                            {r.variations.length > 0
                              ? r.variations.map((v) => `${v.name} (${v.price})`).join(', ')
                              : 'Single'}
                          </td>
                          <td className="p-2.5">
                            <span
                              className={
                                r.isAvailable ? 'text-emerald-400' : 'text-amber-400'
                              }
                            >
                              {r.isAvailable ? 'Available' : 'Unavailable'}
                            </span>
                          </td>
                          <td className="p-2.5">
                            {hasErr ? (
                              <span className="text-red-400">{r.error}</span>
                            ) : isDupFile ? (
                              <span className="text-amber-300">
                                Duplicate inside file (auto-skipped)
                              </span>
                            ) : isDupExisting ? (
                              <span className="text-[#C8B89A]">
                                {duplicateStrategy === 'skip'
                                  ? 'Already in menu (will skip)'
                                  : 'Already in menu (will update)'}
                              </span>
                            ) : (
                              <span className="text-emerald-400">Ready</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: BULK PRICES, STATUS & MOVE CATEGORY */}
      {subTab === 'actions' && (
        <div className="space-y-4">
          <div className="border border-[#C8B89A]/20 bg-[#141311] p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <select
                  value={filterCat}
                  onChange={(e) => {
                    setFilterCat(e.target.value);
                    setSelectedIds([]);
                  }}
                  className="px-3 py-2 text-sm bg-[#1B1917] border border-[#C8B89A]/25 text-[#F2ECE1]"
                >
                  <option value="all">All Categories</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <span className="text-xs font-numeric text-[#C8B89A]">
                  {selectedIds.length} selected
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={selectedIds.length === 0 || busyBulk}
                  onClick={() => runBulkPatch({ isAvailable: true }, 'Mark Available')}
                  className="px-3 py-1.5 text-xs border border-emerald-400/35 text-emerald-300 disabled:opacity-40"
                >
                  Mark Available
                </button>
                <button
                  type="button"
                  disabled={selectedIds.length === 0 || busyBulk}
                  onClick={() => runBulkPatch({ isAvailable: false }, 'Mark Unavailable')}
                  className="px-3 py-1.5 text-xs border border-amber-400/35 text-amber-300 disabled:opacity-40"
                >
                  Mark Unavailable
                </button>
                <button
                  type="button"
                  disabled={selectedIds.length === 0 || busyBulk}
                  onClick={() => runBulkPatch({ isVisible: true }, 'Show on Menu')}
                  className="px-3 py-1.5 text-xs border border-[#C8B89A]/35 text-[#F2ECE1] disabled:opacity-40"
                >
                  Show
                </button>
                <button
                  type="button"
                  disabled={selectedIds.length === 0 || busyBulk}
                  onClick={() => runBulkPatch({ isVisible: false }, 'Hide from Menu')}
                  className="px-3 py-1.5 text-xs border border-[#C8B89A]/35 text-[#9D9281] disabled:opacity-40"
                >
                  Hide
                </button>
                <button
                  type="button"
                  disabled={selectedIds.length === 0 || busyBulk}
                  onClick={() => setConfirmDeleteOpen(true)}
                  className="px-3 py-1.5 text-xs border border-red-400/35 text-red-400 disabled:opacity-40"
                >
                  Delete Selected
                </button>
              </div>
            </div>

            {/* Bulk Price Adjuster + Move Category */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pt-3 border-t border-[#C8B89A]/15 text-sm">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="text-xs uppercase tracking-wider text-[#B8AE9E]">
                  Adjust Prices:
                </span>
                <select
                  value={priceMode}
                  onChange={(e) => setPriceMode(e.target.value as 'percent' | 'fixed')}
                  className="px-2.5 py-1.5 text-xs bg-[#1B1917] border border-[#C8B89A]/25 text-[#F2ECE1]"
                >
                  <option value="percent">Percentage (%)</option>
                  <option value="fixed">Fixed ({currencySymbol})</option>
                </select>
                <input
                  type="number"
                  value={priceDelta}
                  onChange={(e) => setPriceDelta(e.target.value)}
                  placeholder="e.g. 10 or -50"
                  className="w-24 px-2.5 py-1.5 text-xs font-numeric bg-[#1B1917] border border-[#C8B89A]/25 text-[#F2ECE1]"
                />
                <button
                  type="button"
                  onClick={applyBulkPrice}
                  disabled={selectedIds.length === 0 || busyBulk}
                  className="px-3.5 py-1.5 text-xs font-medium bg-[#C8B89A] text-[#0D0D0C] hover:bg-[#DFCFAF] disabled:opacity-40"
                >
                  Apply Price
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs uppercase tracking-wider text-[#B8AE9E]">
                  Move Category:
                </span>
                <select
                  value={moveCategoryId}
                  onChange={(e) => setMoveCategoryId(e.target.value)}
                  className="px-2.5 py-1.5 text-xs bg-[#1B1917] border border-[#C8B89A]/25 text-[#F2ECE1]"
                >
                  <option value="">Select category...</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={applyBulkMoveCategory}
                  disabled={selectedIds.length === 0 || !moveCategoryId || busyBulk}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs border border-[#C8B89A]/40 text-[#F2ECE1] hover:bg-white/5 disabled:opacity-40"
                >
                  <FolderInput className="w-3.5 h-3.5" />
                  Move Selected
                </button>
              </div>
            </div>
          </div>

          <div className="border border-[#C8B89A]/20 bg-[#141311] overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#C8B89A]/20 text-xs uppercase tracking-wider text-[#9D9281]">
                <tr>
                  <th className="p-3.5 w-10">
                    <button
                      type="button"
                      onClick={toggleSelectAll}
                      aria-label="Select all items"
                      className="text-[#C8B89A]"
                    >
                      <CheckSquare className="w-4 h-4" />
                    </button>
                  </th>
                  <th className="p-3.5">Dish Name</th>
                  <th className="p-3.5">Category</th>
                  <th className="p-3.5 text-right">Current Price</th>
                  <th className="p-3.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#C8B89A]/10">
                {visibleItems.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-[#9D9281]">
                      No items found in this filter.
                    </td>
                  </tr>
                ) : (
                  visibleItems.map((item) => {
                    const checked = selectedIds.includes(item.id);
                    return (
                      <tr
                        key={item.id}
                        onClick={() => toggleId(item.id)}
                        className={`cursor-pointer transition-colors ${
                          checked ? 'bg-[#C8B89A]/10' : 'hover:bg-white/[0.02]'
                        }`}
                      >
                        <td className="p-3.5" onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleId(item.id)}
                            className="accent-[#C8B89A]"
                          />
                        </td>
                        <td className="p-3.5 font-medium text-[#F2ECE1]">
                          {item.name}
                          {item.isSample && (
                            <span className="ml-2 text-[10px] uppercase tracking-wider text-[#C8B89A]">
                              SAMPLE
                            </span>
                          )}
                        </td>
                        <td className="p-3.5 text-[#9D9281]">
                          {categoryMap.get(item.categoryId) || 'Uncategorized'}
                        </td>
                        <td className="p-3.5 text-right font-numeric text-[#DFCFAF]">
                          {formatPrice(item.price, currencySymbol)}
                        </td>
                        <td className="p-3.5 text-xs">
                          <span className={item.isAvailable ? 'text-emerald-400' : 'text-amber-400'}>
                            {item.isAvailable ? 'Available' : 'Unavailable'}
                          </span>
                          {' · '}
                          <span className="text-[#9D9281]">
                            {item.isVisible ? 'Visible' : 'Hidden'}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: MULTI-ROW QUICK ADD */}
      {subTab === 'quick-add' && (
        <div className="border border-[#C8B89A]/20 bg-[#141311] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-editorial text-2xl font-semibold">Batch Add Dishes</h2>
              <p className="text-xs text-[#9D9281]">
                New category names typed here are created automatically. Optional portions format: Half:1400; Full:2600
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                setQuickRows((prev) => [
                  ...prev,
                  {
                    key: `${Date.now()}_${prev.length}`,
                    categoryName: categories[0]?.name || '',
                    name: '',
                    subtitle: '',
                    price: '',
                    portionsText: '',
                  },
                ])
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-[#C8B89A]/35 text-[#C8B89A]"
            >
              <Plus className="w-3.5 h-3.5" /> Add Row
            </button>
          </div>

          {hasSamples && (
            <label className="flex items-center gap-2 text-xs text-[#D8CEBE] cursor-pointer">
              <input
                type="checkbox"
                checked={clearSamples}
                onChange={(e) => setClearSamples(e.target.checked)}
                className="accent-[#C8B89A]"
              />
              <span>Clear untouched SAMPLE demo items when saving these real dishes</span>
            </label>
          )}

          <div className="space-y-2.5 overflow-x-auto">
            {quickRows.map((row, idx) => (
              <div key={row.key} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                <input
                  type="text"
                  list="existing-cats"
                  placeholder="Category"
                  value={row.categoryName}
                  onChange={(e) => {
                    const next = [...quickRows];
                    next[idx] = { ...row, categoryName: e.target.value };
                    setQuickRows(next);
                  }}
                  className="sm:col-span-2 px-3 py-2 text-sm bg-[#1B1917] border border-[#C8B89A]/25 text-[#F2ECE1]"
                />
                <input
                  type="text"
                  placeholder="Dish Name *"
                  value={row.name}
                  onChange={(e) => {
                    const next = [...quickRows];
                    next[idx] = { ...row, name: e.target.value };
                    setQuickRows(next);
                  }}
                  className="sm:col-span-3 px-3 py-2 text-sm bg-[#1B1917] border border-[#C8B89A]/25 text-[#F2ECE1]"
                />
                <input
                  type="text"
                  placeholder="Subtitle (optional)"
                  value={row.subtitle}
                  onChange={(e) => {
                    const next = [...quickRows];
                    next[idx] = { ...row, subtitle: e.target.value };
                    setQuickRows(next);
                  }}
                  className="sm:col-span-3 px-3 py-2 text-sm bg-[#1B1917] border border-[#C8B89A]/25 text-[#F2ECE1]"
                />
                <input
                  type="text"
                  placeholder="Portions (Half:1200; Full:2200)"
                  value={row.portionsText}
                  onChange={(e) => {
                    const next = [...quickRows];
                    next[idx] = { ...row, portionsText: e.target.value };
                    setQuickRows(next);
                  }}
                  className="sm:col-span-2 px-3 py-2 text-sm bg-[#1B1917] border border-[#C8B89A]/25 text-[#F2ECE1]"
                />
                <div className="sm:col-span-2 flex items-center gap-1.5">
                  <input
                    type="number"
                    min="0"
                    placeholder={`Price (${currencySymbol})`}
                    value={row.price}
                    onChange={(e) => {
                      const next = [...quickRows];
                      next[idx] = { ...row, price: e.target.value };
                      setQuickRows(next);
                    }}
                    className="w-full px-3 py-2 text-sm font-numeric bg-[#1B1917] border border-[#C8B89A]/25 text-[#F2ECE1]"
                  />
                  <button
                    type="button"
                    onClick={() => setQuickRows(quickRows.filter((_, i) => i !== idx))}
                    aria-label="Remove row"
                    className="p-2 text-red-400 hover:bg-red-950/30"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
            <datalist id="existing-cats">
              {categories.map((c) => (
                <option key={c.id} value={c.name} />
              ))}
            </datalist>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="button"
              onClick={handleQuickAddSubmit}
              disabled={busyBulk}
              className="px-5 py-2.5 text-sm font-medium bg-[#C8B89A] text-[#0D0D0C] hover:bg-[#DFCFAF] disabled:opacity-50"
            >
              {busyBulk ? 'Saving Batch...' : 'Save All Filled Dishes'}
            </button>
          </div>
        </div>
      )}

      <ConfirmModal
        open={confirmDeleteOpen}
        title={`Delete ${selectedIds.length} Selected Item(s)?`}
        description="This permanently removes the selected dishes from your draft menu."
        confirmLabel="Delete Selected"
        destructive
        busy={busyBulk}
        onConfirm={handleBulkDelete}
        onCancel={() => setConfirmDeleteOpen(false)}
      />
    </div>
  );
}
