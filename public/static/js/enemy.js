import * as THREE from 'three';
import { Soldato } from './soldato.js';

// Guardia del minigioco. Come nel gioco: prima si insospettisce e viene a controllare (icona ?),
// poi dà l'allarme e spara (icona !). Se perde di vista il giocatore lo cerca e torna alla ronda.
// Sente i passi vicini e nota i compagni a terra. Alle spalle la si può immobilizzare: resta con le mani in alto
// finché il giocatore non decide che farne.
const VELOCITA = { pattuglia: 1.2, sospetto: 2, allarme: 3.2, fuga: 3.8 }; // metri al secondo
const VISTA = { calma: 18, allarme: 34 }; // metri
const CAMPO_VISIVO = { calma: Math.PI / 2, allarme: Math.PI * 1.1 };
const SOGLIA_SOSPETTO = 0.35;
const TEMPO_REAZIONE = 0.9; // dall'allarme al primo colpo, in secondi
const TEMPO_PERDUTO = 8; // senza vedere nessuno, l'allarme torna sospetto
const VISTA_COMPAGNO = 14; // a che distanza nota un compagno a terra, arreso o prigioniero
const TEMPO_FUGA = 9; // chi viene rilasciato corre via e sparisce
const USCITE = [[42, 42], [-42, 42], [-42, -42], [42, -42], [2, -44]];
const ICONE = { sospetto: '/static/img/minigioco/sospetto.webp', allarme: '/static/img/minigioco/allarme.webp' };

let materialiIcone = null;
function creaIcone() {
    const loader = new THREE.TextureLoader();
    return Object.fromEntries(Object.entries(ICONE).map(([stato, file]) => {
        const map = loader.load(file);
        map.colorSpace = THREE.SRGBColorSpace;
        return [stato, new THREE.SpriteMaterial({ map, fog: false, toneMapped: false })];
    }));
}

export class Enemy {
    // fucile: oggetto da mettere in mano alla guardia. percorsi: vedi percorsi.js.
    // eventi: alAllarme(guardia) quando scopre il giocatore, alPasso(guardia) a ogni passo.
    constructor(scene, initialData, fucile, percorsi, eventi) {
        this.route = initialData.route;
        this.percorsi = percorsi;
        this.eventi = eventi;
        this.punto = new THREE.Vector3(); // dove ha visto o sentito qualcosa

        this.group = new THREE.Group();
        this.soldato = new Soldato(fucile);
        this.corpo = new THREE.Group(); // il gruppo sta a un metro da terra, il soldato ha l'origine ai piedi
        this.corpo.position.y = -1;
        this.corpo.add(this.soldato.radice);
        this.group.add(this.corpo);
        materialiIcone ??= creaIcone();
        this.icona = new THREE.Sprite(materialiIcone.sospetto);
        this.icona.position.y = 1.4;
        this.group.add(this.icona);
        scene.add(this.group);
        this.reset();
    }

    // Riporta la guardia all'inizio del percorso, come a partita nuova.
    reset() {
        this.stato = 'pattuglia';
        this.salute = 100;
        this.currentPoint = 0;
        this.tappe = [];
        this.awareness = 0;
        this.eliminated = false; // a terra, morta o stordita
        this.esito = null; // 'eliminata', 'stordita', 'prigioniera' o 'rilasciata': non è più un pericolo
        this.afferrata = false;
        this.notati = new Set(); // compagni fuori combattimento che ha già visto
        this.group.visible = true;
        this.velocita = 0;
        this.attesa = 0;
        this.ricerca = 0;
        this.group.position.set(this.route[0].x, 1, this.route[0].z);
        this.group.rotation.y = Math.atan2(this.route[1].x - this.route[0].x, this.route[1].z - this.route[0].z);
        this.icona.visible = false;
        this.soldato.reset();
    }

    cambia(stato) {
        this.stato = stato;
        this.tappe = [];
        this.ricerca = 0;
        this.soldato.assumi(stato);
    }

    // In grado di accorgersi del giocatore e di reagire.
    get attiva() { return !this.eliminated && !this.esito && this.stato !== 'resa'; }

