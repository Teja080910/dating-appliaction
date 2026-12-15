export const APIURL: string = 'https://adorelle.berrybloomer.com';
export const FACE_VALIDATION_URL: string = '';
export const USE_MOCK: boolean = false;
export const SUPPORT_EMAIL: string = 'khushboo.sharma@berrybloomer.com';

// Warn if using plain HTTP in production environments
if (!USE_MOCK && typeof __DEV__ !== 'undefined' && !__DEV__ && !APIURL.startsWith('https://')) {
  console.warn('⚠️ Warning: Production APIURL should use HTTPS.');
}

