import { useState } from 'react';
import { ImagePlus, Trash2 } from 'lucide-react';
import { MediaAsset } from '../../types/menu';
import { deleteAdminMedia } from '../../lib/apiClient';
import { useToast } from '../ToastProvider';
import { ImageCropModal } from '../ImageCropModal';
import { ConfirmModal } from '../ConfirmModal';

interface MediaLibraryProps {
  media: MediaAsset[];
  onRefresh: () => Promise<void>;
}

export function MediaLibrary({ media, onRefresh }: MediaLibraryProps) {
  const { notify } = useToast();
  const [cropOpen, setCropOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<MediaAsset | null>(null);
  const [deleting, setDeleting] = useState(false);

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteAdminMedia(deleteTarget.id);
      await onRefresh();
      notify('Media asset removed.');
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
            Image &amp; Media Library
          </h1>
          <p className="text-sm text-[#9D9281] mt-1">
            All uploaded logos, category photos, and food photography optimized for rapid mobile delivery.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setCropOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium bg-[#C8B89A] text-[#0D0D0C] hover:bg-[#DFCFAF] self-start sm:self-auto whitespace-nowrap"
        >
          <ImagePlus className="w-4 h-4" />
          Upload Optimized Image
        </button>
      </div>

      {media.length === 0 ? (
        <div className="border border-[#C8B89A]/20 bg-[#141311] p-12 text-center">
          <p className="font-editorial text-2xl font-semibold mb-2">No Uploaded Media Yet</p>
          <p className="text-sm text-[#9D9281] mb-5">
            Images uploaded from your restaurant logo, categories, or dishes appear here automatically.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
          {media.map((asset) => (
            <div
              key={asset.id}
              className="border border-[#C8B89A]/20 bg-[#141311] flex flex-col overflow-hidden"
            >
              <div className="aspect-[4/3] bg-[#1B1917] overflow-hidden flex items-center justify-center">
                <img
                  src={asset.url}
                  alt={asset.name}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-3 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <div className="text-[#F2ECE1] truncate font-medium">{asset.name}</div>
                  <div className="text-[#8C8170] font-numeric">
                    {asset.usage} · {Math.max(1, Math.round(asset.sizeBytes / 1024))} KB
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(asset)}
                  aria-label={`Delete ${asset.name}`}
                  className="p-1.5 text-red-400 hover:bg-red-950/30 border border-red-400/25 shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <ImageCropModal
        open={cropOpen}
        title="Upload to Media Library"
        usage="general"
        onClose={() => setCropOpen(false)}
        onSaved={async () => {
          await onRefresh();
          notify('Image optimized and saved to media library.');
        }}
      />

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Remove Media Asset?"
        description="Make sure this image is no longer assigned to a dish or category before deleting it from storage."
        confirmLabel="Delete Image"
        destructive
        busy={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
