import { normalizeSearchRequest } from '../src/api/useDiscovery';

describe('search request ethnicity', () => {
  it('sends a single selected ethnicity to the backend', () => {
    expect(normalizeSearchRequest({ ethnicity: ['Asian'] }).ethnicity).toBe('Asian');
    expect(normalizeSearchRequest({ ethnicity: 'South Asian' }).ethnicity).toBe('South Asian');
  });

  it('leaves multi-select ethnicity for local matching', () => {
    expect(
      normalizeSearchRequest({ ethnicity: ['Asian', 'South Asian'] }).ethnicity
    ).toBeUndefined();
  });
});
