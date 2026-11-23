import fs from 'node:fs';
import path from 'node:path';
import { Game } from '../src/game/index.ts';
import { GENRES, TYPES } from '../src/actor/persona.ts';
import { AMBITIONS, KINDS } from '../src/actor/ambition.ts';

const raw = fs.readFileSync('c:/Users/warfr/callbackgame/save_tom_holland.json', 'utf-8');
const save = JSON.parse(raw);
const g = Game.load(save);
const id = (save.snapshot.player as any).id;
const p = (g as any).w.people;

console.log('--- BASIC STATS ---');
console.log('ID:', id);
console.log('Craft:', p.get('craft', id));
console.log('Gift:', p.get('gift', id));
console.log('Drive:', p.get('drive', id));

console.log('\n--- STANDING METERS (0-100) ---');
console.log('Heat:', p.get('heat', id));
console.log('Prestige:', p.get('prestige', id));
console.log('Affection:', p.get('affection', id));
console.log('Notoriety:', p.get('notoriety', id));
console.log('Recognition:', p.get('recognition', id));

console.log('\n--- FINANCES ---');
console.log('Cash:', p.get('cash', id), '($M)');
console.log('Lifestyle Floor:', p.get('floor', id), '($M/year)');

console.log('\n--- AMBITION WEIGHTS (Sum to 1.0) ---');
AMBITIONS.forEach((a, i) => {
  console.log(`  ${a}:`, p.get(`w${i}`, id).toFixed(3));
});

console.log('\n--- GENRE AFFINITIES ---');
GENRES.forEach((gName, i) => {
  console.log(`  ${gName}:`, p.get(`g${i}`, id).toFixed(1));
});

console.log('\n--- PERSONA TYPE AFFINITIES ---');
TYPES.forEach((tName, i) => {
  console.log(`  ${tName}:`, p.get(`t${i}`, id).toFixed(1));
});

console.log('\n--- FILM KIND AFFINITIES ---');
KINDS.forEach((kName, i) => {
  console.log(`  ${kName}:`, p.get(`k${i}`, id).toFixed(1));
});

console.log('\n--- CAREER RECORD ---');
console.log('Credits:', p.get('credits', id));
console.log('Lead Years:', p.get('leadYears', id));
console.log('Nominations:', p.get('noms', id));
console.log('Wins:', p.get('wins', id));
console.log('Agent ID:', p.get('agent', id));
