import { useState } from 'react';
import type { Kryterium } from '../../serwer/kryteria.ts';
import { cenaMinimalna, kosztReklamy, marza, nazwyOcen, wynik, type NazwaOceny, type TakNie } from '../../serwer/ocena.ts';
import type { Produkt } from '../../serwer/produkty.ts';
import { numerAliexpress } from '../../serwer/raport.ts';

const poziomy = [['PODSTAWOWA', 'Analiza podstawowa'], ['SREDNIA', 'Analiza średnio zaawansowana'], ['ZAAWANSOWANA', 'Analiza zaawansowana']] as const;

export function OcenaProduktu({ produkt, kryteria, zapisz }: { produkt: Produkt; kryteria: Kryterium[]; zapisz: (ocena: unknown) => void }) {
  const [ocena, ustawOcene] = useState(produkt.ocena);
  const [koszt, ustawKoszt] = useState(produkt.ocena.kosztPln?.toString() ?? '');
  const liczba = Number(koszt.replace(',', '.'));
  const minimalna = cenaMinimalna({ ...produkt, ocena: { ...ocena, kosztPln: koszt.trim() && Number.isFinite(liczba) ? liczba : null } });
  const suma = wynik(ocena.punkty);

  function punkt(nazwa: NazwaOceny, wartosc: string) {
    const punkty = { ...ocena.punkty };
    if (wartosc === '') delete punkty[nazwa];
    else punkty[nazwa] = Number(wartosc);
    ustawOcene({ ...ocena, punkty });
  }

  function odpowiedz(id: string, wartosc: string) {
    const lista = { ...ocena.lista };
    if (wartosc === '') delete lista[id];
    else lista[id] = wartosc as TakNie;
    ustawOcene({ ...ocena, lista });
  }

  const takNie = (etykieta: React.ReactNode, wartosc: string, zmien: (w: string) => void) => (
    <label>
      {etykieta}
      <select value={wartosc} onChange={(e) => zmien(e.target.value)}>
        <option value="">brak danych</option>
        <option value="TAK">tak</option>
        <option value="NIE">nie</option>
      </select>
    </label>
  );

  return (
    <form className="ocena" onSubmit={(e) => { e.preventDefault(); zapisz({ ...ocena, kosztPln: koszt }); }}>
      <h3>Punkty 0–5 — wynik: {suma === null ? 'brak oceny' : `${suma}/100`}</h3>
      <div className="para">
        {(Object.keys(nazwyOcen) as NazwaOceny[]).map((nazwa) => (
          <label key={nazwa}>
            {nazwyOcen[nazwa]}
            <select value={ocena.punkty[nazwa] ?? ''} onChange={(e) => punkt(nazwa, e.target.value)}>
              <option value="">—</option>
              {[0, 1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
        ))}
      </div>

      {poziomy.map(([poziom, tytul]) => {
        const grupa = kryteria.filter((k) => k.poziom === poziom);
        if (grupa.length === 0) return null;
        return (
          <details key={poziom}>
            <summary>{tytul}: {grupa.filter((k) => ocena.lista[k.id]).length}/{grupa.length} odpowiedzi</summary>
            {grupa.map((k) => (
              <div key={k.id}>
                {takNie(<><strong>{k.nazwa}</strong> <span>{k.pytanie}</span> <small>dotyczy: {nazwyOcen[k.wspiera]}</small></>, ocena.lista[k.id] ?? '', (w) => odpowiedz(k.id, w))}
              </div>
            ))}
          </details>
        );
      })}

      <h3>Rentowność</h3>
      <label>
        Koszt z wysyłką w PLN (wpisz, gdy ceny są w innej walucie lub brakuje wysyłki)
        <input inputMode="decimal" value={koszt} onChange={(e) => ustawKoszt(e.target.value)} />
      </label>
      <p>
        {minimalna === null
          ? 'Cena minimalna: brak danych o pełnym koszcie w PLN.'
          : `Cena minimalna: ${minimalna.toLocaleString('pl-PL')} zł (koszt + ${kosztReklamy} zł reklamy + ${marza} zł marży).`}
      </p>
      {takNie('Czy produkt jest dla klienta wart tej ceny?', ocena.wartaCeny ?? '', (w) => ustawOcene({ ...ocena, wartaCeny: (w || null) as TakNie | null }))}
      {!numerAliexpress(produkt.adres) && (
        <label>
          Link AliExpress (potrzebny do raportu dla mentora)
          <input type="url" value={ocena.linkAliexpress} onChange={(e) => ustawOcene({ ...ocena, linkAliexpress: e.target.value })} />
        </label>
      )}
      <button type="submit">Zapisz ocenę</button>
    </form>
  );
}
