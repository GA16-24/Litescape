// The supported Java asset indexes share these content addresses. See docs/block-names.md.
export const objects = {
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

// Standalone files have no launcher. Use the same Java line as Desktop without a table.
export const defaultVersion = '26.3';
export const defaultEnglish = 'b0dff75d40225a2e1351e45422ad7d7d62cfbb98314ada51d3d24f90a234696b';
export const defaultClient = ['e877b6a07acd633fb3bb475002175cec036e7b87', 14398333, 109310];

export function languageUrl(digest) {
  return `https://resources.download.minecraft.net/${digest.slice(0, 2)}/${digest}`;
}

export function clientUrl(id) {
  return `https://piston-data.mojang.com/v1/objects/${id}/client.jar`;
}

export function blockLabels(text) {
  const names = {};
  for (const [key, value] of Object.entries(text)) {
    const id = /^block\.minecraft\.([a-z0-9_]+)$/.exec(key)?.[1];
    if (!id || typeof value !== 'string' || !value.trim()) continue;
    names[`minecraft:${id}`] = value;
    // A wall banner uses the standing banner's translation key.
    if (id.endsWith('_banner') && !id.endsWith('_wall_banner'))
      names[`minecraft:${id.replace(/_banner$/, '_wall_banner')}`] = value;
  }
  return names;
}

// Legacy tables and exported pages can repeat their English map under another language.
export function localizedNames(saved, english, vanilla) {
  const names = { ...vanilla };
  for (const [id, value] of Object.entries(saved ?? {})) {
    if (id.startsWith('minecraft:') && value === english?.[id]) continue;
    names[id] = value;
  }
  return names;
}
