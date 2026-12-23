# Kari-játék

Falra vetített, pálcikaemberes verekedős platformjáték 1–4 főre, PS4-es kontrollerrel.
A valódi bútorok teteje lesz a pálya.

**Játék:** https://botondjani.github.io/Kari-jatek/

## Beüzemelés
1. A projektor HDMI-n, **kiterjesztett asztalként** csatlakozzon a laptophoz.
2. Nyisd meg a játékot Chrome-ban. Telepítheted is: a címsor jobb szélén a „Telepítés” ikonnal. Telepítve internet nélkül is elindul.
3. **Teljes képernyő** (F): a játék a projektoron nyílik meg. Az első alkalommal a Chrome engedélyt kér.
4. **Kontroller fények:** kontrollerenként egyszer kell engedélyezni. Ha valamelyik fény rossz színű, elég egy X (ugrás): a kontroller a következő nyomásnál helyreáll.
5. **Pálya** (pályaválasztó → + Új pálya vagy ✎): két kattintással húzol egy vonalat a valódi tárgyak tetején.
   - Fajták: tömör vonal (a meredek vonal fal lesz), átjárható platform, **ugródeszka** (aki ráér, kb. 4,5 karaktermagasra felpattan; alulról átjárható), kezdőpont.
   - **✥ Mozgatás** (6): húzd meg a vonalat, a végpontját vagy a kezdőpontot. A hozzá kapcsolódó vonalak vége vele megy, a végpont beugrik egy másik végpontra vagy vízszintesre (Alt: szabadon). Üres helyen megfogva (vagy a nyilakkal, Shift: nagyobbat) az **egész pálya** eltolható, ha a kivetítő elmozdult. Egy húzás egy Ctrl+Z.
   - **🎯 Behangolás** (7; a játékválasztóról és az ajándékbontás elejéről egy gombbal): ha máshová került a vetítő, húzd egy vonal végét a valódi bútor sarkára, és az egész pálya vele megy. A második (távoli) sarokkal a méret, 4–5 sarokkal a ferde vetítés torzítása is beáll; ami már a helyén van (zöld karika), ott marad.
   - A **− / +** gombbal a minta-pálcikaembert a bútorokhoz illő méretűre állítod.
   - A majdnem vízszintes vagy függőleges vonal (7°-on belül) magától beugrik: ilyenkor zöld, és kiírja: „vízszintes ✓” / „függőleges ✓”. Különben a szögét látod. **Alt:** szabad kézzel, **Shift:** mindig egyenes.
   - **Pálya-ellenőrzés:** piros jelzés mutatja, hova nem lehet feljutni, vagy honnan nem lehet visszajutni a pálya többi részére (a játék saját ugrásfizikájával számolva; a falugrást nem veszi figyelembe). Segít egy köztes polc, vagy a nagyobb karakter, mert az nagyobbat ugrik.
   - **🎲 Véletlen platformok** (G): elég a padlót és 1-2 bútor tetejét berajzolni (vagy semmit), a játék köréjük tesz tükrös, átjárható platformokat, mindig bejárhatóan (a bútorok közé hidat is). Nem tetszik? Nyomd meg újra; Ctrl+Z visszahozza az előzőt. Ha nincs padló, a kép aljára tesz egyet. A generált vonalak a játékban jól látszanak.
   - **◀ Vissza**: mentés nélkül vissza (ha változott a pálya, rákérdez).
   - **✓ Kész** (vagy Enter / Esc): név szerint menti, és visszavisz a pályaválasztóba.

## Ajándékbontás
Az első induláskor (később a játékválasztón a **🎁 Ajándék** gombbal, akár kipróbálás után is elölről):

0. **🎯 Behangolás** (bal alul, még a vendégek előtt): pályaválasztás, igazítás a bútorokhoz, **✓ Kész**, és vissza ide. A behangolt pályán indul majd a gyakorlás. Aki telefonnal játszik, itt olvassa be a QR-kódot (jobb alul).
1. **A doboz:** mindenki nyomkodja a gombokat, 24 nyomásra kirobban belőle a négy figura, és rövid film mutatja meg, mi ez a játék (OPTIONS / Enter: ugrás a végére).
2. **Csatlakozás név szerint:** „Julcsi, nyomj X-et!” – aki megnyomja, az lesz Julcsi: eltáncolja a saját táncát, aztán a következőre mutat (Domi, Sári, Barni). Mindenkinek egyszer kell X-et nyomnia. Ha négynél kevesebben vagytok: OPTIONS.
3. Az utolsó tánc után rögtön indul a **vezetett Gyakorlás:** felül egyszerre egy feladat látszik mindenkinek, és akkor jön a következő, ha már mindenkinek sikerült (45 mp után mindenképp). A fegyveres ládák csak a ládás feladatnál érkeznek. Utána a játékválasztó jön.

Esc bármikor kilép. A film nem videó: a játék saját motorja játssza le a jeleneteket (`src/intro.ts`, `src/stage.ts`). Végig a „Nappali – kályha és vitrin” pályán játszódik, a rá behangolt változaton, közelítés nélkül, ezért a vonalak a valódi bútorokra esnek.

## Menü
Lépésenként vezet végig; felül látszik, hol tartasz (1. Játék › 2. Cél és idő › 3. Játékosok › 4. Pálya), a korábbi lépésekre kattintva vissza lehet ugrani, a bal felső **◀ Vissza** egyet lép vissza.

