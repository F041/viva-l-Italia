// Console del minigioco: stessi comandi pubblici, stessa forma e stessi tasti di quella del gioco (GameConsole.cs).
// Si apre con \ e ferma la partita; TAB completa il comando, le frecce ripescano quelli già dati.
const AZZURRO = '#00ffff', GRIGIO = '#aaaaaa', ROSSO = '#ff5a4d';

export const apreConsole = (e) => e.code === 'Backquote' || e.key === '\\';

// radice: il contenitore del minigioco. comandi: { nome: () => messaggio o niente }. chiudi: torna alla partita.
export function creaConsole(radice, comandi, chiudi) {
    const storia = radice.querySelector('.mg-console-storia');
    const riga = radice.querySelector('.mg-console input');
    const testo = (quale) => radice.querySelector(`[data-testo="${quale}"]`).textContent;
    const dati = [];
    let indice = 0;

    function scrivi(messaggio, colore = '') {
        const p = document.createElement('p');
        p.textContent = messaggio;
        p.style.color = colore;
        storia.append(p);
        storia.scrollTop = storia.scrollHeight;
    }

    const nomi = () => Object.keys(tutti).sort();
    const aiuto = () => { scrivi(testo('elenco'), AZZURRO); scrivi(nomi().join(', ')); };
    const tutti = { ...comandi, '?': aiuto, help: aiuto, list: aiuto, clear: () => storia.replaceChildren() };

    function esegui(scritto) {
        if (dati.at(-1) !== scritto) dati.push(scritto);
        indice = dati.length;
        scrivi(`> ${scritto}`, GRIGIO);
        const nome = scritto.split(/\s+/)[0].toLowerCase();
        if (!Object.hasOwn(tutti, nome)) { scrivi(`${testo('ignoto')} ${nome}`, ROSSO); return; }
        const risposta = tutti[nome]();
        if (risposta) scrivi(risposta, AZZURRO);
    }

    function completa() {
        const trovati = nomi().filter((nome) => nome.startsWith(riga.value.toLowerCase()));
        if (trovati.length === 1) riga.value = trovati[0];
        else if (trovati.length) scrivi(trovati.join(', '));
    }

    riga.addEventListener('keydown', (e) => {
        e.stopPropagation(); // non sono comandi di gioco
        const scritto = riga.value.trim();
        if (apreConsole(e) || e.key === 'Escape') chiudi();
        else if (e.key === 'Tab') completa();
        else if (e.key === 'ArrowUp') { indice = Math.max(indice - 1, 0); riga.value = dati[indice] ?? ''; }
        else if (e.key === 'ArrowDown') { indice = Math.min(indice + 1, dati.length); riga.value = dati[indice] ?? ''; }
        else if (e.key === 'Enter') { riga.value = ''; if (scritto) esegui(scritto); }
        else return;
        e.preventDefault();
    });
    radice.querySelector('.mg-console').addEventListener('click', () => riga.focus());

    return { testo, apri() { riga.value = ''; riga.focus(); } };
}

// Fotogrammi al secondo a sinistra del tempo, colorati come nel gioco (FPSDisplay.cs): media di mezzo secondo.
export function creaContatore(elemento) {
    let da = 0, fotogrammi = 0;
    return {
        // Accende o spegne; ritorna true se ora si vede.
        alterna() { elemento.hidden = !elemento.hidden; da = fotogrammi = 0; return !elemento.hidden; },
        riparti() { da = fotogrammi = 0; },
        conta(istante) {
            if (elemento.hidden) return;
            if (!da) { da = istante; return; }
            fotogrammi++;
            if (istante - da < 500) return;
            const fps = fotogrammi * 1000 / (istante - da);
            elemento.textContent = `${fps.toFixed(0)} FPS`;
            elemento.style.color = fps < 30 ? '#ff0000' : fps < 59.5 ? '#ffeb04' : '#00ff00';
            da = istante;
            fotogrammi = 0;
        }
    };
}
