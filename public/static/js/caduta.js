import * as THREE from 'three';

// Un corpo che cade senza più forze: punti sulle articolazioni tenuti insieme da distanze (integrazione di Verlet),
// con il peso, il terreno e i muri. Alla fine di ogni passo le ossa del soldato seguono i punti.
// Tutto in coordinate del mondo, in metri. A riposo le ossa non sono ruotate e il milite guarda verso +Z.
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const { clamp } = THREE.MathUtils;

const PASSO = 1 / 120;
const GIRI = 12; // quante volte si correggono le distanze a ogni passo
const DURATA = 4; // poi il corpo è fermo e non si calcola più
const GRAVITA = 9.81;
const ATTRITO = 0.1;
const DISTENDE = 0.012;
const TONO = { durata: 0.4, forza: 0.05 }; // i muscoli cedono in poco meno di mezzo secondo, non di colpo

// Osso, scostamento, raggio (distanza minima da terra e muri), leggerezza (più è alta, più il punto si lascia spostare).
const PUNTI = {
    vita: ['vita', V(), 0.12, 0.5], ventre: ['bacino', V(0, 0, 0.11), 0.03, 0.7], anca_sx: ['coscia_sx', V(), 0.1, 0.5], anca_dx: ['coscia_dx', V(), 0.1, 0.5],
    torace: ['torace', V(), 0.13, 0.5], petto: ['torace', V(0, 0.17, 0.11), 0.03, 0.7], spalla_sx: ['braccio_sx', V(), 0.08, 0.6], spalla_dx: ['braccio_dx', V(), 0.08, 0.6],
    collo: ['collo', V(), 0.08, 0.6], testa: ['testa', V(), 0.07, 0.8], cima: ['testa', V(0, 0.13, 0), 0.1, 0.8], fronte: ['testa', V(0, 0.07, 0.1), 0.03, 1],
};
for (const lato of ['sx', 'dx']) {
    Object.assign(PUNTI, {
        [`gomito_${lato}`]: [`avambraccio_${lato}`, V(), 0.05, 1.3], [`polso_${lato}`]: [`mano_${lato}`, V(), 0.04, 1.8],
        [`dita_${lato}`]: [`mano_${lato}`, V(lato === 'sx' ? 0.08 : -0.08, -0.075, 0), 0.025, 2.2],
        [`ginocchio_${lato}`]: [`gamba_${lato}`, V(), 0.07, 0.9], [`caviglia_${lato}`]: [`piede_${lato}`, V(), 0.06, 1.2], [`punta_${lato}`]: [`piede_${lato}`, V(0, -0.075, 0.15), 0.035, 1.6],
    });
}
const NOMI = Object.keys(PUNTI);

