# Blokový vesmír — interaktívna vizualizácia

Keď sa pohyb v dvoch rozmeroch zmení na statickú geometriu v troch.

**Živá stránka:** https://tw9mini.github.io/blokovy-vesmir/

## Čo to je

Jednostránkový Three.js experiment, ktorý krok za krokom ukazuje, ako z
dvojrozmerného sveta pohybujúceho sa v čase vznikne blokový vesmír
(block universe) — štvorrozmerná „kocka“, v ktorej je celá história
naraz prítomná ako geometria. Dvojrozmerný svet je tentoraz **galaxia**:
v jej strede leží čierna diera a okolo nej krúži **pole hviezd**
(prednastavených 220, slider 60–400), každá hviezda so svojimi planétami.
**Mierka je jednotná** — rovnaké mapovanie AU → stránková polosi platí pre
všetky sústavy od jadra po okraj galaxie, takže pomenované sústavy aj pole
hviezd tvoria jeden celok.

Trubicu v čase necháva **každé** teleso: hviezdy poľa aj pomenovaných sústáv,
ich planéty a rovnako aj čierna diera — tá je v strede statická, takže jej
svetová čiara nie je skrutka, ale **zvislý stĺp priamo v osi bloku**
(žiarivý emissive stĺp orezávaný tou istou rovinou ako ostatné trubice).
Planéty poľa sú hladké helixovky so dostatočným počtom krokov (~7 na obeh),
takže závitovky pôsobia plynulo, nie hranato.

## Ako to funguje

Úvod má šesť kapitol (72 s, dá sa preskočiť):

1. **01 / 06 — Galaktická rovina** — celý vesmír v dvoch rozmeroch: čierna
   diera v strede, pole hviezd na obežných dráhach okolo nej.
2. **02 / 06 — Zastavený okamih** — jedna ohraničená „karta“ = celý vesmír v jednom čase.
3. **03 / 06 — Skladanie snímok** — statické karty ako balíček: na každej
   sú telesá posunuté podľa okamihu jej snímky, medzi kartami sú medzery.
   Žiadne trubice tu ešte nie sú.
4. **04 / 06 — Spojitý časopriestor** — nekonečne veľa plynulo naskladaných
   kariet sa mení na súvislé svetové trubice; každá hviezda je skrutka
   okolo čiernej diery a jej stĺpa.
5. **05 / 06 — Blokový vesmír** — celá história je jeden statický geometrický blok.
6. **06 / 06 — Zakrivené svetové čiary** — ponor k Slnku: aj jeho svetová
   čiara je zakrivená, galaxia je jedna špirála v čase.

Po úvode sa spustí interaktívny režim:

- slider **Časový okamih** odhaľuje históriu po zvolený čas (orezávacia rovina)
- **PIP** vpravo dole ukazuje zodpovedajúci 2D rez galaktickej roviny
- slider **Hviezdy** (60–400) mení hustotu poľa hviezd; pole je deterministické
  (rovnaký index = rovnaká hviezda), takže sa pri posuve nepremiešava
- slider **Rýchlosť času** mení tempo simulácie (0.25×–6×)
- prepínače **Dráhy / Stopy / Menovky / Galaxia / Žiara**
- preset kamery **Galaxia / Sústava** a režim **Sledovať** (sústava alebo jadro)
- myš otáča scénu, koliesko približuje, dvojklik vycentruje; extremy zoomu
  0.8–760 jednotiek — od kotúča planéty po celú galaxiu s blokom, hmla sa
  prispôsobuje vzdialenosti, aby diaľkový záber nezahmlieval

## Fyzika

Poloha každého telesa je analytickou funkciou času — žiadne integrovanie
stavu, takže uzávery svetových trubíc presne sedia v rovine rezu.

- **Vnútri hviezdnej sústavy:** Keplerova elipsa s reálnou excentricitou
  planét (Merkúr 0.206, Mars 0.093, …) a periodom z tretieho Keplerovho
  zákona `T = a^1.5`. Keplerova rovnica `M = E − e·sin E` sa rieši Newtonovou
  iteráciou; hviezda leží v ohnisku elipsy, nie v jej strede.
