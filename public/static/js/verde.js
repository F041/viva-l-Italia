import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { texture } from './casa.js';

// Terreno, alberi, erba e filari del villaggio. Alberi, vite ed erba crescono da codice, senza modelli scaricati.

// Casualità ripetibile: il villaggio è uguale a ogni partita.
export function creaCaso(seme) {
    return () => {
        seme = (seme + 0x6d2b79f5) | 0;
        let t = Math.imul(seme ^ (seme >>> 15), 1 | seme);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function disegna(lato, tratto) {
    const tela = document.createElement('canvas');
    tela.width = tela.height = lato;
    tratto(tela.getContext('2d'), lato);
    const t = new THREE.CanvasTexture(tela);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
}

const MEZZA_MAPPA = 50;

// Piano dentro la mappa, colline tutto intorno.
export function quota(x, z) {
    const fuori = Math.max(0, Math.hypot(x, z) - MEZZA_MAPPA - 8);
    return Math.min(1, fuori / 60) ** 1.5 * (17 + 7 * Math.sin(x * 0.045 + 1) + 6 * Math.sin(z * 0.06 + x * 0.02));
}

// sentieri: elenco di spezzate [[x, z], ...]. Ritorna suSentiero(x, z) da 0 a 1.
export function creaTerreno(scene, sentieri) {
    const LATO = 512;
    const tela = document.createElement('canvas');
    tela.width = tela.height = LATO;
    const penna = tela.getContext('2d', { willReadFrequently: true });
    const px = (v) => ((v + MEZZA_MAPPA) / (2 * MEZZA_MAPPA)) * LATO;
    penna.fillRect(0, 0, LATO, LATO);
    penna.lineCap = penna.lineJoin = 'round';
    for (const [largo, forza] of [[3.6, 0.25], [2.8, 0.35], [2, 0.5], [1.2, 0.7]]) {
        penna.strokeStyle = `rgba(255,255,255,${forza})`;
        penna.lineWidth = (largo / (2 * MEZZA_MAPPA)) * LATO;
        for (const [primo, ...altri] of sentieri) {
            penna.beginPath();
            penna.moveTo(px(primo[0]), px(primo[1]));
            altri.forEach((p) => penna.lineTo(px(p[0]), px(p[1])));
            penna.stroke();
        }
    }
    const punti = penna.getImageData(0, 0, LATO, LATO).data;
    const maschera = new THREE.CanvasTexture(tela);
    maschera.flipY = false;

    const geometria = new THREE.PlaneGeometry(320, 320, 80, 80).rotateX(-Math.PI / 2);
    const { position } = geometria.attributes;
    for (let i = 0; i < position.count; i++) position.setY(i, quota(position.getX(i), position.getZ(i)));
    geometria.computeVertexNormals();

    const materiale = new THREE.MeshStandardMaterial({ map: texture.prato, roughness: 1 });
    materiale.onBeforeCompile = (shader) => {
        shader.uniforms.sentiero = { value: texture.sentiero };
        shader.uniforms.maschera = { value: maschera };
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nvarying vec2 vSuolo;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSuolo = position.xz;');
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', '#include <common>\nvarying vec2 vSuolo;\nuniform sampler2D sentiero;\nuniform sampler2D maschera;')
            .replace('#include <map_fragment>', `
                vec3 erba = texture2D(map, vSuolo / 3.1).rgb;
                float macchia = texture2D(map, vSuolo / 41.0).g;
                erba *= mix(0.55, 1.15, smoothstep(0.1, 0.5, macchia));
                vec3 terra = texture2D(sentiero, vSuolo / 2.6).rgb;
                float battuto = texture2D(maschera, vSuolo / ${2 * MEZZA_MAPPA}.0 + 0.5).r;
                battuto = smoothstep(0.25, 0.75, battuto + (macchia - 0.3) * 0.5);
                diffuseColor.rgb *= mix(erba, terra * 0.8, battuto);`);
    };
    const suolo = new THREE.Mesh(geometria, materiale);
    suolo.receiveShadow = true;
    scene.add(suolo);

    return (x, z) => {
        const [a, b] = [Math.floor(px(x)), Math.floor(px(z))];
        return a < 0 || b < 0 || a >= LATO || b >= LATO ? 0 : punti[(b * LATO + a) * 4] / 255;
    };
}

// Vite: foglie e grappoli disegnati qui. Un riquadro è un tralcio largo circa settanta centimetri.

const tinta = (caso, [h, dh], [s, ds], [l, dl]) => `hsl(${h + caso() * dh}, ${s + caso() * ds}%, ${l + caso() * dl}%)`;

// Foglia di vite: cinque lobi a punta.
function fogliaVite(penna, lunga, colore) {
    penna.fillStyle = colore;
    penna.beginPath();
    penna.moveTo(0, 0);
    for (const [gradi, r] of [[-150, 0.4], [-115, 0.3], [-72, 0.58], [-42, 0.36], [0, 0.72], [42, 0.36], [72, 0.58], [115, 0.3], [150, 0.4]]) {
        const a = gradi * Math.PI / 180;
        penna.lineTo((0.28 + Math.cos(a) * r) * lunga, Math.sin(a) * r * lunga);
    }
    penna.fill();
}

function grappolo(penna, x, y, raggio, caso) {
    for (let i = 0; i < 26; i++) {
        const giu = caso();
        penna.fillStyle = `hsl(${255 + caso() * 30}, 22%, ${12 + caso() * 12}%)`;
        penna.beginPath();
        penna.arc(x + (caso() - 0.5) * raggio * 1.7 * (1 - giu * 0.8), y + giu * raggio * 2.6, raggio * 0.24, 0, 6.28);
        penna.fill();
    }
}

// lunga e grande sono parti del riquadro; h, s, l: colore di partenza e quanto può variare.
const VITE = { foglia: fogliaVite, quante: 46, lunga: 0.27, h: [62, 36], s: [24, 12], l: [16, 14], frutto: grappolo, frutti: 3, grande: 0.06 };

function tralcio({ foglia, quante, lunga, h, s, l, frutto, frutti, grande }, caso) {
    return disegna(512, (penna, lato) => {
        for (let i = 0; i < quante; i++) {
            const angolo = caso() * Math.PI * 2;
            const raggio = Math.sqrt(caso()) * lato * (0.47 - lunga * 0.5);
            // Le ultime foglie stanno sopra e prendono più luce.
            const sopra = i / quante;
            penna.save();
            penna.translate(lato / 2 + Math.cos(angolo) * raggio, lato / 2 + Math.sin(angolo) * raggio);
            penna.rotate(angolo + (caso() - 0.5) * 2.4);
            const misura = lato * lunga * (0.75 + caso() * 0.3);
            penna.translate(-misura * 0.45, 0);
            foglia(penna, misura, tinta(caso, h, s, [l[0] + sopra * l[1] * 0.6, l[1] * 0.4]));
            penna.restore();
        }
        for (let i = 0; i < frutti; i++) {
            const angolo = i * 2.4 + caso(), raggio = lato * (0.08 + caso() * 0.2);
            frutto(penna, lato / 2 + Math.cos(angolo) * raggio, lato / 2 + Math.sin(angolo) * raggio, lato * grande, caso);
        }
    });
}

// Foglie e fili si vedono dai due lati, ma prendono luce allo stesso modo: senza, il retro resta nero.
function fogliame(map, alphaTest) {
    const materiale = new THREE.MeshStandardMaterial({ map, alphaTest, side: THREE.DoubleSide, roughness: 1 });
    materiale.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>',
            THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'));
    };
    return materiale;
}

// I rametti degli alberi: quattro in una texture sola (foglie vere scansionate, vedi casa/CREDITI.txt).
let foglieAlberi = null;
function materialeRametti() {
    if (foglieAlberi) return foglieAlberi;
    foglieAlberi = new THREE.MeshStandardMaterial({ map: texture.rametti, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 1, vertexColors: true });
    // La texture ha il colore già moltiplicato per la trasparenza: diviso qui, i bordi delle foglie non diventano scuri.
    // Da lontano le foglie si fondono e la trasparenza cala: si compensa, o la chioma si svuota.
    foglieAlberi.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'))
            .replace('#include <map_fragment>', `
                vec4 foglia = texture2D(map, vMapUv);
                float sfocata = max(0.0, log2(max(length(dFdx(vMapUv)), length(dFdy(vMapUv))) * 1024.0));
                diffuseColor.rgb *= foglia.rgb / max(foglia.a, 0.05);
                diffuseColor.a *= foglia.a * (1.0 + sfocata * 0.22);`);
    };
    return foglieAlberi;
}

