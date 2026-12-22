import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Fucile, CICLO as CICLO_FUCILE } from './fucile.js';
import { Revolver, CICLO as CICLO_REVOLVER } from './revolver.js';
import { Braccia } from './braccia.js';

// Armi in prima persona del minigioco, versioni low poly dei modelli di gioco. Qui stanno pose, mira e rinculo;
// i pezzi in movimento e la ricarica sono in revolver.js e fucile.js.
// Carcano Mod. 91: 2.523 triangoli, circa 190 KB (sorgente: Blender/Carcano91_LowPoly nel repo del gioco).
// Nagant M1895: circa 550 KB, licenza CC BY 4.0 con citazione obbligatoria (static/models/CREDITI.txt).
// Nagant: braccia con le ossa e i movimenti registrati nel gioco (braccia-nagant.glb, braccia.js): da lì vengono anche
// il rinculo e l'inquadratura della ricarica. Carcano: mani in posa, nello spazio dell'arma (mani-partigiano.glb).
// I modelli si scaricano solo quando si preme INIZIA, così non pesano sul caricamento della pagina.

// Pose nello spazio della camera (X a destra, Y in alto, -Z davanti; rotazioni XYZ in gradi).
// posa: arma al fianco. mira: tacca e mirino sull'asse della camera. ricarica: arma girata verso gli occhi.
// rinculo.perno: quanto sta dietro l'origine, in metri, il punto attorno a cui l'arma si impenna (polso o spalla).
// rumore: distanza in metri a cui le guardie sentono lo sparo. danno: alle gambe, 100 abbatte; testa e busto sono sempre mortali.
export const ARMI = {
    nagant: {
        nome: 'NAGANT M1895',
        modello: '/static/models/nagant-m1895-lowpoly.glb',
        posa: { posizione: [0.148, -0.081, -0.61], rotazione: [0, 0, 0] },
        mira: { posizione: [0, -0.0143, -0.61], rotazione: [0.4, 0, 0], fov: 30 },
        volata: [0, 0, -0.03],
        danno: 50,
        rumore: 24,
        attesa: CICLO_REVOLVER,
        rinculo: { visuale: 0.03 },
        dispersione: { fianco: 0.028, mira: 0.003 },
        suono: 'nagant-sparo'
    },
    carcano: {
        nome: 'CARCANO MOD. 91',
        modello: '/static/models/carcano-m91-lowpoly.glb',
        // Il calcio scorre accanto alla camera restando oltre il piano vicino (0,1 m): nessun taglio a vista.
        posa: { posizione: [0.1, -0.089, -0.376], rotazione: [0, 0, 0] },
        mira: { posizione: [0, -0.0538, -0.35], rotazione: [0.57, 0, 0], fov: 20 },
        ricarica: { posizione: [0.1, -0.16, -0.6], rotazione: [4, 14, 20] },
        volata: [0, 0.01, -0.96],
        danno: 100,
        rumore: 60,
        attesa: CICLO_FUCILE,
        rinculo: { indietro: 0.08, alza: 6, perno: 0.35, visuale: 0.055 },
        dispersione: { fianco: 0.04, mira: 0.0015 },
        suono: 'carcano-sparo'
    }
};

// Aspetto nella scena notturna del minigioco. Nei GLB il metallo è pieno (metalness 1), che senza un
// ambiente riflettente resta nero: qui si abbassa e si dà all'arma un filo di luce propria,
// senza aggiungere luci alla scena.
export const ASPETTO = {
    metalness: 0.55,
    emissive: 0.3,
    mani: 0.16
};

// Dondolio durante il cammino, in metri e gradi.
const DONDOLIO = { lato: 0.01, altezza: 0.008, rollio: 0.8 };
// L'arma resta indietro quando si gira la visuale, e respira con chi la tiene (valori del gioco).
const RITARDO = { posizione: 0.012, massimo: 0.05, gradi: 2.2, gradiMassimi: 8, ritorno: 10, inMira: 0.1 };
const RESPIRO = { fianco: 0.004, mira: 0.0009 };
const TEMPO_MIRA = 0.2;
const TEMPO_CAMBIO = 0.25; // per abbassare l'arma, e altrettanto per alzare l'altra

