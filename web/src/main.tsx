import { StrictMode, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import type { ZestawKryteriow } from '../../serwer/kryteria.ts';
import { limitTop, wynik } from '../../serwer/ocena.ts';
import type { Produkt } from '../../serwer/produkty.ts';
import type { Raport } from '../../serwer/raport.ts';
import { DlaMentora } from './mentor.tsx';
import { OcenaProduktu } from './ocena.tsx';
import './styl.css';

const pustyFormularz = () => ({
  adres: '', tytul: '', kategoria: '', notatki: '', cena: '', walutaCeny: 'PLN', wysylka: '', walutaWysylki: 'PLN',
  dataObserwacji: new Date().toLocaleDateString('sv-SE'),
});
type Formularz = ReturnType<typeof pustyFormularz>;

async function api<T>(sciezka: string, metoda = 'GET', tresc?: unknown): Promise<{ kod: number; dane: T & { komunikat?: string } }> {
  const odpowiedz = await fetch(sciezka, {
    method: metoda,
    headers: metoda === 'GET' ? {} : { 'Content-Type': 'application/json' },
    body: tresc === undefined ? undefined : typeof tresc === 'string' ? tresc : JSON.stringify(tresc),
  });
  const dane = await odpowiedz.json().catch(() => ({ komunikat: `Błąd ${odpowiedz.status}.` }));
  return { kod: odpowiedz.status, dane };
}

const kwota = (wartosc: number | null, waluta: string) => (wartosc === null ? 'brak danych' : `${wartosc.toLocaleString('pl-PL')} ${waluta}`);

function Aplikacja() {
  const [produkty, ustawProdukty] = useState<Produkt[]>([]);
  const [zestaw, ustawZestaw] = useState<ZestawKryteriow>();
  const [formularz, ustawFormularz] = useState<Formularz>(pustyFormularz);
  const [edytowany, ustawEdytowany] = useState('');
  const [duplikat, ustawDuplikat] = useState<Produkt>();
  const [szukane, ustawSzukane] = useState('');
  const [komunikat, ustawKomunikat] = useState('');
  const [widok, ustawWidok] = useState('WSZYSTKIE');
  const [wedlugWyniku, ustawWedlugWyniku] = useState(false);
  const [oceniany, ustawOceniany] = useState('');
  const [raporty, ustawRaporty] = useState<Raport[]>([]);

  const blad = (e: unknown) => ustawKomunikat(e instanceof Error ? e.message : 'Brak połączenia z serwerem.');
  async function odswiez() {
    const { kod, dane } = await api<Produkt[]>('/api/produkty');
    if (kod !== 200) throw new Error(dane.komunikat);
    ustawProdukty(dane);
    const zapisane = await api<Raport[]>('/api/raporty');
    if (zapisane.kod === 200) ustawRaporty(zapisane.dane);
  }
  useEffect(() => {
    odswiez().catch(blad);
    api<ZestawKryteriow>('/api/kryteria').then(({ kod, dane }) => (kod === 200 ? ustawZestaw(dane) : ustawKomunikat(dane.komunikat ?? ''))).catch(blad);
  }, []);

  function wyczysc() {
    ustawFormularz(pustyFormularz());
    ustawEdytowany('');
    ustawDuplikat(undefined);
  }

  async function zapisz(pozwolDuplikat = false) {
    const { kod, dane } = await api<{ duplikat?: Produkt }>(edytowany ? `/api/produkty/${edytowany}` : '/api/produkty', edytowany ? 'PUT' : 'POST', { ...formularz, pozwolDuplikat });
    ustawKomunikat(kod < 300 ? 'Zapisano.' : (dane.komunikat ?? 'Nie zapisano.'));
    if (kod === 409) return ustawDuplikat(dane.duplikat);
    if (kod >= 300) return;
    wyczysc();
    await odswiez();
  }

  function wyslij(zdarzenie: FormEvent) {
    zdarzenie.preventDefault();
    zapisz().catch(blad);
  }

  function edytuj(p: Produkt) {
    const { ocena: _ocena, ...pola } = p;
    ustawFormularz({ ...pola, cena: p.cena?.toString() ?? '', wysylka: p.wysylka?.toString() ?? '' });
    ustawEdytowany(p.id);
    ustawDuplikat(undefined);
    window.scrollTo({ top: 0 });
  }

  async function usun(p: Produkt) {
    if (!window.confirm(`Usunąć „${p.tytul || p.adres}”? Tej operacji nie można cofnąć.`)) return;
    const { kod, dane } = await api(`/api/produkty/${p.id}`, 'DELETE');
    ustawKomunikat(kod === 200 ? 'Usunięto.' : (dane.komunikat ?? 'Nie usunięto.'));
    if (edytowany === p.id) wyczysc();
    await odswiez();
  }

  async function zapiszOcene(p: Produkt, ocena: unknown) {
    const { kod, dane } = await api(`/api/produkty/${p.id}/ocena`, 'PUT', ocena);
    ustawKomunikat(kod === 200 ? `Zapisano: ${p.tytul || p.adres}.` : (dane.komunikat ?? 'Nie zapisano.'));
    await odswiez();
  }

  async function zmienRaport(sciezka: string, metoda: string, opis: string) {
    const { kod, dane } = await api(sciezka, metoda, {});
    ustawKomunikat(kod < 300 ? opis : (dane.komunikat ?? 'Nie zapisano.'));
    await odswiez();
  }

  async function przywroc(zdarzenie: ChangeEvent<HTMLInputElement>) {
    const pole = zdarzenie.target;
    const plik = pole.files?.[0];
    if (!plik) return;
    const { kod, dane } = await api<{ dodane: number; pominiete: number }>('/api/kopia', 'POST', await plik.text());
    pole.value = '';
    ustawKomunikat(kod === 200 ? `Przywrócono: dodane ${dane.dodane}, już były ${dane.pominiete}.` : (dane.komunikat ?? 'Nie przywrócono.'));
    await odswiez();
  }

  const pole = (nazwa: keyof Formularz, etykieta: string, dodatki: Record<string, unknown> = {}) => (
    <label>
      {etykieta}
      <input value={formularz[nazwa]} onChange={(e) => ustawFormularz({ ...formularz, [nazwa]: e.target.value })} {...dodatki} />
    </label>
  );

  const fraza = szukane.trim().toLocaleLowerCase('pl');
  const widoczne = produkty.filter((p) => `${p.tytul} ${p.kategoria} ${p.notatki} ${p.adres}`.toLocaleLowerCase('pl').includes(fraza))
    .filter((p) => (widok === 'TOP' ? p.ocena.top10 : widok === 'BEZ_OCENY' ? wynik(p.ocena.punkty) === null : true));
  if (wedlugWyniku) widoczne.sort((a, b) => (wynik(b.ocena.punkty) ?? -1) - (wynik(a.ocena.punkty) ?? -1));
  const wybrane = produkty.filter((p) => p.ocena.top10).length;

  return (
    <main>
      <h1>Osobisty Copilot</h1>
      <p role="status">{komunikat}</p>

      <form onSubmit={wyslij}>
        <h2>{edytowany ? 'Edycja produktu' : 'Nowy produkt'}</h2>
        {pole('adres', 'Adres produktu', { type: 'url', required: true, placeholder: 'https://…' })}
        {pole('tytul', 'Tytuł')}
        {pole('kategoria', 'Kategoria')}
        <div className="para">
          {pole('cena', 'Cena', { inputMode: 'decimal' })}
          {pole('walutaCeny', 'Waluta ceny', { maxLength: 3 })}
          {pole('wysylka', 'Wysyłka', { inputMode: 'decimal' })}
          {pole('walutaWysylki', 'Waluta wysyłki', { maxLength: 3 })}
        </div>
        {pole('dataObserwacji', 'Data obserwacji ceny', { type: 'date' })}
        <label>
          Notatki
          <textarea value={formularz.notatki} onChange={(e) => ustawFormularz({ ...formularz, notatki: e.target.value })} />
        </label>
        {duplikat && (
          <div role="alert" className="ostrzezenie">
            <p>Podobny produkt: <a href={duplikat.adres} target="_blank" rel="noreferrer">{duplikat.tytul || duplikat.adres}</a></p>
            <button type="button" onClick={() => zapisz(true).catch(blad)}>Zapisz mimo to</button>
          </div>
        )}
        <div className="przyciski">
          <button type="submit">{edytowany ? 'Zapisz zmiany' : 'Dodaj produkt'}</button>
          {(edytowany || duplikat) && <button type="button" onClick={wyczysc}>Anuluj</button>}
        </div>
      </form>

      <section>
        <h2>Katalog {produkty.length}/50</h2>
        <label>
          Szukaj
          <input type="search" value={szukane} onChange={(e) => ustawSzukane(e.target.value)} />
        </label>
        <p>TOP {limitTop}: wybrane {wybrane}. Wybierasz sam — wynik tylko sortuje.</p>
        <div className="przyciski">
          <label>
            Pokaż
            <select value={widok} onChange={(e) => ustawWidok(e.target.value)}>
              <option value="WSZYSTKIE">wszystkie</option>
              <option value="BEZ_OCENY">bez oceny</option>
              <option value="TOP">TOP {limitTop}</option>
            </select>
          </label>
          <button type="button" aria-pressed={wedlugWyniku} onClick={() => ustawWedlugWyniku(!wedlugWyniku)}>
            {wedlugWyniku ? 'Kolejność: według wyniku' : 'Kolejność: najnowsze'}
          </button>
        </div>
        {produkty.length === 0 && <p>Nie ma jeszcze produktów.</p>}
        <ul className="produkty">
          {widoczne.map((p) => (
            <li key={p.id}>
              <a href={p.adres} target="_blank" rel="noreferrer">{p.tytul || p.adres}</a>
              <span>{p.kategoria || 'bez kategorii'} · cena: {kwota(p.cena, p.walutaCeny)} · wysyłka: {kwota(p.wysylka, p.walutaWysylki)} · wpis ręczny {p.dataObserwacji}</span>
              {p.notatki && <span>{p.notatki}</span>}
              <span>{p.ocena.top10 ? '★ TOP 10 · ' : ''}wynik: {wynik(p.ocena.punkty) ?? 'brak oceny'}</span>
              <div className="przyciski">
                <button type="button" aria-expanded={oceniany === p.id} onClick={() => ustawOceniany(oceniany === p.id ? '' : p.id)}>Oceń</button>
                <button type="button" onClick={() => zapiszOcene(p, { ...p.ocena, top10: !p.ocena.top10 }).catch(blad)}>{p.ocena.top10 ? 'Usuń z TOP 10' : 'Dodaj do TOP 10'}</button>
                <button type="button" onClick={() => edytuj(p)}>Edytuj</button>
                <button type="button" onClick={() => usun(p).catch(blad)}>Usuń</button>
              </div>
              {oceniany === p.id && <OcenaProduktu key={p.zmieniono} produkt={p} kryteria={zestaw?.kryteria ?? []} zapisz={(o) => zapiszOcene(p, o).catch(blad)} />}
            </li>
          ))}
        </ul>
      </section>

      <DlaMentora
        produkty={produkty}
        raporty={raporty}
        przygotuj={() => zmienRaport('/api/raporty', 'POST', 'Raport przygotowany.').catch(blad)}
        oznaczWyslany={(id) => zmienRaport(`/api/raporty/${id}/wyslany`, 'PUT', 'Oznaczono jako wysłany.').catch(blad)}
      />

      <section>
        <h2>Eksport i kopia</h2>
        <div className="przyciski">
          <a href="/api/eksport.csv">Eksportuj CSV</a>
          <a href="/api/kopia">Pobierz kopię (JSON)</a>
        </div>
        <label>
          Przywróć z kopii (dokłada brakujące, niczego nie nadpisuje)
          <input type="file" accept=".json,application/json" onChange={(e) => przywroc(e).catch(blad)} />
        </label>
      </section>

      {zestaw && (
        <details>
          <summary>Kryteria oceny ({zestaw.kryteria.length})</summary>
          {zestaw.zrodlo === 'PRZYKLAD' && <p>To kryteria przykładowe. Własne zapisz w dane/kryteria.local.json.</p>}
          <ul>
            {zestaw.kryteria.map((k) => (
              <li key={k.id}><strong>{k.nazwa}</strong> — {k.pytanie}</li>
            ))}
          </ul>
        </details>
      )}
    </main>
  );
}

createRoot(document.getElementById('korzen')!).render(<StrictMode><Aplikacja /></StrictMode>);
