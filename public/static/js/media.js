// --- GALLERIA MEDIA + LIGHTBOX ---
// Le immagini sono già nella pagina (generate da Astro a partire da src/data/media.json):
// qui si gestisce solo la lightbox.
(function() {
    const galleriaContenitore = document.getElementById('galleria-contenitore');
    const lightbox = document.getElementById('lightbox');
    if (!galleriaContenitore || !lightbox) return;

    const elementiGalleria = Array.from(galleriaContenitore.querySelectorAll('.elemento-media'));
    if (elementiGalleria.length === 0) return;

    const urlImmagini = elementiGalleria.map(elemento => elemento.getAttribute('href'));
    const lightboxImmagine = lightbox.querySelector('.lightbox-immagine');
    const pulsanteChiudi = lightbox.querySelector('.lightbox-chiudi');
    const pulsantePrecedente = lightbox.querySelector('.lightbox-precedente');
    const pulsanteProssimo = lightbox.querySelector('.lightbox-prossimo');
    let indiceAttuale = 0;

    const aggiornaImmagineLightbox = (index) => {
        indiceAttuale = index;
        lightboxImmagine.setAttribute('src', urlImmagini[index]);
    };

    const mostraImmagineSuccessiva = () => {
        aggiornaImmagineLightbox((indiceAttuale + 1) % urlImmagini.length);
    };

    const mostraImmaginePrecedente = () => {
        aggiornaImmagineLightbox((indiceAttuale - 1 + urlImmagini.length) % urlImmagini.length);
    };

    const gestisciInputTastiera = (e) => {
        if (e.key === 'ArrowRight') mostraImmagineSuccessiva();
        if (e.key === 'ArrowLeft') mostraImmaginePrecedente();
        if (e.key === 'Escape') chiudiLightbox();
    };

    const apriLightbox = (index) => {
        lightbox.classList.add('attivo');
        document.body.classList.add('menu-aperto');
        aggiornaImmagineLightbox(index);
        document.addEventListener('keydown', gestisciInputTastiera);
    };

    const chiudiLightbox = () => {
        lightbox.classList.remove('attivo');
        document.body.classList.remove('menu-aperto');
        document.removeEventListener('keydown', gestisciInputTastiera);
    };

    elementiGalleria.forEach((elemento, index) => {
        elemento.addEventListener('click', (e) => {
            e.preventDefault();
            apriLightbox(index);
        });
    });

    pulsanteChiudi.addEventListener('click', chiudiLightbox);
    pulsanteProssimo.addEventListener('click', mostraImmagineSuccessiva);
    pulsantePrecedente.addEventListener('click', mostraImmaginePrecedente);
    lightbox.addEventListener('click', (e) => {
        if (e.target === lightbox) chiudiLightbox();
    });
})();
