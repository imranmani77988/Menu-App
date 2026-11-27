import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ExternalLink,
  Eye,
  Globe,
  ImagePlus,
  Images,
  Link2,
  Loader2,
  Plus,
  Power,
  Save,
  Trash2,
} from 'lucide-react';
import {
  DEFAULT_AMBIENT_BANNER,
  DEFAULT_HOMEPAGE_CONFIG,
  HomepageCard,
  HomepageConfig,
  MediaAsset,
  RestaurantSettings,
} from '../../types/menu';
import { saveAdminHomepage } from '../../lib/apiClient';
import { useToast } from '../ToastProvider';
import { ImageCropModal } from '../ImageCropModal';
import { MediaPickerModal } from './MediaPickerModal';

interface HomepageManagerProps {
  homepage: HomepageConfig;
  settings: RestaurantSettings;
  media: MediaAsset[];
  publishing: boolean;
  onRefresh: () => Promise<void>;
  onPublishMenu: () => Promise<void>;
  onPreviewHomepage: (draftHomepage: HomepageConfig) => void;
  onDirtyChange?: (dirty: boolean) => void;
}

const INTERNAL_PAGE_OPTIONS = [
  { value: '/menu', label: 'Online Menu (Full Menu)' },
  { value: '/menu#bestsellers', label: 'Online Menu — House Bestsellers' },
  { value: '/menu#offers', label: 'Online Menu — Special Offers' },
  { value: '/menu#visit-us', label: 'Online Menu — Contact & Hours' },
];

