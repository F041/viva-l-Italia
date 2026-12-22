import * as THREE from 'three';

// Meccanica del Nagant M1895, la stessa del gioco (WeaponRevolverRig.cs). Si spara in azione singola: dopo il colpo
// il pollice riarma il cane, il tamburo gira di una camera e avanza contro la canna. Si ricarica un colpo alla volta:
// sportello aperto, l'astina spinge fuori il bossolo, si infila la cartuccia, si gira il tamburo.
// Mani e braccia ripetono i movimenti registrati nel gioco (braccia.js): per questo i tempi sono gli stessi.
// Spazio dell'arma: volata verso -Z, Y in alto, X a destra. Gli angoli del tamburo sono in gradi, orari da dietro.
const CAMERE = 7;
const PASSO = 360 / CAMERE;
const SCORTA = 14;

const ARMA_DA = 0.3, ARMA_IN = 0.35; // il pollice arma il cane: quando comincia e quanto impiega, in secondi
const CADENZA = 2; // secondi fra due colpi: fireRate 0,5 nel gioco
const A_POSTO = 0.6; // chiusa la ricarica, l'arma torna al fianco e intanto può già sparare

const CANE = { gradi: 45, perno: [-0.002, -0.018] }; // perno rispetto all'origine del pezzo: Y, Z
const AVANZA = 0.002; // il tamburo contro la canna
const SPORTELLO_APERTO = -80;
const SPORTELLO_A = 60; // dove sta la camera davanti allo sportello
const ASTINA = { corsa: 0.05, giro: 60 };
const BOSSOLO = 0.029;

// Tempi della ricarica, in secondi. Dentro ogni camera contano le frazioni di `espelli` e di `infila`.
const T = { disarma: 0.2, sportello: 0.2, mano: 0.15, astina: 0.22, espelli: 0.6, infila: 1, allinea: 0.15, torna: 0.2, arma: 0.3 };
const PRIMA_CAMERA = T.disarma + T.sportello + T.mano;
// Dove cominciano le fasi nei movimenti registrati: 'apre' va dall'inizio al primo bossolo espulso,
// 'carica' da un colpo infilato fino all'arma di nuovo al fianco.

const CARTUCCIERA = new THREE.Vector3(0.0835, -0.017, 0.2595); // dove la mano prende i colpi

const gradi = THREE.MathUtils.degToRad;
const { lerp, clamp, euclideanModulo } = THREE.MathUtils;
const rampa = (t, da, a) => THREE.MathUtils.smoothstep(t, da, a);
const scartoAngolo = (da, a) => euclideanModulo(a - da + 180, 360) - 180;

export class Revolver {
    // pezzo(nome): un pezzo del modello. braccia: Braccia. suona(nome, opzioni).
    constructor(pezzo, braccia, suona) {
        this.suona = suona;
        const p = (nome) => {
            const oggetto = pezzo(nome);
            return { oggetto, posto: oggetto.position.clone() };
        };
        this.tamburo = p('Nagant_Tamburo');
        this.cane = p('Nagant_Cane');
        this.grilletto = p('Nagant_Grilletto');
        this.sportello = p('Nagant_Sportello');
        this.astina = p('Nagant_Astina');
        this.manicotto = p('Nagant_Manicotto');
        // camere[c]: quella che a tamburo fermo sta c posti dopo la canna, in senso orario.
        this.camere = Array.from({ length: CAMERE }, (_, c) => ({ bossolo: p(`Nagant_Bossolo_${CAMERE - c}`), palla: p(`Nagant_Palla_${CAMERE - c}`), giro: c * PASSO }));
        this.canna = new THREE.Vector3(0, this.tamburo.posto.y + this.camere[0].bossolo.posto.y, 0);
        this.braccia = braccia;
        this.volante = this.camere[0].bossolo.oggetto.clone();
        this.tamburo.oggetto.parent.add(this.volante);
        this.reset();
    }