// Parti rigide: tutti i punti di un gruppo restano alla stessa distanza tra loro.
const RIGIDI = [
    ['vita', 'ventre', 'anca_sx', 'anca_dx'], ['torace', 'petto', 'spalla_sx', 'spalla_dx', 'collo'], ['testa', 'cima', 'fronte'], ['vita', 'torace'], ['collo', 'testa'],
    ...['sx', 'dx'].flatMap((l) => [[`spalla_${l}`, `gomito_${l}`], [`gomito_${l}`, `polso_${l}`], [`polso_${l}`, `dita_${l}`], [`anca_${l}`, `ginocchio_${l}`], [`ginocchio_${l}`, `caviglia_${l}`], [`caviglia_${l}`, `punta_${l}`]]),
];
// Fin dove si piegano le articolazioni: distanza minima e massima tra due punti, in proporzione a quella a riposo.
const LIMITI = [
    ['petto', 'ventre', 0.62, 1.12], ['spalla_sx', 'spalla_dx', 1, 1], ['cima', 'petto', 0.74, 1.14], ['fronte', 'petto', 0.6, 1.08],
    ...[['sx', 'dx'], ['dx', 'sx']].flatMap(([l, altro]) => [
        [`spalla_${l}`, `anca_${l}`, 0.8, 1.07], [`spalla_${l}`, `anca_${altro}`, 0.84, 1.06], [`cima`, `spalla_${l}`, 0.76, 1.2], ['fronte', `spalla_${l}`, 0.72, 1.28],
        [`anca_${l}`, `caviglia_${l}`, 0.4, 0.99], [`spalla_${l}`, `polso_${l}`, 0.35, 0.99], [`polso_${l}`, `gomito_${l}`, 1, 1], [`gomito_${l}`, `dita_${l}`, 0.94, 1.01],
        [`ginocchio_${l}`, `spalla_${l}`, 0.5, 1.03], [`ginocchio_${l}`, 'ventre', 0.5, 1.07], [`ginocchio_${l}`, `anca_${altro}`, 0.86, 1.2], [`punta_${l}`, `ginocchio_${l}`, 0.92, 1.14],
    ]),
];
// Parti che non si compenetrano: distanza minima (e a volte massima) in metri.
const SEPARATI = [
    ['ginocchio_sx', 'ginocchio_dx', 0.16], ['caviglia_sx', 'caviglia_dx', 0.13, 0.75], ['caviglia_sx', 'ginocchio_dx', 0.13], ['caviglia_dx', 'ginocchio_sx', 0.13], ['punta_sx', 'punta_dx', 0.1],
    ...['sx', 'dx'].flatMap((l) => [[`gomito_${l}`, 'petto', 0.24], [`gomito_${l}`, 'vita', 0.21], [`gomito_${l}`, 'torace', 0.21], [`polso_${l}`, 'petto', 0.15], [`polso_${l}`, 'torace', 0.2], [`polso_${l}`, 'vita', 0.19], [`polso_${l}`, 'ventre', 0.13],
        [`polso_${l}`, `anca_${l}`, 0.16], [`polso_${l}`, 'cima', 0.17], [`polso_${l}`, 'fronte', 0.13], [`dita_${l}`, 'ventre', 0.1], [`dita_${l}`, `ginocchio_${l}`, 0.1], [`dita_${l}`, 'vita', 0.17]]),
];
// Distanze che i muscoli trattengono nel primo istante.
const TENUTI = [['petto', 'ventre'], ['cima', 'petto'], ...['sx', 'dx'].flatMap((l) => [[`anca_${l}`, `caviglia_${l}`], [`ginocchio_${l}`, `spalla_${l}`]])];
// Il fucile: bocca, calcio e un punto sotto la cassa, rispetto alla sua origine sul grilletto.
const FUCILE = { bocca: V(0, 0.01, -0.9), calcio: V(0, -0.05, 0.3), sotto: V(0, -0.07, -0.05) };

const [A, B, C, X, Y, Z] = Array.from({ length: 6 }, () => V());
const Q = new THREE.Quaternion(), M = new THREE.Matrix4();

// Rotazione che ha "a" come primo asse e "b" nel piano dei primi due.
function terna(q, a, b) {
    X.copy(a).normalize();
    Z.crossVectors(X, b).normalize();
    return q.setFromRotationMatrix(M.makeBasis(X, Y.crossVectors(Z, X), Z));
}

