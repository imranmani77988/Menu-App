import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Archive,
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  Globe,
  PowerOff,
  QrCode,
  RefreshCw,
} from 'lucide-react';
import { PublishConfig, RestaurantSettings } from '../../types/menu';
import { useToast } from '../ToastProvider';
import { ConfirmModal } from '../ConfirmModal';

interface PublishAndQrStudioProps {
  settings: RestaurantSettings;
  publishConfig: PublishConfig;
  publishing: boolean;
  onPreviewMenu: () => void;
  onPublishMenu: () => void;
  onUnpublishMenu: () => Promise<void>;
  onCreateBackup?: (note: string) => Promise<void>;
}

export function PublishAndQrStudio({
  settings,
  publishConfig,
  publishing,
  onPreviewMenu,
  onPublishMenu,
  onUnpublishMenu,
  onCreateBackup,
}: PublishAndQrStudioProps) {
  const { notify } = useToast();
  const [qrTarget, setQrTarget] = useState<'/' | '/menu'>('/');
  const publicUrl = `${window.location.origin}${qrTarget}`;

  const [qrTheme, setQrTheme] = useState<'dark' | 'light'>('dark');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [unpublishConfirmOpen, setUnpublishConfirmOpen] = useState(false);
  const [unpublishing, setUnpublishing] = useState(false);
  const [backingUp, setBackingUp] = useState(false);

  const generateQr = async (themeMode = qrTheme) => {
    try {
      const url = await QRCode.toDataURL(publicUrl, {
        width: 720,
        margin: 2,
        color:
          themeMode === 'dark'
            ? { dark: '#F2ECE1', light: '#12110F' }
            : { dark: '#141311', light: '#FAF7F2' },
        errorCorrectionLevel: 'H',
      });
      setQrDataUrl(url);
    } catch {
      notify('Unable to generate QR code.', 'error');
    }
  };

  useEffect(() => {
    generateQr(qrTheme);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qrTheme, publicUrl]);

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(publicUrl);
      setCopied(true);
      notify('Public menu link copied to clipboard.');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      notify('Could not copy automatically. Copy the link from the box.', 'info');
    }
  };

  const handleDownloadQrPng = async () => {
    if (!qrDataUrl) return;
    const canvas = document.createElement('canvas');
    canvas.width = 900;
    canvas.height = 1120;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const isDark = qrTheme === 'dark';
    ctx.fillStyle = isDark ? '#12110F' : '#FAF7F2';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle champagne frame
    ctx.strokeStyle = isDark ? '#C8B89A' : '#8A7455';
    ctx.lineWidth = 3;
    ctx.strokeRect(36, 36, canvas.width - 72, canvas.height - 72);

    ctx.fillStyle = isDark ? '#F2ECE1' : '#1B1814';
    ctx.textAlign = 'center';
    ctx.font = '600 46px Georgia, serif';
    ctx.fillText(settings.name || 'Digital Menu', canvas.width / 2, 130);

    ctx.fillStyle = isDark ? '#C8B89A' : '#7A6A56';
    ctx.font = '500 22px sans-serif';
    ctx.fillText('SCAN FOR DIGITAL MENU', canvas.width / 2, 178);

    const qrImg = new Image();
    qrImg.onload = () => {
      ctx.drawImage(qrImg, 130, 230, 640, 640);
      ctx.fillStyle = isDark ? '#9D9281' : '#5B5247';
      ctx.font = '400 20px monospace';
      ctx.fillText(publicUrl.replace(/^https?:\/\//, ''), canvas.width / 2, 955);

      const link = document.createElement('a');
      link.download = `${(settings.name || 'restaurant').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-menu-qr.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
      notify('Table QR card downloaded.');
    };
    qrImg.src = qrDataUrl;
  };

  const handleConfirmUnpublish = async () => {
    setUnpublishing(true);
    try {
      await onUnpublishMenu();
      setUnpublishConfirmOpen(false);
    } finally {
      setUnpublishing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-editorial text-3xl font-semibold text-[#F2ECE1]">
          Customer Display &amp; Live Menu
        </h1>
        <p className="text-sm text-[#9D9281] mt-1">
          Preview your draft edits, publish live updates to customers, and download table QR codes.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Publish Controls */}
        <div className="lg:col-span-7 border border-[#C8B89A]/20 bg-[#141311] p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#C8B89A]/15 pb-5">
            <div>
              <div className="text-xs uppercase tracking-wider text-[#9D9281]">Live Menu Status</div>
              <div className="flex items-center gap-3 mt-1.5">
                <span
                  className={`font-editorial text-2xl font-semibold ${
                    publishConfig.isPublished ? 'text-emerald-400' : 'text-amber-400'
                  }`}
                >
                  {publishConfig.isPublished ? 'Published & Live' : 'Unpublished (Offline)'}
                </span>
                <span className="font-numeric text-xs text-[#9D9281]">
                  Version {publishConfig.version || 0}
                </span>
              </div>
              {publishConfig.hasUnpublishedChanges && (
                <p className="text-xs text-[#C8B89A] mt-1">
                  You have draft edits that are not yet visible to customers.
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <button
              type="button"
              onClick={onPreviewMenu}
              className="inline-flex items-center justify-center gap-2 px-4 py-3 text-sm border border-[#C8B89A]/40 text-[#F2ECE1] hover:bg-white/5 transition-colors"
            >
              <Eye className="w-4 h-4" />
              Preview Menu
            </button>

            <button
              type="button"
              onClick={onPublishMenu}
              disabled={publishing}
              className="inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-medium bg-[#C8B89A] text-[#0D0D0C] hover:bg-[#DFCFAF] transition-colors disabled:opacity-50"
            >
              <Globe className="w-4 h-4" />
              {publishing ? 'Publishing...' : 'Publish Changes'}
            </button>

            <button
              type="button"
              onClick={() => setUnpublishConfirmOpen(true)}
              disabled={!publishConfig.isPublished}
              className="inline-flex items-center justify-center gap-2 px-4 py-3 text-sm border border-red-400/35 text-red-300 hover:bg-red-950/30 transition-colors disabled:opacity-35"
            >
              <PowerOff className="w-4 h-4" />
              Unpublish Menu
            </button>
          </div>

          {onCreateBackup && (
            <div className="flex flex-wrap items-center justify-between gap-3 border border-[#C8B89A]/15 bg-[#191714] px-4 py-3 text-xs">
              <span className="text-[#9D9281]">
                Save a versioned restore point of your current draft in Firebase before publishing.
              </span>
              <button
                type="button"
                disabled={backingUp}
                onClick={async () => {
                  setBackingUp(true);
                  try {
                    await onCreateBackup(`Pre-publish snapshot (v${(publishConfig.version || 0) + 1})`);
                  } finally {
                    setBackingUp(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#C8B89A]/35 text-[#DFCFAF] hover:bg-white/5 disabled:opacity-50"
              >
                <Archive className="w-3.5 h-3.5" />
                {backingUp ? 'Saving Backup...' : 'Save Backup Snapshot'}
              </button>
            </div>
          )}

          {/* Public URL Box */}
          <div className="border-t border-[#C8B89A]/15 pt-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="block text-xs uppercase tracking-wider text-[#B8AE9E]">
                Public Website &amp; QR Destination
              </label>
              <div className="flex border border-[#C8B89A]/25 text-xs">
                <button
                  type="button"
                  onClick={() => setQrTarget('/')}
                  className={`px-2.5 py-1 ${
                    qrTarget === '/' ? 'bg-[#C8B89A] text-[#0D0D0C] font-medium' : 'text-[#9D9281]'
                  }`}
                >
                  Homepage Hub (/)
                </button>
                <button
                  type="button"
                  onClick={() => setQrTarget('/menu')}
                  className={`px-2.5 py-1 border-l border-[#C8B89A]/25 ${
                    qrTarget === '/menu' ? 'bg-[#C8B89A] text-[#0D0D0C] font-medium' : 'text-[#9D9281]'
                  }`}
                >
                  Direct Menu (/menu)
                </button>
              </div>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                readOnly
                value={publicUrl}
                className="flex-1 px-3.5 py-2.5 text-sm font-numeric bg-[#1B1917] border border-[#C8B89A]/25 text-[#DFCFAF]"
              />
              <button
                type="button"
                onClick={handleCopyUrl}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm border border-[#C8B89A]/35 text-[#F2ECE1] hover:bg-white/5 whitespace-nowrap"
              >
                {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                {copied ? 'Copied' : 'Copy Link'}
              </button>
              <a
                href={publicUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm border border-[#C8B89A]/35 text-[#C8B89A] hover:bg-white/5 whitespace-nowrap"
              >
                <ExternalLink className="w-4 h-4" />
                Open Live
              </a>
            </div>
          </div>
        </div>

        {/* QR Code Generator Card */}
        <div className="lg:col-span-5 border border-[#C8B89A]/20 bg-[#141311] p-6 space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-editorial text-2xl font-semibold">Table QR Code</h2>
              <p className="text-xs text-[#9D9281]">Print and place on dining tables</p>
            </div>
            <div className="flex border border-[#C8B89A]/25 text-xs">
              <button
                type="button"
                onClick={() => setQrTheme('dark')}
                className={`px-3 py-1.5 ${
                  qrTheme === 'dark' ? 'bg-[#C8B89A] text-[#0D0D0C] font-medium' : 'text-[#9D9281]'
                }`}
              >
                Dark
              </button>
              <button
                type="button"
                onClick={() => setQrTheme('light')}
                className={`px-3 py-1.5 ${
                  qrTheme === 'light' ? 'bg-[#C8B89A] text-[#0D0D0C] font-medium' : 'text-[#9D9281]'
                }`}
              >
                Print Light
              </button>
            </div>
          </div>

          <div
            className={`p-6 border border-[#C8B89A]/30 flex flex-col items-center text-center ${
              qrTheme === 'dark' ? 'bg-[#12110F] text-[#F2ECE1]' : 'bg-[#FAF7F2] text-[#1B1814]'
            }`}
          >
            <div className="font-editorial text-xl font-semibold mb-1">
              {settings.name || 'Restaurant Menu'}
            </div>
            <div className="text-[10px] uppercase tracking-[0.2em] opacity-70 mb-4">
              Scan for Digital Menu
            </div>
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt="Restaurant Menu QR Code"
                className="w-48 h-48 object-contain"
              />
            ) : (
              <div className="w-48 h-48 flex items-center justify-center border border-dashed border-[#C8B89A]/30">
                <QrCode className="w-10 h-10 opacity-40" />
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => {
                generateQr(qrTheme);
                notify('QR code refreshed.');
              }}
              className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 text-sm border border-[#C8B89A]/30 text-[#F2ECE1] hover:bg-white/5"
            >
              <RefreshCw className="w-4 h-4" />
              Generate QR
            </button>
            <button
              type="button"
              onClick={handleDownloadQrPng}
              disabled={!qrDataUrl}
              className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 text-sm font-medium bg-[#C8B89A] text-[#0D0D0C] hover:bg-[#DFCFAF] disabled:opacity-40"
            >
              <Download className="w-4 h-4" />
              Download PNG
            </button>
          </div>
        </div>
      </div>

      <ConfirmModal
        open={unpublishConfirmOpen}
        title="Unpublish Live Menu?"
        description="Customers scanning your QR code will see a temporary 'Menu Offline' message until you publish again. Your draft items remain safe."
        confirmLabel="Unpublish Menu"
        destructive
        busy={unpublishing}
        onConfirm={handleConfirmUnpublish}
        onCancel={() => setUnpublishConfirmOpen(false)}
      />
    </div>
  );
}