    reset() {
        this.passi = 0; // camere girate
        this.daScatto = Infinity; // secondi da quando è caduto il cane
        this.ciclo = false;
        this.piano = null;
        this.daRicarica = Infinity; // secondi dalla fine dell'ultima ricarica
        this.alzata = 0;
        this.scorta = SCORTA;
        this.volo = null;
        this.camere.forEach((camera) => { camera.stato = 'viva'; });
        this.aggiorna(0, 0);
    }

    get colpi() { return this.camere.reduce((n, camera) => n + (camera.stato === 'viva'), 0); }
    get occupata() { return this.piano !== null; }
    // Quanto l'arma è nella posa della ricarica (inquadratura), da 0 a 1.
    get posa() { return rampa(this.alzata, 0, 1); }
    get inquadratura() { return this.braccia.arma; }

    // La camera che sparerà fra k colpi.
    camera(k) { return this.camere[euclideanModulo(-(this.passi + k), CAMERE)]; }

    // Grilletto: 'sparo', 'vuoto' o null se l'arma non è pronta.
    preme() {
        if (this.piano) { this.interrompi(); return null; }
        if (this.ciclo || this.daScatto < CADENZA) return null;
        const camera = this.camera(0);
        const esito = camera.stato === 'viva' ? 'sparo' : 'vuoto';
        if (esito === 'sparo') camera.stato = 'sparata';
        this.ciclo = true;
        this.daScatto = 0;
        return esito;
    }

    ricarica() {
        if (this.piano || this.ciclo || !this.scorta || this.colpi === CAMERE) return false;
        let vive = 0;
        while (vive < CAMERE && this.camera(vive).stato === 'viva') vive++;
        const daMettere = Math.min(CAMERE - vive, this.scorta);
        const visite = [];
        let t = PRIMA_CAMERA;
        let astinaFuori = null;
        for (let k = vive; k < CAMERE; k++) {
            const camera = this.camera(k);
            const visita = { camera, espelle: camera.stato === 'sparata', infila: visite.length < daMettere, inizio: t };
            if (!visita.infila && !visita.espelle) break;
            if (visita.espelle) {
                if (astinaFuori === null) { astinaFuori = t; t += T.astina; }
                visita.spinge = [t + 0.1 * T.espelli, t + 0.45 * T.espelli];
                visita.indietro = t + 0.72 * T.espelli;
                t += T.espelli;
            }
            visita.carica = t;
            if (visita.infila) {
                visita.prende = [t, t + 0.25 * T.infila];
                visita.porta = t + 0.45 * T.infila;
                visita.dentro = t + 0.7 * T.infila;
                t += T.infila;
            }
            visita.gira = Math.max(visita.infila ? visita.dentro : visita.indietro, lerp(visita.inizio, t, 0.75));
            visita.fine = t;
            visite.push(visita);
        }
        const prima = this.passi * PASSO;
        this.daRicarica = Infinity;
        this.piano = { t: 0, visite, astinaFuori, primo: prima + scartoAngolo(prima, SPORTELLO_A - visite[0].camera.giro), suoni: [] };
        this.segna(0, 'nagant-cane', 0.35);
        this.segna(T.disarma, 'nagant-sportello-apri');
        for (const visita of visite) {
            if (visita.espelle) this.segna(visita.spinge[0], 'nagant-astina');
            if (visita.infila) this.segna(visita.dentro - 0.08, 'nagant-cartuccia');
            if (visita !== visite.at(-1)) this.segna(visita.gira, 'nagant-tamburo');
        }
        this.concludi();
        return true;
    }

    segna(quando, nome, volume = 1) { this.piano.suoni.push({ quando, nome, volume }); }

    // Tempi della fine, dall'ultima camera in poi: astina dentro, sportello chiuso, cane armato.
    concludi() {
        const { piano } = this;
        let t = piano.visite.at(-1)?.fine ?? piano.t;
        piano.astinaDentro = t;
        if (piano.astinaFuori !== null) t += T.astina;
        piano.allinea = t;
        piano.chiude = t + T.allinea;
        piano.arma = piano.chiude + T.sportello + T.torna;
        piano.durata = piano.arma + T.arma + 0.15;
        this.segna(piano.chiude + T.sportello * 0.7, 'nagant-sportello-chiudi');
        this.segna(piano.arma + T.arma * 0.75, 'nagant-cane');
    }