// Riempie di tralci il volume del filare. dentro() dà il punto e il centro da cui le normali puntano in fuori;
// apre: di quanto i tralci escono dal piano.
function chioma(caso, quanti, lato, dentro, apre) {
    const pezzi = [];
    const n = new THREE.Vector3();
    for (let i = 0; i < quanti; i++) {
        const { punto, centro } = dentro(i);
        const g = new THREE.PlaneGeometry(lato, lato);
        g.rotateZ((caso() - 0.5) * apre).rotateX((caso() - 0.5) * apre).rotateY((caso() - 0.5) * apre * 1.4).translate(punto.x, punto.y, punto.z);
        for (let k = 0; k < 4; k++) {
            n.fromBufferAttribute(g.attributes.position, k).sub(centro).normalize();
            g.attributes.normal.setXYZ(k, n.x, n.y, n.z);
        }
        pezzi.push(g);
    }
    return mergeGeometries(pezzi);
}

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// Tronco o ramo lungo una spezzata, che si assottiglia da r0 a r1. La corteccia è stesa in metri.
function ramo(pezzi, punti, r0, r1, lati = 7) {
    const tratti = punti.length - 1;
    for (let i = 0; i < tratti; i++) {
        const [da, a] = [punti[i], punti[i + 1]];
        const lungo = da.distanceTo(a), raggio = (k) => r0 + (r1 - r0) * (k / tratti);
        const g = new THREE.CylinderGeometry(raggio(i + 1), raggio(i), lungo * 1.03, lati, 1, true);
        const giri = Math.max(1, Math.round(raggio(i) * 5)), { uv } = g.attributes;
        for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * giri, uv.getY(k) * lungo * 0.7);
        g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), a.clone().sub(da).normalize()));
        pezzi.push(g.translate((da.x + a.x) / 2, (da.y + a.y) / 2, (da.z + a.z) / 2));
    }
}

