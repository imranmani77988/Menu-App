import React, { useEffect, useState } from 'react';
import {
  Globe,
  ImagePlus,
  Images,
  Loader2,
  Palette,
  RotateCcw,
  Save,
} from 'lucide-react';
import {
  CardRadiusStyle,
  DEFAULT_AMBIENT_BANNER,
  DEFAULT_DESIGN_SETTINGS,
  HeadingFontStyle,
  MediaAsset,
  RestaurantSettings,
} from '../../types/menu';
import { saveAdminSettings } from '../../lib/apiClient';
import { useToast } from '../ToastProvider';
import { ImageCropModal } from '../ImageCropModal';
import { MediaPickerModal } from './MediaPickerModal';

interface RestaurantSettingsFormProps {
  settings: RestaurantSettings;
  media: MediaAsset[];
  publishing: boolean;
  onRefresh: () => Promise<void>;
  onPublishMenu: () => Promise<void>;
  onDirtyChange?: (dirty: boolean) => void;
}

const DESIGN_PRESETS = [
  {
    name: 'Charcoal & Champagne (Default)',
    swatchClass: 'bg-[#C8B89A]',
    accentColor: '#C8B89A',
    backgroundColor: '#0D0D0C',
    surfaceColor: '#141311',
    textColor: '#F3ECE1',
  },
  {
    name: 'Espresso & Warm Gold',
    swatchClass: 'bg-[#D6B178]',
    accentColor: '#D6B178',
    backgroundColor: '#120E0B',
    surfaceColor: '#1A1410',
    textColor: '#F6EFE6',
  },
  {
    name: 'Obsidian & Rose Bronze',
    swatchClass: 'bg-[#D5A798]',
    accentColor: '#D5A798',
    backgroundColor: '#0B0C0E',
    surfaceColor: '#131519',
    textColor: '#F4EEF0',
  },
  {
    name: 'Forest Noir & Ivory',
    swatchClass: 'bg-[#B8C4A3]',
    accentColor: '#B8C4A3',
    backgroundColor: '#0B0F0D',
    surfaceColor: '#121815',
    textColor: '#F2F4EE',
  },
  {
    name: 'Burgundy Velvet & Cream',
    swatchClass: 'bg-[#D9B99B]',
    accentColor: '#D9B99B',
    backgroundColor: '#130A0C',
    surfaceColor: '#1C1013',
    textColor: '#F7EFE8',
  },
];

function mergeWithDesignDefaults(s: RestaurantSettings): RestaurantSettings {
  return {
    ...s,
    accentColor: s.accentColor || DEFAULT_DESIGN_SETTINGS.accentColor,
    backgroundColor: s.backgroundColor || DEFAULT_DESIGN_SETTINGS.backgroundColor,
    surfaceColor: s.surfaceColor || DEFAULT_DESIGN_SETTINGS.surfaceColor,
    textColor: s.textColor || DEFAULT_DESIGN_SETTINGS.textColor,
    cardRadius: s.cardRadius || DEFAULT_DESIGN_SETTINGS.cardRadius,
    headingFont: s.headingFont || DEFAULT_DESIGN_SETTINGS.headingFont,
    showGrainTexture:
      s.showGrainTexture !== undefined
        ? s.showGrainTexture
        : DEFAULT_DESIGN_SETTINGS.showGrainTexture,
  };
}

