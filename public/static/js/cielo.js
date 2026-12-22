import * as THREE from 'three';

// Cielo notturno come quello del gioco: l'alone largo e morbido della luna, che dal grigio lilla passa all'indaco e
// si spegne a sessanta gradi, e la luna nella direzione da cui arriva la luce.
// Le stelle sono quelle vere della notte fra il 14 e il 15 settembre 1943, alle 2:15 ora legale, a 45,34° N 8,04° E
// (luogo e data del cielo del gioco), con Marte e Saturno: posizioni da static/data/stelle.dat, già girate perché la
// luna di quella notte cada dove sta la luce. Fonte: Yale Bright Star Catalogue, 5a ed.; luna e pianeti: NASA/JPL Horizons.
// Ogni stella 8 byte: direzione x, y, z (int16 / 32767), magnitudine ((m + 3) * 25), colore ((B-V + 0,5) * 100).
export const ORIZZONTE = 0x0e1727; // anche colore della foschia, così le colline vi si perdono
const RAGGIO = 420;
// La luna di quella notte: grande come nel cielo vero, girata e illuminata di conseguenza. Mappa: NASA (static/img/minigioco/CREDITI.txt).
const LUNA = { immagine: '/static/img/minigioco/luna.webp', gradi: 0.5524, disco: 248 / 256 }; // disco: quanta parte dell'immagine occupa

// Il colore così come va sullo schermo, senza passare per la luce lineare.
const schermo = (hex) => new THREE.Color().setHex(hex, THREE.LinearSRGBColorSpace);

async function caricaStelle() {
    const risposta = await fetch('/static/data/stelle.dat');
    if (!risposta.ok) throw new Error(`stelle.dat: ${risposta.status}`);
    return risposta.arrayBuffer();
}

export async function caricaCielo() {
    const [stelle, luna] = await Promise.all([caricaStelle(), new THREE.TextureLoader().loadAsync(LUNA.immagine)]);
    luna.colorSpace = THREE.SRGBColorSpace;
    return { stelle, luna };
}

function creaStelle(dati, versoLuna) {
    const geometria = new THREE.BufferGeometry();
    geometria.setAttribute('position', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(new Int16Array(dati), 4), 3, 0, true));
    geometria.setAttribute('aspetto', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(new Uint8Array(dati), 8), 2, 6));
    const punti = new THREE.Points(geometria, new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { luna: { value: versoLuna }, scala: { value: 1 } },
        vertexShader: `
            attribute vec2 aspetto;
            uniform vec3 luna;
            uniform float scala;
            varying vec3 tinta;
            void main() {
                vec3 d = normalize(position);
                float magnitudine = aspetto.x / 25.0 - 3.0, bv = aspetto.y / 100.0 - 0.5;
                // Dalle più vive alle più deboli il salto è attenuato, come lo vede l'occhio
                float luce = pow(10.0, -0.17 * (magnitudine - 2.0));
                vec3 colore = mix(vec3(0.74, 0.84, 1.0), vec3(1.0, 0.97, 0.92), smoothstep(-0.2, 0.7, bv));
                colore = mix(colore, vec3(1.0, 0.74, 0.5), smoothstep(0.8, 1.8, bv));
                // Verso l'orizzonte e nell'alone della luna restano solo le più vive
                float alone = 1.0 - pow(min(degrees(acos(clamp(dot(d, luna), -1.0, 1.0))) / 62.0, 1.0), 1.35);
                tinta = colore * min(luce, 1.0) * smoothstep(0.01, 0.2, d.y) * (1.0 - smoothstep(0.25, 0.85, alone));
                gl_PointSize = scala * (2.3 + 1.7 * min(luce, 2.0));
                gl_Position = projectionMatrix * modelViewMatrix * vec4(d * ${(RAGGIO * 0.97).toFixed(1)}, 1.0);
            }`,
        fragmentShader: `
            varying vec3 tinta;
            void main() { gl_FragColor = vec4(tinta * smoothstep(0.5, 0.1, length(gl_PointCoord - 0.5)), 1.0); }`
    }));
    // Grandezza in proporzione alla finestra, così le stelle non si perdono sugli schermi fitti.
    const misura = new THREE.Vector2();
    punti.onBeforeRender = (renderer) => { punti.material.uniforms.scala.value = Math.max(renderer.getDrawingBufferSize(misura).y / 950, 0.8); };
    punti.frustumCulled = false;
    punti.renderOrder = -1.5;
    return punti;
}

// Ritorna il cielo, che va tenuto centrato sulla camera: le direzioni restano esatte ovunque si cammini.
export function creaCielo(versoLuna, immagini) {
    const cielo = new THREE.Group();
    const volta = new THREE.Mesh(new THREE.SphereGeometry(RAGGIO, 32, 20), new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: { luna: { value: versoLuna }, orizzonte: { value: schermo(ORIZZONTE) }, zenit: { value: schermo(0x04060f) } },
        vertexShader: 'varying vec3 verso; void main() { verso = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `
            varying vec3 verso;
            uniform vec3 luna, orizzonte, zenit;
            void main() {
                vec3 d = normalize(verso);
                // Colori già pronti per lo schermo: l'alone segue la curva misurata nel gioco
                vec3 colore = mix(orizzonte, zenit, smoothstep(0.0, 0.6, d.y));
                float gradi = degrees(acos(clamp(dot(d, luna), -1.0, 1.0)));
                float alone = 1.0 - pow(min(gradi / 62.0, 1.0), 1.35);
                colore += mix(vec3(0.16, 0.15, 0.26), vec3(0.34, 0.335, 0.36), alone) * alone;
                // Il disco è piccolo come nel vero: a farlo sembrare luna piena è il bagliore stretto che ha intorno
                colore += vec3(1.0, 0.98, 0.92) * (0.34 * exp(-gradi / 0.55) + 0.1 * exp(-gradi / 2.6));
                // Un filo di grana: senza, la sfumatura si vede a gradini
                colore += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 160.0;
                gl_FragColor = vec4(colore, 1.0);
            }`,
    }));
    volta.renderOrder = -2;
    volta.frustumCulled = false;
    cielo.add(volta, creaStelle(immagini.stelle, versoLuna));

    const luna = new THREE.Sprite(new THREE.SpriteMaterial({ map: immagini.luna, color: new THREE.Color(2.8, 2.8, 2.8), fog: false, toneMapped: false, depthWrite: false }));
    luna.position.copy(versoLuna).multiplyScalar(RAGGIO * 0.95);
    luna.scale.setScalar(RAGGIO * 0.95 * 2 * Math.tan(THREE.MathUtils.degToRad(LUNA.gradi / 2)) / LUNA.disco);
    luna.renderOrder = -1;
    cielo.add(luna);
    return cielo;
}