// Un ramo che cresce: parte da "da" verso "verso", a ogni tratto devia un poco e risale verso la luce.
function cresci(caso, da, verso, lungo, tratti, storto, risale) {
    const punti = [da.clone()], v = verso.clone().normalize();
    for (let i = 0; i < tratti; i++) {
        punti.push(punti[i].clone().addScaledVector(v, lungo / tratti));
        v.add(V((caso() - 0.5) * storto, (caso() - 0.5) * storto + risale, (caso() - 0.5) * storto)).normalize();
    }
    return punti;
}

// Punto e direzione a una frazione t della spezzata.
function lungoIl(punti, t) {
    const k = Math.min(t * (punti.length - 1), punti.length - 1.001), i = Math.floor(k);
    return { p: punti[i].clone().lerp(punti[i + 1], k - i), v: punti[i + 1].clone().sub(punti[i]).normalize() };
}

// Le foglie di una pianta: ogni rametto della texture nasce da un ramo e ne segue la direzione.
// riquadro: quale dei quattro rametti. centro e raggi della chioma servono a luce e penombra.
class Fogliame {
    constructor(caso, riquadro, centro, raggi, doppio) {
        Object.assign(this, { caso, centro, raggi, doppio, posizioni: [], normali: [], uv: [], colori: [], indici: [] });
        this.u = (riquadro % 2) / 2;
        this.v = riquadro < 2 ? 0.5 : 0;
    }

