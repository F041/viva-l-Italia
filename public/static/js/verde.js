import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { texture } from './casa.js';

// Terreno, alberi, erba e filari del villaggio. Foglie e fili d'erba sono disegnati qui, non scaricati.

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

// Un rametto fitto di foglie lanceolate, come quelle del castagno.
function rametto(caso) {
    return disegna(256, (penna, lato) => {
        for (let i = 0; i < 110; i++) {
            const angolo = caso() * Math.PI * 2;
            const raggio = Math.sqrt(caso()) * lato * 0.36;
            const chiaro = 22 + caso() * 20;
            penna.save();
            penna.translate(lato / 2 + Math.cos(angolo) * raggio, lato / 2 + Math.sin(angolo) * raggio);
            penna.rotate(angolo + (caso() - 0.5) * 1.6);
            penna.fillStyle = `hsl(${78 + caso() * 28}, ${15 + caso() * 10}%, ${chiaro}%)`;
            penna.beginPath();
            penna.ellipse(0, 0, 15 + caso() * 8, 4.5 + caso() * 2.5, 0, 0, Math.PI * 2);
            penna.fill();
            penna.restore();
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

let foglie = null;
const materialeFoglie = () => {
    foglie ??= fogliame(rametto(creaCaso(7)), 0.45);
    return foglie;
};

// Riempie un volume di rametti; le normali puntano in fuori, così la chioma prende luce come una massa.
function chioma(caso, quanti, lato, dentro, centro) {
    const pezzi = [];
    const n = new THREE.Vector3();
    for (let i = 0; i < quanti; i++) {
        const g = new THREE.PlaneGeometry(lato, lato);
        g.rotateZ(caso() * 6.28).rotateX(caso() * 6.28).rotateY(caso() * 6.28);
        const p = dentro();
        g.translate(p.x, p.y, p.z);
        for (let k = 0; k < 4; k++) {
            n.fromBufferAttribute(g.attributes.position, k).sub(centro).normalize();
            g.attributes.normal.setXYZ(k, n.x, n.y, n.z);
        }
        pezzi.push(g);
    }
    return mergeGeometries(pezzi);
}

function creaAlbero(caso) {
    const tronchi = [];
    const ramo = (da, a, spesso, fine) => {
        const g = new THREE.CylinderGeometry(fine, spesso, da.distanceTo(a), 7, 1, true);
        const giro = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), a.clone().sub(da).normalize());
        tronchi.push(g.applyQuaternion(giro).translate(...da.clone().lerp(a, 0.5).toArray()));
    };
    const forca = new THREE.Vector3((caso() - 0.5) * 0.4, 2.3, (caso() - 0.5) * 0.4);
    ramo(new THREE.Vector3(0, -0.2, 0), forca, 0.34, 0.23);
    const cime = [];
    for (let i = 0; i < 5; i++) {
        const angolo = (i / 5) * 6.28 + caso();
        const cima = new THREE.Vector3(Math.cos(angolo) * (1.2 + caso() * 0.7), 3.7 + caso() * 1.5, Math.sin(angolo) * (1.2 + caso() * 0.7));
        ramo(forca, cima, 0.15, 0.05);
        cime.push(cima);
    }
    const centro = new THREE.Vector3(0, 4.3, 0);
    const dentro = () => {
        // Chioma tonda e piena, con qualche bozza attorno alle cime dei rami
        const palla = new THREE.Vector3(caso() - 0.5, caso() - 0.5, caso() - 0.5).normalize();
        if (caso() < 0.35) return palla.add(cime[Math.floor(caso() * cime.length)]);
        const raggio = 0.65 + caso() * 0.35;
        return palla.multiply(new THREE.Vector3(2.2 * raggio, 1.8 * raggio, 2.2 * raggio)).add(centro);
    };
    return { tronco: mergeGeometries(tronchi), chioma: chioma(caso, 150, 1.45, dentro, centro) };
}

// Alberi: [x, z, scala]. Dentro la mappa il tronco ferma passi e sguardi, la chioma fa ombra.
export function piantaAlberi(scene, ostacoli, coperture, posti) {
    const caso = creaCaso(21);
    const corteccia = new THREE.MeshStandardMaterial({ map: texture.corteccia, roughness: 1 });
    const modelli = [creaAlbero(caso), creaAlbero(caso), creaAlbero(caso)];
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), su = new THREE.Vector3(0, 1, 0);
    modelli.forEach((modello, i) => {
        const suoi = posti.filter((_, k) => k % modelli.length === i);
        for (const [geometria, materiale] of [[modello.tronco, corteccia], [modello.chioma, materialeFoglie()]]) {
            const mesh = new THREE.InstancedMesh(geometria, materiale, suoi.length);
            suoi.forEach(([x, z, scala], k) => {
                m.compose(new THREE.Vector3(x, quota(x, z), z), q.setFromAxisAngle(su, x * 1.7 + z), new THREE.Vector3(scala, scala, scala));
                mesh.setMatrixAt(k, m);
            });
            mesh.castShadow = mesh.receiveShadow = true;
            scene.add(mesh);
        }
    });
    for (const [x, z, s] of posti) {
        if (Math.max(Math.abs(x), Math.abs(z)) > MEZZA_MAPPA) continue;
        ostacoli.push(new THREE.Box3(new THREE.Vector3(x - 0.3 * s, 0, z - 0.3 * s), new THREE.Vector3(x + 0.3 * s, 2.4 * s, z + 0.3 * s)));
        coperture.push(new THREE.Box3(new THREE.Vector3(x - 1.9 * s, 3 * s, z - 1.9 * s), new THREE.Vector3(x + 1.9 * s, 5.8 * s, z + 1.9 * s)));
    }
}

// Ciuffi d'erba, via da muri e sentieri.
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
        const dentro = () => new THREE.Vector3(x0 + caso() * (x1 - x0), 0.75 + caso() * 0.95, z + (caso() - 0.5) * 0.25);
        verde.push(chioma(caso, Math.round((x1 - x0) * 7), 0.75, dentro, new THREE.Vector3((x0 + x1) / 2, -3, z)));
        ostacoli.push(new THREE.Box3(new THREE.Vector3(x0, 0, z - 0.2), new THREE.Vector3(x1, 1.8, z + 0.2)));
    }
    for (const [geometrie, materiale] of [[pali, legno], [verde, materialeFoglie()]]) {
        const mesh = new THREE.Mesh(mergeGeometries(geometrie), materiale);
        mesh.castShadow = mesh.receiveShadow = true;
        scene.add(mesh);
    }
}
