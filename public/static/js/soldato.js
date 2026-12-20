import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// Il milite di guardia: modello del gioco alleggerito (static/models/CREDITI.txt) mosso qui, senza animazioni registrate.
// I piedi seguono il terreno e le mani il fucile: braccia e gambe si piegano di conseguenza.
// Il milite guarda verso +Z, quindi la sua sinistra è +X. Nel modello le ossa a riposo non sono ruotate.
const MODELLO = '/static/models/milite-brigata-nera.glb';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const { lerp, damp, smoothstep } = THREE.MathUtils;

// Impugnature sul Carcano (origine sul grilletto, volata verso -Z): posizione del polso, direzione delle dita, verso del palmo.
const PRESE = {
    dx: { polso: V(0.05, -0.005, 0.11), dita: V(-0.2, -0.45, -0.9), palmo: V(-1, 0.1, 0.1), gomito: V(-0.75, -1, -0.35) },
    sx: { polso: V(-0.07, -0.085, -0.16), dita: V(0.75, 0.05, -0.66), palmo: V(0.25, 1, 0.1), gomito: V(0.35, -1, 0.1) }
};
// Fucile rispetto ai piedi, e busto: torsione, inclinazione, quanto le ginocchia sono piegate.
// pattuglia: sulla schiena, canna oltre la spalla sinistra e calcio al fianco destro, come nel gioco.
const POSE = {
    pattuglia: { posizione: V(-0.13, 1.16, -0.2), canna: V(0.62, 0.78, 0.05), alto: V(-0.78, 0.62, 0), mani: 0, torsione: 0, piega: 0.03, bassa: 0.012 },
    sospetto: { posizione: V(-0.2, 1.14, 0.2), canna: V(0.18, 0.02, 1), alto: V(0, 1, 0), mani: 1, torsione: -0.6, piega: 0.1, bassa: 0.05 },
    allarme: { posizione: V(-0.09, 1.58, 0.28), canna: V(0.02, 0, 1), alto: V(0, 1, 0), mani: 1, torsione: -0.75, piega: 0.08, bassa: 0.05 }
};
// Resa: mani in alto. Prigioniero: in ginocchio, mani dietro la nuca, fucile a terra.
POSE.resa = { ...POSE.pattuglia, alzate: 1, piega: -0.02 };
POSE.prigioniero = { ...POSE.pattuglia, alzate: 1, nuca: 1, ginocchio: 1, piega: 0.1 };
POSE.fuga = { ...POSE.pattuglia };
// Fucile lasciato a terra, rispetto ai piedi.
const A_TERRA = { posizione: V(-0.62, 0.05, 0.25), canna: V(0.35, 0, 1), alto: V(1, 0.08, 0), tempo: 0.45 };
// Otturatore manovrato dopo lo sparo, in secondi: la destra va al pomello, alza, tira, spinge, abbassa.
const MANOVRA = { va: [0.3, 0.45], su: [0.45, 0.55], indietro: [0.58, 0.72], avanti: [0.85, 1], giu: [1, 1.1], torna: [1.12, 1.3], pomello: V(0.02, 0.055, -0.075) };
const TEMPO_POSA = 0.35; // da una posa all'altra, in secondi
const TEMPO_CADUTA = 0.85;
const SPESSORE = { avanti: 0.15, indietro: 0.16 }; // quanto il busto resta sollevato da terra

let modello = null;

export async function caricaSoldato() {
    if (modello) return;
    const { scene } = await new GLTFLoader().loadAsync(MODELLO);
    const pelle = scene.getObjectByProperty('isSkinnedMesh', true);
    scene.updateMatrixWorld(true);
    const riposo = {};
    const ossa = pelle.skeleton.bones.map((osso) => {
        riposo[osso.name] = osso.getWorldPosition(V());
        return { nome: osso.name, padre: osso.parent.isBone ? osso.parent.name : null, posizione: osso.position.clone() };
    });
    const { geometry, material, skeleton: { boneInverses } } = pelle;
    modello = { geometry, material, boneInverses, ossa, riposo };
}