    rametto(p, verso, lato) {
        const { caso } = this;
        const su = verso.clone().normalize();
        const fianco = V(caso() - 0.5, (caso() - 0.5) * 0.4, caso() - 0.5).cross(su).normalize();
        this.riquadro(p, su, fianco, lato);
        // Un secondo piano di traverso: visto di taglio il rametto non sparisce
        if (this.doppio) this.riquadro(p, su, fianco.clone().applyAxisAngle(su, 1.2 + caso() * 0.6), lato * 0.9);
    }

    riquadro(p, su, fianco, lato) {
        const { caso, centro, raggi, posizioni, normali, uv, colori, indici } = this;
        const primo = posizioni.length / 3, chiaro = 0.85 + caso() * 0.3, specchio = caso() < 0.5 ? -1 : 1;
        for (const [a, b] of [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]]) {
            const q = p.clone().addScaledVector(fianco, a * lato * specchio).addScaledVector(su, b * lato);
            const fuori = q.clone().sub(centro).divide(raggi), d = fuori.length();
            // Dentro la chioma e in basso arriva poca luce
            const luce = chiaro * THREE.MathUtils.lerp(0.42, 1, THREE.MathUtils.smoothstep(d + fuori.y * 0.2, 0.3, 1));
            fuori.y += 0.25;
            fuori.normalize();
            posizioni.push(q.x, q.y, q.z);
            normali.push(fuori.x, fuori.y, fuori.z);
            uv.push(this.u + 0.003 + (a + 0.5) * 0.494, this.v + 0.003 + b * 0.494);
            colori.push(luce, luce, luce);
        }
        indici.push(primo, primo + 1, primo + 2, primo, primo + 2, primo + 3);
    }

    geometria() {
        const g = new THREE.BufferGeometry();
        for (const [nome, dati, passo] of [['position', this.posizioni, 3], ['normal', this.normali, 3], ['uv', this.uv, 2], ['color', this.colori, 3]]) g.setAttribute(nome, new THREE.Float32BufferAttribute(dati, passo));
        return g.setIndex(this.indici);
    }
}

// Albero d'alto fusto. alto: altezza; base: dove comincia la chioma; largo: suo raggio; apre: quanto i rami
// si scostano dalla verticale, in basso e in cima; storto: quanto sono contorti; rametto: lato in metri.
function altoFusto({ alto, tronco, base, largo, rami, apre, storto, rametto, riquadro }, caso, lontano) {
    const legno = [];
    const centro = V(0, base + (alto - base) * 0.45, 0), raggi = V(largo, (alto - base) * 0.58, largo);
    const foglie = new Fogliame(caso, riquadro, centro, raggi, !lontano);
    const lato = lontano ? rametto * 1.65 : rametto;
    const fusto = cresci(caso, V(0, 0.4, 0), V(0, 1, 0), alto * 0.86, 7, storto * 0.35, 0.12);
    ramo(legno, [V(0, -0.4, 0), V(0, 0.42, 0)], tronco * 1.5, tronco, lontano ? 6 : 11);
    ramo(legno, fusto, tronco, 0.05, lontano ? 6 : 11);
    const spessore = (t) => tronco * (1 - t) + 0.05 * t;

    for (let i = 0; i < rami; i++) {
        const t = i / (rami - 1);
        const quota = THREE.MathUtils.lerp((base - 0.4) / (alto * 0.86), 0.94, t ** 0.9);
        const { p } = lungoIl(fusto, quota);
        const giro = i * 2.4 + (caso() - 0.5) * 0.8, scosta = THREE.MathUtils.lerp(...apre, t);
        // Sagoma a cupola: rami più lunghi poco sopra la base
        const lungo = Math.max(largo * Math.sqrt(Math.max(1 - ((t - 0.28) / 0.8) ** 2, 0.05)), 1.2) * (0.85 + caso() * 0.3);
        const verso = V(Math.cos(giro) * Math.sin(scosta), Math.cos(scosta), Math.sin(giro) * Math.sin(scosta));
        const principale = cresci(caso, p, verso, lungo, 5, storto, 0.07);
        if (!lontano || i < 7) ramo(legno, principale, Math.min(spessore(quota) * 0.62, 0.2), 0.025, lontano ? 4 : 6);
        const SECONDARI = lontano ? 4 : 7;
        for (let k = 0; k < SECONDARI; k++) {
            const s = 0.25 + 0.75 * ((k + 0.5) / SECONDARI);
            const da = lungoIl(principale, s), mano = k % 2 ? 1 : -1;
            const di = da.v.clone().applyAxisAngle(V(0, 1, 0), mano * (0.65 + caso() * 0.75)).add(V(0, (caso() - 0.4) * 1.1, 0)).normalize();
            const corto = (0.6 + lungo * 0.36) * (1.15 - s * 0.5) * (0.8 + caso() * 0.4);
            const secondario = cresci(caso, da.p, di, corto, 2, storto, 0.03);
            if (!lontano) ramo(legno, secondario, 0.035, 0.012, 4);
            const QUANTI = lontano ? 2 : 4;
            for (let n = 0; n < QUANTI; n++) {
                const f = lungoIl(secondario, (n + 0.6) / QUANTI);
                foglie.rametto(f.p, f.v.applyAxisAngle(V(0, 1, 0), (n % 2 ? 1 : -1) * (0.4 + caso() * 0.7)).add(V(0, (caso() - 0.55) * 1, 0)), lato * (0.8 + caso() * 0.35));
            }
        }
        const punta = lungoIl(principale, 1);
        foglie.rametto(punta.p, punta.v, lato);
    }
    const cima = lungoIl(fusto, 1);
    for (let i = 0; i < 6; i++) foglie.rametto(cima.p, V(Math.cos(i * 2.4) * 0.8, 0.6 + caso() * 0.6, Math.sin(i * 2.4) * 0.8), lato);
    return { legno, foglie: foglie.geometria() };
}

