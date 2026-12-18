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
   - Fajták: tömör vonal (a meredek vonal fal lesz), átjárható platform, **ugródeszka** (aki ráér, kb. 4,5 karaktermagasra felpattan; alulról átjárható), kezdőpont.
   - A **− / +** gombbal a minta-pálcikaembert a bútorokhoz illő méretűre állítod.
   - A majdnem vízszintes vagy függőleges vonal (7°-on belül) magától beugrik: ilyenkor zöld, és kiírja: „vízszintes ✓” / „függőleges ✓”. Különben a szögét látod. **Alt:** szabad kézzel, **Shift:** mindig egyenes.
   - **Pálya-ellenőrzés:** piros jelzés mutatja, hova nem lehet feljutni, vagy honnan nem lehet visszajutni a pálya többi részére (a játék saját ugrásfizikájával számolva; a falugrást nem veszi figyelembe). Segít egy köztes polc, vagy a nagyobb karakter, mert az nagyobbat ugrik.
   - Mentés név szerint. A pálya magától is elmentődik.
6. **▶ Játék** → lobbi: mindenki X-szel csatlakozik, egérrel állítod a módot (mindenki/csapat), a játékot, az életeket vagy a célt és az időt, majd OPTIONS vagy Enter indít.
   - **Nevek:** a színes mezőkbe írd be a testvérek nevét; a játék megjegyzi.
   - **Gyakorlás:** nem lehet kiesni, a figura fölött sorban jönnek a feladatok (futás, ugrás, átesés, falugrás, ugródeszka, lökés, láda, lövés, eldobás). Ha mindenki kész, vége.
   - **🎲 Vegyes:** minden kör más játék, véletlen sorrendben; hat kör alatt mind sorra kerül.
   - **△ (vagy kattintás a kártyára): könnyítés** a kisebbeknek: 25%-kal kevesebb sebzés és kisebb lökés.
   - A 🏆 szám az aznapi győzelmeket mutatja (a böngészőfül bezárásáig megmarad).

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

### Hang
- **M**: minden hang ki/be · **N**: zene ki/be · **B**: bemondó ki/be (a lobbiban gombbal is).
- Háttérzene: a lobbiban nyugodt, meccs közben pörgős, az utolsó percben gyorsabb; szünetben elhalkul.
- Bemondó: kimondja a játékot, a „Harc!”-ot, a kieséseket, a sorozatokat (Dupla!) és a győztest. Csak akkor szól, ha a Windowsban van magyar hang (Beállítások → Idő és nyelv → Nyelv → Magyar → Beszéd). Ha nincs, a lobbiban „nincs magyar hang” látszik.

### Telefon mint kontroller
Ha kevés a kontroller, a lobbi jobb alsó sarkában lévő QR-kódot kell beolvasni a telefon kamerájával. A megnyíló oldalon bal oldalt joystick (lefelé húzva leesés), jobb oldalt gombok; a Lövés gombot elhúzva lehet célozni. Az Ugrás gombbal lehet csatlakozni, a telefon a játékos színét és nevét mutatja, és rezeg, ha találat éri.

- A laptopnak és a telefonnak is internet kell: a kapcsolatot egy ingyenes nyilvános közvetítő (PeerJS) építi fel, utána közvetlen a forgalom. Ugyanazon a wifin a legbiztosabb.
- Ha a telefon kilép vagy elalszik, magától visszacsatlakozik ugyanahhoz a játékoshoz. A QR-kód újratöltés után is ugyanaz marad.

## Szabályok (utolsó túlélő)
- Mindenkinek ugyanannyi élete van; aki kiesik a kép oldalán vagy alján, vagy elfogy az életereje, életet veszít. Az nyer, aki (vagy akinek a csapata) utoljára marad.
- Ládát repülő dob ejtőernyővel: annyit egyszerre, ahány élő játékosnál nincs fegyver. A láda véletlen fegyvert ad.
- Újraéledés után 3 mp védelem, de aki közben támad, elveszti.
- **Utolsó perc:** ha van időkorlát, az utolsó percben a kép két széléről piros halálzóna szűkül a pálya közepe felé, és sűrűbben jön a láda. Ha lejár az idő, az életek száma dönt.
- A csapattársak nem sebzik és nem lökik egymást.

## További játékok
- **Kiütésgyűjtés:** végtelen élet, minden kiütés egy pont. Aki (vagy amelyik csapat) előbb eléri a célt (alapból 10), nyer.
- **Király a dombon:** a világító zónában egyedül (vagy csak a csapatoddal) állva minden másodperc egy pont. Ha többen vannak benne, senki sem kap pontot. A zóna 25 mp-enként odébb ugrik. Cél alapból 30 mp.
- **Zászlórablás:** minden csapatnak saját bázisa és zászlója van. Az ellenfél zászlóját a saját bázisodra kell vinni, miközben a tiéd otthon van. Ha a vivőt kiütik, a zászló leesik; a gazdája megérintve hazaviszi, magától 10 mp után megy haza. A bázisok helye minden körben változik. Cél alapból 3 zászló.
- **Hógolyócsata:** életekkel, de mindenkinél csak hógolyó van, láda nincs. Minden találat jobban átfagyaszt (kék lesz), és annál messzebb repül a következő találattól és lökéstől. Csak lelökéssel lehet kiesni.
- **Láva:** életekkel; 5 mp után alulról lassan emelkedik a láva (kb. 100 mp alatt ér fel a legfelső platform alá). Aki beleér, életet veszít. Újraéledés a láva fölött.
- Ha lejár az idő, a pontok (vagy életek) döntenek. Az átfagyás a többi játékban is működik a hógolyóval.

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
tools/run.sh n=60 easy=0           # az 1. játékos könnyítéssel
```
A `claude/laughing-fermi-n7wtly` branchre pusholva a GitHub Actions automatikusan élesít.
