import { readFile } from 'node:fs/promises';
import { createServer as utworzSerwerHttp, type ServerResponse } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import type { ZestawKryteriow } from './kryteria.ts';

const typy: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };

function wyslij(odpowiedz: ServerResponse, kod: number, dane: unknown) {
  odpowiedz.writeHead(kod, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  odpowiedz.end(JSON.stringify(dane));
}

export function utworzSerwer(opcje: { kryteria: () => ZestawKryteriow; wersjaSchematu: number; katalogWeb: string }) {
  const korzen = resolve(opcje.katalogWeb);
  return utworzSerwerHttp((zadanie, odpowiedz) => {
    // Tylko adresy lokalne: obca domena wskazująca na 127.0.0.1 nie odczyta danych.
    if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(zadanie.headers.host ?? '')) return void odpowiedz.writeHead(403).end();
    if (zadanie.method !== 'GET') return void odpowiedz.writeHead(405, { Allow: 'GET' }).end();
    const sciezka = new URL(zadanie.url ?? '/', 'http://127.0.0.1').pathname;
    if (sciezka === '/api/stan') return wyslij(odpowiedz, 200, { status: 'ok', wersjaSchematu: opcje.wersjaSchematu });
    if (sciezka === '/api/kryteria') {
      try {
        return wyslij(odpowiedz, 200, opcje.kryteria());
      } catch (blad) {
        return wyslij(odpowiedz, 500, { komunikat: blad instanceof Error ? blad.message : 'Błąd kryteriów.' });
      }
    }
    const plik = resolve(join(korzen, sciezka === '/' ? 'index.html' : sciezka));
    if (!plik.startsWith(korzen + sep)) return void odpowiedz.writeHead(404).end();
    readFile(plik).then(
      (tresc) => odpowiedz.writeHead(200, { 'Content-Type': typy[extname(plik)] ?? 'application/octet-stream' }).end(tresc),
      () => odpowiedz.writeHead(404).end(),
    );
  });
}