// Ossa di un arto: radice, snodo, estremità.
function arto(ossa, riposo, nomi) {
    const [a, b, c] = nomi.map((nome) => riposo[nome]);
    return {
        ossa: nomi.map((nome) => ossa[nome]),
        lunghezze: [a.distanceTo(b), b.distanceTo(c)],
        versi: [b.clone().sub(a).normalize(), c.clone().sub(b).normalize()]
    };
}

const [A, B, C, D] = [V(), V(), V(), V()];
const [Q1, Q2, Q3] = [0, 1, 2].map(() => new THREE.Quaternion());

// Porta l'estremità dell'arto su "meta" piegando lo snodo verso "polo". Tutto nello spazio dell'osso padre.
// Lascia in Q2 la rotazione del secondo osso, che serve per orientare mani e piedi.
function piega({ ossa, lunghezze: [l1, l2], versi }, meta, polo) {
    const verso = A.subVectors(meta, ossa[0].position);
    const distanza = THREE.MathUtils.clamp(verso.length(), Math.abs(l1 - l2) + 0.02, l1 + l2 - 0.002);
    verso.normalize();
    const lungo = (l1 * l1 - l2 * l2 + distanza * distanza) / (2 * distanza);
    const fuori = B.copy(polo).addScaledVector(verso, -polo.dot(verso)).normalize();
    const primo = C.copy(verso).multiplyScalar(lungo).addScaledVector(fuori, Math.sqrt(Math.max(l1 * l1 - lungo * lungo, 0)));
    const secondo = D.copy(verso).multiplyScalar(distanza).sub(primo).normalize();
    primo.normalize();
    Q1.setFromUnitVectors(versi[0], primo);
    ossa[0].quaternion.copy(Q1);
    Q2.setFromUnitVectors(B.copy(versi[1]).applyQuaternion(Q1), secondo).multiply(Q1);
    ossa[1].quaternion.copy(Q1).invert().multiply(Q2);
}

const BASE = new THREE.Matrix4();
const orienta = (q, x, y, z) => q.setFromRotationMatrix(BASE.makeBasis(x, y, z));
// Rotazione che porta la coppia di direzioni (d, p) sugli assi.
function terna(q, d, p) {
    const z = d.clone().normalize();
    const x = V().crossVectors(p, z).normalize();
    return orienta(q, x, V().crossVectors(z, x), z);
}
const MANI = {
    sx: { dita: V(0.827, -0.548, 0.124), palmo: V(-0.553, -0.833, 0.014) },
    dx: { dita: V(-0.827, -0.548, 0.124), palmo: V(0.553, -0.833, 0.014) }
};
for (const lato of ['sx', 'dx']) {
    const presa = PRESE[lato], mano = MANI[lato];
    presa.gomito.normalize();
    presa.rotazione = terna(new THREE.Quaternion(), presa.dita, presa.palmo).multiply(terna(new THREE.Quaternion(), mano.dita, mano.palmo).invert());
}
for (const posa of [...Object.values(POSE), A_TERRA]) {
    const z = posa.canna.clone().normalize().negate();
    const x = V().crossVectors(posa.alto, z).normalize();
    posa.rotazione = orienta(new THREE.Quaternion(), x, V().crossVectors(z, x), z);
}

const GINOCCHIO = V(0, 0, 1), DIETRO = V(0, -0.15, -1);
const ASSE_X = V(1, 0, 0), POLO = V();
const E = new THREE.Euler();

