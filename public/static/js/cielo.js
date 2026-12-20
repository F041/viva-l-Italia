import * as THREE from 'three';

// Cielo notturno: sfumatura, stelle, velature e la luna nella direzione da cui arriva la luce.
export const ORIZZONTE = 0x0e1727; // anche colore della foschia, così le colline vi si perdono
const RAGGIO = 420;

// Disco lunare disegnato: chiaro, con i mari appena più scuri.
function discoLunare() {
    const tela = document.createElement('canvas');
    tela.width = tela.height = 256;
    const penna = tela.getContext('2d');
    const tondo = (x, y, r, colore, sfuma = 0.5) => {
        const g = penna.createRadialGradient(x, y, r * sfuma, x, y, r);
        g.addColorStop(0, colore);
        g.addColorStop(1, colore.replace(/[\d.]+\)$/, '0)'));
        penna.fillStyle = g;
        penna.fillRect(0, 0, 256, 256);
    };
    tondo(128, 128, 122, 'rgba(238,236,224,1)', 0.975);
    penna.globalCompositeOperation = 'source-atop';
    for (const [x, y, r, a] of [[88, 84, 40, 0.42], [134, 76, 30, 0.38], [166, 98, 27, 0.4], [184, 130, 20, 0.34], [72, 132, 46, 0.36], [104, 162, 30, 0.28], [202, 88, 14, 0.4], [148, 120, 24, 0.22], [60, 100, 26, 0.25]]) {
        tondo(x, y, r, `rgba(120,124,132,${a})`, 0.25);
    }
    for (const [x, y, r] of [[116, 212, 9], [92, 118, 5], [66, 118, 4], [178, 182, 6], [140, 190, 4]]) tondo(x, y, r, 'rgba(255,255,250,0.75)', 0.2);
    // Bordo un filo più scuro: dà il volume
    const bordo = penna.createRadialGradient(118, 120, 70, 128, 128, 124);
    bordo.addColorStop(0, 'rgba(40,46,60,0)');
    bordo.addColorStop(1, 'rgba(40,46,60,0.4)');
    penna.fillStyle = bordo;
    penna.fillRect(0, 0, 256, 256);
    const t = new THREE.CanvasTexture(tela);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
}

export function creaCielo(scene, versoLuna) {
    const volta = new THREE.Mesh(new THREE.SphereGeometry(RAGGIO, 32, 20), new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: { luna: { value: versoLuna }, orizzonte: { value: new THREE.Color(ORIZZONTE) }, zenit: { value: new THREE.Color(0x050a15) } },
        vertexShader: 'varying vec3 verso; void main() { verso = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `
            varying vec3 verso;
            uniform vec3 luna, orizzonte, zenit;
            float caso(vec3 p) { p = fract(p * 0.3183 + vec3(0.1, 0.2, 0.3)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
            float caso2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
            float rumore(vec2 p) {
                vec2 i = floor(p), f = fract(p);
                f = f * f * (3.0 - 2.0 * f);
                return mix(mix(caso2(i), caso2(i + vec2(1, 0)), f.x), mix(caso2(i + vec2(0, 1)), caso2(i + vec2(1, 1)), f.x), f.y);
            }
            void main() {
                vec3 d = normalize(verso);
                vec3 colore = mix(orizzonte, zenit, smoothstep(0.02, 0.75, d.y));
                float vicino = max(dot(d, luna), 0.0);
                colore += vec3(0.20, 0.26, 0.36) * (pow(vicino, 900.0) * 0.5 + pow(vicino, 60.0) * 0.16 + pow(vicino, 6.0) * 0.05);
                // Velature alte, più chiare dove passano davanti alla luna
                vec2 q = d.xz / (d.y + 0.25) * 2.2;
                float nubi = rumore(q) * 0.5 + rumore(q * 2.3 + 4.0) * 0.3 + rumore(q * 5.1) * 0.2;
                nubi = smoothstep(0.5, 0.85, nubi) * smoothstep(0.05, 0.3, d.y);
                colore += vec3(0.5, 0.6, 0.75) * nubi * (0.018 + pow(vicino, 14.0) * 0.12);
                // Stelle: una cella su molte, via dalla luna e dall'orizzonte
                vec3 c = d * 170.0, cella = floor(c);
                float s = caso(cella);
                float punto = smoothstep(0.32, 0.0, length(fract(c) - 0.5));
                float stella = step(0.9925, s) * punto * (0.35 + 0.65 * fract(s * 7919.0));
                colore += vec3(0.8, 0.87, 1.0) * stella * smoothstep(0.08, 0.35, d.y) * (1.0 - nubi) * (1.0 - smoothstep(0.93, 0.995, vicino)) * 0.8;
                gl_FragColor = vec4(colore, 1.0);
                #include <colorspace_fragment>
            }`,
    }));
    volta.renderOrder = -2;
    volta.frustumCulled = false;
    scene.add(volta);

    const luna = new THREE.Sprite(new THREE.SpriteMaterial({ map: discoLunare(), fog: false, toneMapped: false, depthWrite: false }));
    luna.position.copy(versoLuna).multiplyScalar(RAGGIO * 0.95);
    luna.scale.setScalar(RAGGIO * 0.95 * 0.05); // circa tre gradi: più grande del vero, come la si ricorda
    luna.renderOrder = -1;
    scene.add(luna);
}
