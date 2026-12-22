import * as THREE from 'three';

// Braccia in prima persona del Nagant: ossa vere, mosse dai movimenti registrati nel gioco (sparo e ricarica).
// Ogni fotogramma tiene la posa di ogni osso nello spazio dell'arma e, per ultima, l'arma rispetto alla camera.
const AL_SECONDO = 30;
const NUMERI = 7; // posizione e rotazione
const RACCORDO = 0.14; // secondi per passare da un movimento all'altro senza scatti

export class Braccia {
    // gltf: braccia-nagant.glb. dati: i numeri dei movimenti (carica li legge).
    static async da(gltf) {
        const { accessor } = gltf.scene.userData.mosse;
        return new Braccia(gltf.scene, (await gltf.parser.getDependency('accessor', accessor)).array);
    }

    constructor(scena, dati) {
        const { passo, tratti } = scena.userData.mosse;
        Object.assign(this, { scena, dati, passo, tratti });
        scena.traverse((m) => { if (m.isSkinnedMesh) this.ossa = m.skeleton.bones; });
        const quanti = (this.ossa.length + 1) * NUMERI;
        this.mostrata = new Float32Array(quanti);
        this.nuova = new Float32Array(quanti);
        this.appoggio = new Float32Array(quanti);
        this.partenza = new Float32Array(quanti);
        this.arma = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion() };
        this.scossa = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion() };
        this.tratto = null;
        this.raccordo = Infinity;
    }

    durata(tratto) { return (this.tratti[tratto].n - 1) / AL_SECONDO; }

    // Posa di un tratto al secondo t, scritta in dove.
    leggi(tratto, t, dove) {
        const { da, n } = this.tratti[tratto];
        const f = THREE.MathUtils.clamp(t * AL_SECONDO, 0, n - 1), i = Math.min(Math.floor(f), n - 2), k = f - i;
        const a = (da + i) * dove.length, b = a + dove.length, { dati, passo } = this;
        for (let o = 0; o < dove.length; o++) {
            dove[o] = (dati[a + o] * (1 - k) + dati[b + o] * k) * (o % NUMERI < 3 ? passo : 1 / 32767);
        }
        return dove;
    }

    // Porta le braccia al secondo t di un tratto. inMira: quanto pesa il tratto gemello registrato mirando, da 0 a 1.
    mostra(tratto, t, dt, gemello = null, inMira = 0) {
        const salto = tratto !== this.tratto || Math.abs(t - this.adesso) > 0.1;
        if (salto && this.tratto !== null) {
            this.partenza.set(this.mostrata);
            this.raccordo = 0;
        }
        this.tratto = tratto;
        this.adesso = t;
        this.raccordo += dt;
        const posa = this.leggi(tratto, t, this.nuova);
        if (inMira > 0) mescola(posa, this.leggi(gemello, t, this.appoggio), inMira, posa);
        this.leggiArma(posa, this.arma);
        const k = THREE.MathUtils.smoothstep(this.raccordo, 0, RACCORDO);
        if (k < 1) mescola(this.partenza, posa, k, this.mostrata);
        else this.mostrata.set(posa);
        this.ossa.forEach((osso, i) => {
            osso.position.fromArray(this.mostrata, i * NUMERI);
            osso.quaternion.fromArray(this.mostrata, i * NUMERI + 3).normalize();
        });
    }

    leggiArma(posa, { position, quaternion }) {
        const o = posa.length - NUMERI;
        position.fromArray(posa, o);
        quaternion.fromArray(posa, o + 3).normalize();
    }

    // Di quanto il colpo sposta l'arma dalla posa ferma, che è l'ultimo fotogramma dello stesso tratto.
    rinculo(tratto, t) {
        const { position, quaternion } = this.scossa;
        this.leggiArma(this.leggi(tratto, this.durata(tratto), this.appoggio), { position: P, quaternion: Q });
        this.leggiArma(this.leggi(tratto, t, this.appoggio), this.scossa);
        position.sub(P);
        quaternion.premultiply(Q.invert());
        return this.scossa;
    }
}

const P = new THREE.Vector3(), Q = new THREE.Quaternion();

// Da a verso b: posizioni in linea retta, rotazioni per la via più breve.
function mescola(a, b, k, dove) {
    for (let o = 0; o < dove.length; o += NUMERI) {
        const verso = a[o + 3] * b[o + 3] + a[o + 4] * b[o + 4] + a[o + 5] * b[o + 5] + a[o + 6] * b[o + 6] < 0 ? -1 : 1;
        for (let j = 0; j < NUMERI; j++) dove[o + j] = a[o + j] * (1 - k) + b[o + j] * k * (j < 3 ? 1 : verso);
    }
}
