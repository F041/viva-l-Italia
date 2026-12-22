import * as THREE from 'three';

// Effetti sonori del minigioco (provenienza e licenza: static/audio/minigioco/CREDITI.txt).
// Un solo pacchetto: la licenza degli spari consente di usarli nel gioco, non di offrirli come file audio sciolti.
// Formato: lunghezza dell'indice (uint32), indice JSON { nome: byte }, poi gli mp3 uno di seguito all'altro.
const PACCHETTO = '/static/audio/minigioco/suoni.dat';
const VOLUME = 0.7;
const VOLUME_NOTTE = 0.16;
const GIRO_NOTTE = { da: 0.3, lungo: 29.86 }; // in coda il file ripete l'inizio: si torna indietro senza stacco

export function creaSuoni() {
    const contesto = new AudioContext();
    const uscita = contesto.createGain();
    uscita.gain.value = VOLUME;
    uscita.connect(contesto.destination);
    const campioni = {};

    // Se i suoni non si caricano la partita parte lo stesso, muta.
    async function carica() {
        try {
            const risposta = await fetch(PACCHETTO);
            if (!risposta.ok) throw new Error(`HTTP ${risposta.status}`);
            const dati = await risposta.arrayBuffer();
            let da = 4 + new DataView(dati).getUint32(0, true);
            const indice = JSON.parse(new TextDecoder().decode(dati.slice(4, da)));
            await Promise.all(Object.entries(indice).map(async ([nome, lungo]) => {
                const mp3 = dati.slice(da, da += lungo);
                campioni[nome] = await contesto.decodeAudioData(mp3);
            }));
            notte();
        } catch (errore) {
            console.error('Minigioco: suoni non caricati.', errore);
        }
    }

    // Grilli e aria della notte, sotto tutto il resto.
    function notte() {
        const sorgente = contesto.createBufferSource();
        sorgente.buffer = campioni.notte;
        sorgente.loop = true;
        sorgente.loopStart = GIRO_NOTTE.da;
        sorgente.loopEnd = GIRO_NOTTE.da + GIRO_NOTTE.lungo;
        const volume = contesto.createGain();
        volume.gain.value = VOLUME_NOTTE;
        sorgente.connect(volume).connect(uscita);
        sorgente.start();
    }

    // distanza in metri e lato (-1 sinistra, 1 destra): da lontano il suono è più debole e più cupo.
    // portata: oltre quanti metri non si sente più. Per gli spari, che nel villaggio arrivano quasi interi.
    // da e durata, in secondi: per suonare solo una parte. fra: secondi di attesa prima di cominciare.
    function suona(nome, { distanza = 0, lato = 0, portata = 0, volume: forza = 1, da = 0, durata, fra = 0 } = {}) {
        if (!campioni[nome]) return;
        const sorgente = contesto.createBufferSource();
        sorgente.buffer = campioni[nome];
        sorgente.playbackRate.value = THREE.MathUtils.randFloat(0.97, 1.03);
        const volume = contesto.createGain();
        volume.gain.value = forza * (portata ? Math.max(1 - distanza / portata, 0) : 1 / (1 + distanza / 12));
        const filtro = contesto.createBiquadFilter();
        filtro.type = 'lowpass';
        filtro.frequency.value = Math.max(18000 * Math.exp(-distanza / (portata ? 60 : 18)), 900);
        const direzione = contesto.createStereoPanner();
        direzione.pan.value = THREE.MathUtils.clamp(lato, -0.9, 0.9);
        sorgente.connect(filtro).connect(volume).connect(direzione).connect(uscita);
        sorgente.start(contesto.currentTime + fra, da, durata);
    }

    return { carica, suona, riprendi: () => contesto.resume(), sospendi: () => contesto.suspend() };
}
