import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { otworzBaze } from './baza.ts';
import { wczytajKryteria } from './kryteria.ts';
import { utworzSerwer } from './serwer.ts';

const katalog = (wzgledny: string) => fileURLToPath(new URL(wzgledny, import.meta.url));
const port = Number(process.env.PORT ?? 5180);
const katalogDanych = process.env.COPILOT_DANE ?? katalog('../dane');

const baza = otworzBaze(`${katalogDanych}/copilot.db`);
utworzSerwer({
  baza,
  kryteria: () => wczytajKryteria(katalog('../dane')),
  katalogWeb: katalog('../dist'),
  kopiaPrzedPrzywroceniem: () => {
    mkdirSync(`${katalogDanych}/kopie`, { recursive: true });
    const znacznik = new Date().toISOString().replace(/[:.]/g, '-');
    baza.prepare('VACUUM INTO ?').run(`${katalogDanych}/kopie/copilot-${znacznik}.db`);
  },
}).listen(port, '127.0.0.1', () => console.info(`Osobisty Copilot: http://127.0.0.1:${port}`));
