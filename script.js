// davidetomio.it — comportamento del sito.
// I contenuti (elenco degli articoli e glossario) stanno in database.js.
//
// Indice: utilità · articoli (elenco e pagina) · scorrimento · menu ·
// cambio pagina · condivisione e lettura · note, bibliografia, citazioni ·
// "leggi un altro" · cookie · avvio

(function () {
    'use strict';

    // Se database.js non si carica (es. una virgola mancante) il resto deve funzionare
    const ARCHIVIO = typeof ARCHIVIO_ARTICOLI !== 'undefined' ? ARCHIVIO_ARTICOLI : [];
    const DEFINIZIONI = typeof GLOSSARIO !== 'undefined' ? GLOSSARIO : {};
    // Rubriche a parte rispetto agli articoli: chiave in database.js → nome
    const SEZIONI = { opinioni: 'Opinioni', letture: 'Letture' };
    // Che cos'è il singolo testo
    const TIPI = { opinioni: 'Opinione', letture: 'Lettura' };

    const schermoPiccolo = window.matchMedia('(max-width: 768px)');
    const nellaCartellaArticoli = location.pathname.includes('/articoli/');

    // I vecchi indirizzi con .html funzionano ancora, ma nella barra si mostrano senza
    if (location.pathname.endsWith('.html')) {
        history.replaceState(history.state, '',
            location.pathname.replace(/(\/)index\.html$|\.html$/, '$1') + location.search + location.hash);
    }

    let inUscita = false;            // si sta cambiando pagina
    let versoUnaNota = false;        // sospende "leggi un altro" mentre si salta a una nota
    let ultimoScroll = window.scrollY;

    const $ = (selettore) => document.querySelector(selettore);
    const $$ = (selettore) => document.querySelectorAll(selettore);
    const perId = (id) => document.getElementById(id);


    // ===== Utilità =====

    function formattaData(dataISO) {
        const opzioni = { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' };
        return new Date(dataISO).toLocaleDateString('it-IT', opzioni);
    }

    function escapaHTML(testo) {
        const entita = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
        return String(testo).replace(/[&<>"']/g, (c) => entita[c]);
    }

    // Ctrl/Cmd/Shift+clic: il browser deve poter aprire una nuova scheda o finestra
    function clicModificato(e) {
        return e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey;
    }

    const dalPiuRecente = () =>
        [...ARCHIVIO].sort((a, b) => new Date(b.dataISO) - new Date(a.dataISO));

    // Percorsi validi sia dalla radice sia dalla cartella articoli/
    const daRadice = (percorso) => (nellaCartellaArticoli ? '../' : '') + percorso;
    const linkArticolo = (slug) => daRadice(`articoli/${slug}`);


    // ===== Comparsa degli elementi ".reveal" =====

    const osservatoreComparsa = new IntersectionObserver((voci) => {
        voci.forEach((voce) => {
            if (!voce.isIntersecting) return;
            voce.target.classList.add('visible');
            osservatoreComparsa.unobserve(voce.target);
        });
    }, { threshold: 0.03 });

    function osservaComparsa(radice = document) {
        radice.querySelectorAll('.reveal:not(.visible)').forEach((el) => osservatoreComparsa.observe(el));
    }


    // ===== Articoli: card, elenco e ricerca =====

    // tipo: 'home' (card con immagine a tutto sfondo) oppure 'archivio' (riga)
    function disegnaArticoli(lista, contenitore, tipo) {
        const card = tipo === 'home';

        contenitore.innerHTML = lista.length === 0
            ? '<p style="grid-column: 1/-1; text-align: center; padding: 40px; color: #888;">Nessun articolo trovato.</p>'
            : lista.map((art) => `
                <div class="${card ? 'card-container' : 'post-item-wrapper'} reveal">
                    <article class="${card ? 'post-card' : 'post-item'}">
                        <div class="post-image ${card ? 'post-image-home' : 'post-image-archive'} skeleton">
                            <img src="${daRadice('immagini/' + art.immagine)}" alt="${escapaHTML(art.titolo)}"
                                 onload="this.parentElement.classList.remove('skeleton'); this.style.opacity='1';">
                        </div>
                        <div class="${card ? 'post-content' : 'item-content'}">
                            <p class="date">${formattaData(art.dataISO)}${card ? '' : `<span class="tipo">${TIPI[art.sezione] || 'Articolo'}</span>`}</p>
                            <h3>${escapaHTML(art.titolo)}</h3>
                            <p class="preview">${escapaHTML(art.anteprima)}</p>
                            <div class="tags-container">${art.tags.map((tag) => `<span class="tag">${escapaHTML(tag)}</span>`).join('')}</div>
                            <a href="${linkArticolo(art.slug)}" class="read-more"></a>
                        </div>
                    </article>
                </div>`).join('');

        osservaComparsa(contenitore);
    }

    function intestazioneArchivio(tag, sezione) {
        const titolo = $('.archive h2');
        if (!titolo) return;
        titolo.innerHTML = tag
            ? `Articoli su: <span style="color: #af9168;">${escapaHTML(tag)}</span> <a href="articoli" style="font-size: 0.8rem; margin-left: 15px; text-decoration: underline; color: #888; font-weight: normal; cursor: pointer;">Mostra tutti</a>`
            : SEZIONI[sezione] || 'Archivio Articoli';
    }

    // Più schede nello stesso posto, da sfogliare col dito, coi puntini o con le frecce. Restituisce
    // la funzione che passa alla successiva, se nessuno la sta guardando da vicino
    function preparaSchedeScorrevoli(blocco) {
        const pista = blocco.querySelector('.scorri-pista');
        const puntini = [...blocco.querySelectorAll('.puntini button')];
        if (puntini.length < 2) return () => {};

        const quale = () => Math.round(pista.scrollLeft / pista.clientWidth);
        const vai = (i) => pista.scrollTo({ left: i * pista.clientWidth, behavior: 'smooth' });
        let ultimoMovimento = 0;
        let sopra = false;

        pista.addEventListener('scroll', () => {
            ultimoMovimento = Date.now();
            puntini.forEach((p, i) => p.classList.toggle('attivo', i === quale()));
        }, { passive: true });
        puntini.forEach((p, i) => p.addEventListener('click', () => vai(i)));
        // Dall'ultima scheda si ricomincia dalla prima, e viceversa
        blocco.querySelectorAll('.freccia').forEach((freccia) => freccia.addEventListener('click', () =>
            vai((quale() + Number(freccia.dataset.passo) + puntini.length) % puntini.length)));

        blocco.addEventListener('pointerenter', () => { sopra = true; });
        blocco.addEventListener('pointerleave', () => { sopra = false; ultimoMovimento = Date.now(); });
        return () => {
            // Dopo uno scorrimento a mano si lascia il tempo di leggere
            if (sopra || blocco.querySelector(':focus-visible') || Date.now() - ultimoMovimento < 3000) return;
            vai((quale() + 1) % puntini.length);
        };
    }

    // Le colonne scorrono a cascata: centrale, sinistra, destra, una ogni secondo e mezzo
    function avviaCascata(avanti) {
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const ordine = [1, 0, 2];
        let turno = 0;
        setInterval(() => {
            if (!document.hidden) avanti[ordine[turno++ % ordine.length]]();
        }, 1500);
    }

    // Home: l'ultimo articolo in grande; sotto, tre colonne (gli articoli precedenti,
    // le ultime opinioni, le ultime letture)
    function preparaHome() {
        const evidenza = $('.in-evidenza');
        if (!evidenza) return;

        const [ultimo, ...precedenti] = dalPiuRecente().filter((a) => !a.sezione);
        if (ultimo) evidenza.innerHTML = `
            <a class="evidenza-immagine" href="${linkArticolo(ultimo.slug)}" tabindex="-1" aria-hidden="true">
                <img src="${daRadice('immagini/' + ultimo.immagine)}" alt="">
            </a>
            <div class="evidenza-testo">
                <p class="date">${formattaData(ultimo.dataISO)}</p>
                <h2><a href="${linkArticolo(ultimo.slug)}">${escapaHTML(ultimo.titolo)}</a></h2>
                <p>${escapaHTML(ultimo.anteprima)}</p>
                <a class="btn-view-all" href="${linkArticolo(ultimo.slug)}">Leggi <i class="fa-solid fa-chevron-right"></i></a>
            </div>`;

        const colonne = [
            { chiave: '', nome: 'Articoli', testi: precedenti.slice(0, 3) },
            ...Object.entries(SEZIONI).map(([chiave, nome]) =>
                ({ chiave, nome, testi: dalPiuRecente().filter((a) => a.sezione === chiave).slice(0, 3) })),
        ];
        const tris = $('.tris');
        tris.innerHTML = colonne.map(({ chiave, nome, testi }) => {
            const elenco = daRadice('articoli') + (chiave ? `?sezione=${chiave}` : '');
            const titolo = testi.length
                ? `<a href="${elenco}">${nome}</a>`
                : nome;
            const puntini = testi.length > 1 ? `
                <div class="puntini">${testi.map((a, i) =>
                    `<button type="button" class="${i ? '' : 'attivo'}" aria-label="${escapaHTML(a.titolo)}"></button>`).join('')}
                </div>
                <button type="button" class="freccia indietro" data-passo="-1" aria-label="Precedente"><i class="fa-solid fa-chevron-left"></i></button>
                <button type="button" class="freccia avanti" data-passo="1" aria-label="Successivo"><i class="fa-solid fa-chevron-right"></i></button>` : '';
            return `
                <section class="tris-colonna reveal">
                    <h2>${titolo}</h2>
                    ${testi.length
                        ? `<div class="scorri${puntini ? ' piu' : ''}"><div class="scorri-pista"></div>${puntini}</div>`
                        : '<div class="scheda-vuota">In arrivo</div>'}
                </section>`;
        }).join('');

        avviaCascata(colonne.map(({ testi }, i) => {
            const colonna = tris.children[i];
            const pista = colonna.querySelector('.scorri-pista');
            if (!pista) return () => {};
            disegnaArticoli(testi, pista, 'home');
            // Compare la colonna intera: le schede fuori vista non devono sfumare mentre scorrono
            pista.querySelectorAll('.reveal').forEach((el) => el.classList.remove('reveal'));
            return preparaSchedeScorrevoli(colonna.querySelector('.scorri'));
        }));
    }

    // In fondo a un articolo: i tre con più argomenti in comune (a parità, i più recenti)
    function preparaCorrelati() {
        const contenitore = perId('related-posts-container');
        const attuale = ARCHIVIO.find((a) => a.slug === $('.full-article')?.dataset.slug);
        if (!contenitore || !attuale) return;

        const inComune = (art) => art.tags.filter((tag) => attuale.tags.includes(tag)).length;
        const scelti = dalPiuRecente()
            .filter((art) => art !== attuale)
            .sort((a, b) => inComune(b) - inComune(a))
            .slice(0, 3);
        disegnaArticoli(scelti, contenitore, 'home');
    }

    function preparaElenchi() {
        if (!ARCHIVIO.length) return;

        preparaHome();

        const elenco = $('.posts-list');
        if (!elenco) return;

        const parametri = new URLSearchParams(location.search);
        const tag = parametri.get('tag');
        const sezione = !tag && SEZIONI[parametri.get('sezione')] ? parametri.get('sezione') : null;
        const articoli = dalPiuRecente().filter((a) => !sezione || a.sezione === sezione);
        if (sezione) {
            $('.breadcrumbs .current').textContent = SEZIONI[sezione];
            document.title = `${SEZIONI[sezione]} - Davide Tomio`;
        }
        const iniziali = tag
            ? articoli.filter((a) => a.tags.some((t) => t.toLowerCase() === tag.toLowerCase()))
            : articoli;
        intestazioneArchivio(tag, sezione);
        disegnaArticoli(iniziali, elenco, 'archivio');

        perId('search-input')?.addEventListener('input', (e) => {
            const cercato = e.target.value.toLowerCase().trim();
            const contiene = (testo) => testo.toLowerCase().includes(cercato);
            intestazioneArchivio(null, sezione);
            disegnaArticoli(
                articoli.filter((a) => contiene(a.titolo) || contiene(a.anteprima) || a.tags.some(contiene)),
                elenco, 'archivio');
        });
    }


    // ===== Pagina articolo =====

    // I dati (titolo, data, immagine, argomenti) vengono da database.js:
    // la pagina dice quale articolo è con data-slug="…".
    function preparaArticolo() {
        const articolo = $('.full-article');
        if (!articolo) return;

        const dati = ARCHIVIO.find((a) => a.slug === articolo.dataset.slug);
        if (!dati) {
            console.error('Articolo non trovato in database.js:', articolo.dataset.slug);
            return;
        }

        perId('main-title').textContent = dati.titolo;
        perId('breadcrumb-current').textContent = dati.titolo;
        perId('main-subtitle').textContent = dati.anteprima;
        perId('main-date').textContent = formattaData(dati.dataISO);
        document.title = `${dati.titolo} - Davide Tomio`;

        const immagine = perId('main-image');
        immagine.src = daRadice('immagini/' + dati.immagine);
        immagine.alt = dati.titolo;

        const argomenti = perId('article-tags');
        argomenti.innerHTML = dati.tags.map((tag) =>
            `<a class="clickable-tag" href="${daRadice('articoli')}?tag=${encodeURIComponent(tag.toLowerCase())}">${escapaHTML(tag)}</a>`
        ).join('');

        const testo = $('.article-body');

        // Su telefono la data va in fondo al testo
        if (schermoPiccolo.matches) {
            const data = perId('main-date');
            testo.after(data);
            data.classList.add('date-bottom');
        }

        const parole = testo.textContent.trim().split(/\s+/).filter(Boolean).length;
        if (parole > 0) {
            perId('reading-time').textContent = `Tempo di lettura stimato: ${Math.ceil(parole / 200)} min.`;
        }
    }


    // ===== Scorrimento: testata, barra di avanzamento, pulsanti =====

    function mostraComandi(visibili) {
        document.body.classList.toggle('comandi-nascosti', !visibili);
    }

    function aggiornaTestata(y) {
        const testata = $('.main-header');
        const logo = $('.main-header h1');
        const comandi = $('.header-controls');
        // Da 120px a 70px nei primi 50px di scroll; il nome si rimpicciolisce nei primi 80px
        const altezza = y < 10 ? 120 : Math.max(70, 120 - y);

        if (testata) {
            testata.style.height = `${altezza}px`;
            testata.classList.toggle('shrink', y > 10);
        }
        if (comandi) comandi.style.height = `${altezza}px`;
        if (logo) logo.style.fontSize = `${Math.max(1.8, 2.5 - (y * 0.7) / 80)}rem`;
    }

    // Su schermi grandi il titolo dell'articolo compare nella testata
    function aggiornaTitoloInTestata() {
        const titolo = perId('main-title');
        const contenitore = perId('header-sticky-title');
        const testo = $('.sticky-title-text');
        if (schermoPiccolo.matches || !titolo || !contenitore || !testo) return;

        if (testo.textContent !== titolo.textContent) testo.textContent = titolo.textContent;
        contenitore.classList.toggle('visible', titolo.getBoundingClientRect().top < 20);
    }

    function aggiornaBarra() {
        const barra = perId('myBar');
        if (!barra) return;
        const pagina = document.documentElement;
        barra.style.width = `${(pagina.scrollTop / (pagina.scrollHeight - pagina.clientHeight)) * 100}%`;
    }

    function alloScorrere() {
        if (inUscita) return;
        const y = window.scrollY;

        aggiornaTestata(y);
        aggiornaTitoloInTestata();
        aggiornaBarra();
        perId('backToTop')?.classList.toggle('visible', y > 400);

        // Su telefono i pulsanti si nascondono scendendo e tornano salendo
        if (schermoPiccolo.matches) {
            if (y <= 10 || y < ultimoScroll) {
                mostraComandi(true);
            } else if (y > ultimoScroll && y > 150) {
                mostraComandi(false);
                impostaCondivisione(false);
            }
        }
        ultimoScroll = y;
    }

    function preparaScorrimento() {
        window.addEventListener('scroll', alloScorrere, { passive: true });

        const tornaSu = () => window.scrollTo({ top: 0, behavior: 'smooth' });
        perId('backToTop')?.addEventListener('click', tornaSu);
        perId('header-sticky-title')?.addEventListener('click', tornaSu);

        // Su telefono, un tocco su un punto vuoto nasconde o mostra i pulsanti
        document.addEventListener('click', (e) => {
            if (!schermoPiccolo.matches) return;
            if (e.target.closest('#readingFloat, #shareMain, .share-options, .trigger, button, a')) return;

            const eranoNascosti = document.body.classList.contains('comandi-nascosti');
            mostraComandi(eranoNascosti);
            perId('backToTop')?.classList.toggle('visible', eranoNascosti && window.scrollY > 400);
        });
    }


    // ===== Menu laterale =====

    function impostaMenu(aperto) {
        perId('side-menu')?.classList.toggle('active', aperto);
        perId('hamburger')?.classList.toggle('open', aperto);
        document.body.classList.toggle('menu-aperto', aperto);
        const icona = $('.trigger i');
        if (icona) icona.className = aperto ? 'fa-solid fa-xmark' : 'fa-solid fa-bars-staggered';
    }

    function preparaMenu() {
        const menu = perId('side-menu');
        if (!menu) return;

        const pagina = location.pathname.split('/').pop();   // nella home è vuoto
        // Le rubriche entrano nel menu, prima di "Chi sono", quando hanno qualcosa dentro
        Object.entries(SEZIONI).forEach(([chiave, nome]) => {
            if (!ARCHIVIO.some((a) => a.sezione === chiave)) return;
            const voce = document.createElement('a');
            voce.href = `${daRadice('articoli')}?sezione=${chiave}`;
            voce.textContent = nome;
            menu.insertBefore(voce, menu.querySelector('a[href$="chi-sono"]'));
        });

        const sezione = new URLSearchParams(location.search).get('sezione');
        const qui = SEZIONI[sezione] ? `${pagina}?sezione=${sezione}` : pagina;
        menu.querySelectorAll('a').forEach((link) => {
            if (link.getAttribute('href').replace(/^\.\.?\//, '') === qui) link.classList.add('active');
        });

        const apriChiudi = (e) => {
            e.preventDefault();
            e.stopImmediatePropagation();
            impostaMenu(!menu.classList.contains('active'));
        };
        const pulsanti = [perId('hamburger'), $('.trigger')].filter(Boolean);
        pulsanti.forEach((pulsante) => pulsante.addEventListener('click', apriChiudi));

        // Un clic fuori dal menu lo chiude
        document.addEventListener('click', (e) => {
            if (menu.classList.contains('active') && !menu.contains(e.target)) impostaMenu(false);
        });
    }


    // ===== Cambio pagina con dissolvenza =====

    function esciVerso(destinazione) {
        inUscita = true;
        impostaMenu(false);

        // La testata torna alla sua altezza piena
        const testata = $('.main-header');
        const logo = $('.main-header h1');
        if (testata) {
            testata.style.height = '';
            testata.classList.remove('shrink');
        }
        if (logo) logo.style.fontSize = '';

        $$('#shareMain, #readingFloat, #backToTop, .trigger')
            .forEach((el) => el.classList.add('exit-active-float'));
        $$('.container, .full-article, .related-title, #related-posts-container')
            .forEach((el) => el.classList.add('exit-active'));

        perId('header-sticky-title')?.classList.remove('visible');
        perId('cookie-banner')?.classList.remove('show');
        perId('next-article-smart')?.classList.remove('show');
        document.body.classList.remove('reading-dark-mode');

        setTimeout(() => { location.href = destinazione; }, 500);
    }

    function preparaCambioPagina() {
        document.addEventListener('click', (e) => {
            if (e.target.closest('.trigger, #hamburger, #shareMain, .share-options')) return;

            // I tag nelle card non sono link, ma portano all'archivio filtrato
            if (e.target.classList.contains('tag')) {
                e.preventDefault();
                esciVerso(`${daRadice('articoli')}?tag=${encodeURIComponent(e.target.innerText.trim())}`);
                return;
            }

            // Solo link interni che si aprono nella stessa scheda
            const link = e.target.closest('a');
            const href = link?.getAttribute('href');
            if (!href || href.startsWith('#') || link.target === '_blank' ||
                link.origin !== location.origin || clicModificato(e)) return;

            e.preventDefault();
            esciVerso(href);
        });

        // Tornando indietro, il browser può ripristinare la pagina dalla cache così com'era
        // quando l'abbiamo lasciata, cioè a dissolvenza conclusa: la riportiamo visibile.
        window.addEventListener('pageshow', (e) => {
            if (!e.persisted) return;
            inUscita = false;
            $$('.exit-active, .exit-active-float')
                .forEach((el) => el.classList.remove('exit-active', 'exit-active-float'));
            aggiornaIconaLettura();
            if (!localStorage.getItem('cookieConsenso')) perId('cookie-banner')?.classList.add('show');
            window.dispatchEvent(new Event('scroll'));
        });
    }


    // ===== Modalità lettura =====

    function aggiornaIconaLettura() {
        const pulsante = perId('readingFloat');
        if (!pulsante) return;
        const scura = document.body.classList.contains('reading-dark-mode');
        pulsante.innerHTML = `<i class="fa-solid ${scura ? 'fa-newspaper' : 'fa-eye'}"></i>`;
    }

    function preparaModalitaLettura() {
        perId('readingFloat')?.addEventListener('click', (e) => {
            e.stopPropagation();
            document.body.classList.toggle('reading-dark-mode');
            aggiornaIconaLettura();
        });
    }


    // ===== Condivisione =====

    function impostaCondivisione(aperta) {
        const pulsante = perId('shareMain');
        const opzioni = perId('shareOptions');
        if (!pulsante || !opzioni) return;
        pulsante.classList.toggle('active', aperta);
        opzioni.classList.toggle('active', aperta);
        const icona = pulsante.querySelector('i');
        if (icona) icona.className = aperta ? 'fa-solid fa-xmark' : 'fa-solid fa-share-nodes';
    }

    function copiaNegliAppunti(testo) {
        const conAreaDiTesto = () => {
            const area = document.createElement('textarea');
            area.value = testo;
            area.style.position = 'fixed';
            document.body.appendChild(area);
            area.select();
            const riuscita = document.execCommand('copy');
            area.remove();
            return riuscita ? Promise.resolve() : Promise.reject(new Error('Copia non riuscita'));
        };
        return navigator.clipboard && window.isSecureContext
            ? navigator.clipboard.writeText(testo).catch(conAreaDiTesto)
            : conAreaDiTesto();
    }

    function avvisa(messaggio, durata) {
        const avviso = perId('copy-notification');
        if (!avviso) return;
        avviso.textContent = messaggio;
        avviso.classList.add('show');
        setTimeout(() => avviso.classList.remove('show'), durata);
    }

    function preparaCondivisione() {
        const pulsante = perId('shareMain');
        const opzioni = perId('shareOptions');
        if (!pulsante || !opzioni) return;

        pulsante.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            impostaCondivisione(!opzioni.classList.contains('active'));
        });
        document.addEventListener('click', (e) => {
            if (!pulsante.contains(e.target) && !opzioni.contains(e.target)) impostaCondivisione(false);
        });

        const indirizzo = encodeURIComponent(location.href);
        const titolo = encodeURIComponent(document.title);
        const destinazioni = {
            shareWA: `https://api.whatsapp.com/send?text=${encodeURIComponent(`${document.title} ${location.href}`)}`,
            shareTG: `https://t.me/share/url?url=${indirizzo}&text=${titolo}`,
            shareFB: `https://www.facebook.com/sharer/sharer.php?u=${indirizzo}`,
            shareX: `https://twitter.com/intent/tweet?url=${indirizzo}&text=${titolo}`,
        };
        Object.entries(destinazioni).forEach(([id, url]) => {
            const link = perId(id);
            if (!link) return;
            link.href = url;
            link.target = '_blank';
            link.addEventListener('click', () => setTimeout(() => impostaCondivisione(false), 500));
        });

        perId('copyLink')?.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            copiaNegliAppunti(location.href).then(() => {
                avvisa('Link copiato negli appunti! 🔗', 2000);
                impostaCondivisione(false);
            }).catch((errore) => console.error(errore));
        });

        // Instagram non accetta link da condividere: lo copiamo e apriamo l'app
        perId('shareIG')?.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            copiaNegliAppunti(location.href).then(() => {
                avvisa('Link copiato! Incollalo nelle tue Storie 📸', 2500);
                setTimeout(() => impostaCondivisione(false), 1200); // tempo per leggere l'avviso
                setTimeout(() => window.open('https://www.instagram.com/', '_blank'), 1700);
            }).catch((errore) => console.error(errore));
        });
    }


    // ===== Note =====

    function rimuoviNota() {
        $('.nota-tooltip')?.remove();
    }

    function mostraNota(richiamo) {
        rimuoviNota();
        const ancora = richiamo.getAttribute('href');
        const nota = $(ancora);
        if (!nota) return;

        const fumetto = document.createElement('div');
        fumetto.className = 'nota-tooltip';
        fumetto.innerText = nota.innerText.replace('↩', '');
        document.body.appendChild(fumetto);

        const posizione = richiamo.getBoundingClientRect();
        fumetto.style.top = `${posizione.top + window.scrollY - (fumetto.offsetHeight + 15)}px`;
        fumetto.style.left = `${Math.max(10, Math.min(window.innerWidth - 290, posizione.left))}px`;

        // Toccare il fumetto porta alla nota
        fumetto.style.cursor = 'pointer';
        fumetto.addEventListener('click', () => {
            location.hash = ancora;
            rimuoviNota();
        });

        // Toccare altrove lo chiude
        setTimeout(() => {
            const chiudiFuori = (e) => {
                if (fumetto.contains(e.target) || e.target === richiamo) return;
                rimuoviNota();
                window.removeEventListener('click', chiudiFuori);
            };
            window.addEventListener('click', chiudiFuori);
        }, 100);
    }

    function preparaNote() {
        const tocco = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
        const conMouse = !('ontouchstart' in window);

        $$('.nota-link a').forEach((richiamo) => {
            richiamo.addEventListener('click', (e) => {
                versoUnaNota = true;
                setTimeout(() => { versoUnaNota = false; }, 2000);
                // Al primo tocco si legge la nota nel fumetto, al secondo si va in fondo
                if (tocco && !$('.nota-tooltip')) {
                    e.preventDefault();
                    mostraNota(richiamo);
                }
            });
            if (conMouse) {
                richiamo.addEventListener('mouseenter', () => mostraNota(richiamo));
                richiamo.addEventListener('mouseleave', rimuoviNota);
            }
        });
    }


    // ===== Bibliografia =====

    function preparaBibliografia() {
        const pulsante = perId('biblioToggle');
        const contenuto = perId('biblioContent');
        if (!pulsante || !contenuto) return;

        pulsante.addEventListener('click', () => {
            pulsante.classList.toggle('active');
            if (!contenuto.classList.contains('show')) {
                contenuto.classList.add('show');
                contenuto.style.maxHeight = `${contenuto.scrollHeight}px`;
                return;
            }
            // Per chiudere con un'animazione si parte dall'altezza attuale
            contenuto.style.maxHeight = `${contenuto.scrollHeight}px`;
            setTimeout(() => {
                contenuto.style.maxHeight = '0px';
                contenuto.classList.remove('show');
            }, 10);
        });
    }


    // ===== Citazioni e glossario (pagine articolo) =====

    const ETICHETTA_CITAZIONE = '<i class="fa-solid fa-copy"></i> Copia citazione';

    function preparaCitazione() {
        if (!$('.full-article')) return;

        const pulsante = document.createElement('button');
        pulsante.id = 'quote-sharer';
        pulsante.innerHTML = `<span class="sharer-text">${ETICHETTA_CITAZIONE}</span>`;
        document.body.appendChild(pulsante);
        const etichetta = pulsante.firstElementChild;

        const nascondi = () => {
            pulsante.classList.remove('visible');
            setTimeout(() => {
                if (!pulsante.classList.contains('visible')) pulsante.style.display = 'none';
            }, 300);
        };

        const alTermineDellaSelezione = () => {
            const selezione = window.getSelection();
            if (selezione.toString().trim().length <= 10) return nascondi();

            const area = selezione.getRangeAt(0).getBoundingClientRect();
            pulsante.style.display = 'flex';
            setTimeout(() => {
                pulsante.style.left = `${area.left + area.width / 2 - pulsante.offsetWidth / 2}px`;
                pulsante.style.top = `${window.scrollY + area.top - 60}px`;
                pulsante.classList.add('visible');
            }, 10);
        };
        document.addEventListener('mouseup', alTermineDellaSelezione);
        document.addEventListener('touchend', alTermineDellaSelezione);

        // mousedown e non click: così la selezione del testo non va persa
        pulsante.addEventListener('mousedown', (e) => {
            e.preventDefault();
            pulsante.style.width = `${pulsante.offsetWidth}px`; // evita il saltino al cambio di testo

            const testo = window.getSelection().toString().trim();
            const titolo = perId('main-title').textContent.trim();

            copiaNegliAppunti(`"${testo}" — Davide Tomio, "${titolo}"`).then(() => {
                etichetta.style.opacity = '0';
                setTimeout(() => {
                    pulsante.classList.add('success');
                    etichetta.innerHTML = '<i class="fa-solid fa-check"></i> Copiato!';
                    etichetta.style.opacity = '1';
                    setTimeout(() => {
                        pulsante.classList.remove('visible');
                        setTimeout(() => {
                            pulsante.style.display = 'none';
                            pulsante.classList.remove('success');
                            pulsante.style.width = '';
                            etichetta.innerHTML = ETICHETTA_CITAZIONE;
                        }, 300);
                    }, 1000);
                }, 200);
            }).catch((errore) => console.error(errore));
        });
    }

    function preparaGlossario() {
        if (!$('.full-article')) return;

        const fumetto = document.createElement('div');
        fumetto.id = 'glossary-tooltip';
        document.body.appendChild(fumetto);

        $$('.term').forEach((parola) => {
            parola.addEventListener('mouseenter', () => {
                const termine = parola.dataset.term.toLowerCase();
                const definizione = DEFINIZIONI[termine];
                if (!definizione) return;

                fumetto.innerHTML = `<strong>${termine}</strong>${definizione}`;
                fumetto.style.display = 'block';
                const posizione = parola.getBoundingClientRect();
                fumetto.style.left = `${posizione.left + posizione.width / 2 - fumetto.offsetWidth / 2}px`;
                fumetto.style.top = `${window.scrollY + posizione.top - fumetto.offsetHeight - 15}px`;
                setTimeout(() => { fumetto.style.opacity = '1'; }, 10);
            });
            parola.addEventListener('mouseleave', () => {
                fumetto.style.opacity = '0';
                setTimeout(() => { fumetto.style.display = 'none'; }, 300);
            });
        });
    }


    // ===== "Leggi un altro" =====

    function preparaProssimoArticolo() {
        const box = perId('next-article-smart');
        const articolo = $('.full-article');
        if (!box || !articolo) return;

        // Il precedente in ordine di data; dopo il più vecchio si ricomincia dal più recente
        const articoli = dalPiuRecente();
        const attuale = articoli.findIndex((a) => a.slug === articolo.dataset.slug);
        const prossimo = articoli[attuale + 1] || articoli[0];
        if (!prossimo) return;
        const destinazione = linkArticolo(prossimo.slug);

        perId('next-article-title').textContent = prossimo.titolo;
        perId('next-article-excerpt').textContent = prossimo.anteprima;
        perId('next-article-link').href = destinazione;

        box.addEventListener('click', (e) => {
            if (!e.target.closest('#close-next, a')) location.href = destinazione; // X e link fanno da sé
        });
        perId('close-next')?.addEventListener('click', (e) => {
            e.stopPropagation();
            box.classList.remove('show');
        });

        // Compare quando si arriva in fondo al testo
        const fine = perId('end-of-content-marker');
        if (fine) {
            new IntersectionObserver((voci) => {
                voci.forEach((voce) => {
                    if (versoUnaNota) box.classList.remove('show');
                    else if (voce.isIntersecting) box.classList.toggle('show', !inUscita);
                    else if (voce.boundingClientRect.top > 0) box.classList.remove('show'); // si è risaliti
                });
            }, { rootMargin: '0px 0px 50px 0px' }).observe(fine);
        }

        // Trascinandolo verso destra si chiude
        let inizio = 0;
        box.addEventListener('touchstart', (e) => { inizio = e.changedTouches[0].screenX; }, { passive: true });
        box.addEventListener('touchmove', (e) => {
            const spostamento = e.changedTouches[0].screenX - inizio;
            if (spostamento > 0) box.style.opacity = 1 - spostamento / 400;
        }, { passive: true });
        box.addEventListener('touchend', (e) => {
            if (e.changedTouches[0].screenX - inizio > 100) box.classList.remove('show');
            box.style.opacity = '';
        });
    }


    // ===== Banner cookie =====

    function preparaCookie() {
        const banner = perId('cookie-banner');
        const accetta = perId('accept-cookies');
        if (!banner || !accetta) return;

        if (localStorage.getItem('cookieConsenso')) {
            banner.style.display = 'none';
            return;
        }
        setTimeout(() => banner.classList.add('show'), 100); // il ritardo fa partire l'animazione

        accetta.addEventListener('click', () => {
            localStorage.setItem('cookieConsenso', 'accettato');
            banner.classList.remove('show');
            setTimeout(() => { banner.style.display = 'none'; }, 500);
        });
    }


    // ===== Avvio =====

    document.addEventListener('DOMContentLoaded', () => {
        document.body.classList.add('loaded');
        setTimeout(() => {
            $$('.container, .full-article, #shareMain, #readingFloat')
                .forEach((el) => el.classList.add('fade-in-visible'));
        }, 50);

        preparaArticolo();           // per primo: imposta il titolo usato dalla condivisione
        preparaElenchi();
        preparaCorrelati();
        preparaMenu();
        preparaCambioPagina();
        preparaScorrimento();
        preparaModalitaLettura();
        preparaCondivisione();
        preparaNote();
        preparaBibliografia();
        preparaCitazione();
        preparaGlossario();
        preparaProssimoArticolo();
        osservaComparsa();

        // Tutto è partito: le animazioni di ingresso possono restare attive (vedi <head>)
        window.sitoAvviato = true;
        preparaCookie();
    });
})();


// I link verso altri siti e i PDF si aprono in una nuova scheda. Si decide al clic,
// così vale anche per quelli aggiunti dopo il caricamento (note, glossario)
document.addEventListener('click', (e) => {
    const link = e.target.closest?.('a[href]');
    if (!link || !/^https?:$/.test(link.protocol)) return;
    if (link.hostname === location.hostname && !/\.pdf$/i.test(link.pathname)) return;
    link.target = '_blank';
    link.rel = 'noopener';
}, true);
