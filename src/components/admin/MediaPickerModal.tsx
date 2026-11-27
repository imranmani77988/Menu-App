import { Check, Images, X } from 'lucide-react';
import { MediaAsset } from '../../types/menu';

interface MediaPickerModalProps {
  open: boolean;
  media: MediaAsset[];
  title?: string;
  selectedUrl?: string;
  onSelect: (asset: MediaAsset) => void;
  onClose: () => void;
}

export function MediaPickerModal({
  open,
  media,
  title = 'Choose from Image Library',
  selectedUrl = '',
  onSelect,
  onClose,
}: MediaPickerModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl bg-[#151412] border border-[#C8B89A]/30 text-[#F2ECE1] shadow-2xl max-h-[88vh] flex flex-col"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#C8B89A]/20">
          <div>
            <h3 className="font-editorial text-2xl font-semibold">{title}</h3>
            <p className="text-xs text-[#9D9281]">
              Select any previously uploaded image to apply it immediately.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close media picker"
            className="text-[#9D9281] hover:text-[#F2ECE1] p-1"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto">
          {media.length === 0 ? (
            <div className="border border-dashed border-[#C8B89A]/25 bg-[#1B1917] p-10 text-center space-y-2">
              <Images className="w-8 h-8 text-[#8C8170] mx-auto" />
              <p className="text-sm text-[#F2ECE1] font-medium">Your Image Library is empty</p>
              <p className="text-xs text-[#9D9281]">
                Upload a picture first and it will be stored here for reuse across your website.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5">
              {media.map((asset) => {
                const isSelected = selectedUrl && asset.url === selectedUrl;
                return (
                  <button
                    key={asset.id}
                    type="button"
                    onClick={() => {
                      onSelect(asset);
                      onClose();
                    }}
                    className={`group text-left border bg-[#1B1917] overflow-hidden transition-colors ${
                      isSelected
                        ? 'border-[#C8B89A] ring-1 ring-[#C8B89A]'
                        : 'border-[#C8B89A]/20 hover:border-[#C8B89A]/70'
                    }`}
                  >
                    <div className="relative aspect-[4/3] bg-[#11100E] overflow-hidden flex items-center justify-center">
                      <img
                        src={asset.url}
                        alt={asset.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                      />
                      {isSelected && (
                        <span className="absolute top-2 right-2 w-6 h-6 bg-[#C8B89A] text-[#0D0D0C] flex items-center justify-center">
                          <Check className="w-3.5 h-3.5" />
                        </span>
                      )}
                    </div>
                    <div className="p-2 text-[11px]">
                      <div className="truncate text-[#F2ECE1] font-medium">{asset.name}</div>
                      <div className="text-[#8C8170] uppercase tracking-wider text-[10px]">
                        {asset.usage}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