    insospettisci(punto) {
        if (!this.attiva || this.stato === 'allarme') return;
        this.punto.copy(punto);
        this.awareness = Math.max(this.awareness, SOGLIA_SOSPETTO);
        this.cambia('sospetto');
        this.attesa = 0.8; // si ferma e guarda, poi va a controllare
    }

    allarma(punto) {
        if (!this.attiva) return;
        this.punto.copy(punto);
        this.awareness = 1;
        if (this.stato === 'allarme') { this.ricerca = 0; return; }
        this.cambia('allarme');
        this.attesa = TEMPO_REAZIONE;
        this.eventi.alAllarme(this);
    }

    // Uno sparo a portata d'orecchio: da vicino è allarme, da lontano si va a controllare.
    sente(punto, raggio) {
        const distanza = this.group.position.distanceTo(punto);
        if (distanza > raggio) return;
        if (distanza < raggio * 0.35 || this.stato === 'allarme') this.allarma(punto);
        else this.insospettisci(punto);
    }

    // Un passo del giocatore: più è vicino, più pesa. Uno solo può sfuggire, due o tre di fila no.
    sentePasso(punto, raggio) {
        const distanza = this.group.position.distanceTo(punto);
        if (!this.attiva || this.stato === 'allarme' || distanza > raggio) return;
        this.awareness = Math.min(this.awareness + 0.15 + (1 - distanza / raggio) * 0.5, 0.9);
        if (this.stato === 'pattuglia') {
            if (this.awareness >= SOGLIA_SOSPETTO) this.insospettisci(punto);
        } else {
            this.punto.copy(punto);
            if (this.attesa <= 0) { this.attesa = 0.5; this.ricerca = 0; }
        }
    }

    // Sotto tiro alle spalle: mani in alto, in attesa.
    arrenditi(punto) {
        this.cambia('resa');
        this.punto.copy(punto);
        this.awareness = 0;
    }

    // Il giocatore si è allontanato: torna a combattere.
    ribellati(punto) {
        this.stato = 'sospetto';
        this.allarma(punto);
    }

    // 'prigioniera' o 'rilasciata'.
    decidi(esito) {
        this.esito = esito;
        if (esito === 'prigioniera') { this.cambia('prigioniero'); return; }
        this.cambia('fuga');
        this.soldato.abbandona(this.group.parent);
        const { x, z } = this.group.position;
        const lontano = ([a, b]) => Math.hypot(a - this.punto.x, b - this.punto.z) - Math.hypot(a - x, b - z) * 0.5;
        const [ux, uz] = USCITE.reduce((meglio, uscita) => (lontano(uscita) > lontano(meglio) ? uscita : meglio));
        this.tappe = this.percorsi.strada(this.group.position, { x: ux, z: uz });
    }

    // Un compagno a terra, arreso o prigioniero: va a vedere che è successo.
    guardaCompagni(compagni, vede) {
        for (const altra of compagni) {
            if (altra === this || altra.attiva || altra.esito === 'rilasciata' || this.notati.has(altra)) continue;
            const { position } = altra.group;
            if (this.group.position.distanceTo(position) > VISTA_COMPAGNO || this.angoloVerso(position) > CAMPO_VISIVO.calma / 2 || !vede(this, altra)) continue;
            this.notati.add(altra);
            this.insospettisci(position);
            this.awareness = Math.max(this.awareness, 0.6);
        }
    }

    // Angolo (0 = di fronte, π = alle spalle) sotto cui la guardia ha un punto della scena.
    angoloVerso(punto) {
        const angolo = Math.atan2(punto.x - this.group.position.x, punto.z - this.group.position.z) - this.group.rotation.y;
        return Math.abs(Math.atan2(Math.sin(angolo), Math.cos(angolo)));
    }

    girati(verso, dt) {
        const differenza = verso - this.group.rotation.y;
        const piccola = Math.atan2(Math.sin(differenza), Math.cos(differenza));
        this.group.rotation.y += THREE.MathUtils.clamp(piccola, -5 * dt, 5 * dt);
    }