**Ki lépked?** A menükben csak az **1. játékos** (★ a kártyáján) mozgatja a sárga kijelölést: kar / D-pad (nyomva tartva ismétel), X kiválaszt, ○ vissza, OPTIONS tovább. Így nem kavarnak bele egymásnak. Amíg még senki sem csatlakozott, bármelyik kontroller lépkedhet, és **aki elsőként X-et nyom, csatlakozik és ő lesz a ★**. A laptopon a nyilak, az Enter és az Esc ugyanezt teszi, és egérrel is minden kattintható. Szünetet meccs közben bárki kérhet (OPTIONS).

1. **Játék** (ezzel indul): nagy kártyák csoportokban (Egymás ellen, Ügyesség, Együtt a robotok ellen, Több játék egymás után); alattuk a kijelölt játék leírása. **⚡ Mint legutóbb** (OPTIONS): az előző játék és beállítások, egyből a Játékosokhoz. Jobb fent minden menüben (szünetben is) ugyanott: teljes képernyő, kontroller fények, hang, zene, karácsony, legjobb jelenetek (▲ a legfelső sorról).
2. **Cél és idő:** csak ami az adott játékhoz kell: cél vagy életek, robotok nehézsége, és rögtön alatta az időkorlát. ▲ ▼ sort vált, ◀ ▶ értéket. A ritkábbak (láva, baráti tűz, káosz) a **További beállítások ▾** alatt.
3. **Játékosok:** felül a választott játék. Mindenki X-szel csatlakozik (telefonnal a QR-kóddal), ○ kilép. **Tovább** (OPTIONS) a pályához, **◀ Cél és idő** vissza.
   - **Mód:** mindenki mindenki ellen vagy csapatban. Csapatban a kártyák csapatonként egy oszlopban állnak: mindenki a saját kontrollerén △-gel vált csapatot (egérrel a kártya ⇄ gombjával). Legalább két csapat kell. A robotok maguktól kiegyenlítenek: mindig a kisebb csapatba kerülnek (pl. két gyerek együtt a két robot ellen). A Foci mindig csapatban megy.
   - **Telefon:** a telefon a laptoppal **ugyanazon a Wi-Fi-n** legyen (mobilnetről nem megy: a PeerJS ingyenes közvetítője megszűnt). Ha nem jön létre a kapcsolat, a telefon 12 mp után kiírja, és újrapróbálja.
   - **Név:** kattints a játékos kártyájára, és írd be (Enter: kész, Esc: mégse). A játék megjegyzi. Alapból sorban Julcsi, Domi, Sári, Barni; a halvány kártya mutatja, kié a következő szabad hely.
   - **+ 🤖 Robot:** gépi játékos (a neve véletlenül A Pál utcai fiúkból: Nemecsek, Boka, Csónakos, Geréb, Áts Feri…) a szabad helyre (összesen legfeljebb 4 játékos), bármelyik játékban játszik: egymás ellen ellenfél vagy csapattárs, az együttműködős játékokban veletek van a robotok ellen. A kártyájára kattintva (vagy rajta X) a nehézsége: Könnyű / Közepes / Nehéz. Aki nagyon nyerésre áll, azt a robotok kicsit jobban célba veszik. **− 🤖** kiveszi az utolsót. Ha tele van, és még valaki csatlakozik (X), egy robot átadja a helyét. A ★ mindig emberen van.
   - **×** a kártya sarkában: kirúgja a játékost. Beépítve jár egy **Nappali – kályha és vitrin** pálya (meccs közbeni fotó alapján bemérve; a ✥ Mozgatással finomítható). Ha törlöd, nem jön vissza; új változatnál frissül, a saját módosításod „(régi)” néven megmarad.
4. **Pálya:** felül a választott játék. A mentett pályák kis képpel; a kijelölés négy irányba mozog, X / Enter indít, △ vagy **✎** szerkeszti, **🗑** törli, **+ Új pálya** a szerkesztőt nyitja, **🎲 Véletlen pálya** egy kész, generált pályát (a szerkesztőben még újrakérhető vagy alakítható). A generált pályáknak véletlen stílusa (szigetek, teraszok, lépcső, aréna) és magassága van; a bútorokat megtartja, és csak elérhető platformot tesz. Ugyanaz a pálya minden játékhoz jó.
5. **Meccs közben:** a jobb felső **⚙** (vagy Esc, OPTIONS, P) menüt nyit: folytatás, újrakezdés, másik játék, másik pálya, menü; alattuk a bútorvonalak. ○ vagy OPTIONS: folytatás.
6. **Eredmény után:** felül a felirat, alatta az eredmények mellett a győztes táncol koronában, a saját színében (csapatnál mindenki, névvel; döntetlennél senki). Új kör ugyanitt (OPTIONS) · Másik játék · Másik pálya · ◀ Menü (○ / Esc). A **Másik játék** és a **Másik pálya** csak azt az egyet kérdezi meg, és rögtön indul: a játékosok és a beállítások maradnak.
   - **Gyakorlás:** nem lehet kiesni, a figura fölött sorban jönnek a feladatok (futás, ugrás, dupla ugrás, átesés, falugrás, ugródeszka, lökés, becsúszás, láda, lövés, eldobás). Felül egy kis figura folyamatosan mutatja azt a feladatot, ahol a leglassabb játékos tart, mellette a megfelelő gomb villan fel (`src/teach.ts`). Ha mindenki kész, vége.
   - **🎲 Vegyes:** minden kör más játék, véletlen sorrendben; mielőtt egy ismétlődne, mind sorra kerül (az ügyességi játékok is, az együttműködősek nem).
   - **🏆 Kari-kupa:** 3, 5 vagy 7 rövid kör, mindig más játék (felváltva harcos és ügyességi, a végén a döntő). A beállításoknál a **Játékok** sorban kikapcsolható, ami ne kerüljön bele (egynek maradnia kell; ha kevesebb marad, mint ahány kör, lesz, ami ismétlődik), a **Döntő** sorban pedig megadható a döntő játéka (alapból Utolsó túlélő; ez a döntő előtt nem kerül sorra); a kupa közben is átállítható, a lejátszott körök és a pontok megmaradnak. Helyezésenként 5, 3, 2, 1 pont jár, a **döntő duplán számít**. A Foci csapatban megy: az első az utolsóval, a két középső együtt; a győztesek 4, a vesztesek 1 pontot kapnak, döntetlennél mindenki 2-t. Ha a végén egyenlő a pont, a döntőben elért jobb helyezés dönt. Két kör között látszik az állás és a következő játék; lehet pályát váltani, és új játékos is beszállhat (0 pontról). Szünetben az Újrakezdés és a Másik pálya ugyanazt a kört játssza újra. A végén **eredményhirdetés** (`src/podium.ts`): hátulról az elsőig mindenki befut és felugrik a dobogóra, dobpergés után a győztes szaltózva; koronát és serleget kap. Utána mindenki kap egy **díjat** (Kenguru, Parkett ördöge, Mesterkivédő…) aszerint, miben emelkedett ki. Legalább két játékos kell (robot is lehet).
   - A 🏆 szám az aznapi győzelmeket mutatja (a böngészőfül bezárásáig megmarad).

