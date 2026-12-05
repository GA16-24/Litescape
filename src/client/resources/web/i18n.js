// UI text in the reader's language, in the format translate.js describes: locales/<code>.js maps the English text.
import { choose, LANGS, translator } from './translate.js';

export { LANGS };

/** Minecraft's locale codes, for shader packs' lang files. */
export const MC_LOCALE = {
  en: 'en_us',
  de: 'de_de',
  es: 'es_es',
  fr: 'fr_fr',
  ja: 'ja_jp',
  ko: 'ko_kr',
  'pt-BR': 'pt_br',
  ru: 'ru_ru',
  'zh-CN': 'zh_cn',
  'zh-TW': 'zh_tw',
};

function pick() {
  let saved = null;
  try {
    saved = localStorage.getItem('litweb.lang');
  } catch {}
  return choose(saved, navigator.languages || [navigator.language]);
}

export const lang = pick();

let dict = {};
if (lang !== 'en')
  try {
    // An exported web page (export.js) carries the locales packed, at blob: URLs.
    dict = (await import(globalThis.litescapeExport?.url(`locales/${lang}.js`) ?? `./locales/${lang}.js`)).default;
  } catch (e) {
    console.warn(`No ${lang} translation, using English`, e);
  }

/**
 * English text that changes with a count, or whose key isn't the text: a one-letter key would let translateDom()
 * rewrite a <kbd>S</kbd> elsewhere. Locales give the forms their language needs (one, few, many, other).
 */
const EN = {
  'Compass: N': 'N',
  'Compass: E': 'E',
  'Compass: S': 'S',
  'Compass: W': 'W',
  'You and {n} players': { one: 'You and {n} player', other: 'You and {n} players' },
  '{owner} and {n} others': { one: '{owner} and {n} other', other: '{owner} and {n} others' },
  '{owner}, you and {n} others': { one: '{owner}, you and {n} other', other: '{owner}, you and {n} others' },
  '{n} blocks': { one: '{n} block', other: '{n} blocks' },
  '{n} shulkers': { one: '{n} shulker', other: '{n} shulkers' },
  '{n} stacks': { one: '{n} stack', other: '{n} stacks' },
  '{n} materials': { one: '{n} material', other: '{n} materials' },
  '{n} problems': { one: '{n} problem', other: '{n} problems' },
  '{n} changes': { one: '{n} change', other: '{n} changes' },
  '{n} shares at this spot': { one: '{n} share at this spot', other: '{n} shares at this spot' },
  '{n} share requests': { one: '{n} share request', other: '{n} share requests' },
  'Filter {n} materials': { one: 'Filter {n} material', other: 'Filter {n} materials' },
  'Filter {n} files': { one: 'Filter {n} file', other: 'Filter {n} files' },
  'Search {n} settings': { one: 'Search {n} setting', other: 'Search {n} settings' },
  '{n} views are hidden from the sidebar, across your servers.': {
    one: '{n} view is hidden from the sidebar, across your servers.',
    other: '{n} views are hidden from the sidebar, across your servers.',
  },
  'The {n} numbered notes pinned to blocks.': {
    one: 'The {n} numbered note pinned to a block.',
    other: 'The {n} numbered notes pinned to blocks.',
  },
  '{n} effects unavailable': { one: '{n} effect unavailable', other: '{n} effects unavailable' },
  '{n} mobs around the farm': { one: '{n} mob around the farm', other: '{n} mobs around the farm' },
  '{n} furnaces, {pct}% of their top speed of {top} an hour.': {
    one: '{n} furnace, {pct}% of its top speed of {top} an hour.',
    other: '{n} furnaces, {pct}% of their top speed of {top} an hour.',
  },
  "{n} chunks weren't loaded on the server, so they show empty. Go near them in game and recapture.": {
    one: "{n} chunk wasn't loaded on the server, so it shows empty. Go near it in game and recapture.",
    other: "{n} chunks weren't loaded on the server, so they show empty. Go near them in game and recapture.",
  },
};

export const { fmt, t, translateDom } = translator(lang, dict, EN);
