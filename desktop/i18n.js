// The app's own text, in the viewer's format (translate.js): locales/<code>.js maps the English text. The main process
// and the bundled pages both import this. Packaged builds carry translate.js as a resource at the same relative path
// (extraResources in package.json), so this import works from source and from the app.
import { choose, translator } from '../src/client/resources/web/translate.js';

export { choose };

/** English text that changes with a count. */
const EN = {
  'Missing {mods}. “{action}” downloads them from Modrinth.': {
    one: 'Missing {mods}. “{action}” downloads it from Modrinth.',
    other: 'Missing {mods}. “{action}” downloads them from Modrinth.',
  },
  'Litescape {version} works with {ready} of the {n} instances found.': {
    one: 'Litescape {version} works with {ready} of the {n} instance found.',
    other: 'Litescape {version} works with {ready} of the {n} instances found.',
  },
};

/** The language in use, and its t() and translateDom(). English until use() picks another. */
export let lang = 'en';
export let { t, translateDom } = translator('en', {}, EN);

/** Switches to `code`, one of LANGS. Importers see the new t(), since exports are live bindings. */
export async function use(code) {
  let dict = {};
  if (code !== 'en')
    try {
      dict = (await import(`./locales/${code}.js`)).default;
    } catch (e) {
      console.warn(`No ${code} translation, using English`, e);
    }
  lang = code;
  ({ t, translateDom } = translator(code, dict, EN));
}