export function isValidExternalUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('tel:') || trimmed.startsWith('mailto:')) {
    return trimmed.length > 5;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function normalizeHomepageState(hp?: HomepageConfig | null): HomepageConfig {
  if (!hp || !Array.isArray(hp.cards)) {
    return {
      ...DEFAULT_HOMEPAGE_CONFIG,
      cards: [...DEFAULT_HOMEPAGE_CONFIG.cards],
    };
  }
  return {
    heroTitle: hp.heroTitle || '',
    heroImageUrl: hp.heroImageUrl || '',
    welcomeMessage: hp.welcomeMessage || '',
    introText: hp.introText || '',
    showIntro: hp.showIntro !== false,
    cards: [...hp.cards].sort((a, b) => a.order - b.order),
  };
}

export function HomepageManager({
  homepage,
  settings,
  media,
  publishing,
  onRefresh,
  onPublishMenu,
  onPreviewHomepage,
  onDirtyChange,
}: HomepageManagerProps) {
  const { notify } = useToast();
  const [form, setForm] = useState<HomepageConfig>(() => normalizeHomepageState(homepage));
  const [isDirty, setIsDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savingAndPublishing, setSavingAndPublishing] = useState(false);
  const [cropTarget, setCropTarget] = useState<null | { type: 'hero' } | { type: 'card'; cardId: string }>(null);
  const [pickerTarget, setPickerTarget] = useState<null | { type: 'hero' } | { type: 'card'; cardId: string }>(null);

  useEffect(() => {
    if (!isDirty) {
      setForm(normalizeHomepageState(homepage));
    }
  }, [homepage, isDirty]);

  useEffect(() => {
    onDirtyChange?.(isDirty);
    return () => {
      onDirtyChange?.(false);
    };
  }, [isDirty, onDirtyChange]);

  const markForm = (updater: (prev: HomepageConfig) => HomepageConfig) => {
    setForm((prev) => updater(prev));
    setIsDirty(true);
  };

  const updateCard = (id: string, patch: Partial<HomepageCard>) => {
    markForm((prev) => ({
      ...prev,
      cards: prev.cards.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    }));
  };

  const addNewCard = () => {
    if (form.cards.length >= 12) {
      notify('You can add up to 12 homepage cards.', 'info');
      return;
    }
    const nextIdx = form.cards.length;
    const newCard: HomepageCard = {
      id: `card_${Date.now().toString(36)}`,
      title: `Featured Link ${nextIdx + 1}`,
      description: 'Add a brief description for guests.',
      imageUrl: '',
      destinationType: 'internal',
      internalTarget: '/menu',
      externalUrl: '',
      openInNewTab: true,
      buttonLabel: 'Explore',
      isEnabled: true,
      order: nextIdx,
    };
    markForm((prev) => ({
      ...prev,
      cards: [...prev.cards, newCard],
    }));
    notify('New card added below. Customize it and click Save.');
  };

  const deleteCard = (id: string) => {
    markForm((prev) => ({
      ...prev,
      cards: prev.cards
        .filter((c) => c.id !== id)
        .map((c, idx) => ({ ...c, order: idx })),
    }));
  };

  const moveCard = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= form.cards.length) return;
    const copy = [...form.cards];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    const reordered = copy.map((c, idx) => ({ ...c, order: idx }));
    markForm((prev) => ({ ...prev, cards: reordered }));
  };

  const validateHomepage = (targetForm: HomepageConfig): string | null => {
    for (let i = 0; i < targetForm.cards.length; i++) {
      const card = targetForm.cards[i];
      if (!card.isEnabled) continue;
      if (!card.title.trim()) {
        return `Card ${i + 1} requires a title while enabled.`;
      }
      if (card.destinationType === 'external' && !isValidExternalUrl(card.externalUrl)) {
        return `Card ${i + 1} ("${card.title}") needs a valid URL starting with https:// or http://.`;
      }
    }
    return null;
  };

  const applyAndAutoSaveImage = async (
    target: { type: 'hero' } | { type: 'card'; cardId: string },
    url: string
  ) => {
    const nextForm: HomepageConfig =
      target.type === 'hero'
        ? { ...form, heroImageUrl: url }
        : {
            ...form,
            cards: form.cards.map((c) =>
              c.id === target.cardId ? { ...c, imageUrl: url } : c
            ),
          };

    setForm(nextForm);
    const validationErr = validateHomepage(nextForm);
    if (validationErr) {
      setIsDirty(true);
      notify(
        `Picture attached locally. Fix this card before saving: ${validationErr}`,
        'info'
      );
      return;
    }

    setSaving(true);
    try {
      const res = await saveAdminHomepage(nextForm);
      if (res.homepage) {
        setForm(normalizeHomepageState(res.homepage));
      }
      setIsDirty(false);
      await onRefresh();
      notify('Picture uploaded and saved to homepage draft.');
    } catch (err) {
      setIsDirty(true);
      notify(
        err instanceof Error
          ? `Picture updated locally, but auto-save failed: ${err.message}`
          : 'Auto-save failed. Click Save Homepage Draft to retry.',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const persistDraft = async (): Promise<boolean> => {
    const validationErr = validateHomepage(form);
    if (validationErr) {
      notify(validationErr, 'error');
      return false;
    }
    const res = await saveAdminHomepage(form);
    if (res.homepage) {
      setForm(normalizeHomepageState(res.homepage));
    }
    setIsDirty(false);
    await onRefresh();
    return true;
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const ok = await persistDraft();
      if (ok) {
        notify('Homepage draft saved! Click "Publish" when ready to update the live site.');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to save homepage.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAndPublish = async () => {
    setSavingAndPublishing(true);
    try {
      const ok = await persistDraft();
      if (!ok) return;
      await onPublishMenu();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to publish homepage.', 'error');
    } finally {
      setSavingAndPublishing(false);
    }
  };

  const busy = saving || savingAndPublishing || publishing;
  const heroPreviewSrc =
    form.heroImageUrl || settings.coverUrl || DEFAULT_AMBIENT_BANNER;

  return (
    <form onSubmit={handleSave} className="space-y-8">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-editorial text-3xl font-semibold text-[#F2ECE1]">
              Homepage Management
            </h1>
            {isDirty && (
              <span className="px-2.5 py-0.5 text-xs bg-amber-500/15 border border-amber-400/40 text-amber-300">
                Unsaved edits
              </span>
            )}
          </div>
          <p className="text-sm text-[#9D9281] mt-1">
            Customize your homepage picture, main heading, welcome copy, and navigation link cards.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start lg:self-auto">
          <button
            type="button"
            onClick={() => onPreviewHomepage(form)}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm border border-[#C8B89A]/35 text-[#F2ECE1] hover:bg-white/5 transition-colors whitespace-nowrap"
          >
            <Eye className="w-4 h-4" />
            Preview
          </button>
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm border border-[#C8B89A]/45 text-[#DFCFAF] hover:bg-white/5 transition-colors whitespace-nowrap disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            {saving ? 'Saving...' : 'Save Draft'}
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

      {/* Homepage Hero Picture & Welcome Header Settings */}
      <div className="border border-[#C8B89A]/20 bg-[#141311] p-6 space-y-6">
        <div>
          <h2 className="font-editorial text-2xl font-semibold">
            Homepage Picture &amp; Welcome Header
          </h2>
          <p className="text-xs text-[#9D9281] mt-1">
            Upload a bespoke homepage picture, set an optional custom homepage heading, and edit your welcome message.
          </p>
        </div>

        {/* Homepage Hero / Background Picture */}
        <div className="border border-[#C8B89A]/15 bg-[#181613] p-4 flex flex-col sm:flex-row sm:items-center gap-5">
          <div className="w-full sm:w-52 aspect-[16/9] border border-[#C8B89A]/25 bg-[#12110F] overflow-hidden shrink-0">
            <img
              src={heroPreviewSrc}
              alt="Homepage hero backdrop"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="space-y-2.5 flex-1">
            <div>
              <div className="text-xs uppercase tracking-wider text-[#B8AE9E]">
                Homepage Header Picture
              </div>
              <p className="text-xs text-[#8C8170] mt-0.5">
                {form.heroImageUrl
                  ? 'Custom homepage picture active.'
                  : settings.coverUrl
                  ? 'Currently inheriting your Restaurant Header Banner.'
                  : 'Currently showing default ambient stone backdrop.'}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setCropTarget({ type: 'hero' })}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-[#C8B89A]/35 text-[#F2ECE1] hover:bg-white/5"
              >
                <ImagePlus className="w-3.5 h-3.5" />
                {form.heroImageUrl ? 'Replace Picture' : 'Upload Homepage Picture'}
              </button>
              <button
                type="button"
                onClick={() => setPickerTarget({ type: 'hero' })}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-[#C8B89A]/25 text-[#D8CEBE] hover:bg-white/5"
              >
                <Images className="w-3.5 h-3.5" />
                Choose from Library
              </button>
              {form.heroImageUrl && (
                <button
                  type="button"
                  onClick={() => markForm((prev) => ({ ...prev, heroImageUrl: '' }))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs border border-red-400/30 text-red-300 hover:bg-red-950/30"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Remove
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs uppercase tracking-wider text-[#B8AE9E] mb-1.5">
              Homepage Main Heading (Optional)
            </label>
            <input
              type="text"
              maxLength={160}
              value={form.heroTitle || ''}
              onChange={(e) =>
                markForm((prev) => ({ ...prev, heroTitle: e.target.value }))
              }
              placeholder={settings.name || 'Uses Restaurant Name if left blank'}
              className="w-full px-3.5 py-2.5 text-sm bg-[#1B1917] border border-[#C8B89A]/25 text-[#F2ECE1] focus:outline-none focus:border-[#C8B89A]"
            />
            <p className="text-[11px] text-[#8C8170] mt-1">
              Leave empty to display your Restaurant Name ({settings.name || 'set in Restaurant Settings'}).
            </p>
          </div>

          <div>
            <label className="block text-xs uppercase tracking-wider text-[#B8AE9E] mb-1.5">
              Short Welcome Subtitle
            </label>
            <input
              type="text"
              maxLength={180}
              value={form.welcomeMessage}
              onChange={(e) =>
                markForm((prev) => ({ ...prev, welcomeMessage: e.target.value }))
              }
              placeholder="e.g. Welcome to an Evening of Craft & Flavour"
              className="w-full px-3.5 py-2.5 text-sm bg-[#1B1917] border border-[#C8B89A]/25 text-[#F2ECE1] focus:outline-none focus:border-[#C8B89A]"
            />
          </div>
        </div>

        <label className="flex items-center gap-2.5 cursor-pointer text-sm text-[#D8CEBE]">
          <input
            type="checkbox"
            checked={form.showIntro}
            onChange={(e) =>
              markForm((prev) => ({ ...prev, showIntro: e.target.checked }))
            }
            className="accent-[#C8B89A]"
          />
          <span>Display restaurant introduction below the heading</span>
        </label>

        {form.showIntro && (
          <div>
            <label className="block text-xs uppercase tracking-wider text-[#B8AE9E] mb-1.5">
              Homepage Introduction Text
            </label>
            <textarea
              rows={2}
              maxLength={600}
              value={form.introText}
              onChange={(e) =>
                markForm((prev) => ({ ...prev, introText: e.target.value }))
              }
              placeholder="Share a brief welcome note for guests visiting your website..."
              className="w-full px-3.5 py-2.5 text-sm bg-[#1B1917] border border-[#C8B89A]/25 text-[#F2ECE1] focus:outline-none focus:border-[#C8B89A]"
            />
          </div>
        )}
      </div>

      {/* Customizable Visual Link Cards */}
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-editorial text-2xl font-semibold text-[#F2ECE1]">
              Homepage Navigation Cards ({form.cards.length})
            </h2>
            <p className="text-xs text-[#9D9281]">
              {form.cards.filter((c) => c.isEnabled).length} of {form.cards.length} card(s) enabled
            </p>
          </div>
          <button
            type="button"
            onClick={addNewCard}
            disabled={form.cards.length >= 12}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-medium border border-[#C8B89A]/45 text-[#DFCFAF] hover:bg-[#C8B89A] hover:text-[#0D0D0C] transition-colors disabled:opacity-40"
          >
            <Plus className="w-4 h-4" />
            Add New Card
          </button>
        </div>

        {form.cards.length === 0 ? (
          <div className="border border-dashed border-[#C8B89A]/25 bg-[#141311] p-10 text-center space-y-3">
            <p className="font-editorial text-xl text-[#F2ECE1]">No Homepage Cards Yet</p>
            <p className="text-xs text-[#9D9281]">
              Add cards to link guests to your Online Menu, reservations, WhatsApp, or external websites.
            </p>
            <button
              type="button"
              onClick={addNewCard}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#C8B89A] text-[#0D0D0C]"
            >
              <Plus className="w-4 h-4" />
              Add First Card
            </button>
          </div>
        ) : (
          <div className="space-y-5">
            {form.cards.map((card, idx) => {
              const urlInvalid =
                card.isEnabled &&
                card.destinationType === 'external' &&
                !isValidExternalUrl(card.externalUrl);

              return (
                <div
                  key={card.id}
                  className={`border bg-[#141311] transition-colors ${
                    card.isEnabled
                      ? 'border-[#C8B89A]/25'
                      : 'border-[#C8B89A]/15 opacity-75'
                  }`}
                >
                  {/* Card Header Controls */}
                  <div className="px-5 py-3.5 border-b border-[#C8B89A]/15 flex flex-wrap items-center justify-between gap-3 bg-[#171512]">
                    <div className="flex items-center gap-3">
                      <span className="font-numeric text-xs uppercase tracking-widest text-[#C8B89A] font-medium">
                        Card {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span className="text-sm font-medium text-[#F2ECE1]">
                        {card.title || 'Untitled Card'}
                      </span>
                      <span className="text-xs text-[#9D9281] hidden sm:inline">
                        {card.destinationType === 'internal'
                          ? `· Internal (${card.internalTarget})`
                          : `· External Link`}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <div className="flex items-center border border-[#C8B89A]/20">
                        <button
                          type="button"
                          onClick={() => moveCard(idx, -1)}
                          disabled={idx === 0}
                          aria-label={`Move Card ${idx + 1} up`}
                          className="p-1.5 text-[#9D9281] hover:text-[#F2ECE1] disabled:opacity-30"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveCard(idx, 1)}
                          disabled={idx === form.cards.length - 1}
                          aria-label={`Move Card ${idx + 1} down`}
                          className="p-1.5 text-[#9D9281] hover:text-[#F2ECE1] border-l border-[#C8B89A]/20 disabled:opacity-30"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          updateCard(card.id, { isEnabled: !card.isEnabled })
                        }
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border transition-colors ${
                          card.isEnabled
                            ? 'border-emerald-400/35 text-emerald-300'
                            : 'border-[#C8B89A]/25 text-[#9D9281]'
                        }`}
                      >
                        <Power className="w-3.5 h-3.5" />
                        {card.isEnabled ? 'Enabled' : 'Disabled'}
                      </button>

                      <button
                        type="button"
                        onClick={() => deleteCard(card.id)}
                        aria-label={`Delete Card ${idx + 1}`}
                        title="Remove card"
                        className="p-1.5 border border-red-400/30 text-red-300 hover:bg-red-950/30"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Card Body */}
                  <div className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                    {/* Image Upload Slot */}
                    <div className="lg:col-span-4 space-y-3">
                      <label className="block text-xs uppercase tracking-wider text-[#B8AE9E]">
                        Card Picture (4:3)
                      </label>
                      <div className="aspect-[4/3] border border-[#C8B89A]/25 bg-[#1B1917] overflow-hidden flex items-center justify-center">
                        {card.imageUrl ? (
                          <img
                            src={card.imageUrl}
                            alt={card.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <span className="text-xs text-[#8C8170]">No Picture Selected</span>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => setCropTarget({ type: 'card', cardId: card.id })}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-[#C8B89A]/35 text-[#F2ECE1] hover:bg-white/5"
                        >
                          <ImagePlus className="w-3.5 h-3.5" />
                          {card.imageUrl ? 'Replace' : 'Upload Picture'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setPickerTarget({ type: 'card', cardId: card.id })}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-[#C8B89A]/25 text-[#D8CEBE] hover:bg-white/5"
                        >
                          <Images className="w-3.5 h-3.5" />
                          Library
                        </button>
                        {card.imageUrl && (
                          <button
                            type="button"
                            onClick={() => updateCard(card.id, { imageUrl: '' })}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs border border-red-400/30 text-red-300 hover:bg-red-950/30"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Remove
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Card Text & Destination Fields */}
                    <div className="lg:col-span-8 space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <div className="sm:col-span-2">
                          <label className="block text-xs uppercase tracking-wider text-[#B8AE9E] mb-1.5">
                            Card Title {card.isEnabled ? '*' : ''}
                          </label>
                          <input
                            type="text"
                            maxLength={80}
                            required={card.isEnabled}
                            value={card.title}
                            onChange={(e) =>
                              updateCard(card.id, { title: e.target.value })
                            }
                            placeholder="e.g. Explore Our Menu"
                            className="w-full px-3.5 py-2.5 text-sm bg-[#1B1917] border border-[#C8B89A]/25 text-[#F2ECE1] focus:outline-none focus:border-[#C8B89A]"
                          />
                        </div>

                        <div>
                          <label className="block text-xs uppercase tracking-wider text-[#B8AE9E] mb-1.5">
                            Button Text
                          </label>
                          <input
                            type="text"
                            maxLength={40}
                            value={card.buttonLabel}
                            onChange={(e) =>
                              updateCard(card.id, { buttonLabel: e.target.value })
                            }
                            placeholder="e.g. Open Menu"
                            className="w-full px-3.5 py-2.5 text-sm bg-[#1B1917] border border-[#C8B89A]/25 text-[#F2ECE1] focus:outline-none focus:border-[#C8B89A]"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs uppercase tracking-wider text-[#B8AE9E] mb-1.5">
                          Short Description (Optional)
                        </label>
                        <input
                          type="text"
                          maxLength={220}
                          value={card.description}
                          onChange={(e) =>
                            updateCard(card.id, { description: e.target.value })
                          }
                          placeholder="Brief one-line summary shown below the card title"
                          className="w-full px-3.5 py-2.5 text-sm bg-[#1B1917] border border-[#C8B89A]/25 text-[#F2ECE1] focus:outline-none focus:border-[#C8B89A]"
                        />
                      </div>

                      {/* Destination Type Selector */}
                      <div className="border-t border-[#C8B89A]/15 pt-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <span className="text-xs uppercase tracking-wider text-[#B8AE9E]">
                            Destination Behaviour
                          </span>
                          <div className="flex border border-[#C8B89A]/25 text-xs">
                            <button
                              type="button"
                              onClick={() =>
                                updateCard(card.id, {
                                  destinationType: 'internal',
                                  internalTarget: card.internalTarget || '/menu',
                                })
                              }
                              className={`inline-flex items-center gap-1.5 px-3 py-1.5 transition-colors ${
                                card.destinationType === 'internal'
                                  ? 'bg-[#C8B89A] text-[#0D0D0C] font-medium'
                                  : 'text-[#9D9281] hover:text-[#F2ECE1]'
                              }`}
                            >
                              <Globe className="w-3.5 h-3.5" />
                              Internal Page
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                updateCard(card.id, { destinationType: 'external' })
                              }
                              className={`inline-flex items-center gap-1.5 px-3 py-1.5 border-l border-[#C8B89A]/25 transition-colors ${
                                card.destinationType === 'external'
                                  ? 'bg-[#C8B89A] text-[#0D0D0C] font-medium'
                                  : 'text-[#9D9281] hover:text-[#F2ECE1]'
                              }`}
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              External Website URL
                            </button>
                          </div>
                        </div>

                        {card.destinationType === 'internal' ? (
                          <div>
                            <label className="block text-xs text-[#9D9281] mb-1.5">
                              Select Internal Destination Page
                            </label>
                            <select
                              value={card.internalTarget || '/menu'}
                              onChange={(e) =>
                                updateCard(card.id, { internalTarget: e.target.value })
                              }
                              className="w-full px-3.5 py-2.5 text-sm bg-[#1B1917] border border-[#C8B89A]/25 text-[#F2ECE1] focus:outline-none focus:border-[#C8B89A]"
                            >
                              {INTERNAL_PAGE_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          </div>
                        ) : (
                          <div className="space-y-2.5">
                            <div>
                              <label className="block text-xs text-[#9D9281] mb-1.5">
                                Destination URL (must start with https:// or http://)
                              </label>
                              <div className="relative">
                                <Link2 className="w-4 h-4 text-[#8C8170] absolute left-3.5 top-1/2 -translate-y-1/2" />
                                <input
                                  type="url"
                                  maxLength={500}
                                  value={card.externalUrl}
                                  onChange={(e) =>
                                    updateCard(card.id, { externalUrl: e.target.value })
                                  }
                                  placeholder="https://example.com/reservations"
                                  className={`w-full pl-10 pr-3.5 py-2.5 text-sm bg-[#1B1917] border text-[#F2ECE1] focus:outline-none ${
                                    urlInvalid
                                      ? 'border-red-400/70 focus:border-red-400'
                                      : 'border-[#C8B89A]/25 focus:border-[#C8B89A]'
                                  }`}
                                />
                              </div>
                              {urlInvalid && (
                                <p className="text-xs text-red-400 mt-1">
                                  Please enter a valid URL (for example, https://your-link.com).
                                </p>
                              )}
                            </div>

                            <label className="flex items-center gap-2 text-xs text-[#D8CEBE] cursor-pointer">
                              <input
                                type="checkbox"
                                checked={card.openInNewTab}
                                onChange={(e) =>
                                  updateCard(card.id, { openInNewTab: e.target.checked })
                                }
                                className="accent-[#C8B89A]"
                              />
                              <span>Open external link in a new browser tab</span>
                            </label>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <ImageCropModal
        open={cropTarget !== null}
        title={
          cropTarget?.type === 'hero'
            ? 'Upload Homepage Header Picture'
            : 'Upload & Adjust Homepage Card Image'
        }
        usage={cropTarget?.type === 'hero' ? 'cover' : 'general'}
        defaultAspect={cropTarget?.type === 'hero' ? 16 / 9 : 4 / 3}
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
        title="Select Image for Homepage"
        selectedUrl={
          pickerTarget?.type === 'hero'
            ? form.heroImageUrl || ''
            : pickerTarget?.type === 'card'
            ? form.cards.find((c) => c.id === pickerTarget.cardId)?.imageUrl || ''
            : ''
        }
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
