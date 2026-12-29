# Osobisty Copilot

Lokalne narzędzie do wyboru produktów: kandydaci → TOP 10 → raport. Stan: fundament (C0) — interfejs, lokalny serwer, baza SQLite i wczytywanie kryteriów. Katalog produktów jeszcze nie istnieje.

## Uruchomienie (Node 24)

```powershell
npm ci
npm run build
npm start
```

Adres: `http://127.0.0.1:5180`. Praca nad interfejsem: `npm run dev:serwer` i `npm run dev`.

## Kryteria

Domyślnie widać przykłady z `dane/kryteria.przyklad.json`. Własne zapisz w `dane/kryteria.local.json` (poza Gitem), w tym samym formacie.

Kontrole: `npm run typecheck`, `npm test`, `npm run build`. Decyzje: [docs/DECYZJA_STACK.md](docs/DECYZJA_STACK.md). Założenia produktu: [pakiet v2](Osobisty_Copilot_v2/README.md).
