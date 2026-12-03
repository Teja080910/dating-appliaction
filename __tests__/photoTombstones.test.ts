import AsyncStorage from '@react-native-async-storage/async-storage';
import { APIURL } from '../src/environment/ApiConfig';
import {
  filterOutDeletedPhotoUris,
  findDeletedGalleryImages,
  readDeletedPhotoUris,
} from '../src/utils/photoTombstones';

describe('photo tombstones', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  it('combines scoped and global deletion tombstones', async () => {
    await AsyncStorage.setItem(
      'deleted_photos_usr_woman_201',
      JSON.stringify(['/uploads/scoped.jpg']),
    );
    await AsyncStorage.setItem(
      'deleted_image_uris',
      JSON.stringify(['/uploads/global.jpg']),
    );

    const tombstones = await readDeletedPhotoUris('usr_woman_201');

    expect(tombstones).toEqual(
      expect.arrayContaining(['/uploads/scoped.jpg', '/uploads/global.jpg']),
    );
  });

  it('removes deleted photos even when one URL is absolute and the other is relative', async () => {
    const deleted = `${APIURL}/uploads/removed.jpg`;

    expect(
      filterOutDeletedPhotoUris(
        [`${APIURL}/uploads/removed.jpg`, `${APIURL}/uploads/keep.jpg`],
        [deleted],
      ),
    ).toEqual([`${APIURL}/uploads/keep.jpg`]);
  });

  it('matches the same photo path even when the query string differs', () => {
    expect(
      filterOutDeletedPhotoUris(
        [`${APIURL}/uploads/removed.jpg?token=abc`],
        [`${APIURL}/uploads/removed.jpg`],
      ),
    ).toEqual([]);
  });

  it('finds the matching server gallery image for a removed photo', () => {
    const gallery = [
      { id: 11, imageUrl: `${APIURL}/uploads/removed.jpg` },
      { id: 12, imageUrl: `${APIURL}/uploads/keep.jpg` },
    ];

    const stale = findDeletedGalleryImages(gallery, [`${APIURL}/uploads/removed.jpg`]);

    expect(stale).toEqual([gallery[0]]);
  });
});
