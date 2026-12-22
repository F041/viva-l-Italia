import * as THREE from 'three';
import { Enemy } from './enemy.js';
import { caricaSoldato } from './soldato.js';
import { creaPercorsi } from './percorsi.js';
import { createPiedmontScene } from './scene.js';
import { caricaCase } from './casa.js';
import { creaCielo, caricaCielo, ORIZZONTE } from './cielo.js';
import { creaSuoni } from './suoni.js';
import { ARMI, COLPO, creaArmi } from './weapon.js';
import { apreConsole, creaConsole, creaContatore } from './console.js';
import { creaQualita } from './qualita.js';

// Velocità in metri al secondo: la partita va uguale a 60, 120 o 144 fotogrammi al secondo.
const VELOCITA = 5;
const VELOCITA_ACCOVACCIATO = 2.5;
const RALLENTA_MIRA = 0.5;
const PRONTEZZA = 10; // quanto in fretta si prende e si perde velocità
const CADENZA = { piedi: 2.6, accovacciato: 3.6 }; // radianti di passo per ogni metro percorso: un giro, un passo
const SENSIBILITA = 0.0013;
const SENSIBILITA_MIRA = 0.4; // in mira il mouse gira al 40%, con ogni arma, come nel gioco
const INCLINAZIONE_MASSIMA = 1.22;
const CAMPO_VISIVO = 40; // in verticale, come nel gioco
const ALTEZZA_OCCHI = 1.67;
const ALTEZZA_OCCHI_ACCOVACCIATO = 0.9;
// Movimenti della visuale: dondolio del passo in metri, respiro da fermi, inclinazione camminando di lato.
const VISUALE = { altezza: 0.042, lato: 0.022, respiro: 0.008, inclina: THREE.MathUtils.degToRad(2) };
const MEZZO_INGOMBRO = 0.25;
const LIMITE_MAPPA = 45;

// Quanto si accorcia la distanza a cui le guardie notano il giocatore.
const RIDUZIONE_ACCOVACCIATO = 0.4;
const RIDUZIONE_OMBRA = 0.5;
const SOGLIA_NOTATO = 0.15;

// Passi: a che distanza, in metri, li sentono le guardie, e con che volume li sente il giocatore. Come nel gioco.
const PASSI = { piedi: { rumore: 7, volume: 0.3 }, accovacciato: { rumore: 2.8, volume: 0.12 }, inMira: 0.5, dietroMuro: 0.4 };

// Alle spalle: da vicino si colpisce, mirando si immobilizza. Oltre la distanza massima la guardia si ribella.
const DISTANZA = { colpo: 2, immobilizza: 5, ribellione: 6, affondo: 1.15 };
const VELOCITA_AFFONDO = 7;

// Chi scopre il giocatore avvisa le guardie entro questa distanza, in metri.
const PORTATA_GRIDO = 20;

// Gli occhi di chi è colpito: istante in secondi e quanto sono aperti. Cedono, si riaprono a fatica, si chiudono.
const OCCHI = [[0, 1], [0.3, 0.92], [0.75, 0.34], [1.05, 0.6], [1.65, 0.13], [2, 0.3], [2.8, 0], [3.05, 0]];

const PARTENZA = new THREE.Vector3(0, 1, 40);
const DIREZIONE_LUNA = new THREE.Vector3(20, 20.29, 11).normalize(); // alta 41,6°, come quella vera (cielo.js)

// Macchia di luce sfumata, per vampate e polvere.
function creaSfumatura() {
    const tela = document.createElement('canvas');
    tela.width = tela.height = 64;
    const penna = tela.getContext('2d');
    const sfumatura = penna.createRadialGradient(32, 32, 0, 32, 32, 32);
    sfumatura.addColorStop(0, 'rgba(255,255,255,1)');
    sfumatura.addColorStop(0.3, 'rgba(255,255,255,0.7)');
    sfumatura.addColorStop(1, 'rgba(255,255,255,0)');
    penna.fillStyle = sfumatura;
    penna.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(tela);
}

