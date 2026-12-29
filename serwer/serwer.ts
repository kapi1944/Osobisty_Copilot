import { readFile } from 'node:fs/promises';
import { createServer as utworzSerwerHttp, type IncomingMessage, type ServerResponse } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { wersjaSchematu } from './baza.ts';
import type { ZestawKryteriow } from './kryteria.ts';
import { BladDanych, dodaj, doCsv, lista, listaRaportow, ocen, oznaczWyslany, przygotujRaport, przywroc, sprawdzOcene, sprawdzDane, usun, zmien, znajdzDuplikat } from './produkty.ts';

const typy: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const limitTresci = 5_000_000;

function wyslij(odpowiedz: ServerResponse, kod: number, dane: unknown) {
  odpowiedz.writeHead(kod, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  odpowiedz.end(JSON.stringify(dane));
}

function pobierz(odpowiedz: ServerResponse, nazwa: string, typ: string, tresc: string) {
  odpowiedz.writeHead(200, { 'Content-Type': `${typ}; charset=utf-8`, 'Content-Disposition': `attachment; filename="${nazwa}"`, 'Cache-Control': 'no-store' });
  odpowiedz.end(tresc);
}

async function czytajJson(zadanie: IncomingMessage): Promise<Record<string, unknown>> {
  const czesci: Buffer[] = [];
  let rozmiar = 0;
  for await (const czesc of zadanie) {
    rozmiar += (czesc as Buffer).length;
    if (rozmiar > limitTresci) throw new BladDanych('Plik jest za duży.');
    czesci.push(czesc as Buffer);
  }
  try {
    return JSON.parse(Buffer.concat(czesci).toString('utf8').replace(/^\uFEFF/, ''));
  } catch {
    throw new BladDanych('Niepoprawny JSON.');
  }
}

export function utworzSerwer(opcje: {
  baza: DatabaseSync;
  kryteria: () => ZestawKryteriow;
  katalogWeb: string;
  kopiaPrzedPrzywroceniem?: () => void;
}) {
  const korzen = resolve(opcje.katalogWeb);
  const { baza } = opcje;

  async function obsluz(zadanie: IncomingMessage, odpowiedz: ServerResponse) {
    // Tylko adresy lokalne: obca domena wskazująca na 127.0.0.1 nie odczyta danych.
    if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(zadanie.headers.host ?? '')) return void odpowiedz.writeHead(403).end();
    const metoda = zadanie.method ?? 'GET';
    if (metoda !== 'GET') {
      // Obca strona nie wyśle tu zapisu: JSON wymaga zgody CORS, której nie dajemy.
      const { origin } = zadanie.headers;
      if (origin && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin)) return void odpowiedz.writeHead(403).end();
      if (!zadanie.headers['content-type']?.startsWith('application/json')) return void odpowiedz.writeHead(415).end();
    }
    const sciezka = new URL(zadanie.url ?? '/', 'http://127.0.0.1').pathname;
    const id = /^\/api\/produkty\/([\w-]+)$/.exec(sciezka)?.[1];
    const ocenianyId = /^\/api\/produkty\/([\w-]+)\/ocena$/.exec(sciezka)?.[1];

    if (metoda === 'GET') {
      const dzis = new Date().toISOString().slice(0, 10);
      if (sciezka === '/api/stan') return wyslij(odpowiedz, 200, { status: 'ok', wersjaSchematu });
      if (sciezka === '/api/kryteria') return wyslij(odpowiedz, 200, opcje.kryteria());
      if (sciezka === '/api/produkty') return wyslij(odpowiedz, 200, lista(baza));
      if (sciezka === '/api/eksport.csv') return pobierz(odpowiedz, `produkty-${dzis}.csv`, 'text/csv', doCsv(lista(baza)));
      if (sciezka === '/api/kopia') return pobierz(odpowiedz, `copilot-kopia-${dzis}.json`, 'application/json', JSON.stringify({ wersja: 1, produkty: lista(baza), raporty: listaRaportow(baza) }, null, 2));
      if (sciezka === '/api/raporty') return wyslij(odpowiedz, 200, listaRaportow(baza));
      if (sciezka.startsWith('/api/')) return void odpowiedz.writeHead(404).end();
      const plik = resolve(join(korzen, sciezka === '/' ? 'index.html' : sciezka));
      if (!plik.startsWith(korzen + sep)) return void odpowiedz.writeHead(404).end();
      return readFile(plik).then(
        (tresc) => void odpowiedz.writeHead(200, { 'Content-Type': typy[extname(plik)] ?? 'application/octet-stream' }).end(tresc),
        () => void odpowiedz.writeHead(404).end(),
      );
    }

    if (metoda === 'POST' && sciezka === '/api/produkty') {
      const tresc = await czytajJson(zadanie);
      const dane = sprawdzDane(tresc);
      const duplikat = tresc.pozwolDuplikat === true ? undefined : znajdzDuplikat(baza, dane.adres);
      if (duplikat) return wyslij(odpowiedz, 409, { komunikat: 'Ten produkt jest już w katalogu.', duplikat });
      return wyslij(odpowiedz, 201, dodaj(baza, dane));
    }
    if (metoda === 'PUT' && id) {
      const tresc = await czytajJson(zadanie);
      const dane = sprawdzDane(tresc);
      const duplikat = tresc.pozwolDuplikat === true ? undefined : znajdzDuplikat(baza, dane.adres, id);
      if (duplikat) return wyslij(odpowiedz, 409, { komunikat: 'Inny produkt ma ten sam adres.', duplikat });
      return zmien(baza, id, dane) ? wyslij(odpowiedz, 200, { id }) : wyslij(odpowiedz, 404, { komunikat: 'Nie ma takiego produktu.' });
    }
    if (metoda === 'POST' && sciezka === '/api/raporty') return wyslij(odpowiedz, 201, przygotujRaport(baza));
    const wyslanyId = /^\/api\/raporty\/([\w-]+)\/wyslany$/.exec(sciezka)?.[1];
    if (metoda === 'PUT' && wyslanyId) {
      return oznaczWyslany(baza, wyslanyId) ? wyslij(odpowiedz, 200, { id: wyslanyId }) : wyslij(odpowiedz, 404, { komunikat: 'Nie ma takiego raportu do oznaczenia.' });
    }
    if (metoda === 'PUT' && ocenianyId) {
      const ocena = sprawdzOcene(await czytajJson(zadanie));
      return ocen(baza, ocenianyId, ocena) ? wyslij(odpowiedz, 200, { id: ocenianyId }) : wyslij(odpowiedz, 404, { komunikat: 'Nie ma takiego produktu.' });
    }
    if (metoda === 'DELETE' && id) {
      return usun(baza, id) ? wyslij(odpowiedz, 200, { id }) : wyslij(odpowiedz, 404, { komunikat: 'Nie ma takiego produktu.' });
    }
    if (metoda === 'POST' && sciezka === '/api/kopia') {
      return wyslij(odpowiedz, 200, przywroc(baza, await czytajJson(zadanie), opcje.kopiaPrzedPrzywroceniem));
    }
    odpowiedz.writeHead(405).end();
  }

  return utworzSerwerHttp((zadanie, odpowiedz) => {
    obsluz(zadanie, odpowiedz).catch((blad: unknown) => {
      const komunikat = blad instanceof Error ? blad.message : 'Błąd serwera.';
      wyslij(odpowiedz, blad instanceof BladDanych ? 400 : 500, { komunikat });
    });
  });
}
