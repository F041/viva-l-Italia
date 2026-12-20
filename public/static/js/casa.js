import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Case di collina: muri con aperture vere, zoccolo in pietra, tetto a due falde in coppi.
// Ogni casa è un gruppo con una sola mesh per materiale. Misure in metri, colmo lungo l'asse X.

const CARTELLA = '/static/img/minigioco/casa/';
const MURO = 0.35;
const ZOCCOLO = 0.9;
const PENDENZA = 0.42;
const SPORTO = 0.55;
const LUME = 0.3; // candela dietro i vetri

// Quanti metri copre una ripetizione della texture.
const PASSO = { intonaco: 3.4, pietra: 2, coppi: 2.5, assi: 1.4 };

const APERTURE = {
    finestra: { larga: 1.1, alta: 1.5, soglia: 1.15 },
    porta: { larga: 1.1, alta: 2.15, soglia: 0 },
    portone: { larga: 2.6, alta: 2.7, soglia: 0 },
    fienile: { larga: 1.7, alta: 1.1, soglia: 0 },
};

export let texture = null;
let comuni = null;

export async function caricaCase() {
    if (texture) return;
    const lettore = new THREE.TextureLoader();
    const nomi = ['prato', 'sentiero', 'corteccia', 'intonaco', 'pietra', 'pietra-rilievo', 'coppi', 'coppi-rilievo', 'assi', 'portone', 'porta', 'finestra', 'lume', 'persiana'];
    const lette = await Promise.all(nomi.map((nome) => lettore.loadAsync(`${CARTELLA}${nome}.webp`)));
    texture = Object.fromEntries(nomi.map((nome, i) => {
        lette[i].wrapS = lette[i].wrapT = THREE.RepeatWrapping;
        lette[i].anisotropy = 8;
        if (!nome.endsWith('rilievo')) lette[i].colorSpace = THREE.SRGBColorSpace;
        return [nome, lette[i]];
    }));
}

const opaco = (opzioni) => new THREE.MeshStandardMaterial({ roughness: 0.95, ...opzioni });

function materialiComuni() {
    comuni ??= {
        pietra: pietra(),
        lastra: opaco({ map: texture.intonaco, color: 0xb9b6b0 }),
        coppi: opaco({ map: texture.coppi, normalMap: texture['coppi-rilievo'] }),
        assi: opaco({ map: texture.assi, color: 0x8d8478 }),
        portone: opaco({ map: texture.portone }),
        porta: opaco({ map: texture.porta }),
        finestra: opaco({ map: texture.finestra, roughness: 0.5 }),
        lume: opaco({ map: texture.finestra, roughness: 0.5, emissive: 0xffa548, emissiveMap: texture.lume, emissiveIntensity: LUME }),
        persiana: opaco({ map: texture.persiana }),
        buio: new THREE.MeshBasicMaterial({ color: 0x05070c }),
    };
    return comuni;
}

export const pietra = (tinta = 0xfff2e2) => opaco({ map: texture.pietra, normalMap: texture['pietra-rilievo'], normalScale: new THREE.Vector2(0.7, 0.7), color: tinta });

// Intonaco: una seconda lettura molto ingrandita rompe la ripetizione, lo sporco sale da terra.
function intonaco(tinta) {
    const materiale = opaco({ map: texture.intonaco, color: tinta });
    materiale.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nvarying float vQuota;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvQuota = (modelMatrix * vec4(transformed, 1.0)).y;');
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', '#include <common>\nvarying float vQuota;')
            .replace('#include <map_fragment>', `#include <map_fragment>
                float macchia = texture2D(map, vMapUv * 0.27 + 0.37).g;
                diffuseColor.rgb *= mix(0.78, 1.1, smoothstep(0.25, 0.55, macchia));
                diffuseColor.rgb *= mix(0.65, 1.0, smoothstep(0.5, 2.4, vQuota + macchia * 1.5));`);
    };
    return materiale;
}

// Stende la texture in metri, guardando ogni faccia dalla sua direzione prevalente.
function stendi(geometria, passo) {
    const g = geometria.index ? geometria.toNonIndexed() : geometria;
    const { position, normal, uv } = g.attributes;
    for (let i = 0; i < position.count; i++) {
        const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
        const [nx, ny, nz] = [normal.getX(i), normal.getY(i), normal.getZ(i)].map(Math.abs);
        if (ny > nx && ny > nz) uv.setXY(i, x / passo, z / passo);
        else if (nx > nz) uv.setXY(i, z / passo, y / passo);
        else uv.setXY(i, x / passo, y / passo);
    }
    return g;
}