// Il colpo con il calcio: l'arma si carica all'indietro, scatta in avanti e torna.
export const COLPO = { impatto: 0.24, durata: 0.62 };

const MANI = '/static/models/mani-partigiano.glb';
const BRACCIA = '/static/models/braccia-nagant.glb';

const { degToRad: gradi, smoothstep, clamp, damp, lerp } = THREE.MathUtils;

// camera: dove si attaccano le armi. suona(nome, opzioni): riproduce un effetto.
export function creaArmi(camera, suona) {
    const loader = new GLTFLoader();
    const root = new THREE.Group();
    root.name = 'armi';
    camera.add(root);

    const armi = Object.entries(ARMI).map(([id, dati]) => {
        const gruppo = new THREE.Group();
        gruppo.visible = false;
        root.add(gruppo);
        const posa = ({ rotazione }) => new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotazione.map(gradi)));
        const pose = { posa: posa(dati.posa), mira: posa(dati.mira) };
        if (dati.ricarica) pose.ricarica = { position: new THREE.Vector3(...dati.ricarica.posizione), quaternion: posa(dati.ricarica) };
        return { id, dati, pose, gruppo, meccanica: null };
    });

    let indice = 0;
    let prossima = null; // arma scelta, mentre quella in mano si abbassa
    let cambio = 1; // 0 = fuori campo, 1 = in mano
    let mira = 0;
    let daSparo = Infinity; // secondi dall'ultimo colpo
    let daColpo = Infinity; // secondi dal colpo con il calcio
    let sbando = 0; // rinculo di lato, diverso a ogni colpo
    let tempo = 0;
    const ritardo = { x: 0, y: 0, lato: 0 };

    const attuale = () => armi[indice];

    async function carica() {
        const mani = Promise.all([loader.loadAsync(MANI), loader.loadAsync(BRACCIA)]);
        await Promise.all(armi.map(async (arma) => {
            const { scene } = await loader.loadAsync(arma.dati.modello);
            scene.traverse((child) => {
                if (!child.isMesh) return;
                child.frustumCulled = false;
                const m = child.material;
                if (m.userData.preparato) return;
                m.userData.preparato = true;
                m.metalness = ASPETTO.metalness;
                m.emissive.set(0xffffff);
                m.emissiveMap = m.map;
                m.emissiveIntensity = ASPETTO.emissive;
            });
            arma.gruppo.add(scene); // il primo figlio resta l'arma nuda, che serve anche alle guardie
        }));
        const [{ scene: modelloMani }, modelloBraccia] = await mani;
        for (const modello of [modelloMani, modelloBraccia.scene]) modello.traverse((pezzo) => {
            if (!pezzo.isMesh) return;
            pezzo.frustumCulled = false;
            pezzo.material.emissive.copy(pezzo.material.color);
            pezzo.material.emissiveMap = pezzo.material.map;
            pezzo.material.emissiveIntensity = ASPETTO.mani;
        });
        const mano = (nome) => modelloMani.getObjectByName(nome);
        const [nagant, carcano] = armi;
        nagant.gruppo.add(modelloBraccia.scene);
        carcano.gruppo.add(mano('Mano_carcano_dx'), mano('Mano_carcano_sx'));
        const pezzo = (arma) => (nome) => arma.gruppo.getObjectByName(nome);
        nagant.meccanica = new Revolver(pezzo(nagant), await Braccia.da(modelloBraccia), suona);
        carcano.meccanica = new Fucile(pezzo(carcano), pezzo(carcano)('Mano_carcano_dx'), mano('Mano_nagant_dx'), suona);
    }

    // Come a partita nuova.
    function reset() {
        armi.forEach((arma) => arma.meccanica.reset());
        indice = 0;
        prossima = null;
        cambio = 1;
        mira = 0;
        daSparo = daColpo = Infinity;
    }

    function scegli(nuova) {
        nuova = (nuova + armi.length) % armi.length;
        if (nuova !== (prossima ?? indice)) prossima = nuova;
    }

    const impegnata = () => cambio < 1 || prossima !== null || daColpo < COLPO.durata;

    // Ritorna i dati del colpo partito, oppure null.
    function spara() {
        if (impegnata()) return null;
        const { dati, meccanica } = attuale();
        const esito = meccanica.preme();
        if (esito === 'vuoto') suona('scatto-a-vuoto');
        if (esito !== 'sparo') return null;
        daSparo = 0;
        sbando = Math.random() * 2 - 1;
        suona(dati.suono);
        return { ...dati, dispersione: lerp(dati.dispersione.fianco, dati.dispersione.mira, mira) };
    }

    function colpisci() {
        if (daColpo < COLPO.durata) return;
        attuale().meccanica.annulla();
        daColpo = 0;
    }

    const posizione = new THREE.Vector3(), appoggio = new THREE.Vector3();
    const giro = new THREE.Quaternion(), effetti = new THREE.Euler();

    // bobbing: fase del passo. andatura: 0 fermo, 1 in cammino. girata: quanto gira la visuale, in radianti al secondo.
    // lato: velocità di lato, da -1 a 1.
    function aggiorna(dt, { bobbing, andatura, vuoleMirare, girata, lato }) {
        tempo += dt;
        daSparo += dt;
        daColpo += dt;
        if (prossima !== null) {
            cambio = Math.max(cambio - dt / TEMPO_CAMBIO, 0);
            if (cambio === 0) { attuale().meccanica.annulla(); indice = prossima; prossima = null; daSparo = Infinity; }
        } else {
            cambio = Math.min(cambio + dt / TEMPO_CAMBIO, 1);
        }
        const arma = attuale(), { dati, meccanica } = arma;

        const puoMirare = vuoleMirare && cambio === 1 && !meccanica.occupata && daColpo > COLPO.durata;
        mira = clamp(mira + (puoMirare ? dt : -dt) / TEMPO_MIRA, 0, 1);
        const m = smoothstep(mira, 0, 1), r = meccanica.posa;

        armi.forEach((altra) => { altra.gruppo.visible = altra === arma; });
        meccanica.aggiorna(dt, m);

        // L'arma segue la visuale con un attimo di ritardo.
        const peso = 1 - m * (1 - RITARDO.inMira);
        ritardo.x = damp(ritardo.x, clamp(girata.x * RITARDO.posizione, -RITARDO.massimo, RITARDO.massimo), RITARDO.ritorno, dt);
        ritardo.y = damp(ritardo.y, clamp(girata.y * RITARDO.posizione, -RITARDO.massimo, RITARDO.massimo), RITARDO.ritorno, dt);
        ritardo.lato = damp(ritardo.lato, lato, 6, dt);
        const gira = (v) => clamp(v / RITARDO.posizione * RITARDO.gradi, -RITARDO.gradiMassimi, RITARDO.gradiMassimi) * peso;

        // Rinculo: colpo secco, ritorno morbido, con un piccolo rimbalzo.
        const q = daSparo;
        const spinta = q < 1.2 ? Math.min(q / 0.03, 1) * Math.exp(-Math.max(q - 0.03, 0) * 7) * Math.cos(Math.max(q - 0.03, 0) * 7) : 0;
        // Senza numeri suoi, il rinculo è quello registrato.
        const { indietro = 0, alza = 0, perno = 0 } = dati.rinculo;
        const scossa = alza ? null : meccanica.rinculo(m);
        const impennata = spinta * alza * (1 - m * 0.6);
        const dondolo = andatura * (1 - m * 0.85) * (1 - r * 0.6);
        const respiro = lerp(RESPIRO.fianco, RESPIRO.mira, m);
        const lavoro = meccanica.lavoro ?? 0;
        // Colpo con il calcio: si carica fino a 0,16 s, colpisce a 0,24.
        const c = daColpo < COLPO.durata ? daColpo : COLPO.durata;
        const carico = smoothstep(c, 0, 0.16) - smoothstep(c, 0.16, COLPO.impatto);
        const affondo = smoothstep(c, 0.16, COLPO.impatto) - smoothstep(c, COLPO.impatto + 0.06, COLPO.durata);

        posizione.fromArray(dati.posa.posizione).lerp(appoggio.fromArray(dati.mira.posizione), m);
        giro.copy(arma.pose.posa).slerp(arma.pose.mira, m);
        if (scossa) { posizione.add(scossa.position); giro.premultiply(scossa.quaternion); }
        const lavora = meccanica.inquadratura ?? arma.pose.ricarica;
        posizione.lerp(lavora.position, r);
        giro.slerp(lavora.quaternion, r);
        arma.gruppo.position.set(
            posizione.x + Math.sin(bobbing * 0.5) * DONDOLIO.lato * dondolo + Math.sin(tempo * 0.83) * respiro * 0.6 + ritardo.x * peso - ritardo.lato * 0.008 * peso - affondo * 0.1,
            posizione.y - Math.abs(Math.cos(bobbing * 0.5)) * DONDOLIO.altezza * dondolo + Math.sin(tempo * 1.55) * respiro + ritardo.y * peso - (1 - cambio) * 0.35 - lavoro * 0.02 + carico * 0.05 + affondo * 0.06 + Math.sin(gradi(impennata)) * perno,
            posizione.z + spinta * indietro + carico * 0.07 - affondo * 0.2
        );
        const sbandata = spinta * sbando * Math.min(alza, 1);
        effetti.set(
            gradi(impennata + gira(ritardo.y) * 0.6 - (1 - cambio) * 30 + carico * 28 + affondo * 48),
            gradi(-gira(ritardo.x) + sbandata * 2.5 + affondo * 25),
            gradi(Math.sin(bobbing * 0.5) * DONDOLIO.rollio * dondolo + lavoro * 6 - ritardo.lato * 2.5 * peso + sbandata * 3)
        );
        arma.gruppo.quaternion.setFromEuler(effetti).premultiply(giro);
    }

    const punto = new THREE.Vector3();
    const scelta = () => armi[prossima ?? indice];
    return {
        carica,
        reset,
        scegli,
        spara,
        colpisci,
        aggiorna,
        ricarica: () => !impegnata() && attuale().meccanica.ricarica(),
        precedente: () => scegli((prossima ?? indice) - 1),
        successiva: () => scegli((prossima ?? indice) + 1),
        // Punto della volata nella scena, per la vampata.
        volata: () => attuale().gruppo.localToWorld(punto.fromArray(attuale().dati.volata)),
        // Copia del Carcano per le guardie: senza il filo di luce propria, che serve solo all'arma in prima persona.
        copiaCarcano() {
            const copia = armi.find((arma) => arma.id === 'carcano').gruppo.children[0].clone();
            copia.traverse((pezzo) => {
                if (!pezzo.isMesh) return;
                const originale = pezzo.material;
                pezzo.material = originale.userData.perGuardie ??= Object.assign(originale.clone(), { emissiveIntensity: 0.05 });
                pezzo.castShadow = true;
                pezzo.frustumCulled = true;
            });
            return copia;
        },
        get nome() { return scelta().dati.nome; },
        get colpi() { return scelta().meccanica.colpi; },
        get scorta() { return scelta().meccanica.scorta; },
        get mira() { return mira; },
        get fov() { return attuale().dati.mira.fov; }
    };
}
