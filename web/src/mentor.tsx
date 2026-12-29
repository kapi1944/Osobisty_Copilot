import { useState } from 'react';
import type { Produkt } from '../../serwer/produkty.ts';
import { jakoCsv, jakoMarkdown, jakoTxt, szkicEmaila, zbudujPaczke, type Raport } from '../../serwer/raport.ts';

const dane = (typ: string, tresc: string) => `data:${typ};charset=utf-8,${encodeURIComponent(tresc)}`;
const czas = (iso: string) => new Date(iso).toLocaleString('pl-PL');

export function DlaMentora({ produkty, raporty, przygotuj, oznaczWyslany }: {
  produkty: Produkt[];
  raporty: Raport[];
  przygotuj: () => void;
  oznaczWyslany: (id: string) => void;
}) {
  const [sprawdzone, ustawSprawdzone] = useState(false);
  const [skopiowany, ustawSkopiowany] = useState('');
  const { pozycje, braki } = zbudujPaczke(produkty);

  function kopiuj(raport: Raport) {
    navigator.clipboard.writeText(szkicEmaila(raport.pozycje)).then(
      () => ustawSkopiowany(raport.id),
      () => ustawSkopiowany(''),
    );
  }

  return (
    <details>
      <summary>Dla mentora ({pozycje.length}/10 gotowych linków)</summary>
      {braki.length > 0 && (
        <ul className="ostrzezenie">
          {braki.map((b) => <li key={b}>{b}</li>)}
        </ul>
      )}
      <ol>
        {pozycje.map((p) => (
          <li key={p.link}><a href={p.link} target="_blank" rel="noreferrer">{p.tytul || p.link}</a></li>
        ))}
      </ol>
      <label className="zgoda">
        <input type="checkbox" checked={sprawdzone} onChange={(e) => ustawSprawdzone(e.target.checked)} />
        Otworzyłem każdy link i prowadzi do właściwego produktu
      </label>
      <button type="button" disabled={braki.length > 0 || !sprawdzone} onClick={() => { ustawSprawdzone(false); przygotuj(); }}>
        Przygotuj raport
      </button>

      {raporty.map((r) => (
        <div key={r.id} className="raport">
          <p>Przygotowany {czas(r.przygotowano)} · {r.wyslano ? `wysłany ręcznie ${czas(r.wyslano)}` : 'gotowy, niewysłany'}</p>
          <div className="przyciski">
            <a download="dla-mentora.txt" href={dane('text/plain', jakoTxt(r.pozycje))}>TXT</a>
            <a download="dla-mentora.md" href={dane('text/markdown', jakoMarkdown(r.pozycje))}>Markdown</a>
            <a download="dla-mentora.csv" href={dane('text/csv', jakoCsv(r.pozycje))}>CSV</a>
            <button type="button" onClick={() => kopiuj(r)}>{skopiowany === r.id ? 'Skopiowano' : 'Kopiuj szkic e-maila'}</button>
            {!r.wyslano && <button type="button" onClick={() => oznaczWyslany(r.id)}>Oznacz jako wysłany</button>}
          </div>
          <details>
            <summary>Podgląd szkicu</summary>
            <pre>{szkicEmaila(r.pozycje)}</pre>
          </details>
        </div>
      ))}
    </details>
  );
}