## Irányítás
| Gomb | Funkció |
|---|---|
| Bal kar / D-pad | mozgás (lefelé: átesés az átjárható platformon) |
| Jobb kar | célzás. Ha nem nyúlsz hozzá, a lőfegyver és a dobás magától a legközelebbi látható ellenfélre céloz arra, amerre nézel; ha igen, te irányítasz, és csak az utolsó pár fokot igazítja |
| X / L2 | ugrás (tartva nagyobb), a levegőben még egyszer: **dupla ugrás**, falnál falugrás; a Játékosoknál csatlakozás, menüben kiválasztás (1. játékos) |
| ○ / R2 | fegyver nélkül lökés, fegyverrel lövés. L2-vel ugorva és R2-vel lőve a jobb hüvelykujj végig a célzó karon maradhat. Akit meglöknek, elejti a zászlót és a fegyverét (a megmaradt lövésekkel); 8 mp-ig a földön marad, és bárki felveheti, akinél nincs fegyver, így el is lehet lopni. Aki elejtette, csak kicsit később veheti vissza |
| □ / R1 | becsúszás (futás közben, a levegőben is): alacsonyan csúszik, a lövés és a lökés fölötte elmegy; akit elér, elesik és kb. 1 mp-ig fekszik (aki ugrik, átugorja). Ugrással vagy hátrafelé nyomva félbehagyható |
| △ | fegyver eldobása: pörögve repül, és akit eltalál, azt meglöki |
| L1 | csúfolódó tánc (7 közül véletlenül jön egy: diszkó, terpeszugrás, nyenyenye, csirketánc, floss, robottánc, fejenpörgés; kb. 1,5 mp; közben bárki eltalálhat). Bármelyik másik gomb vagy a kar elmozdítása félbeszakítja, és a mozdulat rögtön végre is hajtódik. Ha ketten egymás mellett egyszerre táncolnak (ellenfelek is), közös tánc indul: pacsi vagy kánkán. A meccs végén a győztesek maguktól táncolnak |
| OPTIONS | menüben tovább / indítás (1. játékos), meccs közben menü (szünet, bárki) |
| ○ (menüben) | a Játékosoknál kilépés, máshol vissza egy lépést (1. játékos) |

**Mozdulatok:** az egyik mozdulat átfolyik a másikba. Ugrásnál többféle póz váltakozik (felhúzott térd, nyújtott test, terpesz, lépő ugrás, pörgés), szaltó csak néha: ugródeszkáról, falról és dupla ugrásnál nagyjából minden harmadik-negyedik. A találat helye számít: láblövésnél csak a lába csúszik ki és feleakkora a lökés, törzsre hátratántorodik, fejre hátrabicsaklik, és csak erős ütéstől bukfencezik; a levegőben a kard körbeforduló pörgő vágás, a földön egymás után fentről le, lentről fel vág, aztán szúr. Erős ütéstől (kard, kalapács, kesztyű) bukfencezve repül, lökéstől kapálózik; sima ugrás csúcsán felhúzza a térdét. A lökés minden alkalommal más mozdulat (kétkezes lökés, egyenes, felütés, rúgás), a becsúszás is (lábbal előre, fejest, térdcsúszás). Aki 3–4 mp-ig nem csinál semmit, nyújtózik, toporog, nézelődik vagy a fejét vakarja, a kezében lévő fegyvert pedig megpörgeti vagy feldobja és elkapja. A meccs végén a győztesek pózolnak vagy táncolnak.

**Kapaszkodás:** esés közben a fal felé nyomva a kart lefékeződsz, és lassan csúszol le (szikrázik, porzik); innen falugrással tovább lehet menni.

**Korona:** az élen állón (csapatban mindenkin) korona van; ha más veszi át a vezetést, átrepül hozzá. Egyenlítésnél marad, akié volt. **Mikulássapka** (a Karácsony kapcsolóval): erős ütéstől lerepül; a gazdája fölveszi, ha hozzáér, vagy újraéledéskor visszakapja.

