import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { creaCasa, pietra, scatola, texture } from './casa.js';
import { creaCaso, creaTerreno, creaVigna, piantaAlberi, seminaErba } from './verde.js';

// Il villaggio del minigioco: case, muretti, alberi e ronde. Coordinate in metri, si parte da z = 40.

// Finestre del piano di sopra: una candela dietro i vetri, gli scuri aperti o accostati.
const sopra = (lato, x, altro) => ({ lato, tipo: 'finestra', x, y: 3.5, lume: true, ...altro });
const sotto = (lato, x, altro) => ({ lato, tipo: 'finestra', x, ...altro });

const CASE = [
    // Cascina: abitazione a due piani con la stalla addossata
    {
        x: -7.75, z: 18, larga: 8.5, fonda: 7, alta: 5.5, tinta: 0xf0c890, velo: 0xffe6c4, usura: 0.55, umido: 1.3, camino: { x: -2.6, z: -1.2 },
        aperture: [
            { lato: 'sud', tipo: 'porta', x: 0 }, sotto('sud', -2.6), sotto('sud', 2.6, { chiusa: true }),
            sopra('sud', -2.6), sopra('sud', 0, { accostata: true }), sopra('sud', 2.6),
            { lato: 'nord', tipo: 'porta', x: -2 }, sotto('nord', 2, { chiusa: true }), sopra('nord', -2, { accostata: true }), sopra('nord', 2),
            sopra('ovest', 0, { accostata: true }),
        ],
    },
    {
        x: -0.75, z: 18.2, larga: 5.5, fonda: 6.4, alta: 3.9, tinta: 0xc9b9a4, velo: 0xa89c8c, usura: 0.95, umido: 1.7, unita: ['ovest'],
        aperture: [{ lato: 'sud', tipo: 'portone', x: 0.2 }, { lato: 'est', tipo: 'fienile', x: 0, y: 3.5 }, sotto('nord', 0, { chiusa: true })],
    },
    // Casa lunga a ovest, con la facciata sul cortile
    {
        x: -15, z: -10, larga: 12, fonda: 8, alta: 5.5, giro: 1, tinta: 0xe2a994, velo: 0xf3d2c0, usura: 0.7, umido: 1.1, camino: { x: 3.2, z: 1.3 },
        aperture: [
            { lato: 'sud', tipo: 'porta', x: -1.4 }, sotto('sud', -4), sotto('sud', 1.4, { chiusa: true }), sotto('sud', 4),
            sopra('sud', -4, { accostata: true }), sopra('sud', -1.4), sopra('sud', 1.4), sopra('sud', 4, { accostata: true }),
            sotto('nord', -3, { chiusa: true }), sotto('nord', 3, { chiusa: true }), sopra('nord', -3), sopra('nord', 3, { accostata: true }),
            sopra('est', 0), sopra('ovest', 0, { accostata: true }),
        ],
    },
    // Casa a nord-est
    {
        x: 10, z: -15, larga: 10, fonda: 8, alta: 5.5, tinta: 0xfff0dc, velo: 0xd9d2c0, usura: 0.25, umido: 0.8, camino: { x: 2.8, z: -1.4 },
        aperture: [
            { lato: 'sud', tipo: 'porta', x: 1.2 }, sotto('sud', -3, { chiusa: true }), sotto('sud', 3.6),
            sopra('sud', -3), sopra('sud', 0.3, { accostata: true }), sopra('sud', 3.6),
            sotto('nord', 0, { chiusa: true }), sopra('nord', -2.5), sopra('nord', 2.5, { accostata: true }),
            sopra('ovest', 0), sopra('est', 0, { accostata: true }),
        ],
    },
    // Stalla e fienile in pietra
    {
        x: 15, z: 10, larga: 6, fonda: 6, alta: 3, giro: 3, muri: 'pietra', tinta: 0xfff2e2,
        aperture: [{ lato: 'sud', tipo: 'portone', x: 0 }, { lato: 'est', tipo: 'porta', x: 1 }, { lato: 'ovest', tipo: 'fienile', x: 0, y: 2.5 }],
    },
    {
        x: 0, z: 0, larga: 5, fonda: 5, alta: 3.2, muri: 'pietra', tinta: 0xeee0d0,
        aperture: [{ lato: 'sud', tipo: 'portone', x: 0 }, { lato: 'est', tipo: 'fienile', x: 0, y: 2.5 }, { lato: 'ovest', tipo: 'fienile', x: 0, y: 2.5 }],
    },
];

