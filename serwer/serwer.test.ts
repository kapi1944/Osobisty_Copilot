import { strict as sprawdz } from 'node:assert';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test as testuj } from 'node:test';
import { fileURLToPath } from 'node:url';
import { otworzBaze } from './baza.ts';
import { sprawdzKryteria, wczytajKryteria } from './kryteria.ts';
import { cenaMinimalna, pustaOcena, wynik } from './ocena.ts';
import { dodaj, doCsv, kanonizuj, lista, listaRaportow, ocen, oznaczWyslany, przygotujRaport, przywroc, sprawdzDane, sprawdzOcene, zmien } from './produkty.ts';
import { jakoCsv, jakoTxt, numerAliexpress } from './raport.ts';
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

testuj('wynik i cena minimalna nie zgadują brakujących danych', () => {
  const pelne = { wow: 5, problem: 5, nowosc: 5, demonstracja: 5, konkurencja: 5, ryzyko: 5 };
  sprawdz.equal(wynik(pelne), 100);
  sprawdz.equal(wynik({ ...pelne, wow: 0 }), 75);
  sprawdz.equal(wynik({ wow: 5 }), null);
  const ceny = { cena: 10, walutaCeny: 'PLN', wysylka: 5, walutaWysylki: 'PLN', ocena: pustaOcena() };
  sprawdz.equal(cenaMinimalna(ceny), 50);
  sprawdz.equal(cenaMinimalna({ ...ceny, wysylka: null }), null);
  sprawdz.equal(cenaMinimalna({ ...ceny, walutaCeny: 'USD' }), null);
  sprawdz.equal(cenaMinimalna({ ...ceny, walutaCeny: 'USD', ocena: { ...pustaOcena(), kosztPln: 40 } }), 75);
  sprawdz.throws(() => sprawdzOcene({ punkty: { wow: 6 } }));
  sprawdz.throws(() => sprawdzOcene({ lista: { k01: 'MOŻE' } }));
});

testuj('TOP 10 jest ręczne, ograniczone, a edycja produktu nie kasuje oceny', () => {
  const baza = otworzBaze(':memory:');
  const dane = (i: number) => sprawdzDane({ adres: `https://example.com/t/${i}` });
  for (let i = 0; i < 11; i += 1) dodaj(baza, dane(i));
  sprawdz.equal(lista(baza).filter((p) => p.ocena.top10).length, 0);
  const wybor = { ...pustaOcena(), top10: true, lista: { k01: 'TAK' as const } };
  const ids = lista(baza).map((p) => p.id);
  for (const id of ids.slice(0, 10)) ocen(baza, id, wybor);
  sprawdz.throws(() => ocen(baza, ids[10]!, wybor), /pełne/);
  zmien(baza, ids[0]!, dane(100));
  sprawdz.equal(lista(baza).find((p) => p.id === ids[0])!.ocena.lista.k01, 'TAK');
  const pusta = otworzBaze(':memory:');
  przywroc(pusta, { wersja: 1, produkty: lista(baza) });
  sprawdz.deepEqual(lista(pusta), lista(baza));
  baza.close();
  pusta.close();
});

testuj('paczka dla mentora wymaga 10 różnych linków AliExpress', () => {
  const baza = otworzBaze(':memory:');
  for (let i = 0; i < 9; i += 1) dodaj(baza, sprawdzDane({ adres: `https://pl.aliexpress.com/item/${100 + i}.html?spm=x`, tytul: `Rzecz ${i}` }));
  const inny = dodaj(baza, sprawdzDane({ adres: 'https://allegro.example/oferta/1', tytul: 'Z innego portalu' }));
  for (const p of lista(baza)) ocen(baza, p.id, { ...pustaOcena(), top10: true });
  sprawdz.throws(() => przygotujRaport(baza), /Brak pełnego linku/);
  ocen(baza, inny.id, { ...pustaOcena(), top10: true, linkAliexpress: 'https://www.aliexpress.com/item/100.html' });
  sprawdz.throws(() => przygotujRaport(baza), /Powtórzony/);
  ocen(baza, inny.id, { ...pustaOcena(), top10: true, linkAliexpress: 'https://www.aliexpress.com/item/999.html' });
  const raport = przygotujRaport(baza);
  sprawdz.equal(raport.pozycje.length, 10);
  sprawdz.ok(jakoTxt(raport.pozycje).includes('?spm=x'), 'oryginalny adres bez zmian');
  sprawdz.ok(jakoCsv(raport.pozycje).startsWith('\uFEFFlp;'));
  sprawdz.equal(numerAliexpress('https://a.aliexpress.com/_abc'), null);
  sprawdz.equal(numerAliexpress('https://aliexpress.com.zly.example/item/1.html'), null);
  sprawdz.equal(oznaczWyslany(baza, raport.id), true);
  sprawdz.equal(oznaczWyslany(baza, raport.id), false);
  const pusta = otworzBaze(':memory:');
  przywroc(pusta, { wersja: 1, produkty: lista(baza), raporty: listaRaportow(baza) });
  sprawdz.deepEqual(listaRaportow(pusta), listaRaportow(baza));
  baza.close();
  pusta.close();
});

testuj('migracja starszej bazy zachowuje produkty i robi kopię', () => {
  const { katalog, plik, sprzataj } = tymczasowaBaza();
  const stara = otworzBaze(plik);
  dodaj(stara, sprawdzDane({ adres: 'https://example.com/s', tytul: 'Stary' }));
  stara.exec('DROP TABLE raporty; ALTER TABLE produkty DROP COLUMN ocena; PRAGMA user_version = 2');
  stara.close();
  const nowa = otworzBaze(plik);
  sprawdz.equal(lista(nowa)[0]!.tytul, 'Stary');
  sprawdz.equal(readdirSync(join(katalog, 'kopie')).length, 1);
  nowa.close();
  sprzataj();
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