export function RestaurantSettingsForm({
  settings,
  media,
  publishing,
  onRefresh,
  onPublishMenu,
  onDirtyChange,
}: RestaurantSettingsFormProps) {
  const { notify } = useToast();
  const [form, setForm] = useState<RestaurantSettings>(() =>
    mergeWithDesignDefaults(settings)
  );
  const [isDirty, setIsDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savingAndPublishing, setSavingAndPublishing] = useState(false);
  const [cropTarget, setCropTarget] = useState<'logo' | 'cover' | null>(null);
  const [pickerTarget, setPickerTarget] = useState<'logo' | 'cover' | null>(null);

  useEffect(() => {
    if (!isDirty) {
      setForm(mergeWithDesignDefaults(settings));
    }
  }, [settings, isDirty]);

  useEffect(() => {
    onDirtyChange?.(isDirty);
    return () => {
      onDirtyChange?.(false);
    };
  }, [isDirty, onDirtyChange]);

  const setField = <K extends keyof RestaurantSettings>(
    key: K,
    val: RestaurantSettings[K]
  ) => {
    setForm((prev) => ({ ...prev, [key]: val }));
    setIsDirty(true);
  };

  const applyAndAutoSaveImage = async (target: 'logo' | 'cover', url: string) => {
    const field = target === 'logo' ? 'logoUrl' : 'coverUrl';
    const nextForm: RestaurantSettings = { ...form, [field]: url };
    setForm(nextForm);
    setSaving(true);
    try {
      const res = await saveAdminSettings(nextForm);
      if (res.settings) {
        setForm(mergeWithDesignDefaults(res.settings));
      }
      setIsDirty(false);
      await onRefresh();
      notify(
        target === 'logo'
          ? 'Restaurant logo uploaded and saved to draft.'
          : 'Header banner uploaded and saved to draft.'
      );
    } catch (err) {
      setIsDirty(true);
      notify(
        err instanceof Error
          ? `Image attached locally, but auto-save failed: ${err.message}`
          : 'Auto-save failed. Click Save Settings to retry.',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const persistSettings = async () => {
    const res = await saveAdminSettings(form);
    if (res.settings) {
      setForm(mergeWithDesignDefaults(res.settings));
    }
    setIsDirty(false);
    await onRefresh();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await persistSettings();
      notify('Restaurant settings & design saved to draft. Click Publish when ready to go live.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save settings.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAndPublish = async () => {
    setSavingAndPublishing(true);
    try {
      await persistSettings();
      await onPublishMenu();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to publish settings.', 'error');
    } finally {
      setSavingAndPublishing(false);
    }
  };

  const busy = saving || savingAndPublishing || publishing;

  return (
    <form onSubmit={handleSubmit} className="space-y-8">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-editorial text-3xl font-semibold text-[#F2ECE1]">
              Restaurant Settings, Colours &amp; Branding
            </h1>
            {isDirty && (
              <span className="px-2.5 py-0.5 text-xs bg-amber-500/15 border border-amber-400/40 text-amber-300">
                Unsaved edits
              </span>
            )}
          </div>
          <p className="text-sm text-[#9D9281] mt-1">
            Upload your transparent PNG logo, customize website colours &amp; typography, opening hours, and contact buttons.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start lg:self-auto">
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm border border-[#C8B89A]/45 text-[#DFCFAF] hover:bg-white/5 transition-colors whitespace-nowrap disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            {saving ? 'Saving...' : 'Save Settings (Draft)'}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleSaveAndPublish}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium bg-[#C8B89A] text-[#0D0D0C] hover:bg-[#DFCFAF] transition-colors whitespace-nowrap disabled:opacity-50"
          >
            {savingAndPublishing ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Globe className="w-4 h-4" />
            )}
            {savingAndPublishing ? 'Publishing...' : 'Save & Publish Live'}
          </button>
        </div>
      </div>

      {/* Visual Branding: Logo & Cover */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="border border-[#C8B89A]/20 bg-[#141311] p-5 space-y-4">
          <h2 className="font-editorial text-2xl font-semibold">Restaurant Logo</h2>
          <p className="text-xs text-[#9D9281]">
            Transparent PNG logos are preserved cleanly for both dark and light menus.
          </p>
          <div className="flex items-center gap-4">
            <div className="w-28 h-24 border border-[#C8B89A]/25 bg-[radial-gradient(#2d2a26_1px,transparent_1px)] bg-[length:10px_10px] bg-[#1a1816] flex items-center justify-center p-2 shrink-0">
              {form.logoUrl ? (
                <img
                  src={form.logoUrl}
                  alt="Restaurant logo"
                  referrerPolicy="no-referrer"
                  className="max-w-full max-h-full object-contain"
                />
              ) : (
                <span className="text-xs text-[#8C8170]">No Logo</span>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setCropTarget('logo')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs border border-[#C8B89A]/35 text-[#F2ECE1] hover:bg-white/5"
              >
                <ImagePlus className="w-3.5 h-3.5" />
                {form.logoUrl ? 'Replace Logo' : 'Upload Logo (PNG)'}
              </button>
              <button
                type="button"
                onClick={() => setPickerTarget('logo')}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs border border-[#C8B89A]/25 text-[#D8CEBE] hover:bg-white/5"
              >
                <Images className="w-3.5 h-3.5" />
                Library
              </button>
              {form.logoUrl && (
                <button
                  type="button"
                  onClick={() => setField('logoUrl', '')}
                  className="px-3.5 py-2 text-xs border border-red-400/30 text-red-300 hover:bg-red-950/30"
                >
                  Remove
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="border border-[#C8B89A]/20 bg-[#141311] p-5 space-y-4">
          <h2 className="font-editorial text-2xl font-semibold">Header Ambiance Banner</h2>
          <p className="text-xs text-[#9D9281]">
            Displayed subtly behind your restaurant title. Uses a curated dark studio backdrop if blank.
          </p>
          <div className="flex items-center gap-4">
            <img
              src={form.coverUrl || DEFAULT_AMBIENT_BANNER}
              alt="Header banner"
              referrerPolicy="no-referrer"
              className="w-36 h-24 object-cover border border-[#C8B89A]/25 shrink-0"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setCropTarget('cover')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs border border-[#C8B89A]/35 text-[#F2ECE1] hover:bg-white/5"
              >
                <ImagePlus className="w-3.5 h-3.5" />
                {form.coverUrl ? 'Replace Banner' : 'Upload Banner'}
              </button>
              <button
                type="button"
                onClick={() => setPickerTarget('cover')}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs border border-[#C8B89A]/25 text-[#D8CEBE] hover:bg-white/5"
              >
                <Images className="w-3.5 h-3.5" />
                Library
              </button>
              {form.coverUrl && (
                <button
                  type="button"
                  onClick={() => setField('coverUrl', '')}
                  className="px-3.5 py-2 text-xs border border-red-400/30 text-red-300 hover:bg-red-950/30"
                >
                  Use Default
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Website Colours & Design */}
      <div className="border border-[#C8B89A]/20 bg-[#141311] p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Palette className="w-5 h-5 text-[#C8B89A]" />
            <div>
              <h2 className="font-editorial text-2xl font-semibold">
                Website Colours &amp; Design
              </h2>
              <p className="text-xs text-[#9D9281]">
                Customize your dark-mode palette, card corners, and heading typography across the homepage and menu.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setForm((prev) => ({
                ...prev,
                ...DEFAULT_DESIGN_SETTINGS,
              }));
              setIsDirty(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-[#C8B89A]/25 text-[#D8CEBE] hover:bg-white/5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Default Colours
          </button>
        </div>

        {/* Theme Presets */}
        <div>
          <label className="block text-xs uppercase tracking-wider text-[#B8AE9E] mb-2">
            Quick Palette Presets
          </label>
          <div className="flex flex-wrap gap-2">
            {DESIGN_PRESETS.map((preset) => {
              const isMatch =
                (form.accentColor || '').toUpperCase() === preset.accentColor.toUpperCase() &&
                (form.backgroundColor || '').toUpperCase() === preset.backgroundColor.toUpperCase();
              return (
                <button
                  key={preset.name}
                  type="button"
                  onClick={() => {
                    setForm((prev) => ({
                      ...prev,
                      accentColor: preset.accentColor,
                      backgroundColor: preset.backgroundColor,
                      surfaceColor: preset.surfaceColor,
                      textColor: preset.textColor,
                    }));
                    setIsDirty(true);
                  }}
                  className={`inline-flex items-center gap-2 px-3 py-2 text-xs border transition-colors ${
                    isMatch
                      ? 'border-[#C8B89A] bg-[#C8B89A]/15 text-[#F2ECE1] font-medium'
                      : 'border-[#C8B89A]/20 text-[#BFB4A2] hover:border-[#C8B89A]/50'
                  }`}
                >
                  <span
                    className={`w-3.5 h-3.5 border border-white/30 shrink-0 ${preset.swatchClass}`}
                  />
                  <span>{preset.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Custom Colour Pickers */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            {
              key: 'accentColor' as const,
              label: 'Accent / Gold Trim',
              fallback: DEFAULT_DESIGN_SETTINGS.accentColor,
            },
            {
              key: 'backgroundColor' as const,
              label: 'Page Background',
              fallback: DEFAULT_DESIGN_SETTINGS.backgroundColor,
            },
            {
              key: 'surfaceColor' as const,
              label: 'Card Surface',
              fallback: DEFAULT_DESIGN_SETTINGS.surfaceColor,
            },
            {
              key: 'textColor' as const,
              label: 'Primary Text',
              fallback: DEFAULT_DESIGN_SETTINGS.textColor,
            },
          ].map((c) => {
            const val = (form[c.key] as string) || c.fallback;
            return (
              <div key={c.key} className="space-y-1.5">
                <label className="block text-xs uppercase tracking-wider text-[#B8AE9E]">
                  {c.label}
                </label>
                <div className="flex items-center gap-2 bg-[#1B1917] border border-[#C8B89A]/25 px-2.5 py-1.5">
                  <input
                    type="color"
                    value={/^#[0-9a-fA-F]{6}$/.test(val) ? val : c.fallback}
                    onChange={(e) => setField(c.key, e.target.value.toUpperCase())}
                    aria-label={c.label}
                    className="w-8 h-7 bg-transparent border-0 cursor-pointer shrink-0"
                  />
                  <input
                    type="text"
                    maxLength={7}
                    value={val}
                    onChange={(e) => setField(c.key, e.target.value)}
                    className="w-full bg-transparent text-xs font-numeric text-[#F2ECE1] focus:outline-none uppercase"
                  />
                </div>
              </div>
            );
          })}
        </div>

        {/* Typography & Corner Radius & Grain */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-[#C8B89A]/15">
          <div>
            <label className="block text-xs uppercase tracking-wider text-[#B8AE9E] mb-1.5">
              Card Corner Style
            </label>
            <select
              value={form.cardRadius || 'sharp'}
              onChange={(e) => setField('cardRadius', e.target.value as CardRadiusStyle)}
              className="w-full px-3.5 py-2.5 text-sm bg-[#1B1917] border border-[#C8B89A]/25 text-[#F2ECE1]"
            >
              <option value="sharp">Sharp Editorial (Default)</option>
              <option value="subtle">Subtle Corner (6px)</option>
              <option value="rounded">Soft Rounded (16px)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs uppercase tracking-wider text-[#B8AE9E] mb-1.5">
              Heading Typography
            </label>
            <select
              value={form.headingFont || 'editorial'}
              onChange={(e) => setField('headingFont', e.target.value as HeadingFontStyle)}
              className="w-full px-3.5 py-2.5 text-sm bg-[#1B1917] border border-[#C8B89A]/25 text-[#F2ECE1]"
            >
              <option value="editorial">Editorial Serif (Cormorant)</option>
              <option value="classic">Classic Fine Dining Serif</option>
              <option value="modern">Modern Clean Sans-Serif</option>
            </select>
          </div>

          <label className="flex items-center gap-2.5 pt-6 cursor-pointer text-sm text-[#D8CEBE]">
            <input
              type="checkbox"
              checked={form.showGrainTexture !== false}
              onChange={(e) => setField('showGrainTexture', e.target.checked)}
              className="accent-[#C8B89A]"
            />
            <span>Enable subtle stone grain texture</span>
          </label>
        </div>
      </div>

      {/* Identity & Copy */}
      <div className="border border-[#C8B89A]/20 bg-[#141311] p-6 space-y-4">
        <h2 className="font-editorial text-2xl font-semibold">Identity &amp; Introduction</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs uppercase tracking-wider text-[#B8AE9E] mb-1.5">
              Restaurant Name
            </label>
            <input
              type="text"
              maxLength={120}
              value={form.name}
              onChange={(e) => setField('name', e.target.value)}
              placeholder="e.g. Zafraan & Ember"
              className="w-full px-3.5 py-2.5 text-sm bg-[#1B1917] border border-[#C8B89A]/25 text-[#F2ECE1]"
            />
          </div>
          <div>
            <label className="block text-xs uppercase tracking-wider text-[#B8AE9E] mb-1.5">
              Tagline / Cuisine Subtitle
            </label>
            <input
              type="text"
              maxLength={200}
              value={form.tagline}
              onChange={(e) => setField('tagline', e.target.value)}
              placeholder="e.g. Charcoal Grill & Contemporary Kitchen"
              className="w-full px-3.5 py-2.5 text-sm bg-[#1B1917] border border-[#C8B89A]/25 text-[#F2ECE1]"
            />
          </div>
        </div>
        <div>
          <label className="block text-xs uppercase tracking-wider text-[#B8AE9E] mb-1.5">
            Short Introduction
          </label>
          <textarea
            rows={3}
            maxLength={1000}
            value={form.description}
            onChange={(e) => setField('description', e.target.value)}
            placeholder="Share your culinary story, sourcing philosophy, or dining experience..."
            className="w-full px-3.5 py-2.5 text-sm bg-[#1B1917] border border-[#C8B89A]/25 text-[#F2ECE1]"
          />
        </div>
      </div>

      {/* Contact, Hours, Location */}
      <div className="border border-[#C8B89A]/20 bg-[#141311] p-6 space-y-4">
        <h2 className="font-editorial text-2xl font-semibold">Contact, Hours &amp; Location</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs uppercase tracking-wider text-[#B8AE9E] mb-1.5">
              Contact Phone Number
            </label>
            <input
              type="text"
              maxLength={40}
              value={form.phone}
              onChange={(e) => setField('phone', e.target.value)}
              placeholder="+92 300 1234567"
              className="w-full px-3.5 py-2.5 text-sm font-numeric bg-[#1B1917] border border-[#C8B89A]/25 text-[#F2ECE1]"
            />
          </div>
          <div>
            <label className="block text-xs uppercase tracking-wider text-[#B8AE9E] mb-1.5">
              WhatsApp Number (for orders &amp; chat)
            </label>
            <input
              type="text"
              maxLength={40}
              value={form.whatsapp}
              onChange={(e) => setField('whatsapp', e.target.value)}
              placeholder="923001234567"
              className="w-full px-3.5 py-2.5 text-sm font-numeric bg-[#1B1917] border border-[#C8B89A]/25 text-[#F2ECE1]"
            />
          </div>
          <div>
            <label className="block text-xs uppercase tracking-wider text-[#B8AE9E] mb-1.5">
              Opening Hours Display
            </label>
            <input
              type="text"
              maxLength={200}
              value={form.openingHours}
              onChange={(e) => setField('openingHours', e.target.value)}
              placeholder="Mon – Sun · 12:30 PM – 12:00 AM"
              className="w-full px-3.5 py-2.5 text-sm bg-[#1B1917] border border-[#C8B89A]/25 text-[#F2ECE1]"
            />
          </div>
          <div>
            <label className="block text-xs uppercase tracking-wider text-[#B8AE9E] mb-1.5">
              Closing Time Note
            </label>
            <input
              type="text"
              maxLength={100}
              value={form.closingHours}
              onChange={(e) => setField('closingHours', e.target.value)}
              placeholder="12:00 AM"
              className="w-full px-3.5 py-2.5 text-sm bg-[#1B1917] border border-[#C8B89A]/25 text-[#F2ECE1]"
            />
          </div>
          <div>
            <label className="block text-xs uppercase tracking-wider text-[#B8AE9E] mb-1.5">
              Restaurant Street Address
            </label>
            <input
              type="text"
              maxLength={300}
              value={form.address}
              onChange={(e) => setField('address', e.target.value)}
              placeholder="42 Gulberg III, Lahore"
              className="w-full px-3.5 py-2.5 text-sm bg-[#1B1917] border border-[#C8B89A]/25 text-[#F2ECE1]"
            />
          </div>
          <div>
            <label className="block text-xs uppercase tracking-wider text-[#B8AE9E] mb-1.5">
              Google Maps Link
            </label>
            <input
              type="url"
              maxLength={500}
              value={form.mapsUrl}
              onChange={(e) => setField('mapsUrl', e.target.value)}
              placeholder="https://maps.google.com/..."
              className="w-full px-3.5 py-2.5 text-sm bg-[#1B1917] border border-[#C8B89A]/25 text-[#F2ECE1]"
            />
          </div>
          <div>
            <label className="block text-xs uppercase tracking-wider text-[#B8AE9E] mb-1.5">
              Online Delivery / Order Link (Optional)
            </label>
            <input
              type="url"
              maxLength={500}
              value={form.deliveryUrl}
              onChange={(e) => setField('deliveryUrl', e.target.value)}
              placeholder="https://..."
              className="w-full px-3.5 py-2.5 text-sm bg-[#1B1917] border border-[#C8B89A]/25 text-[#F2ECE1]"
            />
          </div>
          <div>
            <label className="block text-xs uppercase tracking-wider text-[#B8AE9E] mb-1.5">
              Currency Symbol
            </label>
            <input
              type="text"
              maxLength={12}
              value={form.currencySymbol}
              onChange={(e) => setField('currencySymbol', e.target.value)}
              placeholder="Rs."
              className="w-full px-3.5 py-2.5 text-sm font-numeric bg-[#1B1917] border border-[#C8B89A]/25 text-[#F2ECE1]"
            />
          </div>
        </div>
      </div>

      {/* Theme, Featured Sections & Footer */}
      <div className="border border-[#C8B89A]/20 bg-[#141311] p-6 space-y-5">
        <h2 className="font-editorial text-2xl font-semibold">Theme, Sections &amp; Socials</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-sm">
          <div>
            <label className="block text-xs uppercase tracking-wider text-[#B8AE9E] mb-1.5">
              Default Public Theme
            </label>
            <select
              value={form.defaultTheme}
              onChange={(e) => setField('defaultTheme', e.target.value as 'dark' | 'light')}
              className="w-full px-3.5 py-2.5 text-sm bg-[#1B1917] border border-[#C8B89A]/25 text-[#F2ECE1]"
            >
              <option value="dark">Dark Charcoal (Default)</option>
              <option value="light">Warm Ivory Light</option>
            </select>
          </div>
          <label className="flex items-center gap-2.5 pt-6 cursor-pointer">
            <input
              type="checkbox"
              checked={form.allowThemeToggle}
              onChange={(e) => setField('allowThemeToggle', e.target.checked)}
              className="accent-[#C8B89A]"
            />
            <span>Allow customers to switch Dark/Light</span>
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm pt-2 border-t border-[#C8B89A]/15">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={form.showBestsellersSection}
              onChange={(e) => setField('showBestsellersSection', e.target.checked)}
              className="accent-[#C8B89A]"
            />
            <span>Show Bestsellers Section</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={form.showRecommendedSection}
              onChange={(e) => setField('showRecommendedSection', e.target.checked)}
              className="accent-[#C8B89A]"
            />
            <span>Show Recommended Section</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={form.showSpecialOffersSection}
              onChange={(e) => setField('showSpecialOffersSection', e.target.checked)}
              className="accent-[#C8B89A]"
            />
            <span>Show Special Offers Section</span>
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs uppercase tracking-wider text-[#B8AE9E] mb-1.5">
              Special Offer Banner Headline
            </label>
            <input
              type="text"
              maxLength={140}
              value={form.specialOfferTitle}
              onChange={(e) => setField('specialOfferTitle', e.target.value)}
              placeholder="e.g. Weekend Chef's Tasting"
              className="w-full px-3.5 py-2.5 text-sm bg-[#1B1917] border border-[#C8B89A]/25 text-[#F2ECE1]"
            />
          </div>
          <div>
            <label className="block text-xs uppercase tracking-wider text-[#B8AE9E] mb-1.5">
              Special Offer Details
            </label>
            <input
              type="text"
              maxLength={400}
              value={form.specialOfferDescription}
              onChange={(e) => setField('specialOfferDescription', e.target.value)}
              placeholder="Optional announcement shown above featured offers"
              className="w-full px-3.5 py-2.5 text-sm bg-[#1B1917] border border-[#C8B89A]/25 text-[#F2ECE1]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2 border-t border-[#C8B89A]/15">
          <div>
            <label className="block text-xs uppercase tracking-wider text-[#B8AE9E] mb-1.5">
              Instagram URL
            </label>
            <input
              type="url"
              maxLength={300}
              value={form.instagramUrl}
              onChange={(e) => setField('instagramUrl', e.target.value)}
              placeholder="https://instagram.com/..."
              className="w-full px-3 py-2 text-sm bg-[#1B1917] border border-[#C8B89A]/25 text-[#F2ECE1]"
            />
          </div>
          <div>
            <label className="block text-xs uppercase tracking-wider text-[#B8AE9E] mb-1.5">
              Facebook URL
            </label>
            <input
              type="url"
              maxLength={300}
              value={form.facebookUrl}
              onChange={(e) => setField('facebookUrl', e.target.value)}
              placeholder="https://facebook.com/..."
              className="w-full px-3 py-2 text-sm bg-[#1B1917] border border-[#C8B89A]/25 text-[#F2ECE1]"
            />
          </div>
          <div>
            <label className="block text-xs uppercase tracking-wider text-[#B8AE9E] mb-1.5">
              TikTok URL
            </label>
            <input
              type="url"
              maxLength={300}
              value={form.tiktokUrl}
              onChange={(e) => setField('tiktokUrl', e.target.value)}
              placeholder="https://tiktok.com/@..."
              className="w-full px-3 py-2 text-sm bg-[#1B1917] border border-[#C8B89A]/25 text-[#F2ECE1]"
            />
          </div>
          <div>
            <label className="block text-xs uppercase tracking-wider text-[#B8AE9E] mb-1.5">
              Website URL
            </label>
            <input
              type="url"
              maxLength={300}
              value={form.websiteUrl}
              onChange={(e) => setField('websiteUrl', e.target.value)}
              placeholder="https://..."
              className="w-full px-3 py-2 text-sm bg-[#1B1917] border border-[#C8B89A]/25 text-[#F2ECE1]"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs uppercase tracking-wider text-[#B8AE9E] mb-1.5">
            Custom Footer Note
          </label>
          <input
            type="text"
            maxLength={300}
            value={form.footerText}
            onChange={(e) => setField('footerText', e.target.value)}
            placeholder="e.g. All prices inclusive of tax · Halal certified kitchen"
            className="w-full px-3.5 py-2.5 text-sm bg-[#1B1917] border border-[#C8B89A]/25 text-[#F2ECE1]"
          />
        </div>
      </div>

      <ImageCropModal
        open={cropTarget !== null}
        title={cropTarget === 'logo' ? 'Upload Transparent PNG Logo' : 'Upload Header Banner'}
        usage={cropTarget === 'logo' ? 'logo' : 'cover'}
        defaultAspect={cropTarget === 'logo' ? undefined : 16 / 9}
        preserveTransparency={cropTarget === 'logo'}
        onClose={() => setCropTarget(null)}
        onSaved={(asset) => {
          if (cropTarget) {
            void applyAndAutoSaveImage(cropTarget, asset.url);
          }
        }}
      />

      <MediaPickerModal
        open={pickerTarget !== null}
        media={media}
        title={pickerTarget === 'logo' ? 'Choose Restaurant Logo from Library' : 'Choose Banner from Library'}
        selectedUrl={pickerTarget === 'logo' ? form.logoUrl : form.coverUrl}
        onClose={() => setPickerTarget(null)}
        onSelect={(asset) => {
          if (pickerTarget) {
            void applyAndAutoSaveImage(pickerTarget, asset.url);
          }
        }}
      />
    </form>
  );
}
