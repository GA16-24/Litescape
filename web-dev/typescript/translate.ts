// The translation format the viewer (i18n.js) and the desktop app (desktop/i18n.js) share. The English text is the key,
// a locale maps it to a translation, and anything a locale leaves out shows in English. No side effects, so the desktop
// app's main process can import it too.

/** Each language by its own name, so people can find theirs whatever the page is in. */
export const LANGS = {
  en: 'English',
  de: 'Deutsch',
  es: 'Español',
  fr: 'Français',
  ja: '日本語',
  ko: '한국어',
  'pt-BR': 'Português (Brasil)',
  ru: 'Русский',
  'zh-CN': '简体中文',
  'zh-TW': '繁體中文',
};

type Language = keyof typeof LANGS;
type Forms = Partial<Record<Intl.LDMLPluralRule, string>> & { other: string };
type Dictionary = Readonly<Record<string, string | Forms | undefined>>;
type Variables = Readonly<Record<string, string | number | undefined>>;
type UndefinedFields<V> = { [F in keyof V]: V[F] extends undefined ? F : never }[keyof V] & string;
type PluralRule = { select(n?: string | number): Intl.LDMLPluralRule };

/** Minecraft's codes for them, for its names of things and shader packs' lang files. */
export const MC_LOCALE: Record<Language, string> = {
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

/** A browser language tag ("fr-CA", "zh-Hant-HK") to the closest language we have, or null. */
export function match(tag: string): Language | null {
  if (Object.hasOwn(LANGS, tag)) return tag as Language;
  const [base] = tag.split('-');
  if (base === 'zh') return /-(TW|HK|MO|Hant)\b/i.test(tag) ? 'zh-TW' : 'zh-CN';
  if (base === 'pt') return 'pt-BR';
  return Object.hasOwn(LANGS, base) ? (base as Language) : null;
}

/** The saved language if it's one we have, else the first of the system's `tags` we have, else English. */
export function choose(saved: unknown, tags: Iterable<unknown>): Language {
  // Saved values come from storage or another process, so not `in`: "constructor" would pass it.
  if (typeof saved === 'string' && Object.hasOwn(LANGS, saved)) return saved as Language;
  for (const tag of tags) {
    const l = typeof tag === 'string' && match(tag);
    if (l) return l;
  }
  return 'en';
}

/**
 * t() and translateDom() for `lang`, from its locale's `dict` and `en`, the English forms of text that changes with a
 * count. Locales give the forms their language needs (one, few, many, other).
 */
export function translator(lang: Language, dict: Dictionary, en: Dictionary) {
  const fmt = new Intl.NumberFormat(lang);
  const rules: Record<string, PluralRule> = { [lang]: new Intl.PluralRules(lang), en: new Intl.PluralRules('en') };

  function t<Key extends string, V extends Variables>(
    key: Exclude<Key, `${string}{${UndefinedFields<V>}}${string}`>,
    vars?: V,
  ): string;
  /**
   * The translation of `key`, with {name} placeholders filled from `vars`. Numbers are formatted for the language,
   * and `vars.n` picks the plural form. Values go in as given, so escape anything that ends up in HTML.
   */
  function t(key: string, vars: Variables = {}): string {
    let s = dict[key];
    let rule = rules[lang];
    if (s == null || s === '') {
      s = en[key] ?? key;
      rule = rules.en;
    }
    if (typeof s === 'object') s = s[rule.select(vars.n)] ?? s.other;
    return s.replace(/\{(\w+)\}/g, (m, k: string) =>
      k in vars ? (typeof vars[k] === 'number' ? fmt.format(vars[k]) : (vars[k] as string)) : m,
    );
  }

  /** Translates the page's static text and labels, which the HTML has in English. */
  function translateDom(root: Element = document.body): void {
    document.documentElement.lang = lang;
    if (lang === 'en') return;
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT) as { nextNode(): { nodeValue: string } | null };
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const s = n.nodeValue.trim();
      if (s && dict[s]) n.nodeValue = n.nodeValue.replace(s, t(s));
    }
    for (const el of root.querySelectorAll('[placeholder], [aria-label], [data-tip], [title]'))
      for (const a of ['placeholder', 'aria-label', 'data-tip', 'title']) {
        const v = el.getAttribute(a);
        if (v && dict[v]) el.setAttribute(a, t(v));
      }
  }

  return { fmt, t, translateDom };
}