    // Si tiene quel che è già nel tamburo, si finisce la camera in corso e si chiude.
    interrompi() {
        const { piano } = this;
        const restano = piano.visite.filter((visita) => visita.inizio < piano.t);
        if (restano.length === piano.visite.length) return;
        piano.visite = restano;
        const fine = restano.at(-1)?.fine ?? piano.t;
        piano.suoni = piano.suoni.filter(({ quando }) => quando < fine);
        if (piano.astinaFuori !== null && piano.astinaFuori > fine) piano.astinaFuori = null;
        this.concludi();
    }

    // L'arma viene messa via: tutto torna a posto subito.
    annulla() {
        if (this.ciclo) { this.ciclo = false; this.passi++; }
        if (this.piano) { this.piano.visite = this.piano.visite.filter((visita) => visita.fatta); this.chiudi(); }
        this.daScatto = this.daRicarica = Infinity;
    }

    chiudi() {
        // Il tamburo resta dove il prossimo colpo sta in canna.
        const prossima = this.camere.findIndex((camera, c) => camera.stato === 'viva' && this.camere[euclideanModulo(c + 1, CAMERE)].stato !== 'viva');
        if (prossima >= 0) this.passi += euclideanModulo(-prossima - this.passi, CAMERE);
        this.piano = null;
    }

    // mira: quanto si sta mirando, da 0 a 1.
    aggiorna(dt, mira) {
        this.daScatto += dt;
        this.daRicarica += dt;
        const posa = { cane: 1, avanza: 1, scatto: 0.45, sportello: 0, sfila: 0, gira: 0, spinge: 0, angolo: this.passi * PASSO };
        const s = this.daScatto;
        for (const camera of this.camere) this.mostra(camera, camera.stato, null);

        if (this.piano) {
            this.piano.t += dt;
            while (this.piano.suoni.length) {
                const i = this.piano.suoni.findIndex(({ quando }) => quando <= this.piano.t);
                if (i < 0) break;
                const [{ nome, volume }] = this.piano.suoni.splice(i, 1);
                this.suona(nome, { volume });
            }
            if (this.piano.t >= this.piano.durata) { this.chiudi(); this.daRicarica = 0; } else this.ricaricando(posa);
            if (!this.piano) posa.angolo = this.passi * PASSO;
        } else if (this.ciclo) {
            const c = clamp((s - ARMA_DA) / ARMA_IN, 0, 1);
            posa.cane = s < 0.03 ? 1 - s / 0.03 : rampa(c, 0, 1);
            posa.scatto = 1 - rampa(s, 0.06, 0.22) + 0.45 * rampa(c, 0.3, 1);
            posa.avanza = 1 - rampa(s, 0.08, 0.2) + rampa(c, 0.75, 1);
            posa.angolo += PASSO * rampa(c, 0.1, 0.75);
            if (c >= 1) { this.ciclo = false; this.passi++; }
        }
        this.applica(posa);
        this.muoviBraccia(dt, mira);
        this.vola(dt);
    }