    giratiVerso(punto, dt) {
        this.girati(Math.atan2(punto.x - this.group.position.x, punto.z - this.group.position.z), dt);
    }

    // Segue le tappe; ritorna false quando sono finite.
    cammina(dt) {
        const tappa = this.tappe[0];
        if (!tappa) return false;
        const dx = tappa.x - this.group.position.x, dz = tappa.z - this.group.position.z;
        const distanza = Math.hypot(dx, dz), passo = VELOCITA[this.stato] * dt;
        this.girati(Math.atan2(dx, dz), dt);
        if (distanza <= passo) {
            this.group.position.x = tappa.x;
            this.group.position.z = tappa.z;
            this.tappe.shift();
        } else {
            this.group.position.x += dx / distanza * passo;
            this.group.position.z += dz / distanza * passo;
        }
        this.velocita = VELOCITA[this.stato];
        return true;
    }

    // dt in secondi. portata: 1 = si vede bene, meno se il giocatore è accovacciato o in ombra.
    // lineaLibera(): true se nessun muro copre il giocatore (si chiede solo quando serve).
    // spara(): la guardia tira un colpo.
    update(dt, giocatore, portata, lineaLibera, spara) {
        this.velocita = 0;
        if (this.eliminated || this.afferrata) { this.soldato.aggiorna(dt, 0); return; }
        if (!this.attiva) { this.fuoriCombattimento(dt); return; }
        const inAllarme = this.stato === 'allarme';

        // 1. Rilevamento: più il giocatore è vicino, più in fretta viene riconosciuto
        const distanza = Math.hypot(this.group.position.x - giocatore.x, this.group.position.z - giocatore.z);
        const range = inAllarme ? VISTA.allarme : VISTA.calma * portata;
        const campo = inAllarme ? CAMPO_VISIVO.allarme : CAMPO_VISIVO.calma;
        const vede = distanza < range && this.angoloVerso(giocatore) < campo / 2 && lineaLibera();
        if (vede) this.awareness = Math.min(this.awareness + (1 - distanza / range) * (this.stato === 'sospetto' ? 1.8 : 1.2) * dt, 1);
        else if (this.stato === 'pattuglia') this.awareness = Math.max(this.awareness - 0.3 * dt, 0);

        // 2. Comportamento
        if (this.stato === 'pattuglia') {
            if (this.awareness >= SOGLIA_SOSPETTO) {
                this.insospettisci(giocatore);
            } else if (!this.cammina(dt)) {
                this.currentPoint = (this.currentPoint + 1) % this.route.length;
                this.tappe = this.percorsi.strada(this.group.position, this.route[this.currentPoint]);
            }
        } else if (this.stato === 'sospetto') {
            if (this.awareness >= 1) {
                this.allarma(giocatore);
            } else if (this.attesa > 0) {
                this.attesa -= dt;
                if (vede) this.punto.copy(giocatore);
                this.giratiVerso(this.punto, dt);
                if (this.attesa <= 0) this.tappe = this.percorsi.strada(this.group.position, this.punto);
            } else if (!this.cammina(dt)) {
                // Arrivata sul posto: si guarda intorno, poi torna alla ronda.
                this.ricerca += dt;
                this.group.rotation.y += Math.sin(this.ricerca * 1.6) * 1.5 * dt;
                if (vede) this.insospettisci(giocatore);
                else if (this.ricerca > 4) {
                    this.awareness = 0;
                    this.cambia('pattuglia');
                    this.tappe = this.percorsi.strada(this.group.position, this.route[this.currentPoint]);
                }
            }
        } else if (vede) {
            this.punto.copy(giocatore);
            this.tappe = [];
            this.ricerca = 0;
            this.giratiVerso(giocatore, dt);
            this.attesa -= dt;
            if (this.attesa <= 0) {
                this.attesa = 1.7 + Math.random() * 0.6; // il tempo dell'otturatore
                spara();
                this.soldato.rincula();
            }
        } else {
            // L'ha perso di vista: va dove l'ha visto l'ultima volta.
            if (this.ricerca === 0) this.tappe = this.percorsi.strada(this.group.position, this.punto);
            this.ricerca += dt;
            this.attesa = Math.max(this.attesa, 0.5);
            if (!this.cammina(dt) || this.ricerca > TEMPO_PERDUTO) {
                this.awareness = 0.5;
                this.cambia('sospetto');
                this.attesa = 0.4;
            }
        }

        // 3. Aspetto
        // In ronda dà ogni tanto un'occhiata ai lati; nel sospetto guarda verso il punto, per quanto gira il collo.
        this.tempo = (this.tempo ?? Math.random() * 20) + dt;
        const sguardo = this.stato === 'pattuglia' ? Math.sin(this.tempo * 0.6) * Math.sin(this.tempo * 0.23) * 0.6 : 0;
        this.anima(dt, sguardo);
        this.icona.visible = this.stato !== 'pattuglia';
        if (this.icona.visible) {
            this.icona.material = materialiIcone[this.stato];
            // Da lontano l'icona cresce, così resta leggibile.
            this.icona.scale.setScalar(THREE.MathUtils.clamp(distanza * 0.06, 0.6, 1.8));
        }
    }

