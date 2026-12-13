/**
 * The narrator's small local server, for the web client's Narrative mode: `npm run serve` here, then `npm run dev`
 * (or `npm run preview`) in web/, which forwards /api/narrate to it. It listens on this machine only
 * (127.0.0.1), and reads the API key from its own environment, so the key never reaches the browser.
 */
import { createServer } from 'node:http';
import { handleNarrate } from './server.ts';

const port = Number(process.env.NARRATOR_PORT ?? 8787);
createServer((req, res) => {
  if ((req.url ?? '').split('?')[0] === '/api/narrate') { void handleNarrate(req, res); return; }
  res.statusCode = 404;
  res.end();
}).listen(port, '127.0.0.1', () => {
  console.log(`Narrator listening on http://127.0.0.1:${port}/api/narrate`);
  if (!process.env.ANTHROPIC_API_KEY) console.log('No ANTHROPIC_API_KEY in this environment: using `ant auth login` credentials if there are any.');
});
