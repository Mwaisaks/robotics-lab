/**
 * All user-visible strings, English + Kiswahili. Add every new string here and
 * read it with t('key'). Kiswahili lines need a native speaker's review.
 */
export type Lang = 'en' | 'sw';

export const STRINGS = {
  en: {
    'start.title': 'Robotics Lab',
    'start.subtitle': 'Practise robotics with your hands',
    'start.browser': 'PLAY IN BROWSER',
    'start.vr': 'ENTER VR',
    'robo.name': 'Robo',
    'robo.close': 'Close hint',
    'join.title': 'Join your class',
    'join.class': 'Class code',
    'join.nickname': 'Nickname',
    'join.privacy': 'Nickname only. No real names.',
    'join.start': 'START',
    'join.guest': 'Play as guest',
    'join.invalid': 'Check the class code and nickname',
    'join.change': 'Change',
    'join.asGuest': 'Playing as guest',
    'lang.label': 'Language',
    'zoom.in': 'ZOOM IN',
    'zoom.out': 'ZOOM OUT',
    'prog.turn': 'TURN',
    'prog.turnL': 'L',
    'prog.turnR': 'R',
    'prog.turnTip': 'TURN changes direction; FORWARD moves.',
  },
  sw: {
    'start.title': 'Robotics Lab',
    'start.subtitle': 'Jifunze roboti kwa kufanya',
    'start.browser': 'CHEZA KWENYE KIVINJARI',
    'start.vr': 'INGIA VR',
    'robo.name': 'Robo',
    'robo.close': 'Funga dokezo',
    'join.title': 'Jiunge na darasa lako',
    'join.class': 'Msimbo wa darasa',
    'join.nickname': 'Jina la utani',
    'join.privacy': 'Jina la utani tu. Si jina halisi.',
    'join.start': 'ANZA',
    'join.guest': 'Cheza kama mgeni',
    'join.invalid': 'Angalia msimbo wa darasa na jina la utani',
    'join.change': 'Badilisha',
    'join.asGuest': 'Unacheza kama mgeni',
    'lang.label': 'Lugha',
    'zoom.in': 'KUZA',
    'zoom.out': 'PUNGUZA',
    'prog.turn': 'GEUKA',
    // L / R on purpose: KUSHOTO / KULIA don't fit the button, and K / K would be ambiguous.
    'prog.turnL': 'L',
    'prog.turnR': 'R',
    'prog.turnTip': 'GEUKA hubadilisha uelekeo; FORWARD husogeza.',
  },
} as const satisfies Record<Lang, Record<string, string>>;

export type StringKey = keyof (typeof STRINGS)['en'];

/** localStorage key for the chosen language (device setting, no personal data). */
export const LANG_KEY = 'robotics-lab.lang';

/** The bit of Storage we use, so tests can pass a fake. */
export interface LangStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

type LangListener = (lang: Lang) => void;

let lang: Lang = 'en';
let store: LangStore | undefined;
const listeners = new Set<LangListener>();

export function isLang(value: unknown): value is Lang {
  return value === 'en' || value === 'sw';
}

function browserStore(): LangStore | undefined {
  try {
    return typeof window === 'undefined' ? undefined : window.localStorage;
  } catch {
    return undefined; // private mode or blocked storage: the choice just isn't remembered
  }
}

/**
 * Pick the start-up language: ?lang=en|sw in the URL wins (and is remembered),
 * then the saved choice, then English. Call once before any UI is built.
 */
export function initLang(
  search: string = typeof window === 'undefined' ? '' : window.location.search,
  storage: LangStore | undefined = browserStore(),
): Lang {
  store = storage;
  const fromUrl = new URLSearchParams(search).get('lang')?.toLowerCase();
  let saved: string | null = null;
  try {
    saved = storage?.getItem(LANG_KEY) ?? null;
  } catch {
    saved = null;
  }
  if (isLang(fromUrl)) setLang(fromUrl);
  else setLang(isLang(saved) ? saved : 'en');
  return lang;
}

/** Switch language, remember it on this device and tell every listener (UI text, Robo). */
export function setLang(next: Lang): void {
  if (!isLang(next)) return;
  const changed = next !== lang;
  lang = next;
  try {
    store?.setItem(LANG_KEY, next);
  } catch {
    /* storage full or blocked: still switch for this session */
  }
  if (changed) for (const fn of [...listeners]) fn(next);
}

export function toggleLang(): Lang {
  setLang(lang === 'en' ? 'sw' : 'en');
  return lang;
}

export function getLang(): Lang {
  return lang;
}

/** Run `fn` on every language change. Returns an unsubscribe function. */
export function onLangChange(fn: LangListener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function t(key: StringKey): string {
  return STRINGS[lang][key] ?? STRINGS.en[key];
}
