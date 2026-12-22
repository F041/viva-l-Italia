import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Meccanica del Carcano Mod. 91, la stessa del gioco (WeaponBoltRig.cs, WeaponEnBlocRig.cs): otturatore manovrato
// dopo ogni colpo e ricarica con il pacchetto da sei cartucce.
// Mani e braccia ripetono i movimenti registrati nel gioco (braccia.js): per questo i tempi sono gli stessi.
// Spazio dell'arma: volata verso -Z, Y in alto, X a destra.
const CARICATORE = 6;
const SCORTA = 12;

const CICLO = 2; // secondi fra due colpi
const CORSA = 0.06, GIRO = 94.8; // dell'otturatore, in metri e gradi
// In secondi dallo sparo: la mano arriva al pomello, alza, tira, spinge, abbassa e torna all'impugnatura.
const OTTURATORE = { pronta: 0.27, su: [0.27, 0.52], indietro: [0.52, 0.71], avanti: [0.87, 1.07], giu: [1.07, 1.35], fine: 1.7 };
// Ricarica: apre, la mano scende a prendere il pacchetto, lo spinge dentro, chiude; poi l'arma torna al fianco.
const RICARICA = { su: [0.18, 0.3], indietro: [0.3, 0.55], preso: 1.13, dentro: 2.5, avanti: [2.75, 3.05], giu: [3.05, 3.25], durata: 3.9 };

const gradi = THREE.MathUtils.degToRad;
const rampa = (t, [da, a]) => THREE.MathUtils.smoothstep(t, da, a);

// Pacchetto di lamierino con le cartucce da 6,5 mm, punta verso -Z.
function creaPacchetto() {
    const gruppo = new THREE.Group();
    const ottone = [], palle = [];
    for (let i = 0; i < CARICATORE; i++) {
        const y = -i * 0.0115;
        ottone.push(new THREE.CylinderGeometry(0.0053, 0.0057, 0.042, 10).rotateX(-Math.PI / 2).translate(0, y, -0.002));
        ottone.push(new THREE.CylinderGeometry(0.0037, 0.0053, 0.009, 10).rotateX(-Math.PI / 2).translate(0, y, -0.0275));
        palle.push(new THREE.CylinderGeometry(0.0012, 0.0034, 0.024, 8).rotateX(-Math.PI / 2).translate(0, y, -0.044));
    }
    const lamiera = [
        new THREE.BoxGeometry(0.0008, 0.056, 0.026).translate(0.0062, -0.029, 0.008),
        new THREE.BoxGeometry(0.0008, 0.056, 0.026).translate(-0.0062, -0.029, 0.008),
        new THREE.BoxGeometry(0.0132, 0.056, 0.0008).translate(0, -0.029, 0.0205)
    ];
    for (const [pezzi, color] of [[ottone, 0xb08a45], [palle, 0x9a8f80], [lamiera, 0x6a6a66]]) {
        const material = new THREE.MeshStandardMaterial({ color, metalness: 0.5, roughness: 0.45, emissive: color, emissiveIntensity: 0.25 });
        const mesh = new THREE.Mesh(mergeGeometries(pezzi), material);
        mesh.frustumCulled = false;
        gruppo.add(mesh);
    }
    return gruppo;
}

export class Fucile {
    // pezzo(nome): un pezzo del modello. braccia: Braccia. suona(nome, opzioni).
    constructor(pezzo, braccia, suona) {
        this.suona = suona;
        this.braccia = braccia;
        this.otturatore = pezzo('Carcano_M91_Otturatore');
        this.chiuso = this.otturatore.position.z;
        this.grilletto = pezzo('Carcano_M91_Grilletto');
        // Il pacchetto segue la registrazione come un osso in più.
        this.pacchetto = creaPacchetto();
        braccia.ossa.find((osso) => osso.name === 'Pacchetto').add(this.pacchetto);
        this.reset();
    }

