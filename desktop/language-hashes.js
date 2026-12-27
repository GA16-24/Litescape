// The official asset indexes for these releases reference identical language objects.
// English lives in the version's client jar. See docs/block-names.md for the update procedure.
const objects = {
  de_de: '8e31461b4ca9e88884dedd623e36474bd8d4bf12',
  es_es: 'f6bd58a73f4c0c8ce9878eb378025d07b2e1410a',
  fr_fr: 'ff320664343c616a58502640400bf092d348311e',
  ja_jp: 'd586218df1cba4602d41bed39998b59dad71837f',
  ko_kr: 'bae4598fda10242b071f3146a36c5b9fbe89fb42',
  pt_br: 'c2a6272082b01ecbb312d531017709e7dc72adaf',
  ru_ru: '6daa46d0e8f5cbaa19d34002cb291ffc48a2a220',
  zh_cn: 'de1ae476a280886cd270351333c1f05e4ee9c5a5',
  zh_tw: 'a2b1d5a1ba3db3a00f8faed1a648627cbbbe585a',
};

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
  26.3: { ...objects, en_us: 'b0dff75d40225a2e1351e45422ad7d7d62cfbb98314ada51d3d24f90a234696b' },
};