export const scatola = (x, y, z, passo) => stendi(new THREE.BoxGeometry(x, y, z), passo);

// Contorno di una facciata: le porte sono tacche nel lato basso, le finestre buchi.
function sagoma(larga, alta, colmo, aperture) {
    const meta = larga / 2;
    const s = new THREE.Shape();
    s.moveTo(-meta, 0);
    for (const a of aperture.filter((b) => b.y === 0).sort((b, c) => b.x - c.x)) {
        s.lineTo(a.x - a.larga / 2, 0);
        s.lineTo(a.x - a.larga / 2, a.alta);
        s.lineTo(a.x + a.larga / 2, a.alta);
        s.lineTo(a.x + a.larga / 2, 0);
    }
    s.lineTo(meta, 0);
    s.lineTo(meta, alta);
    if (colmo) s.lineTo(0, alta + colmo);
    s.lineTo(-meta, alta);
    s.closePath();
    for (const a of aperture.filter((b) => b.y > 0)) {
        const buco = new THREE.Path();
        buco.moveTo(a.x - a.larga / 2, a.y);
        buco.lineTo(a.x - a.larga / 2, a.y + a.alta);
        buco.lineTo(a.x + a.larga / 2, a.y + a.alta);
        buco.lineTo(a.x + a.larga / 2, a.y);
        buco.closePath();
        s.holes.push(buco);
    }
    return s;
}

/**
 * Crea una casa e la aggiunge alla scena.
 * aperture: { lato: 'sud'|'nord'|'est'|'ovest', tipo, x, y, chiusa, accostata, lume } con x dal centro della facciata vista da fuori.
 * unita: lati ('est', 'ovest') appoggiati a un'altra casa, dove il tetto non sporge.
 */