    reset() {
        this.colpi = CARICATORE;
        this.scorta = SCORTA;
        this.daSparo = this.daScatto = Infinity;
        this.ricaricaDa = null;
        this.alzata = 0;
        this.aggiorna(0);
    }

    // Mentre si manovra l'otturatore l'arma scende dalla mira, come nel gioco.
    get occupata() { return this.ricaricaDa !== null || this.daSparo < OTTURATORE.fine; }
    // Quanto l'arma è nella posa della ricarica (inquadratura), da 0 a 1.
    get posa() { return rampa(this.alzata, [0, 1]); }
    get inquadratura() { return this.braccia.arma; }

    // Sparo e otturatore: di quanto si sposta l'arma, come nel gioco.
    rinculo() { return this.braccia.rinculo('sparo', this.daSparo); }

    preme() {
        if (this.ricaricaDa !== null || this.daSparo < CICLO || this.daScatto < 0.35) return null;
        this.daScatto = 0;
        if (!this.colpi) return 'vuoto';
        this.colpi--;
        this.daSparo = 0;
        this.suonato = false;
        return 'sparo';
    }

    ricarica() {
        if (this.ricaricaDa !== null || !this.scorta || this.colpi === CARICATORE || this.daSparo < OTTURATORE.fine) return false;
        this.ricaricaDa = 0;
        this.messo = false;
        this.suoni = [
            { quando: RICARICA.su[0], nome: 'carcano-otturatore', opzioni: { durata: 0.5 } },
            { quando: RICARICA.dentro - 0.52, nome: 'carcano-pacchetto' },
            { quando: RICARICA.avanti[0], nome: 'carcano-otturatore', opzioni: { da: 0.58 } }
        ];
        return true;
    }

    annulla() {
        this.ricaricaDa = null;
        this.daSparo = this.daScatto = Infinity;
    }

    aggiorna(dt) {
        this.daSparo += dt;
        this.daScatto += dt;
        this.grilletto.rotation.x = gradi(-14) * (1 - THREE.MathUtils.smoothstep(this.daScatto, 0.08, 0.2));
        let tempi = null, t = 0;
        this.pacchetto.visible = false;

        if (this.ricaricaDa !== null) {
            t = this.ricaricaDa += dt;
            tempi = RICARICA;
            while (this.suoni[0]?.quando <= t) { const { nome, opzioni } = this.suoni.shift(); this.suona(nome, opzioni); }
            this.pacchetto.visible = t >= RICARICA.preso && t < RICARICA.avanti[1];
            this.pacchetto.children[2].visible = t < RICARICA.dentro; // la lamiera, una volta nel serbatoio, non si vede più
            if (t >= RICARICA.dentro && !this.messo) {
                this.messo = true;
                const presi = Math.min(CARICATORE - this.colpi, this.scorta);
                this.colpi += presi;
                this.scorta -= presi;
            }
            this.braccia.mostra('ricarica', t, dt);
            if (t >= RICARICA.durata) { this.ricaricaDa = null; this.daSparo = Infinity; }
        } else {
            if (this.daSparo < OTTURATORE.fine) { t = this.daSparo; tempi = OTTURATORE; }
            if (tempi && t >= OTTURATORE.pronta && !this.suonato) { this.suonato = true; this.suona('carcano-otturatore'); }
            this.braccia.mostra('sparo', this.daSparo, dt);
        }
        const alza = this.ricaricaDa !== null;
        // Il tratto registrato parte e finisce con l'arma al fianco: basta un raccordo breve.
        this.alzata = THREE.MathUtils.clamp(this.alzata + (alza ? dt : -dt) / 0.15, 0, 1);

        const alzato = tempi ? rampa(t, tempi.su) - rampa(t, tempi.giu) : 0;
        const arretrato = tempi ? rampa(t, tempi.indietro) - rampa(t, tempi.avanti) : 0;
        this.otturatore.rotation.z = gradi(GIRO) * alzato;
        this.otturatore.position.z = this.chiuso + CORSA * arretrato;
    }
}
