// Transizione pagina
(function() {
  const overlay = document.createElement('div');
  overlay.id = 'page-transition-overlay';
  overlay.style.cssText = `
    position: fixed; inset: 0; background: #000; z-index: 10000;
    opacity: 0; pointer-events: none; transition: opacity 0.4s ease;
  `;
  document.body.appendChild(overlay);

  document.querySelectorAll('a[href$=".html"]:not([data-lang]), a[href="/"], a[href="/en/"]').forEach(link => {
    link.addEventListener('click', async (e) => {
      e.preventDefault();
      overlay.style.pointerEvents = 'all';
      overlay.style.opacity = '1';
      await new Promise(r => setTimeout(r, 400));
      window.location.href = link.href;
    });
  });
})();


// === CONSOLE SEGRETA PER EASTER EGG ===
(function() {
  console.log("🎮 Console di Viva l'Italia inizializzata. Premi '\\' o '~' per aprirla.");
  
  // Crea il pannello con flexbox per gestione overflow
  const consolePanel = document.createElement('div');
  consolePanel.id = 'dev-console';
  consolePanel.style.cssText = `
    position: fixed !important;
    bottom: 0 !important;
    left: 0 !important;
    right: 0 !important;
    height: auto !important;
    max-height: 40vh !important;
    min-height: 150px !important;
    background: rgba(0,0,0,0.98) !important;
    color: #c8a45c !important;
    font-family: 'Courier New', monospace !important;
    font-size: 14px !important;
    padding: 10px !important;
    display: none !important;
    z-index: 99999 !important; /* Massima priorità */
    border-top: 3px solid var(--accent) !important;
    box-shadow: 0 -5px 20px rgba(0,0,0,0.8) !important;
    will-change: transform !important;
    backdrop-filter: blur(5px) !important;
    flex-direction: column !important;
  `;
  
  consolePanel.innerHTML = `
    <div class="console-header" style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;padding-bottom:5px;border-bottom:1px solid #333;">
      <span style="font-weight:bold;color:var(--accent);">CONSOLE </span>
      <button id="console-close" style="background:none;border:none;color:#c8a45c;font-size:18px;cursor:pointer;padding:0 5px;">×</button>
    </div>
    <div class="console-output" style="flex:1;overflow-y:auto;margin-bottom:10px;padding:5px;background:#0a0a0a;min-height:80px;max-height:25vh;"></div>
    <input type="text" class="console-input" style="width:100%;background:#111;border:1px solid #333;color:var(--accent);padding:8px;font-family:inherit;" placeholder="> Digita comando e premi INVIO...">
  `;
  document.body.appendChild(consolePanel);

  const consoleOutput = consolePanel.querySelector('.console-output');
  const consoleInput = consolePanel.querySelector('.console-input');

  // Lista comandi
  const commands = {
    godmode: () => { 
      document.body.style.filter = 'brightness(1.8) saturate(1.5) contrast(1.2)';
      return 'GODMODE ACTIVATED - Schermo saturetato e brillante';
    },
    version: () => 'VIVA L\'ITALIA v0.7.3-alpha Build 20251023',
    help: () => 'Comandi disponibili: godmode, version, help, clear, reset',
    clear: () => {
      consoleOutput.innerHTML = '';
      return 'Console pulita';
    },
    reset: () => {
      document.body.style.filter = 'none';
      return 'Effetti resettati';
    }
  };

  // Listener per APRIRE/CHIUDERE la console
  // e.code === 'Backquote' = tasto sotto ESC (posizione fisica);
  // '~' per layout ANSI (USA), '\' per layout ISO (Europa)
  window.addEventListener('keydown', (e) => {
    const tastoConsole = e.code === 'Backquote' || e.key === '~' || e.key === '\\';
    // Durante la partita lo stesso tasto apre la console del minigioco, non questa
    if (['gioco', 'console'].includes(document.getElementById('minigioco')?.dataset.stato)) return;
    // Non intercettare il tasto se si sta scrivendo in un altro campo di testo
    const inAltroCampo = e.target !== consoleInput && e.target.matches && e.target.matches('input, textarea, [contenteditable]');

    // Apri/chiudi la console
    if (tastoConsole && !inAltroCampo) {
      e.preventDefault();
      const isVisible = consolePanel.style.display === 'block';
      consolePanel.style.display = isVisible ? 'none' : 'block';
      
      if (!isVisible) {
        consoleInput.focus();
        consoleOutput.innerHTML += '<div style="color:#888">Console aperta. Scrivi "help" per i comandi.</div>';
        consoleOutput.scrollTop = consoleOutput.scrollHeight;
      }
    }
    
    // Chiudi anche con ESC
    if (e.key === 'Escape' && consolePanel.style.display === 'block') {
      consolePanel.style.display = 'none';
    }
  });

  // Listener per ESEGUIRE comando
  consoleInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      const cmd = consoleInput.value.trim().toLowerCase();
      
      // Mostra comando inserito
      consoleOutput.innerHTML += `<div style="color:#aaa">> ${consoleInput.value}</div>`;
      
      // Esegui e mostra output
      const output = commands[cmd] || (() => `Comando non trovato: "${cmd}". Scrivi "help".`);
      const result = typeof output === 'string' ? output : output();
      consoleOutput.innerHTML += `<div style="color:var(--accent)">${result}</div>`;
      
      // Scrolla in basso e pulisci input
      consoleOutput.scrollTop = consoleOutput.scrollHeight;
      consoleInput.value = '';
    }
  });
})();


