import { strict as sprawdz } from 'node:assert';
import { mkdtempSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test as testuj } from 'node:test';
import { fileURLToPath } from 'node:url';
import { otworzBaze, wersjaSchematu } from './baza.ts';
import { sprawdzKryteria, wczytajKryteria } from './kryteria.ts';
import { utworzSerwer } from './serwer.ts';

testuj('baza migruje się raz i przetrwa ponowne otwarcie', () => {
  const katalog = mkdtempSync(join(tmpdir(), 'copilot-'));
  const plik = join(katalog, 'proba.db');
  const pierwsza = otworzBaze(plik);
  pierwsza.prepare('INSERT INTO ustawienia VALUES (?, ?)').run('język', 'zażółć');
  pierwsza.close();
  const druga = otworzBaze(plik);
  sprawdz.equal(druga.prepare('SELECT wartosc FROM ustawienia').get()?.wartosc, 'zażółć');
  druga.close();
  rmSync(katalog, { recursive: true });
});

testuj('przykładowe kryteria są poprawne, a błędne odrzucane', () => {
  const zestaw = wczytajKryteria(fileURLToPath(new URL('../dane', import.meta.url)));
  sprawdz.ok(zestaw.kryteria.length > 0);
  sprawdz.throws(() => sprawdzKryteria([]));
  const poprawne = { id: 'a', poziom: 'PODSTAWOWA', nazwa: 'n', pytanie: 'p', wspiera: 'wow' };
  sprawdz.throws(() => sprawdzKryteria([poprawne, poprawne]));
  sprawdz.throws(() => sprawdzKryteria([{ ...poprawne, wspiera: 'inne' }]));
});

testuj('serwer odpowiada lokalnie i odrzuca obcy nagłówek Host', async () => {
  const serwer = utworzSerwer({ kryteria: () => ({ zrodlo: 'PRZYKLAD', kryteria: [] }), wersjaSchematu, katalogWeb: 'dist' });
  await new Promise<void>((gotowe) => serwer.listen(0, '127.0.0.1', gotowe));
  const { port } = serwer.address() as { port: number };
  const kod = (path: string, host = `127.0.0.1:${port}`, method = 'GET') => new Promise<number>((rozwiaz, odrzuc) => {
    request({ host: '127.0.0.1', port, path, method, headers: { host } }, (o) => { o.resume(); rozwiaz(o.statusCode ?? 0); }).on('error', odrzuc).end();
  });
  sprawdz.equal(await kod('/api/stan'), 200);
  sprawdz.equal(await kod('/api/stan', 'zly.example'), 403);
  sprawdz.equal(await kod('/api/stan', undefined, 'POST'), 405);
  sprawdz.equal(await kod('/..%2f..%2fpackage.json'), 404);
  serwer.close();
});
