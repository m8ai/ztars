# ztars ✨

**Sterne, Sternbilder und Planeten am Himmel entdecken – für Kinder und Erwachsene.**

👉 **Live-Version:** https://m8ai.github.io/ztars/

ztars zeigt dir den Sternenhimmel so, wie er gerade über deinem Standort steht. Tippe auf einen Stern, ein Sternbild oder einen Planeten und erfahre etwas darüber – mit einer Erklärung für Kinder und einer zum Weiterlesen.

## Funktionen

- **Dein Himmel, jetzt:** über 5.000 Sterne (alles, was man mit bloßem Auge sieht), berechnet für deinen Standort und die aktuelle Uhrzeit
- **Sternbilder:** alle 88 mit deutschen Namen – wahlweise als **Linien** oder als **Figuren** (gezeichnete Bilder wie Bär, Löwe, Jäger). Der Knopf in der Leiste wechselt Linien → Figuren → Aus. Im Linien-Modus erscheint beim Antippen die Figur des gewählten Sternbilds.
- **Sonne, Mond und Planeten:** Die Positionen werden live berechnet, der Mond mit seiner aktuellen Phase
- **Nebel & Galaxien:** alle 110 Messier-Objekte, zum Beispiel die Andromeda-Galaxie, der Orionnebel und die Plejaden
- **Erklärungen:** zu jedem Objekt eine Info-Karte mit „Für Kinder“ und „Mehr wissen“. Dort steht auch, ob das Objekt gerade zu sehen ist und wann es auf- oder untergeht.
- **Suchen & Entdecken:** Katalog mit Suche. Ein goldener Pfeil zeigt, wo das gesuchte Objekt steht. Entdeckte Sternbilder werden gesammelt (x von 88).
- **Handy-Modus:** Halte das Handy in den Himmel, und die Karte folgt per Kompass und Lagesensor.
- **Zeitreise:** Mit Stunden, Tagen oder einem frei gewählten Datum siehst du, wie sich der Himmel dreht.
- **Einstellungen:** Standort (GPS, Stadt oder Koordinaten), Rotlicht-Modus für die Nachtsicht, Milchstraße, Sternnamen, Anzahl der Sterne

Einstellungen und Fortschritt werden im Browser gespeichert (localStorage).

## Bedienung

| Geste | Wirkung |
|---|---|
| Wischen / Ziehen | umschauen |
| Zwei Finger / Mausrad | zoomen |
| Antippen | Info-Karte zum Stern, Planeten, Nebel oder Sternbild |
| Pfeiltasten, `+` / `-` | umschauen und zoomen am Computer |

> **Handy-Modus auf dem iPhone:** Beim ersten Einschalten fragt Safari nach dem Zugriff auf „Bewegung & Ausrichtung“. Diese Freigabe ist nötig. Der Kompass funktioniert nur über HTTPS, also in der Live-Version.

## Lokal starten

Die App ist rein statisch (HTML, CSS, JavaScript) und kommt ohne Build-Schritt, Backend und externe Abhängigkeiten aus.

```bash
git clone https://github.com/m8ai/ztars.git
cd ztars
python3 -m http.server 8000
# dann http://localhost:8000 im Browser öffnen
```

Du kannst auch `index.html` direkt per Doppelklick öffnen. Standort und Handy-Modus brauchen aber einen Server (`localhost` oder HTTPS).

## Aufbau

```
index.html              Seite mit allen Panels
css/style.css           Gestaltung (Dark Mode, mobil zuerst)
js/astro.js             Astronomie: Zeit, Präzession, Planeten, Mond, Auf-/Untergang
js/catalog.js           Katalog und Suche über alle Objekte
js/sky.js               Zeichnen des Himmels (Canvas, stereografische Projektion)
js/orientation.js       Handy-Modus (DeviceOrientation, Kompass)
js/app.js               Bedienung, Info-Karten, Zeitreise, Einstellungen
js/data/sky-data.js     Sterne, Sternbilder, Messier-Objekte, Milchstraße (generiert)
js/data/texts.js        eigene deutsche Erklärtexte
js/data/figures.js      Ankerpunkte der Sternbild-Figuren (generiert)
assets/                 App-Icon
assets/figures/         Sternbild-Figuren (WebP)
tools/build-data.mjs    Skript, das sky-data.js aus den Rohdaten erzeugt
tools/build-figures.py  Skript, das die Figuren aus Stellarium aufbereitet
```

## Daten & Genauigkeit

- Sterne, Sternbildlinien, Grenzen und Messier-Katalog stammen aus [d3-celestial](https://github.com/ofrohn/d3-celestial) von Olaf Frohn (BSD-3-Clause), auf Basis von Hipparcos und dem Yale Bright Star Catalogue.
- Die Sternbild-Figuren sind Illustrationen von Johan Meuris aus [Stellarium](https://github.com/Stellarium/stellarium) (Free Art License 1.3), eingefärbt und über je drei Ankersterne an den Himmel gelegt.
- Die Planetenpositionen werden mit den Bahnelementen von E. M. Standish (JPL) berechnet, der Mond mit einer gekürzten Reihe nach J. Meeus. Die Genauigkeit liegt bei Bruchteilen eines Grades und reicht damit gut für eine Himmelskarte. Die Planetenformeln gelten für 1800–2050.
- Die Präzession der Erdachse wird berücksichtigt, Lichtbrechung am Horizont nicht.

## Lizenz

Sterndaten: BSD-3-Clause (d3-celestial). Sternbild-Figuren: Free Art License 1.3 (siehe `assets/figures/LIZENZ.md`). Für App-Code und Texte ist noch keine Lizenz festgelegt.