- **Galaktická škála:** plochá rotačná krivka (obehová rýchlosť ≈ konštantná
  s polomerom), teda uhlová rýchlosť klesá s r — sústavy sa za slider časom
  navzájom šmýkajú a tvoria špirálový vzor. Galaktické častice sa točia tou
  istou krivkou priamo vo vertex shaderi.
- **Časové osi:** slider [0,1] = 20 simulovaných rokov vnútri sústavy.
  Zachováva sa **pôvodná mierka času** — 48 jednotiek na 9 rokov (≈ 5.33 j/rok) —
  takže 20 rokov rozťahuje blok na výšku 107 jednotiek: dlhšie trajektórie
  pri nezmenenej priestorovej mierke, nie natlačené závitovky do rovnakej
  dĺžky. Prehrávanie času drží pôvodný rate (~0.675 r/s pri ×1). Rozlíšenie
  trubíc planét sa počíta z obežnej doby (~9 krokov na obeh), takže sa závitovky
  nelamajú na kusy. Galaktický obeh je na tú istú os zkomprimovaný, aby bol
  šmyk viditeľný.
- **Úvod:** 2D fáza plynie prirodzenou rýchlosťou bez trubíc a stôp — ako
  normálne plynutie času. Odhalenie bloku odspodu nahor je strih orezávacej
  roviny pri zmrazenom čase rezu, takže scéna sa pri ňom neotáča.
- **Čierna diera:** v 2D vesmíre je to kotúč v galaktickej rovine (čierny disk,
  fotónový prstenec, akrečný disk vo shaderi — žiadna guľa); jej svetová čiara
  je statická, teda zvislý žiarivý stĺp v osi bloku s prstencovým uzáverom v
  rovine rezu. Stĺp sídli vo vlastnej skupine scény, takže prežije aj každú
  prestavbu trubíc, a je orezávaný tou istou rovinou ako všetky ostatné trubice.

## Štruktúra

Bez buildu a bundlera — čisté ES moduly obslúžené cez HTTP:

```
index.html      DOM, CSS, import map, bootstrap
js/i18n.js      SK/EN texty (kapitoly, ovládanie, mená telies)
js/physics.js   Keplerov solves, galaktické dráhy, polohy telies
js/visuals.js   renderer, kamera, bloom, galaxia, čierna diera, hviezdy
js/block.js     svetové trubice, karty, orezávacia rovina, PIP
js/main.js      stavový automat, choreografia úvodu, HUD, slučka
```

## Spustenie lokálne

Stránka potrebuje HTTP (kvôli ES modulom a import mapám), nie `file://`:

```sh
python3 -m http.server 8000
# -> http://localhost:8000/
```

Pre E2E/ladiace skripty exponuje stránka hook `window.__bv`
(scéna, kamera, stav, `seek(t)` na preskok úvodu).

## Technika

- three.js 0.164.1 cez CDN import map (žiadne `node_modules`)
- post-processing: `UnrealBloomPass` + `OutputPass` s ACES tone mapping;
  bloom je **defaultne vypnutý** (žiara scénu zahmlieva), prepínač **Žiara**
  ho zapne aj vypne za behu
- svetové trubice sú orezané jednou vodorovnou rovinou (`clippingPlanes`),
  takže odhaľovanie času je skutočný orez geometrie, nie animácia
- trubice poľa (stovky telies) sú zliaté do dvoch geometrií s vertex colors
  (hviezdy + planéty) a jedného zliatého uzáveru — monumentálne pole bez
  stoviek draw callov; žiara hviezd je v jasnosti vertex colors, nie v
  samostatných sprite-och
- balíček kariet má pevnú medzeru (5 jednotiek); každá karta nesie statické
  bodky telies (glow pointsy) posunuté podľa svojho okamihu — trubice vznikajú
  až v štvrtej kapitole, nie pri skladaní
- pozadie je čierne a prázdne: žiadna hviezdna obálka ani hmla, aby dvojrozmerný
  vesmír nepôsobil, akoby ležal v trojrozmernom priestore
- plyn galaxie: 5 200 častíc s diferenčným obehom vo vertex shaderi;
  spirálne ramená cez logaritmickú špirálu (rovnaká krivka ako hviezdy)
- `window.__bv` ladiaci hook (viac vyššie)