import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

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

const kolumny = ['id', 'adres', 'adresKanoniczny', 'tytul', 'kategoria', 'notatki', 'cena', 'walutaCeny', 'wysylka', 'walutaWysylki', 'dataObserwacji', 'utworzono', 'zmieniono'] as const;

export function lista(baza: DatabaseSync): Produkt[] {
  return baza.prepare('SELECT * FROM produkty ORDER BY utworzono DESC, id').all().map((w) => ({ ...w })) as unknown as Produkt[];
}

function wstaw(baza: DatabaseSync, produkt: Produkt) {
  baza.prepare(`INSERT INTO produkty (${kolumny.join(', ')}) VALUES (${kolumny.map(() => '?').join(', ')})`)
    .run(...kolumny.map((k) => produkt[k]));
}

export function znajdzDuplikat(baza: DatabaseSync, adres: string, pomin = ''): Produkt | undefined {
  const wiersz = baza.prepare('SELECT * FROM produkty WHERE adresKanoniczny = ? AND id <> ? LIMIT 1').get(kanonizuj(adres), pomin);
  return wiersz ? ({ ...wiersz } as unknown as Produkt) : undefined;
}

export function dodaj(baza: DatabaseSync, dane: DaneProduktu): Produkt {
  const teraz = new Date().toISOString();
  const produkt = { ...dane, id: randomUUID(), adresKanoniczny: kanonizuj(dane.adres), utworzono: teraz, zmieniono: teraz };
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

export function doCsv(produkty: Produkt[]): string {
  const komorka = (wartosc: string | number | null) => {
    if (wartosc === null) return '';
    if (typeof wartosc === 'number') return String(wartosc).replace('.', ',');
    // Apostrof blokuje wykonanie formuły po otwarciu pliku w arkuszu.
    const bezpieczna = /^[=+\-@\t\r]/.test(wartosc) ? `'${wartosc}` : wartosc;
    return `"${bezpieczna.replaceAll('"', '""')}"`;
  };
  const wiersze = produkty.map((p) => kolumny.map((k) => komorka(p[k])).join(';'));
  return `\uFEFF${[kolumny.join(';'), ...wiersze].join('\r\n')}\r\n`;
}

/** Dokłada z kopii produkty, których nie ma. Niczego nie nadpisuje ani nie usuwa. */
export function przywroc(baza: DatabaseSync, kopia: unknown, przedZapisem: () => void = () => {}): { dodane: number; pominiete: number } {
  const k = kopia as { wersja?: unknown; produkty?: unknown } | null;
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
    };
  });
  przedZapisem();
  const istnieje = baza.prepare('SELECT 1 FROM produkty WHERE id = ?');
  let dodane = 0;
  baza.exec('BEGIN');
  try {
    for (const produkt of produkty) {
      if (istnieje.get(produkt.id)) continue;
      wstaw(baza, produkt);
      dodane += 1;
    }
    baza.exec('COMMIT');
  } catch (blad) {
    baza.exec('ROLLBACK');
    throw blad;
  }
  return { dodane, pominiete: produkty.length - dodane };
}
