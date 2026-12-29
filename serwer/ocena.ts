// Czysta logika oceny, wspólna dla serwera i interfejsu (bez modułów Node).

export const wagi = { wow: 25, problem: 25, nowosc: 15, demonstracja: 15, konkurencja: 10, ryzyko: 10 } as const;
export type NazwaOceny = keyof typeof wagi;
export const nazwyOcen: Record<NazwaOceny, string> = {
  wow: 'Efekt WOW',
  problem: 'Rozwiązanie problemu',
  nowosc: 'Nowość',
  demonstracja: 'Łatwość pokazania',
  konkurencja: 'Konkurencja (5 = korzystna)',
  ryzyko: 'Ryzyko (5 = niskie)',
};

export const kosztReklamy = 20;
export const marza = 15;
export const limitTop = 10;

export type TakNie = 'TAK' | 'NIE';

export interface Ocena {
  punkty: Partial<Record<NazwaOceny, number>>;
  /** Odpowiedzi na kryteria mentora; brak klucza = brak danych. */
  lista: Record<string, TakNie>;
  /** Ręcznie wpisany koszt dostarczenia w PLN, np. gdy ceny są w innej walucie. */
  kosztPln: number | null;
  /** Czy produkt jest dla klienta wart ceny minimalnej. */
  wartaCeny: TakNie | null;
  top10: boolean;
  /** Pełny link AliExpress dla produktu znalezionego w innym portalu. */
  linkAliexpress: string;
}

export const pustaOcena = (): Ocena => ({ punkty: {}, lista: {}, kosztPln: null, wartaCeny: null, top10: false, linkAliexpress: '' });

/** Wynik 0–100; null, gdy brakuje którejkolwiek z sześciu ocen. */
export function wynik(punkty: Ocena['punkty']): number | null {
  let suma = 0;
  for (const nazwa of Object.keys(wagi) as NazwaOceny[]) {
    const punkt = punkty[nazwa];
    if (punkt === undefined) return null;
    suma += (punkt / 5) * wagi[nazwa];
  }
  return Math.round(suma * 10) / 10;
}

export interface CenyProduktu {
  cena: number | null;
  walutaCeny: string;
  wysylka: number | null;
  walutaWysylki: string;
  ocena: Ocena;
}

/** Koszt z wysyłką + reklama + marża; null, gdy nie znamy pełnego kosztu w PLN. */
export function cenaMinimalna(p: CenyProduktu): number | null {
  const zCen = p.cena !== null && p.wysylka !== null && p.walutaCeny === 'PLN' && p.walutaWysylki === 'PLN' ? p.cena + p.wysylka : null;
  const koszt = p.ocena.kosztPln ?? zCen;
  return koszt === null ? null : Math.round((koszt + kosztReklamy + marza) * 100) / 100;
}
