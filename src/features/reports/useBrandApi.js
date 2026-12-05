// The four brand colours, saved on the server so every browser shows the same ones.
import { useEffect, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCrm } from '../../context/CrmContext';
import { getBrandPalette, saveBrandPalette } from '../../services/reports';
import { DEFAULT_BRAND_PALETTE, applyBrandPaletteToDom } from '../../services/brandPaletteService';

const toPalette = (colors) =>
  DEFAULT_BRAND_PALETTE.map((c) => ({ ...c, hex: colors?.[c.key] || c.defaultHex, swatchBg: colors?.[c.key] || c.defaultHex }));

export function useBrandApi(enabled = true) {
  const qc = useQueryClient();
  const { addToast } = useCrm();
  const query = useQuery({ queryKey: ['settings', 'brand'], queryFn: getBrandPalette, enabled, staleTime: 5 * 60_000 });
  const brandPalette = useMemo(() => toPalette(query.data), [query.data]);

  const save = async (colors, note, message) => {
    try {
      await saveBrandPalette(colors, note);
      qc.setQueryData(['settings', 'brand'], colors);
      applyBrandPaletteToDom(toPalette(colors));
      addToast(message, 'success');
    } catch (error) {
      addToast(error.message, 'error');
    }
  };

  return {
    brandPalette,
    saved: query.data,
    loadError: query.error,
    updateBrandPalette: (palette, note) => {
      save(Object.fromEntries(palette.map((c) => [c.key, c.hex.toUpperCase()])), note, 'Brand colours saved.');
      return { success: true };
    },
    resetBrandPalette: () => {
      save(null, 'Reset to the official colours', 'Brand colours reset to the official ones.');
      return { success: true };
    },
  };
}

/** Applies the saved colours once the Admin is signed in. */
export function BrandSync() {
  const { saved, brandPalette } = useBrandApi();
  useEffect(() => {
    if (saved) applyBrandPaletteToDom(brandPalette);
  }, [saved, brandPalette]);
  return null;
}