Billentyűzet (teszthez): A/D/S + W vagy Szóköz, F lökés/lövés, E becsúszás, Q eldobás, R tánc · nyilak, pont, perjel, vessző, pontosvessző · M némítás · Esc menü / vissza.

### Hang
- **M**: minden hang ki/be · **N**: zene ki/be (a lobbiban gombbal is).
- Valódi felvett hangok, szabadon felhasználhatók (lásd lent). A zene a lobbiban nyugodt, meccs közben két szám váltakozik, és a meccs feszültségével fokozódik (gyorsul, hangosodik, erősödik a basszus). A végjátékban (utolsó perc, utolsó élet, szoros állás) magasztos, basszusos végjáték-zene szól: az utolsó perc előtt már kb. 35 mp-cel fokozódik a hangulat, aztán a meccs zenéje elmélyül és elhalkul, egy emelkedő zúgás vezeti be, és egy dobbanásra indul. A kupa végén a dobogók megjelenésétől induló szól (a dobpergés alatt halkan), a győztes kihirdetésétől és a díjak alatt győzelmi zene. Szünetben elhalkul.

### Telefon mint kontroller
Ha kevés a kontroller, a Játékosok képernyő jobb alsó sarkában lévő QR-kódot kell beolvasni a telefon kamerájával. A megnyíló oldalon bal oldalt joystick (lefelé húzva leesés), jobb oldalt gombok; a Lökés / lövés gombot elhúzva lehet célozni, a □ a becsúszás, fent a 💃 Tánc. Az Ugrás gombbal lehet csatlakozni, a telefon a játékos színét és nevét mutatja, és rezeg, ha találat éri.

- A laptopnak és a telefonnak is internet kell: a kapcsolatot egy ingyenes nyilvános közvetítő (PeerJS) építi fel, utána közvetlen a forgalom. Ugyanazon a wifin a legbiztosabb.
- Ha a telefon kilép vagy elalszik, magától visszacsatlakozik ugyanahhoz a játékoshoz. A QR-kód újratöltés után is ugyanaz marad.

## Szabályok (utolsó túlélő)
- Mindenkinek ugyanannyi élete van; aki kiesik a kép oldalán vagy alján, vagy elfogy az életereje, életet veszít. Az nyer, aki (vagy akinek a csapata) utoljára marad.
- Ládát repülő dob ejtőernyővel, minél több a játékos, annál sűrűbben (2 játékosnál 16–24, 4-nél kb. 10–14, 6-nál kb. 7–11 mp-enként): annyit egyszerre, ahány élő játékosnál nincs fegyver. A láda véletlen fegyvert ad (vagy buborékpajzsot), de nem örökre: 15 mp után eltűnik (az utolsó 3 mp-ben villog), és a lőszer is fogy (a maradék pöttyökkel látszik a fej fölött); az üres fegyver kiesik a kézből.

### Fegyverek
| Fegyver | Lövés | Tudnivaló |
|---|---|---|
| Pisztoly | 12 | gyors, messzire hord; 3 találat öl |
| Sörétes | 4 | **ritkább.** Közelről szinte biztos kiütés, távolabb gyenge; hátrarúg |
| Gránát | 3 | kicsit ritkább. Pattog, 1,3 mp múlva vagy ellenfélbe csapódva robban; lelőve vagy másik robbanástól azonnal robban |
| Hógolyó | 15 | alig sebez (8), lök és átfagyaszt; a 2. találattól le is lassít (legfeljebb 60%-ra) |
| Kard | ∞ | 2 találat öl, messzire lök; **suhintás közben visszaüti a lövedékeket** (a lövőt találja el), elüti a gránátot, a bumerángot és az eldobott fegyvert, visszaveri a lézert, elvágja a csáklya kötelét (akkor is, ha épp őt rántják); két egymás felé suhintó kard összecsendül, a felemelt kalapácsba vágva pedig kivédi a csapást: mindkettő hátrarepül |
| Bumeráng | ∞ | előre repül, visszafordul (falnak ütközve is), és oda-vissza is sebez; vissza kell kapni, addig nincs a kézben |
| Kalapács | ∞ | kicsit ritkább. Felemeli, és előre lecsap: aki előtte áll, nagyot repül; a földön rövid lökéshullám fut előre, aki abban áll, elesik. Ugrás közben lefelé csap: akire ráesik, azt telibe találja (50), a mellette állókat gyengébben (10–25) és kifelé repítve. Falon és platformon nem hat át |
| Banánhéj | 3 | maga mögé ejti; aki rálép, hanyatt esik (20 mp-ig marad, a vége előtt villog) |
| Csáklya | 4 | egyenesen lő (célzás nélkül előre); akit eltalál, azt megsebzi (25) és a földön magához rántja: ha szakadék van közöttük, beleesik. Falba ütközve visszajön |
| Mászóhorog | 4 | arany horog: célzás nélkül előre-felfelé lő, falba vagy platformba akadva odahúz (az átjárható platformra alulról is fel lehet így jutni). Játékost nem talál |
| Bokszkesztyű | ∞ | rugós ütés (20): kb. kétszer akkorát lök, mint a sima lökés; a hógolyót, gránátot, bumerángot és eldobott fegyvert visszaüti |
| Lézer | 5 | **ritka.** Azonnali sugár, a tömör vonalakról (falról, bútorról) háromszor is visszapattan; 2 találat öl. Visszapattanva a lövőt is eltalálhatja |

