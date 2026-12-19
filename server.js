const express = require("express");
const http = require("http");
const https = require("https");
const path = require("path");
const WebSocket = require("ws");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const admin = require("firebase-admin");
const multer = require("multer");
const rateLimit = require("express-rate-limit");
const helmet = require("helmet");
const passport = require("passport");
const GoogleStrategy = require("passport-google-oauth20").Strategy;

const app = express();

function pulisciTesto(testo, massimo = 500) {
  if (typeof testo !== "string") return "";
  return testo.trim().replace(/[<>]/g, "").substring(0, massimo);
}

app.set("trust proxy", 1);

const ORIGINI_CONSENTITE = [
  "https://solfriniluca1.wixstudio.com",
  "https://solfriniluca1-wixstudio-com.filesusr.com",
  "https://42e717ea-cbc0-4eba-8835-505a4bbf635c.filesusr.com",
  "https://giochisocieta.com",
  "https://www.giochisocieta.com",
  "https://api.giochisocieta.com"
];

app.use(cors({
  origin: function (origin, callback) {
    if (!origin) return callback(null, true);
    if (ORIGINI_CONSENTITE.includes(origin)) return callback(null, true);
    console.log("CORS bloccato:", origin);
    callback(null, false);
  },
  credentials: true
}));

app.use(helmet({ crossOriginResourcePolicy: false, contentSecurityPolicy: false, frameguard: false }));
require('./public/Cluedo/collega.cjs')(app, richiediAuth, cookieParser, sonoBloccatiTraLoro, registraLogChat, caricaUtenteRealtimeLeggero);
app.use(express.json());
app.use(cookieParser());
const filePubblici = express.static(path.join(__dirname, "public"));
app.use((req, res, next) => {
  // Solo il gestore di Cluedo può pubblicare i file consentiti, anche con percorsi codificati.
  let percorso;
  try { percorso = path.posix.normalize(decodeURIComponent(req.path).replace(/\\/g, "/")); }
  catch { return res.sendStatus(400); }
  if (/^\/Cluedo(?:\/|$)/i.test(percorso)) return res.sendStatus(404);
  return filePubblici(req, res, next);
});
app.use(passport.initialize());

const server = http.createServer(app);
const wss = new WebSocket.Server({ server, maxPayload: 256 * 1024 });
const spettatori = require("./spettatori")({
  WebSocket,
  partitaContieneUtenteBloccato,
  leggiPreferenza: leggiPreferenzaSpettatori
});
const PORT = process.env.PORT || 3000;

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) throw new Error("JWT_SECRET mancante: impostala nelle variabili d'ambiente prima di avviare il server.");

const OPZIONI_COOKIE = {
  httpOnly: true,
  secure: true,
  sameSite: "none",
  path: "/",
  maxAge: 30 * 24 * 60 * 60 * 1000
};

const OPZIONI_RIMOZIONE_COOKIE = {
  httpOnly: OPZIONI_COOKIE.httpOnly,
  secure: OPZIONI_COOKIE.secure,
  sameSite: OPZIONI_COOKIE.sameSite,
  path: OPZIONI_COOKIE.path
};

const uploadAvatar = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 3 * 1024 * 1024 },
  fileFilter: (req, file, cb) => { if (!file.mimetype.startsWith("image/")) return cb(new Error("Il file deve essere un'immagine.")); cb(null, true); }
});

const limiteLogin = rateLimit({ windowMs: 15 * 60 * 1000, max: 10, message: { errore: "Troppi tentativi, riprova tra qualche minuto." }, standardHeaders: true, legacyHeaders: false });
const limiteContatti = rateLimit({ windowMs: 60 * 60 * 1000, max: 5, message: { errore: "Hai inviato troppe richieste, riprova più tardi." } });
const limiteMessaggiPrivati = rateLimit({ windowMs: 60 * 1000, max: 20, message: { errore: "Stai inviando messaggi troppo velocemente, rallenta un po'." } });
const limiteAmici = rateLimit({ windowMs: 10 * 60 * 1000, max: 30, message: { errore: "Troppe richieste di amicizia in poco tempo, rallenta un po'." } });
const limiteSegnalazioni = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 10,
  message: { errore: "Troppe segnalazioni in poco tempo. Riprova più tardi." },
  standardHeaders: true,
  legacyHeaders: false
});

// ===== FIREBASE ADMIN =====
let db = null;
let databasePronto = false;
try {
  const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
  admin.initializeApp({ credential: admin.credential.cert(serviceAccount), databaseURL: "https://giochi-societa-e8add-default-rtdb.europe-west1.firebasedatabase.app" });
  db = admin.database();
  console.log("Firebase Admin inizializzato correttamente.");
} catch (e) {
  console.error("ATTENZIONE: Firebase Admin NON inizializzato:", e.message);
}

app.get("/healthz", (req, res) => {
  res.status(200).json({ ok: true });
});

app.get("/readyz", (req, res) => {
  const pronto = Boolean(db && databasePronto);
  res.status(pronto ? 200 : 503).json({ ok: pronto });
});

// ===== LOG CHAT MODERAZIONE — CONSERVAZIONE MASSIMA 90 GIORNI =====
const DURATA_LOG_CHAT_MS = 90 * 24 * 60 * 60 * 1000;
const INTERVALLO_PULIZIA_LOG_CHAT_MS = 24 * 60 * 60 * 1000;

async function registraLogChat({ uid, nome, testo, ambito, stanza = null, partitaId = null }) {
  if (!db || !uid || !testo) return;

  const ref = db.ref(`logChat/${uid}`).push();
  await ref.set({
    id: ref.key,
    uid: String(uid),
    nome: pulisciTesto(String(nome || "Utente"), 30),
    testo: pulisciTesto(String(testo), 300),
    ambito: ambito === "partita" ? "partita" : "lobby",
    stanza: stanza ? pulisciTesto(String(stanza), 40) : null,
    partitaId: partitaId ? pulisciTesto(String(partitaId), 128) : null,
    data: Date.now()
  });
}

async function leggiLogChatUltimi90Giorni(uid) {
  if (!db || !uid) return [];
  const limite = Date.now() - DURATA_LOG_CHAT_MS;
  const snap = await db.ref(`logChat/${uid}`)
    .orderByChild("data")
    .startAt(limite)
    .once("value");

  const valore = snap.val() || {};
  return Object.values(valore)
    .filter(r => r && Number(r.data) >= limite)
    .sort((a, b) => Number(a.data || 0) - Number(b.data || 0));
}

async function pulisciLogChatScaduti() {
  if (!db) return;
  const limite = Date.now() - DURATA_LOG_CHAT_MS;

  try {
    const utentiSnap = await db.ref("logChat").once("value");
    const utenti = utentiSnap.val() || {};
    const aggiornamenti = {};

    for (const [uid, registri] of Object.entries(utenti)) {
      if (!registri || typeof registri !== "object") continue;
      for (const [id, registro] of Object.entries(registri)) {
        if (!registro || !Number.isFinite(Number(registro.data)) || Number(registro.data) < limite) {
          aggiornamenti[`logChat/${uid}/${id}`] = null;
        }
      }
    }

    if (Object.keys(aggiornamenti).length) {
      await db.ref().update(aggiornamenti);
      console.log(`Pulizia log chat: rimossi ${Object.keys(aggiornamenti).length} record scaduti.`);
    }
  } catch (errore) {
    console.error("Errore pulizia log chat 90 giorni:", errore.message);
  }
}

if (db) {
  setTimeout(() => pulisciLogChatScaduti().catch(() => {}), 15 * 1000);
  const timerPuliziaLogChat = setInterval(
    () => pulisciLogChatScaduti().catch(() => {}),
    INTERVALLO_PULIZIA_LOG_CHAT_MS
  );
  if (typeof timerPuliziaLogChat.unref === "function") timerPuliziaLogChat.unref();
}


function preparaGiocatoriPerFirebase(giocatori) {
  const risultato = {};
  for (const uid in giocatori) {
    risultato[uid] = {
      nome: giocatori[uid].nome,
      posizione: giocatori[uid].posizione,
      turniSaltati: giocatori[uid].turniSaltati,
      tiriRealiEffettuati: numeroTiriRealiEffettuati(giocatori[uid])
    };
  }
  return risultato;
}

async function salvaPartita(partita) {
  if (!db) return;
  await db.ref("partite/" + partita.id).set({
    id: partita.id,
    stanza: partita.stanza,
    creatore: partita.creatore,
    creatoDa: partita.creatoDa,
    tempo: partita.tempo,
    modalita: partita.modalita,
    classificata: partita.classificata !== false,
    maxGiocatori: partita.maxGiocatori,
    chatAttiva: partita.chatAttiva !== false,
    mediaAttiva: partita.mediaAttiva === true,
    fase: partita.fase || "in_corso",
    giocatori: preparaGiocatoriPerFirebase(partita.giocatori),
    ordineGiocatori: partita.ordineGiocatori || [],
    turnoAttuale: partita.turnoAttuale || 0,
    punteggiOrdineIniziale: partita.punteggiOrdineIniziale || null,
    ordineDeterminazione: partita.ordineDeterminazione || [],
    risultatiDeterminazione: partita.risultatiDeterminazione || {},
    codaDeterminazione: partita.codaDeterminazione || [],
    turnoInCorsoDeterminazione: partita.turnoInCorsoDeterminazione || null,
    gruppoSpareggioAttuale: partita.gruppoSpareggioAttuale || null,
    iniziata: partita.iniziata === true,
    iniziataIl: partita.iniziataIl || null,
    tiriEffettuatiNelTurno: Number(partita.tiriEffettuatiNelTurno || 0),
    tiriConsentitiNelTurno: Number(partita.tiriConsentitiNelTurno || 1),
    tempoInizioTurno: partita.tempoInizioTurno || null,
    scadenzaTurno: partita.scadenzaTurno || null,
    aggiornataIl: Date.now()
  });
}
async function caricaPartite() { if (!db) return {}; const snap = await db.ref("partite").once("value"); return snap.val() || {}; }
async function aggiornaStatoPartita(partitaId, dati) { if (!db) return; await db.ref("partite/" + partitaId).update({ ...dati, aggiornataIl: Date.now() }); }
async function rimuoviPartita(nomeStanza, partitaId) {
  if (stanze[nomeStanza]) {
    const p = stanze[nomeStanza].partite[partitaId];
    if (p) fermaTimerTurno(p);
    spettatori.termina(p);
    delete stanze[nomeStanza].partite[partitaId];

    // La Lobby deve vedere sparire il tavolo subito: Firebase viene pulito
    // dopo, senza tenere bloccato l'aggiornamento WebSocket dell'interfaccia.
    inviaListaPartite(nomeStanza);
    inviaConteggioStanze();
  }
  if (db) {
    try { await db.ref("partite/" + partitaId).remove(); }
    catch (e) { console.error("Errore rimozione partita da Firebase:", e.message); }
  }
}

// ===== ELO E BADGE =====
const ELO_INIZIALE = 1500;
const ELO_K = 32;
const SOGLIA_VELOCISTA_SECONDI = 300;

function ottieniElo(utente) {
  const elo = Number(utente && utente.elo);
  return Number.isFinite(elo) ? Math.round(elo) : ELO_INIZIALE;
}

function probabilitaVittoriaElo(eloA, eloB) {
  return 1 / (1 + Math.pow(10, (eloB - eloA) / 400));
}

function calcolaNuovoElo(elo, eloAvversari, risultatoMedio) {
  if (!Array.isArray(eloAvversari) || eloAvversari.length === 0) {
    return Math.max(100, Math.round(elo));
  }

  const aspettativaMedia = eloAvversari.reduce(
    (somma, eloAvversario) => somma + probabilitaVittoriaElo(elo, eloAvversario),
    0
  ) / eloAvversari.length;

  return Math.max(
    100,
    Math.round(elo + ELO_K * (risultatoMedio - aspettativaMedia))
  );
}

function calcolaBadge(utente) {
  const badge = [];
  const vinte = utente.partiteVinte || 0;
  const giocate = utente.partiteGiocate || 0;
  const elo = ottieniElo(utente);
  const streakMax = utente.streakVittorieMassima || 0;
  const vittoriaVeloce = utente.vittoriaPiuVeloceSecondi;

  if (vinte >= 10) badge.push({ icona: "🥉", nome: "Prime 10 vittorie" });
  if (giocate >= 100) badge.push({ icona: "🥈", nome: "100 partite giocate" });
  if (elo >= 1600) badge.push({ icona: "🥇", nome: "1600 ELO" });
  if (streakMax >= 20) badge.push({ icona: "👑", nome: "20 vittorie consecutive" });
  if (vittoriaVeloce != null && vittoriaVeloce < SOGLIA_VELOCISTA_SECONDI) {
    badge.push({ icona: "🏃", nome: "Velocista" });
  }
  return badge;
}

function idConversazione(uidA, uidB) { return [uidA, uidB].sort().join("_"); }

async function concludiPartita(partita, vincitoreUid, nomeStanza, elencoPartecipanti, escludiUid) {
  if (!db) return;

  try {
    const partecipanti = elencoPartecipanti || (partita.ordineGiocatori || []).map(id => ({
      uid: id,
      nome: partita.giocatori[id] ? partita.giocatori[id].nome : "?"
    }));
    const esclusi = escludiUid || new Set();
    const partitaClassificata = partita.classificata !== false;
    const durataSecondi = partita.iniziataIl
      ? Math.round((Date.now() - partita.iniziataIl) / 1000)
      : null;
    const nomeVincitore = (partecipanti.find(p => p.uid === vincitoreUid) || {}).nome || null;
    const profili = [];

    for (const partecipante of partecipanti) {
      if (esclusi.has(partecipante.uid)) continue;
      const utente = (await db.ref("utenti/" + partecipante.uid).once("value")).val();
      if (!utente) continue;
      profili.push({
        uid: partecipante.uid,
        nome: partecipante.nome || utente.nickname || "?",
        utente,
        eloPrima: ottieniElo(utente)
      });
    }

    const aggiornamentiElo = new Map();

    for (const profilo of profili) {
      const eloAvversari = profili
        .filter(altro => altro.uid !== profilo.uid)
        .map(altro => altro.eloPrima);
      const risultato = profilo.uid === vincitoreUid ? 1 : 0;
      const eloDopo = partitaClassificata
        ? calcolaNuovoElo(profilo.eloPrima, eloAvversari, risultato)
        : profilo.eloPrima;

      aggiornamentiElo.set(profilo.uid, {
        eloPrima: profilo.eloPrima,
        eloDopo,
        variazione: eloDopo - profilo.eloPrima
      });
    }

    for (const profilo of profili) {
      const utente = profilo.utente;
      const risultatoElo = aggiornamentiElo.get(profilo.uid);
      const aggiornamenti = {
        elo: risultatoElo ? risultatoElo.eloDopo : profilo.eloPrima,
        partiteGiocate: admin.database.ServerValue.increment(1)
      };

      if (profilo.uid === vincitoreUid) {
        const nuovoStreak = (utente.streakVittorieAttuale || 0) + 1;
        aggiornamenti.partiteVinte = admin.database.ServerValue.increment(1);
        aggiornamenti.streakVittorieAttuale = nuovoStreak;
        aggiornamenti.streakVittorieMassima = Math.max(
          utente.streakVittorieMassima || 0,
          nuovoStreak
        );

        if (
          durataSecondi !== null &&
          (utente.vittoriaPiuVeloceSecondi == null || durataSecondi < utente.vittoriaPiuVeloceSecondi)
        ) {
          aggiornamenti.vittoriaPiuVeloceSecondi = durataSecondi;
        }
      } else {
        aggiornamenti.streakVittorieAttuale = 0;
      }

      await db.ref("utenti/" + profilo.uid).update(aggiornamenti);
    }

    const risultatiElo = {};
    for (const profilo of profili) {
      const risultatoElo = aggiornamentiElo.get(profilo.uid);
      risultatiElo[profilo.uid] = {
        nome: profilo.nome,
        eloPrima: risultatoElo ? risultatoElo.eloPrima : profilo.eloPrima,
        eloDopo: risultatoElo ? risultatoElo.eloDopo : profilo.eloPrima,
        variazione: risultatoElo ? risultatoElo.variazione : 0
      };
    }

    await db.ref("storicoPartite").push().set({
      data: Date.now(),
      stanza: nomeStanza,
      vincitoreUid,
      vincitoreNome: nomeVincitore,
      durataSecondi,
      classificata: partitaClassificata,
      risultatiElo,
      partecipanti
    });
  } catch (e) {
    console.error("Errore conclusione partita ELO:", e.message);
  }
}

// ===== TOKEN =====
function creaToken(uid, nickname, ruolo) { return jwt.sign({ uid, nickname, ruolo }, JWT_SECRET, { expiresIn: "30d" }); }
function verificaToken(token) { if (!token) return null; try { return jwt.verify(token, JWT_SECRET); } catch (e) { return null; } }
function estraiTokenHeader(req) {
  const header = typeof req.headers.authorization === "string"
    ? req.headers.authorization.trim()
    : "";

  if (header) {
    const bearer = /^Bearer +(\S+)$/i.exec(header);
    return bearer ? bearer[1] : null;
  }

  if (req.cookies && typeof req.cookies.token === "string" && req.cookies.token) {
    return req.cookies.token;
  }

  return null;
}
function estraiTokenDaCookieHeader(cookieHeaderGrezzo) {
  if (!cookieHeaderGrezzo) return null;
  const parti = cookieHeaderGrezzo.split(";").map(p => p.trim());
  for (const parte of parti) {
    const idx = parte.indexOf("=");
    if (idx === -1) continue;
    if (parte.substring(0, idx) === "token") return decodeURIComponent(parte.substring(idx + 1));
  }
  return null;
}
// Verifica l'accesso senza confondere la disattivazione volontaria
// (accediDiNuovo) con ban e sospensioni amministrative (stato).
async function verificaStatoAccessoAccount(uid) {
  if (!db) {
    return {
      ok: false,
      status: 503,
      codice: "SERVIZIO_NON_DISPONIBILE",
      errore: "Servizio account non disponibile."
    };
  }

  if (typeof uid !== "string" || !uid) {
    return {
      ok: false,
      status: 401,
      codice: "SESSIONE_NON_VALIDA",
      errore: "Sessione non valida. Effettua nuovamente il login."
    };
  }

  const [emailSnap, accessoSnap, statoSnap, sospesoFinoSnap] = await Promise.all([
    db.ref("utenti/" + uid + "/email").once("value"),
    db.ref("utenti/" + uid + "/accediDiNuovo").once("value"),
    db.ref("utenti/" + uid + "/stato").once("value"),
    db.ref("utenti/" + uid + "/sospesoFino").once("value")
  ]);

  if (!emailSnap.exists()) {
    return {
      ok: false,
      status: 401,
      codice: "ACCOUNT_NON_DISPONIBILE",
      errore: "Account non disponibile. Effettua nuovamente il login."
    };
  }

  if (accessoSnap.val() === false) {
    return {
      ok: false,
      status: 403,
      codice: "ACCOUNT_DISATTIVATO",
      errore: "Account disattivato. Contatta l'assistenza per richiedere la riattivazione."
    };
  }

  const stato = statoSnap.val();

  if (stato === "bannato") {
    return {
      ok: false,
      status: 403,
      codice: "ACCOUNT_BANNATO",
      errore: "Il tuo account è stato bannato."
    };
  }

  if (stato === "sospeso" && Number(sospesoFinoSnap.val()) > Date.now()) {
    return {
      ok: false,
      status: 403,
      codice: "ACCOUNT_SOSPESO",
      errore: "Il tuo account è sospeso."
    };
  }

  return { ok: true };
}

async function richiediAuth(req, res, next) {
  const dati = verificaToken(estraiTokenHeader(req));

  if (!dati) {
    return res.status(401).json({
      errore: "Devi effettuare il login."
    });
  }

  try {
    const controllo = await verificaStatoAccessoAccount(dati.uid);

    if (!controllo.ok) {
      if (controllo.status === 401 || controllo.status === 403) {
        res.clearCookie("token", OPZIONI_RIMOZIONE_COOKIE);
      }

      return res.status(controllo.status).json({
        codice: controllo.codice,
        errore: controllo.errore
      });
    }

    req.utente = dati;
    return next();

  } catch (errore) {
    console.error("Errore verifica accesso account:", errore);

    return res.status(503).json({
      errore: "Impossibile verificare lo stato dell'account."
    });
  }
}

async function richiediAdmin(req, res, next) {
  const dati = verificaToken(estraiTokenHeader(req));

  if (!dati) {
    return res.status(401).json({
      errore: "Devi effettuare il login."
    });
  }

  if (dati.ruolo !== "admin") {
    return res.status(403).json({
      errore: "Accesso riservato agli amministratori."
    });
  }

  try {
    const controllo = await verificaStatoAccessoAccount(dati.uid);

    if (!controllo.ok) {
      if (controllo.status === 401 || controllo.status === 403) {
        res.clearCookie("token", OPZIONI_RIMOZIONE_COOKIE);
      }

      return res.status(controllo.status).json({
        codice: controllo.codice,
        errore: controllo.errore
      });
    }

    req.utenteAdmin = dati;
    return next();

  } catch (errore) {
    console.error("Errore verifica accesso amministratore:", errore);

    return res.status(503).json({
      errore: "Impossibile verificare lo stato dell'account."
    });
  }
}
async function trovaUtentePerEmail(emailLower) {
  const snap = await db.ref("utenti").orderByChild("emailLower").equalTo(emailLower).once("value");
  if (!snap.exists()) return null;
  const val = snap.val(); const uid = Object.keys(val)[0];
  return { uid, ...val[uid] };
}
async function trovaUtentePerGoogleId(googleId) {
  if (!db || !googleId) return null;
  const snap = await db.ref("utenti").orderByChild("googleId").equalTo(googleId).once("value");
  if (!snap.exists()) return null;
  const val = snap.val();
  const uid = Object.keys(val)[0];
  return { uid, ...val[uid] };
}
async function trovaUtentePerNickname(nicknameLower) {
  const snap = await db.ref("utenti").orderByChild("nicknameLower").equalTo(nicknameLower).once("value");
  if (!snap.exists()) return null;
  const val = snap.val(); const uid = Object.keys(val)[0];
  return { uid, ...val[uid] };
}
async function statoAmicizia(mioUid, altroUid) {
  if (mioUid === altroUid) return "se_stesso";
  const [snapAmici, snapInviata, snapRicevuta] = await Promise.all([
    db.ref(`utenti/${mioUid}/amici/${altroUid}`).once("value"),
    db.ref(`utenti/${mioUid}/richiesteInviate/${altroUid}`).once("value"),
    db.ref(`utenti/${mioUid}/richiesteRicevute/${altroUid}`).once("value")
  ]);
  if (snapAmici.exists()) return "amici";
  if (snapInviata.exists()) return "richiesta_inviata";
  if (snapRicevuta.exists()) return "richiesta_ricevuta";
  return "nessuno";
}


// ===== BLOCCHI / NEMICI =====
// Il blocco è creato da un utente, ma gli effetti di interazione sono reciproci:
// se A blocca B, A e B non possono scriversi, invitarsi o stare nella stessa partita.
const CACHE_BLOCCHI_TTL_MS = 60 * 1000;
const cacheBlocchi = new Map();

function chiaveCoppiaBlocco(uidA, uidB) {
  return [String(uidA || ""), String(uidB || "")].sort().join("::");
}

function invalidaCacheBlocco(uidA, uidB) {
  cacheBlocchi.delete(chiaveCoppiaBlocco(uidA, uidB));
}

async function statoBloccoTra(mioUid, altroUid) {
  if (!db || !mioUid || !altroUid || mioUid === altroUid) return "nessuno";

  const [mioVersoAltro, altroVersoMe] = await Promise.all([
    db.ref(`blocchi/${mioUid}/${altroUid}`).once("value"),
    db.ref(`blocchi/${altroUid}/${mioUid}`).once("value")
  ]);

  if (mioVersoAltro.exists()) return "bloccato_da_me";
  if (altroVersoMe.exists()) return "mi_ha_bloccato";
  return "nessuno";
}

async function sonoBloccatiTraLoro(uidA, uidB) {
  if (!db || !uidA || !uidB || uidA === uidB) return false;

  const chiave = chiaveCoppiaBlocco(uidA, uidB);
  const ora = Date.now();
  const cached = cacheBlocchi.get(chiave);

  if (cached && ora - cached.lettoIl < CACHE_BLOCCHI_TTL_MS) {
    return cached.bloccati;
  }

  const [ab, ba] = await Promise.all([
    db.ref(`blocchi/${uidA}/${uidB}`).once("value"),
    db.ref(`blocchi/${uidB}/${uidA}`).once("value")
  ]);

  const bloccati = ab.exists() || ba.exists();
  cacheBlocchi.set(chiave, { bloccati, lettoIl: ora });
  return bloccati;
}

async function partitaContieneUtenteBloccato(partita, uid) {
  if (!partita || !uid) return false;

  const altriUid = Object.keys(partita.giocatori || {})
    .filter(altroUid => altroUid !== uid);

  if (!altriUid.length) return false;

  // I controlli sono indipendenti: eseguirli in parallelo evita una
  // sequenza di letture Firebase che, con più giocatori, poteva durare secondi.
  const risultati = await Promise.all(
    altriUid.map(altroUid => sonoBloccatiTraLoro(uid, altroUid))
  );

  return risultati.some(Boolean);
}

const URL_SERVER_PUBBLICO =
  String(process.env.PUBLIC_SERVER_URL || "https://api.giochisocieta.com")
    .replace(/\/$/, "");

function creaUrlAvatarRealtime(uid, avatarPresente, avatarVersione) {
  if (!avatarPresente || !uid) return null;
  const versione = Math.max(1, Number(avatarVersione) || 1);
  return URL_SERVER_PUBBLICO +
    "/api/avatar/" +
    encodeURIComponent(String(uid)) +
    "?v=" +
    encodeURIComponent(String(versione));
}

async function caricaUtenteRealtimeLeggero(uid, nicknameFallback = "Utente") {
  if (!db || !uid) return null;

  const refUtente = db.ref("utenti/" + uid);

  // Leggiamo solo i campi necessari alla presenza realtime. In precedenza
  // veniva scaricato l'intero /utenti/{uid}, compresi avatar base64 e dati
  // annidati non utili al WebSocket.
  const [
    snapNickname,
    snapStato,
    snapSospesoFino,
    snapAvatarPresente,
    snapAvatarAggiornatoIl
  ] = await Promise.all([
    refUtente.child("nickname").once("value"),
    refUtente.child("stato").once("value"),
    refUtente.child("sospesoFino").once("value"),
    refUtente.child("avatarPresente").once("value"),
    refUtente.child("avatarAggiornatoIl").once("value")
  ]);

  if (!snapNickname.exists()) return null;

  let avatarPresente = snapAvatarPresente.val();
  let avatarAggiornatoIl = Number(snapAvatarAggiornatoIl.val()) || 0;

  // Compatibilità con account creati prima dei metadati avatar.
  if (typeof avatarPresente !== "boolean") {
    const snapAvatar = await refUtente.child("avatar").once("value");
    avatarPresente = Boolean(snapAvatar.val());
    if (avatarPresente && !avatarAggiornatoIl) avatarAggiornatoIl = 1;

    refUtente.update({
      avatarPresente,
      avatarAggiornatoIl
    }).catch(() => {});
  }

  return {
    nickname: snapNickname.val() || nicknameFallback,
    stato: snapStato.val() || "attivo",
    sospesoFino: snapSospesoFino.val() || null,
    avatar: creaUrlAvatarRealtime(uid, avatarPresente, avatarAggiornatoIl)
  };
}

function preparaNicknameGoogle(nome, email) {
  let base = pulisciTesto(nome || "", 15).replace(/[^a-zA-Z0-9_ ]/g, "").trim();
  if (!base) base = "Google";
  if (base.length < 5) {
    const parteEmail = String(email || "").split("@")[0].replace(/[^a-zA-Z0-9_]/g, "");
    base = (base + parteEmail).substring(0, 15);
  }
  if (base.length < 5) base = "GoogleUser";
  return base.substring(0, 15);
}

async function generaNicknameGoogleUnico(nome, email) {
  let base = preparaNicknameGoogle(nome, email);
  if (!(await trovaUtentePerNickname(base.toLowerCase()))) return base;
  for (let i = 1; i <= 99; i++) {
    const suffisso = String(i);
    const massimoBase = 15 - suffisso.length;
    const candidato = base.substring(0, massimoBase) + suffisso;
    if (!(await trovaUtentePerNickname(candidato.toLowerCase()))) return candidato;
  }
  return "Google" + Date.now().toString().slice(-8);
}

// ===== REDIRECT AUTENTICAZIONE / OAUTH =====
const PUBLIC_SITE_URL =
  String(process.env.PUBLIC_SITE_URL || "https://solfriniluca1.wixstudio.com/giochisocieta")
    .replace(/\/$/, "");
const URL_HOME_WIX = PUBLIC_SITE_URL;

function urlHomeConAvvisoAccountDisattivato() {
  const url = new URL(URL_HOME_WIX);
  url.searchParams.set("avviso", "account-disattivato");
  return url.href;
}

function normalizzaRedirectAutenticazione(valore) {
  if (typeof valore !== "string" || !valore.trim()) return null;
  try {
    const url = new URL(valore);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (!ORIGINI_CONSENTITE.includes(url.origin)) return null;
    return url.href;
  } catch (e) {
    return null;
  }
}

function creaStatoOAuth(redirectRichiesto, sincronizzaUid = null) {
  return jwt.sign(
    {
      tipo: "oauth_redirect",
      redirect: normalizzaRedirectAutenticazione(redirectRichiesto),
      sincronizzaUid
    },
    JWT_SECRET,
    { expiresIn: "10m" }
  );
}

function leggiStatoOAuth(state) {
  if (!state || typeof state !== "string") return null;
  try {
    const dati = jwt.verify(state, JWT_SECRET);
    if (!dati || dati.tipo !== "oauth_redirect") return null;
    return dati;
  } catch (e) {
    return null;
  }
}

function aggiungiTokenAlFrammento(urlDestinazione, token) {
  const destinazione = normalizzaRedirectAutenticazione(urlDestinazione);
  if (!destinazione || !token) return destinazione || URL_HOME_WIX;
  const url = new URL(destinazione);
  const parametriHash = new URLSearchParams(url.hash.replace(/^#/, ""));
  parametriHash.set("auth_token", token);
  url.hash = parametriHash.toString();
  return url.href;
}

// ===== LOGIN CON GOOGLE / VERIFICA EMAIL =====
// Sostituzione completa della sezione account.
// Le chiavi si leggono dalle variabili d'ambiente del server.

const cryptoEmailGS = require("node:crypto");
const GS_EMAIL_DURATA = 24 * 60 * 60 * 1000;
const GS_EMAIL_PAUSA = 60 * 1000;
const GS_EMAIL_MAX_UTENTE = 5;

const GS_RESEND_KEY = String(process.env.RESEND_API_KEY || "").trim();
const GS_RESEND_FROM = String(process.env.RESEND_FROM || "").trim();
const GS_CONTATTI_FROM = String(process.env.CONTATTI_FROM || "Giochi Società <noreply@giochisocieta.com>").trim();

const GS_URL_ACCOUNT = new URL(
  process.env.PUBLIC_SERVER_URL || "https://api.giochisocieta.com"
);

if (
  GS_URL_ACCOUNT.protocol !== "https:" ||
  GS_URL_ACCOUNT.username ||
  GS_URL_ACCOUNT.password
) {
  throw new Error("PUBLIC_SERVER_URL deve essere un URL HTTPS valido.");
}

function gsLimiteGratis(valore, massimo) {
  if (valore == null || valore === "") return massimo;
  const numero = Number(valore);
  if (!Number.isInteger(numero) || numero < 1) {
    throw new Error("Il limite Resend deve essere un numero intero positivo.");
  }
  return Math.min(numero, massimo);
}

const GS_EMAIL_MAX_GIORNO = gsLimiteGratis(
  process.env.RESEND_LIMITE_GIORNALIERO, 100
);
const GS_EMAIL_MAX_MESE = gsLimiteGratis(
  process.env.RESEND_LIMITE_MENSILE, 3000
);

function gsErroreEmail(messaggio, codice, status = 503, pausa = 60) {
  return Object.assign(new Error(messaggio), {
    codice, status, retryAfterSeconds: pausa
  });
}

function gsEmail(valore) {
  if (typeof valore !== "string") return null;
  const email = valore.trim().toLowerCase();
  if (
    email.length > 100 ||
    !/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email)
  ) return null;
  return email;
}

function gsHash(valore) {
  return cryptoEmailGS.createHash("sha256").update(valore).digest("hex");
}

function gsEscape(valore) {
  return String(valore).replace(/[&<>"']/g, carattere => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;",
    '"': "&quot;", "'": "&#39;"
  })[carattere]);
}

function gsRedirect(valore) {
  const valido = normalizzaRedirectAutenticazione(valore);
  if (!valido) return null;
  const url = new URL(valido);
  return url.protocol === "https:" && !url.username && !url.password
    ? url.href : null;
}

function gsUrlPagina(percorso, redirect) {
  const url = new URL(percorso, GS_URL_ACCOUNT);
  const destinazione = gsRedirect(redirect);
  if (destinazione) url.searchParams.set("redirect", destinazione);
  return url;
}

function gsConfigurazioneEmail() {
  if (!GS_RESEND_KEY || !GS_RESEND_FROM || /[\r\n]/.test(GS_RESEND_FROM)) {
    throw gsErroreEmail(
      "Il servizio email non è ancora configurato. Riprova più tardi.",
      "EMAIL_NON_CONFIGURATA"
    );
  }
}

function gsRispostaErrore(res, errore) {
  const noto = typeof errore.codice === "string";
  const pausa = noto ? errore.retryAfterSeconds : 60;
  res.set("Retry-After", String(pausa));
  return res.status(noto ? errore.status : 503).json({
    errore: noto ? errore.message : "Servizio email non disponibile. Riprova.",
    codice: noto ? errore.codice : "EMAIL_NON_DISPONIBILE",
    retryAfterSeconds: pausa
  });
}

// Compatibilità anche se hai già inserito i controlli della risposta precedente.
async function controllaEmailAccount(uid) {
  if (!db) return "non_disponibile";
  if (typeof uid !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(uid)) {
    return "inesistente";
  }
  try {
    const ref = db.ref("utenti/" + uid);
    const [nome, verifica] = await Promise.all([
      ref.child("nickname").once("value"),
      ref.child("emailVerificata").once("value")
    ]);
    if (!nome.exists()) return "inesistente";
    return verifica.val() === false ? "da_verificare" : "consentito";
  } catch (_) {
    return "non_disponibile";
  }
}

async function autorizzaEmailHttp(uid, req, res) {
  const stato = await controllaEmailAccount(uid);
  if (stato === "consentito") return true;
  res.status(stato === "da_verificare" ? 403 :
    stato === "inesistente" ? 401 : 503).json({
    errore: stato === "da_verificare"
      ? "Conferma la tua email prima di accedere."
      : "Sessione non disponibile. Riprova ad accedere.",
    codice: stato === "da_verificare"
      ? "EMAIL_DA_VERIFICARE" : "SESSIONE_NON_DISPONIBILE"
  });
  return false;
}

// Contatore persistente: non si azzera riavviando il server.
// Tiene conto degli invii di questa integrazione, anche se il provider fallisce.
async function gsPrenotaQuota() {
  const ref = db.ref("sicurezzaEmail/quotaResend");
  await ref.once("value");
  const ora = Date.now();
  const giorno = new Date(ora).toISOString().slice(0, 10);
  const mese = giorno.slice(0, 7);
  const domani = Date.parse(giorno + "T00:00:00Z") + GS_EMAIL_DURATA;
  const data = new Date(ora);
  const prossimoMese = Date.UTC(data.getUTCFullYear(), data.getUTCMonth() + 1, 1);
  let pausa = 60;

  const risultato = await ref.transaction(valore => {
    const v = valore || {};
    const giornaliero = v.giorno === giorno ? Number(v.giornaliero) || 0 : 0;
    const mensile = v.mese === mese ? Number(v.mensile) || 0 : 0;
    if (mensile >= GS_EMAIL_MAX_MESE) {
      pausa = Math.max(60, Math.ceil((prossimoMese - ora) / 1000));
      return;
    }
    if (giornaliero >= GS_EMAIL_MAX_GIORNO) {
      pausa = Math.max(60, Math.ceil((domani - ora) / 1000));
      return;
    }
    return { giorno, mese, giornaliero: giornaliero + 1, mensile: mensile + 1 };
  });

  if (!risultato.committed) {
    throw gsErroreEmail(
      "Il limite degli invii gratuiti è stato raggiunto. Riprova più tardi.",
      "LIMITE_EMAIL", 429, pausa
    );
  }
}

function gsInviaResend(payload, idempotenza) {
  return new Promise((resolve, reject) => {
    const corpo = JSON.stringify(payload);
    let richiesta;
    let finita = false;

    function termina(errore, risultato) {
      if (finita) return;
      finita = true;
      clearTimeout(timer);
      if (errore) reject(errore);
      else resolve(risultato);
    }

    const timer = setTimeout(() => {
      termina(gsErroreEmail(
        "L'invio non è stato confermato. Controlla la posta oppure richiedi un nuovo link.",
        "EMAIL_TIMEOUT"
      ));
      if (richiesta) richiesta.destroy();
    }, 15000);

    try {
      richiesta = https.request("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + GS_RESEND_KEY,
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(corpo),
          "Idempotency-Key": idempotenza
        }
      }, risposta => {
        let testo = "";
        risposta.setEncoding("utf8");
        risposta.on("data", parte => {
          testo += parte;
          if (testo.length > 65536) {
            termina(gsErroreEmail("Risposta email non valida.", "EMAIL_PROVIDER"));
            risposta.destroy();
          }
        });
        risposta.on("error", () => termina(
          gsErroreEmail("Servizio email non raggiungibile.", "EMAIL_PROVIDER")
        ));
        risposta.on("aborted", () => termina(
          gsErroreEmail("Risposta email interrotta.", "EMAIL_PROVIDER")
        ));
        risposta.on("end", () => {
          let dati;
          try { dati = JSON.parse(testo); } catch (_) {}
          if (
            risposta.statusCode >= 200 && risposta.statusCode < 300 &&
            dati && typeof dati.id === "string"
          ) {
            termina(null, dati.id);
          } else {
            console.warn(
              "Resend: invio non confermato, HTTP",
              risposta.statusCode,
              testo ? testo.substring(0, 1000) : "(nessuna risposta)"
            );
            termina(gsErroreEmail(
              "Invio email non riuscito. Puoi richiedere un nuovo link tra un minuto.",
              "EMAIL_PROVIDER"
            ));
          }
        });
      });
      richiesta.on("error", () => termina(
        gsErroreEmail("Servizio email non raggiungibile.", "EMAIL_PROVIDER")
      ));
      richiesta.end(corpo);
    } catch (_) {
      termina(gsErroreEmail("Invio email non riuscito.", "EMAIL_PROVIDER"));
    }
  });
}

async function gsInviaVerifica(uid, redirectRichiesto) {
  gsConfigurazioneEmail();
  if (!db) throw gsErroreEmail("Database non disponibile.", "EMAIL_PROVIDER");

  const ref = db.ref("utenti/" + uid);
  const snapshot = await ref.once("value");
  const utente = snapshot.val();

  if (!utente || utente.emailVerificata !== false) return false;

  const email = gsEmail(utente.emailLower || utente.email);
  if (!email) return false;

  const segreto = cryptoEmailGS.randomBytes(32).toString("hex");
  const hash = gsHash(segreto);
  const redirect = gsRedirect(redirectRichiesto);
  const ora = Date.now();
  const giorno = new Date(ora).toISOString().slice(0, 10);
  let errore = null;

  const statoRef = ref.child("verificaEmail");
  const risultato = await statoRef.transaction(statoAttuale => {
    errore = null;
    const stato = statoAttuale && typeof statoAttuale === "object"
      ? statoAttuale
      : {};

    const attesa = Number(stato.ultimoTentativoIl || 0) + GS_EMAIL_PAUSA - ora;
    if (attesa > 0) {
      errore = gsErroreEmail(
        "Attendi prima di richiedere un'altra email.",
        "ATTENDI_REINVIO", 429, Math.ceil(attesa / 1000)
      );
      return;
    }

    const invii = stato.giorno === giorno ? Number(stato.invii) || 0 : 0;
    if (invii >= GS_EMAIL_MAX_UTENTE) {
      const domani = Date.parse(giorno + "T00:00:00Z") + GS_EMAIL_DURATA;
      errore = gsErroreEmail(
        "Hai raggiunto il limite giornaliero di richieste. Riprova domani.",
        "LIMITE_REINVII", 429, Math.ceil((domani - ora) / 1000)
      );
      return;
    }

    const links = Object.fromEntries(
      Object.entries(stato.links || {})
        .filter(([, link]) => link && Number(link.scadeIl) > ora && link.email === email)
        .sort((a, b) => Number(b[1].scadeIl) - Number(a[1].scadeIl))
        .slice(0, 9)
    );

    links[hash] = { email, scadeIl: ora + GS_EMAIL_DURATA, redirect };

    return {
      giorno,
      invii: invii + 1,
      ultimoTentativoIl: ora,
      links
    };
  });

  if (!risultato.committed) {
    if (errore) throw errore;
    return false;
  }

  await gsPrenotaQuota();

  const link = gsUrlPagina("/registrati.html", null);
  link.hash = new URLSearchParams({ verifica: uid + "." + segreto }).toString();
  const url = link.href;
  const nome = utente.nickname || "Giocatore";

  await gsInviaResend({
    from: GS_RESEND_FROM,
    to: [email],
    subject: "Conferma la tua email - Giochi Società",
    text: "Ciao " + nome + "\n\n" +
      "per confermare la registrazione a Giochi Società apri questo link " +
      "e premi Conferma email:\n\n" + url + "\n\n" +
      "Il link è valido per 24 ore. Se non hai richiesto la registrazione, ignoralo.",
    html: '<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;padding:28px;color:#202938">' +
      '<h1 style="font-size:24px">Conferma la tua email</h1>' +
      '<p>Ciao ' + gsEscape(nome) + ',</p>' +
      '<p>Conferma la registrazione a Giochi Società. Apri la pagina e premi <strong>Conferma email</strong>.</p>' +
      '<p style="margin:28px 0"><a href="' + gsEscape(url) + '" style="display:inline-block;background:#ffd700;color:#111;padding:14px 22px;border-radius:8px;text-decoration:none;font-weight:bold">Apri la conferma</a></p>' +
      '<p>Il link è valido per 24 ore.</p>' +
      '<p>Se non hai richiesto questa registrazione, ignora il messaggio.</p></div>'
  }, "gs-verifica-" + uid + "-" + hash);

  return true;
}

const gsLimiteReinvio = rateLimit({
  windowMs: 15 * 60 * 1000, max: 10,
  standardHeaders: true, legacyHeaders: false,
  message: {
    errore: "Troppe richieste. Riprova tra 15 minuti.",
    retryAfterSeconds: 900
  }
});

const gsLimiteConferma = rateLimit({
  windowMs: 15 * 60 * 1000, max: 30,
  standardHeaders: true, legacyHeaders: false,
  message: {
    errore: "Troppi tentativi. Riprova tra 15 minuti.",
    retryAfterSeconds: 900
  }
});

// ===== LOGIN CON GOOGLE =====
const operazioniEmail = new Map();

async function conEmailRiservata(email, azione) {
  let attesa = operazioniEmail.get(email);
  while (attesa) {
    await attesa;
    attesa = operazioniEmail.get(email);
  }
  let libera;
  operazioniEmail.set(email, new Promise(resolve => { libera = resolve; }));
  try {
    return await azione();
  } finally {
    operazioniEmail.delete(email);
    libera();
  }
}

const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID;
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET;
const GOOGLE_CALLBACK_URL = process.env.GOOGLE_CALLBACK_URL;
const GOOGLE_OAUTH_CONFIGURATO = Boolean(
  GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET && GOOGLE_CALLBACK_URL
);

if (GOOGLE_OAUTH_CONFIGURATO) {
  passport.use(new GoogleStrategy({
    clientID: GOOGLE_CLIENT_ID,
    clientSecret: GOOGLE_CLIENT_SECRET,
    callbackURL: GOOGLE_CALLBACK_URL,
    passReqToCallback: true
  }, async (req, accessToken, refreshToken, profile, done) => {
    try {
      if (!db) return done(new Error("Database non disponibile."));
      const statoOAuth = leggiStatoOAuth(req.query.state);
      if (!statoOAuth) return done(new Error("Richiesta Google scaduta."));
      const googleId = typeof profile.id === "string" ? profile.id : "";
      const email = gsEmail(profile.emails?.[0]?.value);
      const json = profile._json || {};
      const verificata = profile.emails?.[0]?.verified === true ||
        json.email_verified === true || json.verified_email === true;
      if (!googleId || !email || !verificata) {
        return done(new Error("Google non ha confermato un indirizzo email valido."));
      }

      const dominio = email.split("@")[1];
      const autorevole = dominio === "gmail.com" || dominio === "googlemail.com" ||
        (typeof json.hd === "string" && json.hd.length > 0);

      return await conEmailRiservata(email, async () => {
        let utente = await trovaUtentePerGoogleId(googleId);
        if (statoOAuth.sincronizzaUid && utente?.uid !== statoOAuth.sincronizzaUid) {
          return done(null, false, { codice: "account-diverso" });
        }
        if (!utente) {
          utente = await trovaUtentePerEmail(email);
          if (utente && (!autorevole ||
            (utente.googleId && utente.googleId !== googleId))) {
            return done(new Error("Accedi con il metodo già associato al tuo account."));
          }
        }

        if (utente) {
          const ref = db.ref("utenti/" + utente.uid);
          const snap = await ref.once("value");
          const attuale = snap.val();

          if (!attuale) return done(new Error("Account non disponibile."));

          if (attuale.accediDiNuovo === false) {
            return done(null, false, { codice: "ACCOUNT_DISATTIVATO" });
          }

          if (attuale.stato === "bannato" ||
            (attuale.stato === "sospeso" && Number(attuale.sospesoFino) > Date.now())) {
            return done(new Error("Il tuo account è bannato o sospeso."));
          }

          const emailAccount = gsEmail(attuale.emailLower || attuale.email);
          if (attuale.googleId && attuale.googleId !== googleId) {
            return done(new Error("Accedi con il metodo già associato al tuo account."));
          }
          if (!attuale.googleId && (!autorevole || emailAccount !== email)) {
            return done(new Error("Accedi con il metodo già associato al tuo account."));
          }

          const adesso = Date.now();
          const aggiornamenti = {
            googleId,
            providerGoogle: true,
            elo: ottieniElo(attuale),
            ultimoAccesso: adesso,
            accediDiNuovo: true
          };

          if (emailAccount !== email && attuale.googleId === googleId && autorevole) {
            const occupante = await trovaUtentePerEmail(email);
            if (!occupante || occupante.uid === utente.uid) {
              aggiornamenti.email = email;
              aggiornamenti.emailLower = email;
              aggiornamenti.verificaEmail = null;
            } else if (statoOAuth.sincronizzaUid) {
              return done(null, false, { codice: "indirizzo-occupato" });
            }
          } else if (emailAccount !== email && statoOAuth.sincronizzaUid) {
            return done(null, false, { codice: "indirizzo-non-verificabile" });
          }

          if (emailAccount === email || aggiornamenti.email) {
            aggiornamenti.emailVerificata = true;
            aggiornamenti.emailVerificataIl = aggiornamenti.email ? adesso : attuale.emailVerificataIl || adesso;
            aggiornamenti.emailVerificataCon = "google";
          }

          if (attuale.emailVerificata === false) {
            if (emailAccount !== email && !aggiornamenti.email) {
              return done(new Error("Accedi con il metodo già associato al tuo account."));
            }
            aggiornamenti.passwordHash = null;
            aggiornamenti.verificaEmail = null;
          }

          await ref.update(aggiornamenti);

          return done(null, {
            uid: utente.uid,
            nickname: attuale.nickname,
            ruolo: attuale.ruolo || "utente"
          });
        }

        const nickname = await generaNicknameGoogleUnico(profile.displayName, email);
        const ref = db.ref("utenti").push();
        const uid = ref.key;
        const foto = profile.photos?.[0]?.value || null;
        await ref.set({
          partiteVinte: 0, partiteGiocate: 0, puntiTotali: 0, elo: ELO_INIZIALE,
          streakVittorieAttuale: 0, streakVittorieMassima: 0,
          vittoriaPiuVeloceSecondi: null,
          email, emailLower: email, nickname, nicknameLower: nickname.toLowerCase(),
          passwordHash: null, googleId, providerGoogle: true,
          emailVerificata: true, emailVerificataIl: Date.now(),
          emailVerificataCon: "google",
          avatar: foto, avatarPresente: Boolean(foto),
          avatarAggiornatoIl: foto ? Date.now() : 0,
          ruolo: "utente", stato: "attivo", sospesoFino: null,
          accediDiNuovo: true,
          avvisi: [], creatoIl: Date.now(), ultimoAccesso: Date.now()
        });
        return done(null, { uid, nickname, ruolo: "utente" });
      });
    } catch (_) {
      return done(new Error("Impossibile completare l'accesso con Google."));
    }
  }));
}

function richiediGoogleOAuthConfigurato(req, res, next) {
  if (!GOOGLE_OAUTH_CONFIGURATO) {
    return res.status(503).json({ errore: "Google OAuth non configurato." });
  }
  next();
}

app.get("/auth/google", richiediGoogleOAuthConfigurato, (req, res, next) => {
  passport.authenticate("google", {
    scope: ["profile", "email"],
    state: creaStatoOAuth(req.query.redirect)
  })(req, res, next);
});

app.get("/auth/google/aggiorna-email", richiediGoogleOAuthConfigurato, richiediAuth, (req, res, next) => {
  passport.authenticate("google", {
    scope: ["profile", "email"],
    prompt: "select_account",
    state: creaStatoOAuth(null, req.utente.uid)
  })(req, res, next);
});

app.get("/auth/google/callback",
  richiediGoogleOAuthConfigurato,
  (req, res, next) => {
    const statoOAuth = leggiStatoOAuth(req.query.state);
    if (!statoOAuth) return res.redirect("/login.html?errore=google");
    passport.authenticate("google", { session: false }, (errore, utente, info) => {
      if (statoOAuth.sincronizzaUid) {
        const esito = utente?.uid === statoOAuth.sincronizzaUid
          ? "aggiornata"
          : ["account-diverso", "indirizzo-occupato", "indirizzo-non-verificabile"].includes(info?.codice)
            ? info.codice : "errore";
        return res.redirect("/profilo.html?email-google=" + esito + "#email");
      }
      if (errore) {
        console.error("Errore callback Google:", errore?.message || errore);
        return res.redirect("/login.html?errore=google");
      }

      if (!utente || !utente.uid) {
        if (info?.codice === "ACCOUNT_DISATTIVATO") {
          return res.redirect(urlHomeConAvvisoAccountDisattivato());
        }
        return res.redirect("/login.html?errore=google");
      }

      req.user = utente;
      return next();
    })(req, res, next);
  },
  (req, res) => {
    try {
      const utente = req.user;
      if (!utente || !utente.uid) return res.redirect("/login.html?errore=google");
      const token = creaToken(utente.uid, utente.nickname, utente.ruolo || "utente");
      res.cookie("token", token, OPZIONI_COOKIE);
      const redirect = normalizzaRedirectAutenticazione(leggiStatoOAuth(req.query.state)?.redirect);
      return res.redirect(redirect
        ? aggiungiTokenAlFrammento(redirect, token) : URL_HOME_WIX);
    } catch (_) {
      return res.redirect("/login.html?errore=google");
    }
  }
);

// ===== REGISTRAZIONE: NESSUNA SESSIONE PRIMA DELLA CONFERMA =====
app.post("/api/registrati", limiteLogin, async (req, res) => {
  res.set("Cache-Control", "no-store");
  if (!db) return res.status(503).json({ errore: "Servizio account non disponibile." });
  try {
    const email = gsEmail(req.body?.email);
    const nickname = typeof req.body?.nickname === "string" ? req.body.nickname.trim() : "";
    const password = req.body?.password;
    if (!email) return res.status(400).json({ errore: "Inserisci un indirizzo email valido." });
    if (!/^[a-zA-Z0-9_ ]{5,15}$/.test(nickname)) {
      return res.status(400).json({
        errore: "Il nickname deve avere da 5 a 15 caratteri: lettere, numeri, spazi o trattini bassi."
      });
    }
    if (typeof password !== "string" || password.length < 6 ||
      password.length > 100) {
      return res.status(400).json({
        errore: "La password deve avere da 6 a 100 caratteri."
      });
    }

    const ref = await conEmailRiservata(email, async () => {
      const esistente = await trovaUtentePerEmail(email);
      if (esistente) {
        res.status(409).json({
          errore: esistente.emailVerificata === false
            ? "Questa email è in attesa di verifica. Richiedi un nuovo link."
            : "Questa email è già registrata.",
          codice: esistente.emailVerificata === false ? "EMAIL_DA_VERIFICARE" : "EMAIL_ESISTENTE"
        });
        return null;
      }
      if (await trovaUtentePerNickname(nickname.toLowerCase())) {
        res.status(409).json({ errore: "Questo nickname è già in uso." });
        return null;
      }
      gsConfigurazioneEmail();
      const passwordHash = await bcrypt.hash(password, 10);
      const ref = db.ref("utenti").push();
      await ref.set({
        partiteVinte: 0, partiteGiocate: 0, puntiTotali: 0, elo: ELO_INIZIALE,
        streakVittorieAttuale: 0, streakVittorieMassima: 0,
        vittoriaPiuVeloceSecondi: null,
        email, emailLower: email, nickname, nicknameLower: nickname.toLowerCase(),
        passwordHash, emailVerificata: false, providerGoogle: false,
        avatar: null, avatarPresente: false, avatarAggiornatoIl: 0,
        ruolo: "utente", stato: "attivo", sospesoFino: null,
        accediDiNuovo: true,
        avvisi: [], creatoIl: Date.now(), ultimoAccesso: null
      });
      return ref;
    });
    if (!ref) return;

    let emailInviata = false;
    let messaggio = "Account creato. Controlla la posta per confermare la tua email.";
    let pausa = 60;
    try {
      emailInviata = await gsInviaVerifica(ref.key, req.body?.redirect);
    } catch (errore) {
      messaggio = "Account creato, ma l'invio non è stato confermato. " +
        (errore.codice ? errore.message : "Puoi richiedere un nuovo link.");
      pausa = errore.retryAfterSeconds || 60;
    }
    return res.status(201).json({
      richiedeVerifica: true, email, emailInviata, messaggio,
      retryAfterSeconds: pausa
    });
  } catch (errore) {
    if (errore.codice) return gsRispostaErrore(res, errore);
    console.error("Errore durante la registrazione.");
    return res.status(500).json({ errore: "Errore del server, riprova." });
  }
});

// ===== REINVIO EMAIL =====
app.post("/api/reinvia-verifica-email", gsLimiteReinvio, async (req, res) => {
  res.set("Cache-Control", "no-store");
  if (!db) return res.status(503).json({ errore: "Servizio account non disponibile." });
  const email = gsEmail(req.body?.email);
  if (!email) return res.status(400).json({ errore: "Inserisci un indirizzo email valido." });
  try {
    gsConfigurazioneEmail();
    const utente = await trovaUtentePerEmail(email);
    if (utente && utente.emailVerificata === false &&
      utente.stato !== "bannato" &&
      !(utente.stato === "sospeso" && Number(utente.sospesoFino) > Date.now())) {
      await gsInviaVerifica(utente.uid, req.body?.redirect);
    }
    return res.json({
      ok: true,
      messaggio: "Se questo account richiede la verifica, riceverai un'email. Se è già confermato, puoi accedere.",
      retryAfterSeconds: 60
    });
  } catch (errore) {
    return gsRispostaErrore(res, errore);
  }
});

// ===== CONFERMA EMAIL: LINK MONOUSO, SENZA LOGIN AUTOMATICO =====
app.post("/api/verifica-email", gsLimiteConferma, async (req, res) => {
  res.set("Cache-Control", "no-store");
  if (!db) return res.status(503).json({ errore: "Servizio account non disponibile." });

  const token = typeof req.body?.token === "string" ? req.body.token : "";
  const parti = /^([A-Za-z0-9_-]{1,128})\.([a-f0-9]{64})$/.exec(token);
  const nonValido = () => res.status(400).json({
    codice: "LINK_NON_VALIDO",
    errore: "Il link è scaduto, è già stato usato o non è valido. Richiedine uno nuovo oppure prova ad accedere."
  });

  if (!parti) return nonValido();

  try {
    const ref = db.ref("utenti/" + parti[1]);
    const snapshot = await ref.once("value");
    const utente = snapshot.val();
    if (!utente || utente.emailVerificata !== false) return nonValido();

    const hash = gsHash(parti[2]);
    const email = gsEmail(utente.emailLower || utente.email);
    const link = utente.verificaEmail?.links?.[hash];

    if (!link || !Number.isFinite(Number(link.scadeIl)) ||
      Number(link.scadeIl) <= Date.now() || link.email !== email) {
      return nonValido();
    }

    const redirect = gsRedirect(link.redirect);

    // Lo snapshot sopra ha già verificato che l'account sia ancora da confermare
    // e che il link sia valido. Evitiamo una transaction su un singolo booleano:
    // Firebase può invocare inizialmente la callback con null e far fallire
    // un link perfettamente valido. L'update imposta direttamente lo stato finale.
    await ref.update({
      emailVerificata: true,
      emailVerificataIl: Date.now(),
      emailVerificataCon: "link",
      verificaEmail: null
    });

    return res.json({
      ok: true,
      messaggio: "Email confermata. Ora puoi accedere.",
      urlLogin: gsUrlPagina("/login.html", redirect).href
    });
  } catch (errore) {
    console.error("Errore verifica email:", errore?.message || errore);
    return res.status(503).json({
      errore: "Verifica non disponibile. Riprova tra poco."
    });
  }
});

// ===== LOGIN CON EMAIL E PASSWORD =====
app.post("/api/login", limiteLogin, async (req, res) => {
  res.set("Cache-Control", "no-store");
  if (!db) return res.status(503).json({ errore: "Servizio account non disponibile." });
  try {
    const email = gsEmail(req.body?.email);
    const password = req.body?.password;
    if (!email || typeof password !== "string" || !password || password.length > 100) {
      return res.status(400).json({ errore: "Inserisci email e password valide." });
    }
    const utente = await trovaUtentePerEmail(email);
    if (!utente) return res.status(400).json({ errore: "Email o password errati." });
    if (!utente.passwordHash) return res.status(400).json({
      errore: "Questo account usa Google. Premi Accedi con Google."
    });
    if (!(await bcrypt.compare(password, utente.passwordHash))) {
      return res.status(400).json({ errore: "Email o password errati." });
    }
    if (utente.accediDiNuovo === false) {
      return res.status(403).json({
        codice: "ACCOUNT_DISATTIVATO",
        errore: "Questo account è disattivato.",
        urlHome: urlHomeConAvvisoAccountDisattivato()
      });
    }
    if (utente.stato === "bannato") {
      return res.status(403).json({ errore: "Il tuo account è stato bannato." });
    }
    if (utente.stato === "sospeso" && Number(utente.sospesoFino) > Date.now()) {
      return res.status(403).json({ errore: "Il tuo account è sospeso." });
    }
    // Gli account precedenti, senza questo campo, mantengono l'accesso.
    if (utente.emailVerificata === false) {
      return res.status(403).json({
        codice: "EMAIL_DA_VERIFICARE",
        errore: "Conferma la tua email prima di accedere. Per un nuovo link apri Registrati e premi Reinvia email di verifica.",
        urlRegistrazione: gsUrlPagina("/registrati.html?reinvia=1", req.body?.redirect).href
      });
    }
    await db.ref("utenti/" + utente.uid).update({
      accediDiNuovo: true,
      ultimoAccesso: Date.now(), elo: ottieniElo(utente),
      ...(utente.stato === "sospeso" ? { stato: "attivo", sospesoFino: null } : {})
    });
    const token = creaToken(utente.uid, utente.nickname, utente.ruolo || "utente");
    res.cookie("token", token, OPZIONI_COOKIE);
    return res.json({ nickname: utente.nickname, ruolo: utente.ruolo || "utente", token });
  } catch (_) {
    return res.status(500).json({ errore: "Errore del server, riprova." });
  }
});

app.post("/api/cambia-password", richiediAuth, async (req, res) => {

  if (!db) {
    return res.status(500).json({
      errore: "Servizio account non disponibile."
    });
  }

  try {

    const {
      vecchiaPassword,
      nuovaPassword
    } = req.body || {};

    // =========================================
    // CONTROLLO CAMPI
    // =========================================

    if (
      typeof vecchiaPassword !== "string" ||
      typeof nuovaPassword !== "string" ||
      !vecchiaPassword ||
      !nuovaPassword
    ) {
      return res.status(400).json({
        errore: "Inserisci la password attuale e quella nuova."
      });
    }

    // Stessa regola usata nella registrazione
    if (
      nuovaPassword.length < 6 ||
      nuovaPassword.length > 100
    ) {
      return res.status(400).json({
        errore:
          "La nuova password deve contenere da 6 a 100 caratteri."
      });
    }

    if (vecchiaPassword === nuovaPassword) {
      return res.status(400).json({
        errore:
          "La nuova password deve essere diversa da quella attuale."
      });
    }

    // =========================================
    // RECUPERO UTENTE
    // =========================================

    const riferimentoUtente =
      db.ref("utenti/" + req.utente.uid);

    const snapshot =
      await riferimentoUtente.once("value");

    const utente =
      snapshot.val();

    if (!utente) {
      return res.status(404).json({
        errore: "Utente non trovato."
      });
    }

    // =========================================
    // ACCOUNT GOOGLE
    // =========================================

    if (!utente.passwordHash) {
      return res.status(400).json({
        errore:
          "Questo account non dispone di una password locale. Se hai creato l'account con Google, accedi tramite Google."
      });
    }

    // =========================================
    // VERIFICA PASSWORD ATTUALE
    // =========================================

    const passwordCorretta =
      await bcrypt.compare(
        vecchiaPassword,
        utente.passwordHash
      );

    if (!passwordCorretta) {
      return res.status(400).json({
        errore: "La password attuale non è corretta."
      });
    }

    // =========================================
    // CREA NUOVO HASH
    // =========================================

    const nuovoPasswordHash =
      await bcrypt.hash(
        nuovaPassword,
        10
      );

    // =========================================
    // SALVATAGGIO
    // =========================================

    await riferimentoUtente.update({
      passwordHash: nuovoPasswordHash,
      passwordAggiornataIl: Date.now()
    });

    return res.json({
      ok: true,
      messaggio: "Password modificata correttamente."
    });

  } catch (errore) {

    console.error(
      "Errore /api/cambia-password:",
      errore
    );

    return res.status(500).json({
      errore:
        "Errore durante la modifica della password."
    });

  }

});

app.post("/api/elimina-avatar", richiediAuth, async (req, res) => {
  if (!db) {
    return res.status(500).json({
      errore: "Servizio account non disponibile."
    });
  }

  try {
    const riferimentoUtente =
      db.ref("utenti/" + req.utente.uid);

    const snapshot =
      await riferimentoUtente.once("value");

    const utente = snapshot.val();

    if (!utente) {
      return res.status(404).json({
        errore: "Utente non trovato."
      });
    }

    const avatarAggiornatoIl = Date.now();

    await riferimentoUtente.update({
      avatar: null,
      avatarPresente: false,
      avatarAggiornatoIl
    });

    return res.json({
      ok: true,
      avatar: null,
      avatarPresente: false,
      avatarAggiornatoIl,
      messaggio: "Avatar eliminato correttamente."
    });

  } catch (errore) {
    console.error(
      "Errore /api/elimina-avatar:",
      errore
    );

    return res.status(500).json({
      errore: "Errore durante l'eliminazione dell'avatar."
    });
  }
});


// ============================================================
// DISATTIVAZIONE REVERSIBILE ACCOUNT
// L'account resta in Firebase per consentire la riattivazione manuale.
// Il ban e la sospensione rimangono separati nel campo "stato".
// Sono supportati entrambi gli endpoint per compatibilità col frontend.
// ============================================================

async function gestisciDisattivazioneAccount(req, res) {
  res.set("Cache-Control", "no-store");

  if (!db) {
    return res.status(503).json({
      ok: false,
      errore: "Servizio account non disponibile."
    });
  }

  const uid = String(req.utente?.uid || "").trim();

  if (!uid || uid.length > 128) {
    return res.status(401).json({
      ok: false,
      errore: "Sessione non valida. Effettua nuovamente il login."
    });
  }

  try {
    const riferimentoUtente = db.ref("utenti/" + uid);
    const emailSnap = await riferimentoUtente.child("email").once("value");

    if (!emailSnap.exists()) {
      res.clearCookie("token", OPZIONI_RIMOZIONE_COOKIE);

      return res.status(404).json({
        ok: false,
        errore: "Account non trovato."
      });
    }

    const accessoSnap = await riferimentoUtente.child("accediDiNuovo").once("value");

    if (accessoSnap.val() === false) {
      res.clearCookie("token", OPZIONI_RIMOZIONE_COOKIE);

      return res.status(200).json({
        ok: true,
        giaDisattivato: true,
        accountDisattivato: true,
        messaggio: "Account già disattivato."
      });
    }

    // Non elimina il profilo e non modifica stato, ban o sospensione.
    await riferimentoUtente.update({
      accediDiNuovo: false,
      accountEliminatoIl: Date.now()
    });

    // Chiude le connessioni WebSocket che hanno già associato questo UID.
    for (const socket of Object.values(socketsPerId)) {
      if (
        socket &&
        socket.gsUid === uid &&
        socket.readyState === WebSocket.OPEN
      ) {
        socket.close(1008, "Account disattivato");
      }
    }

    res.clearCookie("token", OPZIONI_RIMOZIONE_COOKIE);

    console.log("[Account] Disattivazione reversibile completata:", uid);

    return res.status(200).json({
      ok: true,
      accountDisattivato: true,
      messaggio: "Account disattivato. È possibile richiederne la riattivazione."
    });

  } catch (errore) {
    console.error("Errore disattivazione account:", errore);

    return res.status(500).json({
      ok: false,
      errore: "Errore durante la disattivazione dell'account. Riprova."
    });
  }
}

app.post("/api/elimina-account", richiediAuth, gestisciDisattivazioneAccount);
app.post("/api/elimina-definitivamente-account", richiediAuth, gestisciDisattivazioneAccount);

// ============================================================
// ALBUM FOTO PROFILO
// Massimo 15 foto pubbliche + 15 foto private per utente.
// Le immagini vengono salvate fuori da /utenti/{uid} per non
// appesantire /api/me.
// ============================================================

const MAX_FOTO_ALBUM_PER_TIPO = 15;

const uploadFotoAlbum = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 3 * 1024 * 1024
  },
  fileFilter: (req, file, cb) => {
    const tipiConsentiti = [
      "image/jpeg",
      "image/png",
      "image/webp"
    ];

    if (!tipiConsentiti.includes(file.mimetype)) {
      return cb(
        new Error(
          "Puoi caricare solo immagini JPG, PNG o WEBP."
        )
      );
    }

    cb(null, true);
  }
});

function normalizzaVisibilitaFoto(valore) {
  return valore === "privata"
    ? "privata"
    : valore === "pubblica"
      ? "pubblica"
      : null;
}

function fotoAlbumMetadata(uid, id, foto) {
  const creataIl = Number(foto.creataIl) || 0;

  return {
    id,
    uid,
    visibilita: foto.visibilita,
    creataIl,
    url:
      `/api/album-foto/immagine/${encodeURIComponent(uid)}/${encodeURIComponent(id)}?v=${creataIl || 1}`
  };
}

async function puoVedereFotoAlbum(mioUid, proprietarioUid, visibilita) {
  if (visibilita === "pubblica") {
    return true;
  }

  if (!mioUid) {
    return false;
  }

  if (mioUid === proprietarioUid) {
    return true;
  }

  if (await sonoBloccatiTraLoro(mioUid, proprietarioUid)) {
    return false;
  }

  return (
    await statoAmicizia(
      mioUid,
      proprietarioUid
    )
  ) === "amici";
}

// ------------------------------------------------------------
// Album personale completo
// ------------------------------------------------------------
app.get(
  "/api/album-foto/mio",
  richiediAuth,
  async (req, res) => {
    if (!db) {
      return res.status(503).json({
        errore: "Servizio album foto non disponibile."
      });
    }

    try {
      const uid = req.utente.uid;
      const snap = await db
        .ref(`albumFoto/${uid}`)
        .once("value");

      const valori = snap.val() || {};

      const foto = Object.entries(valori)
        .map(([id, item]) =>
          fotoAlbumMetadata(uid, id, item || {})
        )
        .filter(item =>
          item.visibilita === "pubblica" ||
          item.visibilita === "privata"
        )
        .sort((a, b) => a.creataIl - b.creataIl);

      res.set("Cache-Control", "no-store");
      return res.json({
        foto,
        limiti: {
          pubbliche: MAX_FOTO_ALBUM_PER_TIPO,
          private: MAX_FOTO_ALBUM_PER_TIPO
        }
      });
    } catch (errore) {
      console.error("Errore GET /api/album-foto/mio:", errore);
      return res.status(500).json({
        errore: "Errore durante il caricamento dell'album foto."
      });
    }
  }
);

// ------------------------------------------------------------
// Album di un altro utente.
// Pubbliche: tutti.
// Private: solo proprietario e amici.
// ------------------------------------------------------------
app.get(
  "/api/album-foto/utente/:uid",
  async (req, res) => {
    if (!db) {
      return res.status(503).json({
        errore: "Servizio album foto non disponibile."
      });
    }

    try {
      const proprietarioUid =
        String(req.params.uid || "").trim();

      if (!proprietarioUid || proprietarioUid.length > 128) {
        return res.status(400).json({
          errore: "Utente non valido."
        });
      }

      const token = estraiTokenHeader(req);
      const autenticato = verificaToken(token);
      const mioUid = autenticato ? autenticato.uid : null;

      const snap = await db
        .ref(`albumFoto/${proprietarioUid}`)
        .once("value");

      const valori = snap.val() || {};
      const risultato = [];

      let puoVederePrivate =
        mioUid === proprietarioUid;

      if (
        !puoVederePrivate &&
        mioUid
      ) {
        puoVederePrivate =
          !(await sonoBloccatiTraLoro(mioUid, proprietarioUid)) &&
          (await statoAmicizia(
            mioUid,
            proprietarioUid
          )) === "amici";
      }

      for (const [id, itemGrezz] of Object.entries(valori)) {
        const item = itemGrezz || {};
        const visibilita = normalizzaVisibilitaFoto(
          item.visibilita
        );

        if (!visibilita) {
          continue;
        }

        if (
          visibilita === "privata" &&
          !puoVederePrivate
        ) {
          continue;
        }

        risultato.push(
          fotoAlbumMetadata(
            proprietarioUid,
            id,
            item
          )
        );
      }

      risultato.sort(
        (a, b) => a.creataIl - b.creataIl
      );

      res.set("Cache-Control", "no-store");
      return res.json({ foto: risultato });
    } catch (errore) {
      console.error(
        "Errore GET /api/album-foto/utente/:uid:",
        errore
      );

      return res.status(500).json({
        errore: "Errore durante il caricamento dell'album foto."
      });
    }
  }
);

// ------------------------------------------------------------
// Caricamento foto
// ------------------------------------------------------------
app.post(
  "/api/album-foto/carica",
  richiediAuth,
  uploadFotoAlbum.single("foto"),
  async (req, res) => {
    if (!db) {
      return res.status(503).json({
        errore: "Servizio album foto non disponibile."
      });
    }

    try {
      if (!req.file) {
        return res.status(400).json({
          errore: "Nessuna immagine ricevuta."
        });
      }

      const visibilita = normalizzaVisibilitaFoto(
        req.body && req.body.visibilita
      );

      if (!visibilita) {
        return res.status(400).json({
          errore: "Visibilità della foto non valida."
        });
      }

      const uid = req.utente.uid;
      const refAlbum = db.ref(`albumFoto/${uid}`);
      const snap = await refAlbum.once("value");
      const album = snap.val() || {};

      const numeroStessoTipo = Object.values(album)
        .filter(
          foto =>
            foto &&
            foto.visibilita === visibilita
        )
        .length;

      if (
        numeroStessoTipo >=
        MAX_FOTO_ALBUM_PER_TIPO
      ) {
        return res.status(400).json({
          errore:
            visibilita === "pubblica"
              ? "Hai già raggiunto il limite di 15 foto pubbliche."
              : "Hai già raggiunto il limite di 15 foto private."
        });
      }

      const dataUri =
        `data:${req.file.mimetype};base64,${req.file.buffer.toString("base64")}`;

      const creataIl = Date.now();
      const nuovaRef = refAlbum.push();
      const id = nuovaRef.key;

      await nuovaRef.set({
        immagine: dataUri,
        visibilita,
        creataIl
      });

      return res.status(201).json({
        ok: true,
        foto: fotoAlbumMetadata(
          uid,
          id,
          {
            visibilita,
            creataIl
          }
        )
      });
    } catch (errore) {
      console.error(
        "Errore POST /api/album-foto/carica:",
        errore
      );

      return res.status(400).json({
        errore:
          errore.message ||
          "Errore durante il caricamento della foto."
      });
    }
  }
);

// ------------------------------------------------------------
// Eliminazione di una propria foto
// ------------------------------------------------------------
app.delete(
  "/api/album-foto/:fotoId",
  richiediAuth,
  async (req, res) => {
    if (!db) {
      return res.status(503).json({
        errore: "Servizio album foto non disponibile."
      });
    }

    try {
      const fotoId = String(
        req.params.fotoId || ""
      ).trim();

      if (!fotoId || fotoId.length > 128) {
        return res.status(400).json({
          errore: "Foto non valida."
        });
      }

      const refFoto = db.ref(
        `albumFoto/${req.utente.uid}/${fotoId}`
      );

      const snap = await refFoto.once("value");

      if (!snap.exists()) {
        return res.status(404).json({
          errore: "Foto non trovata."
        });
      }

      await refFoto.remove();

      return res.json({
        ok: true,
        fotoId
      });
    } catch (errore) {
      console.error(
        "Errore DELETE /api/album-foto/:fotoId:",
        errore
      );

      return res.status(500).json({
        errore: "Errore durante l'eliminazione della foto."
      });
    }
  }
);

// ------------------------------------------------------------
// File immagine album con controllo privacy
// ------------------------------------------------------------
app.get(
  "/api/album-foto/immagine/:uid/:fotoId",
  async (req, res) => {
    if (!db) {
      return res.status(503).end();
    }

    try {
      const uid = String(req.params.uid || "").trim();
      const fotoId = String(req.params.fotoId || "").trim();

      if (
        !uid ||
        !fotoId ||
        uid.length > 128 ||
        fotoId.length > 128
      ) {
        return res.status(400).end();
      }

      const foto = (
        await db
          .ref(`albumFoto/${uid}/${fotoId}`)
          .once("value")
      ).val();

      if (!foto) {
        return res.status(404).end();
      }

      const visibilita = normalizzaVisibilitaFoto(
        foto.visibilita
      );

      if (!visibilita) {
        return res.status(404).end();
      }

      const token = estraiTokenHeader(req);
      const autenticato = verificaToken(token);
      const mioUid = autenticato ? autenticato.uid : null;

      const consentita = await puoVedereFotoAlbum(
        mioUid,
        uid,
        visibilita
      );

      if (!consentita) {
        return res.status(403).end();
      }

      const valore = String(foto.immagine || "").trim();
      const match = valore.match(
        /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/i
      );

      if (!match) {
        return res.status(415).end();
      }

      const mime = match[1].toLowerCase();
      const base64 = match[2].replace(/\s/g, "");
      const buffer = Buffer.from(base64, "base64");

      if (!buffer.length) {
        return res.status(404).end();
      }

      res.set({
        "Content-Type": mime,
        "Content-Length": String(buffer.length),
        "X-Content-Type-Options": "nosniff",
        "Cross-Origin-Resource-Policy": "cross-origin",
        "Cache-Control":
          visibilita === "pubblica"
            ? "public, max-age=86400"
            : "private, max-age=3600"
      });

      return res.send(buffer);
    } catch (errore) {
      console.error(
        "Errore GET /api/album-foto/immagine/:uid/:fotoId:",
        errore
      );

      return res.status(500).end();
    }
  }
);

app.post("/api/logout", (req, res) => { res.clearCookie("token", OPZIONI_RIMOZIONE_COOKIE); res.json({ ok: true }); });

const mazziRegionali = new Set(require("./public/Scopa/catalogo-mazzi.js").map(mazzo => mazzo.id));

function preferenzeGioco(utente) {
  return {
    mazzoRegionale: mazziRegionali.has(utente?.mazzoRegionale) ? utente.mazzoRegionale : null,
    playerYouTube: utente?.playerYouTube !== false,
    abbassaMusicaConVoci: (utente?.abbassaMusicaConVoci ?? utente?.abbassaVociConMusica) === true
  };
}

const MODALITA_SPETTATORI = new Set(["si", "no", "eccetto"]);
const UID_SPETTATORE_VALIDO = /^[A-Za-z0-9_-]{1,128}$/;
const LIMITE_ECCEZIONI_SPETTATORI = 50;

function preferenzeConSpettatori(preferenze) {
  const modalita = preferenze?.accettaSpettatori;
  return {
    ...preferenzeGioco(preferenze),
    accettaSpettatori: MODALITA_SPETTATORI.has(modalita) ? modalita : "si",
    eccezioniSpettatori: Object.entries(preferenze?.eccezioniSpettatori || {})
      .filter(([uid, nickname]) => UID_SPETTATORE_VALIDO.test(uid) && typeof nickname === "string" && nickname.length > 0)
      .map(([uid, nickname]) => ({ uid, nickname }))
  };
}

function regolaSpettatori(preferenze) {
  const dati = preferenzeConSpettatori(preferenze);
  return {
    modalita: dati.accettaSpettatori,
    eccezioni: new Set(dati.eccezioniSpettatori.map(({ uid }) => uid))
  };
}

async function leggiPreferenzaSpettatori(uid) {
  const snap = await db.ref(`utenti/${uid}/preferenze`).once("value");
  return regolaSpettatori(snap.val());
}

app.post("/api/preferenza-mazzo", richiediAuth, async (req, res) => {
  const mazzoRegionale = req.body?.mazzoRegionale;
  if (!mazziRegionali.has(mazzoRegionale)) {
    return res.status(400).json({ errore: "Mazzo non disponibile." });
  }
  if (!db) return res.status(503).json({ errore: "Servizio account non disponibile." });
  try {
    await db.ref(`utenti/${req.utente.uid}/preferenze/mazzoRegionale`).set(mazzoRegionale);
    return res.json({ mazzoRegionale });
  } catch {
    return res.status(503).json({ errore: "Impossibile salvare il mazzo." });
  }
});

app.post("/api/preferenze-audio", richiediAuth, async (req, res) => {
  const { playerYouTube, accettaSpettatori, eccezioniSpettatori } = req.body || {};
  const abbassaMusicaConVoci = req.body?.abbassaMusicaConVoci ?? req.body?.abbassaVociConMusica;
  if (typeof playerYouTube !== "boolean" || typeof abbassaMusicaConVoci !== "boolean") {
    return res.status(400).json({ errore: "Seleziona Sì o No per entrambe le preferenze." });
  }
  const aggiornaSpettatori = accettaSpettatori !== undefined || eccezioniSpettatori !== undefined;
  if (aggiornaSpettatori && (!MODALITA_SPETTATORI.has(accettaSpettatori) || !Array.isArray(eccezioniSpettatori) ||
    eccezioniSpettatori.length > LIMITE_ECCEZIONI_SPETTATORI ||
    eccezioniSpettatori.some(uid => typeof uid !== "string" || !UID_SPETTATORE_VALIDO.test(uid) || uid === req.utente.uid))) {
    return res.status(400).json({ errore: `Controlla la scelta sugli spettatori e seleziona fino a ${LIMITE_ECCEZIONI_SPETTATORI} account.` });
  }
  try {
    const preferenze = { playerYouTube, abbassaMusicaConVoci };
    if (aggiornaSpettatori) {
      const eccezioni = await Promise.all([...new Set(eccezioniSpettatori)].map(async uid => {
        const snap = await db.ref(`utenti/${uid}/nickname`).once("value");
        return [uid, snap.val()];
      }));
      preferenze.accettaSpettatori = accettaSpettatori;
      preferenze.eccezioniSpettatori = Object.fromEntries(eccezioni.filter(([, nickname]) => typeof nickname === "string" && nickname));
    }
    await db.ref("utenti/" + req.utente.uid + "/preferenze").update(preferenze);
    if (aggiornaSpettatori) spettatori.aggiornaPreferenza(req.utente.uid, regolaSpettatori(preferenze));
    return res.json({ preferenze: aggiornaSpettatori ? preferenzeConSpettatori(preferenze) : preferenze });
  } catch {
    return res.status(503).json({ errore: "Impossibile salvare le preferenze. Riprova." });
  }
});

require("./ricerca-youtube")(app, richiediAuth);

app.get("/api/me", richiediAuth, async (req, res) => {
  if (!db) {
    return res.status(500).json({
      errore: "Servizio account non disponibile."
    });
  }

  try {
    const utente = (
      await db
        .ref("utenti/" + req.utente.uid)
        .once("value")
    ).val();

    if (!utente) {
      return res.status(404).json({
        errore: "Utente non trovato."
      });
    }

    if (utente.elo == null) {
      utente.elo = ELO_INIZIALE;

      await db
        .ref("utenti/" + req.utente.uid)
        .update({
          elo: ELO_INIZIALE
        });
    }

    res.json({
      uid: req.utente.uid,

      nickname: utente.nickname,
      email: utente.email,
      accountGoogle: Boolean(utente.googleId),
      preferenze: preferenzeConSpettatori(utente.preferenze),
      avatar: utente.avatar || null,

      // =========================================
      // DATI PERSONALI
      // =========================================
      nome: utente.nome || "",
      cognome: utente.cognome || "",
      dataNascita: utente.dataNascita || "",
      sesso: utente.sesso || "",
      citta: utente.citta || "",
      provincia: utente.provincia || "",

      ruolo: utente.ruolo || "utente",
      stato: utente.stato || "attivo",
      sospesoFino: utente.sospesoFino || null,
      avvisi: utente.avvisi || [],

      partiteVinte: utente.partiteVinte || 0,
      partiteGiocate: utente.partiteGiocate || 0,

      creatoIl: utente.creatoIl || null,
      ultimoAccesso: utente.ultimoAccesso || null,

      elo: ottieniElo(utente),

      streakVittorieMassima:
        utente.streakVittorieMassima || 0,

      vittoriaPiuVeloceSecondi:
        utente.vittoriaPiuVeloceSecondi ?? null,

      badge: calcolaBadge(utente)
    });

  } catch (err) {
    console.error(
      "Errore /api/me:",
      err
    );

    res.status(500).json({
      errore: "Errore del server."
    });
  }
});

app.post("/api/modifica-profilo", richiediAuth, async (req, res) => {

  if (!db) {
    return res.status(500).json({
      errore: "Servizio account non disponibile."
    });
  }

  try {

    const {
      nome,
      cognome,
      dataNascita,
      sesso,
      citta,
      provincia
    } = req.body || {};

    const datiAggiornati = {

      nome: pulisciTesto(nome || "", 60),

      cognome: pulisciTesto(cognome || "", 60),

      dataNascita: pulisciTesto(
        dataNascita || "",
        10
      ),

      sesso: pulisciTesto(
        sesso || "",
        20
      ),

      citta: pulisciTesto(
        citta || "",
        80
      ),

      provincia: pulisciTesto(
        provincia || "",
        80
      ),

      profiloAggiornatoIl: Date.now()

    };

    const sessiConsentiti = [
      "",
      "M",
      "F",
      "Altro"
    ];

    if (
      !sessiConsentiti.includes(
        datiAggiornati.sesso
      )
    ) {
      return res.status(400).json({
        errore: "Valore del sesso non valido."
      });
    }

    if (
      datiAggiornati.dataNascita &&
      !/^\d{4}-\d{2}-\d{2}$/.test(
        datiAggiornati.dataNascita
      )
    ) {
      return res.status(400).json({
        errore: "Data di nascita non valida."
      });
    }

    await db
      .ref(
        "utenti/" + req.utente.uid
      )
      .update(
        datiAggiornati
      );

    res.json({
      ok: true,
      ...datiAggiornati
    });

  } catch (errore) {

    console.error(
      "Errore modifica profilo:",
      errore
    );

    res.status(500).json({
      errore:
        "Errore durante il salvataggio del profilo."
    });

  }

});

app.post("/api/modifica-nickname", richiediAuth, async (req, res) => {
  if (!db) return res.status(500).json({ errore: "Servizio non disponibile." });
  try {
    const { nickname } = req.body;
    if (!nickname || !nickname.trim()) return res.status(400).json({ errore: "Inserisci un nickname." });
    const nuovoNickname = pulisciTesto(nickname, 20);
    if (nuovoNickname.length < 5 || nuovoNickname.length > 15) return res.status(400).json({ errore: "Il nickname deve contenere da 5 a 15 caratteri." });
    if (!/^[a-zA-Z0-9_ ]+$/.test(nuovoNickname)) return res.status(400).json({ errore: "Nickname non valido." });
    const nicknameLower = nuovoNickname.toLowerCase();
    const esistente = await trovaUtentePerNickname(nicknameLower);
    if (esistente && esistente.uid !== req.utente.uid) return res.status(400).json({ errore: "Questo nickname è già in uso." });
    await db.ref("utenti/" + req.utente.uid).update({ nickname: nuovoNickname, nicknameLower });
    res.cookie("token", creaToken(req.utente.uid, nuovoNickname, req.utente.ruolo), OPZIONI_COOKIE);
    res.json({ nickname: nuovoNickname });
  } catch (err) { console.error(err); res.status(500).json({ errore: "Errore del server, riprova." }); }
});

app.post("/api/carica-avatar", richiediAuth, uploadAvatar.single("avatar"), async (req, res) => {
  if (!db) return res.status(500).json({ errore: "Servizio non disponibile." });
  try {
    if (!req.file) return res.status(400).json({ errore: "Nessuna immagine ricevuta." });
    const dataUri = `data:${req.file.mimetype};base64,${req.file.buffer.toString("base64")}`;
    const avatarAggiornatoIl = Date.now();
    await db.ref("utenti/" + req.utente.uid).update({
      avatar: dataUri,
      avatarPresente: true,
      avatarAggiornatoIl
    });
    res.json({ avatar: dataUri, avatarAggiornatoIl });
  } catch (err) { console.error(err); res.status(400).json({ errore: err.message || "Errore durante il caricamento." }); }
});


// Dati minimi per l'HTML Embed dell'account.
// Evita di trasferire il pesante campo avatar base64 ad ogni controllo sessione.
app.get("/api/me-menu", richiediAuth, async (req, res) => {
  if (!db) return res.status(503).json({ errore: "Servizio account non disponibile." });

  try {
    const refUtente = db.ref("utenti/" + req.utente.uid);

    const [snapNickname, snapAvatarPresente, snapAvatarAggiornatoIl, snapPreferenze] = await Promise.all([
      refUtente.child("nickname").once("value"),
      refUtente.child("avatarPresente").once("value"),
      refUtente.child("avatarAggiornatoIl").once("value"),
      refUtente.child("preferenze").once("value")
    ]);

    const nickname = snapNickname.val() || req.utente.nickname || "Utente";
    let avatarPresente = snapAvatarPresente.val();
    let avatarAggiornatoIl = Number(snapAvatarAggiornatoIl.val()) || 0;

    // Compatibilita con gli avatar caricati prima dell'introduzione
    // dei metadati avatarPresente/avatarAggiornatoIl. Questa lettura pesante
    // avviene solo una volta per gli account vecchi; poi i flag vengono salvati.
    if (typeof avatarPresente !== "boolean") {
      const snapAvatar = await refUtente.child("avatar").once("value");
      avatarPresente = Boolean(snapAvatar.val());
      if (avatarPresente && !avatarAggiornatoIl) avatarAggiornatoIl = 1;

      await refUtente.update({
        avatarPresente,
        avatarAggiornatoIl
      });
    }

    res.set("Cache-Control", "no-store");
    return res.json({
      uid: req.utente.uid,
      nickname,
      avatarPresente,
      avatarVersione: avatarAggiornatoIl || 1,
      preferenze: preferenzeGioco(snapPreferenze.val())
    });
  } catch (err) {
    console.error("Errore /api/me-menu:", err);
    return res.status(500).json({ errore: "Errore del server." });
  }
});

// Restituisce l'avatar come una normale immagine HTTPS.
// Serve a evitare i problemi di data: URI / Blob URL dentro gli HTML Embed Wix.
app.get("/api/avatar/:uid", async (req, res) => {
  if (!db) return res.status(503).end();

  try {
    const uid = String(req.params.uid || "").trim();
    if (!uid || uid.length > 128) return res.status(400).end();

    const avatar = (await db.ref("utenti/" + uid + "/avatar").once("value")).val();
    if (!avatar || typeof avatar !== "string") return res.status(404).end();

    const valore = avatar.trim();

    // Avatar Google o altro URL HTTPS già remoto.
    if (/^https:\/\//i.test(valore)) {
      res.set("Cross-Origin-Resource-Policy", "cross-origin");
      res.set("Cache-Control", "private, max-age=86400");
      return res.redirect(302, valore);
    }

    // Avatar caricato dal sito e memorizzato in Firebase come data URI.
    const match = valore.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/i);
    if (!match) return res.status(415).end();

    const mime = match[1].toLowerCase();
    const base64 = match[2].replace(/\s/g, "");
    const buffer = Buffer.from(base64, "base64");

    if (!buffer.length) return res.status(404).end();

    res.set({
      "Content-Type": mime,
      "Content-Length": String(buffer.length),
      "Cache-Control": "private, max-age=86400",
      "X-Content-Type-Options": "nosniff",
      "Cross-Origin-Resource-Policy": "cross-origin"
    });

    return res.send(buffer);
  } catch (err) {
    console.error("Errore lettura avatar:", err);
    return res.status(500).end();
  }
});

app.get("/api/top-giocatori", async (req, res) => {
  try {
    if (!db) return res.json({ giocatori: [] });
    const utenti = (await db.ref("utenti").once("value")).val() || {};
    const top = Object.values(utenti).map(u => ({ nickname: u.nickname || "Sconosciuto", vinte: u.partiteVinte || 0, giocate: u.partiteGiocate || 0 }))
      .sort((a, b) => (b.vinte !== a.vinte ? b.vinte - a.vinte : b.giocate - a.giocate)).slice(0, 10);
    res.json({ giocatori: top });
  } catch (e) { console.error("Errore classifica:", e); res.status(500).json({ giocatori: [] }); }
});

// ============================================================
// ===== CLASSIFICA GENERALE SOCIAL GAMING =====
// Espone solo nickname e statistiche pubbliche. Nessuna email o UID viene restituito.
app.get("/api/classifica-generale", async (req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    if (!db) {
      return res.status(503).json({ errore: "Database non disponibile." });
    }

    const utenti = (await db.ref("utenti").once("value")).val() || {};
    const giocatori = [];

    for (const utente of Object.values(utenti)) {
      if (!utente || typeof utente !== "object" || !utente.nickname) continue;
      if (utente.stato === "bannato" || utente.stato === "sospeso") continue;
      if (utente.emailVerificata === false) continue;

      const eloGiochi = [];
      let giocateTotali = 0;
      let vinteTotali = 0;

      // Statistiche generali salvate direttamente sul profilo (gioco principale).
      const giocateBase = Math.max(0, Number(utente.partiteGiocate) || 0);
      const vinteBase = Math.max(0, Number(utente.partiteVinte) || 0);
      giocateTotali += giocateBase;
      vinteTotali += vinteBase;

      if (giocateBase > 0) {
        const eloBase = utente.elo != null && Number.isFinite(Number(utente.elo))
          ? Number(utente.elo)
          : ELO_INIZIALE;
        eloGiochi.push(eloBase);
      }

      // Somma anche le statistiche separate dei giochi (ad es. Dama e Othello).
      const giochiUtente = utente.giochi && typeof utente.giochi === "object"
        ? Object.values(utente.giochi)
        : [];

      for (const stats of giochiUtente) {
        if (!stats || typeof stats !== "object") continue;
        const giocate = Math.max(0, Number(stats.partiteGiocate) || 0);
        const vinte = Math.max(0, Number(stats.partiteVinte) || 0);
        giocateTotali += giocate;
        vinteTotali += vinte;

        if (giocate > 0) {
          const eloGioco = stats.elo != null && Number.isFinite(Number(stats.elo))
            ? Number(stats.elo)
            : ELO_INIZIALE;
          eloGiochi.push(eloGioco);
        }
      }

      const eloGenerale = eloGiochi.length
        ? Math.round(eloGiochi.reduce((somma, valore) => somma + valore, 0) / eloGiochi.length)
        : ELO_INIZIALE;

      giocatori.push({
        nickname: String(utente.nickname).slice(0, 30),
        elo: eloGenerale,
        vinte: vinteTotali,
        giocate: giocateTotali
      });
    }

    giocatori.sort((a, b) =>
      b.elo - a.elo ||
      b.vinte - a.vinte ||
      b.giocate - a.giocate ||
      a.nickname.localeCompare(b.nickname, "it", { sensitivity: "base" })
    );

    return res.json({
      totale: giocatori.length,
      aggiornataIl: Date.now(),
      giocatori: giocatori.map((giocatore, indice) => ({
        posizione: indice + 1,
        ...giocatore
      }))
    });
  } catch (errore) {
    console.error("Errore classifica generale:", errore.message);
    return res.status(500).json({ errore: "Impossibile caricare la classifica generale." });
  }
});

// COMMUNITY - API REALI (Firebase Realtime Database)
// ============================================================

const COMMUNITY_CATEGORIE = new Set([
  "discussioni",
  "strategie",
  "eventi",
  "supporto"
]);

const limiteCommunityPost = rateLimit({
  windowMs: 60 * 1000,
  max: 8,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    errore: "Stai pubblicando troppo velocemente. Riprova tra poco."
  }
});

const limiteCommunityCommenti = rateLimit({
  windowMs: 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    errore: "Stai commentando troppo velocemente. Rallenta un po'."
  }
});

const limiteCommunityAzioni = rateLimit({
  windowMs: 60 * 1000,
  max: 90,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    errore: "Troppe azioni in poco tempo. Riprova tra qualche secondo."
  }
});


function communityCategoria(categoria) {

  const valore =
    String(categoria || "")
      .trim()
      .toLowerCase();

  return COMMUNITY_CATEGORIE.has(valore)
    ? valore
    : "discussioni";

}


function communityNumero(valore) {

  const n =
    Number(valore || 0);

  return Number.isFinite(n) && n > 0
    ? Math.floor(n)
    : 0;

}


function communityId(valore) {

  return String(valore || "")
    .replace(/[^a-zA-Z0-9_-]/g, "")
    .substring(0, 100);

}


async function communityProfilo(uid) {

  if (!db || !uid) {
    return null;
  }

  const snapshot =
    await db
      .ref("utenti/" + uid)
      .once("value");

  const u =
    snapshot.val();

  if (!u) {
    return null;
  }

  return {
    uid,
    nickname:
      u.nickname || "Giocatore",

    avatar:
      u.avatar || null,

    ruolo:
      u.ruolo || "utente",

    stato:
      u.stato || "attivo",

    sospesoFino:
      u.sospesoFino || null
  };

}


async function communityUtenteScrittura(
  req,
  res
) {

  const u =
    await communityProfilo(
      req.utente &&
      req.utente.uid
    );


  if (!u) {

    res.status(404).json({
      errore: "Utente non trovato."
    });

    return null;

  }


  if (
    u.stato ===
    "bannato"
  ) {

    res.status(403).json({
      errore:
        "Il tuo account è stato bannato."
    });

    return null;

  }


  if (
    u.stato === "sospeso" &&
    u.sospesoFino &&
    Number(u.sospesoFino) >
      Date.now()
  ) {

    res.status(403).json({
      errore:
        "Il tuo account è sospeso fino al " +
        new Date(
          u.sospesoFino
        ).toLocaleString(
          "it-IT"
        ) +
        "."
    });

    return null;

  }


  return u;

}


async function communityAggiornaContatore(
  ref,
  delta
) {

  const risultato =
    await ref.transaction(
      valore =>
        Math.max(
          0,
          communityNumero(
            valore
          ) + delta
        )
    );


  return communityNumero(
    risultato.snapshot.val()
  );

}


function communityPostJson(
  id,
  post,
  profilo,
  stato = {}
) {

  return {

    id,

    uidAutore:
      post.uidAutore ||
      null,

    nicknameAutore:
      (
        profilo &&
        profilo.nickname
      ) ||
      post.nicknameAutore ||
      "Giocatore",

    avatarAutore:
      (
        profilo &&
        profilo.avatar
      ) ||
      null,

    ruoloAutore:
      (
        profilo &&
        profilo.ruolo
      ) ||
      post.ruoloAutore ||
      "utente",

    categoria:
      communityCategoria(
        post.categoria
      ),

    titolo:
      String(
        post.titolo || ""
      ),

    testo:
      String(
        post.testo || ""
      ),

    creatoIl:
      Number(
        post.creatoIl || 0
      ),

    aggiornatoIl:
      Number(
        post.aggiornatoIl ||
        post.creatoIl ||
        0
      ),

    conteggioReazioni:
      communityNumero(
        post.conteggioReazioni
      ),

    conteggioCommenti:
      communityNumero(
        post.conteggioCommenti
      ),

    conteggioCondivisioni:
      communityNumero(
        post.conteggioCondivisioni
      ),

    mioLike:
      stato.mioLike === true,

    salvato:
      stato.salvato === true,

    puoEliminare:
      stato.puoEliminare === true

  };

}


// ============================================================
// GET FEED COMMUNITY
// ============================================================

app.get(
  "/api/community/posts",
  async (req, res) => {

    if (!db) {

      return res
        .status(500)
        .json({
          errore:
            "Servizio Community non disponibile."
        });

    }


    try {

      const token =
        verificaToken(
          estraiTokenHeader(req)
        );


      const mioUid =
        token?.uid ||
        null;


      const mioRuolo =
        token?.ruolo ||
        "utente";


      const limite =
        Math.min(
          100,
          Math.max(
            1,
            parseInt(
              req.query.limit,
              10
            ) || 60
          )
        );


      const snapshot =
        await db
          .ref(
            "community/posts"
          )
          .orderByChild(
            "creatoIl"
          )
          .limitToLast(
            limite
          )
          .once(
            "value"
          );


      const posts =
        Object.entries(
          snapshot.val() ||
          {}
        )
          .map(
            ([id, post]) => ({
              id,
              ...post
            })
          )
          .sort(
            (a, b) =>
              Number(
                b.creatoIl ||
                0
              ) -
              Number(
                a.creatoIl ||
                0
              )
          );


      const autori =
        [
          ...new Set(
            posts
              .map(
                post =>
                  post.uidAutore
              )
              .filter(
                Boolean
              )
          )
        ];


      const profili =
        {};


      await Promise.all(

        autori.map(

          async uid => {

            try {

              profili[uid] =
                await communityProfilo(
                  uid
                );

            } catch (
              errore
            ) {

              profili[uid] =
                null;

            }

          }

        )

      );


      let mieiLike =
        {};

      let mieiSalvati =
        {};


      if (
        mioUid
      ) {

        const [
          snapshotLike,
          snapshotSalvati
        ] =
          await Promise.all([

            db
              .ref(
                "community/reazioniUtente/" +
                mioUid
              )
              .once(
                "value"
              ),

            db
              .ref(
                "community/salvati/" +
                mioUid
              )
              .once(
                "value"
              )

          ]);


        mieiLike =
          snapshotLike.val() ||
          {};


        mieiSalvati =
          snapshotSalvati.val() ||
          {};

      }


      res.json({

        posts:
          posts.map(

            post =>
              communityPostJson(

                post.id,

                post,

                profili[
                  post.uidAutore
                ],

                {

                  mioLike:
                    mieiLike[
                      post.id
                    ] === true,

                  salvato:
                    mieiSalvati[
                      post.id
                    ] === true,

                  puoEliminare:
                    !!(
                      mioUid &&
                      (
                        post.uidAutore ===
                          mioUid
                        ||
                        mioRuolo ===
                          "admin"
                      )
                    )

                }

              )

          )

      });


    } catch (
      errore
    ) {

      console.error(
        "Errore GET Community:",
        errore
      );


      res
        .status(500)
        .json({
          errore:
            "Errore durante il caricamento della Community."
        });

    }

  }
);


// ============================================================
// CREA NUOVO POST
// ============================================================

app.post(
  "/api/community/posts",

  limiteCommunityPost,

  richiediAuth,

  async (req, res) => {

    if (!db) {

      return res
        .status(500)
        .json({
          errore:
            "Servizio Community non disponibile."
        });

    }


    try {

      const profilo =
        await communityUtenteScrittura(
          req,
          res
        );


      if (
        !profilo
      ) {
        return;
      }


      const categoria =
        communityCategoria(
          req.body?.categoria
        );


      const titolo =
        pulisciTesto(
          req.body?.titolo,
          100
        );


      const testo =
        pulisciTesto(
          req.body?.testo,
          1200
        );


      if (
        titolo.length < 3
      ) {

        return res
          .status(400)
          .json({
            errore:
              "Il titolo deve contenere almeno 3 caratteri."
          });

      }


      if (
        !testo
      ) {

        return res
          .status(400)
          .json({
            errore:
              "Scrivi un messaggio prima di pubblicare."
          });

      }


      const riferimento =
        db
          .ref(
            "community/posts"
          )
          .push();


      const ora =
        Date.now();


      const post = {

        uidAutore:
          req.utente.uid,

        nicknameAutore:
          profilo.nickname,

        ruoloAutore:
          profilo.ruolo,

        categoria,

        titolo,

        testo,

        creatoIl:
          ora,

        aggiornatoIl:
          ora,

        conteggioReazioni:
          0,

        conteggioCommenti:
          0,

        conteggioCondivisioni:
          0

      };


      await riferimento.set(
        post
      );


      res
        .status(201)
        .json({

          ok:
            true,

          post:
            communityPostJson(
              riferimento.key,
              post,
              profilo,
              {
                puoEliminare:
                  true
              }
            )

        });


    } catch (
      errore
    ) {

      console.error(
        "Errore creazione post Community:",
        errore
      );


      res
        .status(500)
        .json({
          errore:
            "Errore durante la pubblicazione del post."
        });

    }

  }
);


// ============================================================
// ELIMINA POST
// Autore del post oppure amministratore
// ============================================================

app.delete(
  "/api/community/posts/:postId",

  limiteCommunityAzioni,

  richiediAuth,

  async (req, res) => {

    if (!db) {

      return res
        .status(500)
        .json({
          errore:
            "Servizio Community non disponibile."
        });

    }


    try {

      const profilo =
        await communityUtenteScrittura(
          req,
          res
        );


      if (
        !profilo
      ) {
        return;
      }


      const postId =
        communityId(
          req.params.postId
        );


      if (
        !postId
      ) {

        return res
          .status(400)
          .json({
            errore:
              "ID post non valido."
          });

      }


      const riferimentoPost =
        db.ref(
          "community/posts/" +
          postId
        );


      const post =
        (
          await riferimentoPost
            .once(
              "value"
            )
        ).val();


      if (
        !post
      ) {

        return res
          .status(404)
          .json({
            errore:
              "Post non trovato."
          });

      }


      if (
        post.uidAutore !==
          req.utente.uid
        &&
        profilo.ruolo !==
          "admin"
      ) {

        return res
          .status(403)
          .json({
            errore:
              "Non puoi eliminare questo post."
          });

      }


      const [
        snapshotReazioni,
        snapshotSalvati
      ] =
        await Promise.all([

          db
            .ref(
              "community/reazioni/" +
              postId
            )
            .once(
              "value"
            ),

          db
            .ref(
              "community/salvatiPost/" +
              postId
            )
            .once(
              "value"
            )

        ]);


      const aggiornamenti = {

        [
          "community/posts/" +
          postId
        ]:
          null,

        [
          "community/commenti/" +
          postId
        ]:
          null,

        [
          "community/reazioni/" +
          postId
        ]:
          null,

        [
          "community/condivisioni/" +
          postId
        ]:
          null,

        [
          "community/segnalazioni/" +
          postId
        ]:
          null,

        [
          "community/salvatiPost/" +
          postId
        ]:
          null

      };


      Object.keys(
        snapshotReazioni.val() ||
        {}
      ).forEach(
        uid => {

          aggiornamenti[
            `community/reazioniUtente/${uid}/${postId}`
          ] =
            null;

        }
      );


      Object.keys(
        snapshotSalvati.val() ||
        {}
      ).forEach(
        uid => {

          aggiornamenti[
            `community/salvati/${uid}/${postId}`
          ] =
            null;

        }
      );


      await db
        .ref()
        .update(
          aggiornamenti
        );


      res.json({
        ok:
          true
      });


    } catch (
      errore
    ) {

      console.error(
        "Errore eliminazione post Community:",
        errore
      );


      res
        .status(500)
        .json({
          errore:
            "Errore durante l'eliminazione del post."
        });

    }

  }
);


// ============================================================
// LIKE / TOGLI LIKE
// ============================================================

app.post(
  "/api/community/posts/:postId/reazione",

  limiteCommunityAzioni,

  richiediAuth,

  async (req, res) => {

    if (!db) {

      return res
        .status(500)
        .json({
          errore:
            "Servizio Community non disponibile."
        });

    }


    try {

      const profilo =
        await communityUtenteScrittura(
          req,
          res
        );


      if (
        !profilo
      ) {
        return;
      }


      const postId =
        communityId(
          req.params.postId
        );


      const riferimentoPost =
        db.ref(
          "community/posts/" +
          postId
        );


      if (
        !(
          await riferimentoPost
            .once(
              "value"
            )
        ).exists()
      ) {

        return res
          .status(404)
          .json({
            errore:
              "Post non trovato."
          });

      }


      const riferimentoLike =
        db.ref(
          `community/reazioni/${postId}/${req.utente.uid}`
        );


      const transazione =
        await riferimentoLike
          .transaction(
            valore =>
              valore === true
                ? null
                : true
          );


      const attiva =
        transazione
          .snapshot
          .val() ===
        true;


      await db
        .ref(
          `community/reazioniUtente/${req.utente.uid}/${postId}`
        )
        .set(
          attiva
            ? true
            : null
        );


      const conteggio =
        await communityAggiornaContatore(

          riferimentoPost.child(
            "conteggioReazioni"
          ),

          attiva
            ? 1
            : -1

        );


      res.json({

        ok:
          true,

        attiva,

        conteggio

      });


    } catch (
      errore
    ) {

      console.error(
        "Errore reazione Community:",
        errore
      );


      res
        .status(500)
        .json({
          errore:
            "Errore durante l'aggiornamento della reazione."
        });

    }

  }
);


// ============================================================
// SALVA / RIMUOVI POST SALVATO
// ============================================================

app.post(
  "/api/community/posts/:postId/salva",

  limiteCommunityAzioni,

  richiediAuth,

  async (req, res) => {

    if (!db) {

      return res
        .status(500)
        .json({
          errore:
            "Servizio Community non disponibile."
        });

    }


    try {

      const profilo =
        await communityUtenteScrittura(
          req,
          res
        );


      if (
        !profilo
      ) {
        return;
      }


      const postId =
        communityId(
          req.params.postId
        );


      const esiste =
        (
          await db
            .ref(
              "community/posts/" +
              postId
            )
            .once(
              "value"
            )
        ).exists();


      if (
        !esiste
      ) {

        return res
          .status(404)
          .json({
            errore:
              "Post non trovato."
          });

      }


      const riferimento =
        db.ref(
          `community/salvati/${req.utente.uid}/${postId}`
        );


      const transazione =
        await riferimento
          .transaction(
            valore =>
              valore === true
                ? null
                : true
          );


      const salvato =
        transazione
          .snapshot
          .val() ===
        true;


      await db
        .ref(
          `community/salvatiPost/${postId}/${req.utente.uid}`
        )
        .set(
          salvato
            ? true
            : null
        );


      res.json({

        ok:
          true,

        salvato

      });


    } catch (
      errore
    ) {

      console.error(
        "Errore salvataggio Community:",
        errore
      );


      res
        .status(500)
        .json({
          errore:
            "Errore durante il salvataggio del post."
        });

    }

  }
);


// ============================================================
// CARICA COMMENTI DI UN POST
// ============================================================

app.get(
  "/api/community/posts/:postId/commenti",

  async (req, res) => {

    if (!db) {

      return res
        .status(500)
        .json({
          errore:
            "Servizio Community non disponibile."
        });

    }


    try {

      const postId =
        communityId(
          req.params.postId
        );


      const postEsiste =
        (
          await db
            .ref(
              "community/posts/" +
              postId
            )
            .once(
              "value"
            )
        ).exists();


      if (
        !postEsiste
      ) {

        return res
          .status(404)
          .json({
            errore:
              "Post non trovato."
          });

      }


      const token =
        verificaToken(
          estraiTokenHeader(req)
        );


      const mioUid =
        token?.uid ||
        null;


      const mioRuolo =
        token?.ruolo ||
        "utente";


      const snapshot =
        await db
          .ref(
            "community/commenti/" +
            postId
          )
          .orderByChild(
            "creatoIl"
          )
          .limitToLast(
            100
          )
          .once(
            "value"
          );


      const commenti =
        Object.entries(
          snapshot.val() ||
          {}
        )
          .map(
            ([id, commento]) => ({
              id,
              ...commento
            })
          )
          .sort(
            (a, b) =>
              Number(
                a.creatoIl ||
                0
              ) -
              Number(
                b.creatoIl ||
                0
              )
          );


      const autori =
        [
          ...new Set(
            commenti
              .map(
                commento =>
                  commento.uidAutore
              )
              .filter(
                Boolean
              )
          )
        ];


      const profili =
        {};


      await Promise.all(

        autori.map(

          async uid => {

            try {

              profili[uid] =
                await communityProfilo(
                  uid
                );

            } catch (
              errore
            ) {

              profili[uid] =
                null;

            }

          }

        )

      );


      res.json({

        commenti:
          commenti.map(
            commento => ({

              id:
                commento.id,

              uidAutore:
                commento.uidAutore ||
                null,

              nicknameAutore:
                profili[
                  commento.uidAutore
                ]?.nickname ||
                commento.nicknameAutore ||
                "Giocatore",

              avatarAutore:
                profili[
                  commento.uidAutore
                ]?.avatar ||
                null,

              testo:
                String(
                  commento.testo ||
                  ""
                ),

              creatoIl:
                Number(
                  commento.creatoIl ||
                  0
                ),

              puoEliminare:
                !!(
                  mioUid &&
                  (
                    commento.uidAutore ===
                      mioUid
                    ||
                    mioRuolo ===
                      "admin"
                  )
                )

            })
          )

      });


    } catch (
      errore
    ) {

      console.error(
        "Errore caricamento commenti Community:",
        errore
      );


      res
        .status(500)
        .json({
          errore:
            "Errore durante il caricamento dei commenti."
        });

    }

  }
);


// ============================================================
// CREA COMMENTO
// ============================================================

app.post(
  "/api/community/posts/:postId/commenti",

  limiteCommunityCommenti,

  richiediAuth,

  async (req, res) => {

    if (!db) {

      return res
        .status(500)
        .json({
          errore:
            "Servizio Community non disponibile."
        });

    }


    try {

      const profilo =
        await communityUtenteScrittura(
          req,
          res
        );


      if (
        !profilo
      ) {
        return;
      }


      const postId =
        communityId(
          req.params.postId
        );


      const testo =
        pulisciTesto(
          req.body?.testo,
          600
        );


      if (
        !testo
      ) {

        return res
          .status(400)
          .json({
            errore:
              "Scrivi un commento prima di inviare."
          });

      }


      const riferimentoPost =
        db.ref(
          "community/posts/" +
          postId
        );


      const post =
        (
          await riferimentoPost
            .once(
              "value"
            )
        ).val();


      if (
        !post
      ) {

        return res
          .status(404)
          .json({
            errore:
              "Post non trovato."
          });

      }


      const riferimentoCommento =
        db
          .ref(
            "community/commenti/" +
            postId
          )
          .push();


      const ora =
        Date.now();


      const commento = {

        uidAutore:
          req.utente.uid,

        nicknameAutore:
          profilo.nickname,

        testo,

        creatoIl:
          ora

      };


      await riferimentoCommento.set(
        commento
      );


      const conteggio =
        await communityAggiornaContatore(

          riferimentoPost.child(
            "conteggioCommenti"
          ),

          1

        );


      // Notifica l'autore del post.
      // Se la notifica fallisce, il commento rimane comunque valido.

      if (
        post.uidAutore &&
        post.uidAutore !==
          req.utente.uid
      ) {

        try {

          await db
            .ref(
              `utenti/${post.uidAutore}/notifiche`
            )
            .push({

              tipo:
                "commentoCommunity",

              testo:
                `${profilo.nickname} ha commentato il tuo post nella Community`,

              data:
                ora,

              letta:
                false,

              daUid:
                req.utente.uid,

              daNome:
                profilo.nickname,

              postId

            });


        } catch (
          erroreNotifica
        ) {

          console.warn(
            "Notifica commento Community non inviata:",
            erroreNotifica.message
          );

        }

      }


      res
        .status(201)
        .json({

          ok:
            true,

          conteggio,

          commento: {

            id:
              riferimentoCommento.key,

            uidAutore:
              req.utente.uid,

            nicknameAutore:
              profilo.nickname,

            avatarAutore:
              profilo.avatar,

            testo,

            creatoIl:
              ora,

            puoEliminare:
              true

          }

        });


    } catch (
      errore
    ) {

      console.error(
        "Errore nuovo commento Community:",
        errore
      );


      res
        .status(500)
        .json({
          errore:
            "Errore durante la pubblicazione del commento."
        });

    }

  }
);


// ============================================================
// ELIMINA COMMENTO
// ============================================================

app.delete(
  "/api/community/posts/:postId/commenti/:commentoId",

  limiteCommunityAzioni,

  richiediAuth,

  async (req, res) => {

    if (!db) {

      return res
        .status(500)
        .json({
          errore:
            "Servizio Community non disponibile."
        });

    }


    try {

      const profilo =
        await communityUtenteScrittura(
          req,
          res
        );


      if (
        !profilo
      ) {
        return;
      }


      const postId =
        communityId(
          req.params.postId
        );


      const commentoId =
        communityId(
          req.params.commentoId
        );


      const riferimento =
        db.ref(
          `community/commenti/${postId}/${commentoId}`
        );


      const commento =
        (
          await riferimento
            .once(
              "value"
            )
        ).val();


      if (
        !commento
      ) {

        return res
          .status(404)
          .json({
            errore:
              "Commento non trovato."
          });

      }


      if (
        commento.uidAutore !==
          req.utente.uid
        &&
        profilo.ruolo !==
          "admin"
      ) {

        return res
          .status(403)
          .json({
            errore:
              "Non puoi eliminare questo commento."
          });

      }


      await riferimento.remove();


      const conteggio =
        await communityAggiornaContatore(

          db.ref(
            `community/posts/${postId}/conteggioCommenti`
          ),

          -1

        );


      res.json({

        ok:
          true,

        conteggio

      });


    } catch (
      errore
    ) {

      console.error(
        "Errore eliminazione commento Community:",
        errore
      );


      res
        .status(500)
        .json({
          errore:
            "Errore durante l'eliminazione del commento."
        });

    }

  }
);


// ============================================================
// REGISTRA CONDIVISIONE
// Una condivisione conteggiata una sola volta per account
// ============================================================

app.post(
  "/api/community/posts/:postId/condivisione",

  limiteCommunityAzioni,

  richiediAuth,

  async (req, res) => {

    if (!db) {

      return res
        .status(500)
        .json({
          errore:
            "Servizio Community non disponibile."
        });

    }


    try {

      const profilo =
        await communityUtenteScrittura(
          req,
          res
        );


      if (
        !profilo
      ) {
        return;
      }


      const postId =
        communityId(
          req.params.postId
        );


      const riferimentoPost =
        db.ref(
          "community/posts/" +
          postId
        );


      const post =
        (
          await riferimentoPost
            .once(
              "value"
            )
        ).val();


      if (
        !post
      ) {

        return res
          .status(404)
          .json({
            errore:
              "Post non trovato."
          });

      }


      const riferimento =
        db.ref(
          `community/condivisioni/${postId}/${req.utente.uid}`
        );


      const giaCondiviso =
        (
          await riferimento
            .once(
              "value"
            )
        ).val() ===
        true;


      let conteggio =
        communityNumero(
          post.conteggioCondivisioni
        );


      if (
        !giaCondiviso
      ) {

        await riferimento.set(
          true
        );


        conteggio =
          await communityAggiornaContatore(

            riferimentoPost.child(
              "conteggioCondivisioni"
            ),

            1

          );

      }


      res.json({

        ok:
          true,

        conteggio

      });


    } catch (
      errore
    ) {

      console.error(
        "Errore condivisione Community:",
        errore
      );


      res
        .status(500)
        .json({
          errore:
            "Errore durante la registrazione della condivisione."
        });

    }

  }
);


// ============================================================
// SEGNALA POST
// ============================================================

app.post(
  "/api/community/posts/:postId/segnala",

  limiteCommunityAzioni,

  richiediAuth,

  async (req, res) => {

    if (!db) {

      return res
        .status(500)
        .json({
          errore:
            "Servizio Community non disponibile."
        });

    }


    try {

      const profilo =
        await communityUtenteScrittura(
          req,
          res
        );


      if (
        !profilo
      ) {
        return;
      }


      const postId =
        communityId(
          req.params.postId
        );


      const motivo =
        pulisciTesto(
          req.body?.motivo,
          300
        );


      if (
        !motivo
      ) {

        return res
          .status(400)
          .json({
            errore:
              "Inserisci il motivo della segnalazione."
          });

      }


      const post =
        (
          await db
            .ref(
              "community/posts/" +
              postId
            )
            .once(
              "value"
            )
        ).val();


      if (
        !post
      ) {

        return res
          .status(404)
          .json({
            errore:
              "Post non trovato."
          });

      }


      if (
        post.uidAutore ===
        req.utente.uid
      ) {

        return res
          .status(400)
          .json({
            errore:
              "Non puoi segnalare un tuo post."
          });

      }


      await db
        .ref(
          `community/segnalazioni/${postId}/${req.utente.uid}`
        )
        .set({

          uid:
            req.utente.uid,

          nickname:
            profilo.nickname,

          motivo,

          data:
            Date.now()

        });


      res.json({
        ok:
          true
      });


    } catch (
      errore
    ) {

      console.error(
        "Errore segnalazione Community:",
        errore
      );


      res
        .status(500)
        .json({
          errore:
            "Errore durante l'invio della segnalazione."
        });

    }

  }
);

// ===== CONTATTI: INVIO DIRETTO ALLA CASELLA AZIENDALE =====
app.post("/api/contatti", limiteContatti, async (req, res) => {
  try {
    gsConfigurazioneEmail();

    const categorieConsentite = [
      "Assistenza tecnica",
      "Segnalazione",
      "Collaborazioni",
      "Altro"
    ];

    let nickname = pulisciTesto(req.body?.nickname, 30);
    let email = gsEmail(req.body?.email);

    const messaggio = pulisciTesto(
      req.body?.messaggio,
      1000
    );

    const categoriaRichiesta = pulisciTesto(
      req.body?.categoria,
      40
    );

    const categoria = categorieConsentite.includes(categoriaRichiesta)
      ? categoriaRichiesta
      : "Altro";

    const datiToken = verificaToken(
      estraiTokenHeader(req)
    );

    let uidMittente = null;

    // Se l'utente è autenticato prendiamo i dati reali dal database,
    // invece di fidarci dei campi modificabili nel browser.
    if (datiToken?.uid && db) {
      const utenteDb = (
        await db
          .ref("utenti/" + datiToken.uid)
          .once("value")
      ).val();

      if (utenteDb) {
        uidMittente = datiToken.uid;

        nickname = pulisciTesto(
          utenteDb.nickname,
          30
        );

        email = gsEmail(
          utenteDb.emailLower || utenteDb.email
        );
      }
    }

    if (!nickname || nickname.length < 3) {
      return res.status(400).json({
        errore: "Inserisci un nickname valido."
      });
    }

    if (!email) {
      return res.status(400).json({
        errore: "Inserisci un indirizzo email valido."
      });
    }

    if (!messaggio) {
      return res.status(400).json({
        errore: "Scrivi un messaggio prima di inviare."
      });
    }

    const data = new Date().toLocaleString(
      "it-IT",
      {
        timeZone: "Europe/Rome",
        dateStyle: "medium",
        timeStyle: "short"
      }
    );

    // Conta l'invio nel limite email già usato dal server.
    await gsPrenotaQuota();

    await gsInviaResend(
      {
        from: GS_CONTATTI_FROM,

        // La segnalazione arriva nella tua vera casella Zoho.
        to: [
          "account@giochisocieta.com"
        ],

        // Premendo "Rispondi" da Zoho rispondi direttamente
        // all'utente che ha compilato il modulo.
        reply_to: email,

        subject:
          "[" +
          categoria +
          "] " +
          nickname +
          " - Giochi Società",

        text:
          "Nuovo messaggio ricevuto dal sito Giochi Società\n\n" +
          "Categoria: " + categoria + "\n" +
          "Nickname: " + nickname + "\n" +
          "Email: " + email + "\n" +
          "UID: " + (uidMittente || "Ospite") + "\n" +
          "Data: " + data + "\n\n" +
          "Messaggio:\n" +
          messaggio,

        html:
          '<div style="font-family:Arial,sans-serif;max-width:680px;margin:auto;color:#202938">' +

          '<h2 style="margin-bottom:24px">Nuovo messaggio - Giochi Società</h2>' +

          '<p><strong>Categoria:</strong> ' +
          gsEscape(categoria) +
          '</p>' +

          '<p><strong>Nickname:</strong> ' +
          gsEscape(nickname) +
          '</p>' +

          '<p><strong>Email:</strong> ' +
          gsEscape(email) +
          '</p>' +

          '<p><strong>UID:</strong> ' +
          gsEscape(uidMittente || "Ospite") +
          '</p>' +

          '<p><strong>Data:</strong> ' +
          gsEscape(data) +
          '</p>' +

          '<hr style="border:0;border-top:1px solid #ddd;margin:24px 0">' +

          '<p style="white-space:pre-wrap">' +
          gsEscape(messaggio) +
          '</p>' +

          '</div>'
      },

      "gs-contatto-" +
      cryptoEmailGS.randomUUID()
    );

    return res.json({
      ok: true,
      messaggio: "Messaggio inviato correttamente."
    });

  } catch (errore) {
    console.error(
      "Errore invio contatto via email:",
      errore?.codice ||
      errore?.message ||
      errore
    );

    if (errore?.status === 429) {
      return res.status(429).json({
        errore:
          "Hai effettuato troppi invii. Riprova più tardi."
      });
    }

    return res.status(503).json({
      errore:
        "Non è stato possibile inviare il messaggio. Riprova tra poco."
    });
  }
});

// ============================================================
// SISTEMA GENERICO BADGE "NOVITÀ!" PER I GIOCHI
//
// - Lo stato è salvato SOLO nel database dell'account.
// - Nessun localStorage viene usato per ricordare la novità.
// - Il server è generico: per i giochi futuri NON va modificato.
// - Una pagina "stanze" segna la propria novità come vista soltanto
//   dopo il caricamento effettivo della pagina nel browser.
// ============================================================

const limiteNovitaGiochi = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  message: { errore: "Troppe richieste. Riprova tra poco." },
  standardHeaders: true,
  legacyHeaders: false
});

function normalizzaIdNovitaGioco(valore) {
  const id = typeof valore === "string" ? valore.trim() : "";
  return /^[A-Za-z0-9_-]{1,100}$/.test(id) ? id : null;
}

async function accountEsistePerNovita(uid) {
  if (!db || !uid) return false;
  const snapshot = await db.ref(`utenti/${uid}/nickname`).once("value");
  return snapshot.exists();
}

// Legge lo stato della novità per l'account autenticato.
app.get(
  "/api/novita/stato/:idNovita",
  limiteNovitaGiochi,
  richiediAuth,
  async (req, res) => {
    res.set("Cache-Control", "no-store");

    if (!db) {
      return res.status(503).json({
        errore: "Database non disponibile."
      });
    }

    try {
      const idNovita = normalizzaIdNovitaGioco(req.params.idNovita);
      const uid = req.utente && req.utente.uid;

      if (!idNovita || !uid) {
        return res.status(400).json({
          errore: "Richiesta non valida."
        });
      }

      if (!(await accountEsistePerNovita(uid))) {
        return res.status(401).json({
          errore: "Sessione account non valida."
        });
      }

      const snapshot = await db
        .ref(`utenti/${uid}/novitaViste/${idNovita}`)
        .once("value");

      const valore = snapshot.val();
      const vista = valore === true || Boolean(
        valore && typeof valore === "object" && valore.vista === true
      );

      return res.json({
        ok: true,
        idNovita,
        vista
      });
    } catch (errore) {
      console.error("Errore controllo novità gioco:", errore?.message || errore);
      return res.status(500).json({
        errore: "Errore durante il controllo della novità."
      });
    }
  }
);

// Segna la novità come vista per l'account autenticato.
// È idempotente: richiamarlo più volte non crea duplicati.
app.post(
  "/api/novita/segna-vista/:idNovita",
  limiteNovitaGiochi,
  richiediAuth,
  async (req, res) => {
    res.set("Cache-Control", "no-store");

    if (!db) {
      return res.status(503).json({
        errore: "Database non disponibile."
      });
    }

    try {
      const idNovita = normalizzaIdNovitaGioco(req.params.idNovita);
      const uid = req.utente && req.utente.uid;

      if (!idNovita || !uid) {
        return res.status(400).json({
          errore: "Richiesta non valida."
        });
      }

      if (!(await accountEsistePerNovita(uid))) {
        return res.status(401).json({
          errore: "Sessione account non valida."
        });
      }

      const riferimento = db.ref(`utenti/${uid}/novitaViste/${idNovita}`);
      const precedente = await riferimento.once("value");
      const valorePrecedente = precedente.val();
      const giaVista = valorePrecedente === true || Boolean(
        valorePrecedente &&
        typeof valorePrecedente === "object" &&
        valorePrecedente.vista === true
      );

      if (!giaVista) {
        await riferimento.set({
          vista: true,
          vistaIl: Date.now()
        });
      }

      return res.json({
        ok: true,
        idNovita,
        vista: true
      });
    } catch (errore) {
      console.error("Errore registrazione novità gioco:", errore?.message || errore);
      return res.status(500).json({
        errore: "Errore durante il salvataggio della novità."
      });
    }
  }
);

// ===== UTENTI BLOCCATI =====
app.get("/api/blocchi", richiediAuth, async (req, res) => {
  if (!db) return res.status(503).json({ errore: "Servizio blocchi non disponibile." });

  try {
    const mioUid = req.utente.uid;
    const tuttiBlocchi = (await db.ref("blocchi").once("value")).val() || {};
    const miei = tuttiBlocchi[mioUid] || {};
    const bloccatiDaMe = [];
    const interazioniBloccateUid = new Set(Object.keys(miei));

    for (const [uid, datiBlocco] of Object.entries(miei)) {
      const utente = (await db.ref(`utenti/${uid}`).once("value")).val();

      bloccatiDaMe.push({
        uid,
        nickname:
          utente && utente.nickname
            ? utente.nickname
            : (datiBlocco && datiBlocco.nickname) || "Utente",
        avatar: utente && utente.avatar ? utente.avatar : null,
        bloccatoIl: Number(datiBlocco && datiBlocco.bloccatoIl) || 0
      });
    }

    for (const [bloccanteUid, mappa] of Object.entries(tuttiBlocchi)) {
      if (
        bloccanteUid !== mioUid &&
        mappa &&
        mappa[mioUid]
      ) {
        interazioniBloccateUid.add(bloccanteUid);
      }
    }

    bloccatiDaMe.sort((a, b) => b.bloccatoIl - a.bloccatoIl);

    res.set("Cache-Control", "no-store");
    return res.json({
      bloccatiDaMe,
      interazioniBloccateUid: Array.from(interazioniBloccateUid)
    });
  } catch (err) {
    console.error("Errore GET /api/blocchi:", err);
    return res.status(500).json({
      errore: "Errore durante il caricamento degli utenti bloccati."
    });
  }
});

app.post("/api/blocchi", richiediAuth, async (req, res) => {
  if (!db) return res.status(503).json({ errore: "Servizio blocchi non disponibile." });

  try {
    const mioUid = req.utente.uid;
    const utenteUid = pulisciTesto(
      String((req.body || {}).utenteUid || ""),
      128
    );

    if (!utenteUid) {
      return res.status(400).json({ errore: "Utente non valido." });
    }

    if (utenteUid === mioUid) {
      return res.status(400).json({ errore: "Non puoi bloccare te stesso." });
    }

    const altroUtente = (
      await db.ref(`utenti/${utenteUid}`).once("value")
    ).val();

    if (!altroUtente) {
      return res.status(404).json({ errore: "Utente non trovato." });
    }

    const ora = Date.now();

    await db.ref().update({
      [`blocchi/${mioUid}/${utenteUid}`]: {
        bloccatoIl: ora,
        nickname: altroUtente.nickname || "Utente"
      },

      // Il blocco interrompe sempre amicizia e richieste pendenti.
      [`utenti/${mioUid}/amici/${utenteUid}`]: null,
      [`utenti/${utenteUid}/amici/${mioUid}`]: null,
      [`utenti/${mioUid}/richiesteInviate/${utenteUid}`]: null,
      [`utenti/${mioUid}/richiesteRicevute/${utenteUid}`]: null,
      [`utenti/${utenteUid}/richiesteInviate/${mioUid}`]: null,
      [`utenti/${utenteUid}/richiesteRicevute/${mioUid}`]: null
    });

    invalidaCacheBlocco(mioUid, utenteUid);

    return res.json({
      ok: true,
      statoBlocco: "bloccato_da_me",
      bloccatoIl: ora
    });
  } catch (err) {
    console.error("Errore POST /api/blocchi:", err);
    return res.status(500).json({
      errore: "Errore durante il blocco dell'utente."
    });
  }
});

app.delete("/api/blocchi/:utenteUid", richiediAuth, async (req, res) => {
  if (!db) return res.status(503).json({ errore: "Servizio blocchi non disponibile." });

  try {
    const mioUid = req.utente.uid;
    const utenteUid = pulisciTesto(String(req.params.utenteUid || ""), 128);

    if (!utenteUid || utenteUid === mioUid) {
      return res.status(400).json({ errore: "Utente non valido." });
    }

    const mioBlocco = db.ref(`blocchi/${mioUid}/${utenteUid}`);
    const snap = await mioBlocco.once("value");

    if (!snap.exists()) {
      return res.status(404).json({
        errore: "Non hai bloccato questo utente."
      });
    }

    await mioBlocco.remove();
    invalidaCacheBlocco(mioUid, utenteUid);

    return res.json({ ok: true });
  } catch (err) {
    console.error("Errore DELETE /api/blocchi/:utenteUid:", err);
    return res.status(500).json({
      errore: "Errore durante lo sblocco dell'utente."
    });
  }
});


// ===== SEGNALAZIONI GIOCATORI =====
app.post("/api/segnalazioni", limiteSegnalazioni, richiediAuth, async (req, res) => {
  if (!db) return res.status(503).json({ errore: "Servizio segnalazioni non disponibile." });

  try {
    const uidSegnalante = String(req.utente.uid || "");
    const uidSegnalato = pulisciTesto(String(req.body?.uidSegnalato || ""), 128);
    const categoria = pulisciTesto(String(req.body?.categoria || ""), 20);
    const descrizione = pulisciTesto(String(req.body?.descrizione || ""), 500);
    const categorieConsentite = new Set(["Chat", "Avatar", "Nickname"]);

    if (!uidSegnalato) return res.status(400).json({ errore: "Giocatore da segnalare non valido." });
    if (uidSegnalato === uidSegnalante) return res.status(400).json({ errore: "Non puoi segnalare il tuo stesso profilo." });
    if (!categorieConsentite.has(categoria)) return res.status(400).json({ errore: "Categoria di segnalazione non valida." });

    const [snapSegnalato, snapSegnalante] = await Promise.all([
      db.ref(`utenti/${uidSegnalato}`).once("value"),
      db.ref(`utenti/${uidSegnalante}`).once("value")
    ]);

    if (!snapSegnalato.exists()) return res.status(404).json({ errore: "Giocatore non trovato." });

    const utenteSegnalato = snapSegnalato.val() || {};
    const utenteSegnalante = snapSegnalante.val() || {};
    const ora = Date.now();

    // Per una segnalazione Chat viene congelata una copia dei log ancora
    // disponibili nel periodo di conservazione di 90 giorni.
    const logChat = categoria === "Chat"
      ? await leggiLogChatUltimi90Giorni(uidSegnalato)
      : [];

    const nuovaSegnalazione = db.ref("segnalazioni").push();
    await nuovaSegnalazione.set({
      id: nuovaSegnalazione.key,
      uidSegnalante,
      nicknameSegnalante: utenteSegnalante.nickname || req.utente.nickname || "Utente",
      uidSegnalato,
      nicknameSegnalato: utenteSegnalato.nickname || "Utente",
      avatarSegnalato: utenteSegnalato.avatar || null,
      categoria,
      descrizione,
      stato: "da_esaminare",
      data: ora,
      periodoLogGiorni: categoria === "Chat" ? 90 : null,
      numeroLogChat: logChat.length,
      logChat: categoria === "Chat" ? logChat : null
    });

    return res.json({
      ok: true,
      id: nuovaSegnalazione.key,
      logChatAllegati: categoria === "Chat" ? logChat.length : 0
    });
  } catch (errore) {
    console.error("Errore invio segnalazione giocatore:", errore);
    return res.status(500).json({ errore: "Errore durante l'invio della segnalazione." });
  }
});

// Consultazione staff delle segnalazioni giocatori.
app.get("/api/admin/segnalazioni", richiediAuth, richiediAdmin, async (req, res) => {
  if (!db) return res.status(503).json({ errore: "Servizio segnalazioni non disponibile." });

  try {
    const snap = await db.ref("segnalazioni").once("value");
    const elenco = Object.values(snap.val() || {})
      .filter(Boolean)
      .sort((a, b) => Number(b.data || 0) - Number(a.data || 0));

    return res.json({ segnalazioni: elenco });
  } catch (errore) {
    console.error("Errore lettura segnalazioni admin:", errore);
    return res.status(500).json({ errore: "Errore durante il caricamento delle segnalazioni." });
  }
});

// ===== PROFILO PUBBLICO, STORICO =====
app.get("/api/profilo-pubblico/:nickname", richiediAuth, async (req, res) => {
  if (!db) return res.status(500).json({ errore: "Servizio non disponibile." });
  try {
    const utente = await trovaUtentePerNickname(pulisciTesto(req.params.nickname, 20).toLowerCase());
    if (!utente) return res.status(404).json({ errore: "Utente non trovato." });

    if (utente.elo == null) {
      utente.elo = ELO_INIZIALE;
      await db.ref("utenti/" + utente.uid).update({ elo: ELO_INIZIALE });
    }

    const giocate = utente.partiteGiocate || 0;
    const vinte = utente.partiteVinte || 0;
    const statoBlocco = await statoBloccoTra(req.utente.uid, utente.uid);
    const statoAmiciziaCorrente =
      statoBlocco === "nessuno"
        ? await statoAmicizia(req.utente.uid, utente.uid)
        : "nessuno";

    res.json({
      uid: utente.uid,
      nickname: utente.nickname,
      avatar: utente.avatar || null,
      creatoIl: utente.creatoIl || null,
      ultimoAccesso: utente.ultimoAccesso || null,
      partiteVinte: vinte,
      partiteGiocate: giocate,
      winRate: giocate > 0 ? Math.round((vinte / giocate) * 100) : 0,
      elo: ottieniElo(utente),
      streakVittorieMassima: utente.streakVittorieMassima || 0,
      vittoriaPiuVeloceSecondi: utente.vittoriaPiuVeloceSecondi ?? null,
      badge: calcolaBadge(utente),
      statoAmicizia: statoAmiciziaCorrente,
      statoBlocco
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ errore: "Errore del server." });
  }
});

app.get("/api/storico", richiediAuth, async (req, res) => {
  if (!db) return res.status(500).json({ errore: "Servizio non disponibile." });
  try {
    let uidFiltro = req.utente.uid, nicknameFiltro = req.utente.nickname;
    if (req.query.nickname) {
      const u = await trovaUtentePerNickname(pulisciTesto(req.query.nickname, 20).toLowerCase());
      if (!u) return res.status(404).json({ errore: "Utente non trovato." });
      uidFiltro = u.uid; nicknameFiltro = u.nickname;
    }
    const tutte = (await db.ref("storicoPartite").once("value")).val() || {};
    const partite = Object.values(tutte).filter(m => m.partecipanti && m.partecipanti.some(p => p.uid === uidFiltro)).sort((a, b) => b.data - a.data).slice(0, 50);
    res.json({ uid: uidFiltro, nickname: nicknameFiltro, partite });
  } catch (err) { console.error(err); res.status(500).json({ errore: "Errore del server." }); }
});

// ===== MESSAGGI PRIVATI =====
app.get("/api/messaggi-privati/:altroUid", richiediAuth, async (req, res) => {
  if (!db) return res.status(500).json({ errore: "Servizio non disponibile." });
  try {
    if (await sonoBloccatiTraLoro(req.utente.uid, req.params.altroUid)) {
      return res.status(403).json({
        errore: "Non puoi scambiare messaggi privati con questo utente."
      });
    }

    const idConv = idConversazione(req.utente.uid, req.params.altroUid);
    const messaggi = (await db.ref("messaggiPrivati/" + idConv).once("value")).val() || {};
    const lista = Object.entries(messaggi).map(([id, m]) => ({ id, ...m })).sort((a, b) => a.data - b.data);
    const aggiornamenti = {};
    Object.entries(messaggi).forEach(([id, m]) => { if (m.aUid === req.utente.uid && !m.letto) aggiornamenti[id + "/letto"] = true; });
    if (Object.keys(aggiornamenti).length) await db.ref("messaggiPrivati/" + idConv).update(aggiornamenti);
    res.json({ messaggi: lista });
  } catch (err) { console.error(err); res.status(500).json({ errore: "Errore del server." }); }
});

app.post("/api/messaggi-privati", limiteMessaggiPrivati, richiediAuth, async (req, res) => {
  if (!db) return res.status(500).json({ errore: "Servizio non disponibile." });
  try {
    const { destinatarioUid, testo } = req.body;
    if (!destinatarioUid || !testo || !testo.trim()) return res.status(400).json({ errore: "Dati mancanti." });
    if (destinatarioUid === req.utente.uid) return res.status(400).json({ errore: "Non puoi scrivere a te stesso." });
    if (await sonoBloccatiTraLoro(req.utente.uid, destinatarioUid)) {
      return res.status(403).json({
        errore: "Non puoi scambiare messaggi privati con questo utente."
      });
    }
    const testoPulito = pulisciTesto(testo, 500);
    if (!testoPulito) return res.status(400).json({ errore: "Messaggio vuoto." });
    const mittente = (await db.ref("utenti/" + req.utente.uid).once("value")).val();
    const destinatario = (await db.ref("utenti/" + destinatarioUid).once("value")).val();
    if (!mittente || !destinatario) return res.status(404).json({ errore: "Utente non trovato." });
    const idConv = idConversazione(req.utente.uid, destinatarioUid);
    const nuovoRef = db.ref("messaggiPrivati/" + idConv).push();
    const messaggio = { daUid: req.utente.uid, daNome: mittente.nickname, aUid: destinatarioUid, aNome: destinatario.nickname, testo: testoPulito, data: Date.now(), letto: false };
    await nuovoRef.set(messaggio);
    res.json({ ok: true, messaggio: { id: nuovoRef.key, ...messaggio } });
  } catch (err) { console.error(err); res.status(500).json({ errore: "Errore durante l'invio, riprova." }); }
});

app.get("/api/conversazioni", richiediAuth, async (req, res) => {
  if (!db) return res.status(500).json({ errore: "Servizio non disponibile." });

  try {
    const [snapMessaggi, snapBlocchi] = await Promise.all([
      db.ref("messaggiPrivati").once("value"),
      db.ref("blocchi").once("value")
    ]);

    const tutte = snapMessaggi.val() || {};
    const blocchi = snapBlocchi.val() || {};
    const mioUid = req.utente.uid;
    const conversazioni = {};

    const coppiaBloccata = altroUid => Boolean(
      (blocchi[mioUid] && blocchi[mioUid][altroUid]) ||
      (blocchi[altroUid] && blocchi[altroUid][mioUid])
    );

    Object.entries(tutte).forEach(([idConv, messaggi]) => {
      if (!idConv.split("_").includes(mioUid)) return;

      const lista = Object.values(messaggi || {});
      if (!lista.length) return;

      const ultimo = [...lista].sort((a, b) => b.data - a.data)[0];
      const altroUid = ultimo.daUid === mioUid ? ultimo.aUid : ultimo.daUid;

      if (coppiaBloccata(altroUid)) return;

      const altroNome = ultimo.daUid === mioUid ? ultimo.aNome : ultimo.daNome;

      conversazioni[altroUid] = {
        altroUid,
        altroNome,
        ultimoTesto: ultimo.testo,
        ultimaData: ultimo.data,
        nonLetti: lista.filter(m => m.aUid === mioUid && !m.letto).length
      };
    });

    return res.json({
      conversazioni: Object.values(conversazioni)
        .sort((a, b) => b.ultimaData - a.ultimaData)
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ errore: "Errore del server." });
  }
});

// ===== AMICI =====
app.post("/api/amici/richiedi", limiteAmici, richiediAuth, async (req, res) => {
  if (!db) return res.status(500).json({ errore: "Servizio non disponibile." });
  try {
    const { destinatarioUid } = req.body;
    if (!destinatarioUid) return res.status(400).json({ errore: "Dati mancanti." });
    if (destinatarioUid === req.utente.uid) return res.status(400).json({ errore: "Non puoi inviare una richiesta a te stesso." });
    if (await sonoBloccatiTraLoro(req.utente.uid, destinatarioUid)) {
      return res.status(403).json({
        errore: "Non puoi inviare una richiesta di amicizia a un utente bloccato."
      });
    }
    const destinatario = (await db.ref("utenti/" + destinatarioUid).once("value")).val();
    if (!destinatario) return res.status(404).json({ errore: "Utente non trovato." });
    const stato = await statoAmicizia(req.utente.uid, destinatarioUid);
    if (stato === "amici") return res.status(400).json({ errore: "Siete già amici." });
    if (stato === "richiesta_inviata") return res.json({ ok: true });
    if (stato === "richiesta_ricevuta") return res.status(400).json({ errore: "Questo utente ti ha già inviato una richiesta: accettala dal suo profilo." });
    const mioNickname = req.utente.nickname, ora = Date.now();
    await db.ref().update({
      [`utenti/${req.utente.uid}/richiesteInviate/${destinatarioUid}`]: { aNome: destinatario.nickname, data: ora },
      [`utenti/${destinatarioUid}/richiesteRicevute/${req.utente.uid}`]: { daNome: mioNickname, data: ora }
    });
    await db.ref("utenti/" + destinatarioUid + "/notifiche").push({ tipo: "richiestaAmicizia", testo: `${mioNickname} ti ha inviato una richiesta di amicizia`, data: ora, letta: false, daUid: req.utente.uid, daNome: mioNickname });
    res.json({ ok: true });
  } catch (err) { console.error(err); res.status(500).json({ errore: "Errore del server, riprova." }); }
});

app.post("/api/amici/accetta", richiediAuth, async (req, res) => {
  if (!db) return res.status(500).json({ errore: "Servizio non disponibile." });
  try {
    const { daUid } = req.body;
    if (!daUid) return res.status(400).json({ errore: "Dati mancanti." });
    if (await sonoBloccatiTraLoro(req.utente.uid, daUid)) {
      return res.status(403).json({
        errore: "Non puoi accettare l'amicizia con un utente bloccato."
      });
    }
    if (!(await db.ref("utenti/" + req.utente.uid + "/richiesteRicevute/" + daUid).once("value")).exists()) return res.status(400).json({ errore: "Nessuna richiesta da questo utente." });
    const mioNickname = req.utente.nickname;
    await db.ref().update({
      [`utenti/${req.utente.uid}/richiesteRicevute/${daUid}`]: null, [`utenti/${daUid}/richiesteInviate/${req.utente.uid}`]: null,
      [`utenti/${req.utente.uid}/amici/${daUid}`]: true, [`utenti/${daUid}/amici/${req.utente.uid}`]: true
    });
    await db.ref("utenti/" + daUid + "/notifiche").push({ tipo: "amiciziaAccettata", testo: `${mioNickname} ha accettato la tua richiesta di amicizia`, data: Date.now(), letta: false });
    res.json({ ok: true });
  } catch (err) { console.error(err); res.status(500).json({ errore: "Errore del server, riprova." }); }
});

app.post("/api/amici/rifiuta", richiediAuth, async (req, res) => {
  if (!db) return res.status(500).json({ errore: "Servizio non disponibile." });
  try {
    const { daUid } = req.body;
    if (!daUid) return res.status(400).json({ errore: "Dati mancanti." });
    await db.ref().update({ [`utenti/${req.utente.uid}/richiesteRicevute/${daUid}`]: null, [`utenti/${daUid}/richiesteInviate/${req.utente.uid}`]: null });
    res.json({ ok: true });
  } catch (err) { console.error(err); res.status(500).json({ errore: "Errore del server, riprova." }); }
});

app.post("/api/amici/rimuovi", richiediAuth, async (req, res) => {
  if (!db) return res.status(500).json({ errore: "Servizio non disponibile." });
  try {
    const { altroUid } = req.body;
    if (!altroUid) return res.status(400).json({ errore: "Dati mancanti." });
    await db.ref().update({ [`utenti/${req.utente.uid}/amici/${altroUid}`]: null, [`utenti/${altroUid}/amici/${req.utente.uid}`]: null });
    res.json({ ok: true });
  } catch (err) { console.error(err); res.status(500).json({ errore: "Errore del server, riprova." }); }
});

app.get("/api/amici", richiediAuth, async (req, res) => {
  if (!db) return res.status(500).json({ errore: "Servizio non disponibile." });
  try {
    const uids = Object.keys((await db.ref("utenti/" + req.utente.uid + "/amici").once("value")).val() || {});
    const amici = await Promise.all(uids.map(async (uidAmico) => {
      const u = (await db.ref("utenti/" + uidAmico).once("value")).val();
      return u ? { uid: uidAmico, nickname: u.nickname, avatar: u.avatar || null } : null;
    }));
    res.json({ amici: amici.filter(Boolean) });
  } catch (err) { console.error(err); res.status(500).json({ errore: "Errore del server." }); }
});

// ===== NOTIFICHE =====
app.get("/api/notifiche", richiediAuth, async (req, res) => {
  if (!db) return res.status(500).json({ errore: "Servizio non disponibile." });
  try {
    const lista = Object.entries((await db.ref("utenti/" + req.utente.uid + "/notifiche").once("value")).val() || {}).map(([id, n]) => ({ id, ...n })).sort((a, b) => b.data - a.data).slice(0, 30);
    res.json({ notifiche: lista, nonLette: lista.filter(n => !n.letta).length });
  } catch (err) { console.error(err); res.status(500).json({ errore: "Errore del server." }); }
});

app.post("/api/notifiche/segna-lette", richiediAuth, async (req, res) => {
  if (!db) return res.status(500).json({ errore: "Servizio non disponibile." });
  try {
    const tutte = (await db.ref("utenti/" + req.utente.uid + "/notifiche").once("value")).val() || {};
    const aggiornamenti = {};
    Object.keys(tutte).forEach(id => { if (!tutte[id].letta) aggiornamenti[id + "/letta"] = true; });
    if (Object.keys(aggiornamenti).length) await db.ref("utenti/" + req.utente.uid + "/notifiche").update(aggiornamenti);
    res.json({ ok: true });
  } catch (err) { console.error(err); res.status(500).json({ errore: "Errore del server." }); }
});

// ===== AVVISI PUBBLICI DELLA PIATTAFORMA =====
const TIPI_AVVISO_PIATTAFORMA = new Set([
  "Informazione",
  "Aggiornamento",
  "Importante",
  "Manutenzione",
  "Novità"
]);

app.get("/api/avvisi", async (req, res) => {
  if (!db) return res.status(503).json({ errore: "Servizio avvisi non disponibile." });

  try {
    const valore = (await db.ref("avvisiPiattaforma").once("value")).val() || {};
    const avvisi = Object.entries(valore)
      .map(([id, avviso]) => ({ id, ...(avviso || {}) }))
      .sort((a, b) => Number(b.data || 0) - Number(a.data || 0));

    res.set("Cache-Control", "no-store");
    return res.json({ avvisi });
  } catch (errore) {
    console.error("Errore GET /api/avvisi:", errore);
    return res.status(500).json({ errore: "Errore durante il caricamento degli avvisi." });
  }
});

function contaAvvisiNonLetti(valoreAvvisi, ultimoLettoIl) {
  const ultimoLetto = Math.max(0, Number(ultimoLettoIl) || 0);
  return Object.values(valoreAvvisi || {}).reduce((totale, avviso) => {
    const data = Number(avviso && avviso.data) || 0;
    return totale + (data > ultimoLetto ? 1 : 0);
  }, 0);
}

app.get("/api/avvisi/non-letti", richiediAuth, async (req, res) => {
  if (!db) return res.status(503).json({ errore: "Servizio avvisi non disponibile." });

  try {
    const [snapAvvisi, snapUltimoLetto] = await Promise.all([
      db.ref("avvisiPiattaforma").once("value"),
      db.ref(`utenti/${req.utente.uid}/ultimoAvvisoPiattaformaLettoIl`).once("value")
    ]);

    const valoreAvvisi = snapAvvisi.val() || {};
    const ultimoLettoIl = Math.max(0, Number(snapUltimoLetto.val()) || 0);
    const ultimoAvvisoIl = Object.values(valoreAvvisi).reduce(
      (massimo, avviso) => Math.max(massimo, Number(avviso && avviso.data) || 0),
      0
    );

    res.set("Cache-Control", "no-store");
    return res.json({
      nonLetti: contaAvvisiNonLetti(valoreAvvisi, ultimoLettoIl),
      ultimoLettoIl,
      ultimoAvvisoIl
    });
  } catch (errore) {
    console.error("Errore GET /api/avvisi/non-letti:", errore);
    return res.status(500).json({ errore: "Errore durante il conteggio degli avvisi non letti." });
  }
});

app.post("/api/avvisi/segna-letti", richiediAuth, async (req, res) => {
  if (!db) return res.status(503).json({ errore: "Servizio avvisi non disponibile." });

  try {
    const [snapAvvisi, snapUltimoLetto] = await Promise.all([
      db.ref("avvisiPiattaforma").once("value"),
      db.ref(`utenti/${req.utente.uid}/ultimoAvvisoPiattaformaLettoIl`).once("value")
    ]);

    const valoreAvvisi = snapAvvisi.val() || {};
    const ultimoDisponibileIl = Object.values(valoreAvvisi).reduce(
      (massimo, avviso) => Math.max(massimo, Number(avviso && avviso.data) || 0),
      0
    );

    const finoARichiesto = Number(req.body && req.body.finoA);
    let nuovoUltimoLettoIl;

    if (ultimoDisponibileIl > 0) {
      nuovoUltimoLettoIl = Number.isFinite(finoARichiesto) && finoARichiesto > 0
        ? Math.min(Math.floor(finoARichiesto), ultimoDisponibileIl)
        : ultimoDisponibileIl;
    } else {
      // Se non esistono ancora avvisi, inizializziamo il marcatore a ora:
      // il primo avviso futuro risulterà comunque non letto.
      nuovoUltimoLettoIl = Date.now();
    }

    const ultimoGiaLettoIl = Math.max(0, Number(snapUltimoLetto.val()) || 0);
    nuovoUltimoLettoIl = Math.max(ultimoGiaLettoIl, nuovoUltimoLettoIl);

    await db
      .ref(`utenti/${req.utente.uid}/ultimoAvvisoPiattaformaLettoIl`)
      .set(nuovoUltimoLettoIl);

    return res.json({
      ok: true,
      ultimoLettoIl: nuovoUltimoLettoIl,
      nonLetti: contaAvvisiNonLetti(valoreAvvisi, nuovoUltimoLettoIl)
    });
  } catch (errore) {
    console.error("Errore POST /api/avvisi/segna-letti:", errore);
    return res.status(500).json({ errore: "Errore durante l'aggiornamento degli avvisi letti." });
  }
});

app.post("/api/admin/avvisi", richiediAdmin, async (req, res) => {
  if (!db) return res.status(503).json({ errore: "Servizio avvisi non disponibile." });

  try {
    const titolo = pulisciTesto(req.body && req.body.titolo, 120);
    const messaggio = pulisciTesto(req.body && req.body.messaggio, 2000);
    const tipo = pulisciTesto(req.body && req.body.tipo, 30) || "Informazione";

    if (!titolo) return res.status(400).json({ errore: "Inserisci un titolo." });
    if (!messaggio) return res.status(400).json({ errore: "Inserisci il testo dell'avviso." });
    if (!TIPI_AVVISO_PIATTAFORMA.has(tipo)) {
      return res.status(400).json({ errore: "Tipo di avviso non valido." });
    }

    const data = Date.now();
    const nuovoRef = db.ref("avvisiPiattaforma").push();
    const avviso = {
      titolo,
      tipo,
      messaggio,
      data,
      pubblicatoDa: req.utenteAdmin.nickname || "Staff",
      pubblicatoDaUid: req.utenteAdmin.uid
    };

    await nuovoRef.set(avviso);
    return res.status(201).json({ ok: true, avviso: { id: nuovoRef.key, ...avviso } });
  } catch (errore) {
    console.error("Errore POST /api/admin/avvisi:", errore);
    return res.status(500).json({ errore: "Errore durante la pubblicazione dell'avviso." });
  }
});

app.delete("/api/admin/avvisi/:id", richiediAdmin, async (req, res) => {
  if (!db) return res.status(503).json({ errore: "Servizio avvisi non disponibile." });

  try {
    const id = String(req.params.id || "").trim();
    if (!id || id.length > 128 || /[.#$\[\]\/]/.test(id)) {
      return res.status(400).json({ errore: "Avviso non valido." });
    }

    const ref = db.ref("avvisiPiattaforma/" + id);
    const snap = await ref.once("value");
    if (!snap.exists()) return res.status(404).json({ errore: "Avviso non trovato." });

    await ref.remove();
    return res.json({ ok: true, id });
  } catch (errore) {
    console.error("Errore DELETE /api/admin/avvisi/:id:", errore);
    return res.status(500).json({ errore: "Errore durante l'eliminazione dell'avviso." });
  }
});

// ===== API ADMIN =====
app.get("/api/admin/utenti", richiediAdmin, async (req, res) => {
  if (!db) return res.status(500).json({ errore: "Database non disponibile." });
  const val = (await db.ref("utenti").once("value")).val() || {};
  res.json({ utenti: Object.keys(val).map(uid => ({ uid, email: val[uid].email, nickname: val[uid].nickname, stato: val[uid].stato, sospesoFino: val[uid].sospesoFino, avvisi: val[uid].avvisi || [], ruolo: val[uid].ruolo || "utente" })) });
});
app.post("/api/admin/avviso", richiediAdmin, async (req, res) => {
  if (!db) return res.status(503).json({ errore: "Database non disponibile." });
  try {
    const uid = String(req.body && req.body.uid || "").trim();
    const motivo = pulisciTesto(req.body && req.body.motivo, 1000);
    if (!uid || !motivo) return res.status(400).json({ errore: "Dati mancanti." });

    const utenteSnap = await db.ref("utenti/" + uid).once("value");
    if (!utenteSnap.exists()) return res.status(404).json({ errore: "Utente non trovato." });

    const ref = db.ref("utenti/" + uid + "/avvisi");
    const avvisiAttuali = (await ref.once("value")).val() || [];
    const lista = Array.isArray(avvisiAttuali) ? avvisiAttuali : Object.values(avvisiAttuali);
    lista.push({ data: Date.now(), motivo });
    await ref.set(lista);
    await db.ref("utenti/" + uid + "/notifiche").push({
      tipo: "avviso",
      testo: "Hai ricevuto un avviso dallo staff",
      data: Date.now(),
      letta: false
    });
    return res.json({ ok: true });
  } catch (errore) {
    console.error("Errore POST /api/admin/avviso:", errore);
    return res.status(500).json({ errore: "Errore durante l'invio dell'avviso all'utente." });
  }
});
app.post("/api/admin/sospendi", richiediAdmin, async (req, res) => {
  const { uid, giorni, motivo } = req.body;
  if (!uid || !giorni) return res.status(400).json({ errore: "Dati mancanti." });
  if (uid === req.utenteAdmin.uid) return res.status(400).json({ errore: "Non puoi sospendere il tuo stesso account." });
  await db.ref("utenti/" + uid).update({ stato: "sospeso", sospesoFino: Date.now() + (parseInt(giorni) * 24 * 60 * 60 * 1000), motivoSospensione: motivo || "" });
  res.json({ ok: true });
});
app.post("/api/admin/rimuovi-sospensione", richiediAdmin, async (req, res) => {
  const { uid } = req.body;
  if (!uid) return res.status(400).json({ errore: "Dati mancanti." });
  await db.ref("utenti/" + uid).update({ stato: "attivo", sospesoFino: null });
  res.json({ ok: true });
});
app.post("/api/admin/banna", richiediAdmin, async (req, res) => {
  const { uid, motivo } = req.body;
  if (!uid) return res.status(400).json({ errore: "Dati mancanti." });
  if (uid === req.utenteAdmin.uid) return res.status(400).json({ errore: "Non puoi bannare il tuo stesso account." });
  await db.ref("utenti/" + uid).update({ stato: "bannato", motivoBan: motivo || "" });
  res.json({ ok: true });
});
app.post("/api/admin/riattiva", richiediAdmin, async (req, res) => {
  const { uid } = req.body;
  if (!uid) return res.status(400).json({ errore: "Dati mancanti." });
  await db.ref("utenti/" + uid).update({ stato: "attivo", sospesoFino: null });
  res.json({ ok: true });
});

// ===== DADI: PRIMO TIRO REALE LOCALE, POI RANDOM.ORG =====
const randomOrgAgent = new https.Agent({
  keepAlive: true,
  keepAliveMsecs: 30000,
  maxSockets: 4
});

function attendiRandomOrg(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function tiraDadoRandomOrg(timeoutMs = 2500) {
  return new Promise((resolve) => {
    const url =
      "https://www.random.org/integers/" +
      "?num=2&min=1&max=6&col=1&base=10&format=plain&rnd=new";

    let conclusa = false;

    const termina = valore => {
      if (conclusa) return;
      conclusa = true;
      resolve(valore);
    };

    const richiesta = https.get(
      url,
      {
        timeout: timeoutMs,
        agent: randomOrgAgent,
        headers: {
          "Accept": "text/plain",
          "Cache-Control": "no-cache",
          "User-Agent": "Giochi-Societa/1.0"
        }
      },
      res => {
        let dati = "";

        if (res.statusCode !== 200) {
          res.resume();
          termina(null);
          return;
        }

        res.setEncoding("utf8");

        res.on("data", chunk => {
          // La risposta attesa contiene solo due numeri: limitiamo comunque
          // quanto accumuliamo per evitare risposte anomale.
          if (dati.length < 128) dati += chunk;
        });

        res.on("end", () => {
          const numeri = dati
            .trim()
            .split(/\s+/)
            .map(valore => Number.parseInt(valore, 10))
            .filter(valore => Number.isInteger(valore) && valore >= 1 && valore <= 6);

          if (numeri.length !== 2) {
            termina(null);
            return;
          }

          termina({
            dado1: numeri[0],
            dado2: numeri[1]
          });
        });

        res.on("error", () => termina(null));
      }
    );

    richiesta.on("timeout", () => {
      richiesta.destroy();
      termina(null);
    });

    richiesta.on("error", () => termina(null));
  });
}

// Dal secondo tiro reale del giocatore, RANDOM.ORG resta l'unica fonte.
// Se per un problema di rete non risponde, il tiro fallisce e il giocatore può
// riprovare senza che venga alterata la posizione.
async function lanciaDueDadiSicuri() {
  const NUMERO_TENTATIVI = 3;

  for (let tentativo = 1; tentativo <= NUMERO_TENTATIVI; tentativo++) {
    const risultato = await tiraDadoRandomOrg(2500);

    if (
      risultato &&
      Number.isInteger(risultato.dado1) &&
      Number.isInteger(risultato.dado2) &&
      risultato.dado1 >= 1 &&
      risultato.dado1 <= 6 &&
      risultato.dado2 >= 1 &&
      risultato.dado2 <= 6
    ) {
      return risultato;
    }

    if (tentativo < NUMERO_TENTATIVI) {
      await attendiRandomOrg(120 * tentativo);
    }
  }

  throw new Error(
    "RANDOM.ORG non raggiungibile: nessun risultato dei dadi è stato generato."
  );
}

// Le 32 coppie ordinate possibili con due dadi, escluso il totale 9.
// La scelta di una coppia intera mantiene la stessa probabilità per ogni coppia
// consentita ed evita qualsiasi ciclo di rigenerazione.
const COPPIE_PRIMO_TIRO_SENZA_NOVE = [];
for (let dado1 = 1; dado1 <= 6; dado1++) {
  for (let dado2 = 1; dado2 <= 6; dado2++) {
    if (dado1 + dado2 !== 9) COPPIE_PRIMO_TIRO_SENZA_NOVE.push([dado1, dado2]);
  }
}

function lanciaDueDadiPrimoTiroLocale() {
  const indice = Math.floor(Math.random() * COPPIE_PRIMO_TIRO_SENZA_NOVE.length);
  const [dado1, dado2] = COPPIE_PRIMO_TIRO_SENZA_NOVE[indice];
  return { dado1, dado2 };
}

function numeroTiriRealiEffettuati(giocatore) {
  const valoreSalvato = Number(giocatore && giocatore.tiriRealiEffettuati);
  if (Number.isInteger(valoreSalvato) && valoreSalvato >= 0) return valoreSalvato;

  // Compatibilità con partite già salvate prima dell'introduzione del contatore:
  // una pedina oltre la partenza ha certamente già effettuato almeno un tiro.
  const posizione = Number(giocatore && giocatore.posizione);
  return Number.isFinite(posizione) && posizione > 0 ? 1 : 0;
}

async function lanciaDueDadiPerGiocatore(giocatore) {
  if (numeroTiriRealiEffettuati(giocatore) === 0) {
    return lanciaDueDadiPrimoTiroLocale();
  }
  return lanciaDueDadiSicuri();
}

// ===== LOGICA DI GIOCO =====
const CASELLE_AVANZA_ANCORA = [9, 18, 27, 36, 45, 54];
const CASELLE_SALTA_TRE_TURNI = [19, 31];
const CASELLE_SALTA_UN_TURNO = [52];
const CASELLE_TORNA_A = { 42: 38, 50: 1, 58: 1 };
const CASELLA_TIRA_ANCORA = 6;
const CASELLA_VITTORIA = 63;

let stanze = { BAR: { giocatoriOnline: {}, partite: {} }, PUB: { giocatoriOnline: {}, partite: {} }, DISCOPUB: { giocatoriOnline: {}, partite: {} }, SERATE: { giocatoriOnline: {}, partite: {} } };

async function ripristinaPartiteDaFirebase() {
  const partiteFirebase = await caricaPartite();
  for (const id in partiteFirebase) {
    const p = partiteFirebase[id];
    if (!stanze[p.stanza]) continue;

    stanze[p.stanza].partite[id] = {
      ...p,
      maxGiocatori: p.maxGiocatori || (Object.keys(p.giocatori || {}).length || 2),
      chatAttiva: p.chatAttiva !== false,
      mediaAttiva: p.mediaAttiva === true,
      giocatori: p.giocatori || {},
      ordineGiocatori: p.ordineGiocatori || [],
      turnoAttuale: p.turnoAttuale || 0,
      iniziata: p.iniziata === true,
      iniziataIl: p.iniziataIl || null,
      tiriEffettuatiNelTurno: Number(p.tiriEffettuatiNelTurno || 0),
      tiriConsentitiNelTurno: Number(p.tiriConsentitiNelTurno || 1),
      tempoInizioTurno: p.tempoInizioTurno || null,
      scadenzaTurno: p.scadenzaTurno || null,
      elaborandoTiro: false,
      animazioneTiroInCorso: false,
      invitati: {},
      timerTurno: null,
      punteggiOrdineIniziale: p.punteggiOrdineIniziale || null,
      ordineDeterminazione: Array.isArray(p.ordineDeterminazione) ? p.ordineDeterminazione : [],
      risultatiDeterminazione: p.risultatiDeterminazione && typeof p.risultatiDeterminazione === "object" ? p.risultatiDeterminazione : {},
      codaDeterminazione: Array.isArray(p.codaDeterminazione) ? p.codaDeterminazione : [],
      turnoInCorsoDeterminazione: p.turnoInCorsoDeterminazione || null,
      gruppoSpareggioAttuale: Array.isArray(p.gruppoSpareggioAttuale) ? p.gruppoSpareggioAttuale : null,
      coppieAudioApprovate: new Set(),
      partecipantiMediaPronti: new Set(),
      partecipantiMediaInfo: new Map(),
      fase: p.fase || (p.iniziata === true ? "in_corso" : "attesa_giocatori")
    };

    const partitaRipristinata = stanze[p.stanza].partite[id];

    if (partitaRipristinata.iniziata) {
      partitaRipristinata.fase = "in_corso";
      ripristinaTimerTurno(partitaRipristinata, p.stanza);
    } else if (partitaRipristinata.fase === "determinazione_ordine") {
      await riprendiFaseDeterminazioneRipristinata(partitaRipristinata, p.stanza);
    } else if (Object.keys(partitaRipristinata.giocatori).length === partitaRipristinata.maxGiocatori) {
      await iniziaFaseDeterminazione(partitaRipristinata, p.stanza);
    }
  }
  console.log("Partite ripristinate da Firebase:", Object.keys(partiteFirebase).length);
}

let contatoreId = 0;
const socketsPerId = {};

function calcolaMovimento(posizioneAttuale, valoreDado) {
  // Converte esplicitamente i valori in numeri: in questo modo anche una
  // posizione ripristinata da Firebase come stringa non può causare
  // concatenazioni o spostamenti errati.
  const posizioneBase = Number(posizioneAttuale);
  const passiDado = Number(valoreDado);

  if (
    !Number.isInteger(posizioneBase) ||
    posizioneBase < 0 ||
    posizioneBase > CASELLA_VITTORIA
  ) {
    throw new Error("Posizione giocatore non valida: " + posizioneAttuale);
  }

  if (
    !Number.isInteger(passiDado) ||
    passiDado < 1 ||
    passiDado > 12
  ) {
    throw new Error("Valore dei dadi non valido: " + valoreDado);
  }

  const percorso = [];
  const messaggi = [];
  const effettiCasella = [];
  let nuovaPosizione = posizioneBase + passiDado;
  let turniDaSaltare = 0;
  let vittoria = false;
  let tiraAncora = false;

  function aggiungiEffetto(tipo, casella, percorsoIndex, titolo, testo, destinazione = null, icona = "✨") {
    effettiCasella.push({
      tipo,
      casella,
      destinazione,
      percorsoIndex,
      titolo,
      testo,
      icona,
      durataMs: 900
    });
  }

  // Movimento normale: parte SEMPRE dalla casella successiva.
  // Quindi, per esempio, da 0 con totale 3 il percorso è [1, 2, 3]:
  // esattamente tre caselle, mai quattro.
  if (nuovaPosizione > CASELLA_VITTORIA) {
    for (let p = posizioneBase + 1; p <= CASELLA_VITTORIA; p++) {
      percorso.push(p);
    }

    const eccesso = nuovaPosizione - CASELLA_VITTORIA;
    nuovaPosizione = CASELLA_VITTORIA - eccesso;

    for (let p = CASELLA_VITTORIA - 1; p >= nuovaPosizione; p--) {
      percorso.push(p);
    }

    messaggi.push("Hai superato il traguardo, rimbalzi indietro!");
    aggiungiEffetto(
      "rimbalzo",
      CASELLA_VITTORIA,
      percorso.indexOf(CASELLA_VITTORIA),
      "Rimbalzo!",
      "Hai superato il traguardo: torni indietro.",
      nuovaPosizione,
      "↩️"
    );
  } else {
    for (let p = posizioneBase + 1; p <= nuovaPosizione; p++) {
      percorso.push(p);
    }
  }

  if (nuovaPosizione === CASELLA_VITTORIA) {
    vittoria = true;
    messaggi.push("🎉 Hai vinto!");
    return {
      nuovaPosizione,
      percorso,
      messaggi,
      effettiCasella,
      turniDaSaltare,
      vittoria,
      tiraAncora
    };
  }

  if (nuovaPosizione === CASELLA_TIRA_ANCORA) {
    tiraAncora = true;
    messaggi.push("Sali sul ponte! Tira ancora i dadi.");
    aggiungiEffetto(
      "tira_ancora",
      nuovaPosizione,
      percorso.length - 1,
      "Tira ancora!",
      "Il ponte ti concede subito un altro tiro.",
      null,
      "🌉"
    );
  }

  // Regola speciale del Gioco dell'Oca: sulle caselle dell'Oca si avanza
  // nuovamente dello STESSO totale. Questo è l'unico caso in cui il percorso
  // può contenere più passi del totale dei dadi, oltre ai teletrasporti/rimbalzi.
  if (CASELLE_AVANZA_ANCORA.includes(nuovaPosizione)) {
    messaggi.push("Avanzi dello stesso numero di caselle!");
    aggiungiEffetto(
      "doppio_movimento",
      nuovaPosizione,
      percorso.length - 1,
      "Doppio movimento!",
      "Avanzi ancora dello stesso numero ottenuto con i dadi.",
      null,
      "🪿"
    );

    const seguito = calcolaMovimento(nuovaPosizione, passiDado);
    const offsetPercorsoSeguito = percorso.length;
    const effettiSeguito = (seguito.effettiCasella || []).map(effetto => ({
      ...effetto,
      percorsoIndex: effetto.percorsoIndex + offsetPercorsoSeguito
    }));

    return {
      nuovaPosizione: seguito.nuovaPosizione,
      percorso: percorso.concat(seguito.percorso),
      messaggi: messaggi.concat(seguito.messaggi),
      effettiCasella: effettiCasella.concat(effettiSeguito),
      turniDaSaltare: seguito.turniDaSaltare,
      vittoria: seguito.vittoria,
      tiraAncora: seguito.tiraAncora
    };
  }

  if (CASELLE_SALTA_TRE_TURNI.includes(nuovaPosizione)) {
    turniDaSaltare = 3;
    messaggi.push("Rimani fermo per 3 turni!");
    aggiungiEffetto(
      "fermo_tre_turni",
      nuovaPosizione,
      percorso.length - 1,
      "Stai fermo!",
      "Dovrai saltare i prossimi 3 turni.",
      null,
      "⏳"
    );
  }

  if (CASELLE_SALTA_UN_TURNO.includes(nuovaPosizione)) {
    turniDaSaltare = 1;
    messaggi.push("Salti un turno!");
    aggiungiEffetto(
      "fermo_un_turno",
      nuovaPosizione,
      percorso.length - 1,
      "Turno saltato!",
      "Dovrai restare fermo per un turno.",
      null,
      "⏸️"
    );
  }

  if (CASELLE_TORNA_A[nuovaPosizione] !== undefined) {
    const destinazione = CASELLE_TORNA_A[nuovaPosizione];
    messaggi.push(`Torni alla casella ${destinazione}!`);
    aggiungiEffetto(
      "torna_indietro",
      nuovaPosizione,
      percorso.length - 1,
      "Torna indietro!",
      `La casella ti riporta al numero ${destinazione}.`,
      destinazione,
      "⬅️"
    );
    percorso.push(destinazione);
    nuovaPosizione = destinazione;
  }

  return {
    nuovaPosizione,
    percorso,
    messaggi,
    effettiCasella,
    turniDaSaltare,
    vittoria,
    tiraAncora
  };
}

function passaAlProssimoTurno(partita) {
  const numeroGiocatori = partita.ordineGiocatori.length;
  if (numeroGiocatori <= 1) return;
  const indiceDiPartenza = partita.turnoAttuale;

  for (let i = 1; i < numeroGiocatori; i++) {
    const indice = (indiceDiPartenza + i) % numeroGiocatori;
    const idGiocatore = partita.ordineGiocatori[indice];
    const giocatore = partita.giocatori[idGiocatore];
    if (!giocatore) continue;
    if ((giocatore.turniSaltati || 0) > 0) { giocatore.turniSaltati--; continue; }
    partita.turnoAttuale = indice;
    partita.tiriEffettuatiNelTurno = 0;
    partita.tiriConsentitiNelTurno = 1;
    return;
  }
  partita.turnoAttuale = indiceDiPartenza;
  partita.tiriEffettuatiNelTurno = 0;
  partita.tiriConsentitiNelTurno = 1;
}

function trovaPartita(partitaId) {
  for (const nomeStanza in stanze) {
    if (stanze[nomeStanza].partite[partitaId]) return { partita: stanze[nomeStanza].partite[partitaId], nomeStanza };
  }
  return null;
}

function trovaPartitaAttivaPerUid(uid) {
  for (const nomeStanza in stanze) {
    for (const pid in stanze[nomeStanza].partite) {
      const p = stanze[nomeStanza].partite[pid];
      if (p.giocatori[uid]) return { partitaId: pid, stanza: nomeStanza, mediaAttiva: p.mediaAttiva === true };
    }
  }
  return null;
}

const rientriLobby = new WeakMap();
const TEMPO_RIENTRO_LOBBY_MS = 12000;

function preparaRientroLobby(stanza, socketId, idRientro, aggiornaConteggio) {
  const presenza = stanza?.giocatoriOnline[socketId];
  if (!presenza?.schermataPartita) return;

  let rientri = rientriLobby.get(stanza);
  if (!rientri) {
    rientri = new Map();
    rientriLobby.set(stanza, rientri);
  }
  completaRientroLobby(stanza, presenza.uid);
  presenza.schermataPartita = false;
  presenza.partitaIdAttiva = null;
  const timer = setTimeout(() => {
    rientri.delete(presenza.uid);
    aggiornaConteggio();
  }, TEMPO_RIENTRO_LOBBY_MS).unref();
  rientri.set(presenza.uid, { presenza: { ...presenza }, timer, id: idRientro });
  aggiornaConteggio();
}

function completaRientroLobby(stanza, uid) {
  const rientri = rientriLobby.get(stanza);
  const rientro = rientri?.get(uid);
  if (!rientro) return;
  clearTimeout(rientro.timer);
  rientri.delete(uid);
}

function annullaRientroLobby(stanzeDelGioco, uid, rientro) {
  if (!uid || typeof rientro?.stanza !== "string" || typeof rientro.id !== "string" ||
    !Object.hasOwn(stanzeDelGioco, rientro.stanza)) return false;
  const stanza = stanzeDelGioco[rientro.stanza];
  if (rientriLobby.get(stanza)?.get(uid)?.id !== rientro.id) return false;
  completaRientroLobby(stanza, uid);
  return true;
}

function ingressoLobbyValido(socket, ingressoLobby) {
  return socket.readyState === WebSocket.OPEN && socket.gsIngressoLobby === ingressoLobby;
}

function presenzeUnicheStanza(stanza) {
  const unici = new Map();
  for (const [uid, { presenza }] of rientriLobby.get(stanza) || []) unici.set(uid, presenza);
  for (const presenza of Object.values(stanza.giocatoriOnline)) {
    if (!presenza?.uid) continue;
    if (presenza.schermataPartita || !unici.get(presenza.uid)?.schermataPartita) {
      unici.set(presenza.uid, presenza);
    }
  }
  return Array.from(unici.values(), p => ({
    uid: p.uid,
    nickname: p.nickname,
    avatar: p.avatar || null,
    tipoDispositivo: p.tipoDispositivo || "computer",
    stato: p.schermataPartita ? "partita" : "lobby"
  }));
}

function costruisciStatoGiocatori(partita) {
  return partita.ordineGiocatori.map(id => ({
    id,
    nome: partita.giocatori[id].nome,
    avatar: partita.giocatori[id].avatar || null,
    posizione: partita.giocatori[id].posizione,
    tipoDispositivo: partita.giocatori[id].tipoDispositivo || "computer"
  }));
}

function normalizzaTipoDispositivoMedia(tipo) {
  if (tipo === "cellulare" || tipo === "tablet" || tipo === "computer") return tipo;
  return "computer";
}

function elencoPartecipantiMediaPronti(partita) {
  if (!partita || !(partita.partecipantiMediaPronti instanceof Set)) return [];
  return Array.from(partita.partecipantiMediaPronti).filter(uid => {
    const giocatore = partita.giocatori[uid];
    return giocatore && giocatore.socket && giocatore.socket.readyState === WebSocket.OPEN;
  });
}

function elencoPartecipantiMediaInfo(partita) {
  const pronti = elencoPartecipantiMediaPronti(partita);
  const infoMap = partita && partita.partecipantiMediaInfo instanceof Map
    ? partita.partecipantiMediaInfo
    : new Map();

  return pronti.map(uid => {
    const giocatore = partita.giocatori[uid] || {};
    const info = infoMap.get(uid) || {};
    const tipoDispositivo = normalizzaTipoDispositivoMedia(
      info.tipoDispositivo || giocatore.tipoDispositivo
    );

    return {
      uid,
      tipoDispositivo,
      videoDisponibile: tipoDispositivo !== "cellulare" && info.videoDisponibile !== false
    };
  });
}

function inviaStatoMedia(partita) {
  if (!partita || partita.mediaAttiva !== true) return;
  const partecipantiMedia = elencoPartecipantiMediaInfo(partita);
  const partecipanti = partecipantiMedia.map(partecipante => partecipante.uid);
  const messaggio = JSON.stringify({
    tipo: "statoMedia",
    mediaAttiva: true,
    partecipanti,
    partecipantiMedia
  });
  Object.values(partita.giocatori).forEach(giocatore => {
    if (giocatore.socket && giocatore.socket.readyState === WebSocket.OPEN) giocatore.socket.send(messaggio);
  });
}

function configurazioneIcePerClient() {
  const iceServers = [{ urls: process.env.STUN_URL || "stun:stun.l.google.com:19302" }];
  const turnUrls = String(process.env.TURN_URL || "").split(",").map(url => url.trim()).filter(Boolean);
  const turnUsername = String(process.env.TURN_USERNAME || "").trim();
  const turnCredential = String(process.env.TURN_CREDENTIAL || "").trim();
  if (turnUrls.length && turnUsername && turnCredential) {
    iceServers.push({ urls: turnUrls.length === 1 ? turnUrls[0] : turnUrls, username: turnUsername, credential: turnCredential });
  }
  return { iceServers };
}

function rimuoviPartecipanteMedia(partita, uid, notifica = true) {
  if (!partita || !(partita.partecipantiMediaPronti instanceof Set)) return;
  const rimosso = partita.partecipantiMediaPronti.delete(uid);
  if (partita.partecipantiMediaInfo instanceof Map) partita.partecipantiMediaInfo.delete(uid);
  if (rimosso && notifica) inviaStatoMedia(partita);
}

function inviaAllaStanza(nomeStanza, messaggio) {
  if (!stanze[nomeStanza]) return;
  Object.keys(stanze[nomeStanza].giocatoriOnline).forEach(id => {
    const s = socketsPerId[id];
    if (s && s.readyState === WebSocket.OPEN) s.send(JSON.stringify(messaggio));
  });
}


async function inviaChatLobbyFiltrata(nomeStanza, mittenteUid, messaggio) {
  if (!stanze[nomeStanza]) return;

  const entries = Object.entries(stanze[nomeStanza].giocatoriOnline || {});

  for (const [socketId, giocatore] of entries) {
    if (!giocatore || !giocatore.uid) continue;

    if (
      giocatore.uid !== mittenteUid &&
      await sonoBloccatiTraLoro(mittenteUid, giocatore.uid)
    ) {
      continue;
    }

    const destinatarioSocket = socketsPerId[socketId];
    if (
      destinatarioSocket &&
      destinatarioSocket.readyState === WebSocket.OPEN
    ) {
      destinatarioSocket.send(JSON.stringify(messaggio));
    }
  }
}

async function inviaChatPartitaFiltrata(partita, mittenteUid, messaggio) {
  if (!partita) return;

  for (const [destinatarioUid, giocatore] of Object.entries(partita.giocatori || {})) {
    if (
      destinatarioUid !== mittenteUid &&
      await sonoBloccatiTraLoro(mittenteUid, destinatarioUid)
    ) {
      continue;
    }

    if (
      giocatore.socket &&
      giocatore.socket.readyState === WebSocket.OPEN
    ) {
      giocatore.socket.send(JSON.stringify(messaggio));
    }
  }
}

function inviaListaPartite(nomeStanza) {
  const stanza = stanze[nomeStanza];
  if (!stanza) return;
  spettatori.inviaLista(Object.values(stanza.partite), stanza.giocatoriOnline, p => ({
    id: p.id, creatore: p.creatore, creatoDa: p.creatoDa, tempo: p.tempo, modalita: p.modalita, classificata: p.classificata !== false,
    maxGiocatori: p.maxGiocatori, numGiocatoriAttuali: Object.keys(p.giocatori).length, chatAttiva: p.chatAttiva !== false,
    mediaAttiva: p.mediaAttiva === true,
    iniziata: p.iniziata !== false || p.fase === "determinazione_ordine",
    giocatori: Object.entries(p.giocatori).map(([uid, g]) => ({ uid, nome: g.nome, avatar: g.avatar || null }))
  }), (socketId, dati) => {
    const socket = socketsPerId[socketId];
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(dati));
  }, () => inviaListaPartite(nomeStanza));
}

function inviaConteggioStanze() {
  const conteggi = {};
  const giocatoriPerStanza = {};

  for (const nome in stanze) {
    giocatoriPerStanza[nome] = presenzeUnicheStanza(stanze[nome]);
    conteggi[nome] = giocatoriPerStanza[nome].length;
  }

  const messaggio = JSON.stringify({
    tipo: "conteggioStanze",
    stanze: conteggi,
    giocatori: giocatoriPerStanza
  });

  wss.clients.forEach(client => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(messaggio);
    }
  });
}

const HEARTBEAT_MS = 15000;
const DURATA_ANIMAZIONE_DADI_MS = 1080;
const DURATA_PASSO_PEDINA_MS = 260;
const MARGINE_SINCRONIZZAZIONE_MOSSA_MS = 500;
const heartbeatInterval = setInterval(() => {
  wss.clients.forEach(socket => { if (socket.isAlive === false) return socket.terminate(); socket.isAlive = false; socket.ping(); });
}, HEARTBEAT_MS);
wss.on("close", () => clearInterval(heartbeatInterval));

function rilevaTipoDispositivo(userAgent) {
  const ua = userAgent || "";
  if (/iPad/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))) return "tablet";
  if (/iPhone|iPod/i.test(ua) || (/Android/i.test(ua) && /Mobile/i.test(ua))) return "cellulare";
  return "computer";
}

// ===== TIMER DI TURNO =====
const TOLLERANZA_RETE_MS = 2000;

function millisecondiMossa(partita) {
  const secondi = parseInt(partita.tempo, 10);
  return (Number.isFinite(secondi) && secondi > 0 ? secondi : 15) * 1000;
}

function millisecondiTimerServer(partita) {
  return millisecondiMossa(partita) + TOLLERANZA_RETE_MS;
}

function tempoResiduoVisibileMs(partita, adesso = Date.now()) {
  if (!partita || !Number.isFinite(Number(partita.tempoInizioTurno))) return 0;

  const durataVisibile = millisecondiMossa(partita);
  const scadenzaVisibile = Number(partita.tempoInizioTurno) + durataVisibile;

  return Math.max(
    0,
    Math.min(durataVisibile, scadenzaVisibile - Number(adesso))
  );
}

function fermaTimerTurno(partita) {
  if (!partita) return;
  if (partita.timerTurno) {
    clearTimeout(partita.timerTurno);
    partita.timerTurno = null;
  }
  partita.tokenTimerTurno = (partita.tokenTimerTurno || 0) + 1;
}

function avviaTimerTurno(partita, nomeStanza) {
  if (!partita || !partita.iniziata) return;

  fermaTimerTurno(partita);

  const durataServer = millisecondiTimerServer(partita);
  const token = partita.tokenTimerTurno;

  partita.tempoInizioTurno = Date.now();

  // scadenzaTurno è la scadenza AUTOREVOLE del server:
  // 15 secondi visibili + 2 secondi di tolleranza rete.
  partita.scadenzaTurno = partita.tempoInizioTurno + durataServer;

  partita.timerTurno = setTimeout(async () => {
    if (token !== partita.tokenTimerTurno) return;

    partita.timerTurno = null;
    await gestisciScadenzaTurno(partita, nomeStanza);
  }, durataServer);
}

function durataAnimazioneMossaMs(percorso, effettiCasella) {
  const passi = Array.isArray(percorso) ? percorso.length : 0;
  const pausaEffetti = (Array.isArray(effettiCasella) ? effettiCasella : []).reduce((totale, effetto) => {
    const durata = Number(effetto && effetto.durataMs);
    return totale + (Number.isFinite(durata) && durata > 0 ? Math.min(durata, 3000) : 0);
  }, 0);
  return DURATA_ANIMAZIONE_DADI_MS + (passi * DURATA_PASSO_PEDINA_MS) + pausaEffetti + MARGINE_SINCRONIZZAZIONE_MOSSA_MS;
}

function ripristinaTimerTurno(partita, nomeStanza) {
  if (!partita || !partita.iniziata) return;

  partita.animazioneTiroInCorso = false;

  if (!partita.scadenzaTurno) {
    avviaTimerTurno(partita, nomeStanza);
    return;
  }

  if (!Number.isFinite(Number(partita.tempoInizioTurno))) {
    partita.tempoInizioTurno =
      Number(partita.scadenzaTurno) - millisecondiTimerServer(partita);
  }

  fermaTimerTurno(partita);

  const token = partita.tokenTimerTurno;
  const tempoRimanenteServer =
    Number(partita.scadenzaTurno) - Date.now();

  const ritardo =
    tempoRimanenteServer <= 0 ? 0 : tempoRimanenteServer;

  partita.timerTurno = setTimeout(async () => {
    if (token !== partita.tokenTimerTurno) return;

    partita.timerTurno = null;
    partita.animazioneTiroInCorso = false;
    await gestisciScadenzaTurno(partita, nomeStanza);
  }, ritardo);
}

async function gestisciScadenzaTurno(partita, nomeStanza) {
  if (!partita.iniziata) return;
  const idGiocatoreDiTurno = partita.ordineGiocatori[partita.turnoAttuale];
  const giocatore = partita.giocatori[idGiocatoreDiTurno];
  if (!giocatore) return;
  giocatore.tentativiAutomaticiConsecutivi = (giocatore.tentativiAutomaticiConsecutivi || 0) + 1;
  if (giocatore.tentativiAutomaticiConsecutivi > 3) {
    await forzaAbbandonoPerInattivita(partita, nomeStanza, idGiocatoreDiTurno);
    return;
  }
  await eseguiTiroDadiPerGiocatore(partita, nomeStanza, idGiocatoreDiTurno, true);
}

function inviaEventoOca(partita, evento) {
  const messaggio = JSON.stringify(evento);
  for (const { socket } of Object.values(partita.giocatori)) {
    if (socket?.readyState === WebSocket.OPEN) socket.send(messaggio);
  }
  spettatori.pubblica(partita, { ...evento, chatAttiva: false, mediaAttiva: false });
}

function statoOcaPerSpettatore(partita) {
  if (partita.fase === "determinazione_ordine") {
    return { ...statoDeterminazioneOca(partita), chatAttiva: false, mediaAttiva: false };
  }
  return {
    tipo: "statoPartita",
    giocatori: costruisciStatoGiocatori(partita),
    turnoDiId: partita.animazioneTiroInCorso ? null : partita.ordineGiocatori[partita.turnoAttuale],
    punteggiOrdineIniziale: partita.punteggiOrdineIniziale || null,
    tempoInizioTurno: partita.tempoInizioTurno || null,
    durataMossaMs: millisecondiMossa(partita),
    tempoResiduoMs: tempoResiduoVisibileMs(partita),
    chatAttiva: false,
    mediaAttiva: false
  };
}

async function eseguiTiroDadiPerGiocatore(partita, nomeStanza, idGiocatore, automatico) {
  if (!partita || partita.elaborandoTiro) return;
  if (partita.animazioneTiroInCorso) return;
  if (partita.ordineGiocatori[partita.turnoAttuale] !== idGiocatore) return;

  const tiriEffettuati = Number(partita.tiriEffettuatiNelTurno || 0);
  const tiriConsentiti = Number(partita.tiriConsentitiNelTurno || 1);
  if (tiriEffettuati >= tiriConsentiti) return;

  const giocatore = partita.giocatori[idGiocatore];
  if (!giocatore) return;

  partita.tiriEffettuatiNelTurno = tiriEffettuati + 1;
  partita.elaborandoTiro = true;
  partita.animazioneTiroInCorso = true;
  fermaTimerTurno(partita);

  try {
    const tiriRealiPrimaDelTiro = numeroTiriRealiEffettuati(giocatore);
    const { dado1, dado2 } = await lanciaDueDadiPerGiocatore(giocatore);
    const valoreDado = dado1 + dado2;
    const risultato = calcolaMovimento(giocatore.posizione, valoreDado);
    giocatore.tiriRealiEffettuati = tiriRealiPrimaDelTiro + 1;

    if (risultato.tiraAncora) partita.tiriConsentitiNelTurno = partita.tiriEffettuatiNelTurno + 1;

    giocatore.posizione = risultato.nuovaPosizione;
    if (risultato.turniDaSaltare > 0) giocatore.turniSaltati = risultato.turniDaSaltare;

    const statoGiocatori = costruisciStatoGiocatori(partita);
    const messaggiGenerali = automatico ? ["⏱️ Tempo scaduto: mossa automatica."] : [];
    const messaggiFinali = messaggiGenerali.concat(risultato.messaggi);

    if (risultato.vittoria) {
      inviaEventoOca(partita, {
        tipo: "aggiornamentoPartita", giocatori: statoGiocatori, dado1, dado2, valoreDado,
        percorso: risultato.percorso, idGiocatoreCheHaTirato: idGiocatore, automatico: !!automatico,
        messaggi: messaggiFinali, messaggiGenerali, effettiCasella: risultato.effettiCasella || [],
        turnoDiId: null, tempoInizioTurno: null, durataMossaMs: 0, tempoResiduoMs: 0,
        vittoria: true, vincitore: giocatore.nome
      });
      await rimuoviPartita(nomeStanza, partita.id);
      await concludiPartita(partita, idGiocatore, nomeStanza, null);
      return;
    }

    // FIX (turni): in questa prima fase (mostra il tiro appena avvenuto) NON si
    // rivela più a chi tocca il prossimo turno — prima "turnoDiId" indicava già
    // il prossimo giocatore qui, anche se il suo vero timer non era partito:
    // il turno sembrava passare dopo appena 1 secondo. Ora l'informazione
    // completa arriva solo in seconda fase, quando il countdown vero parte.
    inviaEventoOca(partita, {
      tipo: "aggiornamentoPartita", giocatori: statoGiocatori, dado1, dado2, valoreDado,
      percorso: risultato.percorso, idGiocatoreCheHaTirato: idGiocatore, automatico: !!automatico,
      messaggi: messaggiFinali, messaggiGenerali, effettiCasella: risultato.effettiCasella || [],
      turnoDiId: null,
      tempoInizioTurno: null,
      durataMossaMs: 0, tempoResiduoMs: 0,
      vittoria: false, vincitore: null
    });

    aggiornaStatoPartita(partita.id, {
      giocatori: preparaGiocatoriPerFirebase(partita.giocatori),
      ordineGiocatori: partita.ordineGiocatori,
      turnoAttuale: partita.turnoAttuale,
      iniziata: partita.iniziata,
      tiriEffettuatiNelTurno: partita.tiriEffettuatiNelTurno,
      tiriConsentitiNelTurno: partita.tiriConsentitiNelTurno,
      tempoInizioTurno: null,
      scadenzaTurno: null
    }).catch(errore => {
      console.error("Errore salvataggio stato durante animazione:", errore.message);
    });

    // Seconda fase, dopo l'animazione: SOLO ORA il countdown vero parte, con
    // tempoInizioTurno preso da Date.now() in quell'istante — mai un valore
    // "spostato in avanti" che il client potrebbe interpretare come tempo già
    // trascorso.
    const tokenAnimazione = partita.tokenTimerTurno;
    setTimeout(async () => {
      const trovato = trovaPartita(partita.id);
      if (!trovato || trovato.partita !== partita) return;
      if (!partita.iniziata) return;
      if (tokenAnimazione !== partita.tokenTimerTurno) return;

      partita.animazioneTiroInCorso = false;

      // Il turno cambia solo DOPO che dadi, pedina ed eventuali effetti
      // hanno terminato la loro finestra di animazione. In questo modo lo
      // stato autorevole del server non anticipa visivamente il client.
      if (!risultato.tiraAncora && !risultato.vittoria) {
        passaAlProssimoTurno(partita);
      }

      avviaTimerTurno(partita, nomeStanza);

      const statoDopoAnimazione = costruisciStatoGiocatori(partita);
      const idTurnoAttuale = partita.ordineGiocatori[partita.turnoAttuale];

      inviaEventoOca(partita, {
        tipo: "statoPartita",
        giocatori: statoDopoAnimazione,
        turnoDiId: idTurnoAttuale,
        punteggiOrdineIniziale: partita.punteggiOrdineIniziale || null,
        tempoInizioTurno: partita.tempoInizioTurno,
        durataMossaMs: millisecondiMossa(partita), tempoResiduoMs: tempoResiduoVisibileMs(partita),
        chatAttiva: partita.chatAttiva !== false,
        mediaAttiva: partita.mediaAttiva === true
      });

      await aggiornaStatoPartita(partita.id, {
        turnoAttuale: partita.turnoAttuale,
        iniziata: partita.iniziata,
        tiriEffettuatiNelTurno: partita.tiriEffettuatiNelTurno,
        tiriConsentitiNelTurno: partita.tiriConsentitiNelTurno,
        tempoInizioTurno: partita.tempoInizioTurno,
        scadenzaTurno: partita.scadenzaTurno
      });
    }, durataAnimazioneMossaMs(risultato.percorso, risultato.effettiCasella));

  } catch (erroreTiro) {
    // Se la generazione o l'elaborazione del tiro fallisce, non lasciamo il
    // turno bloccato: restituiamo il tiro e riavviamo il timer dello stesso
    // giocatore.
    console.error("Errore durante il tiro dei dadi:", erroreTiro);
    partita.tiriEffettuatiNelTurno = Math.max(0, tiriEffettuati);
    partita.animazioneTiroInCorso = false;
    avviaTimerTurno(partita, nomeStanza);
    const idAttuale = partita.ordineGiocatori[partita.turnoAttuale];
    const statoGiocatori = costruisciStatoGiocatori(partita);
    inviaEventoOca(partita, {
      tipo: "statoPartita", giocatori: statoGiocatori, turnoDiId: idAttuale,
      messaggi: ["RANDOM.ORG non ha restituito i dadi. Riprova il tiro."],
      tempoInizioTurno: partita.tempoInizioTurno, durataMossaMs: millisecondiMossa(partita), tempoResiduoMs: tempoResiduoVisibileMs(partita),
      chatAttiva: partita.chatAttiva !== false,
      mediaAttiva: partita.mediaAttiva === true
    });
  } finally {
    partita.elaborandoTiro = false;
  }
}

async function forzaAbbandonoPerInattivita(partita, nomeStanza, idGiocatore) {
  fermaTimerTurno(partita);
  if (!partita.giocatori[idGiocatore]) return;
  const nomeUscente = partita.giocatori[idGiocatore].nome;
  rimuoviPartecipanteMedia(partita, idGiocatore);

  if (db) {
    try {
      await db.ref("utenti/" + idGiocatore).update({ streakVittorieAttuale: 0 });
    } catch (e) { console.error("Errore aggiornamento streak dopo inattività:", e.message); }
  }

  delete partita.giocatori[idGiocatore];
  partita.ordineGiocatori = partita.ordineGiocatori.filter(id => id !== idGiocatore);
  const restanti = Object.keys(partita.giocatori);
  if (partita.turnoAttuale >= partita.ordineGiocatori.length) partita.turnoAttuale = 0;

  if (restanti.length === 0) { await rimuoviPartita(nomeStanza, partita.id); inviaListaPartite(nomeStanza); inviaConteggioStanze(); return; }

  if (restanti.length === 1) {
    const vincitoreId = restanti[0];
    const vincitoreNome = partita.giocatori[vincitoreId].nome;
    const statoGiocatori = costruisciStatoGiocatori(partita);
    inviaEventoOca(partita, { tipo: "statoPartita", giocatori: statoGiocatori, turnoDiId: vincitoreId, vittoria: true, vincitore: vincitoreNome, messaggi: [nomeUscente + " è stato rimosso per inattività prolungata."] });
    const elencoCompleto = partita.ordineGiocatori.concat([idGiocatore]).map(id => id === idGiocatore ? { uid: idGiocatore, nome: nomeUscente } : { uid: id, nome: partita.giocatori[id].nome });
    await rimuoviPartita(nomeStanza, partita.id);
    await concludiPartita(partita, vincitoreId, nomeStanza, elencoCompleto);
  } else {
    const idAttuale = partita.ordineGiocatori[partita.turnoAttuale];
    partita.tiriEffettuatiNelTurno = 0;
    partita.tiriConsentitiNelTurno = 1;
    partita.animazioneTiroInCorso = false;
    avviaTimerTurno(partita, nomeStanza);
    const statoGiocatori = costruisciStatoGiocatori(partita);
    inviaEventoOca(partita, {
      tipo: "statoPartita", giocatori: statoGiocatori, turnoDiId: idAttuale,
      messaggi: [nomeUscente + " è stato rimosso per inattività prolungata."],
      tempoInizioTurno: partita.tempoInizioTurno, durataMossaMs: millisecondiMossa(partita), tempoResiduoMs: tempoResiduoVisibileMs(partita)
    });
    await aggiornaStatoPartita(partita.id, { giocatori: preparaGiocatoriPerFirebase(partita.giocatori), ordineGiocatori: partita.ordineGiocatori, turnoAttuale: partita.turnoAttuale, tiriEffettuatiNelTurno: 0, tiriConsentitiNelTurno: 1 });
  }
  inviaListaPartite(nomeStanza);
  inviaConteggioStanze();
}

// ===== FASE "CHI INIZIA?" =====
function calcolaOrdineDaiRisultati(risultati, tuttiGliUid) {
  const coppie = tuttiGliUid.map(uid => ({ uid, punteggio: risultati[uid] }));
  coppie.sort((a, b) => b.punteggio - a.punteggio);
  for (let i = 0; i < coppie.length; i++) {
    let j = i + 1;
    while (j < coppie.length && coppie[j].punteggio === coppie[i].punteggio) j++;
    if (j - i > 1) return { ordineFinale: null, prossimoGruppoParitario: coppie.slice(i, j).map(c => c.uid) };
    i = j - 1;
  }
  return { ordineFinale: coppie.map(c => c.uid), prossimoGruppoParitario: null };
}

function rimuoviGiocatoreDaDeterminazione(partita, uid) {
  delete partita.giocatori[uid];
  partita.ordineDeterminazione = (partita.ordineDeterminazione || []).filter(u2 => u2 !== uid);
  partita.codaDeterminazione = (partita.codaDeterminazione || []).filter(u2 => u2 !== uid);
  if (partita.risultatiDeterminazione) delete partita.risultatiDeterminazione[uid];
  if (partita.gruppoSpareggioAttuale) partita.gruppoSpareggioAttuale = partita.gruppoSpareggioAttuale.filter(u2 => u2 !== uid);
}

function statoDeterminazioneOca(partita) {
  const elenco = (partita.ordineDeterminazione || []).map(uid => ({
    uid, nome: partita.giocatori[uid] ? partita.giocatori[uid].nome : "?",
    avatar: partita.giocatori[uid] ? (partita.giocatori[uid].avatar || null) : null,
    risultato: partita.risultatiDeterminazione && partita.risultatiDeterminazione[uid] != null ? partita.risultatiDeterminazione[uid] : null
  }));
  return {
    tipo: "statoDeterminazione", giocatori: elenco,
    turnoInCorsoUid: partita.turnoInCorsoDeterminazione || null,
    gruppoSpareggioAttuale: partita.gruppoSpareggioAttuale || null,
    tempoInizioTurno: partita.tempoInizioTurno || null,
    durataMossaMs: millisecondiMossa(partita), tempoResiduoMs: tempoResiduoVisibileMs(partita),
    classificata: partita.classificata !== false,
    chatAttiva: partita.chatAttiva !== false,
    mediaAttiva: partita.mediaAttiva === true
  };
}

function inviaStatoDeterminazione(partita) {
  inviaEventoOca(partita, statoDeterminazioneOca(partita));
}

function avviaTimerDeterminazione(partita, nomeStanza) {
  if (!partita) return;

  fermaTimerTurno(partita);

  const token = partita.tokenTimerTurno;
  const durataServer = millisecondiTimerServer(partita);

  partita.tempoInizioTurno = Date.now();
  partita.scadenzaTurno = partita.tempoInizioTurno + durataServer;

  partita.timerTurno = setTimeout(async () => {
    if (token !== partita.tokenTimerTurno) return;

    partita.timerTurno = null;
    await gestisciScadenzaDeterminazione(partita, nomeStanza);
  }, durataServer);
}

function ripristinaTimerDeterminazione(partita, nomeStanza) {
  if (!partita) return;

  if (!partita.scadenzaTurno) {
    avviaTimerDeterminazione(partita, nomeStanza);
    return;
  }

  if (!Number.isFinite(Number(partita.tempoInizioTurno))) {
    partita.tempoInizioTurno =
      Number(partita.scadenzaTurno) - millisecondiTimerServer(partita);
  }

  fermaTimerTurno(partita);

  const token = partita.tokenTimerTurno;
  const tempoRimanenteServer =
    Number(partita.scadenzaTurno) - Date.now();

  partita.timerTurno = setTimeout(async () => {
    if (token !== partita.tokenTimerTurno) return;

    partita.timerTurno = null;
    await gestisciScadenzaDeterminazione(partita, nomeStanza);
  }, Math.max(0, tempoRimanenteServer));
}

async function gestisciScadenzaDeterminazione(partita, nomeStanza) {
  if (partita.fase !== "determinazione_ordine") return;
  const uid = partita.turnoInCorsoDeterminazione;
  if (!uid) return;
  const giocatore = partita.giocatori[uid];
  if (!giocatore) return;
  giocatore.tentativiAutomaticiConsecutivi = (giocatore.tentativiAutomaticiConsecutivi || 0) + 1;
  if (giocatore.tentativiAutomaticiConsecutivi > 3) { await espelliPerInattivitaDuranteDeterminazione(partita, nomeStanza, uid); return; }
  await eseguiTiroDeterminazionePerGiocatore(partita, nomeStanza, uid, true);
}

async function eseguiTiroDeterminazionePerGiocatore(partita, nomeStanza, uid, automatico) {
  if (partita.elaborandoTiro) return;
  partita.elaborandoTiro = true;
  try {
    fermaTimerTurno(partita);
    const { dado1, dado2 } = await lanciaDueDadiSicuri();
    const valoreDado = dado1 + dado2;
    if (!partita.risultatiDeterminazione) partita.risultatiDeterminazione = {};
    partita.risultatiDeterminazione[uid] = valoreDado;
    partita.turnoInCorsoDeterminazione = null;

    const giocatore = partita.giocatori[uid];
    inviaEventoOca(partita, { tipo: "risultatoDeterminazione", uid, nome: giocatore ? giocatore.nome : "?", dado1, dado2, valoreDado, automatico: !!automatico });

    try { await salvaPartita({ ...partita, stanza: nomeStanza }); }
    catch (erroreSalvataggio) { console.error("Errore salvataggio determinazione:", erroreSalvataggio.message); }

    setTimeout(() => { avanzaDeterminazione(partita, nomeStanza); }, 1600);
  } finally {
    partita.elaborandoTiro = false;
  }
}

async function iniziaFaseDeterminazione(partita, nomeStanza) {
  partita.fase = "determinazione_ordine";
  partita.ordineDeterminazione = Object.keys(partita.giocatori);
  partita.risultatiDeterminazione = {};
  partita.codaDeterminazione = [...partita.ordineDeterminazione];
  partita.turnoInCorsoDeterminazione = null;
  partita.gruppoSpareggioAttuale = null;
  await avanzaDeterminazione(partita, nomeStanza);
}

async function riprendiFaseDeterminazioneRipristinata(partita, nomeStanza) {
  const uidGiocatori = Object.keys(partita.giocatori);
  const uidValidi = new Set(uidGiocatori);
  const ordineSalvato = Array.isArray(partita.ordineDeterminazione)
    ? [...new Set(partita.ordineDeterminazione.filter(uid => uidValidi.has(uid)))]
    : [];

  if (ordineSalvato.length !== uidGiocatori.length || uidGiocatori.length < 2) {
    await iniziaFaseDeterminazione(partita, nomeStanza);
    return;
  }

  partita.ordineDeterminazione = ordineSalvato;
  partita.risultatiDeterminazione = Object.fromEntries(
    Object.entries(partita.risultatiDeterminazione || {}).filter(([uid, valore]) => uidValidi.has(uid) && Number.isFinite(Number(valore)))
  );
  partita.codaDeterminazione = [...new Set((partita.codaDeterminazione || []).filter(uid => uidValidi.has(uid)))];
  partita.gruppoSpareggioAttuale = Array.isArray(partita.gruppoSpareggioAttuale)
    ? partita.gruppoSpareggioAttuale.filter(uid => uidValidi.has(uid))
    : null;

  if (uidValidi.has(partita.turnoInCorsoDeterminazione)) {
    ripristinaTimerDeterminazione(partita, nomeStanza);
    inviaStatoDeterminazione(partita);
    return;
  }

  partita.turnoInCorsoDeterminazione = null;
  if (partita.codaDeterminazione.length || Object.keys(partita.risultatiDeterminazione).length) {
    await avanzaDeterminazione(partita, nomeStanza);
    return;
  }

  await iniziaFaseDeterminazione(partita, nomeStanza);
}

async function avanzaDeterminazione(partita, nomeStanza) {
  if (partita.codaDeterminazione.length === 0) {
    const esito = calcolaOrdineDaiRisultati(partita.risultatiDeterminazione, partita.ordineDeterminazione);
    if (esito.prossimoGruppoParitario) {
      partita.gruppoSpareggioAttuale = esito.prossimoGruppoParitario;
      partita.codaDeterminazione = [...esito.prossimoGruppoParitario];
      await avanzaDeterminazione(partita, nomeStanza);
      return;
    }
    partita.gruppoSpareggioAttuale = null;

    const nomiOrdineFinale = esito.ordineFinale.map(uid => partita.giocatori[uid].nome);
    const punteggiOrdineFinale = {};
    esito.ordineFinale.forEach(uid => { punteggiOrdineFinale[partita.giocatori[uid].nome] = partita.risultatiDeterminazione[uid]; });
    inviaEventoOca(partita, { tipo: "ordineFinaleCalcolato", ordineGiocatori: nomiOrdineFinale, punteggi: punteggiOrdineFinale });

    setTimeout(() => { completaDeterminazione(partita, nomeStanza, esito.ordineFinale); }, 2600);
    return;
  }
  partita.turnoInCorsoDeterminazione = partita.codaDeterminazione.shift();
  avviaTimerDeterminazione(partita, nomeStanza);
  inviaStatoDeterminazione(partita);
  try { await salvaPartita({ ...partita, stanza: nomeStanza }); }
  catch (erroreSalvataggio) { console.error("Errore salvataggio turno di determinazione:", erroreSalvataggio.message); }
}

async function espelliPerInattivitaDuranteDeterminazione(partita, nomeStanza, uid) {
  fermaTimerTurno(partita);
  const nomeUscente = partita.giocatori[uid] ? partita.giocatori[uid].nome : "?";

  rimuoviPartecipanteMedia(partita, uid);
  rimuoviGiocatoreDaDeterminazione(partita, uid);
  const restanti = Object.keys(partita.giocatori);

  if (restanti.length <= 1) {
    await rimuoviPartita(nomeStanza, partita.id);
    inviaListaPartite(nomeStanza);
    inviaConteggioStanze();
    return;
  }

  partita.turnoInCorsoDeterminazione = null;
  await avanzaDeterminazione(partita, nomeStanza);
  inviaListaPartite(nomeStanza);
  inviaConteggioStanze();
}

async function completaDeterminazione(partita, nomeStanza, ordineFinale) {
  partita.ordineGiocatori = ordineFinale;
  partita.turnoAttuale = 0;
  partita.fase = "in_corso";
  partita.iniziata = true;
  partita.iniziataIl = Date.now();
  partita.elaborandoTiro = false;
  partita.tiriEffettuatiNelTurno = 0;
  partita.tiriConsentitiNelTurno = 1;

  const punteggiPerNome = {};
  ordineFinale.forEach(uid => { punteggiPerNome[partita.giocatori[uid].nome] = partita.risultatiDeterminazione[uid]; });
  partita.punteggiOrdineIniziale = punteggiPerNome;

  const primoUid = ordineFinale[0];
  const primoGiocatore = partita.giocatori[primoUid];

  const statoGiocatori = costruisciStatoGiocatori(partita);
  const idPrimoTurno = partita.ordineGiocatori[partita.turnoAttuale];

  avviaTimerTurno(partita, nomeStanza);

  inviaEventoOca(partita, {
    tipo: "determinazioneCompletata",
    ordineGiocatori: ordineFinale.map(id => partita.giocatori[id].nome),
    punteggiOrdineIniziale: punteggiPerNome,
    primoMovimento: {
      idGiocatore: primoUid, nomeGiocatore: primoGiocatore.nome, valoreDado: 0, percorso: [],
      messaggi: ["Ordine deciso!", primoGiocatore.nome + " inizia la partita: tira i dadi!"]
    },
    giocatori: statoGiocatori, turnoDiId: idPrimoTurno,
    tempoInizioTurno: partita.tempoInizioTurno, durataMossaMs: millisecondiMossa(partita), tempoResiduoMs: tempoResiduoVisibileMs(partita),
    vittoria: false, vincitore: null,
    classificata: partita.classificata !== false,
    chatAttiva: partita.chatAttiva !== false,
    mediaAttiva: partita.mediaAttiva === true
  });

  await salvaPartita({ ...partita, stanza: nomeStanza });
  inviaConteggioStanze();
}

async function avviaPartitaAutomaticamente(partita) {
  const trovato = trovaPartita(partita.id);
  const nomeStanza = trovato ? trovato.nomeStanza : partita.stanza;

  await iniziaFaseDeterminazione(partita, nomeStanza);

  await salvaPartita({ ...partita, stanza: nomeStanza, fase: partita.fase, iniziata: partita.iniziata });

  Object.values(partita.giocatori).forEach(g => {
    if (g.socket && g.socket.readyState === WebSocket.OPEN) g.socket.send(JSON.stringify({ tipo: "partitaAvviata", partitaId: partita.id, mediaAttiva: partita.mediaAttiva === true }));
  });

  inviaListaPartite(nomeStanza);
  inviaConteggioStanze();
}

// ===== USCITA DA UNA PARTITA NON ANCORA INIZIATA =====
async function esciDaPartitaInAttesa(partita, nomeStanza, uid) {
  if (!partita || !uid) return false;
  if (partita.fase !== "attesa_giocatori") return false;

  const giocatoreUscente = partita.giocatori[uid];
  if (!giocatoreUscente) return false;

  const eraCreatore = partita.creatoDa === uid;
  const nomeUscente = giocatoreUscente.nome || "Giocatore";

  delete partita.giocatori[uid];
  partita.ordineGiocatori = (partita.ordineGiocatori || []).filter(id => id !== uid);
  partita.turnoAttuale = 0;

  const restanti = Object.keys(partita.giocatori);

  if (restanti.length === 0) {
    await rimuoviPartita(nomeStanza, partita.id);
    inviaListaPartite(nomeStanza);
    inviaConteggioStanze();
    return true;
  }

  if (eraCreatore) {
    const nuovoCreatoreUid = partita.ordineGiocatori[0];
    const nuovoCreatore = partita.giocatori[nuovoCreatoreUid];
    if (nuovoCreatore) {
      partita.creatoDa = nuovoCreatoreUid;
      partita.creatore = nuovoCreatore.nome;
    }
  }

  // Aggiorna subito Lobby e contatori; la persistenza può completarsi dopo.
  inviaListaPartite(nomeStanza);
  inviaConteggioStanze();

  await aggiornaStatoPartita(partita.id, {
    creatore: partita.creatore, creatoDa: partita.creatoDa,
    giocatori: preparaGiocatoriPerFirebase(partita.giocatori),
    ordineGiocatori: partita.ordineGiocatori,
    turnoAttuale: partita.turnoAttuale,
    iniziata: false, fase: "attesa_giocatori"
  });

  inviaAllaStanza(nomeStanza, {
    tipo: "giocatoreHaLasciatoPartita", partitaId: partita.id, uid: uid,
    nome: nomeUscente, nuovoCreatoreUid: partita.creatoDa
  });

  inviaListaPartite(nomeStanza);
  inviaConteggioStanze();
  return true;
}

// ============================================================================
// DAMA ITALIANA — MODULO MULTIPLAYER SEPARATO DALLA LOGICA DEL GIOCO DELL'OCA
// ============================================================================
// Account e autenticazione restano unici per tutta Giochi Società: questo modulo
// usa lo stesso JWT/cookie e gli stessi utenti. Le statistiche di gioco vengono
// invece salvate in /utenti/{uid}/giochi/dama, senza modificare l'ELO dell'Oca.

const DAMA_ID_GIOCO = "dama";
const DAMA_ELO_INIZIALE = 1500;
const DAMA_NOMI_STANZE = ["BAR", "PUB", "DISCOPUB", "SERATE"];
const DAMA_TEMPO_MINIMO_SECONDI = 10;
const DAMA_TEMPO_MASSIMO_SECONDI = 300;

const damaStanze = Object.fromEntries(
  DAMA_NOMI_STANZE.map(nome => [nome, { giocatoriOnline: {}, partite: {} }])
);

const damaContestiSocket = new Map();

function damaGiocoDaRequest(request) {
  try {
    const url = new URL(request && request.url ? request.url : "/", "https://api.giochisocieta.com");
    return String(url.searchParams.get("gioco") || "").trim().toLowerCase();
  } catch (_) {
    return "";
  }
}

function damaTokenDaRequest(request) {
  try {
    const url = new URL(request && request.url ? request.url : "/", "https://api.giochisocieta.com");
    const token = String(url.searchParams.get("token") || "");
    return token.length > 0 && token.length <= 4096 ? token : null;
  } catch (_) {
    return null;
  }
}

function damaMessaggioAppartieneAlGioco(giocoRichiestoSocket, dati) {
  const tipo = typeof dati?.tipo === "string" ? dati.tipo : "";
  return giocoRichiestoSocket === DAMA_ID_GIOCO ||
    String(dati?.gioco || "").toLowerCase() === DAMA_ID_GIOCO ||
    tipo.startsWith("dama_");
}

function damaContesto(socketId, socket, tipoDispositivo, uid = null) {
  let contesto = damaContestiSocket.get(socketId);
  if (!contesto) {
    contesto = {
      socketId,
      socket,
      uid: uid || null,
      nickname: null,
      avatar: null,
      stanza: null,
      partitaId: null,
      tipoDispositivo: tipoDispositivo || "computer",
      schermataPartita: false
    };
    damaContestiSocket.set(socketId, contesto);
  } else {
    contesto.socket = socket;
    if (uid) contesto.uid = uid;
    if (tipoDispositivo) contesto.tipoDispositivo = tipoDispositivo;
  }
  return contesto;
}

function damaCreaScacchieraIniziale() {
  const scacchiera = Array.from({ length: 8 }, () => Array(8).fill(null));

  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 8; c++) {
      if ((r + c) % 2 === 1) scacchiera[r][c] = { colore: "nero", dama: false };
    }
  }

  for (let r = 5; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if ((r + c) % 2 === 1) scacchiera[r][c] = { colore: "bianco", dama: false };
    }
  }

  return scacchiera;
}

function damaDentro(r, c) {
  return Number.isInteger(r) && Number.isInteger(c) && r >= 0 && r < 8 && c >= 0 && c < 8;
}

function damaChiaveCasella(r, c) {
  return `${r},${c}`;
}

function damaDirezioniPezzo(pezzo) {
  if (pezzo && pezzo.dama === true) {
    return [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  }
  return pezzo && pezzo.colore === "bianco"
    ? [[-1, -1], [-1, 1]]
    : [[1, -1], [1, 1]];
}

function damaClonaScacchiera(scacchiera) {
  return scacchiera.map(riga => riga.map(pezzo => pezzo ? { ...pezzo } : null));
}

// Genera tutte le sequenze di presa COMPLETE da un singolo pezzo.
// Regole italiane applicate qui:
// - pedina: prende solo in avanti e non può prendere una dama;
// - dama: prende avanti/indietro e può prendere pedine e dame;
// - una pedina che raggiunge la base durante una presa resta pedina fino alla
//   conclusione dell'intera mossa;
// - uno stesso pezzo avversario non può essere scavalcato due volte.
function damaSequenzePresaDa(scacchiera, r, c, catturati = new Set()) {
  const pezzo = scacchiera?.[r]?.[c];
  if (!pezzo) return [];

  const risultati = [];
  const direzioni = damaDirezioniPezzo(pezzo);

  for (const [dr, dc] of direzioni) {
    const mr = r + dr;
    const mc = c + dc;
    const ar = r + dr * 2;
    const ac = c + dc * 2;

    if (!damaDentro(mr, mc) || !damaDentro(ar, ac)) continue;
    if (scacchiera[ar][ac]) continue;

    const bersaglio = scacchiera[mr][mc];
    if (!bersaglio || bersaglio.colore === pezzo.colore) continue;

    const chiaveBersaglio = damaChiaveCasella(mr, mc);
    if (catturati.has(chiaveBersaglio)) continue;

    // Nella dama italiana una pedina non può catturare una dama.
    if (pezzo.dama !== true && bersaglio.dama === true) continue;

    const prossima = damaClonaScacchiera(scacchiera);
    prossima[r][c] = null;
    prossima[ar][ac] = { ...pezzo };

    // Il bersaglio resta sulla scacchiera virtuale fino a fine sequenza.
    // In questo modo non può diventare una casella di appoggio durante la stessa
    // presa multipla; il Set impedisce inoltre di catturarlo di nuovo.
    const catturatiNuovi = new Set(catturati);
    catturatiNuovi.add(chiaveBersaglio);

    const seguiti = damaSequenzePresaDa(prossima, ar, ac, catturatiNuovi);
    const passo = {
      a: { r: ar, c: ac },
      presa: { r: mr, c: mc },
      presaDama: bersaglio.dama === true
    };

    if (seguiti.length === 0) {
      risultati.push({
        da: { r, c },
        pezzoDama: pezzo.dama === true,
        passi: [passo]
      });
    } else {
      for (const seguito of seguiti) {
        risultati.push({
          da: { r, c },
          pezzoDama: pezzo.dama === true,
          passi: [passo, ...seguito.passi]
        });
      }
    }
  }

  return risultati;
}

function damaSequenzePresaTutte(scacchiera, colore) {
  const sequenze = [];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const pezzo = scacchiera?.[r]?.[c];
      if (!pezzo || pezzo.colore !== colore) continue;
      sequenze.push(...damaSequenzePresaDa(scacchiera, r, c));
    }
  }
  return sequenze;
}

// Applica le priorità di presa della Dama Italiana:
// 1) maggior numero di pezzi;
// 2) a parità, deve prendere la dama invece della pedina;
// 3) tra prese di dama, maggior numero di dame avversarie;
// 4) a ulteriore parità, la dama avversaria deve essere incontrata prima.
function damaFiltraPrioritaPrese(sequenze) {
  if (!Array.isArray(sequenze) || sequenze.length === 0) return [];

  let filtrate = sequenze.slice();
  const massimoPezzi = Math.max(...filtrate.map(s => s.passi.length));
  filtrate = filtrate.filter(s => s.passi.length === massimoPezzi);

  if (filtrate.some(s => s.pezzoDama === true)) {
    filtrate = filtrate.filter(s => s.pezzoDama === true);
  }

  if (filtrate.length > 1 && filtrate.every(s => s.pezzoDama === true)) {
    const massimoDame = Math.max(...filtrate.map(s => s.passi.filter(p => p.presaDama).length));
    filtrate = filtrate.filter(s => s.passi.filter(p => p.presaDama).length === massimoDame);

    const primoIndiceDama = s => {
      const indice = s.passi.findIndex(p => p.presaDama === true);
      return indice === -1 ? Number.POSITIVE_INFINITY : indice;
    };

    const indiceMinimo = Math.min(...filtrate.map(primoIndiceDama));
    filtrate = filtrate.filter(s => primoIndiceDama(s) === indiceMinimo);
  }

  return filtrate;
}

function damaSequenzeOttimali(scacchiera, colore) {
  return damaFiltraPrioritaPrese(damaSequenzePresaTutte(scacchiera, colore));
}

function damaMosseSempliciDa(scacchiera, r, c) {
  const pezzo = scacchiera?.[r]?.[c];
  if (!pezzo) return [];

  const mosse = [];
  for (const [dr, dc] of damaDirezioniPezzo(pezzo)) {
    const ar = r + dr;
    const ac = c + dc;
    if (!damaDentro(ar, ac) || scacchiera[ar][ac]) continue;
    mosse.push({ da: { r, c }, a: { r: ar, c: ac }, presa: false });
  }
  return mosse;
}

function damaColoreAvversario(colore) {
  return colore === "bianco" ? "nero" : "bianco";
}

function damaUidPerColore(partita, colore) {
  return Object.keys(partita.giocatori || {}).find(uid => partita.giocatori[uid]?.colore === colore) || null;
}

function damaContaPezzi(scacchiera, colore) {
  let totale = 0;
  for (const riga of scacchiera || []) {
    for (const pezzo of riga || []) {
      if (pezzo && pezzo.colore === colore) totale++;
    }
  }
  return totale;
}

function damaHaAlmenoUnaMossa(scacchiera, colore) {
  if (damaSequenzeOttimali(scacchiera, colore).length > 0) return true;

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if (scacchiera?.[r]?.[c]?.colore === colore && damaMosseSempliciDa(scacchiera, r, c).length > 0) {
        return true;
      }
    }
  }
  return false;
}

function damaPromuoviSeNecessario(scacchiera, r, c) {
  const pezzo = scacchiera?.[r]?.[c];
  if (!pezzo || pezzo.dama === true) return false;
  if ((pezzo.colore === "bianco" && r === 0) || (pezzo.colore === "nero" && r === 7)) {
    pezzo.dama = true;
    return true;
  }
  return false;
}

function damaDurataTurnoMs(partita) {
  const secondi = Math.max(
    DAMA_TEMPO_MINIMO_SECONDI,
    Math.min(DAMA_TEMPO_MASSIMO_SECONDI, parseInt(partita?.tempo, 10) || 15)
  );
  return secondi * 1000;
}

function damaSerializzaGiocatori(partita) {
  const risultato = {};
  for (const [uid, giocatore] of Object.entries(partita.giocatori || {})) {
    risultato[uid] = {
      uid,
      nome: giocatore.nome || "Giocatore",
      nickname: giocatore.nome || "Giocatore",
      avatar: giocatore.avatar || null,
      colore: giocatore.colore || null,
      elo: Number.isFinite(Number(giocatore.elo)) ? Math.round(Number(giocatore.elo)) : DAMA_ELO_INIZIALE
    };
  }
  return risultato;
}

function damaSerializzaPartitaClient(partita) {
  return {
    id: partita.id,
    stanza: partita.stanza,
    fase: partita.fase,
    iniziata: partita.iniziata === true,
    turno: partita.turno || "bianco",
    scacchiera: partita.scacchiera || damaCreaScacchieraIniziale(),
    giocatori: damaSerializzaGiocatori(partita),
    numeroMossa: Number(partita.numeroMossa || 0),
    ultimoMovimento: partita.ultimoMovimento || null,
    prese: partita.prese || {},
    presaInCorso: partita.presaInCorso
      ? { uid: partita.presaInCorso.uid, r: partita.presaInCorso.r, c: partita.presaInCorso.c }
      : null,
    scadenzaTurno: partita.scadenzaTurno || null,
    durataTurnoMs: damaDurataTurnoMs(partita),
    classificata: partita.classificata !== false,
    mediaAttiva: partita.mediaAttiva === true,
    vincitoreUid: partita.vincitoreUid || null,
    motivoFine: partita.motivoFine || null
  };
}

function damaPreparaPartitaFirebase(partita) {
  const giocatori = {};
  for (const [uid, g] of Object.entries(partita.giocatori || {})) {
    giocatori[uid] = {
      nome: g.nome || "Giocatore",
      avatar: g.avatar || null,
      colore: g.colore || null,
      elo: Number.isFinite(Number(g.elo)) ? Math.round(Number(g.elo)) : DAMA_ELO_INIZIALE,
      tipoDispositivo: normalizzaTipoDispositivoMedia(g.tipoDispositivo)
    };
  }

  return {
    id: partita.id,
    gioco: DAMA_ID_GIOCO,
    stanza: partita.stanza,
    creatore: partita.creatore,
    creatoDa: partita.creatoDa,
    tempo: partita.tempo,
    modalita: partita.modalita,
    classificata: partita.classificata !== false,
    maxGiocatori: 2,
    chatAttiva: partita.chatAttiva !== false,
    mediaAttiva: partita.mediaAttiva === true,
    fase: partita.fase,
    iniziata: partita.iniziata === true,
    iniziataIl: partita.iniziataIl || null,
    giocatori,
    ordineGiocatori: partita.ordineGiocatori || [],
    turno: partita.turno || "bianco",
    scacchiera: partita.scacchiera || null,
    numeroMossa: Number(partita.numeroMossa || 0),
    ultimoMovimento: partita.ultimoMovimento || null,
    prese: partita.prese || {},
    presaInCorso: partita.presaInCorso || null,
    tempoInizioTurno: partita.tempoInizioTurno || null,
    scadenzaTurno: partita.scadenzaTurno || null,
    aggiornataIl: Date.now()
  };
}

async function damaSalvaPartita(partita) {
  if (!db || !partita) return;
  await db.ref(`giochi/${DAMA_ID_GIOCO}/partite/${partita.id}`).set(damaPreparaPartitaFirebase(partita));
}

async function damaRimuoviPartita(stanza, partitaId) {
  const partita = damaStanze[stanza]?.partite?.[partitaId];
  if (partita?.timerTurno) clearTimeout(partita.timerTurno);
  spettatori.termina(partita);
  if (damaStanze[stanza]) delete damaStanze[stanza].partite[partitaId];

  if (db) {
    try {
      await db.ref(`giochi/${DAMA_ID_GIOCO}/partite/${partitaId}`).remove();
    } catch (errore) {
      console.error("Dama: errore rimozione partita da Firebase:", errore.message);
    }
  }

  damaInviaListaPartite(stanza);
  damaInviaConteggioStanze();
}

function damaTrovaPartita(partitaId) {
  if (!partitaId) return null;
  for (const stanza of DAMA_NOMI_STANZE) {
    const partita = damaStanze[stanza]?.partite?.[partitaId];
    if (partita) return { partita, stanza };
  }
  return null;
}

function damaTrovaPartitaPerUid(uid) {
  if (!uid) return null;
  for (const stanza of DAMA_NOMI_STANZE) {
    for (const partita of Object.values(damaStanze[stanza].partite || {})) {
      if (partita?.giocatori?.[uid]) {
        return { partitaId: partita.id, stanza, gioco: DAMA_ID_GIOCO };
      }
    }
  }
  return null;
}

function damaInviaSocket(socket, dati) {
  if (!socket || socket.readyState !== WebSocket.OPEN) return false;
  socket.send(JSON.stringify({ gioco: DAMA_ID_GIOCO, ...dati }));
  return true;
}

function damaInviaAllaStanza(stanza, dati) {
  const oggettoStanza = damaStanze[stanza];
  if (!oggettoStanza) return;
  for (const socketId of Object.keys(oggettoStanza.giocatoriOnline || {})) {
    const socket = socketsPerId[socketId];
    damaInviaSocket(socket, dati);
  }
}

function damaInviaConteggioStanze() {
  const conteggi = {};
  const giocatori = {};

  for (const nome of DAMA_NOMI_STANZE) {
    giocatori[nome] = presenzeUnicheStanza(damaStanze[nome]);
    conteggi[nome] = giocatori[nome].length;
  }

  for (const contesto of damaContestiSocket.values()) {
    damaInviaSocket(contesto.socket, {
      tipo: "conteggioStanze",
      stanze: conteggi,
      giocatori
    });
  }
}

function damaInviaListaPartite(stanza) {
  const stanzaDama = damaStanze[stanza];
  if (!stanzaDama) return;
  spettatori.inviaLista(Object.values(stanzaDama.partite), stanzaDama.giocatoriOnline, p => ({
    id: p.id,
    creatore: p.creatore,
    creatoDa: p.creatoDa,
    tempo: p.tempo,
    modalita: p.modalita,
    classificata: p.classificata !== false,
    maxGiocatori: 2,
    numGiocatoriAttuali: Object.keys(p.giocatori || {}).length,
    chatAttiva: p.chatAttiva !== false,
    mediaAttiva: p.mediaAttiva === true,
    iniziata: p.iniziata === true,
    giocatori: Object.entries(p.giocatori || {}).map(([uid, g]) => ({
      uid,
      nome: g.nome,
      avatar: g.avatar || null
    }))
  }), (socketId, dati) => damaInviaSocket(socketsPerId[socketId], dati), () => damaInviaListaPartite(stanza));
}

async function damaLeggiStatisticheUtente(uid) {
  if (!db || !uid) {
    return { elo: DAMA_ELO_INIZIALE, partiteGiocate: 0, partiteVinte: 0, pareggi: 0 };
  }

  const snap = await db.ref(`utenti/${uid}/giochi/${DAMA_ID_GIOCO}`).once("value");
  const dati = snap.val() || {};
  return {
    elo: Number.isFinite(Number(dati.elo)) ? Math.round(Number(dati.elo)) : DAMA_ELO_INIZIALE,
    partiteGiocate: Math.max(0, Number(dati.partiteGiocate) || 0),
    partiteVinte: Math.max(0, Number(dati.partiteVinte) || 0),
    pareggi: Math.max(0, Number(dati.pareggi) || 0)
  };
}

async function damaAggiornaStatisticheFinali(partita, vincitoreUid = null, pareggio = false) {
  if (!db || !partita) return {};
  const uids = Object.keys(partita.giocatori || {});
  if (uids.length !== 2) return {};

  const [statsA, statsB] = await Promise.all([
    damaLeggiStatisticheUtente(uids[0]),
    damaLeggiStatisticheUtente(uids[1])
  ]);

  const prima = {
    [uids[0]]: statsA.elo,
    [uids[1]]: statsB.elo
  };

  const risultatiElo = {};
  const aggiornamenti = {};

  for (const uid of uids) {
    const avversario = uids.find(x => x !== uid);
    const risultato = pareggio ? 0.5 : (uid === vincitoreUid ? 1 : 0);
    const eloDopo = partita.classificata === false
      ? prima[uid]
      : calcolaNuovoElo(prima[uid], [prima[avversario]], risultato);

    const stats = uid === uids[0] ? statsA : statsB;
    const base = `utenti/${uid}/giochi/${DAMA_ID_GIOCO}`;
    aggiornamenti[`${base}/elo`] = eloDopo;
    aggiornamenti[`${base}/partiteGiocate`] = stats.partiteGiocate + 1;
    aggiornamenti[`${base}/partiteVinte`] = stats.partiteVinte + (!pareggio && uid === vincitoreUid ? 1 : 0);
    aggiornamenti[`${base}/pareggi`] = stats.pareggi + (pareggio ? 1 : 0);
    aggiornamenti[`${base}/ultimaPartitaIl`] = Date.now();

    risultatiElo[uid] = {
      nome: partita.giocatori[uid]?.nome || "Giocatore",
      eloPrima: prima[uid],
      eloDopo,
      variazione: eloDopo - prima[uid]
    };

    if (partita.giocatori[uid]) partita.giocatori[uid].elo = eloDopo;
  }

  const storicoRef = db.ref(`giochi/${DAMA_ID_GIOCO}/storicoPartite`).push();
  aggiornamenti[`giochi/${DAMA_ID_GIOCO}/storicoPartite/${storicoRef.key}`] = {
    id: storicoRef.key,
    data: Date.now(),
    partitaId: partita.id,
    stanza: partita.stanza,
    classificata: partita.classificata !== false,
    vincitoreUid: pareggio ? null : vincitoreUid,
    pareggio: pareggio === true,
    partecipanti: uids.map(uid => ({ uid, nome: partita.giocatori[uid]?.nome || "Giocatore" })),
    risultatiElo
  };

  await db.ref().update(aggiornamenti);
  return risultatiElo;
}

function damaMosseLegaliDa(partita, uid, r, c) {
  if (!partita || partita.fase !== "in_corso") return [];
  const giocatore = partita.giocatori?.[uid];
  if (!giocatore || giocatore.colore !== partita.turno) return [];

  const pezzo = partita.scacchiera?.[r]?.[c];
  if (!pezzo || pezzo.colore !== giocatore.colore) return [];

  if (partita.presaInCorso) {
    const stato = partita.presaInCorso;
    if (stato.uid !== uid || stato.r !== r || stato.c !== c) return [];

    const indice = Number(stato.indicePasso || 0);
    const uniche = new Map();
    for (const sequenza of stato.sequenze || []) {
      const passo = sequenza.passi?.[indice];
      if (!passo) continue;
      const key = damaChiaveCasella(passo.a.r, passo.a.c);
      if (!uniche.has(key)) {
        uniche.set(key, { da: { r, c }, a: { ...passo.a }, presa: true });
      }
    }
    return Array.from(uniche.values());
  }

  const prese = damaSequenzeOttimali(partita.scacchiera, giocatore.colore);
  if (prese.length > 0) {
    const uniche = new Map();
    for (const sequenza of prese) {
      if (sequenza.da.r !== r || sequenza.da.c !== c) continue;
      const passo = sequenza.passi[0];
      const key = damaChiaveCasella(passo.a.r, passo.a.c);
      if (!uniche.has(key)) {
        uniche.set(key, { da: { r, c }, a: { ...passo.a }, presa: true });
      }
    }
    return Array.from(uniche.values());
  }

  return damaMosseSempliciDa(partita.scacchiera, r, c);
}

async function damaInviaStatoPartita(partita) {
  const stato = damaSerializzaPartitaClient(partita);
  spettatori.pubblica(partita, { tipo: "dama_stato", partita: stato });
  for (const giocatore of Object.values(partita.giocatori || {})) {
    damaInviaSocket(giocatore.socket, { tipo: "dama_stato", partita: stato });
  }
}

function damaFermaTimer(partita) {
  if (!partita) return;
  if (partita.timerTurno) clearTimeout(partita.timerTurno);
  partita.timerTurno = null;
}

async function damaConcludiPartita(partita, vincitoreUid, motivo, pareggio = false) {
  if (!partita || partita.fase === "terminata") return;
  damaFermaTimer(partita);

  partita.fase = "terminata";
  partita.vincitoreUid = pareggio ? null : vincitoreUid;
  partita.motivoFine = motivo || null;
  partita.scadenzaTurno = null;
  partita.tempoInizioTurno = null;

  let risultatiElo = {};
  try {
    risultatiElo = await damaAggiornaStatisticheFinali(partita, vincitoreUid, pareggio);
  } catch (errore) {
    console.error("Dama: errore aggiornamento ELO:", errore.message);
  }

  const stato = damaSerializzaPartitaClient(partita);
  spettatori.pubblica(partita, { tipo: "dama_fine", partita: stato, vincitoreUid, motivo, pareggio });
  for (const giocatore of Object.values(partita.giocatori || {})) {
    damaInviaSocket(giocatore.socket, {
      tipo: "dama_fine",
      mediaAttiva: false,
      partita: stato,
      vincitoreUid: pareggio ? null : vincitoreUid,
      motivo: motivo || null,
      pareggio: pareggio === true,
      risultatiElo
    });
  }

  const stanza = partita.stanza;
  await damaRimuoviPartita(stanza, partita.id);
}

function damaAvviaTimer(partita, conservaScadenza = false) {
  if (!partita || partita.fase !== "in_corso") return;
  damaFermaTimer(partita);

  const durata = damaDurataTurnoMs(partita);
  const adesso = Date.now();
  if (!conservaScadenza || !Number.isFinite(Number(partita.scadenzaTurno))) {
    partita.tempoInizioTurno = adesso;
    partita.scadenzaTurno = adesso + durata;
  }

  const attesa = Math.max(0, Number(partita.scadenzaTurno) - Date.now());
  partita.timerTurno = setTimeout(async () => {
    if (!partita || partita.fase !== "in_corso") return;
    const uidScaduto = damaUidPerColore(partita, partita.turno);
    const uidVincitore = damaUidPerColore(partita, damaColoreAvversario(partita.turno));
    if (!uidScaduto || !uidVincitore) return;
    await damaConcludiPartita(partita, uidVincitore, "Tempo esaurito.", false);
  }, attesa + 50);

  if (typeof partita.timerTurno.unref === "function") partita.timerTurno.unref();
}

async function damaFinalizzaMossa(partita, uid) {
  const giocatore = partita.giocatori[uid];
  if (!giocatore) return;

  const coloreAvversario = damaColoreAvversario(giocatore.colore);
  const uidAvversario = damaUidPerColore(partita, coloreAvversario);

  if (
    damaContaPezzi(partita.scacchiera, coloreAvversario) === 0 ||
    !damaHaAlmenoUnaMossa(partita.scacchiera, coloreAvversario)
  ) {
    await damaConcludiPartita(
      partita,
      uid,
      damaContaPezzi(partita.scacchiera, coloreAvversario) === 0
        ? "Tutti i pezzi avversari sono stati catturati."
        : "L'avversario non ha più mosse legali.",
      false
    );
    return;
  }

  if (!uidAvversario) {
    await damaConcludiPartita(partita, uid, "L'avversario non è più presente nella partita.", false);
    return;
  }

  partita.turno = coloreAvversario;
  partita.numeroMossa = Number(partita.numeroMossa || 0) + 1;
  partita.presaInCorso = null;
  damaAvviaTimer(partita, false);

  await damaSalvaPartita(partita);
  await damaInviaStatoPartita(partita);
}

async function damaEseguiMossa(partita, uid, da, a) {
  if (!partita || partita.fase !== "in_corso") return { ok: false, errore: "Partita non disponibile." };
  const giocatore = partita.giocatori?.[uid];
  if (!giocatore || giocatore.colore !== partita.turno) return { ok: false, errore: "Non è il tuo turno." };

  const r0 = Number(da?.r), c0 = Number(da?.c), r1 = Number(a?.r), c1 = Number(a?.c);
  if (![r0, c0, r1, c1].every(Number.isInteger) || !damaDentro(r0, c0) || !damaDentro(r1, c1)) {
    return { ok: false, errore: "Mossa non valida." };
  }

  const legali = damaMosseLegaliDa(partita, uid, r0, c0);
  const scelta = legali.find(m => m.a.r === r1 && m.a.c === c1);
  if (!scelta) return { ok: false, errore: "Mossa non consentita dalle regole della Dama Italiana." };

  const pezzo = partita.scacchiera[r0][c0];
  if (!pezzo) return { ok: false, errore: "Pedina non trovata." };

  if (scelta.presa === true) {
    let sequenzeCompatibili;
    let indicePasso;

    if (partita.presaInCorso) {
      indicePasso = Number(partita.presaInCorso.indicePasso || 0);
      sequenzeCompatibili = (partita.presaInCorso.sequenze || []).filter(seq => {
        const passo = seq.passi?.[indicePasso];
        return passo && passo.a.r === r1 && passo.a.c === c1;
      });
    } else {
      indicePasso = 0;
      sequenzeCompatibili = damaSequenzeOttimali(partita.scacchiera, giocatore.colore).filter(seq => {
        const passo = seq.passi?.[0];
        return seq.da.r === r0 && seq.da.c === c0 && passo && passo.a.r === r1 && passo.a.c === c1;
      });
    }

    if (!sequenzeCompatibili.length) return { ok: false, errore: "Presa non valida." };
    const passo = sequenzeCompatibili[0].passi[indicePasso];
    const bersaglio = partita.scacchiera?.[passo.presa.r]?.[passo.presa.c];
    if (!bersaglio || bersaglio.colore === pezzo.colore) return { ok: false, errore: "Presa non più disponibile." };

    partita.scacchiera[r0][c0] = null;
    partita.scacchiera[passo.presa.r][passo.presa.c] = null;
    partita.scacchiera[r1][c1] = pezzo;
    partita.prese[uid] = Number(partita.prese?.[uid] || 0) + 1;
    partita.ultimoMovimento = {
      da: { r: r0, c: c0 },
      a: { r: r1, c: c1 },
      presa: { ...passo.presa },
      uid,
      data: Date.now()
    };

    const prossimoIndice = indicePasso + 1;
    const ancora = sequenzeCompatibili.some(seq => seq.passi.length > prossimoIndice);

    if (ancora) {
      partita.presaInCorso = {
        uid,
        r: r1,
        c: c1,
        indicePasso: prossimoIndice,
        sequenze: sequenzeCompatibili
      };
      await damaSalvaPartita(partita);
      await damaInviaStatoPartita(partita);
      return { ok: true, continuaPresa: true };
    }

    partita.presaInCorso = null;
    damaPromuoviSeNecessario(partita.scacchiera, r1, c1);
    await damaFinalizzaMossa(partita, uid);
    return { ok: true, continuaPresa: false };
  }

  // Mossa semplice: se esiste una presa obbligatoria, damaMosseLegaliDa non
  // avrebbe restituito questa destinazione.
  partita.scacchiera[r0][c0] = null;
  partita.scacchiera[r1][c1] = pezzo;
  damaPromuoviSeNecessario(partita.scacchiera, r1, c1);
  partita.ultimoMovimento = {
    da: { r: r0, c: c0 },
    a: { r: r1, c: c1 },
    presa: null,
    uid,
    data: Date.now()
  };

  await damaFinalizzaMossa(partita, uid);
  return { ok: true, continuaPresa: false };
}

async function damaAvviaPartita(partita) {
  if (!partita || partita.iniziata === true) return;
  const uids = Object.keys(partita.giocatori || {});
  if (uids.length !== 2) return;

  const primoBianco = Math.random() < 0.5 ? uids[0] : uids[1];
  const primoNero = uids.find(uid => uid !== primoBianco);

  partita.giocatori[primoBianco].colore = "bianco";
  partita.giocatori[primoNero].colore = "nero";
  partita.scacchiera = damaCreaScacchieraIniziale();
  partita.turno = "bianco";
  partita.fase = "in_corso";
  partita.iniziata = true;
  partita.iniziataIl = Date.now();
  partita.numeroMossa = 0;
  partita.ultimoMovimento = null;
  partita.prese = { [primoBianco]: 0, [primoNero]: 0 };
  partita.presaInCorso = null;
  damaAvviaTimer(partita, false);

  await damaSalvaPartita(partita);

  for (const giocatore of Object.values(partita.giocatori)) {
    damaInviaSocket(giocatore.socket, {
      tipo: "partitaAvviata",
      partitaId: partita.id,
      mediaAttiva: partita.mediaAttiva === true
    });
  }

  if (partita.mediaAttiva === true) inviaStatoMedia(partita);

  damaInviaListaPartite(partita.stanza);
  damaInviaConteggioStanze();
}

async function damaRimuoviDaPartitaInAttesa(partita, stanza, uid) {
  if (!partita || partita.fase !== "attesa_giocatori" || !partita.giocatori?.[uid]) return false;
  rimuoviPartecipanteMedia(partita, uid);
  delete partita.giocatori[uid];
  partita.ordineGiocatori = (partita.ordineGiocatori || []).filter(x => x !== uid);

  const restanti = Object.keys(partita.giocatori);
  if (restanti.length === 0) {
    await damaRimuoviPartita(stanza, partita.id);
    return true;
  }

  if (partita.creatoDa === uid) {
    partita.creatoDa = restanti[0];
    partita.creatore = partita.giocatori[restanti[0]].nome;
  }

  await damaSalvaPartita(partita);
  damaInviaListaPartite(stanza);
  damaInviaConteggioStanze();
  return true;
}

async function damaCaricaUtentePerGioco(uid, nicknameFallback) {
  const [base, stats] = await Promise.all([
    caricaUtenteRealtimeLeggero(uid, nicknameFallback), damaLeggiStatisticheUtente(uid)
  ]);
  if (!base) return null;
  return { ...base, eloDama: stats.elo };
}

async function damaRipristinaPartiteDaFirebase() {
  if (!db) return;
  const snap = await db.ref(`giochi/${DAMA_ID_GIOCO}/partite`).once("value");
  const salvate = snap.val() || {};
  let ripristinate = 0;

  for (const [id, dati] of Object.entries(salvate)) {
    if (!dati || !damaStanze[dati.stanza]) continue;

    const giocatori = {};
    for (const [uid, g] of Object.entries(dati.giocatori || {})) {
      giocatori[uid] = {
        nome: g.nome || "Giocatore",
        avatar: g.avatar || null,
        colore: g.colore || null,
        elo: Number.isFinite(Number(g.elo)) ? Math.round(Number(g.elo)) : DAMA_ELO_INIZIALE,
        tipoDispositivo: normalizzaTipoDispositivoMedia(g.tipoDispositivo),
        socket: null
      };
    }

    const partita = {
      ...dati,
      id,
      gioco: DAMA_ID_GIOCO,
      maxGiocatori: 2,
      mediaAttiva: dati.mediaAttiva === true,
      giocatori,
      coppieAudioApprovate: new Set(),
      partecipantiMediaPronti: new Set(),
      partecipantiMediaInfo: new Map(),
      ordineGiocatori: Array.isArray(dati.ordineGiocatori) ? dati.ordineGiocatori : Object.keys(giocatori),
      scacchiera: Array.isArray(dati.scacchiera) ? dati.scacchiera : null,
      prese: dati.prese && typeof dati.prese === "object" ? dati.prese : {},
      presaInCorso: dati.presaInCorso && typeof dati.presaInCorso === "object" ? dati.presaInCorso : null,
      timerTurno: null
    };

    damaStanze[dati.stanza].partite[id] = partita;
    ripristinate++;

    if (partita.fase === "in_corso" && partita.iniziata === true) {
      damaAvviaTimer(partita, true);
    }
  }

  console.log("Partite Dama ripristinate da Firebase:", ripristinate);
}

async function damaConnettiLobby({ socket, socketId, tipoDispositivo, uid, datiTokenIniziali, stanza, ingressoLobby }) {
  if (!db) {
    damaInviaSocket(socket, { tipo: "errore", messaggio: "Servizio account non disponibile." });
    return;
  }
  if (!uid) {
    damaInviaSocket(socket, { tipo: "sessioneScaduta" });
    return;
  }
  if (typeof stanza !== "string" || !damaStanze[stanza]) {
    damaInviaSocket(socket, { tipo: "errore", messaggio: "Stanza non valida." });
    return;
  }

  const utente = await damaCaricaUtentePerGioco(
    uid,
    datiTokenIniziali?.nickname || "Utente"
  );
  if (!ingressoLobbyValido(socket, ingressoLobby)) return;
  if (!utente) {
    damaInviaSocket(socket, { tipo: "sessioneScaduta" });
    return;
  }
  if (utente.stato === "bannato") {
    damaInviaSocket(socket, { tipo: "errore", messaggio: "Il tuo account è stato bannato." });
    return;
  }
  if (utente.stato === "sospeso" && Number(utente.sospesoFino) > Date.now()) {
    damaInviaSocket(socket, {
      tipo: "errore",
      messaggio: "Account sospeso fino al " + new Date(Number(utente.sospesoFino)).toLocaleString("it-IT") + "."
    });
    return;
  }

  const contesto = damaContesto(socketId, socket, tipoDispositivo, uid);
  if (contesto.stanza && contesto.stanza !== stanza && damaStanze[contesto.stanza]) {
    delete damaStanze[contesto.stanza].giocatoriOnline[socketId];
  }

  contesto.uid = uid;
  contesto.nickname = utente.nickname;
  contesto.avatar = utente.avatar || null;
  contesto.stanza = stanza;
  contesto.schermataPartita = false;
  contesto.partitaId = null;

  completaRientroLobby(damaStanze[stanza], uid);
  damaStanze[stanza].giocatoriOnline[socketId] = {
    uid,
    nickname: contesto.nickname,
    avatar: contesto.avatar,
    tipoDispositivo,
    schermataPartita: false,
    partitaIdAttiva: null
  };

  // Se era già seduto a un tavolo in attesa, collega il nuovo socket.
  for (const partita of Object.values(damaStanze[stanza].partite || {})) {
    if (partita.giocatori?.[uid] && partita.fase === "attesa_giocatori") {
      partita.giocatori[uid].socket = socket;
      partita.giocatori[uid].avatar = contesto.avatar;
      partita.giocatori[uid].elo = utente.eloDama;
    }
  }

  damaInviaSocket(socket, { tipo: "lobbyEntrata", uid });
  damaInviaConteggioStanze();
  damaInviaListaPartite(stanza);
  damaInviaSocket(socket, {
    tipo: "online",
    numero: presenzeUnicheStanza(damaStanze[stanza]).length
  });
  damaInviaSocket(socket, {
    tipo: "statoPartitaPersonale",
    partitaAttiva: damaTrovaPartitaPerUid(uid)
  });
}

async function damaGestisciMessaggioSocket({
  socket,
  request,
  socketId,
  tipoDispositivo,
  uid,
  datiTokenIniziali,
  giocoRichiestoSocket,
  ingressoLobby,
  dati
}) {
  if (!damaMessaggioAppartieneAlGioco(giocoRichiestoSocket, dati)) return false;

  const contesto = damaContesto(socketId, socket, tipoDispositivo, uid);
  if (uid) contesto.uid = uid;
  const tipo = typeof dati.tipo === "string" ? dati.tipo : "";

  if (tipo === "richiediConteggio") {
    annullaRientroLobby(damaStanze, uid, dati.rientro);
    damaInviaConteggioStanze();
    return true;
  }

  if (tipo === "entraLobby") {
    await damaConnettiLobby({
      socket,
      socketId,
      tipoDispositivo,
      uid,
      datiTokenIniziali,
      ingressoLobby,
      stanza: dati.stanza
    });
    return true;
  }

  if (tipo === "lasciaLobby") {
    const annullato = annullaRientroLobby(damaStanze, uid, dati.rientro);
    if (contesto.stanza && damaStanze[contesto.stanza]) {
      const stanza = contesto.stanza;
      contesto.stanza = null;
      delete damaStanze[stanza].giocatoriOnline[socketId];
      damaInviaConteggioStanze();

      for (const partita of Object.values(damaStanze[stanza].partite || {})) {
        if (
          partita.fase === "attesa_giocatori" &&
          partita.giocatori?.[contesto.uid] &&
          (!partita.giocatori[contesto.uid].socket || partita.giocatori[contesto.uid].socket === socket)
        ) {
          await damaRimuoviDaPartitaInAttesa(partita, stanza, contesto.uid);
        }
      }

      damaInviaListaPartite(stanza);
    } else if (annullato) {
      damaInviaConteggioStanze();
    }
    return true;
  }

  if (!uid) {
    damaInviaSocket(socket, { tipo: "sessioneScaduta" });
    return true;
  }

  if (tipo === "rientroLobby") {
    preparaRientroLobby(damaStanze[contesto.stanza], socketId, dati.idRientro, damaInviaConteggioStanze);
    damaInviaSocket(socket, { tipo: "rientroLobbyPronto" });
    return true;
  }

  if (tipo === "creaPartita") {
    const stanza = contesto.stanza;
    if (!stanza || !damaStanze[stanza]) return true;
    if (damaTrovaPartitaPerUid(uid)) {
      damaInviaSocket(socket, { tipo: "errore", messaggio: "Fai già parte di una partita di Dama attiva." });
      return true;
    }

    const mediaAttiva = dati.mediaAttiva === true;
    if (mediaAttiva && dati.mediaConsenso !== true) {
      const requisitoMedia = tipoDispositivo === "cellulare" ? "il microfono" : "webcam e microfono";
      damaInviaSocket(socket, { tipo: "errore", messaggio: `Per creare questo tavolo devi prima autorizzare ${requisitoMedia}.` });
      return true;
    }

    const tempoRichiesto = parseInt(dati.tempo, 10);
    const tempo = String(Math.max(
      DAMA_TEMPO_MINIMO_SECONDI,
      Math.min(DAMA_TEMPO_MASSIMO_SECONDI, Number.isFinite(tempoRichiesto) ? tempoRichiesto : 15)
    ));
    const id = "dama_" + Date.now() + "_" + Math.floor(Math.random() * 100000);
    const stats = await damaLeggiStatisticheUtente(uid);

    const partita = {
      id,
      gioco: DAMA_ID_GIOCO,
      stanza,
      creatore: contesto.nickname || "Giocatore",
      creatoDa: uid,
      tempo,
      modalita: dati.modalita === "privata" ? "privata" : "pubblica",
      classificata: dati.classificata !== false,
      maxGiocatori: 2,
      chatAttiva: dati.chatAttiva !== false,
      mediaAttiva,
      coppieAudioApprovate: new Set(),
      partecipantiMediaPronti: new Set(),
      partecipantiMediaInfo: new Map(),
      fase: "attesa_giocatori",
      iniziata: false,
      iniziataIl: null,
      giocatori: {
        [uid]: {
          nome: contesto.nickname || "Giocatore",
          avatar: contesto.avatar || null,
          colore: null,
          elo: stats.elo,
          tipoDispositivo: normalizzaTipoDispositivoMedia(tipoDispositivo),
          socket
        }
      },
      ordineGiocatori: [uid],
      turno: "bianco",
      scacchiera: null,
      numeroMossa: 0,
      ultimoMovimento: null,
      prese: { [uid]: 0 },
      presaInCorso: null,
      invitati: dati.modalita === "privata" ? { [uid]: true } : {},
      tempoInizioTurno: null,
      scadenzaTurno: null,
      timerTurno: null
    };

    damaStanze[stanza].partite[id] = partita;
    try {
      await damaSalvaPartita(partita);
    } catch (errore) {
      delete damaStanze[stanza].partite[id];
      console.error("Dama: errore creazione partita:", errore.message);
      damaInviaSocket(socket, { tipo: "errore", messaggio: "Non è stato possibile creare la partita." });
      return true;
    }

    damaInviaListaPartite(stanza);
    damaInviaConteggioStanze();
    return true;
  }

  if (tipo === "entraPartita") {
    const stanza = contesto.stanza;
    const partita = stanza ? damaStanze[stanza]?.partite?.[dati.id] : null;
    if (!partita) return true;
    if (partita.fase !== "attesa_giocatori" || partita.iniziata === true) {
      damaInviaSocket(socket, { tipo: "errore", messaggio: "Questa partita è già iniziata." });
      return true;
    }
    if (partita.giocatori[uid]) return true;
    if (damaTrovaPartitaPerUid(uid)) {
      damaInviaSocket(socket, { tipo: "errore", messaggio: "Fai già parte di un'altra partita di Dama." });
      return true;
    }
    if (partita.modalita === "privata") {
      damaInviaSocket(socket, { tipo: "errore", messaggio: "Questa partita è privata: puoi entrare solo su invito." });
      return true;
    }
    if (partita.mediaAttiva === true && dati.mediaConsenso !== true) {
      const requisitoMedia = tipoDispositivo === "cellulare" ? "il microfono" : "webcam e microfono";
      damaInviaSocket(socket, { tipo: "errore", messaggio: `Per entrare in questo tavolo devi autorizzare ${requisitoMedia}.` });
      return true;
    }
    if (await partitaContieneUtenteBloccato(partita, uid)) {
      damaInviaSocket(socket, { tipo: "errore", messaggio: "Non puoi entrare in questa partita a causa di un blocco tra utenti." });
      return true;
    }

    const stats = await damaLeggiStatisticheUtente(uid);
    partita.giocatori[uid] = {
      nome: contesto.nickname || "Giocatore",
      avatar: contesto.avatar || null,
      colore: null,
      elo: stats.elo,
      tipoDispositivo: normalizzaTipoDispositivoMedia(tipoDispositivo),
      socket
    };
    partita.ordineGiocatori.push(uid);
    partita.prese[uid] = 0;
    await damaSalvaPartita(partita);
    damaInviaListaPartite(stanza);
    damaInviaConteggioStanze();
    await damaAvviaPartita(partita);
    return true;
  }

  if (tipo === "invitaPartita") {
    const trovato = damaTrovaPartita(dati.partitaId);
    if (!trovato) return true;
    const { partita, stanza } = trovato;
    if (partita.creatoDa !== uid || partita.modalita !== "privata" || partita.fase !== "attesa_giocatori") return true;

    const destinatarioUid = String(dati.destinatarioUid || "");
    if (!destinatarioUid || destinatarioUid === uid || partita.giocatori[destinatarioUid]) return true;
    if (await sonoBloccatiTraLoro(uid, destinatarioUid)) {
      damaInviaSocket(socket, { tipo: "errore", messaggio: "Non puoi invitare questo giocatore perché tra voi è attivo un blocco." });
      return true;
    }

    const socketIdDest = Object.keys(damaStanze[stanza].giocatoriOnline || {}).find(
      sid => damaStanze[stanza].giocatoriOnline[sid]?.uid === destinatarioUid
    );
    if (!socketIdDest) {
      damaInviaSocket(socket, { tipo: "errore", messaggio: "Questo giocatore non è più online in questa stanza." });
      return true;
    }

    partita.invitati[destinatarioUid] = true;
    const destinatarioSocket = socketsPerId[socketIdDest];
    damaInviaSocket(destinatarioSocket, {
      tipo: "invitoRicevuto",
      partitaId: partita.id,
      stanza,
      daUid: uid,
      daNome: contesto.nickname || partita.creatore,
      mediaAttiva: partita.mediaAttiva === true
    });
    damaInviaSocket(socket, {
      tipo: "invitoInviato",
      destinatarioUid,
      destinatarioNome: damaStanze[stanza].giocatoriOnline[socketIdDest]?.nickname || "Giocatore"
    });
    return true;
  }

  if (tipo === "rispostaInvito") {
    const trovato = damaTrovaPartita(dati.partitaId);
    if (!trovato) return true;
    const { partita, stanza } = trovato;
    if (!partita.invitati?.[uid]) return true;

    if (dati.accettato !== true) {
      delete partita.invitati[uid];
      damaInviaSocket(partita.giocatori?.[partita.creatoDa]?.socket, {
        tipo: "invitoRifiutato",
        destinatarioNome: contesto.nickname || "Il giocatore"
      });
      return true;
    }

    if (partita.fase !== "attesa_giocatori" || Object.keys(partita.giocatori).length >= 2) {
      damaInviaSocket(socket, { tipo: "errore", messaggio: "La partita non è più disponibile." });
      return true;
    }
    if (partita.mediaAttiva === true && dati.mediaConsenso !== true) {
      const requisitoMedia = contesto.tipoDispositivo === "cellulare" ? "il microfono" : "webcam e microfono";
      damaInviaSocket(socket, { tipo: "errore", messaggio: `Per accettare questo invito devi autorizzare ${requisitoMedia}.` });
      return true;
    }
    if (damaTrovaPartitaPerUid(uid)) {
      damaInviaSocket(socket, { tipo: "errore", messaggio: "Fai già parte di un'altra partita di Dama." });
      return true;
    }
    if (await partitaContieneUtenteBloccato(partita, uid)) {
      delete partita.invitati[uid];
      damaInviaSocket(socket, { tipo: "errore", messaggio: "Non puoi entrare in questa partita a causa di un blocco tra utenti." });
      return true;
    }

    const stats = await damaLeggiStatisticheUtente(uid);
    contesto.stanza = stanza;
    partita.giocatori[uid] = {
      nome: contesto.nickname || "Giocatore",
      avatar: contesto.avatar || null,
      colore: null,
      elo: stats.elo,
      tipoDispositivo: normalizzaTipoDispositivoMedia(contesto.tipoDispositivo),
      socket
    };
    partita.ordineGiocatori.push(uid);
    partita.prese[uid] = 0;
    delete partita.invitati[uid];
    await damaSalvaPartita(partita);
    damaInviaListaPartite(stanza);
    await damaAvviaPartita(partita);
    return true;
  }

  if (tipo === "eliminaPartita") {
    const stanza = contesto.stanza;
    if (!stanza) return true;
    const partita = Object.values(damaStanze[stanza].partite || {}).find(
      p => p.creatoDa === uid && p.fase === "attesa_giocatori"
    );
    if (!partita) {
      damaInviaSocket(socket, { tipo: "errore", messaggio: "Non hai nessuna partita da eliminare." });
      return true;
    }
    await damaRimuoviPartita(stanza, partita.id);
    return true;
  }

  if (tipo === "abbandonaPartita") {
    const trovato = damaTrovaPartita(dati.partitaId);
    if (!trovato || !trovato.partita.giocatori?.[uid]) return true;
    if (trovato.partita.fase === "attesa_giocatori") {
      await damaRimuoviDaPartitaInAttesa(trovato.partita, trovato.stanza, uid);
      return true;
    }
    if (trovato.partita.fase === "in_corso") {
      const avversarioUid = Object.keys(trovato.partita.giocatori).find(x => x !== uid);
      if (avversarioUid) {
        await damaConcludiPartita(trovato.partita, avversarioUid, `${trovato.partita.giocatori[uid].nome} ha abbandonato la partita.`, false);
      } else {
        await damaRimuoviPartita(trovato.stanza, trovato.partita.id);
      }
    }
    return true;
  }

  if (tipo === "chat") {
    const stanza = contesto.stanza;
    const testo = pulisciTesto(dati.testo, 300);
    if (!stanza || !testo) return true;

    try {
      await registraLogChat({
        uid,
        nome: contesto.nickname || "Giocatore",
        testo,
        ambito: "lobby",
        stanza: `DAMA/${stanza}`
      });
    } catch (errore) {
      console.error("Dama: errore log chat Lobby:", errore.message);
    }

    for (const [sid, presenza] of Object.entries(damaStanze[stanza].giocatoriOnline || {})) {
      if (!presenza?.uid) continue;
      if (presenza.uid !== uid && await sonoBloccatiTraLoro(uid, presenza.uid)) continue;
      damaInviaSocket(socketsPerId[sid], {
        tipo: "chat",
        uid,
        nome: contesto.nickname || "Giocatore",
        testo
      });
    }
    return true;
  }

  if (tipo === "dama_entra") {
    const trovato = damaTrovaPartita(dati.partitaId);
    if (!trovato) {
      damaInviaSocket(socket, { tipo: "dama_errore", errore: "Partita di Dama non trovata." });
      return true;
    }
    const { partita, stanza } = trovato;
    const giocatore = partita.giocatori?.[uid];
    if (!giocatore) {
      damaInviaSocket(socket, { tipo: "dama_errore", errore: "Non fai parte di questa partita." });
      return true;
    }

    const utente = await damaCaricaUtentePerGioco(uid, giocatore.nome);
    if (!utente || utente.stato === "bannato" || (utente.stato === "sospeso" && Number(utente.sospesoFino) > Date.now())) {
      damaInviaSocket(socket, { tipo: "sessioneScaduta" });
      return true;
    }

    giocatore.socket = socket;
    giocatore.nome = utente.nickname || giocatore.nome;
    giocatore.avatar = utente.avatar || null;
    giocatore.elo = utente.eloDama;
    giocatore.tipoDispositivo = normalizzaTipoDispositivoMedia(tipoDispositivo);

    contesto.uid = uid;
    contesto.nickname = giocatore.nome;
    contesto.avatar = giocatore.avatar;
    contesto.stanza = stanza;
    contesto.partitaId = partita.id;
    contesto.schermataPartita = true;

    completaRientroLobby(damaStanze[stanza], uid);
    damaStanze[stanza].giocatoriOnline[socketId] = {
      uid,
      nickname: giocatore.nome,
      avatar: giocatore.avatar,
      tipoDispositivo,
      schermataPartita: true,
      partitaIdAttiva: partita.id
    };

    damaInviaSocket(socket, {
      tipo: "dama_identita",
      uid,
      colore: giocatore.colore
    });
    damaInviaSocket(socket, {
      tipo: "dama_stato",
      uid,
      colore: giocatore.colore,
      partita: damaSerializzaPartitaClient(partita)
    });
    if (partita.mediaAttiva === true) {
      damaInviaSocket(socket, { tipo: "configMedia", configurazioneIce: configurazioneIcePerClient() });
      inviaStatoMedia(partita);
    }
    damaInviaConteggioStanze();
    return true;
  }

  if (tipo === "dama_richiedi_mosse") {
    const trovato = damaTrovaPartita(dati.partitaId);
    if (!trovato || !trovato.partita.giocatori?.[uid]) return true;
    const r = Number(dati.da?.r), c = Number(dati.da?.c);
    if (!Number.isInteger(r) || !Number.isInteger(c)) return true;
    const mosse = damaMosseLegaliDa(trovato.partita, uid, r, c);
    damaInviaSocket(socket, { tipo: "dama_mosse_legali", mosse });
    return true;
  }

  if (tipo === "dama_mossa") {
    const trovato = damaTrovaPartita(dati.partitaId);
    if (!trovato || !trovato.partita.giocatori?.[uid]) return true;
    const risultato = await damaEseguiMossa(trovato.partita, uid, dati.da, dati.a);
    if (!risultato.ok) {
      damaInviaSocket(socket, { tipo: "dama_errore", errore: risultato.errore || "Mossa non valida." });
    }
    return true;
  }

  if (tipo === "dama_chat") {
    const trovato = damaTrovaPartita(dati.partitaId);
    if (!trovato || !trovato.partita.giocatori?.[uid]) return true;
    const testo = pulisciTesto(dati.messaggio, 250);
    if (!testo) return true;

    const mittente = trovato.partita.giocatori[uid];
    try {
      await registraLogChat({
        uid,
        nome: mittente.nome,
        testo,
        ambito: "partita",
        stanza: `DAMA/${trovato.stanza}`,
        partitaId: trovato.partita.id
      });
    } catch (errore) {
      console.error("Dama: errore log chat Partita:", errore.message);
    }

    for (const [destUid, giocatore] of Object.entries(trovato.partita.giocatori)) {
      if (destUid !== uid && await sonoBloccatiTraLoro(uid, destUid)) continue;
      damaInviaSocket(giocatore.socket, {
        tipo: "dama_chat",
        uid,
        nickname: mittente.nome,
        messaggio: testo
      });
    }
    return true;
  }

  if (tipo === "dama_abbandona") {
    const trovato = damaTrovaPartita(dati.partitaId);
    if (!trovato || !trovato.partita.giocatori?.[uid]) return true;
    const avversarioUid = Object.keys(trovato.partita.giocatori).find(x => x !== uid);
    if (trovato.partita.fase === "in_corso" && avversarioUid) {
      await damaConcludiPartita(
        trovato.partita,
        avversarioUid,
        `${trovato.partita.giocatori[uid].nome} ha abbandonato la partita.`,
        false
      );
    } else {
      await damaRimuoviDaPartitaInAttesa(trovato.partita, trovato.stanza, uid);
    }
    return true;
  }

  if (tipo === "mediaPronto") {
    if (!uid || typeof dati.attivo !== "boolean") return true;
    const trovato = damaTrovaPartita(dati.partitaId);
    if (!trovato) return true;
    const { partita } = trovato;
    const giocatore = partita.giocatori?.[uid];
    if (partita.mediaAttiva !== true || !giocatore || giocatore.socket !== socket) return true;
    if (!(partita.partecipantiMediaPronti instanceof Set)) partita.partecipantiMediaPronti = new Set();
    if (!(partita.partecipantiMediaInfo instanceof Map)) partita.partecipantiMediaInfo = new Map();

    if (dati.attivo === false) {
      partita.partecipantiMediaPronti.delete(uid);
      partita.partecipantiMediaInfo.delete(uid);
    } else {
      const tipoDispositivoMedia = normalizzaTipoDispositivoMedia(
        dati.tipoDispositivo || giocatore.tipoDispositivo || tipoDispositivo
      );
      giocatore.tipoDispositivo = tipoDispositivoMedia;
      partita.partecipantiMediaPronti.add(uid);
      partita.partecipantiMediaInfo.set(uid, {
        tipoDispositivo: tipoDispositivoMedia,
        videoDisponibile: dati.videoDisponibile !== false && tipoDispositivoMedia !== "cellulare"
      });
    }
    inviaStatoMedia(partita);
    return true;
  }

  if (tipo === "webrtc-offer" || tipo === "webrtc-answer" || tipo === "webrtc-ice-candidate") {
    if (!uid) return true;
    const trovato = damaTrovaPartita(dati.partitaId);
    if (!trovato) return true;
    const { partita } = trovato;
    if (partita.mediaAttiva !== true) return true;
    const mittente = partita.giocatori?.[uid];
    const destinatarioUid = String(dati.destinatarioUid || "");
    if (!mittente || mittente.socket !== socket || !destinatarioUid || destinatarioUid === uid) return true;
    const destinatario = partita.giocatori?.[destinatarioUid];
    if (!destinatario?.socket || destinatario.socket.readyState !== WebSocket.OPEN) return true;
    if (!(partita.partecipantiMediaPronti instanceof Set) || !partita.partecipantiMediaPronti.has(uid) || !partita.partecipantiMediaPronti.has(destinatarioUid)) return true;

    if (dati.tipo === "webrtc-offer" || dati.tipo === "webrtc-answer") {
      const sdpTesto = dati.sdp && typeof dati.sdp.sdp === "string" ? dati.sdp.sdp : "";
      if (!sdpTesto || sdpTesto.length > 128 * 1024) return true;
    }
    if (dati.tipo === "webrtc-ice-candidate") {
      let candidateSerializzato = "";
      try { candidateSerializzato = JSON.stringify(dati.candidate || null); } catch (e) { return true; }
      if (!candidateSerializzato || candidateSerializzato.length > 16 * 1024) return true;
    }

    damaInviaSocket(destinatario.socket, {
      tipo: dati.tipo,
      mittenteUid: uid,
      sdp: dati.sdp || null,
      candidate: dati.candidate || null
    });
    return true;
  }

  if (tipo === "dama_rivincita") {
    const trovato = damaTrovaPartita(dati.partitaId);
    if (!trovato) return true;
    const avversarioUid = Object.keys(trovato.partita.giocatori || {}).find(x => x !== uid);
    if (avversarioUid) {
      damaInviaSocket(trovato.partita.giocatori[avversarioUid]?.socket, {
        tipo: "dama_rivincita",
        daUid: uid,
        messaggio: `${trovato.partita.giocatori[uid]?.nome || "L'avversario"} chiede una rivincita.`
      });
    }
    return true;
  }

  damaInviaSocket(socket, {
    tipo: "dama_errore",
    errore: "Comando Dama non riconosciuto."
  });
  return true;
}

async function damaChiudiSocket(socketId, socket) {
  const contesto = damaContestiSocket.get(socketId);
  if (!contesto) return false;
  damaContestiSocket.delete(socketId);

  const stanza = contesto.stanza;
  if (stanza && damaStanze[stanza]) {
    delete damaStanze[stanza].giocatoriOnline[socketId];
    damaInviaConteggioStanze();

    for (const partita of Object.values(damaStanze[stanza].partite || {})) {
      const giocatore = partita.giocatori?.[contesto.uid];
      if (!giocatore || (giocatore.socket && giocatore.socket !== socket)) continue;

      rimuoviPartecipanteMedia(partita, contesto.uid);
      if (partita.fase === "attesa_giocatori") {
        await damaRimuoviDaPartitaInAttesa(partita, stanza, contesto.uid);
      } else {
        giocatore.socket = null;
      }
    }

    damaInviaListaPartite(stanza);
  }
  return true;
}


// Classifica e player-card specifiche della Dama: riusano gli stessi account,
// ma leggono esclusivamente le statistiche /utenti/{uid}/giochi/dama.
app.get("/api/giochi/dama/top-giocatori", async (req, res) => {
  try {
    if (!db) return res.status(503).json({ errore: "Database non disponibile." });
    const snap = await db.ref("utenti").once("value");
    const utenti = snap.val() || {};
    const giocatori = Object.entries(utenti)
      .map(([uid, utente]) => {
        const stats = utente?.giochi?.[DAMA_ID_GIOCO] || {};
        return {
          uid,
          nickname: utente?.nickname || "Giocatore",
          elo: Number.isFinite(Number(stats.elo)) ? Math.round(Number(stats.elo)) : DAMA_ELO_INIZIALE,
          vinte: Math.max(0, Number(stats.partiteVinte) || 0),
          giocate: Math.max(0, Number(stats.partiteGiocate) || 0)
        };
      })
      .filter(g => g.giocate > 0)
      .sort((a, b) => b.elo - a.elo || b.vinte - a.vinte || a.nickname.localeCompare(b.nickname, "it"))
      .slice(0, 100);

    return res.json({ gioco: DAMA_ID_GIOCO, giocatori });
  } catch (errore) {
    console.error("Dama: errore classifica:", errore.message);
    return res.status(500).json({ errore: "Impossibile caricare la classifica della Dama." });
  }
});

app.get("/api/giochi/dama/profilo-pubblico/:nickname", richiediAuth, async (req, res) => {
  try {
    if (!db) return res.status(503).json({ errore: "Database non disponibile." });
    const utente = await trovaUtentePerNickname(pulisciTesto(req.params.nickname, 20).toLowerCase());
    if (!utente) return res.status(404).json({ errore: "Utente non trovato." });

    const stats = await damaLeggiStatisticheUtente(utente.uid);
    const statoBlocco = await statoBloccoTra(req.utente.uid, utente.uid);
    const statoAmiciziaCorrente = statoBlocco === "nessuno"
      ? await statoAmicizia(req.utente.uid, utente.uid)
      : "nessuno";

    return res.json({
      uid: utente.uid,
      nickname: utente.nickname,
      avatar: utente.avatar || null,
      creatoIl: utente.creatoIl || null,
      ultimoAccesso: utente.ultimoAccesso || null,
      partiteVinte: stats.partiteVinte,
      partiteGiocate: stats.partiteGiocate,
      winRate: stats.partiteGiocate > 0
        ? Math.round((stats.partiteVinte / stats.partiteGiocate) * 100)
        : 0,
      elo: stats.elo,
      streakVittorieMassima: 0,
      vittoriaPiuVeloceSecondi: null,
      badge: [],
      gioco: DAMA_ID_GIOCO,
      statoAmicizia: statoAmiciziaCorrente,
      statoBlocco
    });
  } catch (errore) {
    console.error("Dama: errore profilo pubblico:", errore.message);
    return res.status(500).json({ errore: "Impossibile caricare il profilo Dama." });
  }
});

// Endpoint di sola lettura per la Dama. Usa lo stesso account/token già esistente.
// La struttura /utenti/{uid}/giochi/{gioco} è pronta anche per i giochi futuri,
// senza duplicare registrazione, Google OAuth o password.
app.get("/api/giochi/dama/me", richiediAuth, async (req, res) => {
  try {
    if (!db) return res.status(503).json({ errore: "Database non disponibile." });
    const [utenteSnap, stats] = await Promise.all([
      db.ref(`utenti/${req.utente.uid}`).once("value"),
      damaLeggiStatisticheUtente(req.utente.uid)
    ]);
    const utente = utenteSnap.val();
    if (!utente) return res.status(404).json({ errore: "Account non trovato." });
    return res.json({
      uid: req.utente.uid,
      nickname: utente.nickname || req.utente.nickname || "Utente",
      avatar: creaUrlAvatarRealtime(
        req.utente.uid,
        Boolean(utente.avatarPresente || utente.avatar),
        Number(utente.avatarAggiornatoIl) || 1
      ),
      gioco: DAMA_ID_GIOCO,
      ...stats
    });
  } catch (errore) {
    console.error("Dama: errore lettura statistiche account:", errore.message);
    return res.status(500).json({ errore: "Impossibile leggere le statistiche della Dama." });
  }
});




// Stanze, partite e classifiche per i giochi a due. Ogni istanza conserva i propri dati.
function creaModuloGiocoDaTavolo(deps, { gioco, nomeGioco, coloreIniziale, tempoMinimo, tempoPredefinito, regoleScacchi, regoleScopa }) {
  const {
    WebSocket,
    socketsPerId,
    app,
    richiediAuth,
    pulisciTesto,
    trovaUtentePerNickname,
    caricaUtenteRealtimeLeggero,
    registraLogChat,
    sonoBloccatiTraLoro,
    partitaContieneUtenteBloccato,
    statoBloccoTra,
    statoAmicizia,
    calcolaNuovoElo,
    creaUrlAvatarRealtime
  } = deps;

  const getDb = () => deps.getDb();

  const ELO_INIZIALE = 1500;
  const NOMI_STANZE = ["BAR", "PUB", "DISCOPUB", "SERATE"];
  const TEMPO_MASSIMO_SECONDI = 300;

  const stanzeGioco = Object.fromEntries(
    NOMI_STANZE.map(nome => [nome, { giocatoriOnline: {}, partite: {} }])
  );
  const contestiSocket = new Map();
  const mediaTavolo = require("./media-tavolo")(inviaSocket, configurazioneIcePerClient);

  /* =======================================================================
     UTILITÀ SOCKET / CONTESTO
     ======================================================================= */

  function messaggioAppartieneAlGioco(giocoRichiestoSocket, dati) {
    if (giocoRichiestoSocket) return giocoRichiestoSocket === gioco;
    const tipo = typeof dati?.tipo === "string" ? dati.tipo : "";
    return String(dati?.gioco || "").toLowerCase() === gioco || tipo.startsWith(`${gioco}_`);
  }

  function contesto(socketId, socket, tipoDispositivo, uid = null) {
    let c = contestiSocket.get(socketId);
    if (!c) {
      c = {
        socketId,
        socket,
        uid: uid || null,
        nickname: null,
        avatar: null,
        stanza: null,
        partitaId: null,
        tipoDispositivo: tipoDispositivo || "computer",
        schermataPartita: false
      };
      contestiSocket.set(socketId, c);
    } else {
      c.socket = socket;
      if (uid) c.uid = uid;
      if (tipoDispositivo) c.tipoDispositivo = tipoDispositivo;
    }
    return c;
  }

  function inviaSocket(socket, dati) {
    if (!socket || socket.readyState !== WebSocket.OPEN) return false;
    socket.send(JSON.stringify({ gioco, ...dati }));
    return true;
  }

  function inviaAllaStanza(stanza, dati) {
    const s = stanzeGioco[stanza];
    if (!s) return;
    for (const socketId of Object.keys(s.giocatoriOnline || {})) {
      inviaSocket(socketsPerId[socketId], dati);
    }
  }

  /* =======================================================================
     REGOLE OTHELLO
     ======================================================================= */

  const DIREZIONI = [
    [-1, -1], [-1, 0], [-1, 1],
    [0, -1],           [0, 1],
    [1, -1],  [1, 0],  [1, 1]
  ];

  function creaTavolaIniziale() {
    const t = Array.from({ length: 8 }, () => Array(8).fill(null));
    t[3][3] = "bianco";
    t[3][4] = "nero";
    t[4][3] = "nero";
    t[4][4] = "bianco";
    return t;
  }

  function dentro(r, c) {
    return Number.isInteger(r) && Number.isInteger(c) && r >= 0 && r < 8 && c >= 0 && c < 8;
  }

  function coloreAvversario(colore) {
    return colore === "nero" ? "bianco" : "nero";
  }

  // Restituisce le celle che verrebbero girate giocando (r,c). Vuoto = mossa illegale.
  function catturePerCella(tavola, r, c, colore) {
    if (!dentro(r, c) || !colore || tavola[r][c]) return [];
    const avversario = coloreAvversario(colore);
    let totali = [];
    for (const [dr, dc] of DIREZIONI) {
      let rr = r + dr, cc = c + dc;
      const linea = [];
      while (dentro(rr, cc) && tavola[rr][cc] === avversario) {
        linea.push({ r: rr, c: cc });
        rr += dr; cc += dc;
      }
      if (linea.length && dentro(rr, cc) && tavola[rr][cc] === colore) {
        totali = totali.concat(linea);
      }
    }
    return totali;
  }

  function mosseLegaliPer(tavola, colore) {
    const mosse = [];
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const catture = catturePerCella(tavola, r, c, colore);
        if (catture.length) mosse.push({ r, c, catture });
      }
    }
    return mosse;
  }

  function contaDischi(tavola) {
    let nero = 0, bianco = 0;
    for (const riga of tavola || []) {
      for (const cella of riga || []) {
        if (cella === "nero") nero++;
        else if (cella === "bianco") bianco++;
      }
    }
    return { nero, bianco };
  }

  function uidPerColore(partita, colore) {
    return Object.keys(partita.giocatori || {}).find(uid => partita.giocatori[uid]?.colore === colore) || null;
  }

  function durataTurnoMs(partita) {
    const secondi = Math.max(
      tempoMinimo,
      Math.min(TEMPO_MASSIMO_SECONDI, parseInt(partita?.tempo, 10) || tempoPredefinito)
    );
    return secondi * 1000;
  }

  /* =======================================================================
     SERIALIZZAZIONE / PERSISTENZA
     ======================================================================= */

  function serializzaGiocatori(partita) {
    const risultato = {};
    for (const [uid, g] of Object.entries(partita.giocatori || {})) {
      risultato[uid] = {
        uid,
        nome: g.nome || "Giocatore",
        nickname: g.nome || "Giocatore",
        avatar: g.avatar || null,
        colore: g.colore || null,
        elo: Number.isFinite(Number(g.elo)) ? Math.round(Number(g.elo)) : ELO_INIZIALE
      };
    }
    return risultato;
  }

  function serializzaPartitaClient(partita, uid = null) {
    return {
      id: partita.id,
      stanza: partita.stanza,
      fase: partita.fase,
      iniziata: partita.iniziata === true,
      turno: regoleScopa ? partita.turno : partita.turno || coloreIniziale,
      ...(regoleScopa
        ? { ...regoleScopa.vista(partita, uid), chatAttiva: partita.chatAttiva !== false }
        : { tavola: partita.tavola || (regoleScacchi ? regoleScacchi.tavola(regoleScacchi.creaMotore()) : creaTavolaIniziale()) }),
      ...(regoleScacchi ? {
        ...regoleScacchi.serializza(partita.motoreScacchi, partita.fase === "in_corso"),
        notazione: partita.notazione || [],
        chatAttiva: partita.chatAttiva !== false
      } : {}),
      giocatori: serializzaGiocatori(partita),
      numeroMossa: Number(partita.numeroMossa || 0),
      ultimoMovimento: partita.ultimoMovimento || null,
      scadenzaTurno: partita.scadenzaTurno || null,
      durataTurnoMs: durataTurnoMs(partita),
      classificata: partita.classificata !== false,
      vincitoreUid: partita.vincitoreUid || null,
      motivoFine: partita.motivoFine || null
    };
  }

  function preparaPartitaFirebase(partita) {
    const giocatori = {};
    for (const [uid, g] of Object.entries(partita.giocatori || {})) {
      giocatori[uid] = {
        nome: g.nome || "Giocatore",
        avatar: g.avatar || null,
        colore: g.colore || null,
        elo: Number.isFinite(Number(g.elo)) ? Math.round(Number(g.elo)) : ELO_INIZIALE
      };
    }
    return {
      id: partita.id,
      gioco,
      stanza: partita.stanza,
      creatore: partita.creatore,
      creatoDa: partita.creatoDa,
      tempo: partita.tempo,
      modalita: partita.modalita,
      classificata: partita.classificata !== false,
      maxGiocatori: 2,
      chatAttiva: partita.chatAttiva !== false,
      mediaAttiva: partita.mediaAttiva === true,
      fase: partita.fase,
      iniziata: partita.iniziata === true,
      iniziataIl: partita.iniziataIl || null,
      giocatori,
      ordineGiocatori: partita.ordineGiocatori || [],
      turno: partita.turno || coloreIniziale,
      tavola: partita.tavola || null,
      ...(regoleScacchi ? { notazione: partita.notazione || [] } : {}),
      ...(regoleScopa ? regoleScopa.salva(partita) : {}),
      numeroMossa: Number(partita.numeroMossa || 0),
      ultimoMovimento: partita.ultimoMovimento || null,
      tempoInizioTurno: partita.tempoInizioTurno || null,
      scadenzaTurno: partita.scadenzaTurno || null,
      aggiornataIl: Date.now()
    };
  }

  async function salvaPartita(partita) {
    const db = getDb();
    if (!db || !partita) return;
    await db.ref(`giochi/${gioco}/partite/${partita.id}`).set(preparaPartitaFirebase(partita));
  }

  function fermaTimer(partita) {
    if (!partita) return;
    if (partita.timerTurno) clearTimeout(partita.timerTurno);
    partita.timerTurno = null;
  }

  async function rimuoviPartita(stanza, partitaId) {
    const partita = stanzeGioco[stanza]?.partite?.[partitaId];
    if (partita) fermaTimer(partita);
    spettatori.termina(partita);
    if (stanzeGioco[stanza]) delete stanzeGioco[stanza].partite[partitaId];

    const db = getDb();
    if (db) {
      try {
        await db.ref(`giochi/${gioco}/partite/${partitaId}`).remove();
      } catch (errore) {
        console.error(`${nomeGioco}: errore rimozione partita da Firebase:`, errore.message);
      }
    }
    inviaListaPartite(stanza);
    inviaConteggioStanze();
  }

  function trovaPartita(partitaId) {
    if (!partitaId) return null;
    for (const stanza of NOMI_STANZE) {
      const partita = stanzeGioco[stanza]?.partite?.[partitaId];
      if (partita) return { partita, stanza };
    }
    return null;
  }

  function trovaPartitaPerUid(uid) {
    if (!uid) return null;
    for (const stanza of NOMI_STANZE) {
      for (const partita of Object.values(stanzeGioco[stanza].partite || {})) {
        if (partita?.giocatori?.[uid]) {
          return { partitaId: partita.id, stanza, gioco };
        }
      }
    }
    return null;
  }

  /* =======================================================================
     LOBBY: CONTEGGI E LISTE
     ======================================================================= */

  function inviaConteggioStanze() {
    const conteggi = {};
    const giocatori = {};

    for (const nome of NOMI_STANZE) {
      giocatori[nome] = presenzeUnicheStanza(stanzeGioco[nome]);
      conteggi[nome] = giocatori[nome].length;
    }

    for (const c of contestiSocket.values()) {
      inviaSocket(c.socket, { tipo: "conteggioStanze", stanze: conteggi, giocatori });
    }
  }

  function inviaListaPartite(stanza) {
    const stanzaGioco = stanzeGioco[stanza];
    if (!stanzaGioco) return;
    spettatori.inviaLista(Object.values(stanzaGioco.partite), stanzaGioco.giocatoriOnline, p => ({
      id: p.id,
      creatore: p.creatore,
      creatoDa: p.creatoDa,
      tempo: p.tempo,
      ...(regoleScopa ? regoleScopa.opzioni(p) : {}),
      modalita: p.modalita,
      classificata: p.classificata !== false,
      maxGiocatori: 2,
      numGiocatoriAttuali: Object.keys(p.giocatori || {}).length,
      chatAttiva: p.chatAttiva !== false,
      mediaAttiva: p.mediaAttiva === true,
      iniziata: p.iniziata === true,
      giocatori: Object.entries(p.giocatori || {}).map(([uid, g]) => ({
        uid,
        nome: g.nome,
        avatar: g.avatar || null
      }))
    }), (socketId, dati) => inviaSocket(socketsPerId[socketId], dati), () => inviaListaPartite(stanza));
  }

  /* =======================================================================
     STATISTICHE / ELO
     ======================================================================= */

  async function leggiStatisticheUtente(uid) {
    const db = getDb();
    if (!db || !uid) {
      return { elo: ELO_INIZIALE, partiteGiocate: 0, partiteVinte: 0, pareggi: 0 };
    }
    const snap = await db.ref(`utenti/${uid}/giochi/${gioco}`).once("value");
    const dati = snap.val() || {};
    return {
      elo: Number.isFinite(Number(dati.elo)) ? Math.round(Number(dati.elo)) : ELO_INIZIALE,
      partiteGiocate: Math.max(0, Number(dati.partiteGiocate) || 0),
      partiteVinte: Math.max(0, Number(dati.partiteVinte) || 0),
      pareggi: Math.max(0, Number(dati.pareggi) || 0)
    };
  }

  async function aggiornaStatisticheFinali(partita, vincitoreUid = null, pareggio = false) {
    const db = getDb();
    if (!db || !partita) return {};
    const uids = Object.keys(partita.giocatori || {});
    if (uids.length !== 2) return {};

    const [statsA, statsB] = await Promise.all([
      leggiStatisticheUtente(uids[0]),
      leggiStatisticheUtente(uids[1])
    ]);
    const prima = { [uids[0]]: statsA.elo, [uids[1]]: statsB.elo };
    const risultatiElo = {};
    const aggiornamenti = {};

    for (const uid of uids) {
      const avversario = uids.find(x => x !== uid);
      const risultato = pareggio ? 0.5 : (uid === vincitoreUid ? 1 : 0);
      const eloDopo = partita.classificata === false
        ? prima[uid]
        : calcolaNuovoElo(prima[uid], [prima[avversario]], risultato);

      const stats = uid === uids[0] ? statsA : statsB;
      const base = `utenti/${uid}/giochi/${gioco}`;
      aggiornamenti[`${base}/elo`] = eloDopo;
      aggiornamenti[`${base}/partiteGiocate`] = stats.partiteGiocate + 1;
      aggiornamenti[`${base}/partiteVinte`] = stats.partiteVinte + (!pareggio && uid === vincitoreUid ? 1 : 0);
      aggiornamenti[`${base}/pareggi`] = stats.pareggi + (pareggio ? 1 : 0);
      aggiornamenti[`${base}/ultimaPartitaIl`] = Date.now();

      risultatiElo[uid] = {
        nome: partita.giocatori[uid]?.nome || "Giocatore",
        eloPrima: prima[uid],
        eloDopo,
        variazione: eloDopo - prima[uid]
      };
      if (partita.giocatori[uid]) partita.giocatori[uid].elo = eloDopo;
    }

    const storicoRef = db.ref(`giochi/${gioco}/storicoPartite`).push();
    const conteggio = regoleScacchi || regoleScopa ? null : contaDischi(partita.tavola);
    aggiornamenti[`giochi/${gioco}/storicoPartite/${storicoRef.key}`] = {
      id: storicoRef.key,
      data: Date.now(),
      partitaId: partita.id,
      stanza: partita.stanza,
      classificata: partita.classificata !== false,
      vincitoreUid: pareggio ? null : vincitoreUid,
      pareggio: pareggio === true,
      ...(regoleScacchi
        ? { notazione: partita.notazione || [], motivoFine: partita.motivoFine }
        : regoleScopa
          ? {
            punti: Object.fromEntries(uids.map(uid => [
              uid, partita.motoreScopa.scores[partita.giocatori[uid].colore === "bianco" ? 0 : 1]
            ])),
            numeroSmazzate: partita.motoreScopa.round,
            motivoFine: partita.motivoFine
          }
          : { dischiNero: conteggio.nero, dischiBianco: conteggio.bianco }),
      partecipanti: uids.map(uid => ({ uid, nome: partita.giocatori[uid]?.nome || "Giocatore" })),
      risultatiElo
    };

    await db.ref().update(aggiornamenti);
    return risultatiElo;
  }

  /* =======================================================================
     FLUSSO DI GIOCO
     ======================================================================= */

  async function inviaStatoPartita(partita) {
    const stato = serializzaPartitaClient(partita);
    spettatori.pubblica(partita, { tipo: `${gioco}_stato`, partita: stato });
    for (const [uid, g] of Object.entries(partita.giocatori || {})) {
      inviaSocket(g.socket, { tipo: `${gioco}_stato`, partita: regoleScopa ? serializzaPartitaClient(partita, uid) : stato });
    }
  }

  async function concludiPartita(partita, vincitoreUid, motivo, pareggio = false) {
    if (!partita || partita.fase === "terminata") return;
    fermaTimer(partita);

    partita.fase = "terminata";
    mediaTavolo.chiudi(partita);
    partita.vincitoreUid = pareggio ? null : vincitoreUid;
    partita.motivoFine = motivo || null;
    partita.scadenzaTurno = null;
    partita.tempoInizioTurno = null;

    let risultatiElo = {};
    try {
      risultatiElo = await aggiornaStatisticheFinali(partita, vincitoreUid, pareggio);
    } catch (errore) {
      console.error(`${nomeGioco}: errore aggiornamento ELO:`, errore.message);
    }

    const stato = serializzaPartitaClient(partita);
    spettatori.pubblica(partita, { tipo: `${gioco}_fine`, partita: stato, vincitoreUid, motivo, pareggio });
    for (const [uid, g] of Object.entries(partita.giocatori || {})) {
      inviaSocket(g.socket, {
        tipo: `${gioco}_fine`,
        partita: regoleScopa ? serializzaPartitaClient(partita, uid) : stato,
        vincitoreUid: pareggio ? null : vincitoreUid,
        motivo: motivo || null,
        pareggio: pareggio === true,
        risultatiElo
      });
    }

    await rimuoviPartita(partita.stanza, partita.id);
  }

  async function riprendiScopa(partita) {
    if (partita.fase === "in_corso" && regoleScopa.riprendi(partita)) {
      await continuaDalProssimoTurno(partita);
    }
  }

  function avviaTimer(partita, conservaScadenza = false) {
    if (!partita || partita.fase !== "in_corso") return;
    fermaTimer(partita);

    if (regoleScopa && partita.motoreScopa?.phase === "roundOver") {
      partita.tempoInizioTurno = partita.scadenzaTurno = null;
      const attesa = Math.max(0, partita.motoreScopa.ripresaScopa - Date.now());
      partita.timerTurno = setTimeout(() => riprendiScopa(partita), attesa);
      partita.timerTurno.unref?.();
      return;
    }

    const durata = durataTurnoMs(partita);
    const adesso = Date.now();
    if (!conservaScadenza || !Number.isFinite(Number(partita.scadenzaTurno))) {
      partita.tempoInizioTurno = adesso;
      partita.scadenzaTurno = adesso + durata;
    }

    const attesa = Math.max(0, Number(partita.scadenzaTurno) - Date.now());
    partita.timerTurno = setTimeout(async () => {
      if (!partita || partita.fase !== "in_corso") return;
      const uidScaduto = uidPerColore(partita, partita.turno);
      const uidVincitore = uidPerColore(partita, coloreAvversario(partita.turno));
      if (!uidScaduto || !uidVincitore) return;
      await concludiPartita(partita, uidVincitore, "Tempo esaurito.", false);
    }, attesa + 50);

    if (typeof partita.timerTurno.unref === "function") partita.timerTurno.unref();
  }

  // Negli scacchi il turno alterna sempre. In Othello può saltare un turno.
  async function finalizzaMossa(partita) {
    const moventeColore = partita.turno;
    const prossimoColore = coloreAvversario(moventeColore);
    partita.numeroMossa = Number(partita.numeroMossa || 0) + 1;

    if (regoleScacchi) {
      partita.turno = prossimoColore;
      const esito = regoleScacchi.esito(partita.motoreScacchi);
      if (esito) {
        const vincitore = esito.vincitore ? uidPerColore(partita, esito.vincitore) : null;
        await concludiPartita(partita, vincitore, esito.motivo, !esito.vincitore);
        return;
      }
    } else if (mosseLegaliPer(partita.tavola, prossimoColore).length > 0) {
      partita.turno = prossimoColore;
    } else if (mosseLegaliPer(partita.tavola, moventeColore).length === 0) {
      const conteggio = contaDischi(partita.tavola);
      let vincitoreUid = null;
      let pareggio = false;
      if (conteggio.nero > conteggio.bianco) vincitoreUid = uidPerColore(partita, "nero");
      else if (conteggio.bianco > conteggio.nero) vincitoreUid = uidPerColore(partita, "bianco");
      else pareggio = true;
      await concludiPartita(
        partita,
        vincitoreUid,
        `Partita conclusa: Nero ${conteggio.nero} - Bianco ${conteggio.bianco}.`,
        pareggio
      );
      return;
    }
    // altrimenti l'avversario passa: partita.turno resta invariato
    await continuaDalProssimoTurno(partita);
  }

  async function continuaDalProssimoTurno(partita) {
    avviaTimer(partita, false);
    try { await salvaPartita(partita); }
    catch (errore) { console.error(`${nomeGioco}: errore salvataggio mossa:`, errore.message); }
    await inviaStatoPartita(partita);
  }

  async function eseguiMossa(partita, uid, dati) {
    if (!partita || partita.fase !== "in_corso") return { ok: false, errore: "Partita non disponibile." };
    const giocatore = partita.giocatori?.[uid];
    if (!giocatore || giocatore.colore !== partita.turno) return { ok: false, errore: "Non è il tuo turno." };

    if ((regoleScacchi || regoleScopa) && partita.scadenzaTurno && Date.now() >= partita.scadenzaTurno) {
      await concludiPartita(partita, uidPerColore(partita, coloreAvversario(partita.turno)), "Tempo esaurito.", false);
      return { ok: true };
    }

    if (regoleScopa) {
      const risultato = regoleScopa.gioca(partita, uid, dati);
      if (!risultato.ok) return risultato;
      if (risultato.vincitore) {
        await concludiPartita(partita, uidPerColore(partita, risultato.vincitore), "Traguardo di punti raggiunto.");
      } else {
        await continuaDalProssimoTurno(partita);
      }
      return risultato;
    }

    if (regoleScacchi) {
      const movimento = regoleScacchi.eseguiMossa(partita.motoreScacchi, dati, uid);
      if (!movimento) return { ok: false, errore: "Mossa non consentita." };
      partita.tavola = regoleScacchi.tavola(partita.motoreScacchi);
      partita.notazione.push(movimento.san);
      partita.ultimoMovimento = movimento;
      await finalizzaMossa(partita);
      return { ok: true };
    }

    const r = Number(dati.a?.r), c = Number(dati.a?.c);
    if (!Number.isInteger(r) || !Number.isInteger(c) || !dentro(r, c)) {
      return { ok: false, errore: "Mossa non valida." };
    }

    const catture = catturePerCella(partita.tavola, r, c, giocatore.colore);
    if (!catture.length) {
      return { ok: false, errore: "Mossa non consentita: in quella casella non catturi nessun disco." };
    }

    partita.tavola[r][c] = giocatore.colore;
    for (const cella of catture) partita.tavola[cella.r][cella.c] = giocatore.colore;
    partita.ultimoMovimento = { a: { r, c }, uid, data: Date.now() };

    await finalizzaMossa(partita);
    return { ok: true };
  }

  async function avviaPartita(partita) {
    if (!partita || partita.iniziata === true) return;
    const uids = Object.keys(partita.giocatori || {});
    if (uids.length !== 2) return;

    const uidNero = Math.random() < 0.5 ? uids[0] : uids[1];
    const uidBianco = uids.find(uid => uid !== uidNero);

    partita.giocatori[uidNero].colore = "nero";
    partita.giocatori[uidBianco].colore = "bianco";
    partita.turno = coloreIniziale;
    if (regoleScopa) {
      regoleScopa.avvia(partita);
    } else if (regoleScacchi) {
      partita.motoreScacchi = regoleScacchi.creaMotore();
      partita.notazione = [];
      partita.tavola = regoleScacchi.tavola(partita.motoreScacchi);
    } else {
      partita.tavola = creaTavolaIniziale();
    }
    partita.fase = "in_corso";
    partita.iniziata = true;
    partita.iniziataIl = Date.now();
    partita.numeroMossa = 0;
    partita.ultimoMovimento = null;
    avviaTimer(partita, false);

    try { await salvaPartita(partita); }
    catch (errore) { console.error(`${nomeGioco}: errore salvataggio avvio partita:`, errore.message); }

    for (const g of Object.values(partita.giocatori)) {
      inviaSocket(g.socket, { tipo: "partitaAvviata", partitaId: partita.id, mediaAttiva: partita.mediaAttiva === true });
    }
    inviaListaPartite(partita.stanza);
    inviaConteggioStanze();
  }

  async function rimuoviDaPartitaInAttesa(partita, stanza, uid) {
    if (!partita || partita.fase !== "attesa_giocatori" || !partita.giocatori?.[uid]) return false;
    delete partita.giocatori[uid];
    partita.ordineGiocatori = (partita.ordineGiocatori || []).filter(x => x !== uid);

    const restanti = Object.keys(partita.giocatori);
    if (restanti.length === 0) {
      await rimuoviPartita(stanza, partita.id);
      return true;
    }
    if (partita.creatoDa === uid) {
      partita.creatoDa = restanti[0];
      partita.creatore = partita.giocatori[restanti[0]].nome;
    }
    try { await salvaPartita(partita); } catch (_) {}
    inviaListaPartite(stanza);
    inviaConteggioStanze();
    return true;
  }

  async function caricaUtentePerGioco(uid, nicknameFallback) {
    const [base, stats] = await Promise.all([
      caricaUtenteRealtimeLeggero(uid, nicknameFallback), leggiStatisticheUtente(uid)
    ]);
    if (!base) return null;
    return { ...base, eloGioco: stats.elo };
  }

  async function ripristinaPartiteDaFirebase() {
    const db = getDb();
    if (!db) return;
    const snap = await db.ref(`giochi/${gioco}/partite`).once("value");
    const salvate = snap.val() || {};
    let ripristinate = 0;

    for (const [id, dati] of Object.entries(salvate)) {
      if (!dati || !stanzeGioco[dati.stanza]) continue;

      const giocatori = {};
      for (const [uid, g] of Object.entries(dati.giocatori || {})) {
        giocatori[uid] = {
          nome: g.nome || "Giocatore",
          avatar: g.avatar || null,
          colore: g.colore || null,
          elo: Number.isFinite(Number(g.elo)) ? Math.round(Number(g.elo)) : ELO_INIZIALE,
          socket: null
        };
      }

      const partita = {
        ...dati,
        id,
        gioco,
        maxGiocatori: 2,
        mediaAttiva: dati.mediaAttiva === true,
        giocatori,
        ordineGiocatori: Array.isArray(dati.ordineGiocatori) ? dati.ordineGiocatori : Object.keys(giocatori),
        tavola: Array.isArray(dati.tavola) ? dati.tavola : null,
        invitati: {},
        timerTurno: null
      };

      if (regoleScopa && partita.iniziata === true) {
        try {
          regoleScopa.ripristina(partita);
        } catch (errore) {
          console.error("Scopa: errore nel ripristino della partita:", id, errore.message);
          continue;
        }
      }
      if (regoleScacchi && partita.iniziata === true) {
        try {
          partita.notazione = Array.isArray(dati.notazione) ? dati.notazione : [];
          partita.motoreScacchi = regoleScacchi.creaMotore(partita.notazione);
          partita.tavola = regoleScacchi.tavola(partita.motoreScacchi);
          partita.turno = regoleScacchi.colore(partita.motoreScacchi.turn());
          partita.numeroMossa = partita.notazione.length;
        } catch (errore) {
          console.error("Scacchi: errore nel ripristino della partita:", id, errore.message);
          continue;
        }
      }

      stanzeGioco[dati.stanza].partite[id] = partita;
      ripristinate++;

      if (partita.fase === "in_corso" && partita.iniziata === true && (partita.tavola || partita.motoreScopa)) {
        avviaTimer(partita, true);
      }
    }
    console.log(`Partite ${nomeGioco} ripristinate da Firebase:`, ripristinate);
  }

  /* =======================================================================
     LOBBY WEBSOCKET
     ======================================================================= */

  async function connettiLobby({ socket, socketId, tipoDispositivo, uid, datiTokenIniziali, stanza, ingressoLobby }) {
    const db = getDb();
    if (!db) {
      inviaSocket(socket, { tipo: "errore", messaggio: "Servizio account non disponibile." });
      return;
    }
    if (!uid) {
      inviaSocket(socket, { tipo: "sessioneScaduta" });
      return;
    }
    if (typeof stanza !== "string" || !stanzeGioco[stanza]) {
      inviaSocket(socket, { tipo: "errore", messaggio: "Stanza non valida." });
      return;
    }

    const utente = await caricaUtentePerGioco(uid, datiTokenIniziali?.nickname || "Utente");
    if (!ingressoLobbyValido(socket, ingressoLobby)) return;
    if (!utente) {
      inviaSocket(socket, { tipo: "sessioneScaduta" });
      return;
    }
    if (utente.stato === "bannato") {
      inviaSocket(socket, { tipo: "errore", messaggio: "Il tuo account è stato bannato." });
      return;
    }
    if (utente.stato === "sospeso" && Number(utente.sospesoFino) > Date.now()) {
      inviaSocket(socket, {
        tipo: "errore",
        messaggio: "Account sospeso fino al " + new Date(Number(utente.sospesoFino)).toLocaleString("it-IT") + "."
      });
      return;
    }

    const c = contesto(socketId, socket, tipoDispositivo, uid);
    if (c.stanza && c.stanza !== stanza && stanzeGioco[c.stanza]) {
      delete stanzeGioco[c.stanza].giocatoriOnline[socketId];
    }

    c.uid = uid;
    c.nickname = utente.nickname;
    c.avatar = utente.avatar || null;
    c.stanza = stanza;
    c.schermataPartita = false;
    c.partitaId = null;

    completaRientroLobby(stanzeGioco[stanza], uid);
    stanzeGioco[stanza].giocatoriOnline[socketId] = {
      uid,
      nickname: c.nickname,
      avatar: c.avatar,
      tipoDispositivo,
      schermataPartita: false,
      partitaIdAttiva: null
    };

    for (const partita of Object.values(stanzeGioco[stanza].partite || {})) {
      if (partita.giocatori?.[uid] && partita.fase === "attesa_giocatori") {
        partita.giocatori[uid].socket = socket;
        partita.giocatori[uid].avatar = c.avatar;
        partita.giocatori[uid].elo = utente.eloGioco;
      }
    }

    inviaSocket(socket, { tipo: "lobbyEntrata", uid });
    inviaConteggioStanze();
    inviaListaPartite(stanza);
    inviaSocket(socket, {
      tipo: "online",
      numero: presenzeUnicheStanza(stanzeGioco[stanza]).length
    });
    inviaSocket(socket, { tipo: "statoPartitaPersonale", partitaAttiva: trovaPartitaPerUid(uid) });
  }

  // Ritorna true se il messaggio appartiene a questo gioco.
  async function gestisciMessaggioSocket({
    socket, socketId, tipoDispositivo, uid, datiTokenIniziali, giocoRichiestoSocket, ingressoLobby, dati
  }) {
    if (!messaggioAppartieneAlGioco(giocoRichiestoSocket, dati)) return false;

    const c = contesto(socketId, socket, tipoDispositivo, uid);
    if (uid) c.uid = uid;
    const tipo = typeof dati.tipo === "string" ? dati.tipo : "";

    if (tipo === "richiediConteggio") {
      annullaRientroLobby(stanzeGioco, uid, dati.rientro);
      inviaConteggioStanze();
      return true;
    }

    if (tipo === "entraLobby") {
      await connettiLobby({ socket, socketId, tipoDispositivo, uid, datiTokenIniziali, ingressoLobby, stanza: dati.stanza });
      return true;
    }

    if (tipo === "lasciaLobby") {
      const annullato = annullaRientroLobby(stanzeGioco, uid, dati.rientro);
      if (c.stanza && stanzeGioco[c.stanza]) {
        const stanza = c.stanza;
        c.stanza = null;
        delete stanzeGioco[stanza].giocatoriOnline[socketId];
        inviaConteggioStanze();

        for (const partita of Object.values(stanzeGioco[stanza].partite || {})) {
          if (
            partita.fase === "attesa_giocatori" &&
            partita.giocatori?.[c.uid] &&
            (!partita.giocatori[c.uid].socket || partita.giocatori[c.uid].socket === socket)
          ) {
            await rimuoviDaPartitaInAttesa(partita, stanza, c.uid);
          }
        }
        inviaListaPartite(stanza);
      } else if (annullato) {
        inviaConteggioStanze();
      }
      return true;
    }

    if (!uid) {
      inviaSocket(socket, { tipo: "sessioneScaduta" });
      return true;
    }

    if (tipo === "rientroLobby") {
      preparaRientroLobby(stanzeGioco[c.stanza], socketId, dati.idRientro, inviaConteggioStanze);
      inviaSocket(socket, { tipo: "rientroLobbyPronto" });
      return true;
    }

    if (mediaTavolo.accetta(tipo)) {
      if (c.schermataPartita && c.partitaId === dati.partitaId) {
        mediaTavolo.gestisci(trovaPartita(dati.partitaId)?.partita, uid, socket, dati);
      }
      return true;
    }

    if (tipo === "creaPartita") {
      const stanza = c.stanza;
      if (!stanza || !stanzeGioco[stanza]) return true;
      if (trovaPartitaPerUid(uid)) {
        inviaSocket(socket, { tipo: "errore", messaggio: `Fai già parte di una partita di ${nomeGioco} attiva.` });
        return true;
      }

      const tempoRichiesto = parseInt(dati.tempo, 10);
      const tempo = String(Math.max(
        tempoMinimo,
        Math.min(TEMPO_MASSIMO_SECONDI, Number.isFinite(tempoRichiesto) ? tempoRichiesto : tempoPredefinito)
      ));
      const id = `${gioco}_` + Date.now() + "_" + Math.floor(Math.random() * 100000);
      const stats = await leggiStatisticheUtente(uid);
      if (c.stanza !== stanza || socket.readyState !== WebSocket.OPEN) return true;
      if (trovaPartitaPerUid(uid)) {
        inviaSocket(socket, { tipo: "errore", messaggio: `Fai già parte di una partita di ${nomeGioco} attiva.` });
        return true;
      }

      if (dati.mediaAttiva === true && dati.mediaConsenso !== true) {
        inviaSocket(socket, { tipo: "errore", messaggio: "Autorizza i dispositivi richiesti per creare il tavolo." });
        return true;
      }

      const partita = {
        id,
        gioco,
        stanza,
        creatore: c.nickname || "Giocatore",
        creatoDa: uid,
        tempo,
        ...(regoleScopa ? regoleScopa.opzioni(dati) : {}),
        modalita: dati.modalita === "privata" ? "privata" : "pubblica",
        classificata: dati.classificata !== false,
        maxGiocatori: 2,
        chatAttiva: dati.chatAttiva !== false,
        mediaAttiva: dati.mediaAttiva === true,
        fase: "attesa_giocatori",
        iniziata: false,
        iniziataIl: null,
        giocatori: {
          [uid]: {
            nome: c.nickname || "Giocatore",
            avatar: c.avatar || null,
            colore: null,
            elo: stats.elo,
            socket
          }
        },
        ordineGiocatori: [uid],
        turno: coloreIniziale,
        tavola: null,
        numeroMossa: 0,
        ultimoMovimento: null,
        invitati: dati.modalita === "privata" ? { [uid]: true } : {},
        tempoInizioTurno: null,
        scadenzaTurno: null,
        timerTurno: null
      };

      stanzeGioco[stanza].partite[id] = partita;
      try {
        await salvaPartita(partita);
      } catch (errore) {
        delete stanzeGioco[stanza].partite[id];
        console.error(`${nomeGioco}: errore creazione partita:`, errore.message);
        inviaSocket(socket, { tipo: "errore", messaggio: "Non è stato possibile creare la partita." });
        return true;
      }

      inviaListaPartite(stanza);
      inviaConteggioStanze();
      return true;
    }

    if (tipo === "entraPartita") {
      const stanza = c.stanza;
      const partita = stanza ? stanzeGioco[stanza]?.partite?.[dati.id] : null;
      if (!partita) return true;
      if (partita.mediaAttiva === true && dati.mediaConsenso !== true) {
        inviaSocket(socket, { tipo: "errore", messaggio: "Autorizza i dispositivi richiesti per entrare nel tavolo." });
        return true;
      }
      if (partita.fase !== "attesa_giocatori" || partita.iniziata === true) {
        inviaSocket(socket, { tipo: "errore", messaggio: "Questa partita è già iniziata." });
        return true;
      }
      if (partita.giocatori[uid]) return true;
      if (trovaPartitaPerUid(uid)) {
        inviaSocket(socket, { tipo: "errore", messaggio: `Fai già parte di un'altra partita di ${nomeGioco}.` });
        return true;
      }
      if (partita.modalita === "privata") {
        inviaSocket(socket, { tipo: "errore", messaggio: "Questa partita è privata: puoi entrare solo su invito." });
        return true;
      }
      if (await partitaContieneUtenteBloccato(partita, uid)) {
        inviaSocket(socket, { tipo: "errore", messaggio: "Non puoi entrare in questa partita a causa di un blocco tra utenti." });
        return true;
      }
      if (Object.keys(partita.giocatori).length >= 2) return true;

      const stats = await leggiStatisticheUtente(uid);
      if (socket.readyState !== WebSocket.OPEN || c.stanza !== stanza) return true;
      if (stanzeGioco[stanza].partite[partita.id] !== partita || partita.fase !== "attesa_giocatori" ||
          Object.keys(partita.giocatori).length >= 2 || trovaPartitaPerUid(uid)) {
        inviaSocket(socket, { tipo: "errore", messaggio: "La partita non è più disponibile." });
        return true;
      }
      partita.giocatori[uid] = {
        nome: c.nickname || "Giocatore",
        avatar: c.avatar || null,
        colore: null,
        elo: stats.elo,
        socket
      };
      partita.ordineGiocatori.push(uid);
      try { await salvaPartita(partita); } catch (_) {}
      inviaListaPartite(stanza);
      inviaConteggioStanze();
      await avviaPartita(partita);
      return true;
    }

    if (tipo === "invitaPartita") {
      const trovato = trovaPartita(dati.partitaId);
      if (!trovato) return true;
      const { partita, stanza } = trovato;
      if (partita.creatoDa !== uid || partita.modalita !== "privata" || partita.fase !== "attesa_giocatori") return true;

      const destinatarioUid = String(dati.destinatarioUid || "");
      if (!destinatarioUid || destinatarioUid === uid || partita.giocatori[destinatarioUid]) return true;
      if (await sonoBloccatiTraLoro(uid, destinatarioUid)) {
        inviaSocket(socket, { tipo: "errore", messaggio: "Non puoi invitare questo giocatore perché tra voi è attivo un blocco." });
        return true;
      }

      const socketIdDest = Object.keys(stanzeGioco[stanza].giocatoriOnline || {}).find(
        sid => stanzeGioco[stanza].giocatoriOnline[sid]?.uid === destinatarioUid
      );
      if (!socketIdDest) {
        inviaSocket(socket, { tipo: "errore", messaggio: "Questo giocatore non è più online in questa stanza." });
        return true;
      }

      partita.invitati[destinatarioUid] = true;
      inviaSocket(socketsPerId[socketIdDest], {
        tipo: "invitoRicevuto",
        partitaId: partita.id,
        stanza,
        daUid: uid,
        daNome: c.nickname || partita.creatore,
        ...(regoleScopa ? regoleScopa.opzioni(partita) : {}),
        mediaAttiva: partita.mediaAttiva === true
      });
      inviaSocket(socket, {
        tipo: "invitoInviato",
        destinatarioUid,
        destinatarioNome: stanzeGioco[stanza].giocatoriOnline[socketIdDest]?.nickname || "Giocatore"
      });
      return true;
    }

    if (tipo === "rispostaInvito") {
      const trovato = trovaPartita(dati.partitaId);
      if (!trovato) return true;
      const { partita, stanza } = trovato;
      if (!partita.invitati?.[uid]) return true;

      if (dati.accettato !== true) {
        delete partita.invitati[uid];
        inviaSocket(partita.giocatori?.[partita.creatoDa]?.socket, {
          tipo: "invitoRifiutato",
          destinatarioNome: c.nickname || "Il giocatore"
        });
        return true;
      }

      if (partita.mediaAttiva === true && dati.mediaConsenso !== true) {
        inviaSocket(socket, { tipo: "errore", messaggio: "Autorizza i dispositivi richiesti per entrare nel tavolo." });
        return true;
      }

      if (partita.fase !== "attesa_giocatori" || Object.keys(partita.giocatori).length >= 2) {
        inviaSocket(socket, { tipo: "errore", messaggio: "La partita non è più disponibile." });
        return true;
      }
      if (trovaPartitaPerUid(uid)) {
        inviaSocket(socket, { tipo: "errore", messaggio: `Fai già parte di un'altra partita di ${nomeGioco}.` });
        return true;
      }
      if (await partitaContieneUtenteBloccato(partita, uid)) {
        delete partita.invitati[uid];
        inviaSocket(socket, { tipo: "errore", messaggio: "Non puoi entrare in questa partita a causa di un blocco tra utenti." });
        return true;
      }

      const stats = await leggiStatisticheUtente(uid);
      if (socket.readyState !== WebSocket.OPEN) return true;
      if (stanzeGioco[stanza].partite[partita.id] !== partita || partita.fase !== "attesa_giocatori" ||
          !partita.invitati?.[uid] || Object.keys(partita.giocatori).length >= 2 || trovaPartitaPerUid(uid)) {
        inviaSocket(socket, { tipo: "errore", messaggio: "La partita non è più disponibile." });
        return true;
      }
      c.stanza = stanza;
      partita.giocatori[uid] = {
        nome: c.nickname || "Giocatore",
        avatar: c.avatar || null,
        colore: null,
        elo: stats.elo,
        socket
      };
      partita.ordineGiocatori.push(uid);
      delete partita.invitati[uid];
      try { await salvaPartita(partita); } catch (_) {}
      inviaListaPartite(stanza);
      await avviaPartita(partita);
      return true;
    }

    if (tipo === "eliminaPartita") {
      const stanza = c.stanza;
      if (!stanza) return true;
      const partita = Object.values(stanzeGioco[stanza].partite || {}).find(
        p => p.creatoDa === uid && p.fase === "attesa_giocatori"
      );
      if (!partita) {
        inviaSocket(socket, { tipo: "errore", messaggio: "Non hai nessuna partita da eliminare." });
        return true;
      }
      await rimuoviPartita(stanza, partita.id);
      return true;
    }

    if (tipo === "abbandonaPartita") {
      const trovato = trovaPartita(dati.partitaId);
      if (!trovato || !trovato.partita.giocatori?.[uid]) return true;
      if (trovato.partita.fase === "attesa_giocatori") {
        await rimuoviDaPartitaInAttesa(trovato.partita, trovato.stanza, uid);
        return true;
      }
      if (trovato.partita.fase === "in_corso") {
        const avversarioUid = Object.keys(trovato.partita.giocatori).find(x => x !== uid);
        if (avversarioUid) {
          await concludiPartita(trovato.partita, avversarioUid, `${trovato.partita.giocatori[uid].nome} ha abbandonato la partita.`, false);
        } else {
          await rimuoviPartita(trovato.stanza, trovato.partita.id);
        }
      }
      return true;
    }

    if (tipo === "chat") {
      const stanza = c.stanza;
      const testo = pulisciTesto(dati.testo, 300);
      if (!stanza || !testo) return true;

      try {
        await registraLogChat({
          uid,
          nome: c.nickname || "Giocatore",
          testo,
          ambito: "lobby",
          stanza: `${gioco.toUpperCase()}/${stanza}`
        });
      } catch (errore) {
        console.error(`${nomeGioco}: errore log chat Lobby:`, errore.message);
      }

      for (const [sid, presenza] of Object.entries(stanzeGioco[stanza].giocatoriOnline || {})) {
        if (!presenza?.uid) continue;
        if (presenza.uid !== uid && await sonoBloccatiTraLoro(uid, presenza.uid)) continue;
        inviaSocket(socketsPerId[sid], {
          tipo: "chat",
          uid,
          nome: c.nickname || "Giocatore",
          testo
        });
      }
      return true;
    }

    /* ---------------------------- PARTITA ---------------------------- */

    if (tipo === `${gioco}_entra`) {
      const trovato = trovaPartita(dati.partitaId);
      if (!trovato) {
        inviaSocket(socket, { tipo: `${gioco}_errore`, errore: `Partita di ${nomeGioco} non trovata.` });
        return true;
      }
      const { partita, stanza } = trovato;
      const giocatore = partita.giocatori?.[uid];
      if (!giocatore) {
        inviaSocket(socket, { tipo: `${gioco}_errore`, errore: "Non fai parte di questa partita." });
        return true;
      }

      const utente = await caricaUtentePerGioco(uid, giocatore.nome);
      if (!utente || utente.stato === "bannato" || (utente.stato === "sospeso" && Number(utente.sospesoFino) > Date.now())) {
        inviaSocket(socket, { tipo: "sessioneScaduta" });
        return true;
      }

      giocatore.socket = socket;
      giocatore.nome = utente.nickname || giocatore.nome;
      giocatore.avatar = utente.avatar || null;
      giocatore.elo = utente.eloGioco;

      c.uid = uid;
      c.nickname = giocatore.nome;
      c.avatar = giocatore.avatar;
      c.stanza = stanza;
      c.partitaId = partita.id;
      c.schermataPartita = true;

      completaRientroLobby(stanzeGioco[stanza], uid);
      stanzeGioco[stanza].giocatoriOnline[socketId] = {
        uid,
        nickname: giocatore.nome,
        avatar: giocatore.avatar,
        tipoDispositivo,
        schermataPartita: true,
        partitaIdAttiva: partita.id
      };

      inviaSocket(socket, { tipo: `${gioco}_identita`, uid, colore: giocatore.colore });
      inviaSocket(socket, {
        tipo: `${gioco}_stato`,
        uid,
        colore: giocatore.colore,
        partita: serializzaPartitaClient(partita, uid)
      });
      mediaTavolo.collega(partita, uid, socket, tipoDispositivo);
      inviaConteggioStanze();
      return true;
    }

    if (regoleScopa && tipo === "scopa_pronto") {
      const partita = trovaPartita(dati.partitaId)?.partita;
      if (partita?.giocatori?.[uid]?.socket === socket && regoleScopa.pronto(partita, uid, dati.numeroMossa)) {
        await riprendiScopa(partita);
      }
      return true;
    }

    if (tipo === `${gioco}_mossa`) {
      const trovato = trovaPartita(dati.partitaId);
      if (!trovato || !trovato.partita.giocatori?.[uid]) return true;
      if ((regoleScacchi || regoleScopa) && trovato.partita.giocatori[uid].socket !== socket) return true;
      const risultato = await eseguiMossa(trovato.partita, uid, dati);
      if (!risultato.ok) {
        inviaSocket(socket, { tipo: `${gioco}_errore`, errore: risultato.errore || "Mossa non valida." });
      }
      return true;
    }

    if (tipo === `${gioco}_chat`) {
      const trovato = trovaPartita(dati.partitaId);
      if (!trovato || !trovato.partita.giocatori?.[uid]) return true;
      if ((regoleScacchi || regoleScopa) && trovato.partita.chatAttiva === false) return true;
      const testo = pulisciTesto(dati.messaggio, 250);
      if (!testo) return true;

      const mittente = trovato.partita.giocatori[uid];
      try {
        await registraLogChat({
          uid,
          nome: mittente.nome,
          testo,
          ambito: "partita",
          stanza: `${gioco.toUpperCase()}/${trovato.stanza}`,
          partitaId: trovato.partita.id
        });
      } catch (errore) {
        console.error(`${nomeGioco}: errore log chat Partita:`, errore.message);
      }

      for (const [destUid, g] of Object.entries(trovato.partita.giocatori)) {
        if (destUid !== uid && await sonoBloccatiTraLoro(uid, destUid)) continue;
        inviaSocket(g.socket, {
          tipo: `${gioco}_chat`,
          uid,
          nickname: mittente.nome,
          messaggio: testo
        });
      }
      return true;
    }

    if (tipo === `${gioco}_abbandona`) {
      const trovato = trovaPartita(dati.partitaId);
      if (!trovato || !trovato.partita.giocatori?.[uid]) return true;
      const avversarioUid = Object.keys(trovato.partita.giocatori).find(x => x !== uid);
      if (trovato.partita.fase === "in_corso" && avversarioUid) {
        await concludiPartita(
          trovato.partita,
          avversarioUid,
          `${trovato.partita.giocatori[uid].nome} ha abbandonato la partita.`,
          false
        );
      } else {
        await rimuoviDaPartitaInAttesa(trovato.partita, trovato.stanza, uid);
      }
      return true;
    }

    if (tipo === `${gioco}_rivincita`) {
      const trovato = trovaPartita(dati.partitaId);
      if (!trovato || trovato.partita.giocatori?.[uid]?.socket !== socket) return true;
      const avversarioUid = Object.keys(trovato.partita.giocatori || {}).find(x => x !== uid);
      if (avversarioUid) {
        inviaSocket(trovato.partita.giocatori[avversarioUid]?.socket, {
          tipo: `${gioco}_rivincita`,
          daUid: uid,
          messaggio: `${trovato.partita.giocatori[uid]?.nome || "L'avversario"} chiede una rivincita.`
        });
      }
      return true;
    }

    inviaSocket(socket, { tipo: `${gioco}_errore`, errore: `Comando ${nomeGioco} non riconosciuto.` });
    return true;
  }

  // Ritorna true se il socket apparteneva a questo gioco.
  async function chiudiSocket(socketId, socket) {
    const c = contestiSocket.get(socketId);
    if (!c) return false;
    contestiSocket.delete(socketId);

    const stanza = c.stanza;
    if (stanza && stanzeGioco[stanza]) {
      delete stanzeGioco[stanza].giocatoriOnline[socketId];
      inviaConteggioStanze();

      for (const partita of Object.values(stanzeGioco[stanza].partite || {})) {
        const giocatore = partita.giocatori?.[c.uid];
        if (!giocatore || (giocatore.socket && giocatore.socket !== socket)) continue;

        if (partita.fase === "attesa_giocatori") {
          await rimuoviDaPartitaInAttesa(partita, stanza, c.uid);
        } else {
          giocatore.socket = null;
          mediaTavolo.scollega(partita, c.uid, socket);
        }
      }
      inviaListaPartite(stanza);
    }
    return true;
  }

  /* =======================================================================
     API HTTP (classifica, profilo pubblico, statistiche personali)
     ======================================================================= */

  app.get(`/api/giochi/${gioco}/top-giocatori`, async (req, res) => {
    try {
      const db = getDb();
      if (!db) return res.status(503).json({ errore: "Database non disponibile." });
      const snap = await db.ref("utenti").once("value");
      const utenti = snap.val() || {};
      const giocatori = Object.entries(utenti)
        .map(([uid, utente]) => {
          const stats = utente?.giochi?.[gioco] || {};
          return {
            uid,
            nickname: utente?.nickname || "Giocatore",
            elo: Number.isFinite(Number(stats.elo)) ? Math.round(Number(stats.elo)) : ELO_INIZIALE,
            vinte: Math.max(0, Number(stats.partiteVinte) || 0),
            giocate: Math.max(0, Number(stats.partiteGiocate) || 0)
          };
        })
        .filter(g => g.giocate > 0)
        .sort((a, b) => b.elo - a.elo || b.vinte - a.vinte || a.nickname.localeCompare(b.nickname, "it"))
        .slice(0, 100);

      return res.json({ gioco, giocatori });
    } catch (errore) {
      console.error(`${nomeGioco}: errore classifica:`, errore.message);
      return res.status(500).json({ errore: `Impossibile caricare la classifica di ${nomeGioco}.` });
    }
  });

  app.get(`/api/giochi/${gioco}/profilo-pubblico/:nickname`, richiediAuth, async (req, res) => {
    try {
      const db = getDb();
      if (!db) return res.status(503).json({ errore: "Database non disponibile." });
      const utente = await trovaUtentePerNickname(pulisciTesto(req.params.nickname, 20).toLowerCase());
      if (!utente) return res.status(404).json({ errore: "Utente non trovato." });

      const stats = await leggiStatisticheUtente(utente.uid);
      const statoBlocco = await statoBloccoTra(req.utente.uid, utente.uid);
      const statoAmiciziaCorrente = statoBlocco === "nessuno"
        ? await statoAmicizia(req.utente.uid, utente.uid)
        : "nessuno";

      return res.json({
        uid: utente.uid,
        nickname: utente.nickname,
        avatar: utente.avatar || null,
        creatoIl: utente.creatoIl || null,
        ultimoAccesso: utente.ultimoAccesso || null,
        partiteVinte: stats.partiteVinte,
        partiteGiocate: stats.partiteGiocate,
        winRate: stats.partiteGiocate > 0
          ? Math.round((stats.partiteVinte / stats.partiteGiocate) * 100)
          : 0,
        elo: stats.elo,
        streakVittorieMassima: 0,
        vittoriaPiuVeloceSecondi: null,
        badge: [],
        gioco,
        statoAmicizia: statoAmiciziaCorrente,
        statoBlocco
      });
    } catch (errore) {
      console.error(`${nomeGioco}: errore profilo pubblico:`, errore.message);
      return res.status(500).json({ errore: `Impossibile caricare il profilo ${nomeGioco}.` });
    }
  });

  app.get(`/api/giochi/${gioco}/me`, richiediAuth, async (req, res) => {
    try {
      const db = getDb();
      if (!db) return res.status(503).json({ errore: "Database non disponibile." });
      const [utenteSnap, stats] = await Promise.all([
        db.ref(`utenti/${req.utente.uid}`).once("value"),
        leggiStatisticheUtente(req.utente.uid)
      ]);
      const utente = utenteSnap.val();
      if (!utente) return res.status(404).json({ errore: "Account non trovato." });
      return res.json({
        uid: req.utente.uid,
        nickname: utente.nickname || req.utente.nickname || "Utente",
        avatar: creaUrlAvatarRealtime(
          req.utente.uid,
          Boolean(utente.avatarPresente || utente.avatar),
          Number(utente.avatarAggiornatoIl) || 1
        ),
        gioco,
        ...stats
      });
    } catch (errore) {
      console.error(`${nomeGioco}: errore lettura statistiche account:`, errore.message);
      return res.status(500).json({ errore: `Impossibile leggere le statistiche di ${nomeGioco}.` });
    }
  });

  spettatori.registra(gioco, {
    trova: trovaPartita,
    partiteDelGiocatore: uid => partiteDelGiocatore(stanzeGioco, uid),
    stato: partita => ({ tipo: `${gioco}_stato`, partita: serializzaPartitaClient(partita) }),
    aggiornaLobby: inviaListaPartite
  });

  return {
    gestisciMessaggioSocket,
    chiudiSocket,
    ripristinaPartiteDaFirebase
  };
}

const dipendenzeGiochiDaTavolo = {
  WebSocket,
  socketsPerId,
  app,
  richiediAuth,
  pulisciTesto,
  trovaUtentePerNickname,
  caricaUtenteRealtimeLeggero,
  registraLogChat,
  sonoBloccatiTraLoro,
  partitaContieneUtenteBloccato,
  statoBloccoTra,
  statoAmicizia,
  calcolaNuovoElo,
  creaUrlAvatarRealtime,
  getDb: () => db
};

const othello = creaModuloGiocoDaTavolo(dipendenzeGiochiDaTavolo, {
  gioco: "othello", nomeGioco: "Othello", coloreIniziale: "nero", tempoMinimo: 10, tempoPredefinito: 15
});
const scacchi = creaModuloGiocoDaTavolo(dipendenzeGiochiDaTavolo, {
  gioco: "scacchi", nomeGioco: "Scacchi", coloreIniziale: "bianco", tempoMinimo: 15, tempoPredefinito: 60,
  regoleScacchi: require("./scacchi-server")
});
const scopa = creaModuloGiocoDaTavolo(dipendenzeGiochiDaTavolo, {
  gioco: "scopa", nomeGioco: "Scopa", coloreIniziale: "bianco", tempoMinimo: 15, tempoPredefinito: 60,
  regoleScopa: require("./scopa/server.cjs")(JWT_SECRET)
});
const giochiDaTavolo = [othello, scacchi, scopa];

function partiteDelGiocatore(stanzeDelGioco, uid) {
  const partite = [];
  for (const [stanza, dati] of Object.entries(stanzeDelGioco)) {
    for (const partita of Object.values(dati.partite)) {
      if (partita.giocatori?.[uid]) partite.push({ partita, stanza });
    }
  }
  return partite;
}

spettatori.registra("oca", {
  trova(id) {
    const trovato = trovaPartita(id);
    return trovato && { partita: trovato.partita, stanza: trovato.nomeStanza };
  },
  partiteDelGiocatore: uid => partiteDelGiocatore(stanze, uid),
  stato: statoOcaPerSpettatore,
  aggiornaLobby: inviaListaPartite
});
spettatori.registra(DAMA_ID_GIOCO, {
  trova: damaTrovaPartita,
  partiteDelGiocatore: uid => partiteDelGiocatore(damaStanze, uid),
  stato: partita => ({ tipo: "dama_stato", partita: damaSerializzaPartitaClient(partita) }),
  aggiornaLobby: damaInviaListaPartite
});

// ===== CONNESSIONI WEBSOCKET =====
wss.on("connection", (socket, request) => {
  const origineWebSocket = request.headers.origin || "";
  const origineLocaleDiSviluppo = process.env.NODE_ENV !== "production" &&
    (!origineWebSocket || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origineWebSocket));
  if (!ORIGINI_CONSENTITE.includes(origineWebSocket) && !origineLocaleDiSviluppo) {
    socket.close(1008, "Origine non consentita");
    return;
  }
  socket.isAlive = true;
  socket.on("pong", () => { socket.isAlive = true; });

  const tipoDispositivo = rilevaTipoDispositivo(request.headers["user-agent"]);
  const socketId = "s" + (contatoreId++);
  socketsPerId[socketId] = socket;

  // I giochi condividono gli account. Il parametro gioco separa le connessioni realtime.
  const giocoRichiestoSocket = damaGiocoDaRequest(request);
  const socketSpettatore = /[?&]spettatore=1(?:&|$)/.test(request.url || "");

  let stanzaAttuale = null, nickname = null, mioAvatar = null;
  const tokenDalCookie = estraiTokenDaCookieHeader(request.headers.cookie);
  const tokenGiocoDaQuery = [DAMA_ID_GIOCO, "othello", "scacchi", "scopa"].includes(giocoRichiestoSocket)
    ? damaTokenDaRequest(request)
    : null;
  const datiTokenIniziali = verificaToken(tokenDalCookie || tokenGiocoDaQuery);
  let uid = datiTokenIniziali ? datiTokenIniziali.uid : null;
  socket.gsUid = uid;
  socket.gsAccessChecked = false;

  socket.on("message", async (message) => {
    try {
      let dati;
      try { dati = JSON.parse(message); } catch (e) { return; }
      if (!dati || typeof dati !== "object") return;

      let ingressoLobby;
      if (dati.tipo === "entraLobby") socket.gsIngressoLobby = ingressoLobby = Symbol();
      if (dati.tipo === "lasciaLobby") socket.gsIngressoLobby = null;

      // Fallback per browser/iframe che bloccano il cookie di terze parti.
      // Il cookie HTTP-only resta il metodo principale; il token nel messaggio
      // viene usato solo quando la WebSocket non ha ricevuto il cookie.
      if (
        !uid &&
        typeof dati.token === "string" &&
        dati.token.length > 0 &&
        dati.token.length <= 4096
      ) {
        const datiTokenMessaggio = verificaToken(dati.token);
        if (datiTokenMessaggio && datiTokenMessaggio.uid) {
          uid = datiTokenMessaggio.uid;
          socket.gsUid = uid;
        }
      }

      // Prima di inoltrare messaggi autenticati ai giochi, verifica lo stato
      // del profilo. La rotta di disattivazione chiude i socket già associati.
      if (uid && socket.gsAccessChecked !== true && dati.tipo !== "richiediConteggio" && dati.tipo !== "lasciaLobby") {
        try {
          const controlloAccesso = await verificaStatoAccessoAccount(uid);

          if (!controlloAccesso.ok) {
            socket.close(1008, controlloAccesso.codice || "Accesso non consentito");
            return;
          }

          socket.gsAccessChecked = true;
          socket.gsUid = uid;

        } catch (erroreAccesso) {
          console.error("Errore verifica account WebSocket:", erroreAccesso);
          socket.close(1011, "Verifica account non riuscita");
          return;
        }
      }
      if (ingressoLobby && !ingressoLobbyValido(socket, ingressoLobby)) return;

      // Il canale degli spettatori accetta soltanto sottoscrizioni di sola lettura.
      if (socketSpettatore) {
        if (!uid) {
          socket.send(JSON.stringify({ tipo: "sessioneScaduta" }));
        } else if (dati.tipo === "spettatore_entra") {
          await spettatori.entra(giocoRichiestoSocket || "oca", socket, uid, dati.partitaId);
        }
        return;
      }

      for (const modulo of giochiDaTavolo) {
        const gestito = await modulo.gestisciMessaggioSocket({
          socket,
          request,
          socketId,
          tipoDispositivo,
          uid,
          datiTokenIniziali,
          giocoRichiestoSocket,
          ingressoLobby,
          dati
        });
        if (gestito) return;
      }

      if (damaMessaggioAppartieneAlGioco(giocoRichiestoSocket, dati)) {
        const gestitoDama = await damaGestisciMessaggioSocket({
          socket,
          request,
          socketId,
          tipoDispositivo,
          uid,
          datiTokenIniziali,
          giocoRichiestoSocket,
          ingressoLobby,
          dati
        });
        if (gestitoDama) return;
      }

      if (dati.tipo === "richiediConteggio") {
        annullaRientroLobby(stanze, uid, dati.rientro);
        inviaConteggioStanze();
        return;
      }

      if (dati.tipo === "mediaPronto") {
        if (!uid) return;
        if (typeof dati.attivo !== "boolean") return;
        const trovato = trovaPartita(dati.partitaId);
        if (!trovato) return;
        const { partita } = trovato;
        const giocatore = partita.giocatori[uid];
        if (partita.mediaAttiva !== true || !giocatore || giocatore.socket !== socket) return;
        if (!(partita.partecipantiMediaPronti instanceof Set)) partita.partecipantiMediaPronti = new Set();
        if (!(partita.partecipantiMediaInfo instanceof Map)) partita.partecipantiMediaInfo = new Map();

        if (dati.attivo === false) {
          partita.partecipantiMediaPronti.delete(uid);
          partita.partecipantiMediaInfo.delete(uid);
        } else {
          const tipoDispositivoMedia = normalizzaTipoDispositivoMedia(
            giocatore.tipoDispositivo || tipoDispositivo
          );
          giocatore.tipoDispositivo = tipoDispositivoMedia;
          partita.partecipantiMediaPronti.add(uid);
          partita.partecipantiMediaInfo.set(uid, {
            tipoDispositivo: tipoDispositivoMedia,
            videoDisponibile: tipoDispositivoMedia !== "cellulare"
          });
        }
        inviaStatoMedia(partita);
        return;
      }

      if (dati.tipo === "richiestaAudio" || dati.tipo === "rispostaAudio" || dati.tipo === "webrtc-offer" || dati.tipo === "webrtc-answer" || dati.tipo === "webrtc-ice-candidate") {
        if (!uid) return;
        const trovato = trovaPartita(dati.partitaId);
        if (!trovato) return;
        const { partita } = trovato;
        const mittente = partita.giocatori[uid];
        if (!mittente || mittente.socket !== socket) return;
        const destinatarioUid = dati.destinatarioUid;
        if (!destinatarioUid || destinatarioUid === uid) return;
        const destinatario = partita.giocatori[destinatarioUid];
        if (!destinatario || !destinatario.socket || destinatario.socket.readyState !== WebSocket.OPEN) return;

        if (dati.tipo === "richiestaAudio") {
          if (partita.mediaAttiva === true) return;
          destinatario.socket.send(JSON.stringify({ tipo: "richiestaAudioRicevuta", mittenteUid: uid, mittenteNome: nickname }));
          return;
        }
        if (dati.tipo === "rispostaAudio") {
          if (partita.mediaAttiva === true) return;
          if (dati.accettato) {
            if (!partita.coppieAudioApprovate) partita.coppieAudioApprovate = new Set();
            partita.coppieAudioApprovate.add(idConversazione(uid, destinatarioUid));
          }
          destinatario.socket.send(JSON.stringify({ tipo: "rispostaAudioRicevuta", mittenteUid: uid, mittenteNome: nickname, accettato: !!dati.accettato }));
          return;
        }
        if (dati.tipo === "webrtc-offer" || dati.tipo === "webrtc-answer") {
          const sdpTesto = dati.sdp && typeof dati.sdp.sdp === "string" ? dati.sdp.sdp : "";
          if (!sdpTesto || sdpTesto.length > 128 * 1024) return;
        }
        if (dati.tipo === "webrtc-ice-candidate") {
          let candidateSerializzato = "";
          try { candidateSerializzato = JSON.stringify(dati.candidate || null); } catch (e) { return; }
          if (!candidateSerializzato || candidateSerializzato.length > 16 * 1024) return;
        }
        const coppiaAudioApprovata = partita.coppieAudioApprovate && partita.coppieAudioApprovate.has(idConversazione(uid, destinatarioUid));
        const coppiaMediaPronta = partita.mediaAttiva === true &&
          partita.partecipantiMediaPronti instanceof Set &&
          partita.partecipantiMediaPronti.has(uid) &&
          partita.partecipantiMediaPronti.has(destinatarioUid);
        if (!coppiaAudioApprovata && !coppiaMediaPronta) return;
        destinatario.socket.send(JSON.stringify({ tipo: dati.tipo, mittenteUid: uid, sdp: dati.sdp || null, candidate: dati.candidate || null }));
        return;
      }

      if (dati.tipo === "rientroLobby" && uid) {
        preparaRientroLobby(stanze[stanzaAttuale], socketId, dati.idRientro, inviaConteggioStanze);
        socket.send(JSON.stringify({ tipo: "rientroLobbyPronto" }));
        return;
      }

      if (dati.tipo === "lasciaLobby") {
  const annullato = annullaRientroLobby(stanze, uid, dati.rientro);
  if (!uid || !stanzaAttuale || !stanze[stanzaAttuale]) {
    if (annullato) inviaConteggioStanze();
    return;
  }

  const nomeStanzaDaLasciare = stanzaAttuale;

  // Stacchiamo subito il socket dalla stanza. Se il browser chiude la
  // connessione mentre prosegue la pulizia, l'evento close non ripeterà
  // la stessa uscita in parallelo.
  stanzaAttuale = null;

  // Rimuove esclusivamente questa connessione WebSocket.
  delete stanze[nomeStanzaDaLasciare].giocatoriOnline[socketId];

  // La presenza viene pubblicata PRIMA di eventuali scritture Firebase: gli
  // altri client vedono l'uscita senza attendere la pulizia del tavolo.
  inviaConteggioStanze();

  // Se il giocatore aveva una partita ancora in attesa,
  // deve essere rimosso anche dalla partita.
  const partite = stanze[nomeStanzaDaLasciare].partite || {};

  for (const pid in partite) {
    const partita = partite[pid];

    if (partita.fase !== "attesa_giocatori") continue;

    const giocatore = partita.giocatori[uid];

    if (!giocatore) continue;

    if (giocatore.socket && giocatore.socket !== socket) continue;

    await esciDaPartitaInAttesa(
      partita,
      nomeStanzaDaLasciare,
      uid
    );
  }

  // Aggiorna immediatamente tutti i dati della stanza.
  inviaListaPartite(nomeStanzaDaLasciare);
  inviaConteggioStanze();

  return;
}

      if (dati.tipo === "entraLobby") {
        if (!db) { socket.send(JSON.stringify({ tipo: "errore", messaggio: "Servizio account non disponibile." })); return; }
        if (!uid) { socket.send(JSON.stringify({ tipo: "sessioneScaduta" })); return; }
        if (typeof dati.stanza !== "string" || !Object.prototype.hasOwnProperty.call(stanze, dati.stanza)) {
          socket.send(JSON.stringify({ tipo: "errore", messaggio: "Stanza non valida." }));
          return;
        }
        if (stanzaAttuale && stanzaAttuale !== dati.stanza) {
          socket.send(JSON.stringify({ tipo: "errore", messaggio: "Sei già collegato a un'altra stanza." }));
          return;
        }
        const utenteDb = await caricaUtenteRealtimeLeggero(
          uid,
          datiTokenIniziali && datiTokenIniziali.nickname
            ? datiTokenIniziali.nickname
            : "Utente"
        );
        if (!ingressoLobbyValido(socket, ingressoLobby)) return;

        if (!utenteDb) {
          socket.send(JSON.stringify({ tipo: "sessioneScaduta" }));
          return;
        }

        if (utenteDb.stato === "bannato") {
          socket.send(JSON.stringify({ tipo: "errore", messaggio: "Il tuo account è stato bannato." }));
          return;
        }

        if (
          utenteDb.stato === "sospeso" &&
          utenteDb.sospesoFino &&
          utenteDb.sospesoFino > Date.now()
        ) {
          socket.send(JSON.stringify({
            tipo: "errore",
            messaggio: "Account sospeso fino al " +
              new Date(utenteDb.sospesoFino).toLocaleString("it-IT") +
              "."
          }));
          return;
        }

        stanzaAttuale = dati.stanza;
        nickname = utenteDb.nickname;
        mioAvatar = utenteDb.avatar || null;
        if (!stanze[stanzaAttuale]) stanze[stanzaAttuale] = { giocatoriOnline: {}, partite: {} };
        completaRientroLobby(stanze[stanzaAttuale], uid);
        stanze[stanzaAttuale].giocatoriOnline[socketId] = {
  uid,
  nickname,
  avatar: mioAvatar,
  tipoDispositivo,
  schermataPartita: false,
  partitaIdAttiva: null
};
        socket.send(JSON.stringify({ tipo: "lobbyEntrata", uid }));
        inviaConteggioStanze();
        const numeroOnlineUnici = presenzeUnicheStanza(stanze[stanzaAttuale]).length;

inviaAllaStanza(stanzaAttuale, {
  tipo: "online",
  numero: numeroOnlineUnici
});
        inviaListaPartite(stanzaAttuale);
        socket.send(JSON.stringify({ tipo: "statoPartitaPersonale", partitaAttiva: trovaPartitaAttivaPerUid(uid) }));
        return;
      }

      if (dati.tipo === "riprendiPartita") {
        if (!uid) { socket.send(JSON.stringify({ tipo: "sessioneScaduta" })); return; }
        const trovato = trovaPartita(dati.partitaId);
        if (!trovato) { socket.send(JSON.stringify({ tipo: "errore", messaggio: "Partita non trovata." })); return; }
        const { partita, nomeStanza } = trovato;
        stanzaAttuale = nomeStanza;
        const mioGiocatore = partita.giocatori[uid];
        if (!mioGiocatore) { socket.send(JSON.stringify({ tipo: "errore", messaggio: "Non fai parte di questa partita." })); return; }
        if (db) {
          try {
            const u = await caricaUtenteRealtimeLeggero(uid, mioGiocatore.nome);
            if (u) mioGiocatore.avatar = u.avatar || null;
          } catch (e) {}
        }
        const socketPrecedente = mioGiocatore.socket;
        if (socketPrecedente && socketPrecedente !== socket) {
          rimuoviPartecipanteMedia(partita, uid);
          if (socketPrecedente.readyState === WebSocket.OPEN) {
            socketPrecedente.send(JSON.stringify({ tipo: "sessioneSostituita", messaggio: "La partita è stata aperta in un'altra scheda o dispositivo." }));
            socketPrecedente.close(4001, "Sessione sostituita");
          }
        }
        mioGiocatore.socket = socket;
        mioGiocatore.tipoDispositivo = tipoDispositivo;
        nickname = mioGiocatore.nome; mioAvatar = mioGiocatore.avatar || null;

        if (!stanze[stanzaAttuale]) stanze[stanzaAttuale] = { giocatoriOnline: {}, partite: {} };
        completaRientroLobby(stanze[stanzaAttuale], uid);
        stanze[stanzaAttuale].giocatoriOnline[socketId] = {
  uid,
  nickname,
  avatar: mioAvatar,
  tipoDispositivo,
  schermataPartita: true,
  partitaIdAttiva: partita.id
};
        inviaConteggioStanze();

        if (partita.mediaAttiva === true) socket.send(JSON.stringify({ tipo: "configMedia", configurazioneIce: configurazioneIcePerClient() }));

        if (partita.fase === "determinazione_ordine") {
          socket.send(JSON.stringify({
            tipo: "statoDeterminazione",
            giocatori: (partita.ordineDeterminazione || []).map(u2 => ({ uid: u2, nome: partita.giocatori[u2] ? partita.giocatori[u2].nome : "?", avatar: partita.giocatori[u2] ? (partita.giocatori[u2].avatar || null) : null, risultato: partita.risultatiDeterminazione && partita.risultatiDeterminazione[u2] != null ? partita.risultatiDeterminazione[u2] : null })),
            turnoInCorsoUid: partita.turnoInCorsoDeterminazione || null,
            gruppoSpareggioAttuale: partita.gruppoSpareggioAttuale || null,
            tempoInizioTurno: partita.tempoInizioTurno || Date.now(),
            durataMossaMs: millisecondiMossa(partita), tempoResiduoMs: tempoResiduoVisibileMs(partita),
            classificata: partita.classificata !== false,
            chatAttiva: partita.chatAttiva !== false,
            mediaAttiva: partita.mediaAttiva === true
          }));
        } else {
          socket.send(JSON.stringify({
            tipo: "statoPartita",
            giocatori: costruisciStatoGiocatori(partita),
            turnoDiId: partita.ordineGiocatori[partita.turnoAttuale],
            punteggiOrdineIniziale: partita.punteggiOrdineIniziale || null,
            tempoInizioTurno: partita.tempoInizioTurno || null,
            durataMossaMs: millisecondiMossa(partita), tempoResiduoMs: tempoResiduoVisibileMs(partita),
            scadenzaTurno: partita.scadenzaTurno || null,
            tiriEffettuatiNelTurno: Number(partita.tiriEffettuatiNelTurno || 0),
            tiriConsentitiNelTurno: Number(partita.tiriConsentitiNelTurno || 1),
            chatAttiva: partita.chatAttiva !== false,
            mediaAttiva: partita.mediaAttiva === true
          }));
        }
        return;
      }

      if (dati.tipo === "creaPartita") {
        if (!stanzaAttuale || !uid) return;
        if (trovaPartitaAttivaPerUid(uid)) { socket.send(JSON.stringify({ tipo: "errore", messaggio: "Fai già parte di una partita attiva." })); return; }
        const mediaAttiva = dati.mediaAttiva === true;
        if (mediaAttiva && dati.mediaConsenso !== true) {
          const requisitoMedia = tipoDispositivo === "cellulare" ? "il microfono" : "webcam e microfono";
          socket.send(JSON.stringify({ tipo: "errore", messaggio: `Per creare questo tavolo devi prima autorizzare ${requisitoMedia}.` }));
          return;
        }
        const partitaId = "p" + Date.now() + Math.floor(Math.random() * 1000);
        const max = parseInt(dati.maxGiocatori);
        const nuovaPartita = {
          id: partitaId, creatore: nickname, creatoDa: uid, tempo: "15", modalita: dati.modalita, classificata: dati.classificata !== false,
          maxGiocatori: (!max || max < 2 || max > 8 ? 2 : max),
          chatAttiva: dati.chatAttiva !== false,
          mediaAttiva,
          fase: "attesa_giocatori",
          giocatori: { [uid]: { nome: nickname, avatar: mioAvatar, posizione: 0, socket, tipoDispositivo, turniSaltati: 0, tentativiAutomaticiConsecutivi: 0, tiriRealiEffettuati: 0 } },
          ordineGiocatori: [uid], turnoAttuale: 0, iniziata: false, elaborandoTiro: false, animazioneTiroInCorso: false,
          tiriEffettuatiNelTurno: 0, tiriConsentitiNelTurno: 1,
          invitati: dati.modalita === "privata" ? { [uid]: true } : null, timerTurno: null, tempoInizioTurno: null,
          coppieAudioApprovate: new Set(),
          partecipantiMediaPronti: new Set(),
          partecipantiMediaInfo: new Map()
        };
        stanze[stanzaAttuale].partite[partitaId] = nuovaPartita;

        // La Lobby vede subito il nuovo tavolo; Firebase resta la fonte persistente.
        inviaListaPartite(stanzaAttuale);
        inviaConteggioStanze();

        try {
          await salvaPartita({ ...nuovaPartita, stanza: stanzaAttuale });
        } catch (erroreSalvataggio) {
          delete stanze[stanzaAttuale].partite[partitaId];
          inviaListaPartite(stanzaAttuale);
          inviaConteggioStanze();
          console.error("Errore creazione partita:", erroreSalvataggio.message);
          socket.send(JSON.stringify({ tipo: "errore", messaggio: "Non è stato possibile creare la partita. Riprova." }));
          return;
        }

        return;
      }

      if (dati.tipo === "entraPartita") {
        if (!stanzaAttuale || !uid) return;
        const partita = stanze[stanzaAttuale].partite[dati.id];
        if (!partita) return;
        if (partita.fase !== "attesa_giocatori" || partita.iniziata === true) { socket.send(JSON.stringify({ tipo: "errore", messaggio: "Questa partita è già iniziata." })); return; }
        if (partita.giocatori[uid]) return;
        if (trovaPartitaAttivaPerUid(uid)) { socket.send(JSON.stringify({ tipo: "errore", messaggio: "Fai già parte di un'altra partita." })); return; }
        if (await partitaContieneUtenteBloccato(partita, uid)) {
          socket.send(JSON.stringify({
            tipo: "errore",
            messaggio: "Non puoi entrare in una partita che contiene un giocatore con cui è attivo un blocco."
          }));
          return;
        }
        if (Object.keys(partita.giocatori).length >= partita.maxGiocatori) return;
        if (partita.modalita === "privata") { socket.send(JSON.stringify({ tipo: "errore", messaggio: "Questa è una partita privata: puoi entrare solo se il creatore ti invita direttamente." })); return; }
        if (partita.mediaAttiva === true && dati.mediaConsenso !== true) {
          const requisitoMedia = tipoDispositivo === "cellulare" ? "il microfono" : "webcam e microfono";
          socket.send(JSON.stringify({ tipo: "errore", messaggio: `Per entrare in questo tavolo devi autorizzare ${requisitoMedia}.` }));
          return;
        }
        partita.giocatori[uid] = { nome: nickname, avatar: mioAvatar, posizione: 0, socket, tipoDispositivo, turniSaltati: 0, tentativiAutomaticiConsecutivi: 0, tiriRealiEffettuati: 0 };
        partita.ordineGiocatori.push(uid);

        // Aggiornamento visivo immediato; se Firebase fallisce facciamo rollback.
        inviaListaPartite(stanzaAttuale);
        inviaConteggioStanze();

        try {
          await aggiornaStatoPartita(partita.id, {
            giocatori: preparaGiocatoriPerFirebase(partita.giocatori),
            ordineGiocatori: partita.ordineGiocatori
          });
        } catch (erroreSalvataggio) {
          delete partita.giocatori[uid];
          partita.ordineGiocatori = partita.ordineGiocatori.filter(id => id !== uid);
          inviaListaPartite(stanzaAttuale);
          inviaConteggioStanze();
          console.error("Errore ingresso partita:", erroreSalvataggio.message);
          socket.send(JSON.stringify({ tipo: "errore", messaggio: "Non è stato possibile entrare nella partita. Riprova." }));
          return;
        }

        if (Object.keys(partita.giocatori).length === partita.maxGiocatori) {
          await avviaPartitaAutomaticamente(partita);
        }

        return;
      }

      if (dati.tipo === "invitaPartita") {
        if (!uid) return;
        const trovato = trovaPartita(dati.partitaId);
        if (!trovato) return;
        const { partita, nomeStanza } = trovato;
        if (partita.fase !== "attesa_giocatori" || partita.iniziata === true) { socket.send(JSON.stringify({ tipo: "errore", messaggio: "Questa partita è già iniziata." })); return; }
        if (partita.creatoDa !== uid) { socket.send(JSON.stringify({ tipo: "errore", messaggio: "Solo il creatore della partita può invitare altri giocatori." })); return; }
        if (partita.modalita !== "privata") return;
        if (Object.keys(partita.giocatori).length >= partita.maxGiocatori) { socket.send(JSON.stringify({ tipo: "errore", messaggio: "La partita è già al completo." })); return; }
        const destinatarioUid = dati.destinatarioUid;
        if (!destinatarioUid || destinatarioUid === uid || partita.giocatori[destinatarioUid]) return;
        if (await sonoBloccatiTraLoro(uid, destinatarioUid)) {
          socket.send(JSON.stringify({
            tipo: "errore",
            messaggio: "Non puoi invitare questo giocatore perché tra voi è attivo un blocco."
          }));
          return;
        }
        const stanzaOggetto = stanze[nomeStanza];
        if (!stanzaOggetto) return;
        const socketIdDestinatario = Object.keys(stanzaOggetto.giocatoriOnline).find(sid => stanzaOggetto.giocatoriOnline[sid].uid === destinatarioUid);
        if (!socketIdDestinatario) { socket.send(JSON.stringify({ tipo: "errore", messaggio: "Questo giocatore non è più online in questa stanza." })); return; }
        if (!partita.invitati) partita.invitati = {};
        partita.invitati[destinatarioUid] = true;
        const socketDestinatario = socketsPerId[socketIdDestinatario];
        const nomeDestinatario = stanzaOggetto.giocatoriOnline[socketIdDestinatario].nickname;
        if (socketDestinatario && socketDestinatario.readyState === WebSocket.OPEN) socketDestinatario.send(JSON.stringify({ tipo: "invitoRicevuto", partitaId: partita.id, stanza: nomeStanza, daUid: uid, daNome: nickname, mediaAttiva: partita.mediaAttiva === true }));
        if (db) db.ref("utenti/" + destinatarioUid + "/notifiche").push({ tipo: "invitoPartita", testo: `${nickname} ti ha invitato a giocare nella stanza ${nomeStanza}`, data: Date.now(), letta: false, daUid: uid, daNome: nickname, stanza: nomeStanza, partitaId: partita.id }).catch(() => {});
        socket.send(JSON.stringify({ tipo: "invitoInviato", destinatarioUid, destinatarioNome: nomeDestinatario }));
        return;
      }

      if (dati.tipo === "rispostaInvito") {
        if (!uid) return;
        const trovato = trovaPartita(dati.partitaId);
        if (!trovato) return;
        const { partita, nomeStanza } = trovato;
        if (!partita.invitati || !partita.invitati[uid]) return;
        if (!dati.accettato) {
          delete partita.invitati[uid];
          const hostGiocatore = partita.giocatori[partita.creatoDa];
          if (hostGiocatore && hostGiocatore.socket && hostGiocatore.socket.readyState === WebSocket.OPEN) hostGiocatore.socket.send(JSON.stringify({ tipo: "invitoRifiutato", destinatarioNome: nickname }));
          return;
        }
        if (partita.fase !== "attesa_giocatori" || partita.iniziata === true) { socket.send(JSON.stringify({ tipo: "errore", messaggio: "Questa partita è già iniziata." })); return; }
        if (partita.mediaAttiva === true && dati.mediaConsenso !== true) {
          const requisitoMedia = tipoDispositivo === "cellulare" ? "il microfono" : "webcam e microfono";
          socket.send(JSON.stringify({ tipo: "errore", messaggio: `Per accettare questo invito devi autorizzare ${requisitoMedia}.` }));
          return;
        }
        if (partita.giocatori[uid]) return;
        if (trovaPartitaAttivaPerUid(uid)) { socket.send(JSON.stringify({ tipo: "errore", messaggio: "Fai già parte di un'altra partita." })); return; }
        if (await partitaContieneUtenteBloccato(partita, uid)) {
          delete partita.invitati[uid];
          socket.send(JSON.stringify({
            tipo: "errore",
            messaggio: "Non puoi entrare: nella partita è presente un giocatore con cui è attivo un blocco."
          }));
          return;
        }
        if (Object.keys(partita.giocatori).length >= partita.maxGiocatori) { socket.send(JSON.stringify({ tipo: "errore", messaggio: "La partita si è già riempita." })); return; }
        stanzaAttuale = nomeStanza;
        partita.giocatori[uid] = { nome: nickname, avatar: mioAvatar, posizione: 0, socket, tipoDispositivo, turniSaltati: 0, tentativiAutomaticiConsecutivi: 0, tiriRealiEffettuati: 0 };
        partita.ordineGiocatori.push(uid);

        inviaListaPartite(nomeStanza);
        inviaConteggioStanze();

        try {
          await aggiornaStatoPartita(partita.id, {
            giocatori: preparaGiocatoriPerFirebase(partita.giocatori),
            ordineGiocatori: partita.ordineGiocatori
          });
        } catch (erroreSalvataggio) {
          delete partita.giocatori[uid];
          partita.ordineGiocatori = partita.ordineGiocatori.filter(id => id !== uid);
          inviaListaPartite(nomeStanza);
          inviaConteggioStanze();
          console.error("Errore accettazione invito:", erroreSalvataggio.message);
          socket.send(JSON.stringify({ tipo: "errore", messaggio: "Non è stato possibile entrare nella partita. Riprova." }));
          return;
        }

        delete partita.invitati[uid];

        if (Object.keys(partita.giocatori).length === partita.maxGiocatori) {
          await avviaPartitaAutomaticamente(partita);
        }

        return;
      }

      if (dati.tipo === "eliminaPartita") {
        if (!stanzaAttuale || !uid) return;
        const idDaEliminare = Object.keys(stanze[stanzaAttuale].partite).find(pid => stanze[stanzaAttuale].partite[pid].creatoDa === uid);
        if (!idDaEliminare) { socket.send(JSON.stringify({ tipo: "errore", messaggio: "Non hai nessuna partita da eliminare." })); return; }
        await rimuoviPartita(stanzaAttuale, idDaEliminare);
        inviaListaPartite(stanzaAttuale);
        return;
      }

      if (dati.tipo === "chat") {
        if (!stanzaAttuale) return;
        if (typeof dati.testo !== "string") return;
        const testo = pulisciTesto(dati.testo, 300);
        if (testo.length === 0) return;
        try {
          await registraLogChat({
            uid,
            nome: nickname,
            testo,
            ambito: "lobby",
            stanza: stanzaAttuale
          });
        } catch (erroreLog) {
          console.error("Errore salvataggio log chat Lobby:", erroreLog.message);
        }

        await inviaChatLobbyFiltrata(
          stanzaAttuale,
          uid,
          { tipo: "chat", uid, nome: nickname, testo }
        );
        return;
      }

      if (dati.tipo === "chatPartita") {
        if (!uid) return;
        if (typeof dati.testo !== "string") return;
        const testo = pulisciTesto(dati.testo, 300);
        if (!testo) return;
        const trovato = trovaPartita(dati.partitaId);
        if (!trovato) return;
        const partita = trovato.partita;
        if (partita.chatAttiva === false) { socket.send(JSON.stringify({ tipo: "errore", messaggio: "La chat è disattivata in questa partita." })); return; }
        const mittente = partita.giocatori[uid];
        if (!mittente || mittente.socket !== socket) return;
        try {
          await registraLogChat({
            uid,
            nome: mittente.nome,
            testo,
            ambito: "partita",
            stanza: trovato.nomeStanza,
            partitaId: partita.id
          });
        } catch (erroreLog) {
          console.error("Errore salvataggio log chat Partita:", erroreLog.message);
        }

        await inviaChatPartitaFiltrata(
          partita,
          uid,
          { tipo: "chatPartita", nome: mittente.nome, testo }
        );
        return;
      }

      if (dati.tipo === "tiraDeterminazione") {
        if (!uid) return;
        const trovato = trovaPartita(dati.partitaId);
        if (!trovato) return;
        const { partita, nomeStanza } = trovato;
        if (partita.fase !== "determinazione_ordine") return;
        if (!partita.giocatori[uid] || partita.giocatori[uid].socket !== socket) return;
        if (partita.turnoInCorsoDeterminazione !== uid) { socket.send(JSON.stringify({ tipo: "errore", messaggio: "Non è il tuo turno per tirare." })); return; }
        if (partita.scadenzaTurno && Date.now() >= partita.scadenzaTurno) return;
        if (partita.giocatori[uid]) partita.giocatori[uid].tentativiAutomaticiConsecutivi = 0;
        await eseguiTiroDeterminazionePerGiocatore(partita, nomeStanza, uid, false);
        return;
      }

      if (dati.tipo === "tiraDadi") {
        if (!uid) return;
        const trovato = trovaPartita(dati.partitaId);
        if (!trovato) return;
        const { partita, nomeStanza } = trovato;
        if (partita.fase !== "in_corso") return;
        if (!partita.giocatori[uid] || partita.giocatori[uid].socket !== socket) return;
        if (partita.ordineGiocatori[partita.turnoAttuale] !== uid) {
          socket.send(JSON.stringify({ tipo: "errore", messaggio: "Non è il tuo turno!" }));
          return;
        }
        if (partita.scadenzaTurno && Date.now() >= partita.scadenzaTurno) return;
        if (partita.giocatori[uid]) partita.giocatori[uid].tentativiAutomaticiConsecutivi = 0;
        await eseguiTiroDadiPerGiocatore(partita, nomeStanza, uid, false);
        return;
      }

      if (dati.tipo === "abbandonaPartita") {
        if (!uid) return;
        const trovato = trovaPartita(dati.partitaId);
        if (!trovato) return;
        const { partita, nomeStanza } = trovato;
        if (!partita.giocatori[uid] || partita.giocatori[uid].socket !== socket) return;
        rimuoviPartecipanteMedia(partita, uid);

        if (partita.fase === "attesa_giocatori") {
          await esciDaPartitaInAttesa(partita, nomeStanza, uid);
          return;
        }

        if (partita.fase === "determinazione_ordine") {
          const eraIlSuoTurnoDiTirare = partita.turnoInCorsoDeterminazione === uid;
          fermaTimerTurno(partita);
          rimuoviGiocatoreDaDeterminazione(partita, uid);
          const restanti = Object.keys(partita.giocatori);
          if (restanti.length <= 1) {
            await rimuoviPartita(nomeStanza, partita.id);
          } else {
            if (eraIlSuoTurnoDiTirare) partita.turnoInCorsoDeterminazione = null;
            await avanzaDeterminazione(partita, nomeStanza);
          }
          inviaListaPartite(nomeStanza);
          inviaConteggioStanze();
          return;
        }

        // ===== PARTITA IN CORSO =====
        const eraLuiIlGiocatoreAttivo = partita.ordineGiocatori[partita.turnoAttuale] === uid;
        const idGiocatoreAttivoPrimaDiRimuovere = eraLuiIlGiocatoreAttivo ? null : partita.ordineGiocatori[partita.turnoAttuale];
        const elencoPartecipantiOriginali = partita.ordineGiocatori.map(id => ({ uid: id, nome: partita.giocatori[id] ? partita.giocatori[id].nome : "?" }));
        const nomeUscente = partita.giocatori[uid].nome;

        delete partita.giocatori[uid];
        partita.ordineGiocatori = partita.ordineGiocatori.filter(id => id !== uid);
        const restanti = Object.keys(partita.giocatori);

        if (restanti.length === 0) {
          await rimuoviPartita(nomeStanza, partita.id);
          inviaListaPartite(nomeStanza);
          inviaConteggioStanze();
          return;
        }

        if (!eraLuiIlGiocatoreAttivo) {
          const nuovoIndice = partita.ordineGiocatori.indexOf(idGiocatoreAttivoPrimaDiRimuovere);
          partita.turnoAttuale = nuovoIndice >= 0 ? nuovoIndice : 0;
        } else if (partita.turnoAttuale >= partita.ordineGiocatori.length) {
          partita.turnoAttuale = 0;
        }

        if (restanti.length === 1 && partita.iniziata) {
          const vincitoreId = restanti[0];
          const vincitoreNome = partita.giocatori[vincitoreId].nome;
          const statoGiocatori = costruisciStatoGiocatori(partita);
          inviaEventoOca(partita, { tipo: "statoPartita", giocatori: statoGiocatori, turnoDiId: vincitoreId, vittoria: true, vincitore: vincitoreNome, messaggi: [nomeUscente + " ha abbandonato la partita."] });
          await rimuoviPartita(nomeStanza, partita.id);
          await concludiPartita(partita, vincitoreId, nomeStanza, elencoPartecipantiOriginali);
        } else {
          if (eraLuiIlGiocatoreAttivo) {
            partita.tiriEffettuatiNelTurno = 0;
            partita.tiriConsentitiNelTurno = 1;
            partita.animazioneTiroInCorso = false;
            avviaTimerTurno(partita, nomeStanza);
          }
          const idAttuale = partita.ordineGiocatori[partita.turnoAttuale];
          const statoGiocatori = costruisciStatoGiocatori(partita);
          inviaEventoOca(partita, {
            tipo: "statoPartita", giocatori: statoGiocatori, turnoDiId: idAttuale,
            messaggi: [nomeUscente + " ha abbandonato la partita."],
            tempoInizioTurno: partita.tempoInizioTurno || null,
            scadenzaTurno: partita.scadenzaTurno || null,
            durataMossaMs: millisecondiMossa(partita), tempoResiduoMs: tempoResiduoVisibileMs(partita),
            tiriEffettuatiNelTurno: partita.tiriEffettuatiNelTurno,
            tiriConsentitiNelTurno: partita.tiriConsentitiNelTurno
          });
          await aggiornaStatoPartita(partita.id, {
            giocatori: preparaGiocatoriPerFirebase(partita.giocatori),
            ordineGiocatori: partita.ordineGiocatori,
            turnoAttuale: partita.turnoAttuale,
            tiriEffettuatiNelTurno: partita.tiriEffettuatiNelTurno,
            tiriConsentitiNelTurno: partita.tiriConsentitiNelTurno,
            tempoInizioTurno: partita.tempoInizioTurno || null,
            scadenzaTurno: partita.scadenzaTurno || null,
            iniziata: partita.iniziata
          });
        }

        inviaListaPartite(nomeStanza);
        inviaConteggioStanze();
        return;
      }

    } catch (erroreInterno) {
      console.error("Errore nella gestione di un messaggio:", erroreInterno);
    }
  });

socket.on("close", async () => {
  try {
    if (socketSpettatore) {
      delete socketsPerId[socketId];
      spettatori.esci(socket);
      return;
    }

    for (const modulo of giochiDaTavolo) {
      if (await modulo.chiudiSocket(socketId, socket)) {
        delete socketsPerId[socketId];
        return;
      }
    }

    // Se questa connessione appartiene alla Dama, la pulizia viene eseguita dal
    // modulo Dama e non entra nella gestione delle stanze del Gioco dell'Oca.
    if (await damaChiudiSocket(socketId, socket)) {
      delete socketsPerId[socketId];
      return;
    }

    delete socketsPerId[socketId];

    if (!stanzaAttuale || !stanze[stanzaAttuale]) return;

    const nomeStanza = stanzaAttuale;

    // Rimuove esclusivamente questa connessione.
    delete stanze[nomeStanza].giocatoriOnline[socketId];

    // Aggiorna subito la presenza, prima di qualsiasi await su Firebase.
    inviaConteggioStanze();

    // Rimuove il socket dal roster media. Nelle partite in corso il giocatore
    // resta al tavolo e potrà riconnettersi; in attesa viene invece alzato.
    const partite = stanze[nomeStanza].partite;

    for (const pid in partite) {
      const partita = partite[pid];
      const giocatore = partita.giocatori[uid];
      if (!giocatore) continue;
      if (giocatore.socket && giocatore.socket !== socket) continue;
      rimuoviPartecipanteMedia(partita, uid);

      if (partita.fase === "attesa_giocatori") {
        await esciDaPartitaInAttesa(partita, nomeStanza, uid);
      } else {
        giocatore.socket = null;
      }
    }

    inviaListaPartite(nomeStanza);
    inviaConteggioStanze();

  } catch (erroreInterno) {
    console.error(
      "Errore nella chiusura di una connessione:",
      erroreInterno
    );
  }
});

});

server.listen(PORT, () => {
  console.log("Server avviato sulla porta " + PORT);
  ripristinaPartiteDaFirebase()
    .then(() => damaRipristinaPartiteDaFirebase())
    .then(async () => {
      for (const modulo of giochiDaTavolo) await modulo.ripristinaPartiteDaFirebase();
    })
    .then(() => {
      databasePronto = Boolean(db);
    })
    .catch((errore) => {
      databasePronto = false;
      console.error("Errore ripristino partite da Firebase:", errore.message);
    });
});
