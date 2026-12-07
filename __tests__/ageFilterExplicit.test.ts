import { matchesSearchFilters } from '../src/components/HomeTabComponents/UserList';
import {
  getActiveFilterCount,
  isAgeFilterExplicit,
} from '../src/utils/types/AsyncStorage';

describe('age filter explicitness', () => {
  const profile = { age: 45, name: 'Test' };

  it('does not apply the default age range as an active filter', () => {
    expect(
      matchesSearchFilters(profile, {
        minAge: 18,
        maxAge: 40,
        hasExplicitAge: false,
      }),
    ).toBe(true);
    expect(
      matchesSearchFilters(profile, {
        minAge: 18,
        maxAge: 100,
      }),
    ).toBe(true);
    expect(getActiveFilterCount({ minAge: 18, maxAge: 100 })).toBe(0);
  });

  it('applies age when the user explicitly changed it', () => {
    expect(
      matchesSearchFilters(profile, {
        minAge: 18,
        maxAge: 40,
        hasExplicitAge: true,
      }),
    ).toBe(false);
    expect(
      getActiveFilterCount({ minAge: 18, maxAge: 40, hasExplicitAge: true }),
    ).toBe(1);
  });

  it('treats legacy non-default ranges as explicit', () => {
    expect(isAgeFilterExplicit({ minAge: 25, maxAge: 35 })).toBe(true);
    expect(matchesSearchFilters(profile, { minAge: 25, maxAge: 35 })).toBe(false);
  });
});
