// The official asset indexes for these releases reference identical language objects.
// English lives in the version's client jar. See docs/block-names.md for the update procedure.
import { defaultClient, defaultEnglish, defaultVersion, objects } from '../src/client/resources/web/official-names.js';

export const languages = {
  '1.21.1': { ...objects, en_us: '0e124270d9beb3fa80ef98a0d8eefaecee6b87db6416ab55ba286f2525ae0201' },
  '1.21.11': { ...objects, en_us: '32342169118ffaef743a3cbd2a3b956f8f35abdaa7bc7653af038f35a9e0655c' },
  '1.21.2': { ...objects, en_us: '450aeadffef82f2446fcc60ea6489ebad219b77e36d32ae2034a02f9149595c8' },
  '1.21.3': objects,
  '1.21.4': { ...objects, en_us: 'e08835f838eab44cea1a0ddbf9fca17d3235daa326f580b74187c899c104cc12' },
  '1.21.5': { ...objects, en_us: 'a16a3d67aad79b53fde1a07509e368999f2035ecb2cfc19773bbeb489d98fbc8' },
  '1.21.6': { ...objects, en_us: '8bffa5300e7b9a5c9734be688daf5daa77063773c7e5140956266c53b65429f3' },
  '1.21.7': objects,
  '1.21.8': objects,
  '1.21.9': { ...objects, en_us: 'd7bee66c4d129fa0bdc274ae6d979d10e8bbc782447c3c257a3758276427f7a8' },
  '1.21.10': objects,
  26.1: { ...objects, en_us: '443cb6cadba09fe63d4b7b9258da8aa15e6e80c6c3dd14e56d1142db01aa0089' },
  '26.1.1': objects,
  '26.1.2': objects,
  26.2: { ...objects, en_us: '61fdc6d81e2a78377669047ee70189ec806ca3f5718a4c5e2bda8139cccb3063' },
  [defaultVersion]: { ...objects, en_us: defaultEnglish },
};

// Client object, first byte and compressed length of the en_us.json entry.
export const clients = {
  '1.21.1': ['30c73b1c5da787909b2f73340419fdf13b9def88', 9002441, 86809],
  '1.21.11': ['ba2df812c2d12e0219c489c4cd9a5e1f0760f5bd', 10881484, 98582],
  '1.21.2': ['c7ac2d0d86f4ca416cab9064ff8a281852ad0c7b', 9365919, 87512],
  '1.21.4': ['a7e5a6024bfd3cd614625aa05629adf760020304', 9760068, 87856],
  '1.21.5': ['b88808bbb3da8d9f453694b5d8f74a3396f1a533', 9988334, 90379],
  '1.21.6': ['740a125b83dd3447feaa3c5e891ead7fbb21ae28', 10203695, 94006],
  '1.21.9': ['ce92fd8d1b2460c41ceda07ae7b3fe863a80d045', 10670712, 96277],
  26.1: ['191771837687b766537a8c4607cb6fad79c533a1', 13149823, 100601],
  26.2: ['2dc72797acbc1b63fc16a11c4ac393605f453754', 13740562, 104289],
  [defaultVersion]: defaultClient,
};