- **Összecsapások:** ha két kard, két kesztyű vagy két lökés egyszerre találkozik, kioltják egymást, és mindketten hátrarepülnek (senki nem sérül, senki nem ejt el semmit). A levegőben a golyó szétlövi a hógolyót és eltéríti a bumerángot, a hógolyó visszalöki a gránátot, két bumeráng összekoccan. A robbanás és a kalapács a földön heverő fegyvereket, banánhéjakat is szétdobja.
- **Buborékpajzs** (ládából, a fegyver mellé): 10 mp-ig nem lehet megsebezni, a lövedékek visszarepülnek a lövőre, a lökés és az ütés a támadót löki vissza. A leeséstől nem véd.
- **Különleges szállítmány** (a meccs vége felé, legfeljebb kétszer; gyakorlásban, hógolyócsatában, kardpárbajban és lökdösődésben nincs): arany helikopter lassan berepül, és kötélen leereszt egy arany ládát. Benne véletlenül egy különleges fegyver van (30 mp-ig tartható, egyszer dobható; a robot-játékosok is versenyeznek érte): a jobb karral célozva oda kell dobni, ahová akarod, és ahol földet ér (vagy eltalál valakit), ott csap le. A dobót nem éri, a csapattársat csak baráti tűznél. ☄️ **Armageddon** – 6,5 mp meteoreső az egész pályán, a meteorok közel fele az ellenfelekre céloz, köztük nagyok is; a végén egy óriásmeteor csapódik oda, ahová dobtad (szűkülő kör jelzi, el kell futni); ⚡ **Villámvihar** – 6 mp-ig villámok követik az ellenfeleket, lecsapás előtt 0,3 mp-cel megállnak (ekkor kell irányt váltani), az átjárható polcokon átcsapnak, a közel állókra átugranak, a végén egyszerre mindenkire lecsapnak; tömör bútor alatt nem érnek el; 🌀 **Fekete lyuk** – 5 mp-ig a becsapódás fölött beszívja a közelieket, a közepén sebez, a végén szétlöki őket.

- Újraéledés után 3 mp védelem, de aki közben támad, elveszti.
- **Üzenetek:** meccs közben minden közlemény (hullám, esemény, különleges fegyver, láva, utolsó perc) a jobb felső sarokban jelenik meg, a kép közepe szabad marad; csak az indulás előtti visszaszámlálás van középen.
- **Utolsó perc:** ha van időkorlát, az utolsó percben a kép két széléről piros halálzóna szűkül a pálya közepe felé, és sűrűbben jön a láda. Újraéledni csak olyan helyen lehet, amit 7 mp-en belül nem ér el a zóna vagy a láva. Ha lejár az idő, az életek száma dönt.
- **Baráti tűz** (Cél és idő › További: „Lövés talál”, alapból bekapcsolva): a csapattársadat is eltalálod, és a saját gránátod, visszapattanó lézered téged is. Kikapcsolva csak az ellenfelet. Csapattárs vagy saját magad kiütéséért nem jár pont.
- **Karácsony 🎄** (a Játékosoknál jobb fent kapcsolható, megjegyzi): mikulássapka a figurákon, halk hóesés a háttérben, a lobbi címe „Boldog karácsonyt!”.
- **Lassított felvétel:** a meccset eldöntő kiütésnél (zászlórablásban a döntő zászlónál, király a dombon a győztes pontnál; az idő lejártakor nincs) másfél másodpercre lelassul a játék, a kép elsötétül, csak a kiütés helye világos, és tompán szól a hang. Utána jön a visszajátszás, és csak azután az eredménytábla.
- **Legjobb jelenetek 🎬:** a meccs végén, a győztes 3 mp-es látványos tánca után legfeljebb 5 jelenet időrendben, a végén a döntő pillanattal. A kamera a fegyverre közelít, lassítva követi a lövedéket vagy a kardot az áldozatig, és az ütésnél megáll egy pillanatra. Az egymás utáni kiütések egy jelenetbe kerülnek, mindegyik kiemelve. Egy jelenet 4–8 mp, sorozatnál legfeljebb kb. 10. Ha akad vicces (öngól, saját gránát, banánhéj, kölcsönös kiütés, kitáncolt a pályáról…), abból is bekerül egy. Csak az kerül be, ami elég látványos: dupla és tripla kiütés, ugrásból lecsapás, távoli találat, tánc közbeni vagy saját magát ért kiütés, gól, zsákolás, távoli kosár, zászlórablás… (a pontozás: `src/plays.ts`, a mérce: `BAR`). Ha kevés ilyen volt, a következő legjobbakkal egészül ki, hogy három legyen; ugyanolyan feliratú jelenetből (gól, kosár kivételével) legfeljebb három kerül be. X: következő jelenet, OPTIONS / Enter / ○: egyből az eredmény. Bármelyik menüben jobb fent kikapcsolható; olyankor csak a döntő pillanat megy. A játék nem képeket, hanem rajzutasításokat vesz fel (egy kocka 3–5 kB), ezért közelítve is éles; az eredménytáblánál mindent elenged.
- **Kiütés jóváírása:** a kiütés annak jár, aki az ellenfelet utoljára eltalálta (6 mp-en belül). Ha a találat után az ellenfél már magához tért (1 mp-ig stabilan állt a földön), a későbbi leesése a sajátja: nem jár érte pont.