export function creaCasa(scene, ostacoli, coperture, { x, z, larga, fonda, alta, giro = 0, tinta = 0xffffff, muri = 'intonaco', aperture = [], camino = null, unita = [] }) {
    const pezzi = {};
    const metti = (materiale, geometria, ...mosse) => {
        const g = geometria.index ? geometria.toNonIndexed() : geometria;
        mosse.forEach((mossa) => g.applyMatrix4(mossa));
        (pezzi[materiale] ??= []).push(g);
    };
    const sposta = (a, b, c) => new THREE.Matrix4().makeTranslation(a, b, c);
    const colmo = (fonda / 2) * PENDENZA;

    // --- Facciate ---
    const lati = {
        sud: { angolo: 0, distanza: fonda / 2, lunga: larga },
        nord: { angolo: Math.PI, distanza: fonda / 2, lunga: larga },
        est: { angolo: Math.PI / 2, distanza: larga / 2, lunga: fonda, colmo },
        ovest: { angolo: -Math.PI / 2, distanza: larga / 2, lunga: fonda, colmo },
    };
    for (const [nome, lato] of Object.entries(lati)) {
        const sue = aperture.filter((a) => a.lato === nome).map((a) => ({ ...APERTURE[a.tipo], y: APERTURE[a.tipo].soglia, ...a }));
        const gira = new THREE.Matrix4().makeRotationY(lato.angolo).multiply(sposta(0, 0, lato.distanza));
        // Le facciate lunghe si fermano contro lo spessore dei muri di testa.
        const tratto = lato.colmo ? lato.lunga : lato.lunga - MURO * 2;
        const muro = new THREE.ExtrudeGeometry(sagoma(tratto, alta, lato.colmo, sue), { depth: MURO, bevelEnabled: false });
        metti(muri, stendi(muro.applyMatrix4(sposta(0, 0, -MURO)), PASSO[muri]), gira);
        if (muri === 'pietra') { sue.forEach((a, i) => serramento(metti, sposta, gira, a, i)); continue; }
        const piede = lato.colmo ? lato.lunga : lato.lunga + 0.1;
        // Lo zoccolo è a tratti, interrotto dalle porte. Sta tutto fuori dal muro: due facce sullo stesso piano sfarfallano.
        const varchi = sue.filter((a) => a.y === 0).sort((a, b) => a.x - b.x);
        let inizio = -piede / 2;
        for (const { x: dove, larga: vano } of [...varchi, { x: piede / 2, larga: 0 }]) {
            const tratta = dove - vano / 2 - inizio;
            const pietra = new THREE.BoxGeometry(tratta, ZOCCOLO, 0.05).applyMatrix4(sposta(inizio + tratta / 2, ZOCCOLO / 2, 0.025));
            metti('pietra', stendi(pietra, PASSO.pietra), gira);
            inizio = dove + vano / 2;
        }
        sue.forEach((a, i) => serramento(metti, sposta, gira, a, i));
    }

    // --- Tetto ---
    const sinistra = unita.includes('ovest') ? 0 : SPORTO;
    const destra = unita.includes('est') ? 0 : SPORTO;
    const tettoLargo = larga + sinistra + destra;
    const centro = (destra - sinistra) / 2;
    const inclinazione = Math.atan(PENDENZA);
    const falda = (fonda / 2 + SPORTO) / Math.cos(inclinazione);
    const cima = alta + colmo;
    for (const verso of [1, -1]) {
        // Origine sul colmo, la falda scende lungo +Z; per l'altra metà si gira tutto.
        const posa = new THREE.Matrix4().makeRotationY(verso > 0 ? 0 : Math.PI)
            .premultiply(sposta(centro, cima, 0))
            .multiply(new THREE.Matrix4().makeRotationX(inclinazione));
        // Una falda è un filo più corta: sul colmo le testate si incrociano.
        const lunga = verso > 0 ? tettoLargo : tettoLargo - 0.02;
        metti('coppi', scatola(lunga, 0.1, falda, PASSO.coppi), sposta(0, 0.15, falda / 2), posa);
        metti('assi', scatola(lunga - 0.04, 0.13, falda - 0.04, PASSO.assi), sposta(0, 0.036, falda / 2), posa);
        // Travetti sotto la gronda
        const quanti = Math.round(tettoLargo / 0.75);
        for (let i = 0; i <= quanti; i++) {
            const dove = -tettoLargo / 2 + 0.1 + (i * (tettoLargo - 0.2)) / quanti;
            metti('assi', scatola(0.09, 0.12, SPORTO + 0.35, PASSO.assi), sposta(dove, -0.06, falda - (SPORTO + 0.35) / 2 - 0.08), posa);
        }
        // L'ultima fila di coppi, in rilievo sulla gronda
        for (let dove = -tettoLargo / 2 + 0.1; dove < tettoLargo / 2 - 0.05; dove += 0.2) {
            metti('coppi', coppo(0.1, 0.42), sposta(dove, 0.16, falda - 0.17), posa);
        }
    }
    for (let dove = -tettoLargo / 2 + 0.2; dove < tettoLargo / 2; dove += 0.38) {
        metti('coppi', coppo(0.15, 0.42), new THREE.Matrix4().makeRotationY(Math.PI / 2), sposta(centro + dove, cima + 0.17, 0));
    }
    if (camino) {
        const base = cima - Math.abs(camino.z) * PENDENZA;
        metti(muri, scatola(0.65, 1.7, 0.65, PASSO[muri]), sposta(camino.x, base + 0.5, camino.z));
        metti('lastra', scatola(0.85, 0.08, 0.85, PASSO.pietra), sposta(camino.x, base + 1.38, camino.z));
        for (const [a, b] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
            metti('lastra', scatola(0.16, 0.28, 0.16, PASSO.pietra), sposta(camino.x + a * 0.25, base + 1.56, camino.z + b * 0.25));
        }
        metti('lastra', scatola(0.9, 0.07, 0.9, PASSO.pietra), sposta(camino.x, base + 1.73, camino.z));
    }

    // --- Mesh, una per materiale ---
    const materiali = { ...materialiComuni(), intonaco: intonaco(tinta), ...(muri === 'pietra' && { pietra: pietra(tinta) }) };
    const casa = new THREE.Group();
    for (const [nome, geometrie] of Object.entries(pezzi)) {
        const mesh = new THREE.Mesh(mergeGeometries(geometrie), materiali[nome]);
        mesh.castShadow = mesh.receiveShadow = nome !== 'buio';
        if (nome === 'lume') mesh.onBeforeRender = tremola;
        casa.add(mesh);
    }
    casa.position.set(x, 0, z);
    casa.rotation.y = giro * Math.PI / 2;
    scene.add(casa);

    // --- Ingombri: il corpo ferma passi e sguardi, il tetto fa solo ombra ---
    const ingombro = (semiX, basso, alto, semiZ) => {
        const [a, b] = giro % 2 ? [semiZ, semiX] : [semiX, semiZ];
        return new THREE.Box3(new THREE.Vector3(x - a, basso, z - b), new THREE.Vector3(x + a, alto, z + b));
    };
    const corpo = ingombro(larga / 2, 0, alta, fonda / 2);
    ostacoli.push(corpo);
    coperture.push(corpo);
    for (let i = 0; i < 4; i++) {
        coperture.push(ingombro(larga / 2, alta + (colmo * i) / 4, alta + (colmo * (i + 1)) / 4, (fonda / 2) * (1 - (i + 0.5) / 4)));
    }
    return casa;
}

