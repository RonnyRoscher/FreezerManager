import type { MediaSize } from './printJob';

const KEY = 'fm.labelSize';

/** Fixed sizes to choose from when the printer reports the wrong roll. */
export const LABEL_SIZE_OPTIONS: MediaSize[] = [
  { lengthMm: 40, widthMm: 30 },
  { lengthMm: 50, widthMm: 30 },
];

/** The label size set in the app on this device, or `null` to use what the printer reports. */
export function loadLabelSize(): MediaSize | null {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<MediaSize> | null;
    if (value && Number(value.lengthMm) > 0 && Number(value.widthMm) > 0) {
      return { lengthMm: Number(value.lengthMm), widthMm: Number(value.widthMm) };
    }
  } catch {
    // ignore garbage
  }
  return null;
}

export function saveLabelSize(size: MediaSize | null): void {
  if (size) localStorage.setItem(KEY, JSON.stringify(size));
  else localStorage.removeItem(KEY);
}
