# Elokwentny – wersja na stronę (elokwentny.pl)

Statyczna strona: HTML + CSS + JS, bez serwera i bez bazy danych.

| Plik | Co to jest |
|---|---|
| `index.html`, `style.css`, `app.js` | gra „Słowo dnia” |
| `words.json` | baza słów – **kopia** `elekwetnymByc/Assets/Resources/words.json` |
| `polityka-prywatnosci.html` | polityka prywatności strony |
| `CNAME` | domena dla GitHub Pages (`elokwentny.pl`) |
| `fonts/`, `img/` | czcionka Nunito (OFL) i grafiki |

## Ważne: słowo dnia = to samo co w aplikacji

Strona liczy słowo dnia tak samo jak aplikacja: dzień od 1.01.2026, start 20.11.2026 (dzień 323),
słowo = `words[(dzień − 323) mod liczba_słów]`.

Gdy dodajesz słowa do aplikacji:
1. dopisuj je **tylko na końcu** `words.json` (inaczej zmienią się słowa dnia),
2. **skopiuj ten sam plik** do `web/words.json` i wrzuć na stronę razem z aktualizacją aplikacji.

## Publikacja na GitHub Pages z własną domeną

1. Na GitHubie utwórz nowe repozytorium, np. `elokwentny` (publiczne).
2. Wgraj do niego **zawartość** folderu `web` (pliki mają leżeć w głównym katalogu repozytorium).
3. W repozytorium: **Settings → Pages → Build and deployment → Source: Deploy from a branch**, gałąź `main`, folder `/ (root)`.
4. **Custom domain:** wpisz `elokwentny.pl` (plik `CNAME` już to zawiera) i zapisz.
5. U rejestratora domeny ustaw DNS:
   - rekordy **A** dla `elokwentny.pl`: `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`
   - (opcjonalnie) rekordy **AAAA**: `2606:50c0:8000::153`, `2606:50c0:8001::153`, `2606:50c0:8002::153`, `2606:50c0:8003::153`
   - rekord **CNAME** dla `www`: `<twoj-login>.github.io`
6. Po propagacji DNS (od kilku minut do 24 h) zaznacz w Settings → Pages **Enforce HTTPS**.

Bez domeny strona działa też od razu pod adresem `https://<twoj-login>.github.io/elokwentny/`
(wtedy usuń plik `CNAME` albo zostaw go na później).

## Testowanie lokalne

Strona musi być serwowana przez HTTP (wczytuje `words.json`), np.:

```
python -m http.server 8770
```

i otwórz `http://localhost:8770`. Tylko lokalnie działa podgląd innych dni: `http://localhost:8770/?d=1` (jutro).

## Reklamy w przyszłości

AdMob nie działa na stronach. Na stronie można użyć Google AdSense – wtedy trzeba
dodać baner zgody (RODO) i zaktualizować `polityka-prywatnosci.html`.