// Muretti a secco [x0, z0, x1, z1]: in piedi si guarda oltre, accovacciati si resta coperti.
const MURETTI = [[3.5, 31, 12, 31], [-15, 31, -5, 31], [-15, 4, -9.5, 4], [6, 7.5, 6, 14], [5.5, -9, 5.5, -3.5], [22, -14, 22, -6]];
const ALTEZZA_MURETTO = 1.05;

const SENTIERI = [
    [[0, 49], [0.5, 38], [0, 31], [1.5, 26], [4.5, 20], [4, 12], [4.3, 4], [4, -6], [2, -14], [2.5, -28], [-2, -49]],
    [[1.2, 26.5], [-3, 24.8], [-8, 24], [-10, 24]],
    [[4, 5.5], [-4, 5], [-9, 1], [-9.5, -8]],
    [[4.2, 5], [9, 5], [11, 9]],
    [[3.8, -7], [8, -9], [11.2, -10]],
];

const FILARI = [12, 15, 18, 21, 24].map((z) => ({ x0: 25, x1: 39, z }));

// Guardie: ognuna gira sul suo percorso
const RONDE = [
    [[-21, 0], [-21, -18], [-8, -18], [-8, 0]],
    [[10, 0], [20, -5], [10, -10]],
    [[-10, 23.5], [15, 23.5]],
];

function creaMuretti(scene, ostacoli) {
    const caso = creaCaso(5);
    const sassi = [];
    for (const [x0, z0, x1, z1] of MURETTI) {
        const lungo = Math.hypot(x1 - x0, z1 - z0);
        const verso = -Math.atan2(z1 - z0, x1 - x0);
        const posa = new THREE.Matrix4().makeRotationY(verso).setPosition((x0 + x1) / 2, 0, (z0 + z1) / 2);
        sassi.push(scatola(lungo, 0.92, 0.5, 2).translate(0, 0.46, 0).applyMatrix4(posa));
        // Lastre di copertina, mai allineate
        for (let d = -lungo / 2; d < lungo / 2 - 0.1;) {
            const pezzo = Math.min(0.45 + caso() * 0.5, lungo / 2 - d);
            const alto = 0.1 + caso() * 0.06;
            sassi.push(scatola(pezzo - 0.02, alto, 0.56 + caso() * 0.08, 1.6)
                .rotateY((caso() - 0.5) * 0.06).translate(d + pezzo / 2, 0.91 + alto / 2, (caso() - 0.5) * 0.04).applyMatrix4(posa));
            d += pezzo;
        }
        ostacoli.push(new THREE.Box3(
            new THREE.Vector3(Math.min(x0, x1) - (z0 === z1 ? 0 : 0.25), 0, Math.min(z0, z1) - (z0 === z1 ? 0.25 : 0)),
            new THREE.Vector3(Math.max(x0, x1) + (z0 === z1 ? 0 : 0.25), ALTEZZA_MURETTO, Math.max(z0, z1) + (z0 === z1 ? 0.25 : 0))));
    }
    const mesh = new THREE.Mesh(mergeGeometries(sassi), pietra(0xe6ddd0));
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
}