export class Soldato {
    constructor(fucile) {
        const { geometry, material, boneInverses, ossa, riposo } = modello;
        this.radice = new THREE.Group();
        this.riposo = riposo;
        this.ossa = {};
        const elenco = ossa.map(({ nome, padre, posizione }) => {
            const osso = new THREE.Bone();
            osso.name = nome;
            osso.position.copy(posizione);
            (padre ? this.ossa[padre] : this.radice).add(osso);
            this.ossa[nome] = osso;
            return osso;
        });
        this.pelle = new THREE.SkinnedMesh(geometry, material);
        this.pelle.castShadow = true;
        this.pelle.receiveShadow = true;
        this.pelle.bind(new THREE.Skeleton(elenco, boneInverses), new THREE.Matrix4());
        this.pelle.boundingSphere = new THREE.Sphere(V(0, 1, 0), 2.2);
        this.radice.add(this.pelle);
        this.braccia = Object.fromEntries(['sx', 'dx'].map((l) => [l, arto(this.ossa, riposo, [`braccio_${l}`, `avambraccio_${l}`, `mano_${l}`])]));
        this.gambe = Object.fromEntries(['sx', 'dx'].map((l) => [l, arto(this.ossa, riposo, [`coscia_${l}`, `gamba_${l}`, `piede_${l}`])]));
        this.mani = { sx: V(), dx: V() };
        this.fucile = fucile;
        this.otturatore = fucile.getObjectByName('Carcano_M91_Otturatore');
        this.chiuso = this.otturatore.position.z;
        this.partenza = { posizione: V(), rotazione: new THREE.Quaternion(), mani: { sx: V(), dx: V() } };
        this.fase = Math.random() * Math.PI * 2;
        this.reset();
    }

    reset() {
        this.posa = POSE.pattuglia;
        this.tempoPosa = TEMPO_POSA;
        this.ossa.torace.add(this.fucile);
        this.lasciato = null;
        this.daSparo = Infinity;
        this.alzate = this.nuca = this.ginocchio = 0;
        this.peso = this.torsione = this.bassa = this.sguardo = this.andatura = this.rinculo = 0;
        this.piegato = POSE.pattuglia.piega;
        this.velocita = 1;
        this.caduta = null;
        this.tempo = Math.random() * 10;
        this.radice.position.set(0, 0, 0);
        this.radice.rotation.set(0, 0, 0);
        this.aggiorna(0, 0);
    }

    assumi(stato) {
        if (this.posa === POSE[stato]) return;
        // Chi si arrende con il fucile in mano lo lascia cadere; il prigioniero lo posa sempre. Per combattere lo riprende.
        if (stato === 'prigioniero' || (stato === 'resa' && this.posa.mani)) this.lascia();
        else if (POSE[stato].mani && this.lasciato) { this.ossa.torace.attach(this.fucile); this.lasciato = null; }
        this.partenza.posizione.copy(this.fucile.position);
        this.partenza.rotazione.copy(this.fucile.quaternion);
        for (const lato of ['sx', 'dx']) this.partenza.mani[lato].copy(this.mani[lato]);
        this.posa = POSE[stato];
        this.tempoPosa = 0;
    }

    lascia() {
        if (this.lasciato) return;
        this.radice.attach(this.fucile);
        this.lasciato = { t: 0, posizione: this.fucile.position.clone(), rotazione: this.fucile.quaternion.clone() };
    }

    // Chi scappa non si porta dietro il fucile lasciato a terra.
    abbandona(scena) {
        if (!this.lasciato) return;
        this.fucile.position.copy(A_TERRA.posizione);
        this.fucile.quaternion.copy(A_TERRA.rotazione);
        scena.attach(this.fucile);
        this.lasciato.abbandonato = true;
    }

    rincula() { this.rinculo = 1; this.daSparo = 0; }

    // verso: 1 cade in avanti, -1 all'indietro.
    cadi(verso) { this.caduta ??= { verso, t: 0 }; }

