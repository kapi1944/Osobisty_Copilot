import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const poziomy = ['PODSTAWOWA', 'SREDNIA', 'ZAAWANSOWANA'] as const;
export const ocenyRankingowe = ['wow', 'problem', 'nowosc', 'demonstracja', 'konkurencja', 'ryzyko'] as const;

export interface Kryterium {
  id: string;
  poziom: (typeof poziomy)[number];
  nazwa: string;
  pytanie: string;
  /** Która z sześciu ocen rankingowych korzysta z tego kryterium. */
  wspiera: (typeof ocenyRankingowe)[number];
}

export interface ZestawKryteriow {
  zrodlo: 'LOKALNE' | 'PRZYKLAD';
  kryteria: Kryterium[];
}

export function sprawdzKryteria(dane: unknown): Kryterium[] {
  if (!Array.isArray(dane) || dane.length === 0) throw new Error('Lista kryteriów jest pusta lub nie jest listą.');
  const identyfikatory = new Set<string>();
  return dane.map((pozycja: Record<string, unknown>, i) => {
    const { id, poziom, nazwa, pytanie, wspiera } = pozycja ?? {};
    if (typeof id !== 'string' || !id || identyfikatory.has(id)) throw new Error(`Kryterium ${i + 1}: brak lub powtórzone id.`);
    identyfikatory.add(id);
    if (!poziomy.includes(poziom as Kryterium['poziom'])) throw new Error(`Kryterium ${id}: nieznany poziom.`);
    if (typeof nazwa !== 'string' || !nazwa || typeof pytanie !== 'string' || !pytanie) throw new Error(`Kryterium ${id}: brak nazwy lub pytania.`);
    if (!ocenyRankingowe.includes(wspiera as Kryterium['wspiera'])) throw new Error(`Kryterium ${id}: nieznana ocena rankingowa.`);
    return { id, poziom, nazwa, pytanie, wspiera } as Kryterium;
  });
}

export function wczytajKryteria(katalogDanych: string): ZestawKryteriow {
  const lokalne = join(katalogDanych, 'kryteria.local.json');
  const zrodlo = existsSync(lokalne) ? 'LOKALNE' : 'PRZYKLAD';
  const plik = zrodlo === 'LOKALNE' ? lokalne : join(katalogDanych, 'kryteria.przyklad.json');
  return { zrodlo, kryteria: sprawdzKryteria(JSON.parse(readFileSync(plik, 'utf8').replace(/^\uFEFF/, ''))) };
}
