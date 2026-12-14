import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { agentTokens, connectedEnding, wakeConfig, wakeMatches } from './pronunciation.mjs';

const dictionary = readFileSync('node_modules/dsh-orb-kws/kws/en.phone', 'utf8');
const tokens = new Set(
  readFileSync('node_modules/dsh-orb-kws/kws/tokens.txt', 'utf8')
    .split('\n')
    .map((line) => line.split(' ')[0])
);

it('uses the complete agent name, with the same pronunciation across case and punctuation', () => {
  expect(agentTokens('Atlas', dictionary)).toEqual(['HH', 'EY1', 'AE1', 'T', 'L', 'AH0', 'S']);
  expect(agentTokens('  Main-Agent!', dictionary)).toEqual(agentTokens('MAIN AGENT', dictionary));
  expect(agentTokens('Main Agent', dictionary)).not.toEqual(agentTokens('Main', dictionary));
  expect(() => agentTokens('  !!!! ', dictionary)).toThrow();
});

it('accepts hey and heh with both final vowels for Jarvis', () => {
  expect(wakeMatches('JARVIS', dictionary).map(({ tokens }) => tokens.join(' '))).toEqual([
    'HH EY1 JH AA1 R V AH0 S',
    'HH EY1 JH AA1 R V IH0 S',
    'HH EH1 JH AA1 R V AH0 S',
    'HH EH1 JH AA1 R V IH0 S',
  ]);
});

it.each(['Jarvis Two', 'Atlas', 'Nóva'])('keeps the entire name for both greetings with %s', (name) => {
  const phrase = agentTokens(name, dictionary);
  const matches = wakeMatches(name, dictionary);
  expect(matches.map(({ tokens }) => tokens)).toEqual(expect.arrayContaining([phrase, ['HH', 'EH1', ...phrase.slice(2)]]));
  expect(matches.every(match => match.tokens.length === phrase.length)).toBe(true);
});

it('uses both readings of a dotted name and deduplicates the optional local spelling', () => {
  const matches = wakeMatches('J.A.R.V.I.S.', dictionary, 'Jarvis');
  const keys = matches.map(match => match.tokens.join(' '));
  expect(new Set(keys).size).toBe(keys.length);
  expect(keys).toContain(agentTokens('Jarvis', dictionary).join(' '));
  expect(keys).toContain(agentTokens('J.A.R.V.I.S.', dictionary).join(' '));
  const alternate = wakeMatches('Nova', dictionary, 'No vah');
  expect(alternate.map(match => match.tokens)).toContainEqual(agentTokens('No vah', dictionary));
  expect(alternate.map(match => match.tokens)).toContainEqual(agentTokens('Nova', dictionary));
  expect(wakeMatches('Nova', dictionary, '!!!')).toEqual(wakeMatches('Nova', dictionary));
});

it('keeps a narrower search for short, easily confused names', () => {
  expect(wakeConfig('Kai', dictionary).maxActivePaths).toBeLessThan(wakeConfig('Athena', dictionary).maxActivePaths);
  expect(wakeMatches('Orion', dictionary).some(match => match.tokens[2] === 'AA1')).toBe(true);
});

it('reads a mixed-case name as separate words while preserving the full phrase', () => {
  const matches = wakeMatches('NovaPrime', dictionary).map(match => match.tokens);
  expect(matches).toContainEqual(agentTokens('Nova Prime', dictionary));
  expect(matches).toContainEqual(agentTokens('NovaPrime', dictionary));
  expect(matches).not.toContainEqual(agentTokens('Nova', dictionary));
});

it('allows a pause after the greeting but rejects an isolated final sound', () => {
  expect(connectedEnding({ timestamps: [0, 0.1, 0.9, 1, 1.08] })).toBe(true);
  expect(connectedEnding({ timestamps: [0, 0.1, 0.2, 0.3, 0.94] })).toBe(false);
});

it.each(['Friday', 'Nóva', 'Zivo', 'R2-D2', 'Aarzavi', '明月'])(
  'generates valid local model tokens for %s',
  (name) => {
    const phrase = agentTokens(name, dictionary);
    expect(phrase.length).toBeGreaterThan(2);
    for (const token of phrase) expect(tokens.has(token)).toBe(true);
  }
);