// --- BLOCCO MENU HAMBURGER ---
(function () {
    const btn = document.querySelector('.icona-menu-hamburger');
    const menu = document.querySelector('.contenitore-menu-desktop');

    if (!btn || !menu) return;

    btn.addEventListener('click', () => {
        const attivo = menu.classList.toggle('attivo');
        btn.classList.toggle('attivo', attivo);
        btn.setAttribute('aria-expanded', attivo ? 'true' : 'false');
        document.body.classList.toggle('menu-aperto', attivo);
    });

    menu.querySelectorAll('a').forEach(a => {
        a.addEventListener('click', () => {
            if (menu.classList.contains('attivo')) {
                menu.classList.remove('attivo');
                btn.classList.remove('attivo');
                btn.setAttribute('aria-expanded', 'false');
                document.body.classList.remove('menu-aperto');
            }
        });
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && menu.classList.contains('attivo')) {
            menu.classList.remove('attivo');
            btn.classList.remove('attivo');
            btn.setAttribute('aria-expanded', 'false');
            document.body.classList.remove('menu-aperto');
            btn.focus();
        }
    });
})();

// --- BLOCCO ANIMAZIONI ALLO SCORRIMENTO ---
(function() {
    const observer = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
            if (entry.isIntersecting) {
                entry.target.classList.add('show');
            }
        });
    });

    const hiddenElements = document.querySelectorAll('.hidden');
    hiddenElements.forEach((el) => observer.observe(el));
    
    window.activateAnimationObserver = observer;
})();

// --- BLOCCO LINK ATTIVO NELLA NAVIGAZIONE (SCROLLSPY) ---
(function () {
    const sections = document.querySelectorAll('section[id]');
    const navLinks = document.querySelectorAll('.link-navigazione a[href^="#"]');

    if (sections.length === 0 || navLinks.length === 0) return;

    const observer = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                const id = entry.target.getAttribute('id');
                const activeLink = document.querySelector(`.link-navigazione a[href="#${id}"]`);
                navLinks.forEach(link => link.classList.remove('attivo'));
                if (activeLink) {
                    activeLink.classList.add('attivo');
                }
            }
        });
    }, {
        threshold: 0.5
    });

    sections.forEach(section => observer.observe(section));
})();

// --- BLOCCO PULSANTE "TORNA SU" ---
(function () {
    const pulsanteTornaSu = document.querySelector('.pulsante-torna-su');
    if (!pulsanteTornaSu) return;

    window.addEventListener('scroll', () => {
        if (window.scrollY > 400) {
            pulsanteTornaSu.classList.add('visibile');
        } else {
            pulsanteTornaSu.classList.remove('visibile');
        }
    });
})();