## További játékok
- **Kiütésgyűjtés:** végtelen élet, minden kiütés egy pont. Aki (vagy amelyik csapat) előbb eléri a célt (alapból 10), nyer.
- **Király a dombon:** a világító zónában egyedül (vagy csak a csapatoddal) állva minden másodperc egy pont. Ha többen vannak benne, senki sem kap pontot. A zóna 25 mp-enként odébb ugrik. Cél alapból 30 mp.
- **Zászlórablás:** minden csapatnak saját bázisa és zászlója van. Az ellenfél zászlóját a saját bázisodra kell vinni, miközben a tiéd otthon van. Ha a vivőt kiütik vagy meglökik, a zászló leesik (ha a képből esik ki vagy lávába, rögtön hazakerül); a gazdája megérintve hazaviszi, magától 10 mp után megy haza. A bázisok helye minden körben változik. Cél alapból 3 zászló.
- **Hógolyócsata:** életekkel, de mindenkinél csak hógolyó van, láda nincs. Itt a hógolyó nem sebez. Minden találat jobban átfagyaszt (kék lesz, lassul), és annál messzebb repül a következő találattól és lökéstől. Csak lelökéssel lehet kiesni.
- **Kardpárbaj:** életekkel, mindenkinél kard, ami nem törik el, le sem jár, és eldobni sem lehet; láda nincs. Az utolsó percben itt is szűkül a pálya.
- **Lökdösődés:** életekkel, fegyver és láda nélkül: csak lökés és becsúszás. Pereme, polca legyen a pályának, mert csak leeséssel lehet kiesni; az utolsó percben itt is szűkül a pálya.

## Ügyesség

Fegyver és láda nélkül, a futásra, ugrásra, falugrásra épül; lökni (○) és becsúszni (□) itt is lehet.

- **⭐ Csillagvadászat:** egy csillag jelenik meg, inkább magasan és a játékosoktól távol, mindig olyan helyen, ahová el lehet jutni. Aki elsőként megérinti, 1 pontot kap; a következő csillag helye előtte 1 mp-ig villog. Minden 5. csillag arany, 3 pontot ér. Ha 25 mp-ig senki sem éri el, odébb ugrik. Végtelen élet, cél alapból 10 pont; csapatban a csapat pontjai adódnak össze.
- **🥔 Forró krumpli:** a visszaszámlálás után egy véletlen játékosnál ketyegni kezd a bomba (10–16 mp, a pontos idő nem látszik: a kanóc fogy, a ketyegés gyorsul). A kezében tartja, és érintéssel adja tovább; aki kapta, 0,8 mp-ig nem adhatja tovább, aki átadta, 1,5 mp-ig nem kaphatja vissza (és az épp újraéledőnek sem adható). A bombás 15%-kal gyorsabban fut. Akinél felrobban, egy életet veszít, a közelieket ellöki a robbanás; 1,5 mp múlva új bomba jön. A leesés itt nem visz el életet (a bomba valaki máshoz kerül, legalább 4 mp-cel). Aki utoljára marad, nyer. Csak egyéniben (a Vegyes csapatban kihagyja).
- **🏀 Kosárlabda:** a pálya két szélén egy-egy palánk, a kettő közt nagyjából félúton labda (a nappali pályán oldalanként két kijelölt hely van, meccsenként véletlenül az egyik: balra a felső polc vagy a kályha fölött, jobbra a két jobb oldali polc valamelyikén; más pályán bárhol lehet. A labda minden alkalommal máshol, más szinten indul; gödörbe vagy polc alá nem kerül). A palánk és a gyűrű tömör: se a labda, se a játékos nem megy át rajta, a gyűrűbe csak felülről lehet beletalálni. Aki hozzáér, felveszi (labdával 10%-kal lassabb). ○ dob: ha nem célzol a jobb karral, magától a maga előtti palánkra ível (közelről többnyire bemegy, messziről ritkábban); célozva arra dob, amerre a kar mutat. Kosár 1 pont, zsákolás (felülről beleugrani a labdával) 2 pont, hatféle mozdulattal (köztük láb között átvéve, körbefordulva és szaltóból; egymás után sosem ugyanaz): felugrik, a csúcson hátrafeszül, lecsapja a labdát, és kileng a gyűrűn; nagyjából minden második zsákolásnál fel is húzza magát, ráejti a súlyát, ránt még egy kisebbet a gyűrűn, és hátralendülve engedi el. A test közben végig a gyűrű előtt marad. Meglökve, elgáncsolva vagy leesve elejti a labdát. Kosár után 1,5 mp múlva új labda jön. Cél alapból 7 pont. Egyéniben bármelyik palánkba dobhatsz; két csapatnál mindkettőnek saját palánkja van (a gyűrű a támadó csapat színében, felirattal).