    // velocita in metri al secondo; sguardo: di quanto gira la testa, in radianti.
    aggiorna(dt, velocita, sguardo = 0) {
        const { ossa, riposo, posa } = this;
        this.tempo += dt;
        this.tempoPosa = Math.min(this.tempoPosa + dt, TEMPO_POSA);
        const k = smoothstep(this.tempoPosa / TEMPO_POSA, 0, 1);
        this.andatura = damp(this.andatura, velocita > 0 ? 1 : 0, 9, dt);
        if (velocita > 0) this.velocita = damp(this.velocita, velocita, 6, dt);
        this.torsione = damp(this.torsione, posa.torsione, 9, dt);
        this.piegato = damp(this.piegato, posa.piega, 9, dt);
        this.bassa = damp(this.bassa, posa.bassa, 9, dt);
        this.sguardo = damp(this.sguardo, sguardo, 5, dt);
        this.rinculo = damp(this.rinculo, 0, 9, dt);
        this.daSparo += dt;
        this.alzate = damp(this.alzate, posa.alzate ?? 0, 7, dt);
        this.nuca = damp(this.nuca, posa.nuca ?? 0, 5, dt);
        this.ginocchio = damp(this.ginocchio, posa.ginocchio ?? 0, 4.5, dt);

        const crollo = this.crolla(dt);
        const passo = this.andatura * (1 - crollo);
        const corsa = smoothstep(this.velocita, 1.8, 3);
        const falcata = lerp(0.55 + this.velocita * 0.62, 0.7 + this.velocita * 0.5, corsa);
        this.fase += velocita * dt / falcata * Math.PI * 2;
        this.passi = Math.floor(this.fase / Math.PI);
        const onda = Math.cos(this.fase);

        // Bacino: scende quanto basta alle gambe per arrivare avanti e indietro.
        const appoggio = lerp(0.62, 0.42, corsa);
        const molleggio = Math.cos(2 * (this.fase - appoggio * Math.PI)) * lerp(0.016, -0.03, corsa);
        const inGinocchio = this.ginocchio * (1 - crollo);
        const giu = this.bassa + inGinocchio * (riposo.bacino.y - riposo.piede_sx.y - this.gambe.sx.lunghezze[0]) + passo * (lerp(0.035, 0.07, corsa) - molleggio) + Math.sin(Math.min(crollo * 1.4, 1) * Math.PI) * 0.3 + crollo * 0.04;
        ossa.bacino.position.set(Math.sin(this.fase) * 0.018 * passo, riposo.bacino.y - giu, riposo.bacino.z);
        ossa.bacino.rotation.set(0, (-0.11 * onda) * passo + this.torsione * 0.35, 0);

        // Busto: contrasta il bacino, respira, porta il fucile. Testa: guarda avanti.
        const respiro = Math.sin(this.tempo * 1.7) * 0.012;
        const inclina = this.piegato + passo * lerp(0.02, 0.12, corsa) + this.rinculo * -0.05;
        ossa.vita.rotation.set(inclina * 0.6 + crollo * 0.12, 0.13 * onda * passo + this.torsione * 0.3, 0);
        ossa.torace.rotation.set(inclina * 0.4 + respiro, 0.07 * onda * passo + this.torsione * 0.35, 0);
        ossa.collo.rotation.set(-inclina * 0.4, -this.torsione * 0.45 - 0.04 * onda * passo + this.sguardo * 0.4, 0);
        // In mira la guancia scende sul calcio.
        const guancia = posa === POSE.allarme ? k : 0;
        ossa.testa.rotation.set(-inclina * 0.5 + guancia * 0.1 - crollo * 0.1, -this.torsione * 0.5 - 0.05 * onda * passo + this.sguardo * 0.6 + crollo * 0.9, -guancia * 0.2);

        this.portaFucile(k, crollo, dt);
        this.muoviBraccia(k, onda, passo, corsa, crollo);
        this.muoviGambe(passo, corsa, falcata, appoggio, crollo, inGinocchio);
    }

    // Da posizioni rispetto ai piedi a posizioni nello spazio del torace, tolte torsione e inclinazione della posa.
    nelTorace(v, posa) {
        const { torace } = this.riposo;
        return v.sub(torace).applyQuaternion(Q3.setFromEuler(E.set(posa.piega, posa.torsione, 0, 'YXZ')).invert());
    }