export class Caduta {
    // spinta: verso in cui il colpo butta il corpo (orizzontale, lungo 1). ostacoli: scatole che lo fermano.
    // fucile: true se deve cadere per conto suo.
    constructor(soldato, spinta, ostacoli, fucile) {
        const { radice, ossa, riposo } = soldato;
        this.soldato = soldato;
        this.tempo = this.avanzo = 0;
        radice.updateWorldMatrix(true, true);
        this.p = {};
        this.fermo = {}; // gli stessi punti nella posa a riposo
        for (const nome of NOMI) {
            const [osso, scosta, raggio, leggero] = PUNTI[nome];
            const ora = ossa[osso].localToWorld(scosta.clone());
            this.p[nome] = { ora, prima: V(), raggio, leggero, tocca: false };
            this.fermo[nome] = riposo[osso].clone().add(scosta);
        }
        const { p, fermo } = this;
        const lega = (a, b, min, max, forza = 1) => ({ a: p[a], b: p[b], min, max, forza });
        const aRiposo = (a, b) => fermo[a].distanceTo(fermo[b]);
        const adesso = (a, b) => p[a].ora.distanceTo(p[b].ora);
        this.legami = [
            ...RIGIDI.flatMap((gruppo) => gruppo.flatMap((a, i) => gruppo.slice(i + 1).map((b) => lega(a, b, aRiposo(a, b), aRiposo(a, b))))),
            // Chi cade parte dalla posa in cui è: un limite già superato non scatta di colpo.
            ...LIMITI.map(([a, b, min, max]) => lega(a, b, Math.min(aRiposo(a, b) * min, adesso(a, b)), Math.max(aRiposo(a, b) * max, adesso(a, b)))),
            ...SEPARATI.map(([a, b, min, max = Infinity]) => lega(a, b, Math.min(min, adesso(a, b)), Math.max(max, adesso(a, b)))),
        ];
        this.tenuti = TENUTI.map(([a, b]) => lega(a, b, adesso(a, b), adesso(a, b)));
        this.distesi = TENUTI.map(([a, b]) => lega(a, b, aRiposo(a, b) * 0.93, Infinity));

        // Il colpo spinge il busto; le ginocchia cedono in avanti; chi camminava continua per inerzia.
        const davanti = A.set(0, 0, 1).transformDirection(radice.matrixWorld).clone();
        const lato = V(spinta.z, 0, -spinta.x).multiplyScalar((Math.random() - 0.5) * 0.7);
        const giro = (Math.random() - 0.5) * 1.6;
        const passo = soldato.andatura * soldato.velocita * 0.8;
        for (const nome of NOMI) {
            const quanto = /spalla|torace|petto|collo/.test(nome) ? 1.5 : /testa|cima|fronte/.test(nome) ? 1.1 : /vita|ventre|anca/.test(nome) ? 0.8 : /gomito|polso|dita/.test(nome) ? 0.9 : 0;
            const v = spinta.clone().multiplyScalar(quanto).addScaledVector(lato, quanto).addScaledVector(davanti, quanto ? passo : passo * 0.4);
            if (/ginocchio/.test(nome)) v.addScaledVector(davanti, 1);
            if (/_sx/.test(nome) && quanto) v.addScaledVector(davanti, giro * 0.35);
            if (/_dx/.test(nome) && quanto) v.addScaledVector(davanti, -giro * 0.35);
            p[nome].prima.copy(p[nome].ora).addScaledVector(v, -PASSO);
        }

        this.punti = Object.values(p);
        if (fucile) this.sganciaFucile(spinta, davanti);
        const { x, z } = p.vita.ora;
        this.muri = ostacoli.filter(({ min, max }) => x > min.x - 3 && x < max.x + 3 && z > min.z - 3 && z < max.z + 3);

        // Orientamento a riposo delle tre parti rigide, da togliere a quello attuale.
        this.base = Object.fromEntries(['bacino', 'busto', 'capo'].map((parte) => [parte, this.assi(new THREE.Quaternion(), parte, (n) => fermo[n]).invert()]));
        this.centro = fermo.anca_sx.clone().lerp(fermo.anca_dx, 0.5).sub(riposo.bacino).negate();
    }

    sganciaFucile(spinta, davanti) {
        const { fucile, radice } = this.soldato;
        radice.attach(fucile);
        const v = V(davanti.z, 0, -davanti.x).multiplyScalar(-0.9).addScaledVector(spinta, 0.3);
        this.arma = Object.fromEntries(Object.entries(FUCILE).map(([nome, dove]) => {
            const ora = fucile.localToWorld(dove.clone());
            const punto = { ora, prima: ora.clone().addScaledVector(v, nome === 'bocca' ? -PASSO * 1.4 : -PASSO), raggio: nome === 'sotto' ? 0.02 : 0.03, leggero: 1.4, tocca: false };
            this.punti.push(punto);
            return [nome, punto];
        }));
        for (const [a, b] of [['bocca', 'calcio'], ['calcio', 'sotto'], ['sotto', 'bocca']]) {
            const d = FUCILE[a].distanceTo(FUCILE[b]);
            this.legami.push({ a: this.arma[a], b: this.arma[b], min: d, max: d, forza: 1 });
        }
        this.baseArma = terna(new THREE.Quaternion(), A.subVectors(FUCILE.bocca, FUCILE.calcio), B.subVectors(FUCILE.sotto, FUCILE.calcio)).invert();
    }

