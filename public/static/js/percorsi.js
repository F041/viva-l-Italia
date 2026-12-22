import * as THREE from 'three';

// Strade per le guardie che lasciano la ronda: griglia di un metro sulla mappa, ostacoli esclusi.
const LATO = 92;
const MEZZO = LATO / 2;
const INGOMBRO = 0.6; // quanto le guardie stanno larghe dai muri
const VICINI = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

const cella = (v) => THREE.MathUtils.clamp(Math.floor(v + MEZZO), 0, LATO - 1);
const centro = (c) => c - MEZZO + 0.5;

export function creaPercorsi(ostacoli) {
    const gonfi = ostacoli.map((o) => ({ x0: o.min.x - INGOMBRO, x1: o.max.x + INGOMBRO, z0: o.min.z - INGOMBRO, z1: o.max.z + INGOMBRO }));
    const pieno = (x, z) => gonfi.some((o) => x > o.x0 && x < o.x1 && z > o.z0 && z < o.z1);
    const libera = new Uint8Array(LATO * LATO);
    for (let z = 0; z < LATO; z++) for (let x = 0; x < LATO; x++) libera[z * LATO + x] = pieno(centro(x), centro(z)) ? 0 : 1;

    // true se tra due punti si cammina in linea retta
    function diretto(a, b) {
        const passi = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.25);
        for (let i = 1; i <= passi; i++) {
            if (pieno(a.x + (b.x - a.x) * i / passi, a.z + (b.z - a.z) * i / passi)) return false;
        }
        return true;
    }

    // La cella libera più vicina a un punto (il giocatore può stare addosso a un muro).
    function cellaLibera({ x, z }) {
        const cx = cella(x), cz = cella(z);
        for (let r = 0; r < 12; r++) {
            for (let dz = -r; dz <= r; dz++) {
                for (let dx = -r; dx <= r; dx++) {
                    if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
                    const nx = cx + dx, nz = cz + dz;
                    if (nx >= 0 && nz >= 0 && nx < LATO && nz < LATO && libera[nz * LATO + nx]) return nz * LATO + nx;
                }
            }
        }
        return null;
    }

    // Elenco di punti { x, z } da raggiungere in ordine per andare da un punto all'altro.
    function strada(da, a) {
        if (diretto(da, a)) return [{ x: a.x, z: a.z }];
        const partenza = cellaLibera(da), arrivo = cellaLibera(a);
        if (partenza === null || arrivo === null) return [];
        // Ricerca in ampiezza dall'arrivo: seguendo "verso" dalla partenza si ottiene la strada.
        const verso = new Int32Array(LATO * LATO).fill(-1);
        verso[arrivo] = arrivo;
        const coda = [arrivo];
        for (let i = 0; i < coda.length && verso[partenza] < 0; i++) {
            const c = coda[i], x = c % LATO, z = (c - x) / LATO;
            for (const [dx, dz] of VICINI) {
                const nx = x + dx, nz = z + dz, n = nz * LATO + nx;
                if (nx < 0 || nz < 0 || nx >= LATO || nz >= LATO || !libera[n] || verso[n] >= 0) continue;
                if (dx && dz && !(libera[z * LATO + nx] && libera[nz * LATO + x])) continue; // niente spigoli tagliati
                verso[n] = c;
                coda.push(n);
            }
        }
        if (verso[partenza] < 0) return [];
        const celle = [partenza];
        while (celle.at(-1) !== arrivo) celle.push(verso[celle.at(-1)]);
        const punti = celle.map((c) => ({ x: centro(c % LATO), z: centro(Math.floor(c / LATO)) }));
        // Si tengono solo le svolte che servono.
        const tappe = [];
        let qui = da;
        for (let i = 0; i < punti.length;) {
            let j = punti.length - 1;
            while (j > i && !diretto(qui, punti[j])) j--;
            tappe.push(punti[j]);
            qui = punti[j];
            i = j + 1;
        }
        return tappe;
    }

    return { strada, diretto, ostacoli };
}
