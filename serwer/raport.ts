// Paczka dla mentora: czysta logika wspólna dla serwera i interfejsu. Niczego nie wysyła.
import { limitTop } from './ocena.ts';

export interface PozycjaRaportu {
  tytul: string;
  link: string;
}

export interface Raport {
  id: string;
  przygotowano: string;
  /** Czas ręcznego wysłania oznaczony przez użytkownika; null = gotowy, niewysłany. */
  wyslano: string | null;
  pozycje: PozycjaRaportu[];
}

/** Numer pozycji z pełnego adresu AliExpress; skrócone i inne adresy dają null. */
export function numerAliexpress(adres: string): string | null {
  let url: URL;
  try {
    url = new URL(adres);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  if (!/(^|\.)aliexpress\.(com|us|ru)$/.test(url.hostname)) return null;
  return /^\/(?:item|i)\/(\d+)\.html$/.exec(url.pathname)?.[1] ?? null;
}

export interface ProduktDoRaportu {
  adres: string;
  tytul: string;
  ocena: { top10: boolean; linkAliexpress: string };
}

export function zbudujPaczke(produkty: ProduktDoRaportu[]): { pozycje: PozycjaRaportu[]; braki: string[] } {
  const wybrane = produkty.filter((p) => p.ocena.top10);
  const braki: string[] = [];
  if (wybrane.length !== limitTop) braki.push(`W TOP 10 jest ${wybrane.length} z ${limitTop} produktów.`);
  const numery = new Set<string>();
  const pozycje: PozycjaRaportu[] = [];
  for (const p of wybrane) {
    const nazwa = p.tytul || p.adres;
    // Oryginalny adres produktu, a dla innego portalu — ręcznie podany link AliExpress.
    const link = numerAliexpress(p.adres) ? p.adres : p.ocena.linkAliexpress;
    const numer = numerAliexpress(link);
    if (!numer) braki.push(`Brak pełnego linku AliExpress: ${nazwa}`);
    else if (numery.has(numer)) braki.push(`Powtórzony produkt AliExpress: ${nazwa}`);
    else {
      numery.add(numer);
      pozycje.push({ tytul: p.tytul, link });
    }
  }
  return { pozycje, braki };
}

export const jakoTxt = (pozycje: PozycjaRaportu[]) =>
  pozycje.map((p, i) => `${i + 1}. ${p.tytul ? `${p.tytul}\n   ` : ''}${p.link}`).join('\n');

export const jakoMarkdown = (pozycje: PozycjaRaportu[]) =>
  pozycje.map((p, i) => `${i + 1}. [${(p.tytul || `Produkt ${i + 1}`).replace(/[[\]\\]/g, '\\$&')}](<${p.link}>)`).join('\n');

export function jakoCsv(pozycje: PozycjaRaportu[]): string {
  const komorka = (t: string) => `"${(/^[=+\-@\t\r]/.test(t) ? `'${t}` : t).replaceAll('"', '""')}"`;
  return `\uFEFF${['lp;tytul;link', ...pozycje.map((p, i) => `${i + 1};${komorka(p.tytul)};${komorka(p.link)}`)].join('\r\n')}\r\n`;
}

export const szkicEmaila = (pozycje: PozycjaRaportu[]) =>
  `Temat: ${pozycje.length} wybranych produktów\n\nDzień dobry,\n\nprzesyłam ${pozycje.length} wybranych produktów z linkami AliExpress:\n\n${jakoTxt(pozycje)}\n\nPozdrawiam`;
