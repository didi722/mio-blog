// Il foglio di scrittura: struttura del testo, conversione da e verso l'HTML
// delle pagine, barra degli strumenti e finestre di inserimento.
window.Editor = (function () {
    'use strict';

    const PM = window.PM;
    const { h, finestra } = window.Ui;


    // ===== Struttura del testo =====

    // Niente indirizzi che eseguono codice (javascript:, data:)
    function indirizzoLecito(href) {
        try {
            return ['http:', 'https:', 'mailto:', 'tel:'].includes(new URL(href, document.baseURI).protocol);
        } catch {
            return false;
        }
    }

    const marche = {
        link: {
            attrs: { href: {}, title: { default: null } },
            inclusive: false,
            parseDOM: [{
                tag: 'a[href]',
                getAttrs: (a) => {
                    const href = a.getAttribute('href');
                    if (href.startsWith('#') || !indirizzoLecito(href)) return false;
                    return { href, title: a.getAttribute('title') };
                },
            }],
            toDOM: (m) => ['a', m.attrs.title ? { href: m.attrs.href, title: m.attrs.title } : { href: m.attrs.href }, 0],
        },
        term: {
            attrs: { term: {} },
            inclusive: false,
            parseDOM: [{ tag: 'span.term[data-term]', getAttrs: (s) => ({ term: s.getAttribute('data-term') }) }],
            toDOM: (m) => ['span', { class: 'term', 'data-term': m.attrs.term }, 0],
        },
        strong: {
            parseDOM: [
                { tag: 'strong' },
                // Google Documenti avvolge tutto in <b style="font-weight:normal">
                { tag: 'b', getAttrs: (n) => n.style.fontWeight !== 'normal' && null },
                { style: 'font-weight=400', clearMark: (m) => m.type.name === 'strong' },
                { style: 'font-weight', getAttrs: (v) => /^(bold(er)?|[5-9]\d{2,})$/.test(v) && null },
            ],
            toDOM: () => ['b', 0],
        },
        em: {
            parseDOM: [
                { tag: 'i' }, { tag: 'em' }, { style: 'font-style=italic' },
                { style: 'font-style=normal', clearMark: (m) => m.type.name === 'em' },
            ],
            toDOM: () => ['i', 0],
        },
    };

    const allineamento = (el, altrimenti) =>
        ['left', 'center', 'right'].find((a) => el.classList.contains(`align-${a}`)) || altrimenti;

    const schema = new PM.Schema({
        nodes: {
            doc: { content: 'blocco+' },
            paragraph: {
                group: 'blocco nelriquadro', content: 'inline*',
                parseDOM: [{ tag: 'p' }], toDOM: () => ['p', 0],
            },
            heading: {
                group: 'blocco', content: 'inline*', defining: true, attrs: { level: { default: 2 } },
                parseDOM: [
                    { tag: 'h1', attrs: { level: 2 } }, { tag: 'h2', attrs: { level: 2 } },
                    { tag: 'h3', attrs: { level: 3 } }, { tag: 'h4', attrs: { level: 3 } },
                ],
                toDOM: (n) => [`h${n.attrs.level}`, 0],
            },
            blockquote: {
                group: 'blocco', content: 'inline*', defining: true,
                parseDOM: [{ tag: 'blockquote' }], toDOM: () => ['blockquote', 0],
            },
            poesia: {
                group: 'blocco', content: 'inline*', defining: true,
                parseDOM: [{ tag: 'div.poesia', priority: 60 }], toDOM: () => ['div', { class: 'poesia' }, 0],
            },
            // Immagine: con didascalia diventa <figure>, senza resta una semplice immagine
            figure: {
                group: 'blocco', content: 'inline*', draggable: false, isolating: true,
                attrs: { src: {}, alt: { default: '' }, align: { default: 'center' } },
                parseDOM: [
                    {
                        tag: 'figure',
                        getAttrs: (f) => {
                            const img = f.querySelector('img');
                            return img && {
                                src: img.getAttribute('src'), alt: img.getAttribute('alt') || '',
                                align: allineamento(f, 'center'),
                            };
                        },
                        contentElement: (f) => f.querySelector('figcaption') || f.ownerDocument.createElement('figcaption'),
                    },
                    {
                        tag: 'img[src]',
                        getAttrs: (img) => ({
                            src: img.getAttribute('src'), alt: img.getAttribute('alt') || '',
                            align: allineamento(img, 'center'),
                        }),
                    },
                ],
                toDOM: (n) => {
                    const { src, alt, align } = n.attrs;
                    if (!n.childCount) return ['img', { src, alt, class: `img-inline align-${align}` }];
                    return ['figure', { class: `article-figure align-${align}` },
                        ['img', { src, alt }], ['figcaption', { class: 'article-figcaption' }, 0]];
                },
            },
            box: {
                group: 'blocco', content: 'box_title nelriquadro+', defining: true, isolating: true,
                attrs: { align: { default: 'right' } },
                parseDOM: [{
                    tag: 'div.box-curiosita', priority: 60,
                    getAttrs: (d) => ({ align: allineamento(d, 'right') }),
                }],
                toDOM: (n) => ['div', { class: `box-curiosita align-${n.attrs.align}` }, 0],
            },
            box_title: {
                content: 'inline*', defining: true,
                parseDOM: [{ tag: 'h4', context: 'box/', priority: 60 }],
                toDOM: () => ['h4', 0],
            },
            bullet_list: {
                group: 'blocco nelriquadro lista', content: 'list_item+',
                parseDOM: [{ tag: 'ul' }], toDOM: () => ['ul', 0],
            },
            ordered_list: {
                group: 'blocco nelriquadro lista', content: 'list_item+',
                parseDOM: [{ tag: 'ol' }], toDOM: () => ['ol', 0],
            },
            list_item: {
                content: 'paragraph lista*', defining: true,
                parseDOM: [{ tag: 'li' }], toDOM: () => ['li', 0],
            },
            // Richiamo di nota: il testo della nota sta nel richiamo stesso
            nota: {
                group: 'inline', inline: true, atom: true, attrs: { html: { default: '' } },
                parseDOM: [{ tag: 'sup.nota-link[data-nota]', getAttrs: (s) => ({ html: s.getAttribute('data-nota') }) }],
                toDOM: (n) => ['sup', { class: 'nota-link', 'data-nota': n.attrs.html }],
            },
            hard_break: {
                group: 'inline', inline: true, selectable: false,
                parseDOM: [{ tag: 'br' }], toDOM: () => ['br'],
            },
            text: { group: 'inline' },
        },
        marks: marche,
    });

    const T = schema.nodes;

    // Campi brevi (note, bibliografia, definizioni): solo corsivo, grassetto e link
    const schemaDiRighe = (contenuto) => new PM.Schema({
        nodes: {
            doc: { content: contenuto },
            riga: {
                content: 'inline*',
                parseDOM: [{ tag: 'p' }, { tag: 'li' }, { tag: 'div' }],
                toDOM: () => ['p', 0],
            },
            text: { group: 'inline' },
        },
        marks: { link: marche.link, strong: marche.strong, em: marche.em },
    });
    const schemaRiga = schemaDiRighe('riga');
    const schemaRighe = schemaDiRighe('riga+');


    // ===== HTML ⇄ documento =====

    // Il DOMParser produce un documento inerte: niente script, niente immagini scaricate
    const leggiHTML = (html) => new window.DOMParser().parseFromString(html, 'text/html').body;
    const testoSemplice = (html) => leggiHTML(html).textContent;

    function serializza(s, contenuto) {
        const inerte = document.implementation.createHTMLDocument('');
        return PM.DOMSerializer.fromSchema(s).serializeFragment(contenuto, { document: inerte });
    }

    function leggiCorpo(html) {
        return PM.DOMParser.fromSchema(schema).parse(leggiHTML(html));
    }

    function scriviCorpo(doc) {
        const frammento = serializza(schema, doc.content);
        frammento.querySelectorAll('li > p').forEach((p) => p.replaceWith(...p.childNodes));

        const blocchi = [...frammento.querySelectorAll('p, h2, h3, h4, li, blockquote, div.poesia, ul, ol')];
        blocchi.reverse().forEach((el) => {   // dai più interni
            while (el.lastChild?.nodeName === 'BR') el.lastChild.remove();
            const vuoto = !el.textContent.trim() && !el.querySelector('sup, img, li');
            if (vuoto) el.remove();
        });
        // A capo anche nel sorgente, dopo ogni <br>: le parole non si attaccano
        return [...frammento.children].map((el) => el.outerHTML.replace(/<br>/g, '<br>\n')).join('\n');
    }

    function leggiRighe(s, voci) {
        const html = (voci.length ? voci : ['']).map((v) => `<p>${v}</p>`).join('');
        return PM.DOMParser.fromSchema(s).parse(leggiHTML(html));
    }

    function scriviRighe(doc) {
        return [...serializza(doc.type.schema, doc.content).children]
            .map((p) => p.innerHTML.trim()).filter(Boolean);
    }


    // ===== Campo di testo breve =====

    // piu: una voce per riga (bibliografia). Restituisce la vista di ProseMirror
    function campoRicco(contenitore, voci, { piu = false, suCambio, suInvio, suFuoco, barra = false, etichetta } = {}) {
        const s = piu ? schemaRighe : schemaRiga;
        const grassetto = PM.toggleMark(s.marks.strong);
        const corsivo = PM.toggleMark(s.marks.em);
        const tasti = {
            'Mod-b': grassetto, 'Mod-i': corsivo,
            'Mod-z': PM.undo, 'Shift-Mod-z': PM.redo, 'Mod-y': PM.redo,
        };
        if (!piu) tasti.Enter = () => { suInvio?.(); return true; };

        let vista;
        if (barra) {
            const bottone = (testo, nome, comando) => h('button', {
                type: 'button', title: nome, class: `stile-${testo}`,
                onmousedown: (e) => { e.preventDefault(); comando(vista.state, vista.dispatch); vista.focus(); },
            }, testo);
            contenitore.append(h('div', { class: 'mini-barra' },
                bottone('B', 'Grassetto', grassetto), bottone('I', 'Corsivo', corsivo)));
        }

        vista = new PM.EditorView(contenitore, {
            state: PM.EditorState.create({
                doc: leggiRighe(s, piu ? voci : voci.slice(0, 1)),
                plugins: [PM.history(), PM.keymap(tasti), PM.keymap(PM.baseKeymap)],
            }),
            attributes: {
                class: piu ? 'campo-ricco righe' : 'campo-ricco', lang: 'it', spellcheck: 'true',
                role: 'textbox', 'aria-label': etichetta || '',
            },
            dispatchTransaction(tr) {
                this.updateState(this.state.apply(tr));
                if (tr.docChanged) suCambio?.();
                suFuoco?.(this);
            },
            handleDOMEvents: { focus: (v) => { suFuoco?.(v); return false; } },
            // In un campo di una sola riga, incollando più paragrafi li si unisce
            transformPasted: piu ? undefined : (pezzo) => {
                const inLinea = [];
                pezzo.content.descendants((n) => {
                    if (n.isTextblock) {
                        if (inLinea.length) inLinea.push(s.text(' '));
                        n.forEach((figlio) => inLinea.push(figlio));
                        return false;
                    }
                    if (n.isText) inLinea.push(n);
                    return true;
                });
                return new PM.Slice(PM.Fragment.from(inLinea), 0, 0);
            },
        });
        return vista;
    }


    // ===== Comandi =====

    function paragrafoDopo(pos, stato, dispatch) {
        if (dispatch) {
            const tr = stato.tr.insert(pos, T.paragraph.create());
            dispatch(tr.setSelection(PM.TextSelection.create(tr.doc, pos + 1)).scrollIntoView());
        }
        return true;
    }

    function aCapo(stato, dispatch) {
        if (!stato.selection.$from.parent.inlineContent) return false;
        if (dispatch) dispatch(stato.tr.replaceSelectionWith(T.hard_break.create()).scrollIntoView());
        return true;
    }

    function esciDalBlocco(stato, dispatch) {
        const { $from } = stato.selection;
        return $from.depth ? paragrafoDopo($from.after(1), stato, dispatch) : false;
    }

    function invio(stato, dispatch) {
        const { $from, empty } = stato.selection;
        if (stato.selection.node) return false;
        const blocco = $from.parent;
        const inFondo = $from.parentOffset === blocco.content.size;

        if (blocco.type === T.figure) return paragrafoDopo($from.after(), stato, dispatch);
        if (blocco.type === T.box_title) {
            dispatch?.(stato.tr.setSelection(PM.Selection.near(stato.doc.resolve($from.after()), 1)));
            return true;
        }
        if (blocco.type === T.blockquote || blocco.type === T.poesia) {
            // Invio va a capo; due volte in fondo si esce
            if (empty && inFondo && $from.nodeBefore?.type === T.hard_break) {
                if (dispatch) {
                    const tr = stato.tr.delete($from.pos - 1, $from.pos);
                    const dopo = tr.mapping.map($from.after());
                    tr.insert(dopo, T.paragraph.create());
                    dispatch(tr.setSelection(PM.TextSelection.create(tr.doc, dopo + 1)).scrollIntoView());
                }
                return true;
            }
            return aCapo(stato, dispatch);
        }
        // Invio su una riga vuota in fondo a un riquadro: si esce
        const riquadro = $from.depth > 1 && $from.node(-1).type === T.box ? $from.node(-1) : null;
        if (riquadro && empty && !blocco.content.size && riquadro.childCount > 2
            && $from.index(-1) === riquadro.childCount - 1) {
            if (dispatch) {
                const tr = stato.tr.delete($from.before(), $from.after());
                const dopo = tr.mapping.map($from.after(-1));
                tr.insert(dopo, T.paragraph.create());
                dispatch(tr.setSelection(PM.TextSelection.create(tr.doc, dopo + 1)).scrollIntoView());
            }
            return true;
        }
        return false;
    }

    // Il blocco in cui si trova il cursore, fra quelli che soddisfano la prova
    function antenato(stato, prova) {
        const { $from } = stato.selection;
        for (let d = $from.depth; d > 0; d--) {
            if (prova($from.node(d))) return { nodo: $from.node(d), pos: $from.before(d), profondita: d };
        }
        return null;
    }

    // Citazione, poesia, titoli. Più paragrafi scelti diventano un blocco solo, con gli a capo
    function cambiaBlocco(tipo, attributi) {
        return (stato, dispatch) => {
            const { $from, $to } = stato.selection;
            const giaCosi = $from.parent.type === tipo
                && (!attributi || $from.parent.attrs.level === attributi.level);
            if (giaCosi) return PM.setBlockType(T.paragraph)(stato, dispatch);

            const unisce = (tipo === T.blockquote || tipo === T.poesia)
                && !$from.sameParent($to) && $from.depth === 1 && $to.depth === 1;
            if (!unisce) return PM.setBlockType(tipo, attributi)(stato, dispatch);

            const da = $from.before(), a = $to.after();
            const pezzi = [];
            let soloTesto = true;
            stato.doc.slice(da, a).content.forEach((blocco) => {
                if (!blocco.isTextblock || blocco.type === T.figure) soloTesto = false;
                if (pezzi.length) pezzi.push(T.hard_break.create());
                blocco.forEach((figlio) => pezzi.push(figlio));
            });
            if (!soloTesto) return false;
            dispatch?.(stato.tr.replaceWith(da, a, tipo.create(null, pezzi)).scrollIntoView());
            return true;
        };
    }

    function cambiaElenco(tipo) {
        return (stato, dispatch, vista) => {
            const elenco = antenato(stato, (n) => n.type === T.bullet_list || n.type === T.ordered_list);
            if (!elenco) return PM.wrapInList(tipo)(stato, dispatch, vista);
            if (elenco.nodo.type === tipo) return PM.liftListItem(T.list_item)(stato, dispatch, vista);
            dispatch?.(stato.tr.setNodeMarkup(elenco.pos, tipo));
            return true;
        };
    }

    // Inserisce un blocco dopo quello del cursore (un paragrafo vuoto viene sostituito)
    function inserisciBlocco(vista, nodo) {
        const { selection } = vista.state;
        let tr = vista.state.tr;
        let pos;
        if (selection.node) {
            pos = selection.to;
            tr = tr.insert(pos, nodo);
        } else {
            const { $from } = selection;
            const primo = $from.node(1);
            if (primo.type === T.paragraph && !primo.content.size) {
                pos = $from.before(1);
                tr = tr.replaceWith(pos, $from.after(1), nodo);
            } else {
                // Un'immagine col cursore in mezzo al testo va davanti al blocco, che le gira attorno
                const davanti = nodo.type === T.figure && vista.state.doc.textBetween($from.pos, $from.end(1)) !== '';
                pos = davanti ? $from.before(1) : $from.after(1);
                tr = tr.insert(pos, nodo);
            }
        }
        const scelta = nodo.type === T.figure
            ? PM.NodeSelection.create(tr.doc, pos)
            : PM.Selection.near(tr.doc.resolve(pos + 2), 1);
        vista.dispatch(tr.setSelection(scelta).scrollIntoView());
        vista.focus();
    }

    // Il tratto di testo con una certa marcatura intorno al cursore
    function trattoMarcato(stato, tipo) {
        const { $from } = stato.selection;
        if (!$from.parent.inlineContent) return null;
        const base = $from.start();
        let corrente = null, trovato = null;
        $from.parent.forEach((figlio, offset) => {
            const marca = tipo.isInSet(figlio.marks);
            if (marca && corrente && corrente.marca.eq(marca)) corrente.a = base + offset + figlio.nodeSize;
            else corrente = marca ? { marca, da: base + offset, a: base + offset + figlio.nodeSize } : null;
            if (corrente && corrente.da <= $from.pos && $from.pos <= corrente.a) trovato = corrente;
        });
        return trovato;
    }


    // ===== Immagini =====

    const slug = (testo) => testo.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);

    const anteprime = new Map();   // nome → immagine caricata ora, non ancora pubblicata
    const indirizzoImmagine = (src) => anteprime.get(src.replace('../immagini/', '')) || src;
    const indirizzoGrezzo = (src) => {
        const { proprietario, repo, ramo } = window.Deposito.CONF;
        return `https://raw.githubusercontent.com/${proprietario}/${repo}/${ramo}/${src.replace('../', '')}`;
    };

    // Se il sito non l'ha ancora pubblicata, l'immagine si prende dal repository
    function mostraImmagine(img, src) {
        const indirizzo = indirizzoImmagine(src);
        if (img.dataset.src === indirizzo) return;
        img.dataset.src = indirizzo;
        img.onerror = () => { img.onerror = null; img.src = indirizzoGrezzo(src); };
        img.src = indirizzo;
    }

    const comeFile = (tela, tipo) => new Promise((risolvi) => tela.toBlob(risolvi, tipo, 0.8));

    // Riduce a 1400 px di larghezza (2200 di altezza) e comprime; restituisce byte ed estensione
    async function preparaImmagine(file) {
        const originale = async (estensione) => ({ byte: new Uint8Array(await file.arrayBuffer()), estensione, blob: file });
        if (file.type === 'image/gif') return originale('gif');

        const immagine = await createImageBitmap(file).catch(() => {
            throw new Error('Formato di immagine non supportato');
        });
        const scala = Math.min(1, 1400 / immagine.width, 2200 / immagine.height);
        const tela = document.createElement('canvas');
        tela.width = Math.round(immagine.width * scala);
        tela.height = Math.round(immagine.height * scala);
        const contesto = tela.getContext('2d');
        contesto.imageSmoothingQuality = 'high';
        contesto.drawImage(immagine, 0, 0, tela.width, tela.height);

        let blob = await comeFile(tela, 'image/webp');
        if (blob?.type !== 'image/webp') {   // Safari non sa scrivere WebP
            const punti = contesto.getImageData(0, 0, tela.width, tela.height).data;
            let trasparente = false;
            for (let i = 3; i < punti.length && !trasparente; i += 4) trasparente = punti[i] < 255;
            blob = await comeFile(tela, trasparente ? 'image/png' : 'image/jpeg');
        }
        const tipi = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/avif': 'avif' };
        // Se era già piccola e leggera si tiene l'originale
        if (scala === 1 && blob.size >= file.size && tipi[file.type]) return originale(tipi[file.type]);
        return { byte: new Uint8Array(await blob.arrayBuffer()), estensione: tipi[blob.type], blob };
    }

    // Scelta fra le immagini del sito o caricamento di una nuova. Restituisce il nome del file
    function scegliImmagine({ immagini, carica }) {
        const stato = h('p', { class: 'stato-caricamento', role: 'status' });
        let finestraAperta;
        const file = h('input', {
            type: 'file', accept: 'image/*', 'aria-label': 'Carica un file',
            onchange: async () => {
                if (!file.files[0]) return;
                stato.textContent = 'Caricamento…';
                file.disabled = true;
                try {
                    finestraAperta.chiudi(await carica(file.files[0]));
                } catch (errore) {
                    stato.textContent = errore.message;
                    file.disabled = false;
                    file.value = '';
                }
            },
        });
        const galleria = h('div', { class: 'galleria' }, [...immagini].sort().map((nome) => {
            const img = h('img', { alt: nome, loading: 'lazy' });
            mostraImmagine(img, `../immagini/${nome}`);
            return h('button', { type: 'button', title: nome, onclick: () => finestraAperta.chiudi(nome) }, img);
        }));
        finestraAperta = finestra({
            titolo: 'Immagine', classe: 'larga',
            contenuto: h('div', {}, file, stato, galleria),
            azioni: [{ testo: 'Annulla', valore: '' }],
        });
        return finestraAperta;
    }


    // ===== Note incollate da un programma di scrittura =====

    // Word, LibreOffice e Documenti (pagina esportata) scrivono il richiamo e il testo
    // della nota come due link che si puntano a vicenda: questo è il nome del secondo
    const NOTA_INCOLLATA = /#(_ftn\d+|_edn\d+|ftnt\d+|sd(?:foot|end)note\d+sym)$/;

    // Il blocco che contiene il testo di una nota, dato il link che torna al richiamo
    function bloccoNota(ritorno, richiamo) {
        const noto = ritorno.closest('div[id^="ftn"], div[id^="edn"], div[id^="sdfootnote"], div[id^="sdendnote"]');
        if (noto) return noto;
        const riga = ritorno.closest('p, li');
        const div = riga?.parentElement;
        // Documenti: un <div> senza nome per ogni nota
        return div?.tagName === 'DIV' && div.firstElementChild === riga && !div.contains(richiamo)
            && [...div.querySelectorAll('a[href*="#ftnt_ref"]')].length === 1 ? div : riga;
    }

    // Trasforma le note del testo incollato in note dell'editor. Un richiamo senza
    // il suo testo resta com'è: non si perde nulla
    function convertiNote(corpo) {
        const link = [...corpo.querySelectorAll('a')];
        const usati = new Set();
        for (const richiamo of link) {
            const nome = NOTA_INCOLLATA.exec(richiamo.getAttribute('href') || '')?.[1];
            const ritorno = nome && link.find((a) => (a.getAttribute('name') || a.id) === nome);
            const blocco = ritorno && bloccoNota(ritorno, richiamo);
            if (!blocco) continue;

            const copia = blocco.cloneNode(true);
            [...copia.querySelectorAll('a')].find((a) => (a.getAttribute('name') || a.id) === nome)?.remove();
            const righe = [...copia.querySelectorAll('p, li')];
            const html = (righe.length ? righe : [copia]).map((r) => r.innerHTML).join(' ');
            const testo = scriviRighe(leggiRighe(schemaRiga, [html]))[0]?.replace(/^(&nbsp;|\s)+/, '');
            if (!testo) continue;

            const nota = corpo.ownerDocument.createElement('sup');
            nota.className = 'nota-link';
            nota.dataset.nota = testo;
            // Si sostituisce anche l'eventuale apice che avvolge il solo richiamo
            let vecchio = richiamo;
            while (['SUP', 'SPAN'].includes(vecchio.parentElement.tagName)
                && vecchio.parentElement.textContent.trim() === richiamo.textContent.trim()) {
                vecchio = vecchio.parentElement;
            }
            vecchio.replaceWith(nota);
            usati.add(blocco);
        }
        usati.forEach((blocco) => blocco.remove());
        // La riga di separazione che Word mette sopra le note
        corpo.querySelectorAll('[style*="footnote-list"], [style*="endnote-list"]')
            .forEach((lista) => { if (!lista.textContent.trim()) lista.remove(); });
    }


    // ===== Il foglio dell'articolo =====

    const ICONE = {
        link: 'M10 14a4 4 0 0 0 6 .5l3-3a4 4 0 0 0-5.7-5.7l-1.5 1.5M14 10a4 4 0 0 0-6-.5l-3 3A4 4 0 0 0 10.7 18.2l1.5-1.5',
        puntato: 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01',
        numerato: 'M10 6h10M10 12h10M10 18h10M4 4.5h1V9M4 14.5h2l-2 3.5h2',
        annulla: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
        ripristina: 'm15 14 5-5-5-5M20 9H10a6 6 0 0 0 0 12h3',
    };

    const icona = (nome) => h('span', {
        innerHTML: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICONE[nome]}"/></svg>`,
    });

    // titolo, sottotitolo e testo dell'articolo. Restituisce leggi() e aggiorna()
    function creaFoglio({ barra, contesto, foglio, articolo, glossario, immagini, carica, caricaDocumento, suCambio, nuovoTermine }) {
        let testo, biblio, attivo;

        // ----- Intestazione -----
        const area = (valore, classe, etichetta) => {
            const el = h('textarea', {
                class: classe, rows: 1, placeholder: etichetta, 'aria-label': etichetta, value: valore,
                oninput: () => { adatta(el); suCambio(); },
                onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); testo.focus(); } },
            });
            return el;
        };
        const adatta = (el) => { el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px`; };
        const titolo = area(articolo.titolo, 'campo-titolo', 'Titolo');
        const sottotitolo = area(articolo.sottotitolo, 'campo-sottotitolo', 'Sottotitolo');

        const zonaTesto = h('div', { class: 'article-exit-wrapper' });
        const elencoNote = h('section', { class: 'footnotes' });
        const zonaBiblio = h('div', { class: 'biblio-content show' });

        foglio.append(h('article', { class: 'full-article' },
            h('header', { class: 'article-header' }, titolo, sottotitolo),
            zonaTesto,
            elencoNote,
            h('section', { class: 'bibliography-section' }, h('h3', {}, 'Bibliografia'), zonaBiblio)));

        // ----- Note -----
        async function apriNota(pos) {
            const nodo = testo.state.doc.nodeAt(pos);
            const zona = h('div');
            let campo;
            const chiusa = finestra({
                titolo: 'Nota', contenuto: zona,
                azioni: [{ testo: 'Elimina', valore: 'elimina', classe: 'pericolo' }, { testo: 'OK', valore: 'ok', classe: 'primario' }],
            });
            campo = campoRicco(zona, [nodo.attrs.html], { barra: true, etichetta: 'Testo della nota', suInvio: () => chiusa.chiudi('ok') });
            campo.focus();
            const scelta = await chiusa;
            const html = scriviRighe(campo.state.doc)[0] || '';
            campo.destroy();
            testo.dispatch(scelta === 'elimina' || !html
                ? testo.state.tr.delete(pos, pos + 1)
                : testo.state.tr.setNodeMarkup(pos, null, { html }));
            testo.focus();
        }

        function nuovaNota() {
            const pos = testo.state.selection.to;
            testo.dispatch(testo.state.tr.insert(pos, T.nota.create()));
            apriNota(pos);
        }

        function disegnaNote() {
            const note = [];
            testo.state.doc.descendants((n, pos) => { if (n.type === T.nota) note.push({ html: n.attrs.html, pos }); });
            elencoNote.replaceChildren(note.length ? h('ol', {}, note.map((n) =>
                h('li', {}, h('button', { type: 'button', class: 'voce-nota', onclick: () => apriNota(n.pos), innerHTML: n.html })))) : '');
        }

        // ----- Link e glossario -----
        async function apriLink() {
            const vista = attivo;
            const tipo = vista.state.schema.marks.link;
            const tratto = trattoMarcato(vista.state, tipo);
            const { from, to, empty } = vista.state.selection;
            const da = empty ? tratto.da : from, a = empty ? tratto.a : to;
            const campo = h('input', {
                type: 'url', 'aria-label': 'Indirizzo', placeholder: 'https://', value: tratto?.marca.attrs.href || '',
                onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); chiusa.chiudi('ok'); } },
            });
            const stato = h('p', { class: 'stato-caricamento', role: 'status' });
            const file = h('input', {
                type: 'file', accept: 'application/pdf,.pdf', hidden: true,
                onchange: async () => {
                    if (!file.files[0]) return;
                    scegli.disabled = true;
                    stato.textContent = 'Caricamento…';
                    try {
                        campo.value = await caricaDocumento(file.files[0]);
                        stato.textContent = '';
                    } catch (errore) {
                        stato.textContent = errore.message;
                    }
                    scegli.disabled = false;
                    file.value = '';
                },
            });
            const scegli = h('button', { type: 'button', onclick: () => file.click() }, 'Carica PDF');
            const chiusa = finestra({
                titolo: 'Link', contenuto: h('div', {}, campo, h('div', { class: 'larghezze' }, scegli), file, stato),
                azioni: [
                    ...(tratto ? [{ testo: 'Rimuovi', valore: 'rimuovi', classe: 'pericolo' }] : [{ testo: 'Annulla', valore: '' }]),
                    { testo: 'OK', valore: 'ok', classe: 'primario' },
                ],
            });
            const scelta = await chiusa;
            let indirizzo = campo.value.trim();
            if (scelta === 'ok' && indirizzo && !/^([a-z]+:|\/|\.\.?\/)/i.test(indirizzo)) indirizzo = `https://${indirizzo}`;
            if (scelta === 'ok' && indirizzo && !indirizzoLecito(indirizzo)) indirizzo = '';
            if (scelta === 'rimuovi' || (scelta === 'ok' && indirizzo)) {
                const tr = vista.state.tr.removeMark(da, a, tipo);
                if (scelta === 'ok') tr.addMark(da, a, tipo.create({ href: indirizzo }));
                vista.dispatch(tr);
            }
            vista.focus();
        }

        async function apriGlossario() {
            const tipo = schema.marks.term;
            const tratto = trattoMarcato(testo.state, tipo);
            const { from, to, empty } = testo.state.selection;
            const voci = glossario();

            if (tratto && (empty || (from >= tratto.da && to <= tratto.a))) {
                const nome = tratto.marca.attrs.term;
                const scelta = await finestra({
                    titolo: nome,
                    contenuto: h('div', { class: 'definizione', innerHTML: voci[nome] || '' }),
                    azioni: [{ testo: 'Rimuovi dal testo', valore: 'rimuovi', classe: 'pericolo' }, { testo: 'Chiudi', valore: '', classe: 'primario' }],
                });
                if (scelta === 'rimuovi') testo.dispatch(testo.state.tr.removeMark(tratto.da, tratto.a, tipo));
                testo.focus();
                return;
            }

            const scelto = testo.state.doc.textBetween(from, to, ' ').trim().toLowerCase();
            const cerca = h('input', {
                type: 'text', 'aria-label': 'Termine', placeholder: 'Termine', value: scelto,
                onkeydown: (e) => {
                    if (e.key !== 'Enter') return;
                    e.preventDefault();
                    if (!applica.disabled) chiusa.chiudi('ok');
                },
            });
            const lista = h('div', { class: 'termini' });
            const zonaDefinizione = h('div', {}, h('label', {}, 'Definizione'));
            const campo = campoRicco(zonaDefinizione, [''], { barra: true, etichetta: 'Definizione' });
            const nomeScelto = () => cerca.value.trim().toLowerCase();

            const chiusa = finestra({
                titolo: 'Glossario',
                contenuto: h('div', {}, cerca, lista, zonaDefinizione),
                azioni: [{ testo: 'Annulla', valore: '' }, { testo: 'Applica', valore: 'ok', classe: 'primario' }],
            });
            const applica = document.querySelector('dialog[open] .azioni .primario');
            const aggiorna = () => {
                const nome = nomeScelto();
                const esiste = Object.hasOwn(voci, nome);
                const trovati = Object.keys(voci).sort((a, b) => a.localeCompare(b, 'it'))
                    .filter((t) => esiste || !nome || t.includes(nome) || nome.includes(t));
                lista.replaceChildren(...trovati.map((t) => h('button', {
                    type: 'button', class: t === nome ? 'scelto' : '',
                    onclick: () => { cerca.value = t; aggiorna(); },
                }, t)));
                zonaDefinizione.hidden = esiste || !nome;
                applica.disabled = !nome || (!esiste && !campo.state.doc.textContent.trim());
            };
            campo.setProps({
                dispatchTransaction(tr) { this.updateState(this.state.apply(tr)); aggiorna(); },
            });
            cerca.addEventListener('input', aggiorna);
            aggiorna();

            const esito = await chiusa;
            const nome = nomeScelto();
            const definizione = scriviRighe(campo.state.doc)[0];
            campo.destroy();
            if (esito === 'ok' && nome) {
                if (!Object.hasOwn(voci, nome)) nuovoTermine(nome, definizione);
                testo.dispatch(testo.state.tr.addMark(from, to, tipo.create({ term: nome })));
            }
            testo.focus();
        }

        // ----- Immagini -----
        async function nuovaImmagine() {
            const nome = await scegliImmagine({ immagini: immagini(), carica });
            if (nome) inserisciBlocco(testo, T.figure.create({ src: `../immagini/${nome}`, align: 'center' }));
        }

        async function incollaImmagine(file, meta) {
            const avviso = window.Ui.avviso('Caricamento…', { durata: 0 });
            try {
                const nome = await carica(file);
                const figura = T.figure.create({ src: `../immagini/${nome}`, align: meta?.lato || 'center' });
                if (meta) {
                    const $qui = testo.state.doc.resolve(Math.min(meta.pos, testo.state.doc.content.size));
                    testo.dispatch(testo.state.tr.insert($qui.depth ? $qui.before(1) : $qui.pos, figura));
                } else {
                    inserisciBlocco(testo, figura);
                }
                avviso.remove();
            } catch (errore) {
                window.Ui.avviso(errore.message, { errore: true });
            }
        }

        function fileImmagine(dati) {
            // Word mette anche un'immagine del testo copiato: in quel caso vale il testo
            if (!dati || dati.types.includes('text/plain')) return null;
            return [...dati.files].find((f) => f.type.startsWith('image/'));
        }

        // ----- Spostare immagini e riquadri -----
        // Porta un blocco davanti alla posizione data (calcolata sul testo di adesso)
        function sposta(da, a, attributi) {
            const nodo = testo.state.doc.nodeAt(da);
            const tr = testo.state.tr.delete(da, da + nodo.nodeSize);
            const qui = tr.mapping.map(a);
            tr.insert(qui, nodo.type.create({ ...nodo.attrs, ...attributi }, nodo.content, nodo.marks));
            tr.setSelection(nodo.type === T.figure
                ? PM.NodeSelection.create(tr.doc, qui)
                : PM.Selection.near(tr.doc.resolve(qui + 2), 1));
            // Ogni spostamento si annulla da solo, anche se fatti uno subito dopo l'altro
            testo.dispatch(PM.closeHistory(tr));
            testo.focus();
        }

        function spostaDiUno(pos, verso) {
            const { doc } = testo.state;
            const i = doc.resolve(pos).index();
            if (verso < 0) {
                if (i) sposta(pos, pos - doc.child(i - 1).nodeSize);
            } else {
                const dopo = doc.maybeChild(i + 1);
                // Oltre il paragrafo vuoto in fondo non c'è niente
                if (!dopo || (i + 2 === doc.childCount && !dopo.content.size)) return;
                sposta(pos, pos + doc.child(i).nodeSize + dopo.nodeSize);
            }
            testo.nodeDOM(trovaContesto().pos).scrollIntoView({ block: 'nearest' });
        }

        // Dove finirebbe un'immagine lasciata in (x, y): accanto a quale blocco e da che lato
        function bersaglio(x, y, esclusa) {
            const area = testo.dom.getBoundingClientRect();
            const lato = x < area.left + area.width / 3 ? 'left' : x > area.right - area.width / 3 ? 'right' : 'center';
            let trovato = null, ultimo = null;
            testo.state.doc.forEach((blocco, pos) => {
                if (trovato || pos === esclusa) return;
                const el = testo.nodeDOM(pos);
                // Le immagini e i riquadri di lato non contano: accanto hanno già del testo
                if (getComputedStyle(el).float !== 'none') return;
                ultimo = { pos, blocco, r: el.getBoundingClientRect() };
                if (ultimo.r.bottom > y) trovato = ultimo;
            });
            const { pos, blocco, r } = trovato || ultimo;
            const dopo = lato === 'center' && y > r.top + r.height / 2;
            return { lato, area, pos: dopo ? pos + blocco.nodeSize : pos, y: dopo ? r.bottom : r.top };
        }

        // Trascinando un'immagine col mouse si vede dove andrà a finire
        function trascina(inizio, img, posizione, suAvvio) {
            let traccia = null, meta = null, giro = 0, x = inizio.clientX, y = inizio.clientY;
            const fine = new AbortController();
            const segui = () => {
                meta = bersaglio(x, y, posizione());
                const { lato, area } = meta;
                const largo = area.width * (lato === 'center' ? 0.8 : 0.35);
                const sinistra = { left: area.left, center: area.left + area.width * 0.1, right: area.right - largo }[lato];
                Object.assign(traccia.style, {
                    left: `${window.scrollX + sinistra}px`,
                    top: `${window.scrollY + meta.y}px`,
                    width: `${largo}px`,
                    height: lato === 'center' ? '4px' : `${largo * img.naturalHeight / img.naturalWidth || largo}px`,
                });
            };
            // Vicino ai bordi la pagina scorre
            const scorri = () => {
                const passo = y < 170 ? -12 : y > window.innerHeight - 60 ? 12 : 0;
                if (traccia && passo) {
                    window.scrollBy({ top: passo, behavior: 'instant' });
                    segui();
                }
                giro = requestAnimationFrame(scorri);
            };
            const chiudi = (posa) => {
                fine.abort();
                cancelAnimationFrame(giro);
                if (!traccia) return;
                traccia.remove();
                if (posa) sposta(posizione(), meta.pos, { align: meta.lato });
            };
            const ascolta = (dove, tipo, fai) => dove.addEventListener(tipo, fai, { signal: fine.signal });
            img.setPointerCapture(inizio.pointerId);
            ascolta(img, 'pointermove', (e) => {
                x = e.clientX;
                y = e.clientY;
                if (!traccia) {
                    if (Math.hypot(x - inizio.clientX, y - inizio.clientY) < 6) return;
                    suAvvio();
                    traccia = document.body.appendChild(h('div', { class: 'traccia-immagine' }));
                    giro = requestAnimationFrame(scorri);
                }
                segui();
            });
            ascolta(img, 'pointerup', () => chiudi(true));
            ascolta(img, 'pointercancel', () => chiudi(false));
            ascolta(document, 'keydown', (e) => { if (e.key === 'Escape') chiudi(false); });
        }

        // ----- Testo -----
        function vistaFigura(nodo, vista, posizione) {
            const img = h('img', { contenteditable: 'false', draggable: 'false' });
            const didascalia = h('figcaption', { class: 'article-figcaption', 'data-segnaposto': 'Didascalia' });
            const dom = h('figure', {}, img, didascalia);
            const disegna = (n) => {
                dom.className = `article-figure align-${n.attrs.align}${n.childCount ? '' : ' senza-didascalia'}`;
                img.alt = n.attrs.alt;
                mostraImmagine(img, n.attrs.src);
            };
            let trascinata = false;
            img.addEventListener('pointerdown', (e) => {
                trascinata = false;
                // Col dito si scorre la pagina: per spostare ci sono le frecce
                if (e.button !== 0 || e.pointerType === 'touch') return;
                e.preventDefault();
                trascina(e, img, posizione, () => { trascinata = true; });
            });
            img.addEventListener('click', () => {
                if (trascinata) return;
                vista.dispatch(vista.state.tr.setSelection(PM.NodeSelection.create(vista.state.doc, posizione())));
                vista.focus();
            });
            disegna(nodo);
            return {
                dom,
                contentDOM: didascalia,
                update: (n) => { if (n.type !== T.figure) return false; disegna(n); return true; },
                ignoreMutation: (m) => m.type !== 'selection' && !didascalia.contains(m.target),
            };
        }

        const tasti = {
            'Mod-z': PM.undo, 'Shift-Mod-z': PM.redo, 'Mod-y': PM.redo,
            'Mod-b': PM.toggleMark(schema.marks.strong),
            'Mod-i': PM.toggleMark(schema.marks.em),
            'Enter': PM.chainCommands(invio, PM.splitListItem(T.list_item)),
            'Shift-Enter': aCapo,
            'Mod-Enter': esciDalBlocco,
            'Tab': PM.sinkListItem(T.list_item),
            'Shift-Tab': PM.liftListItem(T.list_item),
        };

        // In fondo resta sempre un paragrafo in cui continuare a scrivere
        const paragrafoFinale = new PM.Plugin({
            appendTransaction: (_, __, stato) => (stato.doc.lastChild.type === T.paragraph
                ? null : stato.tr.insert(stato.doc.content.size, T.paragraph.create())),
        });

        let documento = leggiCorpo(articolo.corpo);
        if (documento.lastChild.type !== T.paragraph) {
            documento = documento.copy(documento.content.addToEnd(T.paragraph.create()));
        }

        testo = new PM.EditorView(zonaTesto, {
            state: PM.EditorState.create({
                doc: documento,
                plugins: [PM.history(), PM.keymap(tasti), PM.keymap(PM.baseKeymap),
                    PM.gapCursor(), PM.dropCursor(), paragrafoFinale],
            }),
            attributes: { class: 'article-body', lang: 'it', spellcheck: 'true', role: 'textbox', 'aria-label': 'Testo' },
            nodeViews: {
                figure: vistaFigura,
                nota: (nodo) => ({
                    dom: h('sup', { class: 'nota-link', contenteditable: 'false', title: testoSemplice(nodo.attrs.html) }),
                }),
            },
            dispatchTransaction(tr) {
                this.updateState(this.state.apply(tr));
                if (tr.docChanged) { disegnaNote(); suCambio(); }
                attivo = this;
                aggiornaBarra();
            },
            handleDOMEvents: { focus: (vista) => { attivo = vista; aggiornaBarra(); return false; } },
            handleClickOn(vista, pos, nodo, posNodo, evento, diretto) {
                if (nodo.type !== T.nota || !diretto) return false;
                apriNota(posNodo);
                return true;
            },
            handlePaste(vista, evento) {
                const file = fileImmagine(evento.clipboardData);
                if (file) incollaImmagine(file);
                return Boolean(file);
            },
            handleDrop(vista, evento) {
                const file = fileImmagine(evento.dataTransfer);
                if (!file) return false;
                evento.preventDefault();
                incollaImmagine(file, bersaglio(evento.clientX, evento.clientY));
                return true;
            },
            transformPastedHTML(html) {
                const corpo = leggiHTML(html);
                convertiNote(corpo);
                corpo.querySelectorAll('script, style, sup.nota-link:not([data-nota])').forEach((e) => e.remove());
                // Solo immagini che stanno sul sito
                corpo.querySelectorAll('img').forEach((img) => {
                    if (!(img.getAttribute('src') || '').startsWith('../immagini/')) img.remove();
                });
                corpo.querySelectorAll('blockquote, div.poesia').forEach((q) => {
                    const righe = q.querySelectorAll('p');
                    if (righe.length) q.innerHTML = [...righe].map((p) => p.innerHTML).join('<br>');
                });
                return corpo.innerHTML;
            },
        });

        biblio = campoRicco(zonaBiblio, articolo.bibliografia, {
            piu: true, etichetta: 'Bibliografia', suCambio,
            suFuoco: (vista) => { attivo = vista; aggiornaBarra(); },
        });

        // ----- Barra degli strumenti -----
        const nelTesto = () => attivo === testo;
        const comando = (c) => { c(attivo.state, attivo.dispatch.bind(attivo), attivo); attivo.focus(); };
        const marcaAttiva = (nome) => {
            const tipo = attivo.state.schema.marks[nome];
            const { from, to, empty, $from } = attivo.state.selection;
            return Boolean(empty
                ? tipo.isInSet(attivo.state.storedMarks || $from.marks())
                : attivo.state.doc.rangeHasMark(from, to, tipo));
        };
        const serveSelezione = (nome) => () => !attivo.state.selection.empty
            || Boolean(trattoMarcato(attivo.state, attivo.state.schema.marks[nome]));
        const dentro = (tipo) => () => nelTesto() && Boolean(antenato(testo.state, (n) => n.type === tipo));

        const stile = h('select', {
            'aria-label': 'Stile del paragrafo',
            onchange: () => {
                const livello = Number(stile.value);
                const c = livello ? cambiaBlocco(T.heading, { level: livello }) : PM.setBlockType(T.paragraph);
                c(testo.state, testo.dispatch.bind(testo));
                testo.focus();
            },
        }, h('option', { value: '0' }, 'Paragrafo'), h('option', { value: '2' }, 'Titolo'), h('option', { value: '3' }, 'Sottotitolo'));

        const pulsanti = [];
        function bottone(nome, contenuto, { esegui, acceso, possibile = nelTesto, classe = '' }) {
            const el = h('button', {
                type: 'button', title: nome, 'aria-label': nome, class: classe,
                onmousedown: (e) => e.preventDefault(),   // la selezione resta dov'è
                onclick: esegui,
            }, contenuto);
            pulsanti.push({ el, acceso, possibile });
            return el;
        }
        const separatore = () => h('span', { class: 'separatore' });

        barra.replaceChildren(
            stile,
            bottone('Grassetto', 'B', {
                esegui: () => comando(PM.toggleMark(attivo.state.schema.marks.strong)),
                acceso: () => marcaAttiva('strong'), possibile: () => true, classe: 'stile-B',
            }),
            bottone('Corsivo', 'I', {
                esegui: () => comando(PM.toggleMark(attivo.state.schema.marks.em)),
                acceso: () => marcaAttiva('em'), possibile: () => true, classe: 'stile-I',
            }),
            bottone('Link', icona('link'), { esegui: apriLink, acceso: () => marcaAttiva('link'), possibile: serveSelezione('link') }),
            separatore(),
            bottone('Elenco puntato', icona('puntato'), { esegui: () => comando(cambiaElenco(T.bullet_list)), acceso: dentro(T.bullet_list) }),
            bottone('Elenco numerato', icona('numerato'), { esegui: () => comando(cambiaElenco(T.ordered_list)), acceso: dentro(T.ordered_list) }),
            bottone('Citazione', 'Citazione', { esegui: () => comando(cambiaBlocco(T.blockquote)), acceso: dentro(T.blockquote) }),
            bottone('Poesia', 'Poesia', { esegui: () => comando(cambiaBlocco(T.poesia)), acceso: dentro(T.poesia) }),
            bottone('Riquadro', 'Riquadro', {
                esegui: () => inserisciBlocco(testo, T.box.create(null, [T.box_title.create(), T.paragraph.create()])),
                acceso: dentro(T.box), possibile: () => nelTesto() && !dentro(T.box)(),
            }),
            separatore(),
            bottone('Immagine', 'Immagine', { esegui: nuovaImmagine }),
            bottone('Nota', 'Nota', { esegui: nuovaNota, possibile: () => nelTesto() && testo.state.selection.$to.parent.inlineContent }),
            bottone('Glossario', 'Glossario', {
                esegui: apriGlossario, acceso: () => nelTesto() && marcaAttiva('term'),
                possibile: () => nelTesto() && serveSelezione('term')(),
            }),
            separatore(),
            bottone('Annulla', icona('annulla'), { esegui: () => comando(PM.undo), possibile: () => PM.undo(attivo.state) }),
            bottone('Ripristina', icona('ripristina'), { esegui: () => comando(PM.redo), possibile: () => PM.redo(attivo.state) }),
        );

        // ----- Comandi per l'immagine o il riquadro selezionati -----
        let contestoCorrente = '';

        function trovaContesto() {
            if (!nelTesto()) return null;
            const { selection } = testo.state;
            if (selection.node?.type === T.figure) return { nodo: selection.node, pos: selection.from };
            return antenato(testo.state, (n) => n.type === T.figure || n.type === T.box);
        }

        function modifica(pos, attributi) {
            const nodo = testo.state.doc.nodeAt(pos);
            const tr = testo.state.tr.setNodeMarkup(pos, null, { ...nodo.attrs, ...attributi });
            if (nodo.type === T.figure) tr.setSelection(PM.NodeSelection.create(tr.doc, pos));
            testo.dispatch(tr);
        }

        function disegnaContesto() {
            const trovato = trovaContesto();
            const chiave = trovato ? `${trovato.nodo.type.name}:${trovato.pos}` : '';

            if (chiave !== contestoCorrente) {
                contestoCorrente = chiave;
                contesto.replaceChildren();
                contesto.hidden = !trovato;
                if (!trovato) return;
                const { pos, nodo } = trovato;
                const figura = nodo.type === T.figure;
                const azione = (nome, esegui, classe) => h('button', {
                    type: 'button', class: classe, onmousedown: (e) => e.preventDefault(), onclick: esegui,
                }, nome);
                contesto.append(
                    h('span', { class: 'etichetta' }, figura ? 'Immagine' : 'Riquadro'),
                    ...[['left', 'Sinistra'], ['center', 'Centro'], ['right', 'Destra']].map(([valore, nome]) => {
                        const el = azione(nome, () => modifica(pos, { align: valore }));
                        el.dataset.align = valore;
                        return el;
                    }),
                    ...[[-1, '↑', 'Sposta su'], [1, '↓', 'Sposta giù']].map(([verso, segno, nome]) => {
                        const el = azione(segno, () => spostaDiUno(pos, verso));
                        el.title = nome;
                        el.setAttribute('aria-label', nome);
                        return el;
                    }),
                );
                if (figura) {
                    contesto.append(
                        h('input', {
                            type: 'text', class: 'testo-alternativo', placeholder: 'Testo alternativo',
                            'aria-label': 'Testo alternativo', value: nodo.attrs.alt,
                            oninput: (e) => modifica(pos, { alt: e.target.value }),
                        }),
                        azione('Sostituisci', async () => {
                            const nome = await scegliImmagine({ immagini: immagini(), carica });
                            if (nome) modifica(pos, { src: `../immagini/${nome}` });
                        }),
                        azione('Elimina', () => {
                            testo.dispatch(testo.state.tr.delete(pos, pos + testo.state.doc.nodeAt(pos).nodeSize));
                            testo.focus();
                        }, 'pericolo'),
                    );
                } else {
                    contesto.append(azione('Togli riquadro', () => {
                        const riquadro = testo.state.doc.nodeAt(pos);
                        const blocchi = [];
                        riquadro.forEach((figlio) => {
                            if (figlio.type !== T.box_title) blocchi.push(figlio);
                            else if (figlio.content.size) blocchi.push(T.paragraph.create(null, figlio.content));
                        });
                        testo.dispatch(testo.state.tr.replaceWith(pos, pos + riquadro.nodeSize, blocchi));
                        testo.focus();
                    }, 'pericolo'));
                }
            }
            if (trovato) {
                const nodo = testo.state.doc.nodeAt(trovato.pos);
                contesto.querySelectorAll('[data-align]').forEach((el) => {
                    el.classList.toggle('acceso', el.dataset.align === nodo.attrs.align);
                });
            }
        }

        function aggiornaBarra() {
            if (!testo || !biblio) return;
            for (const { el, acceso, possibile } of pulsanti) {
                el.disabled = !possibile();
                if (acceso) el.classList.toggle('acceso', !el.disabled && acceso());
            }
            const blocco = testo.state.selection.$from.parent;
            stile.disabled = !nelTesto();
            stile.value = blocco.type === T.heading ? String(blocco.attrs.level) : '0';
            // Mentre si scrive nel testo alternativo la barra del contesto non va toccata
            if (!contesto.contains(document.activeElement) || trovaContesto()) disegnaContesto();
        }

        attivo = testo;
        contesto.hidden = true;
        disegnaNote();
        aggiornaBarra();
        requestAnimationFrame(() => { adatta(titolo); adatta(sottotitolo); });

        return {
            leggi: () => ({
                titolo: titolo.value.trim(),
                sottotitolo: sottotitolo.value.trim(),
                corpo: scriviCorpo(testo.state.doc),
                bibliografia: scriviRighe(biblio.state.doc),
            }),
            titolo,
            scegliImmagine: () => scegliImmagine({ immagini: immagini(), carica }),
            distruggi: () => { testo.destroy(); biblio.destroy(); },
        };
    }

    return {
        leggiCorpo, scriviCorpo, leggiRighe, scriviRighe, schemaRiga, schemaRighe,
        campoRicco, creaFoglio, leggiHTML, testoSemplice, preparaImmagine,
        mostraImmagine, anteprime, slug,
    };
})();
