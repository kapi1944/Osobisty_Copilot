import { fileURLToPath } from 'node:url';
import { otworzBaze, wersjaSchematu } from './baza.ts';
import { wczytajKryteria } from './kryteria.ts';
import { utworzSerwer } from './serwer.ts';

const katalog = (wzgledny: string) => fileURLToPath(new URL(wzgledny, import.meta.url));
const port = Number(process.env.PORT ?? 5180);

otworzBaze(katalog('../dane/copilot.db')).close();
utworzSerwer({ kryteria: () => wczytajKryteria(katalog('../dane')), wersjaSchematu, katalogWeb: katalog('../dist') })
  .listen(port, '127.0.0.1', () => console.info(`Osobisty Copilot: http://127.0.0.1:${port}`));