    ricaricando(posa) {
        const { piano } = this, { t, visite, primo } = piano;
        const disarmato = rampa(t, 0, T.disarma), chiuso = rampa(t, piano.chiude, piano.chiude + T.sportello);
        const armato = rampa(t, piano.arma, piano.arma + T.arma);
        posa.cane = 1 - disarmato + armato;
        posa.scatto = t < T.disarma ? lerp(0.45, 1, rampa(t, 0, 0.05)) : 0.45 * armato;
        posa.avanza = 1 - disarmato + rampa(t, piano.arma + 0.75 * T.arma, piano.arma + T.arma);
        posa.sportello = rampa(t, T.disarma, T.disarma + T.sportello) * (1 - chiuso);
        if (piano.astinaFuori !== null) {
            const fuori = piano.astinaFuori, dentro = piano.astinaDentro, mezzo = T.astina / 2;
            posa.sfila = rampa(t, fuori, fuori + mezzo) * (1 - rampa(t, dentro + mezzo, dentro + T.astina));
            posa.gira = rampa(t, fuori + mezzo, fuori + T.astina) * (1 - rampa(t, dentro, dentro + mezzo));
        }

        // Tamburo: la prima camera allo sportello, poi una alla volta; alla fine il prossimo colpo un posto prima
        // della canna, così il cane armato lo porta su.
        const prima = this.passi * PASSO;
        let angolo = lerp(prima, primo, rampa(t, T.disarma, T.disarma + T.sportello));
        visite.forEach((visita, i) => { if (t >= visita.inizio) angolo = primo + (i + (i < visite.length - 1 ? rampa(t, visita.gira, visita.fine) : 0)) * PASSO; });
        if (t > piano.allinea) {
            const ultimo = angolo, prossimo = this.camere.find((camera, c) => camera.stato === 'viva' && this.camere[(c + 1) % CAMERE].stato !== 'viva') ?? this.camera(0);
            const pronto = ultimo + scartoAngolo(ultimo, -PASSO - prossimo.giro);
            angolo = lerp(ultimo, pronto, rampa(t, piano.allinea, piano.allinea + T.allinea)) + PASSO * rampa(t, piano.arma + 0.1 * T.arma, piano.arma + 0.75 * T.arma);
        }
        posa.angolo = angolo;

        for (const visita of visite) {
            if (t < visita.inizio) continue;
            const { camera } = visita;
            if (visita.espelle) {
                const spinta = rampa(t, ...visita.spinge);
                posa.spinge = Math.max(posa.spinge, spinta * (1 - rampa(t, visita.spinge[1] + 0.02, visita.indietro)));
                if (spinta < 1) this.mostra(camera, 'sparata', { z: spinta * BOSSOLO });
                else if (!visita.uscito) { visita.uscito = true; camera.stato = 'vuota'; this.mostra(camera, 'vuota', null); this.espelli(angolo, camera); }
            }
            if (visita.infila && t >= visita.prende[1] && !visita.fatta) {
                visita.fatta = t >= visita.dentro;
                if (visita.fatta) { camera.stato = 'viva'; this.scorta--; }
                this.mostra(camera, 'viva', visita.fatta ? null : this.portata(visita, t, angolo, B));
            }
        }
    }

    // Fondello della camera, nello spazio dell'arma.
    retro({ bossolo, giro }, angolo, dove) {
        const raggio = Math.hypot(bossolo.posto.x, bossolo.posto.y), a = gradi(giro + angolo);
        return dove.set(Math.sin(a) * raggio, Math.cos(a) * raggio, bossolo.posto.z).add(this.tamburo.posto);
    }

    // Di quanto la cartuccia fra le dita è lontana dalla sua camera: dalla cartucciera al fondello, poi scivola dentro.
    portata({ camera, prende, porta, dentro }, t, angolo, dove) {
        const k = rampa(t, prende[1], porta);
        this.retro(camera, angolo, dove).z += BOSSOLO / 2; // le dita spingono da dietro
        dove.subVectors(CARTUCCIERA, dove).multiplyScalar(1 - k);
        dove.z += k * (1 - rampa(t, porta, dentro)) * BOSSOLO * 1.1;
        return dove;
    }

    // Bossolo e palla di una camera. spostati: di quanto, nello spazio dell'arma.
    mostra({ bossolo, palla }, stato, spostati) {
        bossolo.oggetto.visible = stato !== 'vuota';
        palla.oggetto.visible = stato === 'viva' && !spostati; // la palla del Nagant è tutta dentro il bossolo: in mano non si vede
        // I pezzi girano col tamburo: lo spostamento va riportato nel suo spazio.
        if (spostati) A.set(spostati.x ?? 0, spostati.y ?? 0, spostati.z).applyAxisAngle(ASSE_Z, -this.tamburo.oggetto.rotation.z);
        else A.set(0, 0, 0);
        bossolo.oggetto.position.addVectors(bossolo.posto, A);
        palla.oggetto.position.addVectors(palla.posto, A);
    }

