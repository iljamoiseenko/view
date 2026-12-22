// Venue names are written in both alphabets ("JORD", "Сніданішна") and people
// type them either way, so both sides are brought to one rough Latin spelling.
const LATIN = {
  а: 'a', б: 'b', в: 'v', г: 'h', ґ: 'g', д: 'd', е: 'e', є: 'ie', ё: 'io', ж: 'zh', з: 'z', и: 'i', і: 'i', ї: 'i', й: 'i',
  к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh',
  щ: 'sh', ь: '', ъ: '', ы: 'i', э: 'e', ю: 'iu', я: 'ia',
}
export const plain = text => String(text || '').toLowerCase()
  .replace(/['’ʼ`"«»]/g, '')
  .replace(/дж/g, 'j')
  .replace(/[а-яёєіїґ]/g, ch => LATIN[ch] ?? ch)
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/kh/g, 'h').replace(/ck/g, 'k').replace(/c(?!h)/g, 'k').replace(/w/g, 'v').replace(/[yj]/g, 'i')
  .replace(/[^\p{L}\p{N}]+/gu, ' ')
  .replace(/(\p{L})\1+/gu, '$1')
  .trim()

// Places matching every word of the query, the best matches by name first.
// typeLabel(place) → "Ресторан", so that searching by kind works too.
export function searchPlaces(places, query, typeLabel) {
  const q = plain(query)
  if (!q) return places
  const words = q.split(' ')
  return places
    .map(place => {
      const name = plain(place.name)
      const all = `${name} ${plain(place.cuisine)} ${plain(place.address)} ${plain(typeLabel(place))}`
      if (!words.every(word => all.includes(word))) return null
      return { place, rank: name.startsWith(q) ? 0 : ` ${name}`.includes(` ${q}`) ? 1 : name.includes(q) ? 2 : 3 }
    })
    .filter(Boolean)
    .sort((a, b) => a.rank - b.rank)
    .map(found => found.place)
}
