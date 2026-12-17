# Kari-játék

Falra vetített, pálcikaemberes verekedős platformjáték 1–4 főre, PS4-es kontrollerrel.
A valódi bútorok teteje lesz a pálya.

**Játék:** https://botondjani.github.io/Kari-jatek/

## Beüzemelés
1. A projektor HDMI-n, **kiterjesztett asztalként** csatlakozzon a laptophoz.
2. Nyisd meg a játékot Chrome-ban. Telepítheted is: a címsor jobb szélén a „Telepítés” ikonnal. Telepítve internet nélkül is elindul.
3. **Teljes képernyő** (F): a játék a projektoron nyílik meg. Az első alkalommal a Chrome engedélyt kér.
4. **Kontroller fények:** kontrollerenként egyszer kell engedélyezni.
5. **Pálya:** két kattintással húzol egy vonalat a valódi tárgyak tetején.
   - Fajták: tömör vonal (a meredek vonal fal lesz), átjárható platform, kezdőpont.
   - A **− / +** gombbal a minta-pálcikaembert a bútorokhoz illő méretűre állítod.
   - Mentés név szerint. A pálya magától is elmentődik.
6. **▶ Játék** → lobbi: mindenki X-szel csatlakozik, egérrel állítod a módot, az életeket és az időt, majd OPTIONS vagy Enter indít.

## Irányítás
| Gomb | Funkció |
|---|---|
| Bal kar / D-pad | mozgás (lefelé + X: leesés az átjárható platformról) |
| Jobb kar | célzás |
| X | ugrás, falnál falugrás; lobbiban csatlakozás |
| □ | lökés |
| R2 / ○ | lövés |
| △ | fegyver eldobása |
| OPTIONS | lobbiban indítás, meccs közben szünet |
| ○ (menüben) | kilépés / vissza a lobbiba |

Billentyűzet (teszthez): A/D/S + W vagy Szóköz, E lökés, F lövés · nyilak, pont, perjel · M némítás · Esc vissza.

## Fejlesztés
```
npm install
npm run dev     # helyi szerver
npm run build   # kész változat a dist/ mappába
```
A `claude/laughing-fermi-n7wtly` branchre pusholva a GitHub Actions automatikusan élesít.
