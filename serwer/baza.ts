import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

// Migracje są dopisywane na końcu; numer wersji bazy to liczba wykonanych migracji.
const migracje: string[] = [
  'CREATE TABLE ustawienia (klucz TEXT PRIMARY KEY, wartosc TEXT NOT NULL) STRICT',
  `CREATE TABLE produkty (
    id TEXT PRIMARY KEY,
    adres TEXT NOT NULL,
    adresKanoniczny TEXT NOT NULL,
    tytul TEXT NOT NULL,
    kategoria TEXT NOT NULL,
    notatki TEXT NOT NULL,
    cena REAL,
    walutaCeny TEXT NOT NULL,
    wysylka REAL,
    walutaWysylki TEXT NOT NULL,
    dataObserwacji TEXT NOT NULL,
    utworzono TEXT NOT NULL,
    zmieniono TEXT NOT NULL
  ) STRICT;
  CREATE INDEX produkty_adres ON produkty (adresKanoniczny)`,
  "ALTER TABLE produkty ADD COLUMN ocena TEXT NOT NULL DEFAULT '{}'",
  'CREATE TABLE raporty (id TEXT PRIMARY KEY, przygotowano TEXT NOT NULL, wyslano TEXT, pozycje TEXT NOT NULL) STRICT',
];

export function otworzBaze(sciezka: string): DatabaseSync {
  const baza = new DatabaseSync(sciezka);
  const wersja = Number(baza.prepare('PRAGMA user_version').get()?.user_version ?? 0);
  if (wersja > migracje.length) {
    baza.close();
    throw new Error('Baza pochodzi z nowszej wersji aplikacji.');
  }
  // Kopia przed zmianą schematu istniejącej bazy.
  if (wersja > 0 && wersja < migracje.length && sciezka !== ':memory:') {
    const katalog = join(dirname(sciezka), 'kopie');
    mkdirSync(katalog, { recursive: true });
    baza.prepare('VACUUM INTO ?').run(join(katalog, `przed-migracja-${wersja}-${Date.now()}.db`));
  }
  for (let i = wersja; i < migracje.length; i += 1) {
    baza.exec('BEGIN');
    try {
      baza.exec(migracje[i]!);
      baza.exec(`PRAGMA user_version = ${i + 1}`);
      baza.exec('COMMIT');
    } catch (blad) {
      baza.exec('ROLLBACK');
      baza.close();
      throw blad;
    }
  }
  return baza;
}

export const wersjaSchematu = migracje.length;
