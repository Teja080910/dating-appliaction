import {
  normalizeEthnicity,
  normalizeEthnicityList,
} from '../src/utils/ethnicity';
import { matchesSearchFilters } from '../src/components/HomeTabComponents/UserList';
import { normalizeProfile } from '../src/api/useProfile';

describe('ethnicity normalization', () => {
  it('maps the legacy Indian value to Indigenous', () => {
    expect(normalizeEthnicity('Indian')).toBe('Indigenous');
    expect(normalizeEthnicity(' indian ')).toBe('Indigenous');
    expect(normalizeEthnicity('South Asian')).toBe('South Asian');
    expect(normalizeEthnicity('')).toBe('');
  });

  it('normalizes and dedupes saved filter lists', () => {
    expect(normalizeEthnicityList(['Indian', 'indian', 'Asian', ''])).toEqual([
      'Indigenous',
      'Asian',
    ]);
  });

  it('normalizes ethnicity returned by the profile API', () => {
    const profile = normalizeProfile({ userId: 'u1', ethnicity: 'Indian' });
    expect(profile.ethnicity).toBe('Indigenous');
  });

  it('matches legacy and normalized ethnicity values both ways', () => {
    expect(
      matchesSearchFilters(
        { name: 'Legacy', ethnicity: 'Indian' },
        { isFilterActive: true, ethnicity: ['Indigenous'] }
      )
    ).toBe(true);

    expect(
      matchesSearchFilters(
        { name: 'New', ethnicity: 'Indigenous' },
        { isFilterActive: true, ethnicity: ['Indian'] }
      )
    ).toBe(true);
  });
});
