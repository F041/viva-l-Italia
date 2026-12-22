// Qualità automatica del minigioco: si parte dal massimo e si scende di un gradino finché la partita è fluida.
// Le ombre non si spengono mai: servono a capire dove ci si può nascondere.
// nitidezza: quota dei pixel dello schermo per lato, dopo il limite. ombre: lato della mappa in pixel.
// pausa: ogni quanti fotogrammi si ridisegnano le ombre. erba: quota dei ciuffi.
const GRADINI = [
    { limite: 2, nitidezza: 1, ombre: 2048, pausa: 1, erba: 1 },
    { limite: 1.25, nitidezza: 1, ombre: 2048, pausa: 2, erba: 0.75 },
    { limite: 1, nitidezza: 0.8, ombre: 1024, pausa: 2, erba: 0.6 },
    { limite: 1, nitidezza: 0.65, ombre: 1024, pausa: 3, erba: 0.4 },
    { limite: 1, nitidezza: 0.5, ombre: 1024, pausa: 4, erba: 0.25 }
];
const LENTO = 21; // millisecondi per fotogramma: sotto i 48 al secondo si scende
const ULTIMO = 26; // l'ultimo gradino sgrana parecchio: solo sotto i 38 al secondo
const LENTISSIMO = 40; // sotto i 25 si scende di due
const ASSESTA = 1500; // dopo la partenza o un cambio, il tempo per compilare e assestarsi
const MISURA = 1000;
const GUADAGNO = 0.9; // se in fondo alla scala non si è guadagnato almeno un decimo, il limite è altrove

export function creaQualita({ renderer, luna, erba, segna }) {
    const ciuffi = erba.count;
    let gradino = 0, prima = 0, attesa = ASSESTA, trascorso = 0, lente = 0, iniziale = 0, ferma = false, giro = 0;
    let durate = [];

    function applica(quale) {
        gradino = quale;
        const { limite, nitidezza, ombre, pausa, erba: quota } = GRADINI[quale];
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, limite) * nitidezza);
        if (luna.shadow.mapSize.x !== ombre) {
            luna.shadow.mapSize.set(ombre, ombre);
            luna.shadow.map?.dispose();
            luna.shadow.map = null;
        }
        renderer.shadowMap.autoUpdate = pausa === 1;
        renderer.shadowMap.needsUpdate = true;
        erba.count = Math.round(ciuffi * quota);
        attesa = ASSESTA;
        lente = 0;
        segna(String(quale));
    }

    // Durata media di un fotogramma, senza il decimo peggiore: uno scatto isolato non conta.
    function media() {
        const buone = durate.sort((a, b) => a - b).slice(0, Math.max(Math.floor(durate.length * 0.9), 1));
        return buone.reduce((somma, d) => somma + d, 0) / buone.length;
    }

    function valuta(ms) {
        lente = ms > (gradino < GRADINI.length - 2 ? LENTO : ULTIMO) ? lente + 1 : 0;
        if (lente < 2) return;
        iniziale ||= ms;
        if (gradino < GRADINI.length - 1) { applica(Math.min(gradino + (ms > LENTISSIMO ? 2 : 1), GRADINI.length - 1)); return; }
        ferma = true;
        // Schermo a 30 Hz, risparmio energetico, processore occupato: sgranare l'immagine non serve.
        if (ms > iniziale * GUADAGNO) applica(0);
    }

    applica(0);
    return {
        riparti() { prima = trascorso = 0; attesa = ASSESTA; durate = []; },
        // Una volta per fotogramma, prima di disegnare.
        conta(istante) {
            const { pausa } = GRADINI[gradino];
            if (pausa > 1 && ++giro % pausa === 0) renderer.shadowMap.needsUpdate = true;
            const durata = istante - prima;
            const primo = !prima;
            prima = istante;
            if (ferma || primo) return;
            if (attesa > 0) { attesa -= durata; return; }
            durate.push(durata);
            trascorso += durata;
            if (trascorso < MISURA) return;
            const ms = media();
            durate = [];
            trascorso = 0;
            valuta(ms);
        }
    };
}
