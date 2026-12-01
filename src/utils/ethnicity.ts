const LEGACY_ETHNICITY_MAP: Record<string, string> = {
  indian: 'Indigenous',
};

/**
 * Normalizes ethnicity values coming from legacy backend rows, older local
 * caches, or saved search filters.
 */
export const normalizeEthnicity = (value: unknown): string => {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  return LEGACY_ETHNICITY_MAP[raw.toLowerCase()] || raw;
};

export const normalizeEthnicityList = (values: unknown): string[] => {
  if (!Array.isArray(values)) return [];
  return Array.from(
    new Set(
      values
        .map((value) => normalizeEthnicity(value))
        .filter((value) => value.length > 0)
    )
  );
};
