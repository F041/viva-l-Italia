// --- BANNER COOKIE (consenso per Google Analytics) ---
// La scelta è salvata in localStorage ("consensoCookie": "accettato" | "rifiutato").
// Analytics viene caricato da window.caricaAnalytics (definita nel <head>, src/layouts/Base.astro)
// solo dopo "Accetta". "Preferenze cookie" nel footer riapre il banner.
(function () {
    const banner = document.getElementById('banner-cookie');
    if (!banner) return;

    const CHIAVE = 'consensoCookie';

    const leggiScelta = () => {
        try { return localStorage.getItem(CHIAVE); } catch (e) { return null; }
    };

    const mostra = () => { banner.hidden = false; };
    const nascondi = () => { banner.hidden = true; };

    // Cancella i cookie di Google Analytics (_ga, _ga_XXXX) se il consenso viene revocato
    const cancellaCookieAnalytics = () => {
        const dominio = window.location.hostname.replace(/^www\./, '');
        document.cookie.split(';').forEach(cookie => {
            const nome = cookie.split('=')[0].trim();
            if (!nome.startsWith('_ga')) return;
            ['', `; domain=${dominio}`, `; domain=.${dominio}`].forEach(suffisso => {
                document.cookie = `${nome}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/${suffisso}`;
            });
        });
    };

    const salvaScelta = (scelta) => {
        const precedente = leggiScelta();
        try { localStorage.setItem(CHIAVE, scelta); } catch (e) { /* storage non disponibile: vale solo per questa pagina */ }
        nascondi();

        if (scelta === 'accettato') {
            if (typeof window.caricaAnalytics === 'function') window.caricaAnalytics();
        } else {
            cancellaCookieAnalytics();
            // Se Analytics era già attivo in questa pagina, ricarichiamo per fermarlo del tutto
            if (precedente === 'accettato' && window.analyticsCaricato) window.location.reload();
        }
    };

    banner.querySelectorAll('[data-cookie-scelta]').forEach(pulsante => {
        pulsante.addEventListener('click', () => salvaScelta(pulsante.getAttribute('data-cookie-scelta')));
    });

    // X: alla prima visita vale come rifiuto; se una scelta c'è già (banner riaperto) la lascia com'è
    banner.querySelector('[data-cookie-chiudi]')?.addEventListener('click', () => {
        if (leggiScelta()) nascondi();
        else salvaScelta('rifiutato');
    });

    document.querySelectorAll('[data-apri-cookie]').forEach(link => {
        link.addEventListener('click', (e) => {
            e.preventDefault();
            mostra();
        });
    });

    if (!leggiScelta()) mostra();
})();
