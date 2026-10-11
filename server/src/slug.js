// @ts-check
/* Короткое латинское имя салона для ссылки записи: t.me/<бот>?start=<slug>.
   Транслитерация русских и таджикских букв, остальное — дефисы. */

const MAP = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k',
  л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts',
  ч: 'ch', ш: 'sh', щ: 'shch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
  ӣ: 'i', ӯ: 'u', қ: 'q', ҳ: 'h', ҷ: 'j', ғ: 'gh',
};

export function slugify(name) {
  const s = String(name || '').toLowerCase()
    .split('').map((c) => (c in MAP ? MAP[c] : c)).join('')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');
  return s.length >= 3 ? s : (s ? `${s}-salon` : 'salon');
}

/** Допустимое имя: 3–40 символов, латиница, цифры и дефис, не с дефиса. */
export const isSlug = (s) => /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/.test(String(s || ''));