- **⚽ Foci:** mindig két csapat (egyéni beállításnál is), a pálya két szélén egy-egy kapu a csapat színében, felirattal; a nappali pályán oldalanként két kijelölt hely van (a két bal és a két jobb oldali polc), meccsenként véletlenül az egyik; más pályán a játék választ olyat, ahová sok helyről be lehet rúgni. A háló és a kapu teteje tömör: a labda és a játékos is csak elölről jut be. A nagyon erős lövés hátralöki, akit eltalál. Ha a labda mögötted van, rúgáskor megfordulsz, és arra rúgod. Rúgás a levegőben: kapásból, ollózva, fejjel, csukafejessel, pörgésből vagy skorpiórúgással, a földön néha keresztlábbal vagy sarokkal (a mozdulat más, a hatás ugyanaz). A labda lepattan rólad: futva vezetheted, fejjel (felugorva) felütheted. Ha egy lövés a védőről pattan be, a gól a lövőé, nem öngól; ha a labda 5 mp-ig egy szűk helyen pattog, kirepül onnan. ○ rúg: ha nem célzol a jobb karral, és az ellenfél kapuja felé nézel, magától a kapura lő (erős, ívelt rúgás; ha kell, a bútor fölött; a kapu mögül nincs segítség); célozva arra rúg, amerre a kar mutat. Gól 1 pont, utána 1,8 mp múlva új labda középről. Cél alapból 5 gól. A játékosok a saját kapujuk előtt kezdenek és élednek újra.
- **Ha a labda (foci, kosár) elakad:** a kályha és a vitrin közti gödörből a trambulin dobja ki; a trambulin mellett nem pattan fel, csak odagurul (ahol a gödörben nincs trambulin, onnan magától repül ki, a helyét sárga nyilak jelzik). Arra repül, amerre ment. A kép két széléről visszapattan. Ha leesik a pályáról, fociban a kép alja visszadobja, szintén arra, amerre ment (lávánál nem), kosárban 1 mp múlva új jön a jelölt kezdőhelyre; ha olyan helyre kerül, ahová senki sem jut el (pl. bútor belseje), kb. 2 mp múlva; ha 8 mp-ig senki sem nyúl hozzá, akkor is.
- **🎨 Festés:** amerre futsz, a talaj a te (csapatod) színére fordul, falon csúszva a falat is fested; a másét átfestheted. A pont a befestett felület aránya (%). Időnként 🎨 festékbomba jelenik meg (15 mp-ig marad, eltűnés előtt villog): aki felveszi, ○-val eldobhatja (jobb karral célozva), és ahol leér, ott nagy kört fest; ha meglökik, elejti. Aki leesik, annak egy foltja visszaszürkül (életet nem veszít). Az idő végén a legtöbb festék nyer; az idő a Beállításoknál állítható (ha „nincs”, 3 perc). Egyéniben és csapatban is.
- **🪑 Székfoglaló** (csak egyéniben): a visszaszámlálás után szól a zene (4–8 mp, véletlen), mindenki ugrál. Amikor elhallgat, eggyel kevesebb szék jelenik meg, mint ahány játékos, egymástól távol, fénnyel jelölve (némítva is látszik: eltűnnek a hangjegyek, és felirat jön). Leülni a székre állva lehet, felállni ugrással; aki ül, azt le lehet lökni, és a helyére lehet ülni. Ha minden szék foglalt, 1 mp múlva vége a körnek (legkésőbb 9 mp után). Aki hamarabb ült le, több pontot kap (négyen 3, 2, 1), aki lemaradt, semmit. Senki sem esik ki. Cél alapból 15 pont. Itt a fenyegető végjáték-zene nem szólal meg.
- **🎁 Ajándékgyűjtés:** ejtőernyős ajándékok esnek az égből, a saját (csapat) színű zsákba kell vinni őket: ez 1 pont. Egyszerre egy lehet valakinél (vele kicsit lassabb); meglökve, elgáncsolva, leesve elejti. Más zsákjából is lehet lopni: üres kézzel 0,8 mp-ig mellette állva (az ő pontja csökken, a tiéd akkor nő, ha haza is viszed); utána a zsák 3 mp-ig védett. A saját zsák közelében kezd és éled újra mindenki. Cél alapból 10 ajándék.
- **🧊 Fagyos fogócska** (csak egyéniben): körökben megy, és egy körön belül nem cserélődik a fogó; a meccs végéig mindenki ugyanannyiszor az (alapból egyszer, állítható 3-ig). Minden kör új helyről, visszaszámlálással indul, kiírja, ki a fogó: jégkorona van a fején, hideg fény veszi körül, és dérnyomot hagy. Kicsit gyorsabb a többieknél. Akihez hozzáér, vagy akit a jeges csapásával (a lökés gomb, másfél testhossznyira ér előre) eltalál, jégtömbbe fagy (utána 1 mp-ig nem fagyaszthat újra); a társai kiolvasztják, ha fél mp-ig mellette állnak, utána 2 mp-ig nem fagyasztható. A kör 30 mp-ig tart, vagy amíg mindenki meg nem fagyott. Hárman a jég 3 mp alatt magától is felenged; ketten 2,2 mp alatt, és ott a kör mindig végigmegy (20 mp). 1 pont jár fagyasztásért és kiolvasztásért, 2 annak, aki a kör végén nincs megfagyva; ha mindenki megfagyott, a fogó 1–3 ráadást kap (minél gyorsabb volt, annál többet). Aki leesik, fagyva jön vissza. Külön időkorlátja nincs.

## Együtt a robotok ellen
- **🤖 Hordák:** mindenki egy csapatban, a robotok ellen (egymást nem lehet eltalálni). A robotok hullámokban érkeznek; ahol jönnek, ott előtte 1 mp-ig fénycsík villog. Lassan épül fel: minden hullámban többen vannak (a játékosszámhoz igazítva; 4 játékos, Közepes: 2, 3, 4, 5, 6 …). Egyszerre az 1. hullámban 2 robot lehet kint, utána hullámonként eggyel több, legfeljebb 1 + játékosszám (max. 5). A fegyveres robotok a nehézségtől függően az 5./4./3. hullámtól jönnek, később erősebb fegyverekkel. Két hullám között 5 mp szünet, ládák jönnek, és aki kiesett, 1 élettel visszatér.
  - **Felélesztés:** akinek elfogyott az élete, annak a helyén halvány jel marad („Állj mellé!”). Ha egy társa 2,5 mp-ig mellette áll, ott feléled 1 élettel (ha a társ ellép, a kör lassan visszafogy). Ha mindenki kiesett, vége.
  - **Nehézség** (Cél és idő, „Robotok”): Könnyű / Közepes / Nehéz – a célzás pontossága, a reakcióidő, a létszám, az életerejük (45 / 60 / 85 a játékosok 100-ával szemben), és hogy mikortól hoznak fegyvert.
  - **Rekord:** az eredménytábla mutatja, hányadik hullámig jutottatok, és nehézségenként megjegyzi a legjobbat.
  - A robotok csak akkor lőnek, ha rálátnak a célpontra és lőtávon belül van; reakcióidővel, rövid sorozatokban, köztük pihenővel (fegyverenként más tempóban, mint egy ember), távolabbra egyre pontatlanabbul, a társukon át nem lőnek, a buborékpajzsra sem. Ládát nem vesznek fel, és a lökésük nem üti ki a fegyvert a kezedből; de ha te löksz meg egyet, elejti a fegyverét, és felveheted.