    // Assi di una parte rigida, presi dai suoi punti.
    assi(q, parte, dove) {
        if (parte === 'bacino') return terna(q, A.subVectors(dove('anca_sx'), dove('anca_dx')), B.subVectors(dove('ventre'), dove('anca_dx')));
        if (parte === 'busto') return terna(q, A.subVectors(dove('spalla_sx'), dove('spalla_dx')), B.subVectors(dove('collo'), dove('torace')));
        return terna(q, A.subVectors(dove('cima'), dove('testa')), B.subVectors(dove('fronte'), dove('testa')));
    }

    avanza(dt) {
        if (this.tempo >= DURATA) return;
        this.avanzo += dt;
        while (this.avanzo >= PASSO) {
            this.avanzo -= PASSO;
            this.tempo += PASSO;
            this.passo();
        }
        this.muoviOssa();
    }

    passo() {
        for (const punto of this.punti) {
            const { ora, prima } = punto;
            A.subVectors(ora, prima).multiplyScalar(0.995);
            prima.copy(ora);
            ora.add(A);
            ora.y -= GRAVITA * PASSO * PASSO;
            punto.tocca = false;
        }
        const tono = TONO.forza * (1 - this.tempo / TONO.durata);
        for (let i = 0; i < GIRI; i++) {
            if (tono > 0) for (const legame of this.tenuti) stringi(legame, tono);
            // A terra le membra si distendono sotto il loro peso invece di restare ammucchiate
            if (this.p.vita.ora.y < 0.45) for (const legame of this.distesi) stringi(legame, DISTENDE);
            for (const legame of this.legami) stringi(legame, 1);
            this.pieghe();
            if (this.arma) this.scostaArma();
            for (const punto of this.punti) this.appoggia(punto);
        }
        // Chi striscia a terra rallenta
        for (const { ora, prima, tocca } of this.punti) {
            if (!tocca) continue;
            prima.x += (ora.x - prima.x) * ATTRITO;
            prima.z += (ora.z - prima.z) * ATTRITO;
        }
    }

    // Ginocchia e gomiti si piegano da una parte sola: le ginocchia in avanti, i gomiti indietro.
    pieghe() {
        const { p } = this;
        const verso = (destro, sinistro, su, snodo, giu, segno) => {
            X.subVectors(sinistro.ora, destro.ora).normalize();
            A.subVectors(giu.ora, su.ora).normalize();
            B.crossVectors(A, X).multiplyScalar(segno).normalize();
            const fuori = C.subVectors(snodo.ora, su.ora).dot(B);
            if (fuori >= 0.012) return;
            const manca = clamp(0.012 - fuori, 0, 0.05) * 0.5;
            snodo.ora.addScaledVector(B, manca);
            su.ora.addScaledVector(B, -manca * 0.3);
            giu.ora.addScaledVector(B, -manca * 0.7);
        };
        for (const l of ['sx', 'dx']) {
            verso(p.anca_dx, p.anca_sx, p[`anca_${l}`], p[`ginocchio_${l}`], p[`caviglia_${l}`], 1);
            verso(p.spalla_dx, p.spalla_sx, p[`spalla_${l}`], p[`gomito_${l}`], p[`polso_${l}`], -1);
        }
    }

    // Il fucile non attraversa il busto.
    scostaArma() {
        const { bocca, calcio } = this.arma;
        for (const [nome, largo] of [['torace', 0.15], ['vita', 0.15], ['petto', 0.08], ['collo', 0.1], ['cima', 0.12]]) {
            const punto = this.p[nome];
            A.subVectors(calcio.ora, bocca.ora);
            const t = clamp(B.subVectors(punto.ora, bocca.ora).dot(A) / A.lengthSq(), 0, 1);
            B.copy(bocca.ora).addScaledVector(A, t).sub(punto.ora);
            const d = B.length();
            if (d >= largo || d < 1e-4) continue;
            B.multiplyScalar((largo - d) / d * 0.5);
            punto.ora.addScaledVector(B, -0.4);
            bocca.ora.addScaledVector(B, 1 - t);
            calcio.ora.addScaledVector(B, t);
        }
    }

