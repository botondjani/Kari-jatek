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

## Szabályok (utolsó túlélő)
- Mindenkinek ugyanannyi élete van; aki kiesik a kép oldalán vagy alján, vagy elfogy az életereje, életet veszít. Az nyer, aki (vagy akinek a csapata) utoljára marad.
- Ládát repülő dob ejtőernyővel: annyit egyszerre, ahány élő játékosnál nincs fegyver. A láda véletlen fegyvert ad.
- Újraéledés után 3 mp védelem, de aki közben támad, elveszti.
- **Utolsó perc:** ha van időkorlát, az utolsó percben a kép két széléről piros halálzóna szűkül a pálya közepe felé, és sűrűbben jön a láda. Ha lejár az idő, az életek száma dönt.
- A csapattársak nem sebzik és nem lökik egymást.

## Fejlesztés
```
npm install
npm run dev     # helyi szerver
npm run build   # kész változat a dist/ mappába
```
Kiegyensúlyozáshoz gépi játékosokkal szimulált meccsek (csak fejlesztői eszköz, a játékban nincs bot):
```
tools/run.sh n=20                  # 4 játékos, mindenki mindenki ellen, 4 tesztpályán
tools/run.sh n=20 teams=0,0,1,1    # 2v2
tools/run.sh n=20 teams=0,1 time=3 # 1v1, 3 perc
```
A `claude/laughing-fermi-n7wtly` branchre pusholva a GitHub Actions automatikusan élesít.