// Castagno: chioma larga e piena fin quasi a terra. Rovere: rami contorti, quasi orizzontali in basso.
const CASTAGNO = { alto: 12.5, tronco: 0.42, base: 2.7, largo: 4.3, rami: 19, apre: [1.25, 0.4], storto: 0.3, rametto: 1.25, riquadro: 0 };
const ROVERE = { alto: 11, tronco: 0.38, base: 2.9, largo: 4.4, rami: 17, apre: [1.4, 0.45], storto: 0.62, rametto: 1.1, riquadro: 1 };

// Gelso da foglia: capitozzato ogni anno, tronco basso con la testa grossa e i getti dritti a raggiera.
function gelso(caso) {
    const legno = [], foglie = new Fogliame(caso, 3, V(0, 2.6, 0), V(2, 2, 2), true);
    ramo(legno, [V(0, -0.2, 0), V(0.05, 0.9, 0), V(0, 1.85, 0.06)], 0.3, 0.24, 9);
    // Testa bitorzoluta, gonfia dove si taglia ogni anno
    for (let i = 0; i < 7; i++) {
        const giro = i * 2.4, r = i ? 0.17 + caso() * 0.07 : 0.3;
        legno.push(new THREE.SphereGeometry(r, 7, 5).translate(i && Math.cos(giro) * 0.22, 1.98 + (i ? (caso() - 0.4) * 0.16 : 0), 0.06 + (i && Math.sin(giro) * 0.22)));
    }
    for (let i = 0; i < 26; i++) {
        const giro = i * 2.4 + caso() * 0.4, apre = 0.2 + (i / 26) * 1.05;
        const getto = cresci(caso, V(Math.cos(giro) * 0.2, 2.02, 0.06 + Math.sin(giro) * 0.2), V(Math.cos(giro) * Math.sin(apre), Math.cos(apre), Math.sin(giro) * Math.sin(apre)), 1.5 + caso() * 0.6, 3, 0.12, 0.03);
        ramo(legno, getto, 0.03, 0.01, 4);
        for (let n = 0; n < 5; n++) {
            const { p, v } = lungoIl(getto, 0.25 + n * 0.18);
            foglie.rametto(p, v.add(V((caso() - 0.5) * 1.3, -0.15, (caso() - 0.5) * 1.3)), 0.62 + caso() * 0.2);
        }
    }
    return { legno, foglie: foglie.geometria() };
}

