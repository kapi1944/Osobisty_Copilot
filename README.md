# Osobisty Copilot

Lokalne narzędzie do wyboru produktów: kandydaci → TOP 10 → raport. Stan: katalog produktów (C1) — dodawanie i edycja, ostrzeżenie o duplikacie adresu, eksport CSV i kopia JSON, oceny 0–5 z wagami, lista kontrolna z kryteriów, cena minimalna i ręczne TOP 10 (C2), paczka dla mentora z 10 linkami AliExpress (C3). Aplikacja niczego sama nie wysyła.

## Uruchomienie (Node 24)

```powershell
npm ci
npm run build
npm start
```

Adres: `http://127.0.0.1:5180`. Praca nad interfejsem: `npm run dev:serwer` i `npm run dev`.

## Dane i kopie

Produkty są w `dane/copilot.db` (poza Gitem). Kopię JSON pobierasz przyciskiem i trzymasz poza folderem projektu; przywracanie dokłada brakujące produkty i wcześniej zapisuje bazę w `dane/kopie/`.

## Kryteria

Domyślnie widać przykłady z `dane/kryteria.przyklad.json`. Własne zapisz w `dane/kryteria.local.json` (poza Gitem), w tym samym formacie.

Kontrole: `npm run typecheck`, `npm test`, `npm run build`. Decyzje: [docs/DECYZJA_STACK.md](docs/DECYZJA_STACK.md). Założenia produktu: [pakiet v2](Osobisty_Copilot_v2/README.md).
