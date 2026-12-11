# Video 3D Anaglifo

Guarda i video 3D (**Side-by-Side** e **Top-Bottom**) in **anaglifo rosso/ciano** con gli occhialini rosso-ciano, con profondità, zoom e colori regolabili. Gratuito, senza raccolta di dati.

Contiene due strumenti:

| Strumento | A cosa serve |
|---|---|
| [`extension/`](extension) | Estensione per Chrome / Edge / Brave: trasforma in 3D i video dei siti web (es. YouTube) |
| [`player/player3d.html`](player/player3d.html) | Player locale: apri un file video dal PC (basta un doppio clic) |

## Funzioni
- Formati: Side-by-Side, Top-Bottom, 2D
- Profondità da -30% a +30%, anche su un solo occhio, con scambio occhi
- **Transizione graduale**: a ogni avvio o salto nel video la profondità riparte da 0 e sale fino al livello scelto (di base 10 s), per abituare l'occhio
- Zoom e spostamento del fotogramma
- Colore (saturazione), contrasto, gamma, luminosità
- 4 tipi di anaglifo: Dubois, colore, grigio, rosso/blu

## Installer per Windows (consigliato)
1. Vai su [**Releases**](../../releases/latest) e scarica **`Video3D-Setup.exe`**.
2. Fai doppio clic. Se Windows mostra *"Windows ha protetto il PC"* (l'installer non è firmato digitalmente), premi **Ulteriori informazioni → Esegui comunque**.
3. Compare l'icona **Player 3D** sul desktop: aprila e trascina dentro un video 3D.
4. Alla fine l'installer ti chiede se vuoi anche l'estensione per i siti web: rispondi Sì e segui i passi sotto (Chrome non permette di installarla in automatico fuori dal Web Store).

Non servono diritti di amministratore. Si disinstalla da *Impostazioni → App installate → Video 3D Anaglifo*.

## Installare l'estensione (Chrome, Edge, Brave)
1. Scarica il repository: **Code → Download ZIP** (oppure la [Release](../../releases)) e decomprimilo.
2. Apri `chrome://extensions` (su Edge `edge://extensions`).
3. Attiva **Modalità sviluppatore**.
4. Premi **Carica estensione non pacchettizzata** e scegli la cartella `extension`.
5. Fissa l'icona rosso/ciano nella barra (icona puzzle).

### Uso
1. Apri una pagina con un video 3D e **ricaricala (F5)** la prima volta.
2. Premi l'icona dell'estensione oppure **Alt+3**.
3. Nel pannello scegli il **formato** (si parte sempre da 2D) e regola la profondità.

Scorciatoie: `Alt+3` on/off · `Alt+←/→` profondità (con Shift passo più grande) · `Alt+H` mostra/nasconde il pannello.

Se la scorciatoia non funziona, assegnala da `chrome://extensions/shortcuts`.

## Usare il player locale
Apri `player/player3d.html` nel browser e trascina dentro un video (oppure premi **O**).
Tasti: `Spazio` play/pausa · `← →` profondità · `↑ ↓` avanti/indietro 5 s · `PagSu/PagGiù` 30 s · `, .` un fotogramma · `S` scambia occhi · `M` formato · `A` tipo anaglifo · `F` schermo intero · `H` aiuto.
Il browser legge solo alcuni formati (MP4/H.264, WebM). Per altri, converti prima con `ffmpeg`:
```
ffmpeg -i ingresso.avi -c:v libx264 -crf 18 -c:a aac uscita.mp4
```

## Limiti
- I video protetti da **DRM** (Netflix, Prime Video, ecc.) non sono accessibili e restano neri.
- Un video **2D normale non diventa 3D**: serve un video già girato in 3D.
- L'anaglifo rosso/ciano non rende tutti i colori (soprattutto i rossi): è un limite della tecnica.
- Interfaccia solo in italiano.

## Privacy
Nessun dato viene raccolto o inviato. I fotogrammi sono elaborati in locale nel browser. Le impostazioni sono salvate solo sul tuo computer (`chrome.storage`).

## Licenza
MIT, vedi [LICENSE](LICENSE).

## Novità 1.3.0
- **Zoom e spostamento indipendenti per ogni scheda**: ingrandire un video non cambia gli altri video aperti. Profondità, colori e formato restano comuni.
- **Barra dei comandi** sull'immagine ingrandita: pausa, posizione nel video e tempo (compare muovendo il mouse).
- Con l'immagine ingrandita: **spazio** o **K** = pausa, **frecce ← →** = indietro/avanti 5 secondi.
- **Doppio clic** sull'immagine = vista azzerata (zoom 1, centrata).

## Novità 1.2.0
- **Zoom che ingrandisce tutto**: con lo zoom il riquadro 3D esce dal riquadro del video e cresce fino a coprire tutta la finestra del browser (utile con gli Short verticali); solo oltre la finestra l'immagine viene tagliata. Zoom massimo 8x.
- **Rotella del mouse** sopra il video: zoom avanti e indietro verso il punto del mouse (la pagina non scorre).
- **Trascina col mouse** per spostarti nell'immagine ingrandita, senza bordi neri.
- **Clic** sull'immagine ingrandita: pausa / riprendi.

## Novità 1.1.0
- Funziona su tutti i siti e negli iframe (permesso "tutti i siti").
- Trova i video anche dentro Shadow DOM.
- Video di altri domini senza CORS: l'estensione abilita la lettura e ricarica il video dallo stesso punto.
- Posizionamento corretto con video trasformati via CSS; schermo intero del solo `<video>` gestito.
- Icona `?` se nella pagina non c'è nessun video. Restano esclusi i video con DRM e le pagine `chrome://`.
