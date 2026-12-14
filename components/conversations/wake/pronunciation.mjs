import ascii from 'any-ascii';
import { toARPABET } from 'phonemize';

// The fallback phonemizer marks the syllable onset. Zipformer expects
// stress on the vowel and uses CMU's smaller consonant inventory.
function pronounce(word) {
  let stress = '';
  return toARPABET(word.toLowerCase())
    .split(/\s+/)
    .flatMap((phone) => {
      const [, raw, accent] = /^([A-Z]+)([012]?)$/.exec(phone) ?? [];
      if (!raw) throw new Error('Unknown pronunciation');
      if (accent) stress = accent;
      const token = { AX: 'AH', AXR: 'ER', IX: 'IH', UX: 'UW', DX: 'T', NX: 'N', WH: 'W' }[raw] ?? raw;
      if (['EL', 'EM', 'EN'].includes(token)) return ['AH0', token[1]];
      if (!/^[AEIOU]/.test(token)) return [token];
      const vowel = token + (stress || '0');
      stress = '';
      return [vowel];
    });
}

export function agentTokens(name, dictionary) {
  const digits = ['ZERO', 'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE'];
  const words = ascii(name.normalize('NFKC'))
    .toUpperCase()
    .match(/[A-Z]+(?:'[A-Z]+)*|[0-9]/g);
  if (!words?.length) throw new Error('The agent needs a spoken name');
  const phones = words.flatMap((word) => {
    const key = (digits[word] ?? word) + ' ';
    const start = dictionary.indexOf('\n' + key);
    if (start === -1) return pronounce(word);
    return dictionary
      .slice(start + 1 + key.length, dictionary.indexOf('\n', start + 1))
      .trim()
      .split(/\s+/);
  });
  if (!phones.length) throw new Error('Empty name');
  return ['HH', 'EY1', ...phones];
}

function needsTightMatch(phones) {
  // Short names with few consonants can sound alike (Kai/Guy, Aria/Arya).
  // Keep a tighter search for them, even when an extra spelling is saved.
  if (phones.length < 3) return true;
  if (phones.length > 4) return false;
  const consonants = phones.filter(phone => !/\d$/.test(phone));
  return phones.at(-1) === 'S' || (consonants.length < 2 && phones.at(-1) !== 'OW0');
}

export function wakeMatches(name, dictionary, pronunciation) {
  const primary = agentTokens(name, dictionary).slice(2);
  const tightPrimary = needsTightMatch(primary);
  const alternatives = [primary];
  // Keep the original reading for initials, and also try the word formed
  // by a dotted name. Bound the alternatives instead of permuting syllables.
  if (/^(?:[A-Za-z]\.){2,}[A-Za-z]?$/.test(name.trim())) {
    alternatives.push(agentTokens(name.replaceAll('.', ''), dictionary).slice(2));
  }
  // Camel-case names can be spoken as separate words, e.g. "Nova Prime".
  const spaced = name.replace(/([\p{Ll}\d])(\p{Lu})/gu, '$1 $2');
  if (spaced !== name) alternatives.push(agentTokens(spaced, dictionary).slice(2));
  if (pronunciation && /^[a-z0-9 '-]{1,48}$/i.test(pronunciation) && /[a-z0-9]/i.test(pronunciation)) {
    alternatives.push(agentTokens(pronunciation, dictionary).slice(2));
  }
  const matches = new Map();
  for (const phones of alternatives) {
    const tight = tightPrimary || needsTightMatch(phones);
    const threshold = tight ? 0.25 : 0.235;
    const variants = [phones];
    // Unstressed vowels vary in connected speech. Never delete a syllable
    // or consonant, and always keep the greeting before the full name.
    if (!tight && phones.at(-2) === 'AH0' && phones.at(-1) === 'S') {
      variants.push([...phones.slice(0, -2), 'IH0', 'S']);
    }
    if (phones[0] === 'OW0' && phones[1] === 'R') {
      for (const vowel of ['AA0', 'AA1']) variants.push([vowel, ...phones.slice(1)]);
    }
    if (phones.at(-1) === 'OW0') variants.push([...phones.slice(0, -1), 'OW1']);
    for (const greeting of ['EY1', 'EH1']) {
      const boost = greeting === 'EY1' ? 1.25 : 1.1;
      const longBoost = greeting === 'EY1' ? 1.5 : 1.3;
      const baseScore = tight ? 1 : phones.length >= 6 ? longBoost : boost;
      for (const variant of variants) {
        const tokens = ['HH', greeting, ...variant];
        const key = tokens.join(' ');
        const score = variant !== phones && variant.at(-1) === 'S' ? 0.9 : baseScore;
        if (!matches.has(key)) matches.set(key, { tokens, score, threshold });
      }
    }
  }
  return [...matches.values()];
}

export function wakeConfig(name, dictionary, pronunciation) {
  const matches = wakeMatches(name, dictionary, pronunciation);
  return {
    maxActivePaths: needsTightMatch(matches[0].tokens.slice(2)) ? 4 : 6,
    keywords: [{ label: 'wake', matches }],
  };
}

export function connectedEnding({ timestamps }) {
  // A wider search can append a consonant long after the speaker stopped
  // ("Java" followed by a spurious S). Leave pauses after "Hey" unrestricted.
  return timestamps.length < 4 || timestamps.at(-1) - timestamps.at(-2) <= 0.52;
}