    espelli(angolo, camera) {
        this.retro(camera, angolo, this.volante.position).z += BOSSOLO;
        this.volo = { t: 0, x: 0.9 + Math.random() * 0.2, y: 0, z: 0.5 };
    }

    vola(dt) {
        const { volo, volante } = this;
        volante.visible = volo !== null && volo.t < 0.6;
        if (!volante.visible) return;
        volo.t += dt;
        volo.y -= 9.8 * dt;
        volante.position.x += volo.x * dt;
        volante.position.y += volo.y * dt;
        volante.position.z += volo.z * dt;
        volante.rotation.x += 14 * dt;
        volante.rotation.y += 9 * dt;
    }

    applica({ cane, avanza, scatto, sportello, sfila, gira, spinge, angolo }) {
        this.tamburo.oggetto.rotation.z = -gradi(angolo);
        this.tamburo.oggetto.position.z = this.tamburo.posto.z - AVANZA * clamp(avanza, 0, 1);

        const a = gradi(CANE.gradi * clamp(cane, 0, 1)), [y, z] = CANE.perno;
        this.cane.oggetto.rotation.x = a;
        this.cane.oggetto.position.set(this.cane.posto.x, this.cane.posto.y + y - (y * Math.cos(a) - z * Math.sin(a)), this.cane.posto.z + z - (y * Math.sin(a) + z * Math.cos(a)));
        this.grilletto.oggetto.rotation.x = gradi(-14) * clamp(scatto, 0, 1);
        this.sportello.oggetto.rotation.z = gradi(SPORTELLO_APERTO * sportello);

        // L'astina si sfila in avanti, gira attorno alla canna e torna indietro spingendo il bossolo.
        const giro = gradi(ASTINA.giro * gira);
        this.astina.oggetto.rotation.z = this.manicotto.oggetto.rotation.z = giro;
        for (const { oggetto, posto } of [this.astina, this.manicotto]) {
            oggetto.position.copy(posto).sub(this.canna).applyAxisAngle(ASSE_Z, giro).add(this.canna);
        }
        this.astina.oggetto.position.z -= ASTINA.corsa * (sfila - spinge);
    }

    // Le braccia al punto giusto della registrazione, qualunque camera si stia caricando.
    muoviBraccia(dt, mira) {
        const { piano, braccia } = this;
        let alza = piano !== null;
        if (piano) {
            const [tratto, t] = this.fase(piano);
            braccia.mostra(tratto, t, dt);
        } else if (this.daRicarica < A_POSTO && this.daScatto > this.daRicarica) {
            braccia.mostra('carica', braccia.durata('carica') - A_POSTO + this.daRicarica, dt);
            alza = this.daRicarica < A_POSTO / 2;
        } else {
            braccia.mostra('sparo', this.daScatto, dt, 'sparoInMira', mira);
        }
        this.alzata = clamp(this.alzata + (alza ? dt : -dt) / 0.3, 0, 1);
    }

    // Sparo: di quanto si sposta l'arma, come nel gioco.
    rinculo(mira) { return this.braccia.rinculo(mira > 0.5 ? 'sparoInMira' : 'sparo', this.daScatto); }

    fase({ t, visite, astinaFuori, astinaDentro }) {
        if (t >= astinaDentro) return ['carica', T.infila + t - astinaDentro + (astinaFuori === null ? T.astina : 0)];
        const visita = visite.findLast(({ inizio }) => t >= inizio);
        if (!visita) return ['apre', t];
        if (visita.infila && t >= visita.carica) return ['carica', t - visita.carica];
        // Il bossolo esce sempre come dalla prima camera, dove l'astina è già fuori dopo T.astina.
        return ['apre', PRIMA_CAMERA + t - visita.inizio + (visita.inizio === astinaFuori ? 0 : T.astina)];
    }
}

const [A, B] = [0, 1].map(() => new THREE.Vector3());
const ASSE_Z = new THREE.Vector3(0, 0, 1);
