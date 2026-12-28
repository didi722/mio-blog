// Piccoli mattoni dell'interfaccia: elementi, finestre, avvisi.
window.Ui = (function () {
    'use strict';

    const PROPRIETA = new Set(['value', 'checked', 'disabled', 'readOnly', 'htmlFor', 'innerHTML', 'textContent']);

    function h(tag, attributi, ...figli) {
        const el = document.createElement(tag);
        for (const [nome, valore] of Object.entries(attributi || {})) {
            if (valore === undefined || valore === null) continue;
            if (nome === 'class') el.className = valore;
            else if (nome.startsWith('on')) el.addEventListener(nome.slice(2), valore);
            else if (PROPRIETA.has(nome)) el[nome] = valore;
            else if (valore !== false) el.setAttribute(nome, valore === true ? '' : valore);
        }
        el.append(...figli.flat().filter((f) => f !== undefined && f !== null && f !== false));
        return el;
    }

    // Finestra modale. Promessa con il valore del pulsante scelto, null se chiusa con Esc
    function finestra({ titolo, contenuto, azioni = [], classe = '' }) {
        const dialogo = h('dialog', { class: `finestra ${classe}` },
            h('h2', {}, titolo),
            contenuto,
            h('div', { class: 'azioni' }, azioni.map((a) =>
                h('button', { type: 'button', class: a.classe, onclick: () => dialogo.close(a.valore) }, a.testo))));
        document.body.append(dialogo);
        const chiusa = new Promise((risolvi) => {
            dialogo.addEventListener('close', () => {
                dialogo.remove();
                risolvi(dialogo.returnValue || null);
            });
        });
        dialogo.addEventListener('mousedown', (e) => { if (e.target === dialogo) dialogo.close(); });
        dialogo.showModal();
        chiusa.chiudi = (valore) => dialogo.close(valore);
        return chiusa;
    }

    const conferma = (domanda, azione, classe = 'pericolo') => finestra({
        titolo: domanda,
        azioni: [{ testo: 'Annulla', valore: 'no' }, { testo: azione, valore: 'si', classe }],
    }).then((scelta) => scelta === 'si');

    let avvisoCorrente;
    function avviso(testo, { errore = false, durata = errore ? 7000 : 3500 } = {}) {
        avvisoCorrente?.remove();
        const el = h('div', { class: `avviso${errore ? ' errore' : ''}`, role: errore ? 'alert' : 'status' }, testo);
        avvisoCorrente = el;
        // Dentro l'eventuale finestra aperta, altrimenti resterebbe coperto
        (document.querySelector('dialog[open]') || document.body).append(el);
        if (durata) setTimeout(() => el.remove(), durata);
        return el;
    }

    return { h, finestra, conferma, avviso };
})();
