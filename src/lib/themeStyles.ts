import { useEffect } from 'react';
import {
  CardRadiusStyle,
  DEFAULT_DESIGN_SETTINGS,
  HeadingFontStyle,
  RestaurantSettings,
} from '../types/menu';

export function getCardRadiusClass(radius?: CardRadiusStyle): string {
  if (radius === 'subtle') return 'rounded-md';
  if (radius === 'rounded') return 'rounded-2xl';
  return 'rounded-none';
}

export function getHeadingFontClass(font?: HeadingFontStyle): string {
  if (font === 'classic') return 'font-classic';
  if (font === 'modern') return 'font-modern';
  return 'font-editorial';
}

function isValidHexColor(val?: string): val is string {
  return Boolean(val && /^#[0-9a-fA-F]{6}$/.test(val.trim()));
}

export function usePublicBrandTheme(
  settings: RestaurantSettings | null,
  theme: 'dark' | 'light'
) {
  const accentColor = isValidHexColor(settings?.accentColor)
    ? settings!.accentColor!
    : DEFAULT_DESIGN_SETTINGS.accentColor;
  const backgroundColor = isValidHexColor(settings?.backgroundColor)
    ? settings!.backgroundColor!
    : DEFAULT_DESIGN_SETTINGS.backgroundColor;
  const surfaceColor = isValidHexColor(settings?.surfaceColor)
    ? settings!.surfaceColor!
    : DEFAULT_DESIGN_SETTINGS.surfaceColor;
  const textColor = isValidHexColor(settings?.textColor)
    ? settings!.textColor!
    : DEFAULT_DESIGN_SETTINGS.textColor;

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.style.setProperty('--brand-bg', backgroundColor);
      root.style.setProperty('--brand-surface', surfaceColor);
      root.style.setProperty('--brand-accent', accentColor);
      root.style.setProperty('--brand-text', textColor);
    } else {
      root.style.setProperty('--brand-bg', '#FAF7F2');
      root.style.setProperty('--brand-surface', '#F5EFE5');
      root.style.setProperty('--brand-accent', '#7A5E3B');
      root.style.setProperty('--brand-text', '#1B1814');
    }

    return () => {
      root.style.removeProperty('--brand-bg');
      root.style.removeProperty('--brand-surface');
      root.style.removeProperty('--brand-accent');
      root.style.removeProperty('--brand-text');
    };
  }, [theme, accentColor, backgroundColor, surfaceColor, textColor]);

  return {
    radiusClass: getCardRadiusClass(settings?.cardRadius),
    headingClass: getHeadingFontClass(settings?.headingFont),
    grainClass: settings?.showGrainTexture === false ? '' : 'charcoal-grain',
    isCustomDarkColors:
      theme === 'dark' &&
      (accentColor.toUpperCase() !== DEFAULT_DESIGN_SETTINGS.accentColor ||
        backgroundColor.toUpperCase() !== DEFAULT_DESIGN_SETTINGS.backgroundColor ||
        surfaceColor.toUpperCase() !== DEFAULT_DESIGN_SETTINGS.surfaceColor ||
        textColor.toUpperCase() !== DEFAULT_DESIGN_SETTINGS.textColor),
  };
}
