# Decyzja: stack Copilota (2026-12-18)

Użytkownik wybrał: React + Vite + TypeScript, lokalny serwer Node 24 i SQLite (`node:sqlite`). Zastępuje to propozycję „Python + Streamlit” z `Osobisty_Copilot_v2/prompty/00_REPO.md`.

- Serwer słucha tylko na `127.0.0.1` i odrzuca obce nagłówki `Host`.
- Baza `dane/copilot.db` i plik kryteriów użytkownika nie trafiają do Gita (repozytorium jest publiczne).

## Model oceny (propozycja do zatwierdzenia)

- Ranking pozostaje według 6 ocen z wagami z `Osobisty_Copilot_v2/dokumentacja/MODEL_DANYCH.md`.
- Kryteria mentora są listą kontrolną przy produkcie (tak / nie / brak danych), w trzech poziomach. Każde wskazuje ocenę rankingową, którą wspiera (`wspiera`). Lista nie liczy wyniku sama i nie wybiera TOP 10.
- Analiza rentowności to osobne wyliczenie (etap C2); brak danych nie jest zerem.
