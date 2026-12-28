// Le schermate dell'area riservata: accesso, elenco, articolo, glossario.
(function () {
    'use strict';

    const { h, finestra, conferma, avviso } = window.Ui;
    const D = window.Deposito;
    const E = window.Editor;
    const G = window.Genera;

    const radice = document.getElementById('app');
    const URL_TOKEN = 'https://github.com/settings/personal-access-tokens/new'
        + `?name=Editor+blog&target_name=${D.CONF.proprietario}&expires_in=366&contents=write`;

    // Forma di un articolo in _contenuti/articoli/<indirizzo>.json
    const VUOTO = {
        titolo: '', sottotitolo: '', descrizione: '', data: '', sezione: '', argomenti: [],
        copertina: '', visibile: false, corpo: '', bibliografia: [],
    };
    const GLOSSARIO = '_contenuti/glossario.json';
    const TIPI = { opinioni: 'Opinione', letture: 'Lettura' };
    const CHI_SONO = '_contenuti/chi-sono.json';
    const CHI_SONO_VUOTO = { titolo: 'Chi sono', immagine: '', descrizione: '', corpo: '' };
    const percorsoArticolo = (slug) => `_contenuti/articoli/${slug}.json`;
    const json = (dati) => `${JSON.stringify(dati, null, 2)}\n`;
    const lista = (articoli) => [...articoli].map(([slug, a]) => ({ slug, ...a }));
    const oggi = () => new Date().toLocaleDateString('sv-SE');
    const terminiUsati = (corpo) => new Set([...E.leggiHTML(corpo).querySelectorAll('span.term')].map((s) => s.dataset.term));

    let archivio = null;    // c'è solo dopo l'accesso; il token resta in memoria
    let contenuti = null;   // { testa, articoli, glossario, chiSono, immagini }
    let vista = null;       // { modificata?(), chiudi?() }
    let indirizzo = '';


    // ===== Contenuti =====

    async function leggiContenuti(testa) {
        // Senza i sorgenti rigenerare il sito lo svuoterebbe: meglio fermarsi
        if (!testa.file.has(GLOSSARIO)) throw new Error('Contenuti non trovati nel repository');
        const articoli = new Map();
        await Promise.all([...testa.file]
            .filter(([p]) => /^_contenuti\/articoli\/[^/]+\.json$/.test(p))
            .map(async ([p, sha]) => {
                const dati = JSON.parse(await archivio.leggi(sha));
                articoli.set(p.slice(p.lastIndexOf('/') + 1, -5), { ...VUOTO, ...dati });
            }));
        return {
            testa,
            articoli,
            glossario: JSON.parse(await archivio.leggi(testa.file.get(GLOSSARIO))),
            chiSono: testa.file.has(CHI_SONO)
                ? { ...CHI_SONO_VUOTO, ...JSON.parse(await archivio.leggi(testa.file.get(CHI_SONO))) }
                : null,
            immagini: [...testa.file.keys()].filter((p) => /^immagini\/[^/]+$/.test(p)).map((p) => p.slice(9)),
        };
    }

    async function ricarica() {
        contenuti = await leggiContenuti(await archivio.testa());
    }

    // Applica una modifica ai contenuti più recenti e rigenera il sito, in un solo commit
    async function pubblica(messaggio, cambia) {
        const salvato = await archivio.pubblica(async (testa) => {
            const c = await leggiContenuti(testa);
            const modifiche = cambia(c);
            for (const [slug, a] of c.articoli) if (!a.visibile) modifiche[`articoli/${slug}.html`] = null;
            return { ...G.file(lista(c.articoli), c.glossario, c.chiSono), ...modifiche };
        }, messaggio);
        // Si rilegge proprio il commit appena creato
        contenuti = await leggiContenuti(await archivio.testa(salvato));
    }

    async function caricaImmagine(file) {
        const { byte, estensione, blob } = await E.preparaImmagine(file);
        const base = E.slug(file.name.replace(/\.[^.]+$/, '')) || 'immagine';
        let nome = `${base}.${estensione}`;
        await archivio.pubblica(async (testa) => {
            for (let i = 2; testa.file.has(`immagini/${nome}`); i++) nome = `${base}-${i}.${estensione}`;
            return { [`immagini/${nome}`]: byte };
        }, `Immagine: ${base}`);
        E.anteprime.set(nome, URL.createObjectURL(blob));
        contenuti.immagini.push(nome);
        return nome;
    }

    // I PDF da linkare finiscono nel sito così come sono. Restituisce l'indirizzo
    async function caricaDocumento(file) {
        if (!/\.pdf$/i.test(file.name)) throw new Error('Il file non è un PDF');
        if (file.size > 25 * 1024 * 1024) throw new Error('Il PDF supera i 25 MB');
        const byte = new Uint8Array(await file.arrayBuffer());
        const base = E.slug(file.name.replace(/\.[^.]+$/, '')) || 'documento';
        let nome = `${base}.pdf`;
        await archivio.pubblica(async (testa) => {
            for (let i = 2; testa.file.has(`documenti/${nome}`); i++) nome = `${base}-${i}.pdf`;
            return { [`documenti/${nome}`]: byte };
        }, `Documento: ${base}`);
        return `/documenti/${nome}`;
    }

    function gestisciErrore(errore) {
        console.error(errore);
        const senzaRete = errore instanceof TypeError && /fetch|network|load failed/i.test(errore.message);
        if (errore.stato === 401) {
            chiudiVista();
            archivio = null;
            schermataNuovoAccesso(null, 'La chiave GitHub è scaduta o è stata revocata');
            return;
        }
        avviso(senzaRete ? 'Connessione non riuscita' : errore.message, { errore: true });
    }


    // ===== Accesso =====

    function modulo(titolo, campi, testoInvio, invia, ...altro) {
        const errore = h('p', { class: 'errore-modulo', role: 'alert' });
        const bottone = h('button', { type: 'submit', class: 'primario' }, testoInvio);
        const form = h('form', {
            class: 'accesso',
            onsubmit: async (e) => {
                e.preventDefault();
                errore.textContent = '';
                bottone.disabled = true;
                bottone.textContent = 'Attendi…';
                try {
                    await invia();
                } catch (problema) {
                    console.error(problema);
                    errore.textContent = problema.message;
                    bottone.disabled = false;
                    bottone.textContent = testoInvio;
                }
            },
        }, h('h1', {}, titolo), campi.map(([etichetta, campo]) => h('label', {}, etichetta, campo)), errore, bottone, altro);
        radice.replaceChildren(form);
        campi[0][1].focus();
        return errore;
    }

    const campoUtente = () => h('input', {
        name: 'username', autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false', required: true,
    });
    const campoPassword = (tipo) => h('input', { type: 'password', name: tipo, autocomplete: tipo, required: true });

    async function entra(token) {
        archivio = new D.Archivio(token);
        await ricarica();
        radice.replaceChildren(
            h('header', { class: 'testata' },
                h('nav', {},
                    h('a', { href: '#articoli' }, 'Articoli'),
                    h('a', { href: '#glossario' }, 'Glossario'),
                    h('a', { href: '#chi-sono' }, 'Chi sono')),
                h('button', { type: 'button', onclick: esci }, 'Esci')),
            h('main', { id: 'vista' }));
        indirizzo = '';
        await naviga();
    }

    function schermataAccesso(cassaforte) {
        const utente = campoUtente();
        const password = campoPassword('current-password');
        modulo('Davide Tomio', [['Nome utente', utente], ['Password', password]], 'Entra',
            async () => {
                let token;
                try {
                    token = await D.decifra(utente.value, password.value, cassaforte);
                } catch {
                    throw new Error('Nome utente o password errati');
                }
                try {
                    await entra(token);
                } catch (errore) {
                    archivio = null;
                    if (errore.stato === 401) throw new Error('La chiave GitHub è scaduta: serve un nuovo accesso');
                    throw errore;
                }
            },
            h('button', { type: 'button', class: 'collegamento', onclick: () => schermataNuovoAccesso(cassaforte) }, 'Nuovo accesso'));
    }

    function problemaPassword(utente, password) {
        if (password.length < 14) return 'La password deve avere almeno 14 caratteri';
        const minuscole = password.toLowerCase();
        const prevedibili = ['davide', 'tomio', 'password', utente.trim().toLowerCase()];
        if (new Set(minuscole).size < 7 || prevedibili.some((p) => p.length > 2 && minuscole.includes(p))) {
            return 'Password troppo facile da indovinare';
        }
        return '';
    }

    function schermataNuovoAccesso(cassaforte, messaggio) {
        const utente = campoUtente();
        const password = campoPassword('new-password');
        const ripeti = h('input', { type: 'password', autocomplete: 'new-password', required: true });
        const token = h('input', { type: 'password', autocomplete: 'off', spellcheck: 'false', required: true });
        const errore = modulo('Nuovo accesso',
            [['Nome utente', utente], ['Password', password], ['Ripeti la password', ripeti], ['Token GitHub', token]],
            'Crea accesso',
            async () => {
                const problema = problemaPassword(utente.value, password.value);
                if (problema) throw new Error(problema);
                if (password.value !== ripeti.value) throw new Error('Le password non coincidono');
                const chiave = token.value.trim();
                // Un token «classico» aprirebbe tutti i repository dell'account
                if (!chiave.startsWith('github_pat_')) throw new Error('Serve un token fine-grained (github_pat_…)');

                const prova = new D.Archivio(chiave);
                try {
                    await prova.puoScrivere();
                } catch {
                    throw new Error('Il token non può scrivere nel repository');
                }
                const nuova = await D.cifra(utente.value, password.value, chiave);
                await prova.pubblica(async () => ({ 'admin/chiave.json': json(nuova) }), "Accesso all'editor");
                await entra(chiave);
            },
            h('a', { href: URL_TOKEN, target: '_blank', rel: 'noopener', class: 'collegamento' }, 'Crea token'),
            cassaforte ? h('button', { type: 'button', class: 'collegamento', onclick: () => schermataAccesso(cassaforte) }, 'Indietro') : null);
        if (messaggio) errore.textContent = messaggio;
    }

    async function esci() {
        if (vista?.modificata?.() && !(await conferma('Ci sono modifiche non salvate. Uscire senza salvare?', 'Esci senza salvare'))) return;
        chiudiVista(true);
        history.replaceState(null, '', location.pathname);
        location.reload();
    }


    // ===== Navigazione =====

    function chiudiVista(scarta) {
        vista?.chiudi?.(scarta);
        vista = null;
        document.querySelectorAll('dialog').forEach((d) => d.close());
    }

    async function naviga() {
        if (!archivio) return;
        const destinazione = location.hash || '#articoli';
        if (destinazione === indirizzo) return;
        if (vista?.modificata?.() && !(await conferma('Ci sono modifiche non salvate. Uscire senza salvare?', 'Esci senza salvare'))) {
            history.pushState(null, '', indirizzo);
            return;
        }
        chiudiVista(true);
        indirizzo = destinazione;

        const dove = document.getElementById('vista');
        dove.replaceChildren();
        const voce = ['#glossario', '#chi-sono'].includes(destinazione) ? destinazione : '#articoli';
        document.querySelectorAll('.testata nav a').forEach((a) => a.classList.toggle('acceso', a.hash === voce));
        if (destinazione === '#glossario') vista = vistaGlossario(dove);
        else if (destinazione === '#chi-sono') vista = vistaChiSono(dove);
        else if (destinazione === '#nuovo') vista = vistaArticolo(dove, null);
        else if (destinazione.startsWith('#articolo/')) vista = vistaArticolo(dove, destinazione.slice(10));
        else vista = vistaElenco(dove);
        window.scrollTo(0, 0);
    }


    // ===== Elenco =====

    function vistaElenco(dove) {
        const cerca = h('input', { type: 'search', placeholder: 'Cerca', 'aria-label': 'Cerca', oninput: () => disegna() });
        const elenco = h('ul', { class: 'elenco' });

        async function cambiaVisibilita(slug, interruttore) {
            const visibile = interruttore.checked;
            const articolo = contenuti.articoli.get(slug);
            if (visibile && !articolo.copertina) {
                interruttore.checked = false;
                avviso('Manca la copertina', { errore: true });
                return;
            }
            interruttore.disabled = true;
            try {
                await pubblica(`${visibile ? 'Mostra' : 'Nascondi'}: ${articolo.titolo}`, (c) => {
                    const attuale = c.articoli.get(slug);
                    if (!attuale) throw new Error('Articolo non trovato');
                    attuale.visibile = visibile;
                    return { [percorsoArticolo(slug)]: json(attuale) };
                });
                avviso(`${visibile ? 'Pubblicato' : 'Nascosto'}: il sito si aggiorna in pochi minuti`);
                disegna();
            } catch (errore) {
                interruttore.checked = !visibile;
                interruttore.disabled = false;
                gestisciErrore(errore);
            }
        }

        function voce(a) {
            const miniatura = h(a.copertina ? 'img' : 'span', { class: 'miniatura', alt: '' });
            if (a.copertina) E.mostraImmagine(miniatura, `../immagini/${a.copertina}`);
            const interruttore = h('input', {
                type: 'checkbox', class: 'interruttore', checked: a.visibile, 'aria-label': `Visibile: ${a.titolo}`,
                onchange: () => cambiaVisibilita(a.slug, interruttore),
            });
            const dettagli = [a.data && G.formattaData(a.data), ...a.argomenti].filter(Boolean).join(' · ');
            return h('li', { class: a.visibile ? '' : 'nascosto' },
                h('a', { href: `#articolo/${a.slug}` },
                    miniatura,
                    h('span', { class: 'testi' },
                        h('strong', {}, a.titolo),
                        h('small', {}, h('span', { class: 'tipo' }, TIPI[a.sezione] || 'Articolo'), dettagli))),
                h('label', { class: 'visibilita' }, h('span', {}, a.visibile ? 'Visibile' : 'Nascosto'), interruttore));
        }

        function disegna() {
            const cercato = cerca.value.toLowerCase().trim();
            const voci = lista(contenuti.articoli)
                .filter((a) => [a.titolo, a.sottotitolo, ...a.argomenti].some((t) => t.toLowerCase().includes(cercato)))
                .sort((a, b) => b.data.localeCompare(a.data));
            elenco.replaceChildren(...(voci.length ? voci.map(voce) : [h('li', { class: 'vuoto' }, 'Nessun articolo')]));
        }

        dove.append(h('div', { class: 'colonna' },
            h('div', { class: 'intestazione' },
                h('h1', {}, 'Articoli'),
                h('a', { href: '#nuovo', class: 'pulsante primario' }, 'Nuovo articolo')),
            cerca, elenco));
        disegna();
        return {};
    }


    // ===== Articolo =====

    function vistaArticolo(dove, slugIniziale) {
        let slug = slugIniziale;
        const originale = slug ? contenuti.articoli.get(slug) : null;
        if (slug && !originale) {
            location.hash = '#articoli';
            return {};
        }
        let sha = slug ? contenuti.testa.file.get(percorsoArticolo(slug)) : null;
        let chiaveBozza = `bozza:${slug || 'nuovo'}`;
        let nuoviTermini = {};
        let foglio, campi, argomenti, copertina, salvato;
        let cambiato = false, attesa = null, chiusa = false;

        const statoSalvataggio = h('span', { class: 'stato', role: 'status' });
        const bottoneSalva = h('button', { type: 'button', class: 'primario', onclick: () => salva() }, 'Salva');
        const barra = h('div', { class: 'strumenti', role: 'toolbar', 'aria-label': 'Formattazione' });
        const contesto = h('div', { class: 'contesto' });
        const ripristino = h('div', { class: 'ripristino', hidden: true });
        const tela = h('div', { class: 'foglio', id: 'foglio' });
        const proprieta = h('aside', { class: 'proprieta' });

        dove.append(
            h('div', { class: 'comandi' },
                h('div', { class: 'riga-comandi' },
                    h('a', { href: '#articoli', class: 'pulsante' }, '← Articoli'),
                    statoSalvataggio,
                    h('button', { type: 'button', onclick: () => anteprima() }, 'Anteprima'),
                    bottoneSalva),
                barra, contesto),
            ripristino,
            h('div', { class: 'disposizione' }, tela, proprieta));

        const stato = () => {
            const testo = foglio.leggi();
            return {
                titolo: testo.titolo,
                sottotitolo: testo.sottotitolo,
                descrizione: campi.descrizione.value.trim(),
                data: campi.data.value,
                // Si scrive solo per le rubriche
                ...(campi.sezione.value && { sezione: campi.sezione.value }),
                argomenti: [...argomenti],
                copertina,
                visibile: campi.visibile.checked,
                corpo: testo.corpo,
                bibliografia: testo.bibliografia,
            };
        };

        const modificata = () => cambiato && JSON.stringify(stato()) !== salvato;

        // Copia di sicurezza nel browser, per non perdere il lavoro se la pagina si chiude
        function suCambio() {
            cambiato = true;
            statoSalvataggio.textContent = 'Non salvato';
            clearTimeout(attesa);
            attesa = setTimeout(salvaBozza, 800);
        }

        function salvaBozza() {
            if (chiusa) return;
            try {
                if (!modificata()) {
                    localStorage.removeItem(chiaveBozza);
                    statoSalvataggio.textContent = '';
                    return;
                }
                localStorage.setItem(chiaveBozza, JSON.stringify(
                    { quando: Date.now(), base: sha, indirizzo: campi.indirizzo.value, articolo: stato(), nuoviTermini }));
            } catch (errore) {
                console.warn('Bozza non salvata nel browser', errore);
            }
        }

        const tuttiGliArgomenti = () => [...new Set([...contenuti.articoli.values()].flatMap((a) => a.argomenti))]
            .sort((a, b) => a.localeCompare(b, 'it'));

        function monta(articolo, indirizzoProposto) {
            foglio?.distruggi();
            tela.replaceChildren();
            argomenti = [...articolo.argomenti];
            copertina = articolo.copertina;

            foglio = E.creaFoglio({
                barra, contesto, foglio: tela, articolo, suCambio,
                glossario: () => ({ ...contenuti.glossario, ...nuoviTermini }),
                immagini: () => contenuti.immagini,
                carica: caricaImmagine,
                caricaDocumento,
                nuovoTermine: (nome, definizione) => { nuoviTermini[nome] = definizione; },
            });

            campi = {
                visibile: h('input', { type: 'checkbox', class: 'interruttore', checked: articolo.visibile, onchange: suCambio }),
                data: h('input', { type: 'date', value: articolo.data, onchange: suCambio }),
                sezione: h('select', { 'aria-label': 'Sezione', onchange: suCambio },
                    h('option', { value: '' }, 'Articoli'),
                    Object.entries(G.SEZIONI).map(([valore, nome]) => h('option', { value: valore }, nome))),
                indirizzo: h('input', {
                    type: 'text', value: slug || indirizzoProposto || E.slug(articolo.titolo), disabled: Boolean(slug),
                    spellcheck: 'false', oninput: () => { campi.indirizzo.dataset.scelto = '1'; suCambio(); },
                }),
                descrizione: h('textarea', { rows: 3, value: articolo.descrizione, oninput: suCambio }),
            };
            campi.sezione.value = articolo.sezione || '';
            if (indirizzoProposto && indirizzoProposto !== E.slug(articolo.titolo)) campi.indirizzo.dataset.scelto = '1';
            foglio.titolo.addEventListener('input', () => {
                if (!slug && !campi.indirizzo.dataset.scelto) campi.indirizzo.value = E.slug(foglio.titolo.value);
            });

            // Argomenti: etichette da aggiungere e togliere
            const etichette = h('div', { class: 'etichette' });
            const suggeriti = h('datalist', { id: 'argomenti' }, tuttiGliArgomenti().map((t) => h('option', { value: t })));
            const nuovoArgomento = h('input', {
                type: 'text', list: 'argomenti', 'aria-label': 'Aggiungi argomento', placeholder: 'Aggiungi',
                onchange: () => aggiungiArgomento(),
                onkeydown: (e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); aggiungiArgomento(); } },
            });
            const disegnaArgomenti = () => etichette.replaceChildren(...argomenti.map((tag, i) =>
                h('span', { class: 'etichetta-argomento' }, tag, h('button', {
                    type: 'button', 'aria-label': `Togli ${tag}`,
                    onclick: () => { argomenti.splice(i, 1); disegnaArgomenti(); suCambio(); },
                }, '×'))));
            function aggiungiArgomento() {
                const scritto = nuovoArgomento.value.trim().replace(/,$/, '');
                nuovoArgomento.value = '';
                if (!scritto || argomenti.some((t) => t.toLowerCase() === scritto.toLowerCase())) return;
                argomenti.push(tuttiGliArgomenti().find((t) => t.toLowerCase() === scritto.toLowerCase()) || scritto);
                disegnaArgomenti();
                suCambio();
            }
            disegnaArgomenti();

            const riquadroCopertina = h('button', { type: 'button', class: 'copertina', onclick: scegliCopertina });
            function disegnaCopertina() {
                if (!copertina) return riquadroCopertina.replaceChildren('Scegli immagine');
                const img = h('img', { alt: 'Copertina' });
                E.mostraImmagine(img, `../immagini/${copertina}`);
                return riquadroCopertina.replaceChildren(img);
            }
            async function scegliCopertina() {
                const nome = await foglio.scegliImmagine();
                if (!nome) return;
                copertina = nome;
                disegnaCopertina();
                suCambio();
            }
            disegnaCopertina();

            const gruppo = (nome, ...contenuto) => h('div', { class: 'gruppo' }, h('span', { class: 'nome-gruppo' }, nome), contenuto);
            proprieta.replaceChildren(
                h('label', { class: 'gruppo visibilita' }, h('span', { class: 'nome-gruppo' }, 'Visibile sul sito'), campi.visibile),
                gruppo('Sezione', campi.sezione),
                gruppo('Data', campi.data),
                gruppo('Argomenti', etichette, nuovoArgomento, suggeriti),
                gruppo('Copertina', riquadroCopertina),
                gruppo('Indirizzo', campi.indirizzo),
                gruppo('Descrizione per Google', campi.descrizione),
                slug ? h('button', { type: 'button', class: 'pericolo', onclick: elimina }, 'Elimina articolo') : '');
        }

        async function salva() {
            if (bottoneSalva.disabled) return;
            const articolo = stato();
            const nome = slug || E.slug(campi.indirizzo.value || articolo.titolo);
            const manca = (!articolo.titolo && 'Manca il titolo')
                || (!articolo.data && 'Manca la data')
                || (!nome && 'Manca l’indirizzo')
                || (articolo.visibile && !articolo.copertina && 'Manca la copertina');
            if (manca) {
                avviso(manca, { errore: true });
                return;
            }
            bottoneSalva.disabled = true;
            statoSalvataggio.textContent = 'Salvataggio…';
            const usati = terminiUsati(articolo.corpo);
            try {
                await pubblica(`${slug ? 'Modifica' : 'Nuovo articolo'}: ${articolo.titolo}`, (c) => {
                    const percorso = percorsoArticolo(nome);
                    if (sha && c.testa.file.get(percorso) !== sha) {
                        throw new Error('L’articolo è stato modificato altrove: ricarica la pagina');
                    }
                    if (!sha && c.articoli.has(nome)) throw new Error('Esiste già un articolo con questo indirizzo');
                    const modifiche = { [percorso]: json(articolo) };
                    const aggiunti = Object.entries(nuoviTermini).filter(([t]) => usati.has(t) && !Object.hasOwn(c.glossario, t));
                    if (aggiunti.length) {
                        Object.assign(c.glossario, Object.fromEntries(aggiunti));
                        modifiche[GLOSSARIO] = json(c.glossario);
                    }
                    c.articoli.set(nome, articolo);
                    return modifiche;
                });
            } catch (errore) {
                bottoneSalva.disabled = false;
                statoSalvataggio.textContent = 'Non salvato';
                salvaBozza();
                gestisciErrore(errore);
                return;
            }

            clearTimeout(attesa);
            localStorage.removeItem(chiaveBozza);
            const eraNuovo = !slug;
            slug = nome;
            sha = contenuti.testa.file.get(percorsoArticolo(nome));
            chiaveBozza = `bozza:${nome}`;
            // Si è potuto continuare a scrivere durante il salvataggio
            salvato = JSON.stringify(articolo);
            cambiato = true;
            bottoneSalva.disabled = false;
            statoSalvataggio.textContent = modificata() ? 'Non salvato' : 'Salvato';
            if (eraNuovo) {
                indirizzo = `#articolo/${nome}`;
                history.replaceState(null, '', indirizzo);
                campi.indirizzo.value = nome;
                campi.indirizzo.disabled = true;
                proprieta.append(h('button', { type: 'button', class: 'pericolo', onclick: elimina }, 'Elimina articolo'));
            }
            avviso(articolo.visibile
                ? 'Pubblicato: il sito si aggiorna in pochi minuti'
                : 'Salvato (l’articolo è nascosto)');
        }

        async function elimina() {
            const titolo = contenuti.articoli.get(slug)?.titolo || slug;
            if (!(await conferma(`Eliminare «${titolo}»?`, 'Elimina'))) return;
            try {
                await pubblica(`Elimina: ${titolo}`, (c) => {
                    c.articoli.delete(slug);
                    return { [percorsoArticolo(slug)]: null, [`articoli/${slug}.html`]: null };
                });
            } catch (errore) {
                gestisciErrore(errore);
                return;
            }
            cambiato = false;
            localStorage.removeItem(chiaveBozza);
            location.hash = '#articoli';
        }

        // La pagina com'è sul sito, senza script né elementi di navigazione
        function anteprima() {
            const articolo = stato();
            const doc = new DOMParser().parseFromString(G.pagina(slug || 'anteprima', articolo), 'text/html');
            const parole = doc.querySelector('.article-body').textContent.trim().split(/\s+/).filter(Boolean).length;
            doc.getElementById('reading-time').textContent = `Tempo di lettura stimato: ${Math.ceil(parole / 200)} min.`;
            const voci = { ...contenuti.glossario, ...nuoviTermini };
            doc.querySelectorAll('.term').forEach((t) => { t.title = E.testoSemplice(voci[t.dataset.term] || ''); });
            finestraAnteprima(doc);
        }

        const scorciatoia = (e) => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
                e.preventDefault();
                salva();
            }
        };
        document.addEventListener('keydown', scorciatoia);

        monta(originale || { ...VUOTO, data: oggi() });
        // Il riferimento è il testo come lo riscrive l'editor, non il file com'era
        salvato = JSON.stringify(stato());

        let bozza = null;
        try { bozza = JSON.parse(localStorage.getItem(chiaveBozza)); } catch { /* bozza illeggibile */ }
        if (bozza && JSON.stringify(bozza.articolo) !== salvato) {
            const quando = new Date(bozza.quando).toLocaleString('it-IT', { dateStyle: 'medium', timeStyle: 'short' });
            ripristino.hidden = false;
            const superata = (bozza.base || null) !== (sha || null);
            ripristino.append(
                h('span', {}, `Modifiche non salvate del ${quando}${superata ? ', precedenti all’ultima versione salvata' : ''}`),
                h('button', {
                    type: 'button', class: 'primario',
                    onclick: () => {
                        nuoviTermini = bozza.nuoviTermini || {};
                        monta({ ...VUOTO, ...bozza.articolo }, bozza.indirizzo);
                        ripristino.hidden = true;
                        suCambio();
                    },
                }, 'Ripristina'),
                h('button', {
                    type: 'button',
                    onclick: () => { localStorage.removeItem(chiaveBozza); ripristino.hidden = true; },
                }, 'Scarta'));
        }

        return {
            modificata,
            chiudi(scarta) {
                clearTimeout(attesa);
                if (scarta && modificata()) localStorage.removeItem(chiaveBozza);
                chiusa = true;
                document.removeEventListener('keydown', scorciatoia);
                foglio.distruggi();
            },
        };
    }


    // ===== Anteprima =====

    // La pagina com'è sul sito, senza script né elementi di navigazione.
    // base: per le pagine che non stanno in una cartella sotto la radice, come questa
    function finestraAnteprima(doc, base) {
        doc.querySelectorAll('script, link[rel="icon"], #cookie-banner, #next-article-smart, .share-wrapper, #readingFloat, #backToTop, .related-articles, #trigger, .header-controls, #side-menu')
            .forEach((el) => el.remove());
        doc.querySelectorAll('img[src*="immagini/"]').forEach((img) => {
            const caricata = E.anteprime.get(img.getAttribute('src').replace(/^.*immagini\//, ''));
            if (caricata) img.setAttribute('src', caricata);
        });
        doc.head.insertAdjacentHTML('afterbegin', `<base ${base ? `href="${base}" ` : ''}target="_blank">`);
        doc.head.insertAdjacentHTML('beforeend',
            '<style>.biblio-content{max-height:none;opacity:1;transform:none}</style>');

        const cornice = h('iframe', { title: 'Anteprima' });
        cornice.srcdoc = `<!DOCTYPE html>${doc.documentElement.outerHTML}`;
        const larghezza = (nome, valore) => h('button', {
            type: 'button', onclick: () => { cornice.style.width = valore; },
        }, nome);
        finestra({
            titolo: 'Anteprima', classe: 'anteprima',
            contenuto: h('div', {}, h('div', { class: 'larghezze' }, larghezza('Computer', '100%'), larghezza('Telefono', '390px')), cornice),
            azioni: [{ testo: 'Chiudi', valore: '', classe: 'primario' }],
        });
    }


    // ===== Ritaglio =====

    // Riquadro quadrato in cui spostare, ingrandire e ruotare la foto. Restituisce la
    // parte visibile in frazioni dell'immagine, o null se si annulla
    async function scegliRitaglio(src, attuale) {
        const img = h('img', { alt: '', draggable: 'false' });
        const riquadro = h('div', { class: 'ritaglio', tabindex: '0', 'aria-label': 'Posizione della foto' }, img);
        const zoom = h('input', { type: 'range', min: '1', max: '4', step: '0.01', value: '1', 'aria-label': 'Zoom' });
        // Il cursore raddrizza; i quarti di giro si fanno col pulsante
        const inclinazione = h('input', { type: 'range', min: '-45', max: '45', step: '0.5', value: '0', 'aria-label': 'Rotazione' });
        const quartoDiGiro = h('button', { type: 'button' }, 'Ruota 90°');
        const chiusa = finestra({
            titolo: 'Ritaglio',
            contenuto: h('div', {}, riquadro,
                h('label', { class: 'cursore' }, 'Zoom', zoom),
                h('label', { class: 'cursore' }, 'Rotazione', inclinazione),
                h('div', { class: 'larghezze' }, quartoDiGiro)),
            azioni: [{ testo: 'Annulla', valore: '' }, { testo: 'OK', valore: 'ok', classe: 'primario' }],
        });
        const conferma = document.querySelector('dialog[open] .azioni .primario');
        conferma.disabled = true;

        // lato del riquadro a schermo; misure dell'immagine; centro inquadrato (in pixel suoi)
        let lato = 0, W = 0, H = 0, cx = 0, cy = 0, z = 1, quarti = 0;
        const gradi = () => {
            const g = (quarti * 90 + Number(inclinazione.value)) % 360;
            return g > 180 ? g - 360 : g <= -180 ? g + 360 : g;
        };
        const angolo = () => gradi() * Math.PI / 180;
        // Quanto spazio dell'immagine occupa il quadrato ruotato, rispetto al suo lato
        const ingombro = () => Math.abs(Math.cos(angolo())) + Math.abs(Math.sin(angolo()));
        // Lato della parte inquadrata: a zoom 1 è la più grande che sta tutta nella foto
        const inquadrato = () => Math.min(W, H) / ingombro() / z;
        const scala = () => lato / inquadrato();
        function disegna() {
            if (!lato) return;
            const mezzo = inquadrato() * ingombro() / 2;
            cx = Math.min(W - mezzo, Math.max(mezzo, cx));
            cy = Math.min(H - mezzo, Math.max(mezzo, cy));
            const k = scala();
            Object.assign(img.style, {
                width: `${W * k}px`, height: `${H * k}px`, left: `${lato / 2 - cx * k}px`, top: `${lato / 2 - cy * k}px`,
                transformOrigin: `${cx * k}px ${cy * k}px`, transform: `rotate(${gradi()}deg)`,
            });
        }
        // Sposta la foto di (dx, dy) sullo schermo, qualunque sia la rotazione
        function sposta(dx, dy) {
            if (!lato) return;
            const c = Math.cos(angolo()), s = Math.sin(angolo()), k = scala();
            cx -= (dx * c + dy * s) / k;
            cy -= (dy * c - dx * s) / k;
            disegna();
        }
        function ingrandisci(nuovo) {
            z = Math.min(4, Math.max(1, nuovo));
            zoom.value = String(z);
            disegna();
        }
        img.addEventListener('load', () => {
            lato = riquadro.clientWidth;
            W = img.naturalWidth;
            H = img.naturalHeight;
            cx = W / 2;
            cy = H / 2;
            if (attuale) {
                const g = attuale.r || 0;
                quarti = Math.round(g / 90);
                inclinazione.value = String(g - quarti * 90);
                cx = (attuale.x + attuale.l / 2) * W;
                cy = (attuale.y + attuale.a / 2) * H;
                ingrandisci(Math.min(W, H) / ingombro() / (attuale.l * W));
            }
            conferma.disabled = false;
            disegna();
        });
        E.mostraImmagine(img, src);

        zoom.addEventListener('input', () => ingrandisci(Number(zoom.value)));
        inclinazione.addEventListener('input', disegna);
        quartoDiGiro.addEventListener('click', () => { quarti = (quarti + 1) % 4; disegna(); });
        riquadro.addEventListener('wheel', (e) => { e.preventDefault(); ingrandisci(z * (e.deltaY < 0 ? 1.08 : 1 / 1.08)); }, { passive: false });
        const dita = new Map();
        const distanza = () => {
            const [a, b] = [...dita.values()];
            return Math.hypot(a.x - b.x, a.y - b.y);
        };
        riquadro.addEventListener('pointerdown', (e) => {
            riquadro.setPointerCapture(e.pointerId);
            dita.set(e.pointerId, { x: e.clientX, y: e.clientY });
        });
        riquadro.addEventListener('pointermove', (e) => {
            const prima = dita.get(e.pointerId);
            if (!prima) return;
            const separazione = dita.size === 2 ? distanza() : 0;
            dita.set(e.pointerId, { x: e.clientX, y: e.clientY });
            if (dita.size === 2) return ingrandisci(z * (distanza() / separazione || 1));
            sposta(e.clientX - prima.x, e.clientY - prima.y);
        });
        ['pointerup', 'pointercancel'].forEach((tipo) => riquadro.addEventListener(tipo, (e) => dita.delete(e.pointerId)));
        riquadro.addEventListener('keydown', (e) => {
            const passo = { ArrowLeft: [10, 0], ArrowRight: [-10, 0], ArrowUp: [0, 10], ArrowDown: [0, -10] }[e.key];
            if (!passo) return;
            e.preventDefault();
            sposta(...passo);
        });

        if ((await chiusa) !== 'ok' || !lato) return null;
        const tondo = (n) => Math.round(n * 1e5) / 1e5;
        const q = inquadrato();
        return {
            x: tondo((cx - q / 2) / W), y: tondo((cy - q / 2) / H), l: tondo(q / W), a: tondo(q / H),
            ...(gradi() && { r: gradi() }),
        };
    }


    // ===== Chi sono =====

    function vistaChiSono(dove) {
        const pagina = contenuti.chiSono || CHI_SONO_VUOTO;
        let sha = contenuti.testa.file.get(CHI_SONO);
        let immagine = pagina.immagine;
        let ritaglio = pagina.ritaglio || null;
        let salvato, cambiato = false;

        const statoSalvataggio = h('span', { class: 'stato', role: 'status' });
        const bottoneSalva = h('button', { type: 'button', class: 'primario', onclick: () => salva() }, 'Salva');
        const barra = h('div', { class: 'strumenti semplice', role: 'toolbar', 'aria-label': 'Formattazione' });
        const contesto = h('div', { class: 'contesto' });
        const tela = h('div', { class: 'foglio semplice', id: 'foglio' });
        const proprieta = h('aside', { class: 'proprieta' });

        dove.append(
            h('div', { class: 'comandi' },
                h('div', { class: 'riga-comandi' },
                    h('a', { href: '#articoli', class: 'pulsante' }, '← Articoli'),
                    statoSalvataggio,
                    h('button', { type: 'button', onclick: () => anteprima() }, 'Anteprima'),
                    bottoneSalva),
                barra, contesto),
            h('div', { class: 'disposizione' }, tela, proprieta));

        const suCambio = () => { cambiato = true; statoSalvataggio.textContent = 'Non salvato'; };
        const foglio = E.creaFoglio({
            barra, contesto, foglio: tela, suCambio,
            articolo: { titolo: pagina.titolo, sottotitolo: '', corpo: pagina.corpo, bibliografia: [] },
            glossario: () => contenuti.glossario,
            immagini: () => contenuti.immagini,
            carica: caricaImmagine,
            caricaDocumento,
            nuovoTermine: () => {},
        });

        const descrizione = h('textarea', { rows: 3, value: pagina.descrizione, oninput: suCambio });
        const riquadroFoto = h('button', {
            type: 'button', class: 'copertina',
            onclick: async () => {
                const nome = await foglio.scegliImmagine();
                if (!nome) return;
                if (nome !== immagine) ritaglio = null;
                immagine = nome;
                disegnaFoto();
                suCambio();
                await ritagliaFoto();
            },
        });
        const bottoneRitaglio = h('button', { type: 'button', onclick: () => ritagliaFoto() }, 'Ritaglia');
        async function ritagliaFoto() {
            const scelto = await scegliRitaglio(`../immagini/${immagine}`, ritaglio);
            if (!scelto) return;
            ritaglio = scelto;
            disegnaFoto();
            suCambio();
        }
        function disegnaFoto() {
            bottoneRitaglio.hidden = !immagine;
            if (!immagine) return riquadroFoto.replaceChildren('Scegli immagine');
            const img = h('img', { alt: 'Foto' });
            img.style.cssText = G.stileRitaglio(ritaglio);
            E.mostraImmagine(img, `../immagini/${immagine}`);
            return riquadroFoto.replaceChildren(h('span', { class: 'ritratto' }, img));
        }
        disegnaFoto();

        const gruppo = (nome, contenuto) => h('div', { class: 'gruppo' }, h('span', { class: 'nome-gruppo' }, nome), contenuto);
        proprieta.append(gruppo('Foto', [riquadroFoto, bottoneRitaglio]), gruppo('Descrizione per Google', descrizione));

        const stato = () => {
            const { titolo, corpo } = foglio.leggi();
            return { titolo, immagine, ...(ritaglio && { ritaglio }), descrizione: descrizione.value.trim(), corpo };
        };
        const modificata = () => cambiato && JSON.stringify(stato()) !== salvato;
        salvato = JSON.stringify(stato());

        async function salva() {
            if (bottoneSalva.disabled) return;
            const dati = stato();
            const manca = (!dati.titolo && 'Manca il titolo') || (!dati.immagine && 'Manca la foto');
            if (manca) {
                avviso(manca, { errore: true });
                return;
            }
            bottoneSalva.disabled = true;
            statoSalvataggio.textContent = 'Salvataggio…';
            try {
                await pubblica('Modifica: Chi sono', (c) => {
                    if (c.testa.file.get(CHI_SONO) !== sha) {
                        throw new Error('La pagina è stata modificata altrove: ricarica');
                    }
                    c.chiSono = dati;
                    return { [CHI_SONO]: json(dati) };
                });
            } catch (errore) {
                bottoneSalva.disabled = false;
                statoSalvataggio.textContent = 'Non salvato';
                gestisciErrore(errore);
                return;
            }
            sha = contenuti.testa.file.get(CHI_SONO);
            salvato = JSON.stringify(dati);
            bottoneSalva.disabled = false;
            statoSalvataggio.textContent = modificata() ? 'Non salvato' : 'Salvato';
            avviso('Pubblicato: il sito si aggiorna in pochi minuti');
        }

        function anteprima() {
            const doc = new DOMParser().parseFromString(G.chiSono(stato()), 'text/html');
            finestraAnteprima(doc, '../');
        }

        const scorciatoia = (e) => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
                e.preventDefault();
                salva();
            }
        };
        document.addEventListener('keydown', scorciatoia);

        return {
            modificata,
            chiudi() {
                document.removeEventListener('keydown', scorciatoia);
                foglio.distruggi();
            },
        };
    }


    // ===== Glossario =====

    // Cambia o toglie (a = null) un termine nel testo di un articolo
    function rinominaTermine(corpo, da, a) {
        const radiceTesto = E.leggiHTML(corpo);
        const voci = [...radiceTesto.querySelectorAll('span.term')].filter((s) => s.dataset.term === da);
        if (!voci.length) return corpo;
        voci.forEach((s) => { if (a === null) s.replaceWith(...s.childNodes); else s.dataset.term = a; });
        return E.scriviCorpo(E.leggiCorpo(radiceTesto.innerHTML));
    }

    // vecchio = null: termine nuovo. definizione = null: termine da eliminare
    async function salvaTermine(vecchio, nuovo, definizione) {
        const verbo = definizione === null ? 'Elimina' : vecchio ? 'Modifica' : 'Nuovo';
        await pubblica(`${verbo} termine del glossario: ${definizione === null ? vecchio : nuovo}`, (c) => {
            const modifiche = {};
            if (definizione !== null && nuovo !== vecchio && Object.hasOwn(c.glossario, nuovo)) {
                throw new Error('Termine già presente');
            }
            if (vecchio && (definizione === null || nuovo !== vecchio)) {
                delete c.glossario[vecchio];
                for (const [slug, a] of c.articoli) {
                    const corpo = rinominaTermine(a.corpo, vecchio, definizione === null ? null : nuovo);
                    if (corpo !== a.corpo) {
                        a.corpo = corpo;
                        modifiche[percorsoArticolo(slug)] = json(a);
                    }
                }
            }
            if (definizione !== null) c.glossario[nuovo] = definizione;
            modifiche[GLOSSARIO] = json(c.glossario);
            return modifiche;
        });
    }

    function vistaGlossario(dove) {
        const cerca = h('input', { type: 'search', placeholder: 'Cerca', 'aria-label': 'Cerca', oninput: () => disegna() });
        const elenco = h('ul', { class: 'elenco glossario' });

        const usi = (termine) => [...contenuti.articoli.values()].filter((a) => terminiUsati(a.corpo).has(termine));

        async function apri(vecchio) {
            const nome = h('input', { type: 'text', value: vecchio || '', autocapitalize: 'none' });
            const zona = h('div');
            const articoli = vecchio ? usi(vecchio) : [];
            let scriviDefinizione, salva;
            const aggiorna = () => {
                if (salva) salva.disabled = !nome.value.trim() || !scriviDefinizione().length;
            };
            const campo = E.campoRicco(zona, [vecchio ? contenuti.glossario[vecchio] : ''],
                { barra: true, etichetta: 'Definizione', suCambio: aggiorna });
            scriviDefinizione = () => E.scriviRighe(campo.state.doc);
            nome.addEventListener('input', aggiorna);

            const chiusa = finestra({
                titolo: vecchio ? 'Termine' : 'Nuovo termine',
                contenuto: h('div', {},
                    h('label', {}, 'Termine', nome),
                    h('label', {}, 'Definizione'), zona,
                    articoli.length ? h('p', { class: 'usi' }, `In: ${articoli.map((a) => a.titolo).join(', ')}`) : ''),
                azioni: [
                    ...(vecchio ? [{ testo: 'Elimina', valore: 'elimina', classe: 'pericolo' }] : []),
                    { testo: 'Annulla', valore: '' },
                    { testo: 'Salva', valore: 'salva', classe: 'primario' },
                ],
            });
            salva = document.querySelector('dialog[open] .azioni .primario');
            aggiorna();

            const scelta = await chiusa;
            const nuovo = nome.value.trim().toLowerCase();
            const definizione = scriviDefinizione()[0];
            campo.destroy();
            if (!scelta) return;
            if (scelta === 'elimina' && !(await conferma(`Eliminare «${vecchio}» dal glossario?`, 'Elimina'))) return;

            const attesa = avviso('Salvataggio…', { durata: 0 });
            try {
                await salvaTermine(vecchio, nuovo, scelta === 'elimina' ? null : definizione);
                avviso(scelta === 'elimina' ? 'Termine eliminato' : 'Termine salvato');
                disegna();
            } catch (errore) {
                attesa.remove();
                gestisciErrore(errore);
            }
        }

        function disegna() {
            const cercato = cerca.value.toLowerCase().trim();
            const termini = Object.keys(contenuti.glossario)
                .filter((t) => t.includes(cercato)).sort((a, b) => a.localeCompare(b, 'it'));
            elenco.replaceChildren(...(termini.length ? termini.map((t) => {
                const quanti = usi(t).length;
                return h('li', {}, h('button', { type: 'button', onclick: () => apri(t) },
                    h('strong', {}, t),
                    h('span', {}, E.testoSemplice(contenuti.glossario[t])),
                    h('small', {}, quanti === 1 ? '1 articolo' : `${quanti} articoli`)));
            }) : [h('li', { class: 'vuoto' }, 'Nessun termine')]));
        }

        dove.append(h('div', { class: 'colonna' },
            h('div', { class: 'intestazione' },
                h('h1', {}, 'Glossario'),
                h('button', { type: 'button', class: 'primario', onclick: () => apri(null) }, 'Nuovo termine')),
            cerca, elenco));
        disegna();
        return {};
    }


    // ===== Avvio =====

    // La pagina di scrittura usa il foglio di stile del sito, limitato al foglio
    function stileDelSito() {
        const dividi = (selettori) => selettori.split(/,(?![^(]*\))/).map((s) => s.trim());
        const limita = (regola) => {
            if (regola instanceof CSSStyleRule) {
                const selettori = dividi(regola.selectorText)
                    .filter((s) => !/^(:where\(\.js\)|html\.js)/.test(s))
                    .map((s) => {
                        if (s === ':root') return s;
                        const senzaRadice = s.replace(/^(html|body)(?![\w-])/, '#foglio');
                        return senzaRadice === s ? `#foglio ${s}` : senzaRadice;
                    });
                return selettori.length ? `${selettori.join(', ')} { ${regola.style.cssText} }` : '';
            }
            if (regola instanceof CSSMediaRule) {
                return `@media ${regola.conditionText} { ${[...regola.cssRules].map(limita).join('\n')} }`;
            }
            return regola.cssText;
        };
        return fetch('../style.css', { cache: 'no-cache' }).then((r) => r.text()).then((css) => {
            const foglio = new CSSStyleSheet();
            foglio.replaceSync(css);
            document.head.append(h('style', {}, [...foglio.cssRules].map(limita).join('\n')));
        });
    }

    async function avvia() {
        if (!window.isSecureContext) {
            location.replace(location.href.replace(/^http:/, 'https:'));
            return;
        }
        window.addEventListener('hashchange', naviga);
        window.addEventListener('beforeunload', (e) => { if (vista?.modificata?.()) e.preventDefault(); });
        try {
            const [cassaforte] = await Promise.all([D.leggiCassaforte(), stileDelSito()]);
            if (cassaforte) schermataAccesso(cassaforte);
            else schermataNuovoAccesso(null);
        } catch (errore) {
            console.error(errore);
            radice.replaceChildren(h('p', { class: 'errore-modulo' }, `Impossibile collegarsi a GitHub: ${errore.message}`));
        }
    }

    avvia();
})();
