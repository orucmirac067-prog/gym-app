# Gym

Privé gym-app voor op het beginscherm van een iPhone: routines, sets en opwarmingssets invullen, notities, logboek, records, grafieken, rusttimer en reservekopie. Alle gegevens blijven op de telefoon. Er zijn geen accounts en er is geen server.

## Ontwikkelen

Geen installatie of bouwstap nodig. Start met `python3 -m http.server` en open `http://localhost:8000`.

- `js/logic.js` rekenregels, `js/store.js` bewaren en reservekopie, `js/app.js` schermen, `js/chart.js` grafiek, `js/timer.js` rusttimer
- `npm test` test de regels, `node tests/e2e.mjs` test de hele app (heeft Playwright nodig)

## Nieuwe versie uitbrengen

Verhoog het nummer van `CACHE` in `sw.js`, anders houden telefoons de oude versie. Zet nieuwe bestanden ook in de lijst `FILES`. Een nieuw veld dat mag ontbreken, controleer je in `js/store.js` met `optional`. Verandert de vorm van bestaande gegevens, verhoog dan `version` en zet oude gegevens om in `js/store.js`. Wis ze nooit.
