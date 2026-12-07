jest.mock('../src/api/apiClient', () => ({
  __esModule: true,
  default: {},
  getAbsoluteUrl: (url: string | null | undefined) => {
    if (!url) return '';
    return /^https?:\/\//i.test(url) ? url : `https://cdn.amara.test${url}`;
  },
}));

import {
  filterVerifiedSelfie,
  isVerifiedSelfieUri,
} from '../src/utils/verifiedSelfie';

describe('verified selfie filtering', () => {
  it('matches the stored selfie by URL or relative path', () => {
    expect(
      isVerifiedSelfieUri(
        'https://cdn.amara.test/amara/usr_1/selfie.jpg',
        '/amara/usr_1/selfie.jpg',
      ),
    ).toBe(true);
    expect(
      isVerifiedSelfieUri(
        '/amara/usr_1/selfie.jpg',
        'https://cdn.amara.test/amara/usr_1/selfie.jpg',
      ),
    ).toBe(true);
  });

  it('matches by non-generic filename', () => {
    expect(
      isVerifiedSelfieUri('https://cdn.amara.test/a/selfie_123.jpg', '/b/selfie_123.jpg'),
    ).toBe(true);
    expect(
      isVerifiedSelfieUri('https://cdn.amara.test/a/photo.jpg', '/b/photo.jpg'),
    ).toBe(false);
  });

  it('does not match a real profile photo', () => {
    expect(
      isVerifiedSelfieUri(
        'https://cdn.amara.test/amara/usr_1/real.jpg',
        'https://cdn.amara.test/amara/usr_1/selfie.jpg',
      ),
    ).toBe(false);
  });

  it('filters the selfie out of a gallery list', () => {
    const selfie = 'https://cdn.amara.test/amara/usr_1/selfie.jpg';
    const real = 'https://cdn.amara.test/amara/usr_1/real.jpg';

    expect(filterVerifiedSelfie([selfie, real], selfie)).toEqual([real]);
  });
});