// --- BLOCCO INTERNAZIONALIZZAZIONE (I18N) ---
(function() {
    let translations = {};
    const supportedLangs = ['it', 'en'];
    const defaultLang = 'it';

    // Lingua attualmente applicata alla pagina
    let linguaCorrente = defaultLang;

    // Costanti del crowdfunding (prezzi, obiettivo, milestone, link ai form),
    // caricate una sola volta da static/data/crowdfunding.json
    let configCrowdfunding = null;
    let promessaConfigCrowdfunding = null;

    const loadTranslations = async (lang) => {
        const response = await fetch(`/static/lang/${lang}.json`);
        if (!response.ok) throw new Error(`File di traduzione non trovato: ${lang}.json`);
        translations = await response.json();
    };

    const caricaConfigCrowdfunding = () => {
        if (!promessaConfigCrowdfunding) {
            promessaConfigCrowdfunding = fetch('/static/data/crowdfunding.json')
                .then(response => {
                    if (!response.ok) throw new Error(`status ${response.status}`);
                    return response.json();
                })
                .then(config => {
                    configCrowdfunding = config;
                    window.crowdfundingConfig = config;
                    return config;
                })
                .catch(error => {
                    console.warn('Impossibile caricare static/data/crowdfunding.json:', error);
                    return null;
                });
        }
        return promessaConfigCrowdfunding;
    };
    // Esposta per gli altri script (es. support.js) così da condividere una sola richiesta
    window.caricaConfigCrowdfunding = caricaConfigCrowdfunding;

    // Formattatori: due decimali per i prezzi, forma compatta per le milestone
    const formattaPrezzo = (valore, lang) => {
        const numero = valore.toFixed(2);
        return lang === 'en' ? `€${numero}` : `${numero.replace('.', ',')}€`;
    };

    const formattaImportoLivello = (valore, lang) => {
        let numero;
        if (valore >= 5000) {
            const migliaia = valore / 1000;
            numero = `${Number.isInteger(migliaia) ? migliaia : migliaia.toFixed(1)}K`;
        } else {
            numero = `${valore}`;
        }
        return lang === 'en' ? `€${numero}` : `${numero}€`;
    };

    // Durata dello sviluppo (anni e mesi trascorsi dalla data di inizio progetto)
    const formattaDurataSviluppo = (dataInizio, lang) => {
        const inizio = new Date(dataInizio);
        if (isNaN(inizio.getTime())) return null;

        const oggi = new Date();
        let mesiTotali = (oggi.getFullYear() - inizio.getFullYear()) * 12 + (oggi.getMonth() - inizio.getMonth());
        if (oggi.getDate() < inizio.getDate()) mesiTotali -= 1;
        if (mesiTotali < 0) mesiTotali = 0;

        const anni = Math.floor(mesiTotali / 12);
        const mesi = mesiTotali % 12;
        const singolare = (valore, uno, molti) => `${valore} ${valore === 1 ? uno : molti}`;
        const testoAnni = singolare(anni, lang === 'en' ? 'year' : 'anno', lang === 'en' ? 'years' : 'anni');
        const testoMesi = singolare(mesi, lang === 'en' ? 'month' : 'mese', lang === 'en' ? 'months' : 'mesi');

        if (anni === 0 && mesi === 0) return lang === 'en' ? 'less than a month' : 'meno di un mese';
        if (anni === 0) return testoMesi;
        if (mesi === 0) return testoAnni;
        return `${testoAnni} ${lang === 'en' ? 'and' : 'e'} ${testoMesi}`;
    };

    // Nome del mese e anno di una data ISO, es. "giugno 2025" / "June 2025"
    const formattaMeseAnno = (dataISO, lang) => {
        const data = new Date(dataISO);
        if (isNaN(data.getTime())) return null;

        return new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'it-IT', { month: 'long', year: 'numeric' }).format(data);
    };

    // Valori con cui sostituire i segnaposto {nome} presenti nelle traduzioni
    const costruisciSegnaposto = () => {
        const segnaposto = { year: new Date().getFullYear() };

        if (configCrowdfunding) {
            if (typeof configCrowdfunding.prezzoContributo === 'number') {
                segnaposto.prezzo_contributo = formattaPrezzo(configCrowdfunding.prezzoContributo, linguaCorrente);
            }
            if (typeof configCrowdfunding.prezzoFinale === 'number') {
                segnaposto.prezzo_finale = formattaPrezzo(configCrowdfunding.prezzoFinale, linguaCorrente);
            }
            if (typeof configCrowdfunding.obiettivoFinale === 'number') {
                segnaposto.obiettivo = formattaImportoLivello(configCrowdfunding.obiettivoFinale, linguaCorrente);
            }

            (configCrowdfunding.milestones || []).forEach(milestone => {
                if (milestone && milestone.key && typeof milestone.target === 'number') {
                    segnaposto[`${milestone.key}_importo`] = formattaImportoLivello(milestone.target, linguaCorrente);
                }
            });

            if (configCrowdfunding.dataInizioSviluppo) {
                const dataInizio = formattaMeseAnno(configCrowdfunding.dataInizioSviluppo, linguaCorrente);
                const durata = formattaDurataSviluppo(configCrowdfunding.dataInizioSviluppo, linguaCorrente);
                if (dataInizio) segnaposto.data_inizio_sviluppo = dataInizio;
                if (durata) segnaposto.durata_sviluppo = durata;
            }
        }

        return segnaposto;
    };

    const SEGNAPOSTO_REGEX = /\{(\w+)\}/g;

    // Un segnaposto è "dinamico" se dipende dalle costanti del crowdfunding
    const SEGNAPOSTO_DA_CONFIG = ['prezzo_contributo', 'prezzo_finale', 'obiettivo', 'data_inizio_sviluppo', 'durata_sviluppo'];
    const dipendeDaConfig = (nome) => SEGNAPOSTO_DA_CONFIG.includes(nome) || nome.endsWith('_importo');

    const translatePage = () => {
        const segnaposto = costruisciSegnaposto();
        let serveConfig = false;

        document.querySelectorAll('[data-i18n-key]').forEach(element => {
            const key = element.getAttribute('data-i18n-key');
            if (!translations[key]) return;

            element.innerHTML = translations[key].replace(SEGNAPOSTO_REGEX, (match, nome) => {
                if (Object.prototype.hasOwnProperty.call(segnaposto, nome)) {
                    return segnaposto[nome];
                }
                if (dipendeDaConfig(nome) && !configCrowdfunding) {
                    serveConfig = true;
                }
                return match;
            });
        });

        // Le costanti non erano ancora disponibili: le carichiamo e ritraduciamo la pagina
        if (serveConfig) {
            caricaConfigCrowdfunding().then(config => {
                if (config) translatePage();
            });
        }
    };
    window.translatePage = translatePage;
    
    const updateLangSelector = (lang) => {
        document.querySelectorAll('[data-lang]').forEach(link => {
            link.classList.remove('attivo');
            if (link.getAttribute('data-lang') === lang) {
                link.classList.add('attivo');
            }
        });
    };
    
    // Riallinea i link ai form di supporto alle costanti del crowdfunding:
    // il pulsante della sezione supporto cambia in base alla lingua, mentre i
    // pulsanti di navigazione usano il link breve (data-form-supporto).
    const aggiornaLinkFormSupporto = () => {
        if (!configCrowdfunding) return;

        const pulsanteSupporto = document.querySelector('.pulsante-cta-supporto');
        if (pulsanteSupporto) {
            const urlLingua = linguaCorrente === 'en' ? configCrowdfunding.formUrlEN : configCrowdfunding.formUrlIT;
            if (urlLingua) {
                pulsanteSupporto.href = urlLingua;
            }
        }

        if (configCrowdfunding.formUrlShort) {
            document.querySelectorAll('[data-form-supporto]').forEach(link => {
                link.href = configCrowdfunding.formUrlShort;
            });
        }
    };

    const setLanguage = async (lang) => {
        try {
            await loadTranslations(lang);
            linguaCorrente = lang;
            translatePage();
            updateLangSelector(lang);

            // Link ai form di supporto: dipendono dalla lingua e dalle costanti del crowdfunding
            const serveConfigPerLink = document.querySelector('[data-form-supporto], .pulsante-cta-supporto');
            if (serveConfigPerLink && !configCrowdfunding) {
                caricaConfigCrowdfunding().then(() => {
                    aggiornaLinkFormSupporto();
                    translatePage();
                });
            } else {
                aggiornaLinkFormSupporto();
            }

            aggiornaLinkInterni(lang);

            document.dispatchEvent(new Event('languageChanged'));
        } catch (error) {
            console.error(`Errore nell'impostare la lingua ${lang}:`, error);
        }
    };

    // Lingua in cui è scritta la pagina: le pagine in /en/ sono già in inglese (generate in fase di build)
    const linguaPagina = document.documentElement.lang === 'en' ? 'en' : 'it';

    // Indirizzo della stessa pagina nell'altra lingua, se esiste (<link rel="alternate" hreflang="..."> nel <head>)
    const indirizzoInLingua = (lang) => {
        const alternativa = document.querySelector(`link[rel="alternate"][hreflang="${lang}"]`);
        if (!alternativa) return null;
        const url = new URL(alternativa.href);
        return url.pathname + window.location.hash;
    };

    // Su una pagina solo italiana (es. un articolo) letta in inglese, i link del menu
    // puntano alle versioni inglesi delle pagine, così si resta in inglese navigando.
    const aggiornaLinkInterni = (lang) => {
        if (linguaPagina !== 'it') return;
        const mappaEn = window.PAGINE_EN || {};
        document.querySelectorAll('a[href]:not([data-lang])').forEach(link => {
            if (!link.dataset.hrefIt) {
                const href = link.getAttribute('href');
                const [percorso] = href.split('#');
                if (!Object.prototype.hasOwnProperty.call(mappaEn, percorso)) return;
                link.dataset.hrefIt = href;
            }
            const [percorso, ancora] = link.dataset.hrefIt.split('#');
            const destinazione = lang === 'en' ? mappaEn[percorso] + (ancora !== undefined ? `#${ancora}` : '') : link.dataset.hrefIt;
            link.setAttribute('href', destinazione);
        });
    };

    const initializeI18n = () => {
        // La lingua desiderata è decisa nel <head> (src/layouts/Base.astro), che porta già
        // sulla versione tradotta quando esiste. Qui resta da applicare i testi.
        let lingua = window.linguaDesiderata || linguaPagina;
        if (!supportedLangs.includes(lingua)) lingua = defaultLang;
        setLanguage(lingua);
    };

    document.querySelectorAll('[data-lang]').forEach(link => {
        link.addEventListener('click', (event) => {
            event.preventDefault();
            const nuovaLingua = link.getAttribute('data-lang');
            // Scelta esplicita del visitatore: viene ricordata per le prossime visite
            try { localStorage.setItem('userLanguage', nuovaLingua); } catch (e) { /* storage non disponibile */ }

            const indirizzo = nuovaLingua !== linguaPagina ? indirizzoInLingua(nuovaLingua) : null;
            if (indirizzo) {
                window.location.href = indirizzo;
            } else {
                setLanguage(nuovaLingua);
            }
        });
    });

    initializeI18n();
})();