- **🚩 Zászlóvédés:** a ti zászlótok a pályán áll, a robotok el akarják vinni a kapujukba (villódzó ellipszis a pálya másik felén; a robotok is onnan jönnek). A zászlót vivő robot lassabban fut. Ha leütitek vagy meglökitek a vivőt, a zászló leesik: megérintve hazakerül (magától 10 mp után). Ha a robotok háromszor elviszik, vesztettetek; ha kitartotok az idő végéig, nyertetek. A játékosok a zászló közelében élednek újra.
- **🛡️ Területvédés:** egy világító zónát kell megtartani (nem ugrik odébb). Ha csak robot áll benne, nekik megy az idő: ha összesen 30 mp-ig az övék, vesztettetek; ha játékos is bent van, nem számít. A játékosok a zóna közelében élednek újra.
- A két védekezős játékban az időkorlát a Cél és idő lépésben állítható (ha „nincs”, 3 perc). A robotok itt is hullámokban jönnek, de folyamatosan, és egyszerre eggyel kevesebb, mint a játékosok (legalább 2; az elején kevesebb, mint a Hordákban); minden harmadik robot vadász (a játékosokat üldözi), a többi a célért megy. A felélesztés ugyanúgy működik, és ha mindenki kiesett, vége.
- Ha egy robot elakad (pl. olyan helyre esett, ahonnan nem jut ki), 6 mp után kiteleportál, és máshol jön helyette másik.
- Az együttműködős játékok a Vegyesben nem szerepelnek.

## Kiegészítők
- **🌋 Láva** (Cél és idő › További; bármelyik játékhoz bekapcsolható, a gyakorlás kivételével): a beállított idő után (rögtön, 1, 2, 3 vagy 5 perc) alulról lassan emelkedik a láva, előtte felirat figyelmeztet. Aki beleér, életet veszít. Életes játékban kb. 100 mp alatt a legfelső platformot is elönti; pontos játékban (kiütés, domb, zászló) a pálya félmagasságáig ér, és ott megáll. A domb és a zászlók bázisa a láva fölött marad, az újraéledés is.
- **Káosz-kapcsolók** (Cél és idő › További, bármelyik játékhoz, többet is lehet): 🌙 **Hold** – kis gravitáció, nagy ugrások; 🧊 **Jég** – csúszós talaj, nehéz megállni; 🎈 **Óriásfej** – nagy fej, nagyobb célpont; 🐭 **Törpék** – mindenki kicsi; 🎲 **Események** – 30 mp után kb. percenként véletlen esemény: földrengés (6 mp), fegyvereső, 20 mp holdugrás vagy jégpálya.
- Ha lejár az idő, a pontok (vagy életek) döntenek. Az átfagyás a többi játékban is működik a hógolyóval.

## Fejlesztés
```
npm install
npm run dev     # helyi szerver
npm run build   # kész változat a dist/ mappába
```
Kiegyensúlyozáshoz gépi játékosokkal szimulált meccsek (ugyanaz a gépi játékos, mint a Hordák robotja):
```
tools/run.sh n=20                  # 4 játékos, mindenki mindenki ellen, 4 tesztpályán
tools/run.sh n=20 teams=0,0,1,1    # 2v2
tools/run.sh n=20 teams=0,1 time=3 # 1v1, 3 perc
tools/run.sh n=10 game=horde teams=0,0 diff=easy  # Hordák két gépi játékossal
```
A `claude/laughing-fermi-n7wtly` branchre pusholva a GitHub Actions automatikusan élesít.

## Hangok és zene
Mind CC0 (közkincs), kivéve ahol más szerepel. Forrás: OpenGameArt.org.
- Hanghatások: rubberduck (100 CC0 SFX 1–2, 75 CC0 breaking/falling/hit, 100 CC0 metal and wood, 25 CC0 bang/firework), artisticdude (swishes), starninjas (sword, sword clash), Kenney (Interface Sounds, Jingles), yd (War on Water: repülő, helikopter), qubodup (jump landing, snow steps), jumbosizedfish (toy shotgun, fegyverfelvétel), aeva (boing), joth (Chunky Explosion). A csillag hangja saját készítésű.
- Pisztoly- és puskalövés: „Gunshot sounds” – © 2009 Vincent Sevedge (tabasco), **CC-BY 3.0**.
- Zene: scribe – Adventuring Song (lobbi); cynicmusic – Awake! (Megawall) és Battle Theme A (meccs); Juhani Junkala – Epic Boss Battle (végjáték); Cleyton Kauffman – Children's March Theme (eredményhirdetés); mintodog – Racing Game Result (kupa győztese). Mind CC0.
