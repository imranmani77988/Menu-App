import React, { useEffect, useRef, useState } from 'react';
import { Check, ImagePlus, RotateCcw, Sliders, Upload, X, ZoomIn } from 'lucide-react';
import {
  loadImageElement,
  readFileAsDataUrl,
  renderCroppedOptimizedImage,
  uploadOptimizedMedia,
} from '../lib/imageService';
import { MediaAsset } from '../types/menu';

interface ImageCropModalProps {
  open: boolean;
  title?: string;
  usage: MediaAsset['usage'];
  defaultAspect?: number; // e.g. 4/3, 1, 16/9, undefined for free
  preserveTransparency?: boolean;
  initialFile?: File | null;
  onClose: () => void;
  onSaved: (asset: MediaAsset) => void;
}

export function ImageCropModal({
  open,
  title = 'Upload & Adjust Image',
  usage,
  defaultAspect = 4 / 3,
  preserveTransparency = false,
  initialFile = null,
  onClose,
  onSaved,
}: ImageCropModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);

  const [sourceDataUrl, setSourceDataUrl] = useState<string>('');
  const [fileName, setFileName] = useState<string>('image');
  const [aspectRatio, setAspectRatio] = useState<number | undefined>(defaultAspect);
  const [keepAlpha, setKeepAlpha] = useState<boolean>(preserveTransparency);
  const [zoom, setZoom] = useState<number>(1);
  const [offsetX, setOffsetX] = useState<number>(0);
  const [offsetY, setOffsetY] = useState<number>(0);
  const [brightness, setBrightness] = useState<number>(100);
  const [contrast, setContrast] = useState<number>(100);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);

  useEffect(() => {
    if (!open) return;
    setAspectRatio(defaultAspect);
    setKeepAlpha(preserveTransparency);
    setZoom(1);
    setOffsetX(0);
    setOffsetY(0);
    setBrightness(100);
    setContrast(100);
    setErrorMsg('');
    if (initialFile) {
      handleSelectFile(initialFile);
    } else {
      setSourceDataUrl('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialFile]);

  const handleSelectFile = async (file: File) => {
    setErrorMsg('');
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Please select a valid image file (PNG, JPG, WebP).');
      return;
    }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      setSourceDataUrl(dataUrl);
      setFileName(file.name);
      if (file.type === 'image/png' && usage === 'logo') {
        setKeepAlpha(true);
      }
      setZoom(1);
      setOffsetX(0);
      setOffsetY(0);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to read image.');
    }
  };

  useEffect(() => {
    let cancelled = false;
    async function drawPreview() {
      if (!sourceDataUrl || !previewCanvasRef.current) return;
      try {
        const img = await loadImageElement(sourceDataUrl);
        if (cancelled || !previewCanvasRef.current) return;
        const canvas = previewCanvasRef.current;
        const naturalAspect = img.naturalWidth / Math.max(1, img.naturalHeight);
        const targetAspect = aspectRatio ?? naturalAspect;
        const w = 480;
        const h = Math.max(180, Math.min(420, Math.round(w / targetAspect)));
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        ctx.clearRect(0, 0, w, h);
        if (!keepAlpha) {
          ctx.fillStyle = '#11100F';
          ctx.fillRect(0, 0, w, h);
        }
        ctx.filter = `brightness(${brightness}%) contrast(${contrast}%)`;
        const coverScale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
        const drawScale = coverScale * zoom;
        const drawW = img.naturalWidth * drawScale;
        const drawH = img.naturalHeight * drawScale;
        const cx = w / 2 + (offsetX / 100) * w * 0.5;
        const cy = h / 2 + (offsetY / 100) * h * 0.5;
        ctx.drawImage(img, cx - drawW / 2, cy - drawH / 2, drawW, drawH);
      } catch {
        // Ignore transient preview errors
      }
    }
    drawPreview();
    return () => {
      cancelled = true;
    };
  }, [sourceDataUrl, aspectRatio, keepAlpha, zoom, offsetX, offsetY, brightness, contrast]);

  if (!open) return null;

  const handleSave = async () => {
    if (!sourceDataUrl) return;
    setSaving(true);
    setErrorMsg('');
    try {
      const rendered = await renderCroppedOptimizedImage(sourceDataUrl, {
        zoom,
        offsetX,
        offsetY,
        brightness,
        contrast,
        aspectRatio,
        preserveTransparency: keepAlpha,
        maxDimension: usage === 'logo' ? 512 : usage === 'cover' ? 1280 : 900,
      });
      const asset = await uploadOptimizedMedia({
        ...rendered,
        fileName,
        usage,
      });
      onSaved(asset);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to upload image.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xs p-4">
      <div className="w-full max-w-2xl bg-[#151412] border border-[#C8B89A]/30 text-[#F2ECE1] shadow-2xl max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#C8B89A]/20">
          <div>
            <h3 className="font-editorial text-2xl font-semibold">{title}</h3>
            <p className="text-xs text-[#9E9484]">
              Automatically optimized for fast mobile loading
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Close image editor"
            className="text-[#9E9484] hover:text-[#F2ECE1] p-1.5"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5">
          {errorMsg && (
            <div className="p-3 border border-red-400/40 bg-red-950/30 text-red-200 text-xs">
              {errorMsg}
            </div>
          )}

          {!sourceDataUrl ? (
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const file = e.dataTransfer.files?.[0];
                if (file) handleSelectFile(file);
              }}
              onClick={() => fileInputRef.current?.click()}
              className="border border-dashed border-[#C8B89A]/40 bg-[#1B1917] hover:border-[#C8B89A] transition-colors p-10 text-center cursor-pointer"
            >
              <Upload className="w-8 h-8 text-[#C8B89A] mx-auto mb-3" />
              <p className="text-sm font-medium text-[#F2ECE1] mb-1">
                Tap to choose an image from your device or drag &amp; drop
              </p>
              <p className="text-xs text-[#9E9484]">
                Supports JPG, WebP, and transparent PNG files
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
              <div className="md:col-span-7 space-y-3">
                <div
                  className={`relative border border-[#C8B89A]/30 overflow-hidden select-none flex items-center justify-center ${
                    keepAlpha
                      ? 'bg-[radial-gradient(#2d2a26_1px,transparent_1px)] bg-[length:12px_12px] bg-[#1a1816]'
                      : 'bg-[#0B0B0A]'
                  }`}
                  onPointerDown={(e) => {
                    setDragging(true);
                    dragStartRef.current = { x: e.clientX, y: e.clientY, ox: offsetX, oy: offsetY };
                  }}
                  onPointerMove={(e) => {
                    if (!dragging || !dragStartRef.current) return;
                    const dx = ((e.clientX - dragStartRef.current.x) / 240) * 100;
                    const dy = ((e.clientY - dragStartRef.current.y) / 240) * 100;
                    setOffsetX(Math.max(-100, Math.min(100, Math.round(dragStartRef.current.ox + dx))));
                    setOffsetY(Math.max(-100, Math.min(100, Math.round(dragStartRef.current.oy + dy))));
                  }}
                  onPointerUp={() => setDragging(false)}
                  onPointerLeave={() => setDragging(false)}
                >
                  <canvas
                    ref={previewCanvasRef}
                    className="max-w-full max-h-72 object-contain cursor-grab active:cursor-grabbing"
                  />
                </div>
                <div className="flex items-center justify-between text-xs text-[#9E9484]">
                  <span>Drag image to reposition</span>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 text-[#C8B89A] hover:underline"
                  >
                    <ImagePlus className="w-3.5 h-3.5" />
                    Choose Another File
                  </button>
                </div>
              </div>

              <div className="md:col-span-5 space-y-4 text-xs">
                <div>
                  <span className="block text-[#B8AE9E] font-medium mb-2">Crop Frame</span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {[
                      { label: '4:3 Dish', val: 4 / 3 },
                      { label: '1:1 Square', val: 1 },
                      { label: '16:9 Banner', val: 16 / 9 },
                      { label: 'Original', val: undefined },
                    ].map((opt) => {
                      const active =
                        opt.val === undefined
                          ? aspectRatio === undefined
                          : aspectRatio !== undefined && Math.abs(aspectRatio - opt.val) < 0.01;
                      return (
                        <button
                          key={opt.label}
                          type="button"
                          onClick={() => setAspectRatio(opt.val)}
                          className={`px-2.5 py-1.5 border text-left transition-colors ${
                            active
                              ? 'border-[#C8B89A] bg-[#C8B89A]/15 text-[#F2ECE1]'
                              : 'border-[#C8B89A]/20 text-[#9E9484] hover:border-[#C8B89A]/50'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="inline-flex items-center gap-1 text-[#B8AE9E]">
                      <ZoomIn className="w-3.5 h-3.5" /> Zoom
                    </span>
                    <span className="font-numeric text-[#C8B89A]">{zoom.toFixed(2)}x</span>
                  </div>
                  <input
                    type="range"
                    min="1"
                    max="2.5"
                    step="0.05"
                    value={zoom}
                    onChange={(e) => setZoom(Number(e.target.value))}
                    className="w-full accent-[#C8B89A]"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="inline-flex items-center gap-1 text-[#B8AE9E]">
                      <Sliders className="w-3.5 h-3.5" /> Brightness
                    </span>
                    <span className="font-numeric text-[#C8B89A]">{brightness}%</span>
                  </div>
                  <input
                    type="range"
                    min="70"
                    max="130"
                    step="2"
                    value={brightness}
                    onChange={(e) => setBrightness(Number(e.target.value))}
                    className="w-full accent-[#C8B89A]"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[#B8AE9E]">Contrast</span>
                    <span className="font-numeric text-[#C8B89A]">{contrast}%</span>
                  </div>
                  <input
                    type="range"
                    min="75"
                    max="135"
                    step="2"
                    value={contrast}
                    onChange={(e) => setContrast(Number(e.target.value))}
                    className="w-full accent-[#C8B89A]"
                  />
                </div>

                <label className="flex items-center gap-2 pt-1 cursor-pointer text-[#D8CEBE]">
                  <input
                    type="checkbox"
                    checked={keepAlpha}
                    onChange={(e) => setKeepAlpha(e.target.checked)}
                    className="accent-[#C8B89A]"
                  />
                  <span>Preserve PNG transparency (for logos)</span>
                </label>

                <button
                  type="button"
                  onClick={() => {
                    setZoom(1);
                    setOffsetX(0);
                    setOffsetY(0);
                    setBrightness(100);
                    setContrast(100);
                  }}
                  className="inline-flex items-center gap-1.5 text-[#9E9484] hover:text-[#F2ECE1]"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset Adjustments
                </button>
              </div>
            </div>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleSelectFile(f);
              e.target.value = '';
            }}
          />
        </div>

        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-[#C8B89A]/20 bg-[#12110F]">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="px-4 py-2 text-sm border border-[#C8B89A]/25 text-[#D8CEBE] hover:bg-white/5 transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={!sourceDataUrl || saving}
            className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium bg-[#C8B89A] text-[#0D0D0C] hover:bg-[#D9CCB2] transition-colors disabled:opacity-40"
          >
            <Check className="w-4 h-4" />
            {saving ? 'Optimizing & Saving...' : 'Save Image'}
          </button>
        </div>
      </div>
    </div>
  );
}