// --- FIX PER L'ALTEZZA 100VH SUI BROWSER MOBILI ---
(function() {
    const setVhVariable = () => {
        let vh = window.innerHeight * 0.01;
        document.documentElement.style.setProperty('--vh', `${vh}px`);
    };

    setVhVariable();
    window.addEventListener('resize', setVhVariable);
})();

// --- BLOCCO LINK ATTIVO NELLA NAVIGAZIONE (PAGINA CORRENTE) ---
(function() {
    const paginaCorrente = window.location.pathname.split('/').pop();

    if (paginaCorrente === '' || paginaCorrente === 'index.html') {
        return;
    }

    const linkNavigazione = document.querySelectorAll('.link-navigazione a');

    linkNavigazione.forEach(link => {
        const hrefLink = link.getAttribute('href').split('/').pop();
        if (hrefLink === paginaCorrente) {
            link.classList.add('attivo');
        }
    });
})();

(function() {
    const barraNavigazione = document.querySelector('.barra-navigazione');
    if (!barraNavigazione) return;

    const sogliaScroll = 10; // Riduciamo la soglia per un effetto più rapido

    const gestisciStatoNavigazione = () => {
        // Controlliamo se la pagina è più corta della finestra
        const paginaCorta = document.body.scrollHeight <= window.innerHeight;
        
        // Applichiamo la classe 'scrolled' se l'utente ha scrollato O se la pagina è corta
        if (window.scrollY > sogliaScroll || paginaCorta) {
            barraNavigazione.classList.add('scrolled');
        } else {
            barraNavigazione.classList.remove('scrolled');
        }
    };

    // Aggiungiamo gli ascoltatori per gli eventi giusti
    window.addEventListener('scroll', gestisciStatoNavigazione);
    window.addEventListener('resize', gestisciStatoNavigazione); // Nuovo: si attiva al ridimensionamento

    // Eseguiamo la funzione una volta al caricamento per impostare lo stato iniziale
    gestisciStatoNavigazione();
})();