// Cataste di legna contro i muri: [x, z, lunga, giro in quarti]
function creaCataste(scene, ostacoli, posti) {
    const caso = creaCaso(9);
    const ceppi = [];
    for (const [x, z, lunga, giro] of posti) {
        const posa = new THREE.Matrix4().makeRotationY(giro * Math.PI / 2).setPosition(x, 0, z);
        for (let fila = 0; fila < 6; fila++) {
            for (let d = -lunga / 2 + 0.1 + (fila % 2) * 0.1; d < lunga / 2 - 0.05; d += 0.2) {
                const r = 0.085 + caso() * 0.03;
                ceppi.push(new THREE.CylinderGeometry(r, r, 0.5 + caso() * 0.08, 7).rotateX(Math.PI / 2).translate(d, 0.1 + fila * 0.17, 0).applyMatrix4(posa));
            }
        }
        const [a, b] = giro % 2 ? [0.3, lunga / 2] : [lunga / 2, 0.3];
        ostacoli.push(new THREE.Box3(new THREE.Vector3(x - a, 0, z - b), new THREE.Vector3(x + a, 1.1, z + b)));
    }
    const mesh = new THREE.Mesh(mergeGeometries(ceppi), new THREE.MeshStandardMaterial({ map: texture.corteccia, roughness: 1, color: 0xd8c4ab }));
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
}

// Alberi del villaggio, poi il bosco sulle colline: castagni e roveri, con i noccioli al margine.
function posizioniAlberi() {
    const caso = creaCaso(13);
    const posti = [
        [20.5, -21, 1, 'castagno'], [-25, 5, 0.95, 'castagno'], [12.5, 27.6, 0.8, 'castagno'], [-28, -22, 1.05, 'castagno'], [-3, -25, 0.9, 'castagno'], [31, -28, 1, 'castagno'], [-38, -6, 1.05, 'castagno'],
        [-18, 26, 0.95, 'rovere'], [-34, 30, 1.1, 'rovere'], [-24, 14, 0.9, 'rovere'],
        // Gelsi al bordo della vigna
        [27, 3, 1, 'gelso'], [22.5, 27.5, 1.05, 'gelso'], [29, 27.7, 0.95, 'gelso'], [35.5, 27.4, 1, 'gelso'], [20, 36, 1.05, 'gelso'],
    ];
    const bosco = [];
    // Tra un tronco e l'altro restano pochi metri; il sentiero esce dal paese da nord e da sud
    const pianta = (quanti, vicino, lontano, spazio, specie) => {
        for (let prove = 0, messi = 0; prove < quanti * 8 && messi < quanti; prove++) {
            const angolo = caso() * Math.PI * 2, raggio = vicino + caso() * (lontano - vicino);
            const [x, z] = [Math.cos(angolo) * raggio, Math.sin(angolo) * raggio];
            if (Math.abs(x) < 6 || bosco.some(([a, b]) => Math.hypot(a - x, b - z) < spazio)) continue;
            bosco.push([x, z, 0.85 + caso() * 0.4, specie()]);
            messi++;
        }
    };
    pianta(280, 69, 116, 5, () => (caso() < 0.78 ? 'castagno' : 'rovere'));
    pianta(110, 64, 76, 2.4, () => 'nocciolo');
    return posti.concat(bosco);
}

// Costruisce l'intera scena.
// ostacoli: scatole che fermano il giocatore e la vista delle guardie.
// coperture: scatole che fanno ombra alla luce della luna.
// suSentiero(x, z): da 0 a 1, quanto si cammina sulla ghiaia.
// erba: i ciuffi, che la qualità automatica può diradare.
export function createPiedmontScene(scene) {
    const ostacoli = [];
    const coperture = [];
    const suSentiero = creaTerreno(scene, SENTIERI);
    CASE.forEach((casa) => creaCasa(scene, ostacoli, coperture, casa));
    creaMuretti(scene, ostacoli);
    creaCataste(scene, ostacoli, [[-12.35, 17, 2.4, 1], [8.7, -10.65, 1.6, 0], [-2.85, 0.6, 2.2, 1]]);
    creaVigna(scene, ostacoli, FILARI, new THREE.MeshStandardMaterial({ map: texture.corteccia, roughness: 1 }));
    piantaAlberi(scene, ostacoli, coperture, posizioniAlberi());
    const erba = seminaErba(scene, ostacoli, suSentiero, 9000);

    const enemyRoutes = RONDE.map((giro) => ({ route: giro.map(([x, z]) => ({ x, z })) }));
    return { ostacoli, coperture, enemyRoutes, suSentiero, erba };
}
