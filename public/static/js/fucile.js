import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Meccanica del Carcano Mod. 91: otturatore manovrato dopo ogni colpo e ricarica con il pacchetto da sei cartucce.
// Spazio dell'arma: volata verso -Z, Y in alto, X a destra.
const CARICATORE = 6;
const SCORTA = 12;

// Otturatore, in secondi dallo sparo: gli stessi tempi del suono di riarmo del gioco.
const OTTURATORE = { inizio: 0.35, su: [0.03, 0.17], indietro: [0.32, 0.46], avanti: [0.7, 0.86], giu: [1.04, 1.15], corsa: 0.085, giro: 75 };
export const CICLO = 1.55;
// Ricarica: su e indietro, la mano scende a prendere il pacchetto, lo spinge dentro, avanti e giù.
const RICARICA = { su: [0.2, 0.32], indietro: [0.4, 0.54], prende: [0.6, 0.95], porta: [1, 1.4], spinge: [1.48, 1.66], torna: [1.75, 2.1], avanti: [2.16, 2.32], giu: [2.42, 2.53], durata: 2.8 };

// Dove va la mano destra per manovrare l'otturatore: spostamento dalla presa al pomello chiuso.
const POMELLO = new THREE.Vector3(0.035, 0.035, -0.1);
const CARTUCCIERA = new THREE.Vector3(0.08, -0.34, 0.16);
// Pacchetto sopra la culatta e tutto dentro; punto della mano che lo tiene.
const SOPRA = new THREE.Vector3(0, 0.1, -0.075), DENTRO = new THREE.Vector3(0, -0.02, -0.075);
const PINZA = new THREE.Vector3(-0.012, -0.068, 0.156);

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
    // manoColpi: mano a pinza che porta il pacchetto.
    constructor(pezzo, mano, manoColpi, suona) {
        this.suona = suona;
        this.otturatore = pezzo('Carcano_M91_Otturatore');
        this.chiuso = this.otturatore.position.z;
        this.grilletto = pezzo('Carcano_M91_Grilletto');
        this.destra = mano;
        this.manoColpi = manoColpi;
        this.pacchetto = creaPacchetto();
        mano.parent.add(manoColpi, this.pacchetto);
        manoColpi.traverse((m) => { if (m.morphTargetInfluences?.length) m.morphTargetInfluences[0] = 1; });
        this.reset();
    }

    reset() {
        this.colpi = CARICATORE;
        this.scorta = SCORTA;
        this.daSparo = this.daScatto = Infinity;
        this.ricaricaDa = null;
        this.aggiorna(0);
    }

    get occupata() { return this.ricaricaDa !== null; }

    preme() {
        if (this.occupata || this.daSparo < CICLO || this.daScatto < 0.35) return null;
        this.daScatto = 0;
        if (!this.colpi) return 'vuoto';
        this.colpi--;
        this.daSparo = 0;
        this.suonato = this.colpi === 0;
        return 'sparo';
    }

    ricarica() {
        if (this.occupata || !this.scorta || this.colpi === CARICATORE || this.daSparo < (this.colpi ? CICLO : 0.5)) return false;
        this.ricaricaDa = 0;
        this.suoni = [
            { quando: 0.17, nome: 'carcano-otturatore', opzioni: { durata: 0.62 } },
            { quando: RICARICA.spinge[1] - 0.5, nome: 'carcano-pacchetto' },
            { quando: RICARICA.avanti[0] - 0.04, nome: 'carcano-otturatore', opzioni: { da: 0.66 } }
        ];
        return true;
    }

    interrompi() {}

    annulla() {
        this.ricaricaDa = null;
        this.daSparo = this.daScatto = Infinity;
    }

    aggiorna(dt) {
        this.daSparo += dt;
        this.daScatto += dt;
        this.grilletto.rotation.x = gradi(-14) * (1 - THREE.MathUtils.smoothstep(this.daScatto, 0.08, 0.2));
        let alzato = 0, arretrato = 0, sulPomello = 0;
        this.lavoro = this.posa = 0;
        this.pacchetto.visible = this.manoColpi.visible = false;
        this.destra.visible = true;
        this.destra.position.set(0, 0, 0);

        if (this.occupata) {
            const t = this.ricaricaDa += dt;
            while (this.suoni[0]?.quando <= t) { const { nome, opzioni } = this.suoni.shift(); this.suona(nome, opzioni); }
            alzato = rampa(t, RICARICA.su) - rampa(t, RICARICA.giu);
            arretrato = rampa(t, RICARICA.indietro) - rampa(t, RICARICA.avanti);
            sulPomello = rampa(t, [0, 0.2]) - rampa(t, [RICARICA.giu[1], RICARICA.durata]);
            this.posa = rampa(t, [0, 0.4]) - rampa(t, [RICARICA.giu[1], RICARICA.durata]);
            this.mostraPacchetto(t);
            if (t >= RICARICA.spinge[1] && !this.messo) {
                this.messo = true;
                const presi = Math.min(CARICATORE - this.colpi, this.scorta);
                this.colpi += presi;
                this.scorta -= presi;
            }
            if (t >= RICARICA.durata) { this.ricaricaDa = null; this.daSparo = Infinity; }
        } else {
            this.messo = false;
            const t = this.colpi ? this.daSparo - OTTURATORE.inizio : -1;
            if (t > 0 && !this.suonato) { this.suonato = true; this.suona('carcano-otturatore'); }
            if (t > -0.2 && t < 1.2) {
                alzato = rampa(t, OTTURATORE.su) - rampa(t, OTTURATORE.giu);
                arretrato = rampa(t, OTTURATORE.indietro) - rampa(t, OTTURATORE.avanti);
                sulPomello = rampa(t, [-0.2, 0.02]) - rampa(t, [1.08, 1.2]);
                this.lavoro = rampa(t, [0, 0.15]) - rampa(t, [1.02, 1.2]);
            }
        }

        this.otturatore.rotation.z = gradi(OTTURATORE.giro) * alzato;
        this.otturatore.position.z = this.chiuso + OTTURATORE.corsa * arretrato;
        // La destra lascia l'impugnatura, segue il pomello e torna.
        A.copy(POMELLO).multiplyScalar(sulPomello);
        A.x -= alzato * 0.02;
        A.y += alzato * 0.03;
        A.z += OTTURATORE.corsa * arretrato;
        this.destra.position.add(A);
    }

    mostraPacchetto(t) {
        const giu = rampa(t, RICARICA.prende), su = rampa(t, RICARICA.porta), dentro = rampa(t, RICARICA.spinge), torna = rampa(t, RICARICA.torna);
        // Giù a prendere il pacchetto: sotto l'inquadratura la mano cambia posa.
        this.destra.position.lerp(CARTUCCIERA, Math.min(giu, 1 - torna));
        const porta = t >= RICARICA.prende[1] && t < RICARICA.torna[0] + 0.17;
        this.manoColpi.visible = porta;
        this.destra.visible = !porta;
        this.pacchetto.visible = porta && t < RICARICA.spinge[1];
        if (!porta) return;
        const { position } = this.pacchetto;
        position.copy(CARTUCCIERA).lerp(SOPRA, su).lerp(DENTRO, dentro);
        this.manoColpi.position.copy(position).sub(PINZA);
        this.manoColpi.position.y += 0.004;
        this.manoColpi.position.z += 0.014;
        if (torna > 0) this.manoColpi.position.lerp(A.copy(POMELLO).add(B.set(0.03, -0.12, 0.1)), torna);
    }
}

const A = new THREE.Vector3(), B = new THREE.Vector3();
