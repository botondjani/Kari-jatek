# Kari-játék – terv (MVP)

Projektorral falra vetített, 2D-s, pálcikaemberes verekedős platformjáték, amit legfeljebb 4-en játszanak PS4-es kontrollerrel.
A valódi bútorok (asztal, szekrény, képkeret) teteje lesz a pálya.

## Alapfeltételek
- Windows laptop, Chrome. A projektor HDMI-n megy, kiterjesztett asztalként. A játék a projektoron fut, teljes képernyőn.
- **Fekete háttér.** A valódi fal és a bútorok látszanak, csak a játékelemek világítanak.
- Nincs backend. Böngészős alkalmazás (PWA), offline is működik, a beállításokat a böngésző tárolja (localStorage).
- A felület magyar. A grafika egyszerű: neonszínű pálcikaemberek.

## Konfigurátor
- Egérrel közvetlenül a kivetített képen dolgozol: **két kattintás = egy vonal**.
- Elemtípusok:
  - **Tömör platform**: telivonal.
  - **Átjárható platform**: szaggatott vonal. Alulról át lehet ugrani, lefelé (↓ + ugrás) le lehet esni róla.
  - **Fal**: függőleges vonal, falról ugráshoz.
  - **Kezdőpont** (opcionális; ha nincs, automatikusan választ a játék).
- A ferde vonal is megengedett, mert a projektor torzítása miatt a valódi vízszintes is lehet kicsit ferde a képen. A ~35°-nál laposabb vonalon lehet járni, a meredekebb falként viselkedik.
- A Shift lenyomásával a vonal vízszintesre vagy függőlegesre igazodik. Van visszavonás (Ctrl+Z), törlés, rács nélküli szabad rajzolás.
- Mentés név szerint (pl. „Nappali”), betöltés, JSON export és import.
- Tesztmód: egy karakter billentyűzetről azonnal kipróbálhatja a pályát.

## Irányítás (DualShock 4)
| Gomb | Funkció |
|---|---|
| Bal kar / D-pad | mozgás |
| Jobb kar | szabad célzás (elengedve: nézési irány) |
| X | ugrás (falnál: falugrás) |
| □ | lökés |
| R2 vagy ○ | fegyver használata |
| △ | fegyver eldobása |
| ↓ + X | leesés az átjárható platformról |
| Options | lobbiban indítás, meccs közben szünet |
| ○ (menüben) | lobbiban kilépés, szünetben/eredménynél vissza a lobbiba |

- Csatlakozás: a lobbiban X-et nyomsz, és megkapod a következő szabad színt. Csapatmódban ◀ ▶ a csapatváltás.
- **Rezgés**: találatkor, halálkor, robbanáskor (Gamepad API).
- **Fénycsík**: a kontroller a játékos színére vált (WebHID; egyszer kell engedélyezni kontrollerenként, USB-n és Bluetooth-on is).
- A billentyűzet fejlesztéshez és teszthez kell.

## Mozgás
Futás, változó magasságú ugrás (minél tovább nyomod, annál magasabb), „coyote time” (rövid türelmi idő a perem lelépése után) és ugrás-előre-nyomás, csúszás a falon, falugrás az ellenkező irányba. A cél, hogy feszes és jó érzésű legyen.

## Harc
- **Rejtett életerő** (nincs kiírva, a játék számolja). A találat sebez és **hátralök**; a sérülést csak egy rövid felvillanás jelzi. A halál után a test **darabjaira esik szét** (fizikás vonalszakaszok).
- Halál: ha az életerő elfogy, vagy kiesik a képből alul vagy oldalt. **A kép teteje nyitott**: aki felrepül, visszaesik.
- Újraéledés után 2 mp sebezhetetlenség (villog).
- **Lökés:** nem sebez, csak erősen lök. Rövid cooldownja van.
- **Fegyverek** (végtelen lőszer, cooldown):
  - Pisztoly: 3 találat öl, gyors.
  - Sörétes: szóródik, közelről azonnal öl, távolról gyenge, visszarúgás.
  - Gránát: ívben repül (a jobb karral célzod), időzítve robban, területre sebez és lök.
  - Hógolyó: soha nem öl meg, csak hátralök.
  - Kard: közelharc, azonnal öl.
- **Drop:** időnként átrepül egy repülő, és ledob egy ládát ejtőernyővel. Aki hozzáér, felveszi a véletlenszerű fegyvert, amivel lecseréli a régit.

## Játékmódok (MVP)
- **Mindenki mindenki ellen:** 3 élet, az utolsó túlélő nyer. Időkorlát (pl. 5 perc). Ha lejár, az nyer, akinek több élete maradt, egyenlőségnél a több kiütés dönt.
- **Csapat:** a lobbiban bárki bármelyik csapatba állhat (2v2, 3v1, 2v1, 1v1v2…). **Nincs friendly fire**: se a sebzés, se a lökés, se a robbanás nem hat a csapattársra.
- Állítható: életek száma, időkorlát.
- Eredményképernyő: helyezés, kiütések, halálok, majd „Új kör”.

## Hang
Hanghatások Web Audióval, programból előállítva (nincs szükség külső hangfájlokra): ugrás, lövés, robbanás, találat, szétesés, repülő. Zene később.

## Technika
- TypeScript + Vite, Canvas 2D. Saját egyszerű fizika: karakter és vonalszakasz ütközése, a szétesés Verlet-részecskékkel. Nincs külső fizikamotor, így pontosan hangolható.
- Fix lépésközű játékciklus (60 Hz), a kirajzolás független tőle.
- Koordináták a vetített kép arányában. Ha változik a felbontás, a pálya megmarad.

## Építési sorrend
1. **Alap:** projekt, teljes képernyő a projektoron, játékciklus, billentyűzetes karakter.
2. **Konfigurátor:** vonalak rajzolása, típusok, mentés és betöltés.
3. **Mozgás:** ütközés a vonalakkal, ugrás, falugrás, átjárható platform. *(Itt már ki lehet próbálni a falon.)*
4. **Kontrollerek:** 4 gamepad, lobbi, rezgés, fénycsík.
5. **Harc:** lökés, életerő, kiesés, szétesés, újraéledés, életek.
6. **Fegyverek és drop:** repülő, ejtőernyős láda, 5 fegyver.
7. **Módok:** mindenki mindenki ellen, csapat, időkorlát, eredményképernyő, magyar HUD.
8. **Hang és csiszolás:** hanghatások, képernyőrázás, effektek, hangolás.
9. **Telepítés:** PWA (offline), GitHub Pages (nyilvános repó).

## MVP sikerkritériumok
- Kevesebb mint 2 perc alatt bejelölhető egy pálya, és a karakterek pontosan a valódi bútorok tetején állnak.
- 4 PS4 kontroller egyszerre működik, rezeg, a fénycsík a játékos színét mutatja.
- Mindenki mindenki ellen és csapatmód is végigjátszható, és a csapattárs nem sebezhető, nem lökhető.
- Stabil 60 FPS a laptopon.

## Később (nem MVP)
- Telefonos irányítás: QR-kód, böngészős virtuális kontroller, WebRTC-kapcsolat egy ingyenes internetes közvetítőn (PeerJS) át; nincs saját backend. A bemenetkezelést már az MVP úgy építi fel, hogy a telefon később csak egy új bemenetforrás legyen.
- Tüske, ugródeszka és más pályaelemek.
- Csak kiütésre menő mód (TDM) és további játékmódok.
- Zene, karakterválasztás, gépi ellenfél.
