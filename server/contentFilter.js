// Keeps obscene words out of what people publish (App Store guideline 1.2):
// names, meeting spots, venue and event texts. Matches whole words by their
// root, so ordinary words that merely contain the same letters
// (рахує, найбільша, сучасний, підорвати, педикюр) pass.
const ROOTS = [
  '(?:на|по|за|ні|від|от|о|а)?ху[йїєяеё]\\p{L}*', '\\p{L}{0,5}пізд\\p{L}*', '\\p{L}{0,5}пизд\\p{L}*',
  '(?:за|на|по|ви|вы|у|від|от|об|про|роз|раз|до|з|с)?[єїе]б(?:а|у|и|і|л|н|ё)(?:т|л|н|ш|ч|к|в)\\p{L}*', 'йоб(?:а|н|т)\\p{L}*', '(?:довбо|долбо)[йєїёе]\\p{L}*',
  'бля', 'бля[дт]\\p{L}*', 'сук[аиіо]', 'суч(?:к|ар)\\p{L}*', 'курв\\p{L}*', 'шлюх\\p{L}*', 'мудак\\p{L}*', 'г[ао]ндон\\p{L}*',
  'п[іи]д[оа]р(?:и|ы|ів|ов|а|у|к[аи]|[аі]с\\p{L}*)?', 'педик(?:и|ів|а|ов|у)?', 'жид(?:и|ів|ы|ов)?',
  '(?:mother)?fuck\\p{L}*', '(?:bull)?shit(?:s|ty)?', 'bitch\\p{L}*', 'cunts?', 'whores?', 'faggots?', 'nigg(?:er|a)s?', 'porno?',
]
const BAD = new RegExp(`(?<!\\p{L})(?:${ROOTS.join('|')})(?!\\p{L})`, 'iu')

const hasBadWords = (...texts) => texts.some(text => typeof text === 'string' && BAD.test(text.normalize('NFC').replace(/[\u00ad\u200b-\u200f]/g, '')))
const BAD_WORDS_MESSAGE = 'Приберіть, будь ласка, образливі слова.'

module.exports = { hasBadWords, BAD_WORDS_MESSAGE }