    portaFucile(k, crollo, dt) {
        const { fucile, posa, partenza, caduta, lasciato } = this;
        const m = this.daSparo, tra = ([da, a]) => smoothstep(m, da, a);
        this.alPomello = tra(MANOVRA.va) - tra(MANOVRA.torna);
        this.arretrato = (tra(MANOVRA.indietro) - tra(MANOVRA.avanti)) * 0.085;
        this.otturatore.position.z = this.chiuso + this.arretrato;
        this.otturatore.rotation.z = (tra(MANOVRA.su) - tra(MANOVRA.giu)) * 1.3;
        if (lasciato?.abbandonato) return;
        if (lasciato) {
            lasciato.t = Math.min(lasciato.t + dt / A_TERRA.tempo, 1);
            const t = lasciato.t;
            fucile.position.lerpVectors(lasciato.posizione, A_TERRA.posizione, t);
            fucile.position.y = lerp(lasciato.posizione.y, A_TERRA.posizione.y, t * t);
            fucile.quaternion.slerpQuaternions(lasciato.rotazione, A_TERRA.rotazione, t);
            this.peso = 0;
            return;
        }
        this.nelTorace(fucile.position.copy(posa.posizione), posa);
        fucile.quaternion.copy(Q3).multiply(posa.rotazione);
        if (this.rinculo > 0.001) fucile.position.addScaledVector(B.set(0, 0.15, 1).applyQuaternion(fucile.quaternion), this.rinculo * 0.05);
        if (k < 1) {
            fucile.position.lerpVectors(partenza.posizione, fucile.position, k);
            fucile.quaternion.slerpQuaternions(partenza.rotazione, fucile.quaternion.clone(), k);
        }
        this.peso = lerp(this.peso, posa.mani, k);
        // Chi cade con il fucile in mano lo lascia a terra accanto a sé.
        if (crollo > 0 && posa.mani) {
            const steso = terna(Q1, A.set(-0.12, -1, 0), B.set(1, 0, 0));
            fucile.position.lerp(C.set(-0.52, -0.25, caduta.verso * 0.1), crollo);
            fucile.quaternion.slerp(steso, crollo);
            this.peso *= 1 - smoothstep(crollo, 0.1, 0.5);
        }
        fucile.updateMatrix();
    }

    muoviBraccia(k, onda, passo, corsa, crollo) {
        const { riposo } = this;
        for (const [lato, segno] of [['sx', 1], ['dx', -1]]) {
            const braccio = this.braccia[lato], presa = PRESE[lato], mano = this.mani[lato];
            const spalla = braccio.ossa[0].position;
            // Mani libere: lungo i fianchi, oscillano al contrario delle gambe.
            const oscilla = -onda * segno * passo;
            const a = oscilla * lerp(0.36, 0.6, corsa), b = a + 0.2 + Math.max(oscilla, 0) * 0.35 + corsa * 0.7 * passo;
            const [l1, l2] = braccio.lunghezze;
            A.set(segno * 0.14, -Math.cos(a), Math.sin(a)).normalize().multiplyScalar(l1);
            B.set(segno * 0.02, -Math.cos(b), Math.sin(b)).normalize().multiplyScalar(l2);
            const libera = A.add(B).add(spalla);
            if (crollo > 0) libera.lerp(B.set(segno * (segno > 0 ? 0.42 : 0.36), segno > 0 ? 0.5 : -0.12, this.caduta.verso * 0.08), crollo);
            const su = this.alzate * (1 - crollo);
            if (su > 0.001) {
                const { testa, torace } = riposo;
                B.set(spalla.x + segno * 0.2, spalla.y + 0.37, 0.08);
                B.lerp(D.set(segno * 0.07, testa.y - torace.y + 0.09, testa.z - torace.z - 0.1), this.nuca);
                libera.lerp(B, su);
            }
            C.copy(presa.polso);
            if (segno < 0 && this.alPomello > 0) {
                C.lerp(D.copy(MANOVRA.pomello), this.alPomello);
                C.z += this.arretrato;
            }
            mano.copy(libera).lerp(C.applyMatrix4(this.fucile.matrix), posaPiena(this.peso));
            if (k < 1 && !crollo) mano.lerpVectors(this.partenza.mani[lato], C.copy(mano), k);
            const polo = POLO.copy(this.peso > 0.5 ? presa.gomito : DIETRO).lerp(D.set(segno, -0.25, -0.1), su);
            piega(braccio, mano, polo);
            Q3.copy(this.fucile.quaternion).multiply(presa.rotazione);
            braccio.ossa[2].quaternion.copy(Q2).invert().multiply(Q3.slerp(Q2, 1 - this.peso));
        }
    }