// Nocciolo: cespuglio di polloni che partono da terra e si aprono ad arco.
function nocciolo(caso, lontano) {
    const legno = [], foglie = new Fogliame(caso, 2, V(0, 1.7, 0), V(2.1, 2.3, 2.1), !lontano);
    const quanti = lontano ? 9 : 13, rametti = lontano ? 6 : 11;
    for (let i = 0; i < quanti; i++) {
        const giro = i * 2.4 + caso(), apre = 0.12 + caso() * 0.5;
        const pollone = cresci(caso, V(Math.cos(giro) * 0.2, -0.1, Math.sin(giro) * 0.2), V(Math.cos(giro) * apre, 1, Math.sin(giro) * apre), 3 + caso() * 1.2, 5, 0.16, -0.03);
        if (!lontano || i < 5) ramo(legno, pollone, 0.05, 0.012, 4);
        for (let n = 0; n < rametti; n++) {
            const { p, v } = lungoIl(pollone, 0.14 + 0.86 * (n / (rametti - 1))), lato = n * 2.4 + caso();
            foglie.rametto(p, v.multiplyScalar(0.5).add(V(Math.cos(lato), 0.1 + caso() * 0.3, Math.sin(lato))), (lontano ? 1.35 : 0.95) * (0.8 + caso() * 0.35));
        }
    }
    return { legno, foglie: foglie.geometria() };
}

// Le specie della collina piemontese. tronco: mezzo lato dell'ostacolo. ombra: mezza larghezza, base e cima della chioma.
const SPECIE = {
    castagno: { crea: (caso, lontano) => altoFusto(CASTAGNO, caso, lontano), corteccia: 0xb9aea2, tronco: 0.42, ombra: [3.7, 3, 11.5] },
    rovere: { crea: (caso, lontano) => altoFusto(ROVERE, caso, lontano), corteccia: 0xa89f94, tronco: 0.38, ombra: [3.8, 3.2, 10.5] },
    gelso: { crea: gelso, corteccia: 0xd8c39c, tronco: 0.3, ombra: [1.6, 2.4, 4.2] },
    nocciolo: { crea: nocciolo, corteccia: 0xb7a58e, tronco: 0.9, ombra: [1.6, 0.6, 3.8] },
};
const VARIANTI = 3;

// Alberi: [x, z, scala, specie]. Dentro la mappa il tronco ferma passi e sguardi, la chioma fa ombra;
// quelli del bosco sulle colline sono più semplici e fuori dalla portata delle ombre.
export function piantaAlberi(scene, ostacoli, coperture, posti) {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), su = V(0, 1, 0);
    const lontano = ([x, z]) => Math.max(Math.abs(x), Math.abs(z)) > MEZZA_MAPPA;
    Object.entries(SPECIE).forEach(([nome, { crea, corteccia }], seme) => {
        const materialeLegno = new THREE.MeshStandardMaterial({ map: texture.corteccia, roughness: 1, color: corteccia });
        for (const via of [false, true]) {
            const suoi = posti.filter((posto) => posto[3] === nome && lontano(posto) === via);
            for (let i = 0; i < Math.min(VARIANTI, suoi.length); i++) {
                const modello = crea(creaCaso(21 + seme * 10 + i), via);
                const questi = suoi.filter((_, k) => k % VARIANTI === i);
                for (const [geometria, materiale] of [[mergeGeometries(modello.legno.map((g) => (g.index ? g.toNonIndexed() : g))), materialeLegno], [modello.foglie, materialeRametti()]]) {
                    const mesh = new THREE.InstancedMesh(geometria, materiale, questi.length);
                    questi.forEach(([x, z, scala], k) => {
                        m.compose(V(x, quota(x, z), z), q.setFromAxisAngle(su, x * 1.7 + z), V(scala, scala, scala));
                        mesh.setMatrixAt(k, m);
                    });
                    mesh.castShadow = mesh.receiveShadow = !via;
                    scene.add(mesh);
                }
            }
        }
    });
    for (const posto of posti) {
        if (lontano(posto)) continue;
        const [x, z, s, nome] = posto;
        const { tronco, ombra: [largo, base, cima] } = SPECIE[nome];
        ostacoli.push(new THREE.Box3(V(x - tronco * s, 0, z - tronco * s), V(x + tronco * s, 2.4 * s, z + tronco * s)));
        coperture.push(new THREE.Box3(V(x - largo * s, base * s, z - largo * s), V(x + largo * s, cima * s, z + largo * s)));
    }
}