    appoggia(punto) {
        const { ora, raggio } = punto;
        if (ora.y < raggio) { ora.y = raggio; punto.tocca = true; }
        for (const { min, max } of this.muri) {
            const spazi = [ora.x - min.x + raggio, max.x + raggio - ora.x, ora.z - min.z + raggio, max.z + raggio - ora.z, max.y + raggio - ora.y];
            const minimo = Math.min(...spazi);
            if (minimo <= 0) continue;
            punto.tocca = true;
            const lato = spazi.indexOf(minimo);
            if (lato === 0) ora.x -= minimo;
            else if (lato === 1) ora.x += minimo;
            else if (lato === 2) ora.z -= minimo;
            else if (lato === 3) ora.z += minimo;
            else ora.y += minimo;
        }
    }

    muoviOssa() {
        const { p, fermo, base, soldato: { ossa, radice, fucile } } = this;
        const ora = (nome) => p[nome].ora;
        const mondo = {};
        const metti = (osso, padre, q) => {
            mondo[osso] = q;
            ossa[osso].quaternion.copy(padre).invert().multiply(q);
        };
        // Un osso segue i suoi due punti partendo dall'orientamento del padre, senza girare su sé stesso.
        const tendi = (osso, padre, da, a) => {
            const q = mondo[padre];
            A.subVectors(fermo[a], fermo[da]).normalize().applyQuaternion(q);
            metti(osso, q, new THREE.Quaternion().setFromUnitVectors(A, B.subVectors(ora(a), ora(da)).normalize()).multiply(q));
        };
        const rigido = (parte) => this.assi(new THREE.Quaternion(), parte, ora).multiply(base[parte]);

        radice.updateWorldMatrix(true, false);
        const suolo = radice.getWorldQuaternion(new THREE.Quaternion());
        metti('bacino', suolo, rigido('bacino'));
        ossa.bacino.position.copy(radice.worldToLocal(A.copy(this.centro).applyQuaternion(mondo.bacino).add(B.copy(ora('anca_sx')).lerp(ora('anca_dx'), 0.5))));
        tendi('vita', 'bacino', 'vita', 'torace');
        metti('torace', mondo.vita, rigido('busto'));
        tendi('collo', 'torace', 'collo', 'testa');
        metti('testa', mondo.collo, rigido('capo'));
        for (const l of ['sx', 'dx']) {
            tendi(`braccio_${l}`, 'torace', `spalla_${l}`, `gomito_${l}`);
            tendi(`avambraccio_${l}`, `braccio_${l}`, `gomito_${l}`, `polso_${l}`);
            tendi(`mano_${l}`, `avambraccio_${l}`, `polso_${l}`, `dita_${l}`);
            tendi(`coscia_${l}`, 'bacino', `anca_${l}`, `ginocchio_${l}`);
            tendi(`gamba_${l}`, `coscia_${l}`, `ginocchio_${l}`, `caviglia_${l}`);
            tendi(`piede_${l}`, `gamba_${l}`, `caviglia_${l}`, `punta_${l}`);
        }
        if (!this.arma) return;
        const { bocca, calcio, sotto } = this.arma;
        terna(Q, A.subVectors(bocca.ora, calcio.ora), B.subVectors(sotto.ora, calcio.ora)).multiply(this.baseArma);
        fucile.position.copy(radice.worldToLocal(A.copy(FUCILE.calcio).negate().applyQuaternion(Q).add(calcio.ora)));
        fucile.quaternion.copy(suolo).invert().multiply(Q);
    }
}

// Riporta la distanza tra due punti dentro i suoi limiti.
function stringi({ a, b, min, max }, forza) {
    A.subVectors(b.ora, a.ora);
    const d = A.length();
    if (d < 1e-5 || (d >= min && d <= max)) return;
    A.multiplyScalar((d - clamp(d, min, max)) / d / (a.leggero + b.leggero) * forza);
    a.ora.addScaledVector(A, a.leggero);
    b.ora.addScaledVector(A, -b.leggero);
}
