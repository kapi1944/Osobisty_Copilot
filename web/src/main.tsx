import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { ZestawKryteriow } from '../../serwer/kryteria.ts';
import './styl.css';

function Aplikacja() {
  const [zestaw, ustawZestaw] = useState<ZestawKryteriow>();
  const [blad, ustawBlad] = useState('');
  useEffect(() => {
    fetch('/api/kryteria')
      .then(async (o) => {
        if (!o.ok) throw new Error((await o.json()).komunikat);
        ustawZestaw(await o.json());
      })
      .catch((e: Error) => ustawBlad(e.message));
  }, []);
  return (
    <main>
      <h1>Osobisty Copilot</h1>
      {blad && <p role="alert">{blad}</p>}
      {zestaw && (
        <section>
          <h2>Kryteria oceny ({zestaw.kryteria.length})</h2>
          {zestaw.zrodlo === 'PRZYKLAD' && <p>To kryteria przykładowe. Własne zapisz w dane/kryteria.local.json.</p>}
          <ul>
            {zestaw.kryteria.map((k) => (
              <li key={k.id}><strong>{k.nazwa}</strong> — {k.pytanie}</li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}

createRoot(document.getElementById('korzen')!).render(<StrictMode><Aplikacja /></StrictMode>);
