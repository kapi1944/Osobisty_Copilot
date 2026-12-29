import { strict as sprawdz } from 'node:assert';
import { mkdtempSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test as testuj } from 'node:test';
import { fileURLToPath } from 'node:url';
import { otworzBaze } from './baza.ts';
import { sprawdzKryteria, wczytajKryteria } from './kryteria.ts';
import { dodaj, doCsv, kanonizuj, lista, przywroc, sprawdzDane } from './produkty.ts';
import { utworzSerwer } from './serwer.ts';

function tymczasowaBaza() {
  const katalog = mkdtempSync(join(tmpdir(), 'copilot-'));
  return { katalog, plik: join(katalog, 'proba.db'), sprzataj: () => rmSync(katalog, { recursive: true }) };
}

testuj('50 produktów z polskimi znakami przetrwa restart i kopię', () => {
  const { plik, sprzataj } = tymczasowaBaza();
  const pierwsza = otworzBaze(plik);
  for (let i = 0; i < 50; i += 1) dodaj(pierwsza, sprawdzDane({ adres: `https://example.com/p/${i}`, tytul: `Zażółć gęślą ${i}` }));
  pierwsza.close();
  const druga = otworzBaze(plik);
  const przed = lista(druga);
  sprawdz.equal(przed.length, 50);
  sprawdz.equal(przed[0]!.cena, null, 'brak ceny to nie zero');

  const pusta = otworzBaze(':memory:');
  const kopia = JSON.parse(JSON.stringify({ wersja: 1, produkty: przed }));
  sprawdz.deepEqual(przywroc(pusta, kopia), { dodane: 50, pominiete: 0 });
  sprawdz.deepEqual(lista(pusta), przed);
  sprawdz.deepEqual(przywroc(pusta, kopia), { dodane: 0, pominiete: 50 });
  sprawdz.throws(() => przywroc(pusta, { wersja: 1, produkty: [{ id: 'x', adres: 'javascript:alert(1)' }] }));
  sprawdz.equal(lista(pusta).length, 50);
  druga.close();
  pusta.close();
  sprzataj();
});

testuj('adres kanoniczny łączy warianty, nie gubiąc istotnych parametrów', () => {
  sprawdz.equal(kanonizuj('https://pl.aliexpress.com/item/100500.html?spm=a2g0o&x=1'), kanonizuj('https://www.aliexpress.us/item/100500.html'));
  sprawdz.equal(kanonizuj('https://sklep.example/p?wariant=2&utm_source=x'), 'https://sklep.example/p?wariant=2');
  sprawdz.notEqual(kanonizuj('https://sklep.example/p?wariant=2'), kanonizuj('https://sklep.example/p?wariant=3'));
});

testuj('CSV ma BOM, przecinek dziesiętny i nie uruchamia formuł', () => {
  const baza = otworzBaze(':memory:');
  dodaj(baza, sprawdzDane({ adres: 'https://example.com/a', tytul: '=HYPERLINK("x")', cena: '12,50' }));
  const csv = doCsv(lista(baza));
  sprawdz.ok(csv.startsWith('\uFEFFid;adres;'));
  sprawdz.ok(csv.includes(`"'=HYPERLINK(""x"")"`));
  sprawdz.ok(csv.includes(';12,5;'));
  baza.close();
});

testuj('przykładowe kryteria są poprawne, a błędne odrzucane', () => {
  const zestaw = wczytajKryteria(fileURLToPath(new URL('../dane', import.meta.url)));
  sprawdz.ok(zestaw.kryteria.length > 0);
  sprawdz.throws(() => sprawdzKryteria([]));
  const poprawne = { id: 'a', poziom: 'PODSTAWOWA', nazwa: 'n', pytanie: 'p', wspiera: 'wow' };
  sprawdz.throws(() => sprawdzKryteria([poprawne, poprawne]));
  sprawdz.throws(() => sprawdzKryteria([{ ...poprawne, wspiera: 'inne' }]));
});

testuj('serwer: zapis, duplikat i blokada obcych żądań', async () => {
  const baza = otworzBaze(':memory:');
  const serwer = utworzSerwer({ baza, kryteria: () => ({ zrodlo: 'PRZYKLAD', kryteria: [] }), katalogWeb: 'dist' });
  await new Promise<void>((gotowe) => serwer.listen(0, '127.0.0.1', gotowe));
  const { port } = serwer.address() as { port: number };
  const kod = (path: string, method = 'GET', tresc?: unknown, naglowki: Record<string, string> = {}) => new Promise<number>((rozwiaz, odrzuc) => {
    const zadanie = request(
      { host: '127.0.0.1', port, path, method, headers: { host: `127.0.0.1:${port}`, ...(tresc ? { 'content-type': 'application/json' } : {}), ...naglowki } },
      (o) => { o.resume(); rozwiaz(o.statusCode ?? 0); },
    );
    zadanie.on('error', odrzuc).end(tresc ? JSON.stringify(tresc) : undefined);
  });
  const produkt = { adres: 'https://example.com/a', tytul: 'Próbny' };
  sprawdz.equal(await kod('/api/stan', 'GET', undefined, { host: 'zly.example' }), 403);
  sprawdz.equal(await kod('/api/produkty', 'POST', produkt, { origin: 'https://zly.example' }), 403);
  sprawdz.equal(await kod('/api/produkty', 'POST', produkt, { 'content-type': 'text/plain' }), 415);
  sprawdz.equal(await kod('/api/produkty', 'POST', produkt), 201);
  sprawdz.equal(await kod('/api/produkty', 'POST', produkt), 409);
  sprawdz.equal(await kod('/api/produkty', 'POST', { ...produkt, pozwolDuplikat: true }), 201);
  sprawdz.equal(await kod('/api/produkty', 'POST', { adres: 'nie-adres' }), 400);
  const id = lista(baza)[0]!.id;
  sprawdz.equal(await kod(`/api/produkty/${id}`, 'PUT', { ...produkt, pozwolDuplikat: true, cena: 5 }), 200);
  sprawdz.equal(await kod(`/api/produkty/${id}`, 'DELETE', undefined, { 'content-type': 'application/json' }), 200);
  sprawdz.equal(lista(baza).length, 1);
  sprawdz.equal(await kod('/..%2f..%2fpackage.json'), 404);
  serwer.close();
  baza.close();
});
