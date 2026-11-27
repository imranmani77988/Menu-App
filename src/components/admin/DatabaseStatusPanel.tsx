import { useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Database,
  History,
  Loader2,
  RefreshCw,
  RotateCcw,
  Trash2,
  WifiOff,
} from 'lucide-react';
import {
  AdminStats,
  DatabaseStatusInfo,
  MenuBackup,
  PublishConfig,
} from '../../types/menu';
import { ConfirmModal } from '../ConfirmModal';

interface DatabaseStatusPanelProps {
  dbStatus: DatabaseStatusInfo;
  stats: AdminStats;
  mediaCount: number;
  backups: MenuBackup[];
  publishConfig: PublishConfig;
  refreshing?: boolean;
  onRefreshFromDb: () => Promise<void>;
  onRetryLastError: () => Promise<void>;
  onCreateBackup: (note: string) => Promise<void>;
  onRestoreBackup: (backupId: string) => Promise<void>;
  onDeleteBackup: (backupId: string) => Promise<void>;
}

function formatDateTime(ms: number | null | undefined): string {
  if (!ms) return 'Not yet recorded';
  try {
    return new Date(ms).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return 'Recorded';
  }
}

export function DatabaseStatusPanel({
  dbStatus,
  stats,
  mediaCount,
  backups,
  publishConfig,
  refreshing = false,
  onRefreshFromDb,
  onRetryLastError,
  onCreateBackup,
  onRestoreBackup,
  onDeleteBackup,
}: DatabaseStatusPanelProps) {
  const [backupNote, setBackupNote] = useState('');
  const [creatingBackup, setCreatingBackup] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [restoreTarget, setRestoreTarget] = useState<MenuBackup | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<MenuBackup | null>(null);
  const [deleting, setDeleting] = useState(false);

  const handleCreateBackup = async () => {
    setCreatingBackup(true);
    try {
      await onCreateBackup(backupNote.trim() || 'Manual Admin Backup');
      setBackupNote('');
    } finally {
      setCreatingBackup(false);
    }
  };

  const handleRetry = async () => {
    setRetrying(true);
    try {
      await onRetryLastError();
    } finally {
      setRetrying(false);
    }
  };

  const handleConfirmRestore = async () => {
    if (!restoreTarget) return;
    setRestoring(true);
    try {
      await onRestoreBackup(restoreTarget.id);
      setRestoreTarget(null);
    } finally {
      setRestoring(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await onDeleteBackup(deleteTarget.id);
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const statusBadge =
    dbStatus.connectionState === 'connected' ? (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs border border-emerald-400/35 bg-emerald-950/25 text-emerald-300">
        <CheckCircle2 className="w-3.5 h-3.5" />
        Connected
      </span>
    ) : dbStatus.connectionState === 'offline' ? (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs border border-amber-400/40 bg-amber-950/30 text-amber-300">
        <WifiOff className="w-3.5 h-3.5" />
        Offline
      </span>
    ) : dbStatus.connectionState === 'connecting' ? (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs border border-[#C8B89A]/35 text-[#C8B89A]">
        <Loader2 className="w-3.5 h-3.5 animate-spin" />
        Syncing...
      </span>
    ) : (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs border border-red-400/45 bg-red-950/30 text-red-300">
        <AlertTriangle className="w-3.5 h-3.5" />
        Connection Error
      </span>
    );

  return (
    <div className="space-y-5">
      {/* Database Status Card */}
      <div className="border border-[#C8B89A]/25 bg-[#141311] p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#C8B89A]/15 pb-4">
          <div className="flex items-start gap-3">
            <Database className="w-5 h-5 text-[#C8B89A] shrink-0 mt-1" />
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="font-editorial text-2xl font-semibold text-[#F2ECE1]">
                  Firebase Database Status
                </h2>
                {statusBadge}
              </div>
              <p className="text-xs text-[#9D9281] mt-1">
                All menu items, categories, images, homepage links, and settings are persisted permanently in Cloud Firestore &amp; Firebase Storage.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void onRefreshFromDb()}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs border border-[#C8B89A]/35 text-[#F2ECE1] hover:bg-white/5 disabled:opacity-50 whitespace-nowrap self-start sm:self-auto"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            {refreshing ? 'Refreshing...' : 'Refresh From DB'}
          </button>
        </div>

        {dbStatus.lastSaveError && (
          <div className="p-3.5 border border-red-400/40 bg-red-950/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-red-200">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">Not Saved — Connection Error</div>
                <div className="text-red-200/90 mt-0.5">{dbStatus.lastSaveError}</div>
              </div>
            </div>
            {dbStatus.pendingRetryLabel && (
              <button
                type="button"
                onClick={() => void handleRetry()}
                disabled={retrying}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-red-400/20 border border-red-300/40 text-red-100 hover:bg-red-400/30 shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {retrying ? 'Retrying...' : `Retry: ${dbStatus.pendingRetryLabel}`}
              </button>
            )}
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="border border-[#C8B89A]/15 bg-[#1B1917] p-3">
            <div className="text-[#9D9281]">Categories Saved</div>
            <div className="font-numeric text-lg text-[#F2ECE1] mt-0.5">
              {stats.totalCategories}
            </div>
          </div>
          <div className="border border-[#C8B89A]/15 bg-[#1B1917] p-3">
            <div className="text-[#9D9281]">Menu Items Saved</div>
            <div className="font-numeric text-lg text-[#F2ECE1] mt-0.5">
              {stats.totalItems}
            </div>
          </div>
          <div className="border border-[#C8B89A]/15 bg-[#1B1917] p-3">
            <div className="text-[#9D9281]">Cloud Images</div>
            <div className="font-numeric text-lg text-[#C8B89A] mt-0.5">
              {mediaCount}
            </div>
          </div>
          <div className="border border-[#C8B89A]/15 bg-[#1B1917] p-3">
            <div className="text-[#9D9281]">Saved Backups</div>
            <div className="font-numeric text-lg text-emerald-400 mt-0.5">
              {backups.length}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs text-[#B8AE9E] pt-1">
          <div className="truncate">
            <span className="text-[#8C8170]">Project:</span>{' '}
            <span className="font-numeric text-[#DFCFAF]">{dbStatus.projectId}</span>
          </div>
          <div className="truncate">
            <span className="text-[#8C8170]">Last Saved:</span>{' '}
            <span className="text-[#F2ECE1]">
              {dbStatus.lastSavedAtMs
                ? `${formatDateTime(dbStatus.lastSavedAtMs)}${dbStatus.lastActionLabel ? ` (${dbStatus.lastActionLabel})` : ''}`
                : 'No edits this session'}
            </span>
          </div>
          <div className="truncate">
            <span className="text-[#8C8170]">Last Live Publish:</span>{' '}
            <span className="text-[#F2ECE1]">
              {publishConfig.isPublished && publishConfig.publishedAtMs
                ? `v${publishConfig.version} · ${formatDateTime(publishConfig.publishedAtMs)}`
                : publishConfig.isPublished
                ? `v${publishConfig.version}`
                : 'Unpublished'}
            </span>
          </div>
        </div>
      </div>

      {/* Backup & Recovery Card */}
      <div className="border border-[#C8B89A]/25 bg-[#141311] p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#C8B89A]/15 pb-4">
          <div className="flex items-start gap-3">
            <History className="w-5 h-5 text-[#C8B89A] shrink-0 mt-1" />
            <div>
              <h2 className="font-editorial text-2xl font-semibold text-[#F2ECE1]">
                Backup &amp; Point-in-Time Recovery
              </h2>
              <p className="text-xs text-[#9D9281] mt-1">
                Safety snapshots are saved automatically before bulk imports or destructive cleanups, or create a manual backup anytime.
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2 w-full lg:w-auto">
            <input
              type="text"
              maxLength={120}
              value={backupNote}
              onChange={(e) => setBackupNote(e.target.value)}
              placeholder="Optional backup label (e.g. Pre-Ramadan menu)"
              className="px-3 py-2 text-xs bg-[#1B1917] border border-[#C8B89A]/25 text-[#F2ECE1] placeholder:text-[#8C8170] sm:w-64 focus:outline-none focus:border-[#C8B89A]"
            />
            <button
              type="button"
              onClick={() => void handleCreateBackup()}
              disabled={creatingBackup}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#C8B89A] text-[#0D0D0C] hover:bg-[#DFCFAF] disabled:opacity-50 whitespace-nowrap"
            >
              {creatingBackup ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Archive className="w-3.5 h-3.5" />
              )}
              {creatingBackup ? 'Backing Up...' : 'Backup Now'}
            </button>
          </div>
        </div>

        {backups.length === 0 ? (
          <div className="p-6 border border-dashed border-[#C8B89A]/20 text-center text-xs text-[#9D9281]">
            No snapshots created yet. Click <strong>Backup Now</strong> to save a full restore point of your categories, items, homepage, and settings.
          </div>
        ) : (
          <div className="divide-y divide-[#C8B89A]/15 border border-[#C8B89A]/15">
            {backups.map((bkp) => (
              <div
                key={bkp.id}
                className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-white/[0.02]"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="text-sm font-medium text-[#F2ECE1] truncate">
                    {bkp.note || 'Menu Snapshot'}
                  </div>
                  <div className="text-xs text-[#9D9281] flex flex-wrap gap-x-3 gap-y-0.5">
                    <span>{formatDateTime(bkp.createdAtMs)}</span>
                    <span className="font-numeric text-[#C8B89A]">
                      {bkp.categoryCount} categories · {bkp.itemCount} items
                    </span>
                    <span className="truncate">By {bkp.createdByEmail || 'admin'}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setRestoreTarget(bkp)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-[#C8B89A]/40 text-[#DFCFAF] hover:bg-white/5"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Restore Backup
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(bkp)}
                    aria-label={`Delete backup ${bkp.note}`}
                    className="p-1.5 border border-red-400/30 text-red-400 hover:bg-red-950/30"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <ConfirmModal
        open={Boolean(restoreTarget)}
        title="Restore This Backup Snapshot?"
        description={`This will restore ${restoreTarget?.categoryCount ?? 0} categories, ${
          restoreTarget?.itemCount ?? 0
        } menu items, homepage settings, and branding into your draft workspace. A safety backup of your current state is created automatically before restoring.`}
        confirmLabel="Restore Snapshot to Draft"
        busy={restoring}
        onConfirm={handleConfirmRestore}
        onCancel={() => setRestoreTarget(null)}
      />

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Backup Snapshot?"
        description={`Permanently delete "${deleteTarget?.note || 'this backup'}" from Firebase? Your live menu and draft items will not be affected.`}
        confirmLabel="Delete Backup"
        destructive
        busy={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
