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
    const nomi = ['prato', 'sentiero', 'corteccia', 'rametti', 'intonaco', 'pietra', 'pietra-rilievo', 'coppi', 'coppi-rilievo', 'assi', 'portone', 'porta', 'finestra', 'lume', 'persiana'];
    const lette = await Promise.all(nomi.map((nome) => lettore.loadAsync(`${CARTELLA}${nome}.webp`)));
    texture = Object.fromEntries(nomi.map((nome, i) => {
        lette[i].wrapS = lette[i].wrapT = THREE.RepeatWrapping;
        lette[i].anisotropy = 8;
        if (nome === 'rametti') lette[i].premultiplyAlpha = true;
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

// Intonaco, diverso per ogni casa: velature di un secondo colore, colature sotto la gronda, umido che sale da terra,
// rappezzi di malta grigia e, dove è caduto, la pietra sotto. usura va da 0 (rifatto da poco) a 1 (cadente).
function intonaco({ tinta, velo = tinta, usura = 0.4, umido = 1.2 }, seme, alta) {
    const materiale = opaco({ map: texture.intonaco, color: tinta });
    materiale.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, {
            sotto: { value: texture.pietra }, velo: { value: new THREE.Color(velo) }, muro: { value: new THREE.Vector4(usura, umido, seme, alta) }
        });
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nvarying vec2 vMetri;')
            // Metri lungo la facciata, nello spazio della casa: il disegno continua anche sulle testate dei muri
            .replace('#include <begin_vertex>', `#include <begin_vertex>
                vMetri = abs(normal.x) > abs(normal.z) ? vec2(position.z + sign(normal.x) * 23.0, position.y) : vec2(position.x + sign(normal.z) * 11.0, position.y);`);
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', `#include <common>
                varying vec2 vMetri;
                uniform sampler2D sotto;
                uniform vec3 velo;
                uniform vec4 muro; // usura, umido, seme, altezza della casa
                float casoMuro(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
                float chiazze(vec2 p) {
                    vec2 i = floor(p), f = fract(p);
                    f = f * f * (3.0 - 2.0 * f);
                    return mix(mix(casoMuro(i), casoMuro(i + vec2(1, 0)), f.x), mix(casoMuro(i + vec2(0, 1)), casoMuro(i + vec2(1, 1)), f.x), f.y);
                }`)
            .replace('#include <map_fragment>', `
                vec2 metri = vMetri + muro.z * vec2(17.3, 5.1);
                vec3 grana = texture2D(map, metri / ${PASSO.intonaco.toFixed(1)}).rgb;
                float larghe = chiazze(metri * 0.45) * 0.6 + chiazze(metri * 1.3) * 0.4;
                float fini = chiazze(metri * 4.0) * 0.6 + chiazze(metri * 11.0) * 0.4;
                vec3 colore = mix(diffuseColor.rgb, velo, smoothstep(0.3, 0.7, larghe)) * grana * mix(0.86, 1.1, fini);
                // Colature: strisce verticali che partono dalla gronda
                float striscia = chiazze(vec2(metri.x * 5.0, metri.y * 0.25)) * smoothstep(2.6, 0.0, muro.w - vMetri.y);
                colore *= 1.0 - smoothstep(0.35, 0.9, striscia) * (0.25 + 0.45 * muro.x);
                // Rappezzi di malta
                float rappezzo = smoothstep(0.7, 0.74, chiazze(metri * 0.6 + 31.0) * 0.8 + fini * 0.2) * muro.x;
                colore = mix(colore, vec3(0.3, 0.26, 0.21) * grana.g * 1.6, rappezzo * 0.7);
                // Umido e sporco dal basso
                float bagnato = smoothstep(muro.y + 0.9, 0.3, vMetri.y - (larghe - 0.5) * 1.6);
                colore *= mix(vec3(1.0), vec3(0.55, 0.56, 0.52), bagnato);
                // Intonaco caduto: più facile in basso e dove è bagnato; il bordo fa un filo d'ombra
                float tenuta = larghe * 0.65 + fini * 0.35 - bagnato * 0.12 * muro.x;
                float soglia = mix(0.05, 0.37, muro.x);
                float caduto = smoothstep(soglia, soglia - 0.02, tenuta);
                colore *= 1.0 - 0.45 * smoothstep(soglia + 0.045, soglia, tenuta);
                colore = mix(colore, texture2D(sotto, metri / ${PASSO.pietra.toFixed(1)}).rgb * vec3(0.95, 0.88, 0.78), caduto);
                diffuseColor.rgb = colore;`);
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
 * tinta, velo, usura, umido: vedi intonaco().
 * unita: lati ('est', 'ovest') appoggiati a un'altra casa, dove il tetto non sporge.
 */
export function creaCasa(scene, ostacoli, coperture, { x, z, larga, fonda, alta, giro = 0, tinta = 0xffffff, velo, usura, umido, muri = 'intonaco', aperture = [], camino = null, unita = [] }) {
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
    const materiali = { ...materialiComuni(), intonaco: intonaco({ tinta, velo, usura, umido }, x - z, alta), ...(muri === 'pietra' && { pietra: pietra(tinta) }) };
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
