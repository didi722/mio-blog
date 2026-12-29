// Dai contenuti di _contenuti/ genera le pagine del sito: articoli/*.html,
// database.js e sitemap.xml. Non tocca il DOM, così gira anche in Node.
(function (radice, fabbrica) {
    if (typeof module === 'object' && module.exports) module.exports = fabbrica();
    else radice.Genera = fabbrica();
})(this, function () {
    'use strict';

    const SITO = 'https://davidetomio.it';
    // Va aumentata insieme a quella di index.html quando cambia style.css
    const VERSIONE_STILE = '12';
    const VERSIONE_SCRIPT = '10';
    // Oltre agli articoli veri e propri (senza sezione)
    const SEZIONI = { opinioni: 'Opinioni', letture: 'Letture' };

    const escHTML = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const escAttr = (t) => escHTML(t).replace(/"/g, '&quot;');

    // Inverso di come il browser scrive il valore di un attributo
    const daAttributo = (t) => t
        .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
        .replace(/&nbsp;/g, '\u00a0').replace(/&amp;/g, '&');

    const formattaData = (iso) => new Date(iso).toLocaleDateString('it-IT',
        { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

    const perData = (a, b) => a.data.localeCompare(b.data) || a.slug.localeCompare(b.slug);

    // I richiami nel testo prendono un numero progressivo; i testi vanno in fondo
    function numeraNote(corpo) {
        const note = [];
        const html = corpo.replace(/<sup class="nota-link" data-nota="([^"]*)"><\/sup>/g, (_, testo) => {
            note.push(daAttributo(testo));
            const n = note.length;
            return `<sup class="nota-link" id="ref${n}"><a href="#nota${n}">${n}</a></sup>`;
        });
        return { html, note };
    }

    function sezioneNote(note) {
        if (!note.length) return '';
        const voci = note.map((testo, i) => `<li id="nota${i + 1}">${testo}<a href="#ref${i + 1}">↩</a></li>`);
        return `<section class="footnotes">
<ol>
${voci.join('\n')}
</ol>
</section>
`;
    }

    function sezioneBibliografia(voci) {
        if (!voci || !voci.length) return '';
        return `<section class="bibliography-section">
    <button class="biblio-toggle" id="biblioToggle">
        Bibliografia <i class="fa-solid fa-chevron-down"></i>
    </button>
    <div class="biblio-content" id="biblioContent">
<ul>
${voci.map((v) => `<li>${v}</li>`).join('\n')}
</ul>
    </div>
</section>
`;
    }

    function pagina(slug, a) {
        const { html: corpo, note } = numeraNote(a.corpo);
        const titolo = escHTML(a.titolo);
        const descrizione = a.descrizione || a.sottotitolo || '';
        const copertina = a.copertina ? `../immagini/${escAttr(a.copertina)}` : '';
        const argomenti = a.argomenti.map((tag) =>
            `<a class="clickable-tag" href="../articoli?tag=${encodeURIComponent(tag.toLowerCase())}">${escHTML(tag)}</a>`
        ).join('');

        const sezione = SEZIONI[a.sezione] ? a.sezione : '';
        const elencoSezione = sezione ? `../articoli?sezione=${sezione}` : '../articoli';

        return `<!DOCTYPE html>
<!-- Generata dall'editor: le modifiche fatte a mano vengono sovrascritte -->
<html lang="it">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
    <title>${titolo} - Davide Tomio</title>
${descrizione ? `    <meta name="description" content="${escAttr(descrizione)}">\n` : ''}    <link rel="icon" href="${SITO}/immagini/logo.png" type="image/png">
    <link rel="canonical" href="${SITO}/articoli/${slug}">
    <link href="https://fonts.googleapis.com/css2?family=Josefin+Sans:ital,wght@0,300;0,400;0,700;1,400&display=swap" rel="stylesheet">
    <script>
        // Le animazioni di ingresso nascondono i contenuti solo se JavaScript funziona
        document.documentElement.classList.add('js');
        addEventListener('load', function () {
            if (!window.sitoAvviato) document.documentElement.classList.remove('js');
        });
    </script>
    <link rel="stylesheet" href="../style.css?v=${VERSIONE_STILE}">
    <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.1/css/all.min.css">
    <script defer src="https://cloud.umami.is/script.js" data-website-id="18b729fd-53b5-4d74-b93a-8829beae9207"></script>
</head>
<body>

<header class="main-header">
    <div class="header-content-brand">
        <div class="brand">
            <a href="../" class="logo-link">
                <h1>Davide Tomio</h1>
            </a>
            <p class="subtitle">Storico delle religioni</p>
        </div>

        <div id="header-sticky-title" class="sticky-title-container">
            <span class="sticky-title-text"></span>
        </div>
    </div>

    <div class="progress-container" style="position: absolute; bottom: 0; top: auto;">
        <div class="progress-bar" id="myBar"></div>
    </div>
</header>

<div class="header-controls">
    <a href="https://instagram.com/davide.tomio?igsh=YzZ0Y3F6OHpnOTlq" target="_blank" class="instagram-link-header">
        <i class="fa-brands fa-instagram"></i>
    </a>
    <div class="hamburger" id="hamburger">
        <span></span><span></span><span></span>
    </div>
</div>

<div id="trigger" class="trigger">
    <i class="fa-solid fa-bars-staggered"></i>
</div>

<nav class="side-menu" id="side-menu">
    <a href="../">Home</a>
    <a href="../articoli">Articoli</a>
    <a href="../chi-sono">Chi sono</a>
</nav>

<main>
    <article class="full-article" data-slug="${slug}"${sezione ? ` data-sezione="${sezione}"` : ''}>
        <nav class="breadcrumbs" aria-label="Percorso">
            <a href="../">Home</a>
            <i class="fa-solid fa-chevron-right"></i>
            <a href="${elencoSezione}">${SEZIONI[sezione] || 'Articoli'}</a>
            <i class="fa-solid fa-chevron-right"></i>
            <span class="current" id="breadcrumb-current">${titolo}</span>
        </nav>
        <header class="article-header reveal">
            <div class="article-header-top">
                <h1 id="main-title">${titolo}</h1>
                <p class="date" id="main-date">${formattaData(a.data)}</p>
            </div>
            <p class="article-subtitle" id="main-subtitle">${escHTML(a.sottotitolo || '')}</p>
        </header>

        <div class="featured-image reveal">
            <img id="main-image" src="${copertina}" alt="${escAttr(a.titolo)}">
        </div>

        <div class="article-meta-info reveal">
            <div class="reading-time-container">
                <span id="reading-time">Calcolo tempo di lettura...</span>
            </div>
        </div>

        <div class="article-exit-wrapper reveal">
            <div class="article-body">
${corpo}
<div id="end-of-content-marker"></div> </div>
        </div>
${sezioneNote(note)}${sezioneBibliografia(a.bibliografia)}
        <div class="article-tags-section">
            <span class="tags-label">Argomenti:</span>
            <div id="article-tags" class="tags-container">${argomenti}</div>
        </div>

        <div class="article-footer">
            <a href="../articoli" class="back-link">← Torna all'archivio</a>
        </div>
    </article>
</main>

<section class="related-articles reveal">
    <h3 class="related-title">Ti potrebbe interessare anche...</h3>
    <div id="related-posts-container" class="posts-grid">
    </div>
</section>

<div id="next-article-smart" class="next-article-container">
    <button id="close-next" class="close-next-btn">&times;</button>

    <a href="#" id="next-article-link" style="text-decoration: none; color: inherit; display: block;">
        <div class="next-article-content">
            <span class="next-label">Leggi un altro</span>
            <h3 id="next-article-title"></h3>
            <p id="next-article-excerpt"></p>
        </div>
    </a>
</div>

<footer>
    <div class="footer-content">
        <div class="footer-social">
            <a href="https://instagram.com/davide.tomio?igsh=YzZ0Y3F6OHpnOTlq" target="_blank">
                <i class="fa-brands fa-instagram instagram-icon-footer"></i> 
                Seguimi su Instagram!
            </a>
        </div>
        <p>&copy; 2026 Davide Tomio</p>
    </div>
</footer>

<div class="share-wrapper" id="shareWrapper">
    <div class="share-options" id="shareOptions">
        <a href="#" id="shareFB" title="Facebook" class="share-btn fb"><i class="fa-brands fa-facebook-f"></i></a>
        <a href="#" id="shareX" title="X (Twitter)" class="share-btn x-twitter"><i class="fa-brands fa-x-twitter"></i></a>
        <a href="#" id="shareIG" class="share-btn ig"><i class="fa-brands fa-instagram"></i></a>
        <a href="#" id="shareWA" title="WhatsApp" class="share-btn wa"><i class="fa-brands fa-whatsapp"></i></a>
        <a href="#" id="shareTG" title="Telegram" class="share-btn tg"><i class="fa-brands fa-telegram"></i></a>
        <a href="#" id="copyLink" title="Copia Link" class="share-btn copy"><i class="fa-solid fa-link"></i></a>
    </div>

    <div id="copy-notification" class="copy-notification">Link copiato negli appunti!</div>

    <button id="shareMain" class="share-main-btn" title="Condividi">
        <i class="fa-solid fa-share-nodes"></i>
    </button>
</div>

<button id="readingFloat" title="Cambia modalità">
    <i class="fa-solid fa-eye"></i>
</button>

<button id="backToTop" title="Torna su">
    <i class="fa-solid fa-arrow-up"></i>
</button>

<script src="../database.js?v=3"></script>
<script src="../script.js?v=${VERSIONE_SCRIPT}"></script>

<div id="cookie-banner" class="cookie-banner">
    <div class="cookie-content">
        <p><strong>Questo sito non vende la tua privacy</strong>. Non usiamo cookie di terze parti, ma solo cookie funzionali per migliorare l'esperienza dell'utente. «Non va bene che ogni nostro movimento, ogni emozione, parola e desiderio siano catalogati, manipolati e poi indirizzati verso un futuro già deciso per far guadagnare qualcuno» (Shoshana Zuboff, <i>Il Capitalismo della Sorveglianza</i>). Leggi la <a href="../cookies">Cookie Policy</a>.</p>
        <div class="cookie-buttons">
            <button id="accept-cookies" class="cookie-btn accept">Accetta cookie funzionali</button>
        </div>
    </div>
</div>

</body>
</html>
`;
    }

    // Posizione dell'immagine dentro il riquadro quadrato. r: parte visibile, in
    // frazioni dell'immagine (x, y = angolo; l, a = larghezza e altezza);
    // r = gradi di rotazione attorno al centro di quella parte
    function stileRitaglio(r) {
        if (!r) return '';
        const pc = (n) => `${Math.round(n * 1e4) / 100}%`;
        const rotazione = r.r
            ? `;transform-origin:${pc(r.x + r.l / 2)} ${pc(r.y + r.a / 2)};transform:rotate(${Number(r.r)}deg)`
            : '';
        return `width:${pc(1 / r.l)};height:${pc(1 / r.a)};left:${pc(-r.x / r.l)};top:${pc(-r.y / r.a)}${rotazione}`;
    }

    // La pagina Chi sono sta nella radice del sito, non in articoli/
    function chiSono(c) {
        const { html, note } = numeraNote(c.corpo.replace(/src="\.\.\/immagini\//g, 'src="immagini/'));
        const titolo = escHTML(c.titolo);

        return `<!DOCTYPE html>
<!-- Generata dall'editor: le modifiche fatte a mano vengono sovrascritte -->
<html lang="it">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
    <title>${titolo} - Davide Tomio</title>
    <link rel="icon" href="https://davidetomio.it/immagini/logo.png" type="image/png">
${c.descrizione ? `    <meta name="description" content="${escAttr(c.descrizione)}">\n` : ''}    <link rel="canonical" href="https://davidetomio.it/chi-sono">
    <link href="https://fonts.googleapis.com/css2?family=Josefin+Sans:ital,wght@0,300;0,400;0,700;1,400&display=swap" rel="stylesheet">
    <script>
        // Le animazioni di ingresso nascondono i contenuti solo se JavaScript funziona
        document.documentElement.classList.add('js');
        addEventListener('load', function () {
            if (!window.sitoAvviato) document.documentElement.classList.remove('js');
        });
    </script>
    <link rel="stylesheet" href="style.css?v=${VERSIONE_STILE}">
    <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.1/css/all.min.css">
    <script defer src="https://cloud.umami.is/script.js" data-website-id="18b729fd-53b5-4d74-b93a-8829beae9207"></script>
</head>
<body>

    <header class="main-header">
    <div class="header-content-brand">
        <div class="brand">
            <a href="./" class="logo-link">
                <h1>Davide Tomio</h1>
            </a>
            <p class="subtitle">Storico delle religioni</p>
        </div>
    </div>
</header>

<div id="cookie-banner" class="cookie-banner">
    <div class="cookie-content">
        <p><strong>Questo sito non vende la tua privacy</strong>. Non usiamo cookie di terze parti, ma solo cookie funzionali per migliorare l'esperienza dell'utente. «Non va bene che ogni nostro movimento, ogni emozione, parola e desiderio siano catalogati, manipolati e poi indirizzati verso un futuro già deciso per far guadagnare qualcuno» (Shoshana Zuboff, <i>Il Capitalismo della Sorveglianza</i>). Leggi la <a href="cookies">Cookie Policy</a>.</p>
        <div class="cookie-buttons">
            <button id="accept-cookies" class="cookie-btn accept">Accetta cookie funzionali</button>
        </div>
    </div>
</div>

<div class="header-controls">
    <a href="https://instagram.com/davide.tomio?igsh=YzZ0Y3F6OHpnOTlq" target="_blank" class="instagram-link-header">
        <i class="fa-brands fa-instagram"></i>
    </a>
    <div class="hamburger" id="hamburger">
        <span></span><span></span><span></span>
    </div>
</div>

<div id="trigger" class="trigger">
    <i class="fa-solid fa-bars-staggered"></i>
</div>

    <nav class="side-menu" id="side-menu">
        <a href="./">Home</a>
        <a href="articoli">Articoli</a>
        <a href="chi-sono">Chi sono</a>
    </nav>

    <main class="container chi-sono">
        <div class="ritratto"><img src="immagini/${escAttr(c.immagine)}" alt="Davide Tomio"${c.ritaglio ? ` style="${stileRitaglio(c.ritaglio)}"` : ''}></div>
        <div>
            <h2>${titolo}</h2>
            <div class="article-body">
${html}
            </div>
${sezioneNote(note)}        </div>
    </main>

    <footer>
        <div class="footer-content">
            <div class="footer-social">
                <a href="https://instagram.com/davide.tomio?igsh=YzZ0Y3F6OHpnOTlq" target="_blank">
                    <i class="fa-brands fa-instagram instagram-icon-footer"></i> 
                    Seguimi su Instagram!
                </a>
            </div>
            <p>&copy; 2026 Davide Tomio</p>
        </div>
    </footer>

    <script src="database.js?v=3"></script>
    <script src="script.js?v=${VERSIONE_SCRIPT}"></script>

</body>
</html>
`;
    }

    // articoli: [{ slug, ...contenuto }]; glossario: { termine: definizione }
    function database(articoli, glossario) {
        const visibili = articoli.filter((a) => a.visibile).sort(perData);
        const campo = (nome, valore) => `        ${nome}: ${JSON.stringify(valore)}`;
        const voci = visibili.map((a) => `    {
${[
            campo('titolo', a.titolo),
            campo('slug', a.slug),
            campo('dataISO', a.data),
            campo('anteprima', a.sottotitolo || ''),
            campo('immagine', a.copertina || ''),
            campo('tags', a.argomenti),
            ...(SEZIONI[a.sezione] ? [campo('sezione', a.sezione)] : []),
        ].join(',\n')}
    }`);
        const termini = Object.keys(glossario).sort((a, b) => a.localeCompare(b, 'it'))
            .map((t) => `    ${JSON.stringify(t)}: ${JSON.stringify(glossario[t])}`);

        return `// Generato dall'editor: le modifiche fatte a mano vengono sovrascritte
const ARCHIVIO_ARTICOLI = [
${voci.join(',\n')}
];

// Definizioni mostrate passando sui termini marcati con class="term" data-term="…"
const GLOSSARIO = {
${termini.join(',\n')}
};
`;
    }

    function sitemap(articoli) {
        const voce = (percorso, priorita) => `  <url>
    <loc>${SITO}/${percorso}</loc>
    <priority>${priorita}</priority>
  </url>`;
        const visibili = articoli.filter((a) => a.visibile).sort(perData);
        return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${[voce('', '1.0'), voce('articoli', '0.8'), voce('chi-sono', '0.5'), ...visibili.map((a) => voce(`articoli/${a.slug}`, '0.9'))].join('\n')}
</urlset>
`;
    }

    // Tutti i file generati: { percorso: contenuto }
    function file(articoli, glossario, paginaChiSono) {
        const risultato = {
            'database.js': database(articoli, glossario),
            'sitemap.xml': sitemap(articoli),
        };
        if (paginaChiSono) risultato['chi-sono.html'] = chiSono(paginaChiSono);
        articoli.filter((a) => a.visibile)
            .forEach((a) => { risultato[`articoli/${a.slug}.html`] = pagina(a.slug, a); });
        return risultato;
    }

    return { pagina, chiSono, stileRitaglio, database, sitemap, file, numeraNote, formattaData, escHTML, SEZIONI };
});