    anima(dt, sguardo) {
        const { passi } = this.soldato;
        this.soldato.aggiorna(dt, this.velocita, sguardo);
        if (this.soldato.passi !== passi) this.eventi.alPasso(this);
    }

    // Arresa, prigioniera o in fuga.
    fuoriCombattimento(dt) {
        this.icona.visible = false;
        if (this.stato === 'fuga') {
            this.ricerca += dt;
            if (!this.cammina(dt) || this.ricerca > TEMPO_FUGA) this.group.visible = false;
        }
        if (this.group.visible) this.anima(dt, 0);
    }

    // Punto da cui parte il colpo: la bocca del fucile.
    volata(dove) {
        return this.soldato.fucile.localToWorld(dove.set(0, 0.01, -0.96));
    }

    // Distanza a cui un colpo raggiunge la guardia, e se è mortale (testa e busto, non le gambe); null se la manca.
    colpitaDa(raggio) {
        if (this.eliminated || !this.group.visible) return null;
        const { x, z } = this.group.position;
        const testa = raggio.intersectSphere(SFERA.set(this.soldato.ossa.testa.localToWorld(PUNTO.set(0, 0.07, 0.03)), 0.19), PUNTO);
        if (testa) return { distanza: testa.distanceTo(raggio.origin), mortale: true };
        SCATOLA.min.set(x - 0.3, 0, z - 0.3);
        SCATOLA.max.set(x + 0.3, this.stato === 'prigioniero' ? 1.1 : 1.58, z + 0.3);
        const corpo = raggio.intersectBox(SCATOLA, PUNTO);
        return corpo && { distanza: corpo.distanceTo(raggio.origin), mortale: corpo.y > (this.stato === 'prigioniero' ? 0.4 : 0.85) };
    }

    // Alle spalle, entro tot metri e non ancora in allarme.
    allespalleDi(giocatore, metri) {
        return this.attiva && this.stato !== 'allarme' && this.group.position.distanceTo(giocatore) < metri && this.angoloVerso(giocatore) > Math.PI * 0.7;
    }

    // Cade dalla parte opposta a chi l'ha colpita, se c'è posto, e resta a terra.
    eliminate(da, esito = 'eliminata') {
        this.eliminated = true;
        this.esito = esito;
        this.awareness = 0;
        this.stato = 'pattuglia';
        this.icona.visible = false;
        const { x, z } = this.group.position, r = this.group.rotation.y;
        const posto = (verso) => this.percorsi.diretto({ x, z }, { x: x + Math.sin(r) * verso * 0.9, z: z + Math.cos(r) * verso * 0.9 });
        const verso = this.angoloVerso(da) > Math.PI / 2 ? 1 : -1;
        this.soldato.cadi(posto(verso) || !posto(-verso) ? verso : -verso);
    }
}

const PUNTO = new THREE.Vector3();
const SFERA = new THREE.Sphere();
const SCATOLA = new THREE.Box3();