// Le promesse di caricamento vengono prima dei comandi: se falliscono, INIZIA si può ripremere.
export async function avviaPartita({ radice, canvas, catturaMouse }) {
    const camera = new THREE.PerspectiveCamera(CAMPO_VISIVO, 16 / 9, 0.1, 1000);
    camera.rotation.order = 'YXZ';
    const suoni = creaSuoni();
    const armi = creaArmi(camera, suoni.suona);
    const [immaginiCielo] = await Promise.all([caricaCielo(), armi.carica(), suoni.carica(), caricaCase(), caricaSoldato()]);

    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1;

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(ORIZZONTE, 0.018);
    const cielo = creaCielo(DIREZIONE_LUNA, immaginiCielo);
    scene.add(cielo);
    // La camera sta nella scena perché vi sono attaccate le armi in prima persona.
    scene.add(camera);

    // Notte leggibile: cielo e terra danno un fondo diffuso, la luna disegna le ombre.
    scene.add(new THREE.HemisphereLight(0x8ea6cc, 0x3b3f38, 0.8));
    const luna = new THREE.DirectionalLight(0xbcd2ff, 2);
    luna.position.copy(DIREZIONE_LUNA).multiplyScalar(60);
    luna.castShadow = true;
    Object.assign(luna.shadow.camera, { left: -50, right: 50, top: 50, bottom: -50, near: 1, far: 140 });
    luna.shadow.normalBias = 0.05;
    scene.add(luna);

    const { ostacoli, coperture, enemyRoutes, suSentiero, erba } = createPiedmontScene(scene);
    const qualita = creaQualita({ renderer, luna, erba, segna: (gradino) => { radice.dataset.qualita = gradino; } });
    const percorsi = creaPercorsi(ostacoli);
    const guardie = enemyRoutes.map((dati) => new Enemy(scene, dati, armi.copiaCarcano(), percorsi, { alAllarme: avvisaCompagni, alPasso: passoGuardia }));

    const daFermo = () => ({
        rotation: 0, inclinazione: 0, accovacciato: false, altezza: ALTEZZA_OCCHI, altezzaVoluta: ALTEZZA_OCCHI, vx: 0, vz: 0, lato: 0, // lato: velocità di lato, da -1 a 1
        passo: 0, passi: 0, andatura: 0, inMoto: false,
        scossa: { alto: 0, lato: 0, rollio: 0 }, // rinculo e colpi presi, tornano a zero da soli
        prima: { rotation: 0, inclinazione: 0 }, girata: { x: 0, y: 0 } // quanto gira la visuale, in radianti al secondo
    });
    const giocatore = { position: PARTENZA.clone(), ...daFermo() };

    // --- Interfaccia ---
    const testoTempo = document.getElementById('minigioco-tempo');
    const testoEliminazioni = document.getElementById('minigioco-eliminazioni');
    const testoArma = document.getElementById('minigioco-arma');
    const testoColpi = document.getElementById('minigioco-colpi');
    const testoScorta = document.getElementById('minigioco-scorta');
    const avvisi = [...radice.querySelectorAll('.mg-avviso')];
    const battute = [...radice.querySelectorAll('.mg-battuta')];
    const esiti = [...radice.querySelectorAll('.mg-esito')];
    const citazioni = [...radice.querySelectorAll('.mg-citazione')];
    document.getElementById('minigioco-guardie').textContent = guardie.length;

    let tempo = 0;
    let fine = null; // { stato, fra } quando la partita sta per chiudersi
    let ostaggio = null; // guardia immobilizzata, in attesa della decisione
    let gesto = null; // colpo alle spalle in corso: { guardia, esito, t, partito }
    let prossimaCitazione = Math.floor(Math.random() * citazioni.length);
    let ultimoIstante = 0;
    let partita = 0; // cambia a ogni ripresa: un solo ciclo di fotogrammi alla volta

    const orologio = () => `${String(Math.floor(tempo / 60)).padStart(2, '0')}:${String(Math.floor(tempo % 60)).padStart(2, '0')}`;
    const scrivi = (elemento, testo) => { if (elemento.textContent !== testo) elemento.textContent = testo; };
    const segna = (nome, valore) => { if (radice.dataset[nome] !== valore) radice.dataset[nome] = valore; };
    const inGioco = () => radice.dataset.stato === 'gioco';

    function ricomincia() {
        tempo = 0;
        fine = gesto = null;
        lasciaOstaggio();
        giocatore.position.copy(PARTENZA);
        Object.assign(giocatore, daFermo());
        guardie.forEach((guardia) => { guardia.reset(); guardia.battuta = 0; });
        armi.reset();
        scrivi(testoEliminazioni, '0');
        segna('allerta', 'calma');
        segna('ferito', 'no');
        radice.style.removeProperty('--occhi');
        gioca();
    }

    function gioca() {
        tasti.clear();
        vuoleMirare = false;
        suoni.riprendi();
        segna('promemoria', 'no');
        segna('stato', 'gioco');
        ridimensiona();
        ultimoIstante = performance.now();
        contatore.riparti();
        qualita.riparti();
        const questa = ++partita;
        requestAnimationFrame((istante) => fotogramma(istante, questa));
    }

    function concludi(stato) {
        radice.dataset.stato = stato;
        radice.querySelectorAll('.mg-tempo-finale').forEach((p) => { p.textContent = orologio(); });
        if (stato === 'sconfitta') {
            citazioni.forEach((citazione, i) => { citazione.hidden = i !== prossimaCitazione; });
            prossimaCitazione = (prossimaCitazione + 1) % citazioni.length;
        }
        // Che fine hanno fatto le guardie: si mostrano solo le voci che servono.
        esiti.forEach((voce) => {
            const quante = guardie.filter((guardia) => guardia.esito === voce.dataset.esito).length;
            voce.hidden = quante === 0;
            voce.querySelector('b').textContent = quante;
        });
        document.exitPointerLock?.();
    }

    // --- Comandi ---
    const tasti = new Set();
    let vuoleMirare = false;
    const mouseCatturato = () => inGioco() && document.pointerLockElement === canvas;

    window.addEventListener('keydown', (e) => {
        if (!inGioco()) return;
        tasti.add(e.code);
        if (e.code === 'Tab') { e.preventDefault(); segna('promemoria', 'si'); }
        if (e.repeat || fine || gesto) return;
        if (apreConsole(e)) { e.preventDefault(); apri(); return; }
        if (ostaggio && DECISIONI[e.code]) { DECISIONI[e.code](); return; }
        if (e.code === 'KeyC') giocatore.accovacciato = !giocatore.accovacciato;
        if (e.code === 'KeyE') agisci('eliminata');
        if (e.code === 'KeyR' && !agisci('stordita')) armi.ricarica();
        if (e.code === 'Digit1') armi.scegli(0);
        if (e.code === 'Digit2') armi.scegli(1);
    });
    window.addEventListener('keyup', (e) => {
        tasti.delete(e.code);
        if (e.code === 'Tab') segna('promemoria', 'no');
    });
    window.addEventListener('blur', () => { tasti.clear(); vuoleMirare = false; segna('promemoria', 'no'); });

    document.addEventListener('mousemove', (e) => {
        if (!mouseCatturato()) return;
        const sensibilita = SENSIBILITA * THREE.MathUtils.lerp(1, SENSIBILITA_MIRA, armi.mira);
        giocatore.rotation -= e.movementX * sensibilita;
        inclina(-e.movementY * sensibilita);
    });
    document.addEventListener('mousedown', (e) => {
        if (!mouseCatturato()) return;
        if (e.button === 0) spara();
        if (e.button === 2) vuoleMirare = true;
    });
    document.addEventListener('mouseup', (e) => { if (e.button === 2) vuoleMirare = false; });
    document.addEventListener('wheel', (e) => {
        if (!mouseCatturato()) return;
        e.preventDefault();
        if (!fine) e.deltaY > 0 ? armi.successiva() : armi.precedente();
    }, { passive: false });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('click', () => { if (inGioco() && !mouseCatturato()) catturaMouse(); });

    // ESC libera il mouse: la partita si ferma finché non si preme RIPRENDI.
    document.addEventListener('pointerlockchange', () => {
        if (document.pointerLockElement !== canvas && inGioco()) { radice.dataset.stato = 'pausa'; suoni.sospendi(); }
    });
    // --- Console: ferma la partita finché non si richiude ---
    const contatore = creaContatore(document.getElementById('minigioco-fps'));
    const terminale = creaConsole(radice, {
        'perfoverlay.drawfps': () => terminale.testo(contatore.alterna() ? 'fps-si' : 'fps-no'),
        quit: () => radice.querySelector('.mg-schermo-pausa a').click()
    }, () => { catturaMouse(); gioca(); });
    function apri() {
        radice.dataset.stato = 'console';
        suoni.sospendi();
        document.exitPointerLock?.();
        terminale.apri();
    }

    document.getElementById('minigioco-riprendi').addEventListener('click', () => { catturaMouse(); gioca(); });
    radice.querySelectorAll('.mg-ricomincia').forEach((p) => p.addEventListener('click', () => { catturaMouse(); ricomincia(); }));

    function inclina(quanto) {
        giocatore.inclinazione = THREE.MathUtils.clamp(giocatore.inclinazione + quanto, -INCLINAZIONE_MASSIMA, INCLINAZIONE_MASSIMA);
    }

    // --- Visibilità: muri e ombra della luna ---
    const raggio = new THREE.Ray();
    const puntoColpito = new THREE.Vector3(), puntoColpito2 = new THREE.Vector3();
    const occhi = new THREE.Vector3();
    const occhiGuardia = new THREE.Vector3();

    // true se tra due punti non c'è nessun muro.
    const tratto = new THREE.Vector3();
    function libero(da, a) {
        const distanza = tratto.subVectors(a, da).length();
        return distanzaMuro(da, tratto.divideScalar(distanza), ostacoli) >= distanza;
    }

    // Distanza della prima scatola incontrata, o Infinity.
    function distanzaMuro(da, direzione, scatole) {
        raggio.set(da, direzione);
        return scatole.reduce((vicina, scatola) => (raggio.intersectBox(scatola, puntoColpito) ? Math.min(vicina, puntoColpito.distanceTo(da)) : vicina), Infinity);
    }

    const vedeIlGiocatore = (guardia) => libero(occhiGuardia.copy(guardia.group.position).setY(1.75), occhi);
    // Un corpo a terra sta in basso, chi ha le mani in alto è in piedi.
    const vedeIlCompagno = (guardia, altra) => libero(occhiGuardia.copy(guardia.group.position).setY(1.75), puntoColpito2.copy(altra.group.position).setY(altra.eliminated ? 0.4 : 1.2));

    // --- Vampate e polvere: accese e spente, mai create durante la partita ---
    const sfumatura = creaSfumatura();
    const lampo = (colore, additivo) => {
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: sfumatura, color: colore, transparent: true, depthWrite: false, fog: false, toneMapped: !additivo, blending: additivo ? THREE.AdditiveBlending : THREE.NormalBlending }));
        sprite.visible = false;
        scene.add(sprite);
        return { sprite, eta: Infinity };
    };
    const vampate = [0, 1].map(() => {
        const luce = new THREE.PointLight(0xffb060, 0, 14, 1.6);
        scene.add(luce);
        return { ...lampo(0xffc070, true), luce };
    });
    const polvere = lampo(0x8f8a78, false);

    function accendi(vampata, punto, misura) {
        vampata.eta = 0;
        vampata.sprite.position.copy(punto);
        vampata.luce.position.copy(punto);
        vampata.sprite.scale.setScalar(misura);
        vampata.sprite.material.rotation = Math.random() * Math.PI;
    }

    function aggiornaLampi(dt) {
        for (const vampata of vampate) {
            vampata.eta += dt;
            const forza = Math.max(1 - vampata.eta / 0.07, 0);
            vampata.sprite.visible = forza > 0;
            vampata.sprite.material.opacity = forza;
            vampata.luce.intensity = forza * 60;
        }
        polvere.eta += dt;
        const resta = Math.max(1 - polvere.eta / 0.5, 0);
        polvere.sprite.visible = resta > 0;
        polvere.sprite.material.opacity = resta * 0.6;
        polvere.sprite.scale.setScalar(0.25 + polvere.eta * 1.2);
    }

    // --- Armi ---
    const tiro = new THREE.Ray();
    const destra = new THREE.Vector3(), alto = new THREE.Vector3();

    function spara() {
        if (fine || gesto) return;
        const colpo = armi.spara();
        if (!colpo) return;
        accendi(vampate[0], armi.volata(), colpo.danno === 100 ? 0.9 : 0.5);

        // Il colpo parte dagli occhi, con una piccola deviazione: minore se si mira.
        camera.updateMatrixWorld();
        camera.matrixWorld.extractBasis(destra, alto, tiro.direction);
        const angolo = Math.random() * Math.PI * 2, scarto = Math.random() * colpo.dispersione;
        tiro.direction.negate().addScaledVector(destra, Math.cos(angolo) * scarto).addScaledVector(alto, Math.sin(angolo) * scarto).normalize();
        tiro.origin.setFromMatrixPosition(camera.matrixWorld);

        let fermo = distanzaMuro(tiro.origin, tiro.direction, ostacoli);
        if (tiro.direction.y < 0) fermo = Math.min(fermo, -tiro.origin.y / tiro.direction.y);
        let colpita = null;
        for (const guardia of guardie) {
            const esito = guardia.colpitaDa(tiro);
            if (esito && esito.distanza < fermo) { fermo = esito.distanza; colpita = { guardia, testa: esito.testa }; }
        }
        // Come nel gioco il danno resta pieno fino alla portata dell'arma e si annulla al doppio; alla testa si muore sempre.
        if (colpita) ferisci(colpita.guardia, colpita.testa ? colpita.guardia.salute : colpo.danno * THREE.MathUtils.clamp(2 - fermo / colpo.portata, 0, 1));
        if (fermo < 100) {
            polvere.eta = 0;
            tiro.at(Math.max(fermo - 0.1, 0.1), polvere.sprite.position);
        }

        // La visuale sobbalza e torna quasi dov'era: un po' la mira resta alta.
        inclina(colpo.rinculo.visuale * 0.3);
        giocatore.scossa.alto += colpo.rinculo.visuale;
        giocatore.scossa.lato += (Math.random() - 0.5) * colpo.rinculo.visuale * 0.7;
        guardie.forEach((guardia) => guardia.sente(giocatore.position, colpo.rumore));
    }

    function ferisci(guardia, danno) {
        guardia.salute -= danno;
        if (guardia.salute <= 0) sistema(guardia, 'eliminata');
        else guardia.allarma(giocatore.position);
    }

    function avvisaCompagni(guardia) {
        guardie.forEach((altra) => {
            if (altra !== guardia && altra.group.position.distanceTo(guardia.group.position) < PORTATA_GRIDO) altra.insospettisci(guardia.punto);
        });
    }

    // Da dove arriva un suono, rispetto a chi guarda.
    const daDove = new THREE.Vector3();
    function provenienza(punto) {
        const distanza = Math.max(daDove.subVectors(punto, occhi).length(), 0.01);
        camera.matrixWorld.extractBasis(destra, alto, tiro.direction);
        return { distanza, lato: daDove.dot(destra) / distanza };
    }

    const suonoPasso = ({ x, z }) => `passo-${suSentiero(x, z) > 0.4 ? 'ghiaia' : 'erba'}-${1 + Math.floor(Math.random() * 5)}`;
    function passoGuardia(guardia) {
        const dove = provenienza(guardia.group.position);
        if (dove.distanza < 22) suoni.suona(suonoPasso(guardia.group.position), { ...dove, volume: guardia.stato === 'pattuglia' ? 0.22 : 0.32 });
    }

    const volataGuardia = new THREE.Vector3();
    function rispondeAlFuoco(guardia) {
        guardia.volata(volataGuardia);
        accendi(vampate[1], volataGuardia, 1.1);
        const dove = provenienza(volataGuardia), { distanza } = dove;
        suoni.suona('carcano-sparo', { ...dove, volume: ARMI.carcano.volume, portata: ARMI.carcano.rumore });
        suoni.suona('carcano-otturatore', { ...dove, volume: 0.6, fra: 0.42 });
        // Da lontano, accovacciati o in movimento si è più difficili da colpire.
        const precisione = THREE.MathUtils.clamp(0.95 - distanza / 40, 0.25, 0.9) * (giocatore.accovacciato ? 0.7 : 1) * (giocatore.inMoto ? 0.7 : 1);
        if (fine || Math.random() > precisione) return;
        // Un colpo di Carcano basta, per il giocatore come per le guardie.
        segna('ferito', 'si');
        giocatore.scossa.alto += 0.06;
        giocatore.scossa.rollio += dove.lato > 0 ? 0.07 : -0.07;
        fine = { stato: 'sconfitta', fra: OCCHI.at(-1)[0] };
    }

    // --- Movimento: un asse alla volta, così lungo i muri si scivola invece di bloccarsi ---
    const ingombro = new THREE.Box3();
    const tocca = () => {
        const { x, z } = giocatore.position;
        ingombro.min.set(x - MEZZO_INGOMBRO, 0, z - MEZZO_INGOMBRO);
        ingombro.max.set(x + MEZZO_INGOMBRO, 1, z + MEZZO_INGOMBRO);
        return ostacoli.some((ostacolo) => ingombro.intersectsBox(ostacolo));
    };
    function sposta(asse, quanto) {
        const prima = giocatore.position[asse];
        giocatore.position[asse] = THREE.MathUtils.clamp(prima + quanto, -LIMITE_MAPPA, LIMITE_MAPPA);
        if (!tocca()) return true;
        giocatore.position[asse] = prima;
        return false;
    }

    const { damp } = THREE.MathUtils;

    function muovi(dt) {
        const avanti = tasti.has('KeyW') - tasti.has('KeyS');
        const lato = tasti.has('KeyD') - tasti.has('KeyA');
        const seno = Math.sin(giocatore.rotation), coseno = Math.cos(giocatore.rotation);
        const piena = giocatore.accovacciato ? VELOCITA_ACCOVACCIATO : VELOCITA;
        const voluta = avanti || lato ? piena * (vuoleMirare ? RALLENTA_MIRA : 1) / Math.hypot(avanti, lato) : 0;
        // Si prende velocità e ci si ferma in un paio di decimi, non di colpo.
        giocatore.vx = damp(giocatore.vx, (lato * coseno - avanti * seno) * voluta, PRONTEZZA, dt);
        giocatore.vz = damp(giocatore.vz, (-lato * seno - avanti * coseno) * voluta, PRONTEZZA, dt);
        if (!sposta('x', giocatore.vx * dt)) giocatore.vx = 0;
        if (!sposta('z', giocatore.vz * dt)) giocatore.vz = 0;
        const velocita = Math.hypot(giocatore.vx, giocatore.vz);
        giocatore.inMoto = velocita > 0.5;
        giocatore.andatura = Math.min(velocita / piena, 1);
        giocatore.lato = (giocatore.vx * coseno - giocatore.vz * seno) / VELOCITA;
        giocatore.passo += (giocatore.accovacciato ? CADENZA.accovacciato : CADENZA.piedi) * velocita * dt;
        // Il piede tocca terra quando la visuale è più in basso.
        const passi = Math.floor((giocatore.passo + Math.PI / 2) / (Math.PI * 2));
        if (passi !== giocatore.passi) { giocatore.passi = passi; if (velocita > 1) passoGiocatore(); }
    }

    const orecchio = new THREE.Vector3();
    function passoGiocatore() {
        const { rumore, volume } = giocatore.accovacciato ? PASSI.accovacciato : PASSI.piedi;
        const piano = vuoleMirare ? PASSI.inMira : 1;
        suoni.suona(suonoPasso(giocatore.position), { volume: volume * (vuoleMirare ? 0.7 : 1), lato: giocatore.passi % 2 ? 0.12 : -0.12 });
        for (const guardia of guardie) {
            const coperto = !libero(orecchio.copy(guardia.group.position).setY(1.6), occhi);
            guardia.sentePasso(giocatore.position, rumore * piano * (coperto ? PASSI.dietroMuro : 1));
        }
    }

    // Dalla posizione del giocatore alla visuale: passo, respiro, inclinazioni, rinculo.
    function inquadra(dt) {
        const { scossa, girata, prima } = giocatore;
        // Due smorzamenti di fila: ci si abbassa partendo piano, senza strappo.
        giocatore.altezzaVoluta = damp(giocatore.altezzaVoluta, giocatore.accovacciato ? ALTEZZA_OCCHI_ACCOVACCIATO : ALTEZZA_OCCHI, 14, dt);
        giocatore.altezza = damp(giocatore.altezza, giocatore.altezzaVoluta, 14, dt);
        for (const verso in scossa) scossa[verso] = damp(scossa[verso], 0, 7, dt);
        if (dt > 0) {
            girata.x = (giocatore.rotation - prima.rotation) / dt;
            girata.y = (prima.inclinazione - giocatore.inclinazione) / dt;
        }
        prima.rotation = giocatore.rotation;
        prima.inclinazione = giocatore.inclinazione;

        occhi.copy(giocatore.position).setY(giocatore.altezza);
        const quanto = giocatore.andatura * (giocatore.accovacciato ? 0.6 : 1) * (1 - armi.mira * 0.9);
        const diLato = Math.sin(giocatore.passo * 0.5) * VISUALE.lato * quanto;
        camera.position.copy(occhi);
        camera.position.y += Math.sin(giocatore.passo) * VISUALE.altezza * quanto + Math.sin(tempo * 1.2) * VISUALE.respiro * (1 - giocatore.andatura) * (1 - armi.mira * 0.7);
        camera.position.x += Math.cos(giocatore.rotation) * diLato;
        camera.position.z -= Math.sin(giocatore.rotation) * diLato;
        giocatore.piega = damp(giocatore.piega ?? 0, -giocatore.lato * VISUALE.inclina, 5, dt);
        camera.rotation.set(giocatore.inclinazione + scossa.alto, giocatore.rotation + scossa.lato, giocatore.piega + scossa.rollio);
    }

    // Colpito a morte: la visuale cade a terra e gli occhi si chiudono.
    function crolla(dt) {
        const t = OCCHI.at(-1)[0] - fine.fra, dopo = Math.max(OCCHI.findIndex(([istante]) => istante > t), 1);
        const [[t0, a0], [t1, a1]] = [OCCHI[dopo - 1], OCCHI[dopo]];
        radice.style.setProperty('--occhi', THREE.MathUtils.lerp(a0, a1, THREE.MathUtils.smoothstep(t, t0, t1)).toFixed(3));
        camera.position.y = THREE.MathUtils.damp(camera.position.y, 0.25, 4, dt);
        camera.rotation.z = THREE.MathUtils.damp(camera.rotation.z, 0.9, 3, dt);
    }

    function mira(dt) {
        armi.aggiorna(dt, { bobbing: giocatore.passo, andatura: giocatore.andatura, vuoleMirare: vuoleMirare && !fine && !gesto, girata: giocatore.girata });
        const campo = THREE.MathUtils.lerp(CAMPO_VISIVO, armi.fov, armi.mira);
        if (Math.abs(campo - camera.fov) > 0.01) {
            camera.fov = campo;
            camera.updateProjectionMatrix();
        }
    }

    // --- Alle spalle: eliminare, stordire, immobilizzare ---
    const vicina = () => guardie.find((guardia) => guardia.allespalleDi(giocatore.position, DISTANZA.colpo));

    // Mirando, la guardia inquadrata di schiena.
    function sottoTiro() {
        if (armi.mira < 0.6) return null;
        camera.getWorldDirection(tiro.direction);
        tiro.origin.copy(camera.position);
        return guardie.find((guardia) => {
            if (!guardia.allespalleDi(giocatore.position, DISTANZA.immobilizza)) return false;
            return guardia.colpitaDa(tiro) && libero(occhi, puntoColpito2.copy(guardia.group.position).setY(1.4));
        }) ?? null;
    }

    // E oppure R. Ritorna true se c'era qualcosa da fare.
    function agisci(esito) {
        const mirata = sottoTiro();
        if (mirata) {
            if (esito !== 'eliminata') return false;
            ostaggio = mirata;
            ostaggio.arrenditi(giocatore.position);
            mostraBattuta('inizio');
            return true;
        }
        const guardia = vicina();
        if (guardia) colpisci(guardia, esito);
        return Boolean(guardia);
    }

    const DECISIONI = {
        KeyT: parla,
        KeyE: () => colpisci(ostaggio, 'eliminata'),
        KeyR: () => colpisci(ostaggio, 'stordita'),
        KeyG: () => sistema(ostaggio, 'prigioniera'),
        KeyQ: () => sistema(ostaggio, 'rilasciata')
    };

    function mostraBattuta(quale) {
        battute.forEach((battuta) => { battuta.hidden = battuta.dataset.battuta !== quale; });
    }

    // Ogni guardia ha le sue battute, poi tace.
    function parla() {
        const quale = `${guardie.indexOf(ostaggio) + 1}-${++ostaggio.battuta}`;
        mostraBattuta(battute.some((battuta) => battuta.dataset.battuta === quale) ? quale : 'fine');
    }

    function lasciaOstaggio() { ostaggio = null; }

    // Il colpo: un balzo fino alla guardia, poi il calcio dell'arma.
    function colpisci(guardia, esito) {
        guardia.afferrata = true;
        gesto = { guardia, esito, t: 0, partito: false };
        lasciaOstaggio();
        giocatore.vx = giocatore.vz = 0;
    }

    function avanzaGesto(dt) {
        const { guardia, esito } = gesto;
        const { position } = giocatore, meta = guardia.group.position;
        const dx = meta.x - position.x, dz = meta.z - position.z, distanza = Math.hypot(dx, dz);
        // Lo sguardo va alla nuca.
        const verso = Math.atan2(-dx, -dz) - giocatore.rotation;
        giocatore.rotation += Math.atan2(Math.sin(verso), Math.cos(verso)) * Math.min(dt * 12, 1);
        giocatore.inclinazione = damp(giocatore.inclinazione, Math.atan2(1.45 - giocatore.altezza, distanza), 10, dt);
        giocatore.accovacciato = false;
        giocatore.andatura = damp(giocatore.andatura, 0, 8, dt);
        const manca = distanza - DISTANZA.affondo;
        let fermo = manca <= 0.05;
        if (!fermo) {
            const passo = Math.min(VELOCITA_AFFONDO * dt, manca) / distanza;
            const mosso = [sposta('x', dx * passo), sposta('z', dz * passo)];
            fermo = mosso.every((libera) => !libera);
        }
        if (!gesto.partito && distanza < DISTANZA.colpo) { gesto.partito = true; armi.colpisci(); }
        if (gesto.partito) gesto.t += dt;
        else if (fermo) { // c'è qualcosa in mezzo: niente colpo
            guardia.afferrata = false;
            if (guardia.stato === 'resa') guardia.ribellati(position);
            gesto = null;
            return;
        }
        if (!gesto.colpito && gesto.t >= COLPO.impatto) {
            gesto.colpito = true;
            sistema(guardia, esito);
            suoni.suona('tonfo', { volume: 0.8 });
            suoni.suona('tonfo', { volume: 0.5, fra: 0.6 });
            giocatore.scossa.alto -= 0.05;
            giocatore.scossa.rollio += 0.03;
        }
        if (gesto.t >= COLPO.durata) gesto = null;
    }

    // Una guardia di meno, in un modo o nell'altro.
    function sistema(guardia, esito) {
        if (guardia === ostaggio) lasciaOstaggio();
        guardia.afferrata = false;
        if (esito === 'eliminata' || esito === 'stordita') guardia.eliminate(giocatore.position, esito);
        else guardia.decidi(esito);
        const sistemate = guardie.filter((altra) => altra.esito).length;
        scrivi(testoEliminazioni, String(sistemate));
        if (sistemate === guardie.length) fine = { stato: 'vittoria', fra: 1.6 };
    }

    function quale() {
        if (fine || gesto || ostaggio) return '';
        if (sottoTiro()) return 'immobilizza';
        if (vicina()) return 'spalle';
        return armi.colpi === 0 && armi.scorta > 0 ? 'ricarica' : '';
    }

    function fotogramma(istante, questa) {
        if (!inGioco() || questa !== partita) return;
        const dt = Math.min(Math.max((istante - ultimoIstante) / 1000, 0), 0.05);
        ultimoIstante = istante;

        if (fine?.stato === 'sconfitta') crolla(dt);
        else {
            if (!fine) tempo += dt;
            if (gesto) avanzaGesto(dt);
            else muovi(dt);
            inquadra(dt);
        }
        mira(dt);
        if (ostaggio && ostaggio.group.position.distanceTo(giocatore.position) > DISTANZA.ribellione) {
            const guardia = ostaggio;
            lasciaOstaggio();
            guardia.ribellati(giocatore.position);
        }

        const inOmbra = distanzaMuro(occhi, DIREZIONE_LUNA, coperture) < Infinity;
        const portata = (giocatore.accovacciato ? RIDUZIONE_ACCOVACCIATO : 1) * (inOmbra ? RIDUZIONE_OMBRA : 1);
        let allerta = 'calma';
        for (const guardia of guardie) {
            if (guardia.attiva) guardia.guardaCompagni(guardie, vedeIlCompagno);
            guardia.update(dt, giocatore.position, portata, () => vedeIlGiocatore(guardia), () => rispondeAlFuoco(guardia));
            if (guardia.stato === 'allarme') allerta = 'scoperto';
            else if (allerta === 'calma' && (guardia.stato === 'sospetto' || guardia.awareness > SOGLIA_NOTATO)) allerta = 'sospetto';
        }
        aggiornaLampi(dt);

        segna('ombra', inOmbra ? 'si' : 'no');
        segna('allerta', allerta);
        scrivi(testoTempo, orologio());
        scrivi(testoArma, armi.nome);
        scrivi(testoColpi, String(armi.colpi));
        scrivi(testoScorta, String(armi.scorta));
        segna('ostaggio', ostaggio ? 'si' : 'no');
        const avviso = quale();
        avvisi.forEach((voce) => { const nascosto = voce.dataset.avviso !== avviso; if (voce.hidden !== nascosto) voce.hidden = nascosto; });

        cielo.position.copy(camera.position);
        qualita.conta(istante);
        renderer.render(scene, camera);
        contatore.conta(istante);

        if (fine && (fine.fra -= dt) <= 0) { concludi(fine.stato); return; }
        requestAnimationFrame((prossimo) => fotogramma(prossimo, questa));
    }

    function ridimensiona() {
        const { clientWidth, clientHeight } = canvas;
        if (!clientWidth || !clientHeight) return;
        camera.aspect = clientWidth / clientHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(clientWidth, clientHeight, false);
    }
    window.addEventListener('resize', ridimensiona);

    ricomincia();
}
