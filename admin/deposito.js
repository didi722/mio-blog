// Il deposito dei contenuti è il repository GitHub del sito. La chiave per
// scriverci (un token) è salvata in chiave.json cifrata con nome utente e password.
window.Deposito = (function () {
    'use strict';

    const CONF = { proprietario: 'didi722', repo: 'mio-blog', ramo: 'main' };
    const API = `https://api.github.com/repos/${CONF.proprietario}/${CONF.repo}`;
    const ITERAZIONI = 600000;


    // ===== Cifratura =====

    function base64(byte) {
        let testo = '';
        for (let i = 0; i < byte.length; i += 0x8000) testo += String.fromCharCode(...byte.subarray(i, i + 0x8000));
        return btoa(testo);
    }

    const daBase64 = (testo) => Uint8Array.from(atob(testo.replace(/\s/g, '')), (c) => c.charCodeAt(0));

    async function derivaChiave(utente, password, sale, iterazioni) {
        const materiale = await crypto.subtle.importKey('raw',
            new TextEncoder().encode(`${utente.trim().toLowerCase()}\u0000${password}`), 'PBKDF2', false, ['deriveKey']);
        return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: sale, iterations: iterazioni, hash: 'SHA-256' },
            materiale, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    }

    async function cifra(utente, password, token) {
        const sale = crypto.getRandomValues(new Uint8Array(16));
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const chiave = await derivaChiave(utente, password, sale, ITERAZIONI);
        const dati = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, chiave, new TextEncoder().encode(token));
        return { v: 1, iterazioni: ITERAZIONI, sale: base64(sale), iv: base64(iv), dati: base64(new Uint8Array(dati)) };
    }

    // Lancia un errore se nome utente o password sono sbagliati
    async function decifra(utente, password, cassaforte) {
        const chiave = await derivaChiave(utente, password, daBase64(cassaforte.sale), cassaforte.iterazioni);
        const dati = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: daBase64(cassaforte.iv) },
            chiave, daBase64(cassaforte.dati));
        return new TextDecoder().decode(dati);
    }


    // ===== API di GitHub =====

    class ErroreGitHub extends Error {
        constructor(stato, messaggio) {
            super(messaggio);
            this.stato = stato;
        }
    }

    async function richiesta(token, percorso, { metodo = 'GET', corpo, accetta = 'application/vnd.github+json' } = {}) {
        // Solo intestazioni che GitHub accetta dalle pagine di altri siti (CORS)
        const intestazioni = { Accept: accetta };
        if (token) intestazioni.Authorization = `Bearer ${token}`;
        if (corpo) intestazioni['Content-Type'] = 'application/json';
        // Le risposte di GitHub restano in cache per un minuto: ogni lettura ha un indirizzo
        // diverso (l'opzione cache di fetch aggiunge intestazioni che Safari può far rifiutare)
        const unico = metodo === 'GET' ? `${percorso.includes('?') ? '&' : '?'}t=${Date.now()}` : '';
        const risposta = await fetch(API + percorso + unico, {
            method: metodo,
            headers: intestazioni,
            body: corpo && JSON.stringify(corpo),
        });
        if (!risposta.ok) {
            const dettaglio = await risposta.json().catch(() => ({}));
            throw new ErroreGitHub(risposta.status, dettaglio.message || risposta.statusText);
        }
        return accetta.includes('raw') ? risposta.text() : risposta.json();
    }

    // La cassaforte si legge senza token: il repository è pubblico
    async function leggiCassaforte() {
        try {
            return JSON.parse(await richiesta(null, `/contents/admin/chiave.json?ref=${CONF.ramo}`,
                { accetta: 'application/vnd.github.raw+json' }));
        } catch (errore) {
            if (errore.stato === 404) return null;
            // API irraggiungibile o limite di richieste: si prova la copia pubblicata
            const risposta = await fetch(`chiave.json?t=${Date.now()}`, { cache: 'no-store' });
            if (risposta.status === 404) return null;
            if (!risposta.ok) throw errore;
            return risposta.json();
        }
    }


    class Archivio {
        constructor(token) {
            this.token = token;
            this.letti = new Map();   // sha → testo (un contenuto con lo stesso sha non cambia mai)
            this.superato = null;     // il commit da cui è partito l'ultimo salvataggio
        }

        api(percorso, opzioni) {
            return richiesta(this.token, percorso, opzioni);
        }

        // Verifica che il token possa davvero scrivere, senza modificare nulla di visibile
        async puoScrivere() {
            await this.api('/git/blobs', { metodo: 'POST', corpo: { content: '', encoding: 'utf-8' } });
        }

        async ultimoCommit() {
            for (let tentativo = 1; ; tentativo++) {
                const { object } = await this.api(`/git/ref/heads/${CONF.ramo}`);
                // Subito dopo un salvataggio l'API può indicare ancora il commit precedente
                if (object.sha !== this.superato || tentativo >= 5) return object.sha;
                await new Promise((risolvi) => setTimeout(risolvi, 800));
            }
        }

        // Albero e sha di ogni file in un commit (senza argomento: l'ultimo del ramo)
        async testa(sha) {
            sha = sha || await this.ultimoCommit();
            const commit = await this.api(`/git/commits/${sha}`);
            const albero = await this.api(`/git/trees/${commit.tree.sha}?recursive=1`);
            if (albero.truncated) throw new Error('Il repository è troppo grande per essere letto per intero');
            return {
                commit: sha,
                albero: commit.tree.sha,
                file: new Map(albero.tree.filter((v) => v.type === 'blob').map((v) => [v.path, v.sha])),
            };
        }

        async leggi(sha) {
            if (!this.letti.has(sha)) {
                const blob = await this.api(`/git/blobs/${sha}`);
                this.letti.set(sha, new TextDecoder().decode(daBase64(blob.content)));
            }
            return this.letti.get(sha);
        }

        // Un solo commit con tutte le modifiche. `prepara(testa)` restituisce
        // { percorso: testo | Uint8Array | null (= elimina) } a partire dallo stato
        // più recente; se nel frattempo il ramo è cambiato si ricomincia.
        async pubblica(prepara, messaggio) {
            for (let tentativo = 1; ; tentativo++) {
                const testa = await this.testa();
                const voci = [];
                for (const [path, contenuto] of Object.entries(await prepara(testa))) {
                    const voce = { path, mode: '100644', type: 'blob' };
                    if (contenuto === null) {
                        if (testa.file.has(path)) voci.push({ ...voce, sha: null });
                    } else if (typeof contenuto === 'string') {
                        voci.push({ ...voce, content: contenuto });
                    } else {
                        const blob = await this.api('/git/blobs',
                            { metodo: 'POST', corpo: { content: base64(contenuto), encoding: 'base64' } });
                        voci.push({ ...voce, sha: blob.sha });
                    }
                }
                if (!voci.length) return testa.commit;

                const albero = await this.api('/git/trees',
                    { metodo: 'POST', corpo: { base_tree: testa.albero, tree: voci } });
                if (albero.sha === testa.albero) return testa.commit;

                // Rete di sicurezza: le pagine fisse del sito devono esserci ancora
                const radice = new Set((await this.api(`/git/trees/${albero.sha}`)).tree.map((v) => v.path));
                if (!['index.html', 'style.css', 'script.js', 'CNAME', 'admin'].every((p) => radice.has(p))) {
                    throw new Error('Salvataggio annullato: il sito risulterebbe incompleto');
                }

                const commit = await this.api('/git/commits',
                    { metodo: 'POST', corpo: { message: messaggio, tree: albero.sha, parents: [testa.commit] } });
                try {
                    await this.api(`/git/refs/heads/${CONF.ramo}`,
                        { metodo: 'PATCH', corpo: { sha: commit.sha, force: false } });
                    this.superato = testa.commit;
                    return commit.sha;
                } catch (errore) {
                    if (errore.stato !== 422 || tentativo >= 3) throw errore;
                }
            }
        }
    }

    return { CONF, Archivio, cifra, decifra, leggiCassaforte };
})();
