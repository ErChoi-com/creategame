import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { handleNarrate } from '../src/server.ts';

// Only the paths that stop before any request to the API: nothing here can spend money.
describe('narrator server', () => {
  let server: Server;
  let url = '';
  beforeAll(async () => {
    server = createServer((req, res) => void handleNarrate(req, res));
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/narrate`;
  });
  afterAll(() => new Promise<void>((r) => server.close(() => r())));

  it('says it is there', async () => {
    const r = await fetch(url);
    expect(await r.json()).toMatchObject({ ok: true });
  });

  it('refuses anything that is not a story brief', async () => {
    const r = await fetch(url, { method: 'POST', body: JSON.stringify({ brief: { format: 'nope' } }) });
    expect(r.status).toBe(400);
    const bad = await fetch(url, { method: 'POST', body: '{not json' });
    expect(bad.status).toBe(400);
  });

  it('refuses a voice it does not have', async () => {
    const r = await fetch(url, { method: 'POST', body: JSON.stringify({ brief: { format: 'callback-story-brief' }, voice: 'purple' }) });
    expect(r.status).toBe(400);
    expect((await r.json()).error).toMatch(/Voices:/);
  });

  it('takes only GET and POST', async () => {
    expect((await fetch(url, { method: 'DELETE' })).status).toBe(405);
  });
});
