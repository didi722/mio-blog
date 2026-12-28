const ARCHIVIO_ARTICOLI = [
    {
        id: 1,
        titolo: "Donne, corpi",
        slug: "donne-corpi",
        dataISO: "2026-02-19",
        anteprima: "Come i discorsi sul corpo femminile hanno ispirato una religione giapponese",
        immagine: "donne-corpi.jpg", 
        tags: ["Giappone", "Donne", "Periodo Edo", "Corpo"]
    },
    {
        id: 2,
        titolo: "La religione è l'oppio dei popoli",
        slug: "religione-oppio-dei-popoli",
        dataISO: "2026-01-20",
        anteprima: "L'idea più nota (e malinterpretata) di Marx",
        immagine: "marx.png",
        tags: ["Filosofia", "Religione", "Marx"]
    },
    {
        id: 3,
        titolo: "Morire per salvarsi",
        slug: "samurai-terra-pura",
        dataISO: "2026-02-02",
        anteprima: "I samurai e il Buddhismo della Terra Pura",
        immagine: "samurai.jpg",
        tags: ["Giappone", "Buddhismo", "Samurai"]
    },
    
    {
        id: 4,
        titolo: "Il Libro tibetano dei morti",
        slug: "bar-do",
        dataISO: "2026-02-23",
        anteprima: "Vita, morte, rinascita, salvezza",
        immagine: "bardo.jpg",
        tags: ["Tibet", "Buddhismo", "Morte", "Testi sacri"]
    }, 
    
    {
        id: 5,
        titolo: "Mizuko kuyō: l'aborto è una colpa?",
        slug: "mizuko-kuyo",
        dataISO: "2026-05-07",
        anteprima: "Il rito funebre giapponese per i bambini abortiti",
        immagine: "mizuko-kuyo.jpg",
        tags: ["Giappone", "Buddhismo", "Morte", "Donne"]
    }, 
];

// Definizioni mostrate passando sui termini marcati con class="term" data-term="…"
const GLOSSARIO = {
    "neoconfucianesimo": "Revival culturale del Confucianesimo, fondamentale per la filosofia cinese dal XII-XIII secolo fino praticamente alla caduta dell'Impero cinese. Propone una visione razionale del mondo basata su principi morali e cosmologici che influenzano profondamente la società, la politica e la cultura. L'ordine, la gerarchia e la burocrazia sono alcuni degli accenti fondamentali del neoconfucianesimo.",
    "escatologia": "Dal greco 'éskhatos', 'ultimo': pensiero orientato alla fine dei tempi, alla destinazione ultima dell'uomo o del mondo, e, di conseguenza, alla sua possibilità di salvezza.",
    "shogunato": "Sistema politico con a capo un signore militare (<i>shōgun</i> 将軍) che detiene il potere effettivo, mentre l'imperatore rimane come figura simbolica.",
    "essoterico": "Dottrina o insegnamento accessibile, destinato a un pubblico ampio, di facile comprensione e interpretazione.",
    "esoterico": "Dottrina o insegnamento riservato a pochi iniziati, spesso caratterizzato da simbolismo complesso e significati nascosti, accessibile solo attraverso un percorso di apprendimento specifico.",
    "sincretismo": "Fusione di diversi insegnamenti religiosi, convivenza di più elementi differenti provenienti da diverse tradizioni di pensiero.",
    "mandala": "Cosmogramma, diagramma cosmico che rappresenta una geografia o una cartografia sacra. Raffigura divinità di diversa natura e ordini di importanza. In diverse tradizioni buddhiste, i mandala vengono usati come strumento di supporto alla meditazione dei monaci.",
    "sei regni": "Sei realtà in cui può avvenire la rinascita: tre positivi (degli dèi, dei semidèi, degli esseri umani) e tre negativi (degli animali, dei fantasmi, o un inferno). Più è positivo il regno, più è facile intraprendere un percorso di illuminazione e liberarsi dal ciclo samsarico.",
    "stūpa": "Tipologia di monumento già presente nel Buddhismo indiano, con lo scopo principale di conservare reliquie. La parte finale dello <i>stūpa</i>, stretta e lunga, è stata l’ispirazione architettonica per le pagode dell’Asia orientale.",
    "daimyō": "Titolo di signore feudale in epoca medievale e premoderna.",
    "bodhisattva": "Individuo che raggiunge l’illuminazione ma che, mosso da Compassione verso l’umanità, sceglie di rinunciare al Nirvana per aiutare gli altri esseri umani nel loro percorso di salvezza. L’emergere del concetto di bodhisattva è stato fondamentale per lo sviluppo del Buddhismo Mahāyāna, il troncone di interpretazione del messaggio di Buddha principalmente diffuso in Asia orientale. Esistono svariati bodhisattva diversi, che spesso vengono trattati alla stregua di vere e proprie divinità.",
    "psicopompo": "Dal greco ψυχοπομπóς, composta da <i>psyché</i>, “anima”, “spirito”, e <i>pompós</i>, “colui che manda”. Figura con il ruolo di accompagnatore dei defunti nell’aldilà, presente in diverse forme in varie cosmologie in giro per il mondo."
};
