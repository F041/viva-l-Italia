// Avvio del minigioco (pagina /minigioco.html, markup: src/components/Minigioco.astro).
// three.js, la partita e i modelli si scaricano solo quando si preme INIZIA:
// chi visita la pagina senza giocare, o da telefono, non scarica nulla.

const radice = document.getElementById('minigioco');
const pulsanteInizia = document.getElementById('minigioco-start-button');
const errore = document.getElementById('minigioco-errore');
const canvas = document.getElementById('gioco-3d-canvas');

// Il mouse va catturato durante il clic, prima del caricamento. Il browser può rifiutare
// (per esempio subito dopo ESC): si gioca lo stesso e un clic sulla scena riprova.
export function catturaMouse() {
    try {
        canvas.requestPointerLock()?.catch?.(() => {});
    } catch { /* blocco del mouse non disponibile */ }
}

pulsanteInizia?.addEventListener('click', async () => {
    errore.hidden = true;
    radice.dataset.stato = 'caricamento';
    catturaMouse();
    try {
        const { avviaPartita } = await import('/static/js/minigame-partita.js');
        await avviaPartita({ radice, canvas, catturaMouse });
    } catch (e) {
        console.error('Minigioco non caricato.', e);
        document.exitPointerLock?.();
        errore.hidden = false;
        radice.dataset.stato = 'inizio';
    }
});