// La fiamma non sta mai ferma del tutto.
function tremola() {
    const t = performance.now() / 1000;
    comuni.lume.emissiveIntensity = LUME * (0.9 + 0.07 * Math.sin(t * 2.3) + 0.05 * Math.sin(t * 7.1 + Math.sin(t * 3.7)));
}

// Mezzo coppo, aperto verso il basso, lungo l'asse Z.
function coppo(raggio, lungo) {
    const g = new THREE.CylinderGeometry(raggio, raggio * 0.85, lungo, 6, 1, false, -Math.PI / 2, Math.PI);
    g.rotateX(-Math.PI / 2);
    const { uv } = g.attributes;
    // Un ritaglio della texture largo un solo coppo
    for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.415 + uv.getX(i) * 0.03, uv.getY(i) * 0.16);
    return g;
}

function serramento(metti, sposta, gira, a, i) {
    const { larga, alta, tipo } = a;
    const mezzo = a.y + alta / 2;
    const pannello = (materiale, w, h, dx, z, ...prima) => metti(materiale, new THREE.PlaneGeometry(w, h), ...prima, sposta(a.x + dx, mezzo, z), gira);
    const trave = (w, h, z) => metti('assi', scatola(w, h, 0.3, PASSO.assi), sposta(a.x, a.y + alta + h / 2 - 0.02, z), gira);

    if (tipo === 'finestra') {
        pannello(a.lume ? 'lume' : 'finestra', larga, alta, 0, -0.17);
        metti('lastra', scatola(larga + 0.3, 0.08, 0.32, PASSO.pietra), sposta(a.x, a.y - 0.02, -0.06), gira);
        for (const verso of [-1, 1]) {
            const anta = new THREE.BoxGeometry(larga / 2, alta, 0.04);
            // Il cardine è sul bordo del vano: aperta sta quasi piatta contro il muro, ma mai uguale alle altre.
            const aperta = a.chiusa ? 0 : a.accostata ? 0.5 + ((i + (verso > 0 ? 1 : 0)) % 3) * 0.22 : Math.PI - 0.06 - ((i * 7 + (verso > 0 ? 3 : 0)) % 5) * 0.05;
            metti('persiana', anta,
                sposta((-verso * larga) / 4, 0, 0),
                new THREE.Matrix4().makeRotationY(verso * aperta),
                sposta(a.x + (verso * larga) / 2, mezzo, a.chiusa ? -0.04 : 0.03), gira);
        }
    } else if (tipo === 'porta') {
        pannello('porta', larga, alta, 0, -0.2);
        trave(larga + 0.5, 0.2, -0.12);
        metti('lastra', scatola(larga + 0.3, 0.12, 0.6, PASSO.pietra), sposta(a.x, 0.06, 0.1), gira);
    } else if (tipo === 'portone') {
        pannello('portone', larga, alta, 0, -0.15);
        trave(larga + 0.6, 0.28, -0.11);
        metti('buio', new THREE.PlaneGeometry(0.03, alta), sposta(a.x, mezzo, -0.145), gira);
    } else {
        pannello('buio', larga, alta, 0, -0.3);
        trave(larga + 0.5, 0.18, -0.12);
    }
}
