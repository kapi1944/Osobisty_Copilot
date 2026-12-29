import { DatabaseSync } from 'node:sqlite';

// Migracje są dopisywane na końcu; numer wersji bazy to liczba wykonanych migracji.
const migracje: string[] = [
  'CREATE TABLE ustawienia (klucz TEXT PRIMARY KEY, wartosc TEXT NOT NULL) STRICT',
];

export function otworzBaze(sciezka: string): DatabaseSync {
  const baza = new DatabaseSync(sciezka);
  const wersja = Number(baza.prepare('PRAGMA user_version').get()?.user_version ?? 0);
  if (wersja > migracje.length) {
    baza.close();
    throw new Error('Baza pochodzi z nowszej wersji aplikacji.');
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