// Ciuffi d'erba, via da muri e sentieri. Sono in ordine sparso: disegnarne solo una parte dirada tutto il prato.
export function seminaErba(scene, ostacoli, suSentiero, quanti) {
    const caso = creaCaso(3);
    const ciuffo = disegna(128, (penna, lato) => {
        for (let i = 0; i < 34; i++) {
            const x = lato * (0.2 + caso() * 0.6);
            penna.strokeStyle = `hsl(${58 + caso() * 26}, ${20 + caso() * 10}%, ${20 + caso() * 14}%)`;
            penna.lineWidth = 2 + caso() * 2;
            penna.beginPath();
            penna.moveTo(x, lato);
            penna.quadraticCurveTo(x, lato * 0.5, x + (caso() - 0.5) * lato * 0.5, lato * (0.08 + caso() * 0.5));
            penna.stroke();
        }
    });
    const lama = new THREE.PlaneGeometry(0.55, 0.4).translate(0, 0.19, 0);
    const geometria = mergeGeometries([lama.clone(), lama.clone().rotateY(1.05), lama.clone().rotateY(2.1)]);
    geometria.attributes.normal.array.forEach((_, i, n) => { n[i] = i % 3 === 1 ? 1 : 0; });
    const mesh = new THREE.InstancedMesh(geometria, fogliame(ciuffo, 0.4), quanti);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), su = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < quanti;) {
        const [x, z] = [(caso() - 0.5) * 98, (caso() - 0.5) * 98];
        if (suSentiero(x, z) > 0.2 || ostacoli.some((o) => x > o.min.x - 0.2 && x < o.max.x + 0.2 && z > o.min.z - 0.2 && z < o.max.z + 0.2)) continue;
        const s = 0.45 + caso() * 0.6;
        mesh.setMatrixAt(i++, m.compose(new THREE.Vector3(x, 0, z), q.setFromAxisAngle(su, caso() * 6.28), new THREE.Vector3(s, s, s)));
    }
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
}

// Filari di vite lungo X: pali, fili e foglie. Fermano passi e sguardi.
export function creaVigna(scene, ostacoli, filari, legno) {
    const caso = creaCaso(11);
    const pali = [], verde = [];
    for (const { x0, x1, z } of filari) {
        for (let x = x0; x <= x1 + 0.01; x += (x1 - x0) / Math.round((x1 - x0) / 2.5)) {
            pali.push(new THREE.CylinderGeometry(0.045, 0.06, 2, 6).translate(x, 0.95, z));
        }
        for (const y of [0.8, 1.6]) pali.push(new THREE.BoxGeometry(x1 - x0, 0.012, 0.012).translate((x0 + x1) / 2, y, z));
        const mezzo = V((x0 + x1) / 2, -3, z);
        const dentro = () => ({ punto: V(x0 + caso() * (x1 - x0), 0.75 + caso() * 0.95, z + (caso() - 0.5) * 0.25), centro: mezzo });
        verde.push(chioma(caso, Math.round((x1 - x0) * 14), 0.68, dentro, 0.5));
        ostacoli.push(new THREE.Box3(new THREE.Vector3(x0, 0, z - 0.2), new THREE.Vector3(x1, 1.8, z + 0.2)));
    }
    for (const [geometrie, materiale] of [[pali, legno], [verde, fogliame(tralcio(VITE, creaCaso(7)), 0.42)]]) {
        const mesh = new THREE.Mesh(mergeGeometries(geometrie), materiale);
        mesh.castShadow = mesh.receiveShadow = true;
        scene.add(mesh);
    }
}
