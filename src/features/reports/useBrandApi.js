// The four brand colours saved on the server, so every browser shows the same ones.
import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getBrandPalette } from '../../services/reports';
import { DEFAULT_BRAND_PALETTE, applyBrandPaletteToDom } from '../../services/brandPaletteService';

/** Applies the saved colours once the Admin is signed in. */
export function BrandSync() {
  const { data: saved } = useQuery({ queryKey: ['settings', 'brand'], queryFn: getBrandPalette, staleTime: 5 * 60_000 });
  useEffect(() => {
    if (saved) applyBrandPaletteToDom(DEFAULT_BRAND_PALETTE.map((c) => ({ ...c, hex: saved[c.key] || c.defaultHex, swatchBg: saved[c.key] || c.defaultHex })));
  }, [saved]);
  return null;
}