    muoviGambe(passo, corsa, falcata, appoggio, crollo, inGinocchio) {
        const { bacino } = this.ossa;
        const inversa = bacino.quaternion.clone().invert();
        const ampiezza = falcata * appoggio / 2;
        for (const [lato, segno] of [['sx', 1], ['dx', -1]]) {
            const gamba = this.gambe[lato], caviglia = this.riposo[`piede_${lato}`].y;
            // Fermo: piedi larghi come il bacino; con il fucile spianato il sinistro sta più avanti.
            const guardia = this.torsione * -0.24 * segno;
            let x = segno * lerp(0.12, 0.085, passo), y = 0, z = guardia * (1 - passo), punta = 0, fuori = segno * 0.16 + this.torsione * 0.35 * (1 - passo);
            const u = (this.fase / (Math.PI * 2) + (segno > 0 ? 0 : 0.5)) % 1;
            if (passo > 0.001) {
                let avanti, su, inclinato;
                if (u < appoggio) {
                    // A terra: il piede resta fermo mentre il corpo avanza, poi si alza il tallone.
                    const s = u / appoggio, tallone = smoothstep(s, 0.6, 1);
                    avanti = lerp(ampiezza, -ampiezza, s);
                    su = tallone * 0.075;
                    inclinato = tallone * 0.6 - 0.22 * (1 - smoothstep(s, 0, 0.18));
                } else {
                    const s = (u - appoggio) / (1 - appoggio);
                    avanti = lerp(-ampiezza, ampiezza, smoothstep(s, -0.08, 1.02));
                    su = Math.sin(s * Math.PI) * lerp(0.07, 0.2, corsa) + (1 - s) * 0.075;
                    inclinato = lerp(0.6, -0.22, smoothstep(s, 0.1, 0.8));
                }
                z += avanti * passo;
                y += su * passo;
                punta = inclinato * passo;
            }
            if (inGinocchio > 0.001) {
                // In ginocchio: i piedi scivolano dietro, con le punte a terra.
                z = lerp(z, -0.36, inGinocchio);
                y += Math.sin(inGinocchio * Math.PI) * 0.05 + inGinocchio * 0.03;
                punta = lerp(punta, 1.25, inGinocchio);
            }
            if (crollo > 0) {
                x += segno * 0.06 * crollo;
                y += crollo * (segno > 0 ? 0.1 : 0.02);
                z += crollo * (this.caduta.verso > 0 ? 0.05 : -0.04);
                punta = lerp(punta, this.caduta.verso > 0 ? 1.15 : 0.35, crollo);
                fuori += segno * 0.3 * crollo;
            }
            const meta = A.set(x, caviglia + y, z + this.riposo.bacino.z).sub(bacino.position).applyQuaternion(inversa).clone();
            piega(gamba, meta, GINOCCHIO);
            Q3.setFromAxisAngle(B.set(0, 1, 0), fuori).multiply(Q1.setFromAxisAngle(ASSE_X, punta));
            gamba.ossa[2].quaternion.copy(Q2).invert().multiply(Q3.premultiply(inversa));
        }
    }

    // Avanza la caduta: ritorna quanto il corpo è a terra, da 0 a 1.
    crolla(dt) {
        if (!this.caduta) return 0;
        const { caduta, radice } = this;
        caduta.t = Math.min(caduta.t + dt / TEMPO_CADUTA, 1);
        const giu = caduta.t ** 2 * (1.6 - 0.6 * caduta.t);
        radice.rotation.x = caduta.verso * giu * Math.PI / 2;
        radice.position.y = Math.sin(giu * Math.PI / 2) * (caduta.verso > 0 ? SPESSORE.avanti : SPESSORE.indietro);
        radice.position.z = -caduta.verso * 0.45 * giu;
        return giu;
    }
}

const posaPiena = (peso) => THREE.MathUtils.clamp(peso, 0, 1);
