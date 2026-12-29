import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { cenaMinimalna, limitTop, pustaOcena, wagi, wynik, type NazwaOceny, type Ocena, type TakNie } from './ocena.ts';
import { numerAliexpress, zbudujPaczke, type Raport } from './raport.ts';

export interface DaneProduktu {
  adres: string;
  tytul: string;
  kategoria: string;
  notatki: string;
  /** null = brak danych; nigdy nie zastępujemy go zerem. */
  cena: number | null;
  walutaCeny: string;
  wysylka: number | null;
  walutaWysylki: string;
  dataObserwacji: string;
}

export interface Produkt extends DaneProduktu {
  id: string;
  adresKanoniczny: string;
  utworzono: string;
  zmieniono: string;
  ocena: Ocena;
}

export class BladDanych extends Error {}

const sledzace = /^(utm_.*|spm|scm|pvid|gclid|fbclid|aff_.*|algo_.*|srcsns|sk|gatewayadapt|pdp_npi)$/i;

/** Adres do wykrywania duplikatów. Oryginał jest przechowywany osobno i bez zmian. */
export function kanonizuj(adres: string): string {
  let url: URL;
  try {
    url = new URL(adres);
  } catch {
    throw new BladDanych('Podaj pełny adres produktu (https://…).');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new BladDanych('Adres musi zaczynać się od http:// lub https://.');
  const host = url.hostname.replace(/^www\./, '');
  const pozycja = /^\/(?:item|i)\/(\d+)\.html$/.exec(url.pathname);
  if (pozycja && /(^|\.)aliexpress\.(com|us|ru)$/.test(host)) return `https://aliexpress.com/item/${pozycja[1]}.html`;
  for (const klucz of [...url.searchParams.keys()]) if (sledzace.test(klucz)) url.searchParams.delete(klucz);
  url.searchParams.sort();
  return `https://${host}${url.pathname.replace(/\/+$/, '')}${url.search}`;
}

function tekst(wartosc: unknown, pole: string, limit = 2000): string {
  if (wartosc === undefined || wartosc === null) return '';
  if (typeof wartosc !== 'string' || wartosc.length > limit) throw new BladDanych(`Niepoprawne pole: ${pole}.`);
  return wartosc.trim();
}

function kwota(wartosc: unknown, pole: string): number | null {
  if (wartosc === undefined || wartosc === null || wartosc === '') return null;
  const liczba = typeof wartosc === 'string' ? Number(wartosc.trim().replace(',', '.')) : wartosc;
  if (typeof liczba !== 'number' || !Number.isFinite(liczba) || liczba < 0) throw new BladDanych(`Niepoprawna kwota: ${pole}.`);
  return liczba;
}

function waluta(wartosc: unknown): string {
  const kod = (tekst(wartosc, 'waluta') || 'PLN').toUpperCase();
  if (!/^[A-Z]{3}$/.test(kod)) throw new BladDanych('Waluta to trzyliterowy kod, np. PLN lub USD.');
  return kod;
}

export function sprawdzDane(dane: unknown): DaneProduktu {
  if (typeof dane !== 'object' || dane === null) throw new BladDanych('Brak danych produktu.');
  const d = dane as Record<string, unknown>;
  const adres = tekst(d.adres, 'adres', 4000);
  kanonizuj(adres);
  const dataObserwacji = tekst(d.dataObserwacji, 'data obserwacji');
  if (dataObserwacji && !/^\d{4}-\d{2}-\d{2}$/.test(dataObserwacji)) throw new BladDanych('Data w formacie RRRR-MM-DD.');
  return {
    adres,
    tytul: tekst(d.tytul, 'tytuł'),
    kategoria: tekst(d.kategoria, 'kategoria', 200),
    notatki: tekst(d.notatki, 'notatki', 10000),
    cena: kwota(d.cena, 'cena'),
    walutaCeny: waluta(d.walutaCeny),
    wysylka: kwota(d.wysylka, 'wysyłka'),
    walutaWysylki: waluta(d.walutaWysylki),
    dataObserwacji,
  };
}

export function sprawdzOcene(dane: unknown): Ocena {
  if (typeof dane !== 'object' || dane === null) throw new BladDanych('Brak danych oceny.');
  const d = dane as Partial<Record<keyof Ocena, unknown>>;
  const ocena = pustaOcena();
  for (const [nazwa, punkt] of Object.entries(d.punkty ?? {})) {
    if (!Object.hasOwn(wagi, nazwa) || !Number.isInteger(punkt) || (punkt as number) < 0 || (punkt as number) > 5) throw new BladDanych('Ocena to liczba całkowita od 0 do 5.');
    ocena.punkty[nazwa as NazwaOceny] = punkt as number;
  }
  const odpowiedzi = Object.entries(d.lista ?? {});
  if (odpowiedzi.length > 200) throw new BladDanych('Za długa lista kontrolna.');
  ocena.lista = Object.fromEntries(odpowiedzi.map(([id, o]) => {
    if (!/^[\w-]{1,60}$/.test(id) || (o !== 'TAK' && o !== 'NIE')) throw new BladDanych('Niepoprawna odpowiedź na liście kontrolnej.');
    return [id, o as TakNie];
  }));
  ocena.kosztPln = kwota(d.kosztPln, 'koszt w PLN');
  if (d.wartaCeny !== undefined && d.wartaCeny !== null && d.wartaCeny !== 'TAK' && d.wartaCeny !== 'NIE') throw new BladDanych('Niepoprawna odpowiedź o wartości.');
  ocena.wartaCeny = (d.wartaCeny as TakNie) ?? null;
  ocena.top10 = d.top10 === true;
  ocena.linkAliexpress = tekst(d.linkAliexpress, 'link AliExpress', 4000);
  if (ocena.linkAliexpress && !numerAliexpress(ocena.linkAliexpress)) throw new BladDanych('Podaj pełny link AliExpress (…/item/numer.html).');
  return ocena;
}

function zWiersza(wiersz: object): Produkt {
  const w = wiersz as Produkt & { ocena: string };
  return { ...w, ocena: { ...pustaOcena(), ...JSON.parse(String(w.ocena)) } };
}

/** Powód, dla którego produkt nie może trafić do TOP 10, albo null. */
function przeszkodaTop(baza: DatabaseSync, id: string, adresKanoniczny: string): string | null {
  const wybrane = lista(baza).filter((p) => p.ocena.top10 && p.id !== id);
  if (wybrane.length >= limitTop) return `TOP ${limitTop} jest pełne. Najpierw usuń z niego inny produkt.`;
  if (wybrane.some((p) => p.adresKanoniczny === adresKanoniczny)) return 'W TOP 10 jest już produkt z tym samym adresem.';
  return null;
}

export function ocen(baza: DatabaseSync, id: string, ocena: Ocena): boolean {
  const produkt = lista(baza).find((p) => p.id === id);
  if (!produkt) return false;
  if (ocena.top10) {
    const przeszkoda = przeszkodaTop(baza, id, produkt.adresKanoniczny);
    if (przeszkoda) throw new BladDanych(przeszkoda);
  }
  baza.prepare('UPDATE produkty SET ocena = ?, zmieniono = ? WHERE id = ?').run(JSON.stringify(ocena), new Date().toISOString(), id);
  return true;
}

const kolumny = ['id', 'adres', 'adresKanoniczny', 'tytul', 'kategoria', 'notatki', 'cena', 'walutaCeny', 'wysylka', 'walutaWysylki', 'dataObserwacji', 'utworzono', 'zmieniono'] as const;

export function lista(baza: DatabaseSync): Produkt[] {
  return baza.prepare('SELECT * FROM produkty ORDER BY utworzono DESC, id').all().map(zWiersza);
}

function wstaw(baza: DatabaseSync, produkt: Produkt) {
  baza.prepare(`INSERT INTO produkty (${kolumny.join(', ')}) VALUES (${kolumny.map(() => '?').join(', ')})`)
    .run(...kolumny.map((k) => produkt[k]));
  baza.prepare('UPDATE produkty SET ocena = ? WHERE id = ?').run(JSON.stringify(produkt.ocena), produkt.id);
}

export function znajdzDuplikat(baza: DatabaseSync, adres: string, pomin = ''): Produkt | undefined {
  const wiersz = baza.prepare('SELECT * FROM produkty WHERE adresKanoniczny = ? AND id <> ? LIMIT 1').get(kanonizuj(adres), pomin);
  return wiersz ? zWiersza(wiersz) : undefined;
}

export function dodaj(baza: DatabaseSync, dane: DaneProduktu): Produkt {
  const teraz = new Date().toISOString();
  const produkt = { ...dane, id: randomUUID(), adresKanoniczny: kanonizuj(dane.adres), utworzono: teraz, zmieniono: teraz, ocena: pustaOcena() };
  wstaw(baza, produkt);
  return produkt;
}

export function zmien(baza: DatabaseSync, id: string, dane: DaneProduktu): boolean {
  const pola = { ...dane, adresKanoniczny: kanonizuj(dane.adres), zmieniono: new Date().toISOString() };
  const nazwy = Object.keys(pola) as (keyof typeof pola)[];
  return baza.prepare(`UPDATE produkty SET ${nazwy.map((n) => `${n} = ?`).join(', ')} WHERE id = ?`)
    .run(...nazwy.map((n) => pola[n]), id).changes === 1;
}

export function usun(baza: DatabaseSync, id: string): boolean {
  return baza.prepare('DELETE FROM produkty WHERE id = ?').run(id).changes === 1;
}

export function listaRaportow(baza: DatabaseSync): Raport[] {
  return baza.prepare('SELECT * FROM raporty ORDER BY przygotowano DESC, id').all()
    .map((w) => ({ ...w, pozycje: JSON.parse(String(w.pozycje)) }) as unknown as Raport);
}

function wstawRaport(baza: DatabaseSync, r: Raport) {
  baza.prepare('INSERT INTO raporty (id, przygotowano, wyslano, pozycje) VALUES (?, ?, ?, ?)').run(r.id, r.przygotowano, r.wyslano, JSON.stringify(r.pozycje));
}

/** Zapisuje migawkę paczki, tylko gdy jest kompletna. */
export function przygotujRaport(baza: DatabaseSync): Raport {
  const { pozycje, braki } = zbudujPaczke(lista(baza));
  if (braki.length > 0) throw new BladDanych(braki.join(' '));
  const raport = { id: randomUUID(), przygotowano: new Date().toISOString(), wyslano: null, pozycje };
  wstawRaport(baza, raport);
  return raport;
}

export function oznaczWyslany(baza: DatabaseSync, id: string): boolean {
  return baza.prepare('UPDATE raporty SET wyslano = ? WHERE id = ? AND wyslano IS NULL').run(new Date().toISOString(), id).changes === 1;
}

function sprawdzRaport(dane: unknown): Raport {
  const r = dane as Record<string, unknown> | null;
  const id = tekst(r?.id, 'id raportu', 100);
  if (!id || !Array.isArray(r?.pozycje)) throw new BladDanych('Niepoprawny raport w kopii.');
  const pozycje = r.pozycje.map((w: Record<string, unknown>) => {
    const link = tekst(w?.link, 'link', 4000);
    if (!numerAliexpress(link)) throw new BladDanych('Raport w kopii ma niepoprawny link.');
    return { tytul: tekst(w?.tytul, 'tytuł'), link };
  });
  return { id, przygotowano: tekst(r.przygotowano, 'przygotowano', 40), wyslano: tekst(r.wyslano, 'wysłano', 40) || null, pozycje };
}

export function doCsv(produkty: Produkt[]): string {
  const komorka = (wartosc: string | number | null) => {
    if (wartosc === null) return '';
    if (typeof wartosc === 'number') return String(wartosc).replace('.', ',');
    // Apostrof blokuje wykonanie formuły po otwarciu pliku w arkuszu.
    const bezpieczna = /^[=+\-@\t\r]/.test(wartosc) ? `'${wartosc}` : wartosc;
    return `"${bezpieczna.replaceAll('"', '""')}"`;
  };
  const naglowki = [...kolumny, 'wynik', 'cenaMinimalnaPln', 'top10'];
  const wiersze = produkty.map((p) => [...kolumny.map((k) => p[k]), wynik(p.ocena.punkty), cenaMinimalna(p), p.ocena.top10 ? 'tak' : 'nie'].map(komorka).join(';'));
  return `\uFEFF${[naglowki.join(';'), ...wiersze].join('\r\n')}\r\n`;
}

/** Dokłada z kopii produkty, których nie ma. Niczego nie nadpisuje ani nie usuwa. */
export function przywroc(baza: DatabaseSync, kopia: unknown, przedZapisem: () => void = () => {}): { dodane: number; pominiete: number } {
  const k = kopia as { wersja?: unknown; produkty?: unknown; raporty?: unknown } | null;
  if (k?.wersja !== 1 || !Array.isArray(k.produkty)) throw new BladDanych('To nie jest kopia katalogu w wersji 1.');
  // Najpierw walidacja całości, żeby błędny plik nie zapisał się częściowo.
  const produkty = k.produkty.map((w: Record<string, unknown>): Produkt => {
    const dane = sprawdzDane(w);
    const id = tekst(w.id, 'id', 100);
    if (!id) throw new BladDanych('Produkt w kopii nie ma id.');
    return {
      ...dane,
      id,
      adresKanoniczny: kanonizuj(dane.adres),
      utworzono: tekst(w.utworzono, 'utworzono', 40) || new Date().toISOString(),
      zmieniono: tekst(w.zmieniono, 'zmieniono', 40) || new Date().toISOString(),
      // Starsze kopie nie mają oceny.
      ocena: w.ocena === undefined ? pustaOcena() : sprawdzOcene(w.ocena),
    };
  });
  const raporty = Array.isArray(k.raporty) ? k.raporty.map(sprawdzRaport) : [];
  przedZapisem();
  const istnieje = baza.prepare('SELECT 1 FROM produkty WHERE id = ?');
  let dodane = 0;
  baza.exec('BEGIN');
  try {
    for (const produkt of produkty) {
      if (istnieje.get(produkt.id)) continue;
      const top10 = produkt.ocena.top10 && !przeszkodaTop(baza, produkt.id, produkt.adresKanoniczny);
      wstaw(baza, { ...produkt, ocena: { ...produkt.ocena, top10 } });
      dodane += 1;
    }
    const jestRaport = baza.prepare('SELECT 1 FROM raporty WHERE id = ?');
    for (const raport of raporty) if (!jestRaport.get(raport.id)) wstawRaport(baza, raport);
    baza.exec('COMMIT');
  } catch (blad) {
    baza.exec('ROLLBACK');
    throw blad;
  }
  return { dodane, pominiete: produkty.length - dodane };
}
