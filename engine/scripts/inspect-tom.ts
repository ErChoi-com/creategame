import fs from 'node:fs';
import { Game } from '../src/game/index.ts';

const raw = fs.readFileSync(process.argv[2] ?? new URL('../../save_tom_holland.json', import.meta.url), 'utf-8');
const save = JSON.parse(raw);
const g = Game.load(save);
const info = g.debugger.inspect('player') as any;

console.log('--- BASIC STATS ---');
console.log('ID:', info.id);
console.log('Name:', info.name);
console.log('Craft:', info.craft.craft);
console.log('Gift:', info.craft.gift);
console.log('Drive:', info.craft.drive);

console.log('\n--- STANDING METERS (0-100) ---');
console.log('Heat:', info.standing.heat);
console.log('Prestige:', info.standing.prestige);
console.log('Affection:', info.standing.affection);
console.log('Notoriety:', info.standing.notoriety);
console.log('Recognition:', info.standing.recognition);
console.log('Overall Score:', info.standing.score);

console.log('\n--- FINANCES ---');
console.log('Cash:', info.finances.cashMillions, '($M)');
console.log('Lifestyle Floor:', info.finances.spendingFloorThousands, '($K/year)');

console.log('\n--- AMBITION WEIGHTS (Sum to 1.0) ---');
for (const [ambition, weight] of Object.entries(info.ambitions)) {
  console.log(`  ${ambition}:`, (weight as number).toFixed(3));
}

console.log('\n--- GENRE AFFINITIES ---');
for (const [genre, affinity] of Object.entries(info.genreAffinities)) {
  console.log(`  ${genre}:`, (affinity as number).toFixed(1));
}

console.log('\n--- PERSONA TYPE AFFINITIES ---');
for (const [type, affinity] of Object.entries(info.personaTypeAffinities)) {
  console.log(`  ${type}:`, (affinity as number).toFixed(1));
}

console.log('\n--- FILM KIND AFFINITIES ---');
for (const [kind, affinity] of Object.entries(info.filmKindAffinities)) {
  console.log(`  ${kind}:`, (affinity as number).toFixed(1));
}

console.log('\n--- CAREER RECORD ---');
console.log('Credits:', info.career.credits);
console.log('Lead Years:', info.career.leadYears);
console.log('Nominations:', info.career.nominations);
console.log('Wins:', info.career.wins);
console.log('Agent:', info.representation.agentName ?? 'None');
