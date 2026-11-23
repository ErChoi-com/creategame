import { Game } from '../src/game/index.ts';

const g = Game.create({
  seed: 42,
  name: 'Tom Holland',
  background: 'custom',
  custom: {
    age: 19,
    training: 2,
    talent: 3,
    fame: 1,
    money: 1,
    connections: 3,
    lane: ['action', 'hero'],
  },
  ambition: 'franchise',
  size: 'medium',
});

console.log('--- Initial advance ---');
const adv = g.advance();
console.log('ADVANCE RESULT:', JSON.stringify(adv, null, 2));
console.log('INBOX NOW:', JSON.stringify(g.inbox(), null, 2));
console.log('STATUS NOW:', JSON.stringify(g.status(), null, 2));
