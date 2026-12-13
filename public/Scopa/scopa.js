"use strict";

const origineConfigurata = typeof window.GIOCO_SERVER_URL === "string" ? window.GIOCO_SERVER_URL.trim() : "";
const hostLocale = window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1" || window.location.hostname === "[::1]";
const paginaSulServerUfficiale = window.location.hostname === "api.giochisocieta.com";
const ORIGINE_SERVER = (origineConfigurata || ((hostLocale || paginaSulServerUfficiale)
  ? window.location.origin
  : "https://api.giochisocieta.com")).replace(/\/$/, "");
const URL_WEBSOCKET = ORIGINE_SERVER.replace(/^http:/, "ws:").replace(/^https:/, "wss:");

const params = new URLSearchParams(window.location.search);
const spettatore = window.SpettatoreGioco;
const partitaId = params.get("partita") || params.get("id") || "";
const stanza = params.get("stanza") || "BAR";
const CHIAVE_TOKEN_AUTH = "giochiSocietaAuthToken";

let socket = null;
let timerRiconnessione = null;
let paginaInChiusura = false;
let mioUid = null;
let mioColore = null;
let messaggiChatNonLetti = 0;
let graficaCaricata = false;
let statoInizialeRicevuto = false;
let timerMassimoCaricamento = null;
let percentualeCaricamento = 10;
let presentazioneSfidaAperta = false;
let timerChiusuraPresentazioneSfida = null;
let avvisoTempoChiave = "";
let mossaInAttesa = false;
let timerMossaInAttesa = null;
let vittoriaMostrata = false;
function coloreValido(colore) {
  return colore === "nero" || colore === "bianco";
}

function avversarioDi(colore) {
  return colore === "nero" ? "bianco" : colore === "bianco" ? "nero" : null;
}

function coloreUtenteDaPartita(partita = stato) {
  const scheda = mioUid && partita?.giocatori ? partita.giocatori[mioUid] : null;
  if (scheda && coloreValido(scheda.colore)) return scheda.colore;
  return coloreValido(mioColore) ? mioColore : null;
}

function sincronizzaIdentitaDaPartita(partita, coloreFallback = null) {
  const canonico = coloreUtenteDaPartita(partita);
  if (canonico) {
    if (mioColore && mioColore !== canonico) {
      console.warn("Scopa: colore locale corretto dal colore canonico della partita", {
        precedente: mioColore,
        corretto: canonico,
        uid: mioUid
      });
    }
    mioColore = canonico;
    return canonico;
  }
  if (coloreValido(coloreFallback)) {
    mioColore = coloreFallback;
    return mioColore;
  }
  return null;
}

/* =========================================================
   STATO
   ========================================================= */

let stato = { id: partitaId, stanza, fase: "attesa_giocatori", giocatori: {}, numeroMossa: 0, scopa: null };
let attesaSnapshot = true;
let cartaScelta = null;
let cartePrese = [];

/* =========================================================
   TOKEN / SOCKET
   ========================================================= */

function tokenAutenticazione() {
  try {
    const hash = new URLSearchParams(location.hash.replace(/^#/, ""));
    const daUrl = hash.get("auth_token");
    if (daUrl) {
      sessionStorage.setItem(CHIAVE_TOKEN_AUTH, daUrl);
      hash.delete("auth_token");
      history.replaceState(null, "", location.pathname + location.search + (hash.toString() ? "#" + hash.toString() : ""));
      return daUrl;
    }
    return sessionStorage.getItem(CHIAVE_TOKEN_AUTH) || "";
  } catch (_) {
    return "";
  }
}

function inviaSocket(dati) {
  if (spettatore && dati.tipo !== "spettatore_entra") return false;
  if (!socket || socket.readyState !== WebSocket.OPEN) return false;
  try {
    const token = tokenAutenticazione();
    socket.send(JSON.stringify(token ? { ...dati, token } : dati));
    return true;
  } catch (errore) {
    console.error("Invio WebSocket non riuscito:", errore);
    return false;
  }
}

function impostaStatoConnessione(disconnesso) {
  const banner = document.getElementById("banner-disconnesso");
  if (banner) banner.classList.toggle("nascosto", !disconnesso);
  document.body.classList.toggle("disconnesso", disconnesso);
}

/* =========================================================
   CARICAMENTO
   ========================================================= */

function aggiornaCaricamento(testo, percentuale) {
  const testoEl = document.getElementById("caricamento-testo");
  const barra = document.getElementById("caricamento-progress-bar");
  const progresso = document.getElementById("caricamento-progress");
  if (testoEl && testo) testoEl.textContent = testo;
  if (Number.isFinite(percentuale)) {
    percentualeCaricamento = Math.max(percentualeCaricamento, Math.max(0, Math.min(100, percentuale)));
    if (barra) barra.style.width = percentualeCaricamento + "%";
    if (progresso) progresso.setAttribute("aria-valuenow", String(percentualeCaricamento));
  }
}

function terminaCaricamento(testoFinale) {
  const overlay = document.getElementById("overlay-caricamento");
  if (!overlay || overlay.classList.contains("caricamento-finito")) return;
  aggiornaCaricamento(testoFinale || "Partita pronta", 100);
  document.body.classList.remove("caricamento-in-corso");
  if (timerMassimoCaricamento) {
    clearTimeout(timerMassimoCaricamento);
    timerMassimoCaricamento = null;
  }
  setTimeout(() => overlay.classList.add("caricamento-finito"), 180);
}

function verificaFineCaricamento() {
  if (graficaCaricata && statoInizialeRicevuto) terminaCaricamento();
}

function segnalaGraficaCaricata() {
  graficaCaricata = true;
  aggiornaCaricamento(statoInizialeRicevuto ? "Partita pronta" : "Connessione alla partita…", statoInizialeRicevuto ? 100 : 55);
  verificaFineCaricamento();
}

function segnalaStatoInizialeRicevuto() {
  if (statoInizialeRicevuto) return;
  statoInizialeRicevuto = true;
  aggiornaCaricamento(graficaCaricata ? "Partita pronta" : "Caricamento tavola…", graficaCaricata ? 100 : 85);
  verificaFineCaricamento();
}

/* =========================================================
   NOTIFICHE / FLASH
   ========================================================= */

function mostraNotificaGioco(testo) {
  const contenitore = document.getElementById("contenitore-notifiche-gioco");
  if (!contenitore) {
    console.error(testo);
    return;
  }
  const toast = document.createElement("div");
  toast.className = "notifica-toast-gioco";
  toast.textContent = testo;
  contenitore.appendChild(toast);
  setTimeout(() => toast.remove(), 5000);
}

let timerFlashMessaggio = null;
function mostraMessaggioGiocoGrande(testo, opzioni = {}) {
  const overlay = document.getElementById("flash-messaggio-gioco");
  const titolo = document.getElementById("flash-titolo-gioco");
  const dettaglio = document.getElementById("flash-dettaglio-gioco");
  const icona = document.getElementById("flash-icona-gioco");
  if (!overlay || !titolo || !testo) return;

  clearTimeout(timerFlashMessaggio);
  titolo.textContent = testo;

  if (dettaglio) {
    dettaglio.textContent = opzioni.dettaglio || "";
    dettaglio.hidden = !opzioni.dettaglio;
  }
  if (icona) {
    icona.textContent = opzioni.icona || "";
    icona.hidden = !opzioni.icona;
  }

  const durata = Math.max(900, Number(opzioni.durata) || 2200);
  overlay.style.setProperty("--durata-flash-gioco", durata + "ms");
  overlay.classList.remove("visibile");
  void overlay.offsetWidth;
  overlay.classList.add("visibile");
  timerFlashMessaggio = setTimeout(() => overlay.classList.remove("visibile"), durata);
}

/* =========================================================
   AUDIO
   ========================================================= */

let suoniAttivi = true;
try { suoniAttivi = localStorage.getItem("suoniAttivi") !== "off"; } catch (_) {}
let contestoAudio = null;
let interazioneUtenteRegistrata = false;

function ottieniContestoAudio() {
  if (!interazioneUtenteRegistrata) return null;
  if (!contestoAudio) {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    try { contestoAudio = new C(); } catch (_) { return null; }
  }
  if (contestoAudio.state === "suspended") {
    const p = contestoAudio.resume();
    if (p && typeof p.catch === "function") p.catch(() => {});
  }
  return contestoAudio;
}

function registraPrimaInterazioneAudio() {
  interazioneUtenteRegistrata = true;
  document.removeEventListener("pointerdown", registraPrimaInterazioneAudio, true);
  document.removeEventListener("keydown", registraPrimaInterazioneAudio, true);
  if (suoniAttivi) ottieniContestoAudio();
}

document.addEventListener("pointerdown", registraPrimaInterazioneAudio, { capture: true, passive: true });
document.addEventListener("keydown", registraPrimaInterazioneAudio, true);

function suonaTono(frequenza, durataMs, tipoOnda = "sine", volume = 0.1, ritardoMs = 0) {
  if (!suoniAttivi) return;
  const ctx = ottieniContestoAudio();
  if (!ctx) return;
  const inizio = ctx.currentTime + ritardoMs / 1000;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = tipoOnda;
  osc.frequency.setValueAtTime(frequenza, inizio);
  gain.gain.setValueAtTime(0, inizio);
  gain.gain.linearRampToValueAtTime(volume, inizio + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, inizio + durataMs / 1000);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(inizio);
  osc.stop(inizio + durataMs / 1000 + 0.02);
}

let fruscioCarte;
function suonaCarta(azione) {
  if (!suoniAttivi || document.hidden) return;
  const ctx = ottieniContestoAudio();
  if (!ctx) return;
  if (!fruscioCarte) {
    fruscioCarte = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * .5), ctx.sampleRate);
    const dati = fruscioCarte.getChannelData(0);
    for (let i = 0; i < dati.length; i++) dati[i] = Math.random() * 2 - 1;
  }
  // La carta scorre sul tavolo, poi il bordo tocca il piano con un colpo breve.
  function sfrega(ritardo, durata, frequenza, volume) {
    const suono = ctx.createBufferSource();
    suono.buffer = fruscioCarte;
    const filtro = ctx.createBiquadFilter();
    filtro.type = "bandpass";
    filtro.Q.value = .8;
    const ampiezza = ctx.createGain();
    const t = ctx.currentTime + ritardo;
    filtro.frequency.setValueAtTime(frequenza * (1 + Math.random() * .15), t);
    filtro.frequency.exponentialRampToValueAtTime(frequenza * .48, t + durata);
    ampiezza.gain.setValueAtTime(0, t);
    ampiezza.gain.linearRampToValueAtTime(volume, t + durata * .13);
    ampiezza.gain.exponentialRampToValueAtTime(.0001, t + durata);
    suono.connect(filtro).connect(ampiezza).connect(ctx.destination);
    suono.start(t, Math.random() * .15, durata);
  }
  if (azione === "raccolta") {
    sfrega(0, .28, 1800, .32);
    sfrega(.07, .21, 2900, .18);
    sfrega(.20, .09, 540, .4);
  } else if (azione === "distribuzione") {
    sfrega(0, .16, 3200, .16);
    sfrega(.09, .055, 820, .33);
  } else {
    sfrega(0, .17, 2200, .2);
    sfrega(.11, .08, 460, .55);
    sfrega(.115, .055, 3400, .18);
  }
}
function suonaTuoTurno() { suonaTono(660, 100, "sine", 0.04, 280); suonaTono(880, 120, "sine", 0.04, 380); }
function suonaVittoria() { suonaTono(523, 130, "sine", 0.13, 0); suonaTono(659, 130, "sine", 0.13, 130); suonaTono(784, 130, "sine", 0.13, 260); suonaTono(1047, 260, "sine", 0.14, 390); }
function suonaMessaggioChat() { suonaTono(740, 70, "sine", 0.08, 0); }
function suonaAvvisoTempo() { suonaTono(300, 90, "triangle", 0.14, 0); }

function toggleSuoni() { impostaSuoni(!suoniAttivi); }
function impostaSuoni(attivi) {
  suoniAttivi = !!attivi;
  try { localStorage.setItem("suoniAttivi", suoniAttivi ? "on" : "off"); } catch (_) {}
  if (suoniAttivi && interazioneUtenteRegistrata) ottieniContestoAudio();
  aggiornaTestoBottoneSuoni();
}
function aggiornaTestoBottoneSuoni() {
  window.MenuPartita.impostaInterruttore("btn-toggle-suoni", suoniAttivi);
}

/* =========================================================
   FULLSCREEN / LAYOUT
   ========================================================= */

function toggleFullscreen() {
  try {
    if (!document.fullscreenElement && !document.webkitFullscreenElement) {
      const elemento = document.documentElement;
      const richiesta = elemento.requestFullscreen || elemento.webkitRequestFullscreen || elemento.mozRequestFullScreen || elemento.msRequestFullscreen;
      if (!richiesta) {
        mostraNotificaGioco("Il tuo browser non supporta lo schermo intero.");
        return;
      }
      const risultato = richiesta.call(elemento);
      if (risultato && typeof risultato.catch === "function") risultato.catch(() => mostraNotificaGioco("Non è stato possibile attivare lo schermo intero."));
    } else {
      const esci = document.exitFullscreen || document.webkitExitFullscreen || document.mozCancelFullScreen || document.msExitFullscreen;
      if (esci) esci.call(document);
    }
  } catch (_) {
    mostraNotificaGioco("Errore durante l'attivazione dello schermo intero.");
  }
}

const aggiornaTestoBottoneFullscreen = window.MenuPartita.aggiornaSchermoIntero;

document.addEventListener("fullscreenchange", () => {
  aggiornaTestoBottoneFullscreen();
  aggiornaLayoutTabellone();
});
document.addEventListener("webkitfullscreenchange", () => {
  aggiornaTestoBottoneFullscreen();
  aggiornaLayoutTabellone();
});

function aggiornaLayoutTabellone() {
  const larghezza = window.visualViewport?.width || window.innerWidth;
  const altezza = window.visualViewport?.height || window.innerHeight;
  const comandiLaterali = altezza < 490 && larghezza > altezza;
  const tabletVideo = tipoDispositivoMediaLocale === "tablet" && mediaPartitaAttiva && larghezza < 900 && !comandiLaterali;
  const laterale = mediaPartitaAttiva && !clientCellulareAudioOnly && !tabletVideo && larghezza >= 600;
  const stile = document.documentElement.style;
  stile.setProperty("--altezza-reale", altezza + "px");
  const area = document.getElementById("area-tabellone");
  const mondo = document.getElementById("mondo-ruotato");
  mondo.style.width = larghezza + "px";
  mondo.style.height = altezza + "px";
  const video = Math.min(148, Math.round(altezza * .15));
  const sopra = tabletVideo ? video + 68 : 6;
  const sotto = 6;
  mondo.style.top = "calc(50% + " + ((sopra - sotto) / 2) + "px)";
  const naturale = Math.min(larghezza - 12, Math.max(270, altezza * 1.85));
  const ampiezza = window.VideochiamataDue.dimensiona(larghezza, naturale, laterale);
  area.style.width = ampiezza + "px";
  area.style.height = "calc(" + (altezza - sopra - sotto) + "px - env(safe-area-inset-top) - env(safe-area-inset-bottom))";
  stile.setProperty("--othello-larghezza-video", Math.round(video * 4 / 3) + "px");
  document.body.classList.toggle("othello-video-sopra", tabletVideo);
}
let timerDebounceResize = null;
function gestisciResize() {
  clearTimeout(timerDebounceResize);
  timerDebounceResize = setTimeout(aggiornaLayoutTabellone, 60);
}

function inizializzaGestioneLayout() {
  aggiornaLayoutTabellone();
  window.addEventListener("resize", gestisciResize);
  window.addEventListener("orientationchange", () => setTimeout(gestisciResize, 300));
  if (window.visualViewport) window.visualViewport.addEventListener("resize", gestisciResize);
  requestAnimationFrame(() => {
    aggiornaLayoutTabellone();
    segnalaGraficaCaricata();
  });
}

/* =========================================================
   VIDEOCHIAMATA DI TAVOLO — stessa logica del Gioco dell'Oca
   ========================================================= */

const mediaRichiestaDaLobby = params.get("media") === "1";

function rilevaTipoDispositivoMediaLocale() {
  const ua = String(navigator.userAgent || "");
  const ipadConUserAgentDesktop = navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
  if (ipadConUserAgentDesktop || /iPad/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))) return "tablet";
  if (/iPhone|iPod/i.test(ua) || (/Android/i.test(ua) && /Mobile/i.test(ua))) return "cellulare";
  return "computer";
}

const tipoDispositivoMediaLocale = rilevaTipoDispositivoMediaLocale();
const clientCellulareAudioOnly = tipoDispositivoMediaLocale === "cellulare";
document.body.classList.toggle("client-cellulare-audio-only", clientCellulareAudioOnly);
document.body.classList.toggle("client-tablet", tipoDispositivoMediaLocale === "tablet");
document.body.classList.toggle("client-computer", tipoDispositivoMediaLocale === "computer");
const schermoInteroDisponibile = document.fullscreenEnabled || document.webkitFullscreenEnabled;
document.body.classList.toggle("othello-tablet-schermo-intero", tipoDispositivoMediaLocale === "tablet" && !!schermoInteroDisponibile);

let mediaPartitaAttiva = false;
let flussoMediaLocale = null;
let avvioMediaInCorso = null;
let mediaProntoSegnalato = false;
let mediaRichiedeRiprovaManuale = false;
let puliziaMediaInCorso = false;
let connessioniPeer = {};
let elementiVideoRemoti = {};
let candidatiIceInAttesa = {};
let timerRiprovaPeer = {};
let timerDisconnessionePeer = {};
let partecipantiMediaPronti = new Set();
let partecipantiMediaInfo = new Map();
const nomiPartecipantiMedia = new Map();
let CONFIGURAZIONE_ICE = {
  iceServers: [
    { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302", "stun:stun2.l.google.com:19302"] }
  ],
  iceCandidatePoolSize: 4,
  bundlePolicy: "max-bundle"
};

const VINCOLI_AUDIO = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true
};

const VINCOLI_MEDIA = {
  audio: VINCOLI_AUDIO,
  video: {
    width: { ideal: 320, max: 640 },
    height: { ideal: 240, max: 480 },
    frameRate: { ideal: 15, max: 20 },
    facingMode: { ideal: "user" }
  }
};

function normalizzaTipoDispositivoMedia(tipo) {
  if (tipo === "cellulare" || tipo === "tablet" || tipo === "computer") return tipo;
  return "computer";
}

function descrittoreMediaPerUid(uid) {
  const salvato = partecipantiMediaInfo.get(uid);
  if (salvato) return salvato;
  const giocatore = giocatoriStato().find(g => g && g.uid === uid);
  const tipoDispositivo = normalizzaTipoDispositivoMedia(giocatore && giocatore.tipoDispositivo);
  return {
    uid,
    tipoDispositivo,
    videoDisponibile: tipoDispositivo !== "cellulare"
  };
}

function peerSupportaVideo(uid) {
  const info = descrittoreMediaPerUid(uid);
  return info.tipoDispositivo !== "cellulare" && info.videoDisponibile !== false;
}

function streamLocaleMediaPronto(stream) {
  if (!stream) return false;
  const audioVivo = stream.getAudioTracks().some(t => t.readyState === "live");
  if (!audioVivo) return false;
  if (clientCellulareAudioOnly) return true;
  return stream.getVideoTracks().some(t => t.readyState === "live");
}

function aspettaWebRtc(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function nomeErroreMediaPartita(errore) {
  return String(errore && errore.name ? errore.name : "");
}

function descriviErroreMediaPartita(errore) {
  const nome = nomeErroreMediaPartita(errore);
  if (nome === "NotAllowedError" || nome === "SecurityError" || nome === "PermissionDeniedError") {
    return clientCellulareAudioOnly
      ? "Permesso negato: abilita il microfono nelle impostazioni del browser."
      : "Permesso negato: abilita webcam e microfono nelle impostazioni del browser.";
  }
  if (nome === "NotFoundError" || nome === "DevicesNotFoundError") {
    return clientCellulareAudioOnly ? "Microfono non trovato." : "Webcam o microfono non trovati.";
  }
  if (nome === "NotReadableError" || nome === "TrackStartError") {
    return clientCellulareAudioOnly
      ? "Il microfono è occupato da un'altra app o scheda."
      : "Webcam o microfono sono occupati da un'altra app o scheda.";
  }
  if (nome === "OverconstrainedError" || nome === "ConstraintNotSatisfiedError") {
    return clientCellulareAudioOnly
      ? "Il dispositivo non supporta le impostazioni audio richieste."
      : "Il dispositivo non supporta le impostazioni video richieste.";
  }
  if (nome === "AbortError") {
    return clientCellulareAudioOnly
      ? "Apertura del microfono interrotta dal browser."
      : "Apertura di webcam o microfono interrotta dal browser.";
  }
  return clientCellulareAudioOnly ? "Microfono non disponibile." : "Webcam o microfono non disponibili.";
}

function aggiornaNomiPartecipanti(dati) {
  if (!dati || !Array.isArray(dati.giocatori)) return;
  dati.giocatori.forEach(giocatore => {
    const uidGiocatore = giocatore && (giocatore.id || giocatore.uid);
    if (!uidGiocatore) return;
    nomiPartecipantiMedia.set(uidGiocatore, giocatore.nome || "Giocatore");
    if (!partecipantiMediaInfo.has(uidGiocatore) && giocatore.tipoDispositivo) {
      const tipoDispositivo = normalizzaTipoDispositivoMedia(giocatore.tipoDispositivo);
      partecipantiMediaInfo.set(uidGiocatore, {
        uid: uidGiocatore,
        tipoDispositivo,
        videoDisponibile: tipoDispositivo !== "cellulare"
      });
    }
  });
  Object.entries(elementiVideoRemoti).forEach(([uidGiocatore, elementi]) => {
    if (elementi && elementi.didascalia) {
      elementi.didascalia.textContent = nomiPartecipantiMedia.get(uidGiocatore) || "Giocatore";
    }
  });
}

function aggiornaConfigurazioneIce(configurazione) {
  if (!configurazione || !Array.isArray(configurazione.iceServers)) return;
  const iceServers = configurazione.iceServers.slice(0, 6).filter(server => {
    const urls = Array.isArray(server && server.urls) ? server.urls : [server && server.urls];
    return urls.length > 0 && urls.every(url => typeof url === "string" && /^(stun|stuns|turn|turns):/i.test(url));
  }).map(server => ({
    urls: server.urls,
    ...(typeof server.username === "string" ? { username: server.username } : {}),
    ...(typeof server.credential === "string" ? { credential: server.credential } : {})
  }));
  if (iceServers.length) {
    CONFIGURAZIONE_ICE = {
      iceServers,
      iceCandidatePoolSize: 4,
      bundlePolicy: "max-bundle"
    };
  }
}

function aggiornaInterfacciaMedia(testo, errore) {
  const layoutMediaEraAttivo = document.body.classList.contains("media-partita");
  document.body.classList.toggle("media-partita", mediaPartitaAttiva);
  document.body.classList.toggle("client-cellulare-audio-only", clientCellulareAudioOnly);
  if (layoutMediaEraAttivo !== mediaPartitaAttiva) requestAnimationFrame(aggiornaLayoutTabellone);

  const pannello = document.getElementById("videochiamata");
  const statoTesto = document.getElementById("stato-media-connessione");
  if (pannello) pannello.classList.toggle("nascosto", !mediaPartitaAttiva);
  if (statoTesto) {
    statoTesto.textContent = testo || (mediaPartitaAttiva ? "Collegamento…" : "Non attiva");
    statoTesto.style.color = errore ? "#ff8a80" : "";
  }
  window.MenuPartita.impostaVideochiamata(mediaPartitaAttiva, clientCellulareAudioOnly, errore);
  aggiornaControlliMediaLocale();
}

function aggiornaControlliMediaLocale() {
  const tracciaAudio = flussoMediaLocale && flussoMediaLocale.getAudioTracks().find(t => t.readyState === "live");
  const tracciaVideo = flussoMediaLocale && flussoMediaLocale.getVideoTracks().find(t => t.readyState === "live");
  const btnMic = document.getElementById("btn-toggle-microfono-media");
  const btnCam = document.getElementById("btn-toggle-webcam-media");

  if (btnMic) {
    const acceso = !!(tracciaAudio && tracciaAudio.enabled);
    btnMic.disabled = !tracciaAudio;
    btnMic.textContent = acceso ? "🎙️" : "🔇";
    btnMic.setAttribute("aria-pressed", acceso ? "false" : "true");
    btnMic.setAttribute("aria-label", acceso ? "Disattiva microfono" : "Attiva microfono");
    btnMic.title = acceso ? "Disattiva microfono" : "Attiva microfono";
    btnMic.classList.toggle("media-spento", !!tracciaAudio && !acceso);
  }

  if (btnCam) {
    btnCam.hidden = clientCellulareAudioOnly;
    btnCam.setAttribute("aria-hidden", clientCellulareAudioOnly ? "true" : "false");
    if (!clientCellulareAudioOnly) {
      const acceso = !!(tracciaVideo && tracciaVideo.enabled);
      btnCam.disabled = !tracciaVideo;
      btnCam.textContent = acceso ? "📷" : "🚫";
      btnCam.setAttribute("aria-pressed", acceso ? "false" : "true");
      btnCam.setAttribute("aria-label", acceso ? "Disattiva webcam" : "Attiva webcam");
      btnCam.title = acceso ? "Disattiva webcam" : "Attiva webcam";
      btnCam.classList.toggle("media-spento", !!tracciaVideo && !acceso);
    }
  }

}

function toggleMicrofonoMedia() {
  const traccia = flussoMediaLocale && flussoMediaLocale.getAudioTracks().find(t => t.readyState === "live");
  if (!traccia) {
    mostraNotificaGioco(clientCellulareAudioOnly
      ? "Microfono non disponibile. Usa 'Riprova microfono'."
      : "Microfono non disponibile. Usa 'Riprova webcam e microfono'.");
    return;
  }
  traccia.enabled = !traccia.enabled;
  aggiornaControlliMediaLocale();
}

function toggleWebcamMedia() {
  if (clientCellulareAudioOnly) return;
  const traccia = flussoMediaLocale && flussoMediaLocale.getVideoTracks().find(t => t.readyState === "live");
  if (!traccia) {
    mostraNotificaGioco("Webcam non disponibile. Usa 'Riprova webcam e microfono'.");
    return;
  }
  traccia.enabled = !traccia.enabled;
  aggiornaControlliMediaLocale();
}

function impostaMediaPartitaAttiva(attiva) {
  if (attiva !== true) {
    mediaPartitaAttiva = false;
    mediaProntoSegnalato = false;
    mediaRichiedeRiprovaManuale = false;
    partecipantiMediaPronti.clear();
    partecipantiMediaInfo.clear();
    if (flussoMediaLocale) {
      const streamDaChiudere = flussoMediaLocale;
      flussoMediaLocale = null;
      streamDaChiudere.getTracks().forEach(traccia => {
        traccia.onended = null;
        try { traccia.stop(); } catch (e) {}
      });
    }
    Object.keys(connessioniPeer).forEach(chiudiConnessioneMedia);
    Object.values(timerRiprovaPeer).forEach(clearTimeout);
    Object.values(timerDisconnessionePeer).forEach(clearTimeout);
    timerRiprovaPeer = {};
    timerDisconnessionePeer = {};
    const locale = document.getElementById("video-locale");
    if (locale) locale.srcObject = null;
    aggiornaInterfacciaMedia("Non attiva", false);
    return;
  }

  mediaPartitaAttiva = true;
  if (mediaRichiedeRiprovaManuale) {
    aggiornaInterfacciaMedia(
      clientCellulareAudioOnly ? "Autorizzazione microfono da verificare" : "Autorizzazione o dispositivo da verificare",
      true
    );
    return;
  }
  aggiornaInterfacciaMedia(
    flussoMediaLocale ? "Collegata" : (clientCellulareAudioOnly ? "Avvio microfono…" : "Avvio webcam e microfono…"),
    false
  );
  gestisciPromessaWebRtc(inizializzaMediaPartita());
}

function segnalaMediaPronto() {
  if (!mediaPartitaAttiva || !flussoMediaLocale || mediaProntoSegnalato) return;
  if (!streamLocaleMediaPronto(flussoMediaLocale)) return;
  const videoDisponibile = !clientCellulareAudioOnly &&
    flussoMediaLocale.getVideoTracks().some(t => t.readyState === "live");
  if (inviaSocket({
    tipo: "mediaPronto",
    partitaId: stato.id || partitaId,
    attivo: true,
    tipoDispositivo: tipoDispositivoMediaLocale,
    videoDisponibile
  })) {
    mediaProntoSegnalato = true;
  }
}

function gestisciInterruzioneMediaLocale() {
  if (puliziaMediaInCorso || !flussoMediaLocale) return;
  if (streamLocaleMediaPronto(flussoMediaLocale)) return;

  const streamDaChiudere = flussoMediaLocale;
  flussoMediaLocale = null;
  streamDaChiudere.getTracks().forEach(traccia => {
    traccia.onended = null;
    try { if (traccia.readyState === "live") traccia.stop(); } catch (e) {}
  });
  mediaProntoSegnalato = false;
  mediaRichiedeRiprovaManuale = true;
  inviaSocket({ tipo: "mediaPronto", partitaId: stato.id || partitaId, attivo: false });
  partecipantiMediaPronti.delete(mioUid);
  partecipantiMediaInfo.delete(mioUid);
  Object.keys(connessioniPeer).forEach(chiudiConnessioneMedia);
  const locale = document.getElementById("video-locale");
  if (locale) locale.srcObject = null;
  aggiornaInterfacciaMedia(clientCellulareAudioOnly ? "Microfono scollegato" : "Webcam o microfono scollegati", true);
  const riprova = document.getElementById("btn-sblocca-media");
  if (riprova) {
    riprova.textContent = clientCellulareAudioOnly ? "Riprova microfono" : "Riprova webcam e microfono";
    riprova.classList.remove("nascosto");
  }
}

async function ottieniFlussoMediaRobusto() {
  const tentativiVincoli = clientCellulareAudioOnly
    ? [
        { audio: VINCOLI_AUDIO, video: false },
        { audio: { echoCancellation: true, noiseSuppression: true }, video: false },
        { audio: true, video: false }
      ]
    : [
        VINCOLI_MEDIA,
        { audio: { echoCancellation: true, noiseSuppression: true }, video: { facingMode: { ideal: "user" } } },
        { audio: true, video: true }
      ];
  let ultimoErrore = null;

  for (let indice = 0; indice < tentativiVincoli.length; indice++) {
    const vincoli = tentativiVincoli[indice];
    for (let tentativoOccupato = 0; tentativoOccupato < 3; tentativoOccupato++) {
      try {
        return await navigator.mediaDevices.getUserMedia(vincoli);
      } catch (errore) {
        ultimoErrore = errore;
        const nome = nomeErroreMediaPartita(errore);
        const vincoliTroppoStretti = nome === "OverconstrainedError" || nome === "ConstraintNotSatisfiedError";
        const dispositivoTemporaneamenteOccupato = nome === "NotReadableError" || nome === "TrackStartError" || nome === "AbortError";
        if (vincoliTroppoStretti) break;
        if (dispositivoTemporaneamenteOccupato && tentativoOccupato < 2) {
          await aspettaWebRtc(450 + tentativoOccupato * 550);
          continue;
        }
        throw errore;
      }
    }
  }
  throw ultimoErrore || new Error(clientCellulareAudioOnly
    ? "Impossibile aprire il microfono"
    : "Impossibile aprire webcam e microfono");
}

async function inizializzaMediaPartita() {
  if (!mediaPartitaAttiva || paginaInChiusura) return false;
  if (flussoMediaLocale && streamLocaleMediaPronto(flussoMediaLocale)) {
    segnalaMediaPronto();
    aggiornaControlliMediaLocale();
    return true;
  }
  if (avvioMediaInCorso) return avvioMediaInCorso;

  avvioMediaInCorso = (async () => {
    try {
      if (!window.isSecureContext || !navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== "function") {
        throw new DOMException("getUserMedia non disponibile", "NotSupportedError");
      }
      if (typeof RTCPeerConnection !== "function") {
        throw new DOMException("WebRTC non disponibile", "NotSupportedError");
      }
      const policy = document.permissionsPolicy || document.featurePolicy;
      if (policy && typeof policy.allowsFeature === "function") {
        const microfonoConsentito = policy.allowsFeature("microphone");
        const webcamConsentita = clientCellulareAudioOnly || policy.allowsFeature("camera");
        if (!microfonoConsentito || !webcamConsentita) {
          throw new DOMException(
            clientCellulareAudioOnly
              ? "Il contenitore iframe non autorizza il microfono"
              : "Il contenitore iframe non autorizza camera/microfono",
            "NotAllowedError"
          );
        }
      }

      const stream = await ottieniFlussoMediaRobusto();
      if (!mediaPartitaAttiva || paginaInChiusura) {
        stream.getTracks().forEach(traccia => traccia.stop());
        return false;
      }

      const audio = stream.getAudioTracks().find(t => t.readyState === "live");
      const video = stream.getVideoTracks().find(t => t.readyState === "live");
      if (!audio || (!clientCellulareAudioOnly && !video)) {
        stream.getTracks().forEach(traccia => traccia.stop());
        throw new DOMException(
          clientCellulareAudioOnly ? "È necessaria una traccia audio" : "Sono necessarie entrambe le tracce",
          "NotFoundError"
        );
      }

      flussoMediaLocale = stream;
      mediaRichiedeRiprovaManuale = false;
      stream.getTracks().forEach(traccia => {
        traccia.onended = gestisciInterruzioneMediaLocale;
      });

      const videoLocale = document.getElementById("video-locale");
      if (videoLocale) {
        if (clientCellulareAudioOnly) {
          videoLocale.srcObject = null;
        } else {
          videoLocale.srcObject = stream;
          videoLocale.muted = true;
          videoLocale.playsInline = true;
          videoLocale.play().catch(() => {});
        }
      }

      const riprova = document.getElementById("btn-sblocca-media");
      if (riprova) riprova.classList.add("nascosto");
      aggiornaControlliMediaLocale();
      aggiornaInterfacciaMedia("In attesa degli altri giocatori…", false);
      segnalaMediaPronto();
      return true;
    } catch (errore) {
      console.warn(clientCellulareAudioOnly ? "Avvio microfono non riuscito:" : "Avvio webcam/microfono non riuscito:", errore);
      mediaRichiedeRiprovaManuale = true;
      mediaProntoSegnalato = false;
      inviaSocket({ tipo: "mediaPronto", partitaId: stato.id || partitaId, attivo: false });
      const dettaglio = descriviErroreMediaPartita(errore);
      aggiornaInterfacciaMedia(dettaglio, true);
      mostraNotificaGioco(dettaglio + " La partita attenderà finché non riprovi.");
      const riprova = document.getElementById("btn-sblocca-media");
      if (riprova) {
        riprova.textContent = clientCellulareAudioOnly ? "Riprova microfono" : "Riprova webcam e microfono";
        riprova.classList.remove("nascosto");
      }
      aggiornaControlliMediaLocale();
      return false;
    } finally {
      avvioMediaInCorso = null;
    }
  })();
  return avvioMediaInCorso;
}

function creaIconaCellulareBarratoElemento() {
  const contenitore = document.createElement("span");
  contenitore.className = "icona-cellulare-barrato";
  contenitore.setAttribute("aria-hidden", "true");
  contenitore.innerHTML = `
    <svg viewBox="0 0 28 28" focusable="false">
      <rect x="8" y="3.5" width="12" height="21" rx="2.4" fill="none" stroke="currentColor" stroke-width="2"/>
      <line x1="11.5" y1="21" x2="16.5" y2="21" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
      <line x1="4" y1="24" x2="24" y2="4" stroke="currentColor" stroke-width="2.7" stroke-linecap="round"/>
    </svg>`;
  return contenitore;
}

function creaElementiVideoRemoto(altroUid) {
  if (elementiVideoRemoti[altroUid]) return elementiVideoRemoti[altroUid];

  const info = descrittoreMediaPerUid(altroUid);
  const remotoCellulare = info.tipoDispositivo === "cellulare";
  const mostraVideo = !clientCellulareAudioOnly && peerSupportaVideo(altroUid);

  const figura = document.createElement("figure");
  figura.className = "video-tile" + (mostraVideo ? "" : " video-tile-mobile-audio");
  figura.dataset.uid = altroUid;

  let video = null;
  let placeholder = null;

  if (mostraVideo) {
    video = document.createElement("video");
    video.autoplay = true;
    video.playsInline = true;
    video.muted = true;
    figura.appendChild(video);
  } else {
    placeholder = document.createElement("div");
    placeholder.className = "placeholder-mobile-audio";
    if (remotoCellulare) {
      placeholder.appendChild(creaIconaCellulareBarratoElemento());
      const testo = document.createElement("span");
      testo.textContent = "Da cellulare · solo audio";
      placeholder.appendChild(testo);
    } else {
      const testo = document.createElement("span");
      testo.textContent = "Solo audio";
      placeholder.appendChild(testo);
    }
    figura.appendChild(placeholder);
  }

  const audio = document.createElement("audio");
  audio.autoplay = true;
  audio.preload = "auto";
  figura.appendChild(audio);

  const didascalia = document.createElement("figcaption");
  const giocatoreNoto = giocatoriStato().find(g => g.uid === altroUid);
  didascalia.textContent = nomiPartecipantiMedia.get(altroUid) || (giocatoreNoto && (giocatoreNoto.nome || giocatoreNoto.nickname)) || "Giocatore";
  figura.appendChild(didascalia);

  const griglia = document.getElementById("griglia-video");
  if (griglia) griglia.appendChild(figura);

  elementiVideoRemoti[altroUid] = {
    figura,
    video,
    audio,
    didascalia,
    placeholder,
    streamAudioRemoto: new MediaStream(),
    streamVideoRemoto: new MediaStream()
  };
  return elementiVideoRemoti[altroUid];
}

function mostraPulsanteSbloccoAudio(testo) {
  const pulsante = document.getElementById("btn-sblocca-media");
  if (!pulsante) return;
  if (testo) pulsante.textContent = testo;
  pulsante.classList.remove("nascosto");
}

function tentaRiproduzioneElementoMedia(elemento) {
  if (!elemento || typeof elemento.play !== "function") return Promise.resolve(false);
  return elemento.play().then(() => true).catch(() => {
    mostraPulsanteSbloccoAudio("🔊 Attiva l'audio");
    return false;
  });
}

function chiudiPeerSenzaRimuovereTile(altroUid) {
  if (timerRiprovaPeer[altroUid]) { clearTimeout(timerRiprovaPeer[altroUid]); delete timerRiprovaPeer[altroUid]; }
  if (timerDisconnessionePeer[altroUid]) { clearTimeout(timerDisconnessionePeer[altroUid]); delete timerDisconnessionePeer[altroUid]; }
  const pc = connessioniPeer[altroUid];
  delete connessioniPeer[altroUid];
  if (pc && pc.connectionState !== "closed") {
    try { pc.onicecandidate = null; pc.ontrack = null; pc.onconnectionstatechange = null; pc.oniceconnectionstatechange = null; pc.close(); } catch (e) {}
  }
  delete candidatiIceInAttesa[altroUid];
}

function creaConnessionePeer(altroUid) {
  const esistente = connessioniPeer[altroUid];
  if (esistente && esistente.connectionState !== "closed" && esistente.connectionState !== "failed") return esistente;
  if (!flussoMediaLocale) throw new Error("Stream locale non pronto");

  const pc = new RTCPeerConnection(CONFIGURAZIONE_ICE);
  const peerAccettaVideo = peerSupportaVideo(altroUid);

  flussoMediaLocale.getTracks().forEach(traccia => {
    if (traccia.kind === "video" && !peerAccettaVideo) return;
    const sender = pc.addTrack(traccia, flussoMediaLocale);
    if (traccia.kind === "video" && sender && typeof sender.getParameters === "function") {
      const parametri = sender.getParameters();
      if (!parametri.encodings || !parametri.encodings.length) parametri.encodings = [{}];
      parametri.encodings[0].maxBitrate = 260000;
      parametri.encodings[0].maxFramerate = 20;
      sender.setParameters(parametri).catch(() => {});
    }
  });

  pc.onicecandidate = evento => {
    if (evento.candidate) {
      inviaSocket({
        tipo: "webrtc-ice-candidate",
        partitaId: stato.id || partitaId,
        destinatarioUid: altroUid,
        candidate: evento.candidate.toJSON ? evento.candidate.toJSON() : evento.candidate
      });
    }
  };

  pc.ontrack = evento => {
    if (!evento || !evento.track) return;
    const elementi = creaElementiVideoRemoto(altroUid);

    if (evento.track.kind === "audio") {
      if (!elementi.streamAudioRemoto.getTracks().some(t => t.id === evento.track.id)) {
        elementi.streamAudioRemoto.addTrack(evento.track);
      }
      elementi.audio.srcObject = elementi.streamAudioRemoto;
      window.MusicaYouTube?.registraVoce(elementi.audio);
      evento.track.onended = () => {
        try { elementi.streamAudioRemoto.removeTrack(evento.track); } catch (e) {}
      };
      tentaRiproduzioneElementoMedia(elementi.audio);
      return;
    }

    if (evento.track.kind === "video") {
      if (clientCellulareAudioOnly || !elementi.video || !peerSupportaVideo(altroUid)) return;
      if (!elementi.streamVideoRemoto.getTracks().some(t => t.id === evento.track.id)) {
        elementi.streamVideoRemoto.addTrack(evento.track);
      }
      elementi.video.srcObject = elementi.streamVideoRemoto;
      evento.track.onended = () => {
        try { elementi.streamVideoRemoto.removeTrack(evento.track); } catch (e) {}
      };
      tentaRiproduzioneElementoMedia(elementi.video);
    }
  };

  const gestisciStatoConnessione = () => {
    const statoConn = pc.connectionState;
    const statoIce = pc.iceConnectionState;
    if (statoConn === "connected" || statoIce === "connected" || statoIce === "completed") {
      if (timerDisconnessionePeer[altroUid]) clearTimeout(timerDisconnessionePeer[altroUid]);
      delete timerDisconnessionePeer[altroUid];
      aggiornaInterfacciaMedia(`${partecipantiMediaPronti.size} partecipanti collegati`, false);
      return;
    }
    if (statoConn === "failed" || statoIce === "failed") {
      chiudiPeerSenzaRimuovereTile(altroUid);
      pianificaRiprovaConnessioneMedia(altroUid, 900);
      return;
    }
    if (statoConn === "disconnected" || statoIce === "disconnected") {
      if (!timerDisconnessionePeer[altroUid]) {
        timerDisconnessionePeer[altroUid] = setTimeout(() => {
          delete timerDisconnessionePeer[altroUid];
          const attuale = connessioniPeer[altroUid];
          if (attuale === pc && (pc.connectionState === "disconnected" || pc.iceConnectionState === "disconnected")) {
            chiudiPeerSenzaRimuovereTile(altroUid);
            pianificaRiprovaConnessioneMedia(altroUid, 600);
          }
        }, 6500);
      }
    }
  };
  pc.onconnectionstatechange = gestisciStatoConnessione;
  pc.oniceconnectionstatechange = gestisciStatoConnessione;
  pc.onicecandidateerror = evento => console.warn("ICE candidate error:", evento && evento.errorText ? evento.errorText : evento);

  connessioniPeer[altroUid] = pc;
  return pc;
}

async function avviaConnessioneMedia(altroUid, riavvioIce = false) {
  if (!flussoMediaLocale || !partecipantiMediaPronti.has(altroUid) || !mioUid) return;
  if (String(mioUid) >= String(altroUid)) return;

  let pc = connessioniPeer[altroUid];
  if (pc && pc.connectionState === "connected" && !riavvioIce) return;
  if (pc && pc.signalingState !== "stable") return;
  if (!pc || pc.connectionState === "closed" || pc.connectionState === "failed") pc = creaConnessionePeer(altroUid);

  const offerta = await pc.createOffer(riavvioIce ? { iceRestart: true } : undefined);
  if (pc.signalingState !== "stable") return;
  await pc.setLocalDescription(offerta);
  inviaSocket({ tipo: "webrtc-offer", partitaId: stato.id || partitaId, destinatarioUid: altroUid, sdp: pc.localDescription });
}

async function applicaCandidatiIceInAttesa(altroUid) {
  const pc = connessioniPeer[altroUid];
  if (!pc || !pc.remoteDescription) return;
  const candidati = candidatiIceInAttesa[altroUid] || [];
  delete candidatiIceInAttesa[altroUid];
  for (const candidate of candidati.slice(0, 100)) {
    try { await pc.addIceCandidate(new RTCIceCandidate(candidate)); }
    catch (errore) { console.warn("Candidato ICE ignorato:", errore); }
  }
}

async function gestisciOffertaRicevuta(mittenteUid, sdp) {
  if (!mediaPartitaAttiva || !flussoMediaLocale || !partecipantiMediaPronti.has(mittenteUid) || !sdp) return;
  if (sdp.type !== "offer") return;

  let pc = connessioniPeer[mittenteUid];
  if (pc && pc.signalingState !== "stable") {
    chiudiPeerSenzaRimuovereTile(mittenteUid);
    pc = null;
  }
  if (!pc) pc = creaConnessionePeer(mittenteUid);

  await pc.setRemoteDescription(new RTCSessionDescription(sdp));
  await applicaCandidatiIceInAttesa(mittenteUid);
  const risposta = await pc.createAnswer();
  await pc.setLocalDescription(risposta);
  inviaSocket({ tipo: "webrtc-answer", partitaId: stato.id || partitaId, destinatarioUid: mittenteUid, sdp: pc.localDescription });
}

async function gestisciRispostaRicevuta(mittenteUid, sdp) {
  const pc = connessioniPeer[mittenteUid];
  if (!pc || !sdp || sdp.type !== "answer") return;
  if (pc.signalingState !== "have-local-offer") return;
  await pc.setRemoteDescription(new RTCSessionDescription(sdp));
  await applicaCandidatiIceInAttesa(mittenteUid);
}

async function gestisciCandidatoRicevuto(mittenteUid, candidate) {
  if (!candidate || typeof candidate !== "object") return;
  const pc = connessioniPeer[mittenteUid];
  if (!pc || !pc.remoteDescription) {
    if (!candidatiIceInAttesa[mittenteUid]) candidatiIceInAttesa[mittenteUid] = [];
    if (candidatiIceInAttesa[mittenteUid].length < 100) candidatiIceInAttesa[mittenteUid].push(candidate);
    return;
  }
  try { await pc.addIceCandidate(new RTCIceCandidate(candidate)); }
  catch (errore) { console.warn("Candidato ICE ignorato:", errore); }
}

function chiudiConnessioneMedia(altroUid) {
  chiudiPeerSenzaRimuovereTile(altroUid);
  const elementi = elementiVideoRemoti[altroUid];
  if (elementi) {
    if (elementi.video) elementi.video.srcObject = null;
    window.MusicaYouTube?.rimuoviVoce(elementi.audio);
    if (elementi.audio) elementi.audio.srcObject = null;
    try {
      elementi.streamAudioRemoto.getTracks().forEach(t => elementi.streamAudioRemoto.removeTrack(t));
      elementi.streamVideoRemoto.getTracks().forEach(t => elementi.streamVideoRemoto.removeTrack(t));
    } catch (e) {}
    elementi.figura.remove();
    delete elementiVideoRemoti[altroUid];
  }
}

function pianificaRiprovaConnessioneMedia(altroUid, ritardoMs = 1800) {
  if (!altroUid || timerRiprovaPeer[altroUid] || !mioUid || String(mioUid) >= String(altroUid)) return;
  if (!mediaPartitaAttiva || !flussoMediaLocale || !partecipantiMediaPronti.has(altroUid)) return;
  timerRiprovaPeer[altroUid] = setTimeout(() => {
    delete timerRiprovaPeer[altroUid];
    if (partecipantiMediaPronti.has(altroUid)) gestisciPromessaWebRtc(avviaConnessioneMedia(altroUid, true));
  }, Math.max(400, Number(ritardoMs) || 1800));
}

function normalizzaDescrittorePartecipanteMedia(valore) {
  if (!valore || typeof valore !== "object" || typeof valore.uid !== "string") return null;
  const tipoDispositivo = normalizzaTipoDispositivoMedia(valore.tipoDispositivo);
  return {
    uid: valore.uid,
    tipoDispositivo,
    videoDisponibile: tipoDispositivo !== "cellulare" && valore.videoDisponibile !== false
  };
}

function gestisciStatoMedia(dati) {
  impostaMediaPartitaAttiva(dati.mediaAttiva === true);
  if (!mediaPartitaAttiva) return;

  const infoPrecedenti = partecipantiMediaInfo;
  const descrittori = Array.isArray(dati.partecipantiMedia)
    ? dati.partecipantiMedia.map(normalizzaDescrittorePartecipanteMedia).filter(Boolean)
    : [];

  if (descrittori.length) {
    partecipantiMediaInfo = new Map(descrittori.map(info => [info.uid, info]));
    partecipantiMediaPronti = new Set(descrittori.map(info => info.uid));
  } else {
    partecipantiMediaPronti = new Set(
      Array.isArray(dati.partecipanti)
        ? dati.partecipanti.filter(uid => typeof uid === "string")
        : []
    );
    partecipantiMediaInfo = new Map(
      Array.from(partecipantiMediaPronti).map(uid => {
        const info = descrittoreMediaPerUid(uid);
        return [uid, info];
      })
    );
  }

  Object.keys(connessioniPeer).forEach(uid => {
    if (!partecipantiMediaPronti.has(uid)) {
      chiudiConnessioneMedia(uid);
      return;
    }
    const prima = infoPrecedenti.get(uid);
    const dopo = partecipantiMediaInfo.get(uid);
    if (prima && dopo && (
      prima.tipoDispositivo !== dopo.tipoDispositivo ||
      prima.videoDisponibile !== dopo.videoDisponibile
    )) {
      chiudiConnessioneMedia(uid);
    }
  });
  Object.keys(elementiVideoRemoti).forEach(uid => {
    if (!partecipantiMediaPronti.has(uid)) chiudiConnessioneMedia(uid);
  });

  const quanti = partecipantiMediaPronti.size;
  aggiornaInterfacciaMedia(quanti > 1 ? `${quanti} partecipanti collegati` : "In attesa degli altri giocatori…", false);

  if (flussoMediaLocale && mioUid && !partecipantiMediaPronti.has(mioUid)) {
    mediaProntoSegnalato = false;
    segnalaMediaPronto();
    return;
  }
  if (!flussoMediaLocale || !mioUid || !partecipantiMediaPronti.has(mioUid)) return;

  partecipantiMediaPronti.forEach(altroUid => {
    if (altroUid !== mioUid && String(mioUid) < String(altroUid)) {
      gestisciPromessaWebRtc(avviaConnessioneMedia(altroUid));
    }
  });
  renderPannelloGiocatori();
}

async function sbloccaRiproduzioneMedia() {
  if (!flussoMediaLocale) {
    mediaRichiedeRiprovaManuale = false;
    if (!(await inizializzaMediaPartita())) return;
  }

  const elementiDaRiprodurre = Object.values(elementiVideoRemoti)
    .flatMap(elementi => [elementi.audio, elementi.video])
    .filter(Boolean);
  const risultati = await Promise.allSettled(elementiDaRiprodurre.map(elemento => elemento.play()));
  const fallita = risultati.some(risultato => risultato.status === "rejected");
  const pulsante = document.getElementById("btn-sblocca-media");
  if (pulsante) {
    pulsante.textContent = fallita ? "🔊 Attiva l'audio" : "🔊 Audio attivo";
    pulsante.classList.toggle("nascosto", !fallita);
  }
}

document.addEventListener("pointerdown", () => {
  if (!mediaPartitaAttiva || !flussoMediaLocale) return;
  const audioRemoti = Object.values(elementiVideoRemoti).map(elementi => elementi.audio).filter(Boolean);
  audioRemoti.forEach(audio => audio.play().catch(() => mostraPulsanteSbloccoAudio("🔊 Attiva l'audio")));
}, { passive: true });

function pulisciMediaPagina() {
  if (puliziaMediaInCorso) return;
  puliziaMediaInCorso = true;
  paginaInChiusura = true;
  clearTimeout(timerRiconnessione);
  clearTimeout(timerChiusuraPresentazioneSfida);
  if (mediaProntoSegnalato) inviaSocket({ tipo: "mediaPronto", partitaId: stato.id || partitaId, attivo: false });
  if (flussoMediaLocale) {
    flussoMediaLocale.getTracks().forEach(traccia => {
      traccia.onended = null;
      try { traccia.stop(); } catch (e) {}
    });
  }
  flussoMediaLocale = null;
  Object.keys(connessioniPeer).forEach(chiudiConnessioneMedia);
  Object.values(timerRiprovaPeer).forEach(clearTimeout);
  Object.values(timerDisconnessionePeer).forEach(clearTimeout);
  timerRiprovaPeer = {};
  timerDisconnessionePeer = {};
  partecipantiMediaPronti.clear();
  partecipantiMediaInfo.clear();
  aggiornaControlliMediaLocale();
  try { socket?.close(); } catch (e) {}
}
window.addEventListener("pagehide", pulisciMediaPagina);

function gestisciPromessaWebRtc(promessa) {
  Promise.resolve(promessa).catch(errore => {
    console.error("Errore WebRTC:", errore);
    mostraNotificaGioco("La connessione audio/video non è riuscita.");
  });
}

/* =========================================================
   PRESENTAZIONE SFIDA
   ========================================================= */

function chiavePresentazioneSfida() {
  return "giochi-societa:scopa:presentazione-sfida:" + (partitaId || "sconosciuta");
}
function presentazioneSfidaGiaVista() {
  try { return sessionStorage.getItem(chiavePresentazioneSfida()) === "1"; } catch (_) { return false; }
}
function marcaPresentazioneSfidaVista() {
  try { sessionStorage.setItem(chiavePresentazioneSfida(), "1"); } catch (_) {}
}
function iniziale(nome) { return (nome || "?").trim().charAt(0).toUpperCase(); }
function coloreDaNome(nome) {
  const colori = ["#6a2c70", "#1e40af", "#43a047", "#f57c00", "#c0ca33", "#e53935", "#00838f", "#8d6e63"];
  let somma = 0;
  for (let i = 0; i < (nome || "?").length; i++) somma += nome.charCodeAt(i);
  return colori[somma % colori.length];
}
function escapeHtml(valore) {
  return String(valore == null ? "" : valore)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
function stelleDaElo(elo) {
  const valore = Number.isFinite(Number(elo)) ? Number(elo) : 1500;
  if (valore < 1300) return 1;
  if (valore < 1500) return 2;
  if (valore < 1700) return 3;
  if (valore < 1900) return 4;
  return 5;
}
function htmlStelle(elo) {
  const piene = stelleDaElo(elo);
  let html = "";
  for (let i = 1; i <= 5; i++) html += i <= piene ? "★" : '<span class="vuota">★</span>';
  return html;
}
function htmlAvatar(giocatore) {
  const nome = escapeHtml(giocatore.nome || giocatore.nickname || "Giocatore");
  if (typeof giocatore.avatar === "string" && giocatore.avatar.trim()) {
    return `<div class="sfida-avatar"><img src="${escapeHtml(giocatore.avatar)}" alt="Avatar di ${nome}" referrerpolicy="no-referrer"></div>`;
  }
  return `<div class="sfida-avatar" style="background:${coloreDaNome(giocatore.nome || giocatore.nickname)}">${escapeHtml(iniziale(giocatore.nome || giocatore.nickname))}</div>`;
}
function probabilitaVittoriaElo(eloA, eloB) {
  return 1 / (1 + Math.pow(10, (Number(eloB) - Number(eloA)) / 400));
}
function variazioniElo(eloA, eloB) {
  const a = Number.isFinite(Number(eloA)) ? Number(eloA) : 1500;
  const b = Number.isFinite(Number(eloB)) ? Number(eloB) : 1500;
  const p = probabilitaVittoriaElo(a, b);
  return {
    vittoria: Math.max(100, Math.round(a + 32 * (1 - p))) - Math.round(a),
    sconfitta: Math.max(100, Math.round(a + 32 * (0 - p))) - Math.round(a)
  };
}

function giocatoriStato() {
  return Object.entries(stato.giocatori || {}).map(([uid, g]) => ({ uid, ...g }));
}

function disegnaPresentazioneSfida() {
  const contenitore = document.getElementById("sfida-giocatori");
  if (!contenitore) return;
  const elenco = giocatoriStato();
  if (elenco.length < 2) {
    contenitore.innerHTML = '<div class="sfida-caricamento">In attesa dell\'avversario…</div>';
    return;
  }

  const sx = elenco.find(g => g.colore === "nero") || elenco[0];
  const dx = elenco.find(g => g.colore === "bianco") || elenco[1];

  const card = (g, lato) => {
    const destra = lato === "destra" ? " sfida-giocatore-destra" : "";
    const nome = escapeHtml(g.nome || g.nickname || "Giocatore");
    const elo = Number.isFinite(Number(g.elo)) ? Math.round(Number(g.elo)) : 1500;
    return `<article class="sfida-giocatore${destra}">
      <div class="sfida-identita">
        ${htmlAvatar(g)}
        <div class="sfida-nome-wrap">
          <div class="sfida-nome" title="${nome}">${nome}</div>
          <div class="sfida-stelle" aria-label="Indicatore grafico ELO">${htmlStelle(elo)}</div>
        </div>
      </div>
      <div class="sfida-stat-riga"><div class="sfida-stat-barra"><div class="sfida-stat-riempimento" style="width:${Math.max(8, Math.min(100, elo / 20))}%"></div></div><span class="sfida-stat-valore">${elo}</span></div>
      <div class="sfida-stat-riga"><div class="sfida-stat-barra"><div class="sfida-stat-riempimento" style="width:0%"></div></div><span class="sfida-stat-valore">—</span></div>
      <div class="sfida-stat-riga"><div class="sfida-stat-barra"><div class="sfida-stat-riempimento" style="width:0%"></div></div><span class="sfida-stat-valore">—</span></div>
    </article>`;
  };

  contenitore.innerHTML = `<div class="sfida-duello">
    ${card(sx, "sinistra")}
    <div class="sfida-vs-colonna" aria-hidden="true">
      <div class="sfida-vs">VS</div>
      <div class="sfida-vs-etichetta">ELO</div>
      <div class="sfida-vs-etichetta">Giocate</div>
      <div class="sfida-vs-etichetta">Vinte</div>
    </div>
    ${card(dx, "destra")}
  </div>`;

  const mio = elenco.find(g => g.uid === mioUid) || sx;
  const avversario = elenco.find(g => g.uid !== mio.uid) || dx;
  const variazione = variazioniElo(mio.elo, avversario.elo);
  const classificata = stato.classificata !== false;
  const boxVariazione = document.getElementById("sfida-box-variazione-elo");
  if (boxVariazione) boxVariazione.hidden = !classificata;
  const v = document.getElementById("sfida-elo-vittoria");
  const s = document.getElementById("sfida-elo-sconfitta");
  if (v) v.textContent = classificata ? ((variazione.vittoria >= 0 ? "+" : "") + variazione.vittoria) : "";
  if (s) s.textContent = classificata ? String(variazione.sconfitta) : "";
  const streak = document.getElementById("sfida-streak");
  const wr = document.getElementById("sfida-winrate");
  if (streak) streak.textContent = "—";
  if (wr) wr.textContent = "—";
}

function mostraPresentazioneSfida() {
  if (spettatore || presentazioneSfidaAperta || presentazioneSfidaGiaVista() || giocatoriStato().length < 2) return;
  const overlay = document.getElementById("overlay-presentazione-sfida");
  if (!overlay) return;

  const classificata = stato.classificata !== false;
  const testoModalita = document.getElementById("sfida-modalita-testo");
  const descrizione = document.getElementById("sfida-descrizione-modalita");
  const statoSfida = document.getElementById("sfida-stato");
  const traguardo = "Scopa a " + (stato.scopa?.target ?? 11) + " punti";
  if (testoModalita) testoModalita.textContent = classificata
    ? traguardo + " · Classifica · ELO attivo"
    : traguardo + " · Divertimento · ELO invariato";
  if (descrizione) descrizione.textContent = classificata
    ? "Giocatori reali · il risultato modifica il rating ELO della modalità Scopa"
    : "Giocatori reali · questa partita non modifica il rating ELO";
  if (statoSfida) statoSfida.textContent = classificata
    ? "Confronto ELO Scopa · K = 32"
    : "Modalità Divertimento: ELO invariato";

  disegnaPresentazioneSfida();
  presentazioneSfidaAperta = true;
  overlay.classList.add("aperto");
  overlay.setAttribute("aria-hidden", "false");
  clearTimeout(timerChiusuraPresentazioneSfida);
  timerChiusuraPresentazioneSfida = setTimeout(() => chiudiPresentazioneSfida(true), 6000);
  setTimeout(() => document.getElementById("btn-entra-partita")?.focus(), 0);
}

function chiudiPresentazioneSfida() {
  if (!presentazioneSfidaAperta) return;
  clearTimeout(timerChiusuraPresentazioneSfida);
  timerChiusuraPresentazioneSfida = null;
  presentazioneSfidaAperta = false;
  marcaPresentazioneSfidaVista();
  const overlay = document.getElementById("overlay-presentazione-sfida");
  if (overlay) {
    overlay.classList.remove("aperto");
    overlay.setAttribute("aria-hidden", "true");
  }
  if (stato.fase === "in_corso" && stato.numeroMossa === 0) {
    window.MovimentiScopa.dopo(null, null, stato);
    if (!animazioniCarteAttive()) suonaCarta("distribuzione");
  }
}

document.getElementById("btn-entra-partita")?.addEventListener("click", () => chiudiPresentazioneSfida(false));

const movimentoRidottoScopa = window.matchMedia?.("(prefers-reduced-motion: reduce)");
const chiavePreferenzaAnimazioni = "scopa:animazioni";
let preferenzaAnimazioniScopa;
try {
  const salvata = localStorage.getItem(chiavePreferenzaAnimazioni);
  if (salvata === "on" || salvata === "off") preferenzaAnimazioniScopa = salvata === "on";
} catch (_) { /* Storage non disponibile. */ }

function animazioniCarteAttive() {
  return preferenzaAnimazioniScopa ?? !movimentoRidottoScopa?.matches;
}

function aggiornaBottoneAnimazioniScopa() {
  const attive = animazioniCarteAttive();
  window.MenuPartita.impostaInterruttore("btn-animazioni-scopa", attive);
  document.body.classList.toggle("animazioni-carte", attive);
  if (!attive) window.MovimentiScopa.ferma();
}

function toggleAnimazioniScopa() {
  preferenzaAnimazioniScopa = !animazioniCarteAttive();
  try { localStorage.setItem(chiavePreferenzaAnimazioni, preferenzaAnimazioniScopa ? "on" : "off"); }
  catch (_) { /* Preferenza valida per questa pagina. */ }
  aggiornaBottoneAnimazioniScopa();
}

movimentoRidottoScopa?.addEventListener?.("change", aggiornaBottoneAnimazioniScopa);
aggiornaBottoneAnimazioniScopa();

function nomePosto(posto) {
  const colore = posto === 0 ? "bianco" : "nero";
  const giocatore = giocatoriStato().find(g => g.colore === colore);
  return giocatore?.nome || giocatore?.nickname || "Giocatore " + (posto + 1);
}
const el = id => document.getElementById(id);
let mazzoAttivo;

function immagineCarta(carta) {
  return "mazzi/" + mazzoAttivo.id + "/" + carta + ".webp?v=2";
}
function semeVisibile(seme) {
  if (mazzoAttivo.tipo === "tedesco") {
    return {denari:"campanelli", coppe:"cuori", spade:"foglie", bastoni:"ghiande"}[seme];
  }
  if (mazzoAttivo.tipo === "francese") {
    return {denari:"quadri", coppe:"cuori", spade:"picche", bastoni:"fiori"}[seme];
  }
  return seme;
}
function nomeCarta(carta) {
  const [seme, numero] = carta.split("-");
  if (mazzoAttivo.tipo === "tedesco") {
    const rango = {1:"Asso", 8:"Unter", 9:"Ober", 10:"Re"}[numero] || Number(numero) + 3;
    return rango + " di " + semeVisibile(seme) + " (vale " + numero + ")";
  }
  const valore = {1:"Asso", 8:"Fante", 9:mazzoAttivo.tipo === "francese" ? "Donna" : "Cavallo", 10:"Re"}[numero] || numero;
  return valore + " di " + semeVisibile(seme);
}
function applicaMazzo(mazzo) {
  window.MovimentiScopa.ferma();
  mazzoAttivo = mazzo;
  el("area-tabellone").style.setProperty("--rapporto-carta", mazzoAttivo.rapporto);
  el("anteprima-mazzo").src = immagineCarta("denari-7");
  el("credito-mazzo").href = "mazzi.html#" + mazzoAttivo.id;
  const aiuto = {
    francese: "Con queste carte il settebello è il sette di quadri.",
    tedesco: "Le carte dal 5 al 10 valgono da 2 a 7. Il numero in alto indica il valore di presa. Il 10 di campanelli è il settebello."
  };
  el("aiuto-mazzo").textContent = aiuto[mazzoAttivo.tipo] || "";
  renderTavolo();
}
function carteCoperte(numero) {
  return Array.from({ length: numero }, () => {
    const retro = document.createElement("img");
    retro.src = "carte/back.svg";
    retro.alt = "";
    return retro;
  });
}
function azzeraScelta() {
  cartaScelta = null;
  cartePrese = [];
}
function mioTurno() {
  const s = stato.scopa;
  return !spettatore && !attesaSnapshot && !mossaInAttesa && stato.fase === "in_corso" &&
    s?.phase === "playing" && s.seat === s.turn && (s.seat === 0 || s.seat === 1);
}
function stessaPresa(gruppo, selezionate) {
  return gruppo.length === selezionate.length && selezionate.every(carta => gruppo.includes(carta));
}
function cartaVisibile(carta, zona, selezionata, abilitata) {
  const bottone = document.createElement("button");
  bottone.type = "button";
  bottone.className = "carta";
  bottone.dataset.carta = carta;
  bottone.dataset.zona = zona;
  const valore = carta.split("-")[1];
  if (mazzoAttivo.tipo === "tedesco" || (Number(valore) > 7 && ["sarde", "triestine"].includes(mazzoAttivo.id))) {
    bottone.dataset.valoreScopa = valore;
  }
  bottone.title = nomeCarta(carta);
  bottone.setAttribute("aria-label", nomeCarta(carta));
  bottone.setAttribute("aria-pressed", String(selezionata));
  bottone.classList.toggle("scelta", selezionata);
  bottone.classList.toggle("possibile", zona === "tavolo" && abilitata && !selezionata);
  bottone.disabled = !abilitata;
  const img = document.createElement("img");
  img.alt = "";
  img.draggable = false;
  img.src = immagineCarta(carta);
  bottone.append(img);
  return bottone;
}
function scegliDallaMano(carta, daTastiera = false, bersaglio = null) {
  if (!mioTurno() || !stato.scopa.hand.includes(carta)) return;
  const gruppi = stato.scopa.legalMoves[carta] || [];
  if (bersaglio && gruppi.length && !gruppi.some(gruppo => gruppo.includes(bersaglio))) {
    mostraNotificaGioco("Presa non valida. Trascina la carta su una di quelle evidenziate.");
    return;
  }
  if (gruppi.length < 2) {
    giocaCarta(carta, gruppi[0] || []);
    return;
  }
  const annulla = cartaScelta === carta && !bersaglio;
  cartaScelta = annulla ? null : carta;
  cartePrese = [];
  if (bersaglio) {
    scegliDalTavolo(bersaglio);
    return;
  }
  renderTavolo();
  if (daTastiera) {
    const prossimo = annulla ? el("mano-locale").querySelector('[data-carta="' + carta + '"]') :
      el("carte-tavolo").querySelector("button:enabled");
    prossimo?.focus({preventScroll:true});
  }
}
function scegliDalTavolo(carta, daTastiera = false) {
  if (!mioTurno() || !cartaScelta) return;
  const gruppo = cartePrese.includes(carta) ? cartePrese.filter(c => c !== carta) : [...cartePrese, carta];
  const prese = stato.scopa.legalMoves[cartaScelta];
  if (!prese.some(presa => gruppo.every(c => presa.includes(c)))) return;
  if (prese.some(presa => stessaPresa(presa, gruppo))) {
    giocaCarta(cartaScelta, gruppo);
    return;
  }
  cartePrese = gruppo;
  renderTavolo();
  if (daTastiera) el("carte-tavolo").querySelector("button:enabled:not(.scelta)")?.focus({preventScroll:true});
}
el("mano-locale").addEventListener("click", evento => {
  const bottone = evento.target.closest("button[data-carta]");
  if (bottone && !bottone.disabled) scegliDallaMano(bottone.dataset.carta, evento.detail === 0);
});
el("carte-tavolo").addEventListener("click", evento => {
  const bottone = evento.target.closest("button[data-carta]");
  if (bottone && !bottone.disabled) scegliDalTavolo(bottone.dataset.carta, evento.detail === 0);
});
el("area-tabellone").addEventListener("keydown", evento => {
  if (evento.key !== "Escape" || !mioTurno() || !cartaScelta) return;
  const carta = cartaScelta;
  azzeraScelta();
  renderTavolo();
  el("mano-locale").querySelector('[data-carta="' + carta + '"]')?.focus({preventScroll:true});
});

function abilitaTrascinamento() {
  const mano = el("mano-locale");
  const tavolo = el("carte-tavolo");
  let gesto = null;
  let ignoraClick = false;
  function termina() {
    if (!gesto) return;
    const { carta, copia, puntatore } = gesto;
    gesto = null;
    copia?.remove();
    carta.classList.remove("trascinata");
    tavolo.classList.remove("destinazione");
    for (const evidenziata of tavolo.querySelectorAll(".suggerita")) evidenziata.classList.remove("suggerita");
    if (mano.hasPointerCapture(puntatore)) mano.releasePointerCapture(puntatore);
  }
  mano.addEventListener("pointerdown", evento => {
    const carta = evento.target.closest("button:enabled[data-carta]");
    if (!carta || !evento.isPrimary || evento.button !== 0 || !mioTurno()) return;
    termina();
    gesto = { carta, puntatore:evento.pointerId, x:evento.clientX, y:evento.clientY, copia:null };
  });
  window.addEventListener("pointermove", evento => {
    if (!gesto || evento.pointerId !== gesto.puntatore) return;
    if (!gesto.carta.isConnected || !mioTurno()) return termina();
    if (!gesto.copia) {
      if (Math.hypot(evento.clientX - gesto.x, evento.clientY - gesto.y) < 8) return;
      const rect = gesto.carta.getBoundingClientRect();
      gesto.offsetX = gesto.x - rect.left;
      gesto.offsetY = gesto.y - rect.top;
      const copia = gesto.carta.querySelector("img").cloneNode();
      copia.className = "carta-in-volo";
      copia.setAttribute("aria-hidden", "true");
      copia.style.width = rect.width + "px";
      copia.style.height = rect.height + "px";
      document.body.append(copia);
      gesto.copia = copia;
      gesto.carta.classList.add("trascinata");
      tavolo.classList.add("destinazione");
      const gruppi = stato.scopa.legalMoves[gesto.carta.dataset.carta] || [];
      for (const sulTavolo of tavolo.querySelectorAll("[data-carta]")) {
        sulTavolo.classList.toggle("suggerita", gruppi.some(gruppo => gruppo.includes(sulTavolo.dataset.carta)));
      }
      mano.setPointerCapture(evento.pointerId);
    }
    gesto.copia.style.transform = `translate3d(${evento.clientX - gesto.offsetX}px, ${evento.clientY - gesto.offsetY}px, 0)`;
  });
  window.addEventListener("pointerup", evento => {
    if (!gesto || evento.pointerId !== gesto.puntatore) return;
    const trascinata = Boolean(gesto.copia);
    const carta = gesto.carta.dataset.carta;
    termina();
    if (!trascinata) return;
    ignoraClick = true;
    setTimeout(() => { ignoraClick = false; }, 0);
    const sotto = document.elementFromPoint(evento.clientX, evento.clientY);
    if (sotto && tavolo.contains(sotto)) scegliDallaMano(carta, false, sotto.closest("[data-carta]")?.dataset.carta);
  });
  window.addEventListener("pointercancel", evento => {
    if (gesto?.puntatore === evento.pointerId) termina();
  });
  window.addEventListener("blur", termina);
  mano.addEventListener("lostpointercapture", evento => {
    if (gesto?.puntatore === evento.pointerId && evento.target === mano) termina();
  });
  mano.addEventListener("click", evento => {
    if (ignoraClick && evento.detail !== 0) evento.stopImmediatePropagation();
  }, true);
}
abilitaTrascinamento();

function renderTavolo() {
  const s = stato.scopa;
  if (!s) return;
  const posto = s.seat === 1 ? 1 : 0;
  const altro = 1 - posto;
  el("nome-locale").textContent = nomePosto(posto);
  el("nome-altro").textContent = nomePosto(altro);
  for (const [indice, id] of [[posto,"punti-locali"],[altro,"punti-altro"]]) {
    const scope = s.sweeps[indice];
    el(id).textContent = s.scores[indice] + " pt · " + scope + (scope === 1 ? " scopa" : " scope");
    const attivo = stato.fase === "in_corso" && s.phase === "playing" && s.turn === indice;
    el(id).closest(".postazione").classList.toggle("di-mano", attivo);
    el(id).closest(".postazione").querySelector(".orologio").textContent = nomePosto(indice).slice(0, 1).toUpperCase();
    const pila = el(indice === posto ? "prese-locali" : "prese-altro");
    const numero = s.capturedCounts[indice];
    pila.querySelector("span").textContent = String(numero);
    pila.classList.toggle("vuota", numero === 0);
    pila.setAttribute("aria-label", numero + " carte prese da " + nomePosto(indice));
  }
  el("smazzata").textContent = "Smazzata " + s.round + " · a " + s.target + " punti";
  el("rimaste").textContent = s.deckCount ? String(s.deckCount) : "";
  el("mazzo").setAttribute("aria-label", s.deckCount + " carte nel mazzo");
  const mani = el("mano-altra");
  mani.setAttribute("aria-label", s.handCounts[altro] + " carte coperte");
  mani.replaceChildren(...carteCoperte(s.handCounts[altro]));
  const turno = mioTurno();
  const opzioni = s.legalMoves[cartaScelta] || [];
  const gruppi = opzioni.filter(gruppo => cartePrese.every(carta => gruppo.includes(carta)));
  const tavolo = s.table.map(carta => {
    const scelta = cartePrese.includes(carta);
    const disponibile = opzioni.length > 1 && (scelta || gruppi.some(gruppo => gruppo.includes(carta)));
    return cartaVisibile(carta,"tavolo",scelta,turno && disponibile);
  });
  el("carte-tavolo").replaceChildren(...tavolo);
  const mano = el("mano-locale");
  mano.setAttribute("aria-label", spettatore ? s.handCounts[posto] + " carte coperte" : "La tua mano");
  mano.replaceChildren(...(spettatore ? carteCoperte(s.handCounts[posto]) :
    s.hand.map(c => cartaVisibile(c,"mano",c === cartaScelta,turno))));
  const ultima = s.lastMove;
  el("ultima-giocata").textContent = ultima ? nomePosto(ultima.seat) + (ultima.scopa ? " fa scopa con " : " gioca ") + nomeCarta(ultima.card) +
    (ultima.captured.length && !ultima.scopa ? " e prende " + ultima.captured.map(nomeCarta).join(", ") : "") : "";
  let messaggio = s.turn === 0 || s.turn === 1 ? "Turno di " + nomePosto(s.turn) : "Smazzata conclusa";
  if (turno) {
    if (!cartaScelta) messaggio = "Gioca una carta con un tocco o trascinala sul tavolo.";
    else if (!cartePrese.length) messaggio = "Più prese possibili. Tocca le carte che vuoi raccogliere.";
    else {
      const somma = cartePrese.reduce((totale, carta) => totale + Number(carta.split("-")[1]), 0);
      messaggio = "Presa " + somma + " su " + cartaScelta.split("-")[1] + " · Tocca la prossima carta.";
    }
  }
  if (mossaInAttesa) messaggio = "Giocata inviata…";
  el("istruzione-turno").textContent = messaggio;
  el("istruzione-turno").parentElement.classList.toggle("scegli-presa", Boolean(turno && cartaScelta));
  aggiornaCountdownTurno();
  const haRisultati = Boolean(s.roundResult || stato.ultimaSmazzata);
  el("apri-punti").hidden = !haRisultati || stato.fase === "terminata";
}
function giocaCarta(carta, presa) {
  if (!mioTurno() || !stato.scopa.hand.includes(carta)) return;
  const opzioni = stato.scopa.legalMoves[carta] || [];
  if (opzioni.length ? !opzioni.some(opzione => stessaPresa(opzione, presa)) : presa.length > 0) return;
  if (!inviaSocket({ tipo:"scopa_mossa", partitaId, numeroMossa:stato.numeroMossa, card:carta, capture:presa })) return;
  cartaScelta = carta;
  cartePrese = presa;
  mossaInAttesa = true;
  timerMossaInAttesa = setTimeout(() => {
    // Una nuova istantanea conferma la giocata anche se la risposta è andata persa.
    if (!inviaSocket({ tipo:"scopa_entra", partitaId, stanza })) socket?.close();
  }, 3500);
  renderTavolo();
}
function apriRiepilogo() {
  const risultati = stato.scopa?.roundResult || stato.ultimaSmazzata;
  if (!risultati) return;
  el("titolo-riepilogo").textContent = "Punti della smazzata " + (risultati.round || stato.scopa.round);
  const tabella = document.createElement("table");
  const header = tabella.createTHead().insertRow();
  for (const titolo of ["Punti",nomePosto(0),nomePosto(1)]) {
    const cella = document.createElement("th");
    cella.scope = "col";
    cella.textContent = titolo;
    header.append(cella);
  }
  const corpo = tabella.createTBody();
  const semePunti = semeVisibile("denari");
  for (const [chiave, voce] of [["cards","Carte"],["denari",semePunti[0].toUpperCase() + semePunti.slice(1)],["settebello","Settebello"],["primiera","Primiera"],["scope","Scope"],["total","Totale"]]) {
    const riga = corpo.insertRow();
    const nome = document.createElement("th");
    nome.scope = "row";
    nome.textContent = voce;
    riga.append(nome);
    for (const punti of risultati.points) riga.insertCell().textContent = String(punti[chiave]);
  }
  el("risultati-smazzata").replaceChildren(tabella);
  el("riepilogo").showModal();
}
el("apri-punti").addEventListener("click",apriRiepilogo);
function creaAvatarMini(nome, avatar) {
  if (typeof avatar === "string" && avatar.trim()) {
    const immagine = document.createElement("img");
    immagine.className = "avatar-mini";
    immagine.src = avatar;
    immagine.alt = "Avatar di " + (nome || "giocatore");
    immagine.referrerPolicy = "no-referrer";
    return immagine;
  }
  const inizialeEl = document.createElement("div");
  inizialeEl.className = "avatar-mini";
  inizialeEl.style.background = coloreDaNome(nome);
  inizialeEl.textContent = iniziale(nome);
  inizialeEl.setAttribute("aria-hidden", "true");
  return inizialeEl;
}

function renderPannelloGiocatori() {
  const lista = document.getElementById("lista-giocatori");
  if (!lista) return;
  lista.textContent = "";

  const giocatori = giocatoriStato().sort((a, b) => {
    if (a.colore === b.colore) return 0;
    return a.colore === "bianco" ? -1 : 1;
  });

  for (const giocatore of giocatori) {
    const attivo = stato.fase === "in_corso" && giocatore.colore === stato.turno;
    const card = document.createElement("div");
    card.className = "giocatore-card" + (attivo ? " attivo" : "");
    card.appendChild(creaAvatarMini(giocatore.nome || giocatore.nickname, giocatore.avatar));

    const link = document.createElement("a");
    link.href = "/profilo-pubblico.html?nickname=" + encodeURIComponent(giocatore.nome || giocatore.nickname || "");
    link.target = "_blank";
    link.rel = "noopener";
    link.style.color = "inherit";
    link.style.textDecoration = "none";
    link.style.flexGrow = "1";
    link.textContent = giocatore.nome || giocatore.nickname || "Giocatore";
    card.appendChild(link);

    const elo = document.createElement("span");
    elo.className = "stato-media";
    elo.textContent = "ELO " + (Number.isFinite(Number(giocatore.elo)) ? Math.round(Number(giocatore.elo)) : "—");
    elo.title = "ELO Scopa";
    card.appendChild(elo);

    if (attivo) {
      const countdown = document.createElement("span");
      countdown.className = "countdown-turno";
      countdown.id = "countdown-turno";
      countdown.textContent = "⏱ --s";
      card.appendChild(countdown);
    }

    lista.appendChild(card);
  }
}

function aggiornaInterfacciaPartita() {
  const rigaTurno = document.getElementById("riga-turno");
  const messaggi = document.getElementById("messaggi-gioco");
  const inCorso = stato.fase === "in_corso";
  const coloreLocale = coloreUtenteDaPartita(stato);
  const mioTurno = inCorso && !!coloreLocale && stato.turno === coloreLocale;

  if (rigaTurno) {
    if (stato.fase === "attesa_giocatori") rigaTurno.textContent = "⏳ In attesa dell'avversario…";
    else if (stato.fase === "terminata") rigaTurno.textContent = "Partita terminata";
    else if (spettatore && inCorso) {
      const attivo = giocatoriStato().find(g => g.colore === stato.turno);
      rigaTurno.textContent = attivo ? "Turno di " + attivo.nome : "Partita in corso";
    } else rigaTurno.textContent = mioTurno ? "● È il tuo turno!" : "⏳ In attesa…";
  }

  if (messaggi) {
    if (stato.fase === "attesa_giocatori") messaggi.textContent = "In attesa dell'avversario…";
    else messaggi.textContent = "";
  }
}

function render(aggiornaTavolo = true) {
  if (aggiornaTavolo) renderTavolo();
  renderPannelloGiocatori();
  aggiornaInterfacciaPartita();
  const chatAttiva = !spettatore && stato.chatAttiva !== false;
  el("chat-wrapper").hidden = !chatAttiva;
  if (!chatAttiva) chiudiChat();
}

function applicaStato(partita) {
  if (!partita || (partita.id && partita.id !== partitaId)) return;
  if (!attesaSnapshot && partita.numeroMossa < stato.numeroMossa) return;
  const precedente = stato;
  const mossaNuova = partita.numeroMossa > precedente.numeroMossa;
  const primoAvvio = !precedente.scopa && partita.numeroMossa === 0;
  const animazioneInvariata = !attesaSnapshot && !mossaInAttesa && partita.fase === "in_corso" &&
    precedente.fase === partita.fase && precedente.numeroMossa === partita.numeroMossa && window.MovimentiScopa.inCorso();
  const passoSingolo = !attesaSnapshot && partita.numeroMossa === precedente.numeroMossa + 1;
  const geometria = (primoAvvio || passoSingolo || (precedente.fase !== "in_corso" && partita.fase === "in_corso" && partita.numeroMossa === 0))
    ? window.MovimentiScopa.prima() : null;
  if (attesaSnapshot || mossaNuova || partita.fase !== "in_corso") azzeraScelta();
  attesaSnapshot = false;
  mossaInAttesa = false;
  clearTimeout(timerMossaInAttesa);
  stato = {...precedente, ...partita};
  sincronizzaIdentitaDaPartita(stato);
  if (!spettatore) aggiornaNomiPartecipanti({giocatori:giocatoriStato()});
  render(!animazioneInvariata);
  if (stato.fase === "in_corso") mostraPresentazioneSfida();
  const durataMossa = geometria && !presentazioneSfidaAperta
    ? window.MovimentiScopa.dopo(geometria, precedente, stato) : 0;
  if (passoSingolo && !presentazioneSfidaAperta) {
    suonaCarta("posa");
    if (!animazioniCarteAttive()) {
      if (stato.ultimoMovimento?.captured?.length) suonaCarta("raccolta");
      if (stato.scopa?.deckCount < precedente.scopa?.deckCount || stato.scopa?.round !== precedente.scopa?.round) {
        suonaCarta("distribuzione");
      }
    }
  }
  if (mossaNuova && stato.fase === "in_corso") {
    if (stato.scopa?.lastMove?.scopa) mostraMessaggioGiocoGrande("Scopa!", {dettaglio:nomePosto(stato.scopa.lastMove.seat), durata:1050});
    if (stato.scopa?.round !== precedente.scopa?.round && precedente.scopa) {
      const ultima = stato.ultimaSmazzata;
      const avanzi = ultima?.leftovers?.length
        ? "Le carte rimaste vanno a " + nomePosto(ultima.lastCapture) + " per l’ultima presa. " : "";
      mostraNotificaGioco(avanzi + "Nuova smazzata. Vedi «Ultimi punti».");
    }
    if (mioTurno()) suonaTuoTurno();
  }
  if (stato.fase === "terminata") setTimeout(mostraVittoria, durataMossa || 0);
  segnalaStatoInizialeRicevuto();
}
function aggiornaCountdownTurno() {
  const el = document.getElementById("countdown-turno");
  if (!stato.scadenzaTurno || stato.fase !== "in_corso") {
    if (el) el.textContent = "⏱ --s";
    return;
  }

  const secondi = Math.max(0, Math.ceil((Number(stato.scadenzaTurno) - Date.now()) / 1000));
  const orologio = document.querySelector(".postazione.di-mano .orologio");
  if (orologio) {
    orologio.textContent = String(secondi);
    orologio.style.setProperty("--residuo", Math.min(100, secondi * 100000 / (stato.durataTurnoMs || 60000)) + "%");
  }
  if (el) {
    el.textContent = "⏱ " + secondi + "s";
    el.classList.toggle("countdown-scaduto", secondi <= 5);
  }

  const chiave = stato.numeroMossa + ":" + stato.turno;
  if (secondi <= 10 && secondi > 0 && avvisoTempoChiave !== chiave && stato.turno === coloreUtenteDaPartita(stato)) {
    avvisoTempoChiave = chiave;
    suonaAvvisoTempo();
  }
}

function mostraVittoria() {
  if (vittoriaMostrata) return;
  vittoriaMostrata = true;
  chiudiPresentazioneSfida();
  impostaMediaPartitaAttiva(false);
  const vincitore = stato.giocatori?.[stato.vincitoreUid];
  if (spettatore) { spettatore.esito(vincitore?.nome || vincitore?.nickname); return; }
  chiudiMenu();
  chiudiChat();
  chiudiPannelloGiocatori();
  if (risolviConfermaGioco) chiudiConfermaGioco(false);
  el("riepilogo").close();
  suonaVittoria();
  window.mostraRisultatoScopa(stato);
}

/* =========================================================
   CHAT
   ========================================================= */

function aggiornaBadgeChatPartita() {
  const badge = document.getElementById("badge-chat-partita");
  if (!badge) return;
  if (messaggiChatNonLetti > 0) {
    badge.style.display = "flex";
    badge.textContent = messaggiChatNonLetti > 9 ? "9+" : String(messaggiChatNonLetti);
  } else {
    badge.style.display = "none";
  }
}

function aggiungiMessaggioChatPartita(nome, testo) {
  suonaMessaggioChat();
  const box = document.getElementById("chat-messaggi");
  if (!box) return;
  const riga = document.createElement("div");
  riga.className = "chat-msg";
  const autore = document.createElement("b");
  autore.textContent = (nome || "Giocatore") + ":";
  riga.append(autore, document.createTextNode(" " + (testo || "")));
  box.appendChild(riga);
  box.scrollTop = box.scrollHeight;

  const pannelloChat = document.getElementById("pannello-chat");
  if (pannelloChat && pannelloChat.classList.contains("nascosto")) {
    messaggiChatNonLetti++;
    aggiornaBadgeChatPartita();
  }
}

function inviaChatPartita() {
  if (spettatore || stato.chatAttiva === false) return;
  const input = document.getElementById("chat-input");
  if (!input) return;
  const testo = input.value.trim();
  if (!testo) return;
  if (inviaSocket({ tipo: "scopa_chat", partitaId: stato.id || partitaId, messaggio: testo })) input.value = "";
  else mostraNotificaGioco("Connessione assente: il messaggio non è stato inviato.");
}

/* =========================================================
   MENU / PANNELLI
   ========================================================= */

const chiudiMenu = window.MenuPartita.chiudi;

function chiudiPannelloGiocatori() {
  document.getElementById("pannello-giocatori")?.classList.remove("aperto");
  document.getElementById("backdrop-giocatori")?.classList.remove("aperto");
  const bottone = document.getElementById("btn-giocatori");
  if (bottone) {
    bottone.setAttribute("aria-expanded", "false");
    bottone.setAttribute("aria-label", "Mostra giocatori");
  }
}

function chiudiChat() {
  document.getElementById("pannello-chat")?.classList.add("nascosto");
  const bottone = document.getElementById("btn-chat");
  if (bottone) {
    bottone.setAttribute("aria-expanded", "false");
    bottone.setAttribute("aria-label", "Apri chat");
  }
}

function urlLobby() {
  return stanza ? "lobbyscopa.html?stanza=" + encodeURIComponent(stanza) : "lobbyscopa.html";
}
let rientroLobbyInCorso = false;
function tornaAllaLobby() {
  if (rientroLobbyInCorso) return;
  rientroLobbyInCorso = true;
  paginaInChiusura = true;
  window.rientraInLobby(urlLobby(), spettatore ? null : socket, inviaSocket);
}

let risolviConfermaGioco = null;
function chiudiConfermaGioco(esito) {
  const overlay = document.getElementById("overlay-conferma-gioco");
  if (overlay) {
    overlay.classList.remove("aperto");
    overlay.setAttribute("aria-hidden", "true");
  }
  const risolvi = risolviConfermaGioco;
  risolviConfermaGioco = null;
  if (typeof risolvi === "function") risolvi(!!esito);
}

function chiediConfermaGioco({ titolo, messaggio, testoConferma } = {}) {
  const overlay = document.getElementById("overlay-conferma-gioco");
  const titoloEl = document.getElementById("titolo-conferma-gioco");
  const testoEl = document.getElementById("testo-conferma-gioco");
  const annulla = document.getElementById("btn-annulla-conferma-gioco");
  const conferma = document.getElementById("btn-conferma-gioco");
  if (!overlay || !annulla || !conferma) return Promise.resolve(false);

  if (risolviConfermaGioco) chiudiConfermaGioco(false);
  if (titoloEl) titoloEl.textContent = titolo || "Confermare l'operazione?";
  if (testoEl) testoEl.textContent = messaggio || "Vuoi continuare?";
  conferma.textContent = testoConferma || "Conferma";
  overlay.classList.add("aperto");
  overlay.setAttribute("aria-hidden", "false");

  return new Promise(resolve => {
    risolviConfermaGioco = resolve;
    annulla.onclick = () => chiudiConfermaGioco(false);
    conferma.onclick = () => chiudiConfermaGioco(true);
    overlay.onclick = evento => {
      if (evento.target === overlay) chiudiConfermaGioco(false);
    };
    annulla.focus();
  });
}

async function abbandonaPartita() {
  chiudiMenu();
  const confermato = await chiediConfermaGioco({
    titolo: "Abbandonare la partita?",
    messaggio: "Uscirai dalla partita e tornerai alla Lobby.",
    testoConferma: "Abbandona"
  });
  if (!confermato) return;
  if (!inviaSocket({ tipo: "scopa_abbandona", partitaId: stato.id || partitaId })) {
    mostraNotificaGioco("Connessione assente: attendi la riconnessione prima di abbandonare la partita.");
    return;
  }
  paginaInChiusura = true;
  setTimeout(tornaAllaLobby, 120);
}

/* =========================================================
   WEBSOCKET SCOPA
   ========================================================= */

function gestisciMessaggioSocket(dati) {
  if (!dati || typeof dati !== "object") return;

  if (spettatore?.gestisci(dati)) {
    paginaInChiusura = true;
    return;
  }
  aggiornaNomiPartecipanti(dati);
  if (!spettatore && typeof dati.mediaAttiva === "boolean") impostaMediaPartitaAttiva(dati.mediaAttiva);

  if (dati.tipo === "scopa_identita") {
    mioUid = dati.uid || mioUid;
    sincronizzaIdentitaDaPartita(stato,dati.colore);
    render();
    return;
  }
  if (dati.tipo === "scopa_stato") {
    if (dati.uid && !spettatore) mioUid = dati.uid;
    applicaStato(dati.partita);
    return;
  }

  if (dati.tipo === "scopa_chat") {
    aggiungiMessaggioChatPartita(dati.nickname || "Giocatore", dati.messaggio || "");
    return;
  }
  if (dati.tipo === "scopa_fine") {
    applicaStato({
      ...dati.partita, fase: "terminata", risultatiElo: dati.risultatiElo,
      vincitoreUid: dati.vincitoreUid ?? dati.partita?.vincitoreUid,
      motivoFine: dati.motivo || dati.partita?.motivoFine
    });
    return;
  }

  if (dati.tipo === "scopa_rivincita") {
    mostraNotificaGioco(dati.messaggio || "L'avversario chiede una rivincita.");
    return;
  }

  if (dati.tipo === "statoMedia") { gestisciStatoMedia(dati); return; }
  if (dati.tipo === "configMedia") { aggiornaConfigurazioneIce(dati.configurazioneIce); return; }
  if (dati.tipo === "webrtc-offer") { gestisciPromessaWebRtc(gestisciOffertaRicevuta(dati.mittenteUid, dati.sdp)); return; }
  if (dati.tipo === "webrtc-answer") { gestisciPromessaWebRtc(gestisciRispostaRicevuta(dati.mittenteUid, dati.sdp)); return; }
  if (dati.tipo === "webrtc-ice-candidate") { gestisciPromessaWebRtc(gestisciCandidatoRicevuto(dati.mittenteUid, dati.candidate)); return; }

  if (dati.tipo === "scopa_errore") {
    const mossaRifiutata = mossaInAttesa;
    mossaInAttesa = false;
    clearTimeout(timerMossaInAttesa);
    azzeraScelta();
    const errore = dati.errore || "Operazione non consentita.";
    mostraNotificaGioco(errore);
    if (/non trovata|non fai parte|inesistente/i.test(errore)) {
      paginaInChiusura = true;
      terminaCaricamento("Partita non disponibile");
      setTimeout(tornaAllaLobby, 1800);
    } else if (mossaRifiutata) {
      attesaSnapshot = true;
      inviaSocket({tipo:"scopa_entra",partitaId,stanza});
    }
    render();
    return;
  }
  if (dati.tipo === "sessioneScaduta") {
    paginaInChiusura = true;
    window.location.href = ORIGINE_SERVER + "/login.html?redirect=" + encodeURIComponent(window.location.href);
  }
}

function connetti() {
  clearTimeout(timerRiconnessione);
  if (paginaInChiusura) return;
  if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) return;

  const q = new URLSearchParams({ gioco: "scopa", stanza });
  if (spettatore) q.set("spettatore", "1");
  const token = tokenAutenticazione();
  if (token) q.set("token", token);
  if (partitaId) q.set("partita", partitaId);

  let ws;
  try {
    ws = new WebSocket(URL_WEBSOCKET + "/?" + q.toString());
    socket = ws;
  } catch (errore) {
    console.error("Apertura WebSocket non riuscita:", errore);
    impostaStatoConnessione(true);
    timerRiconnessione = setTimeout(connetti, 1800);
    return;
  }

  ws.onopen = () => {
    attesaSnapshot = true;
    mossaInAttesa = false;
    clearTimeout(timerMossaInAttesa);
    impostaStatoConnessione(false);
    aggiornaCaricamento("Sincronizzazione partita…", 70);

    if (socket === ws) {
      inviaSocket({ tipo: spettatore ? "spettatore_entra" : "scopa_entra", partitaId: partitaId || null, stanza });
    }
  };

  ws.onmessage = evento => {
    if (socket !== ws) return;

    let dati;
    try {
      dati = JSON.parse(evento.data);
    } catch (errore) {
      console.error("Messaggio WebSocket non valido:", errore);
      return;
    }
    gestisciMessaggioSocket(dati);
  };

  ws.onerror = () => {};

  ws.onclose = () => {
    if (socket !== ws) return;

    socket = null;
    if (paginaInChiusura || stato.fase === "terminata") return;

    window.MovimentiScopa.ferma();
    attesaSnapshot = true;
    mossaInAttesa = false;
    azzeraScelta();
    render();
    clearTimeout(timerMossaInAttesa);
    impostaStatoConnessione(true);

    const messaggi = document.getElementById("messaggi-gioco");
    if (messaggi) messaggi.textContent = "Connessione persa — riconnessione in corso…";

    clearTimeout(timerRiconnessione);
    timerRiconnessione = setTimeout(connetti, 1800);
  };
}

async function avvia() {
  inizializzaGestioneLayout();
  aggiornaTestoBottoneSuoni();
  render();

  if (!partitaId) {
    aggiornaCaricamento("Partita non specificata", 100);
    terminaCaricamento("Partita non specificata");
    mostraNotificaGioco("Manca l'identificativo della partita. Ritorno alla lobby…");
    setTimeout(tornaAllaLobby, 1800);
    return;
  }

  timerMassimoCaricamento = setTimeout(() => {
    const overlay = document.getElementById("overlay-caricamento");
    if (overlay && !overlay.classList.contains("caricamento-finito")) {
      document.body.classList.remove("caricamento-in-corso");
      overlay.classList.add("caricamento-finito");
      mostraNotificaGioco("Il caricamento sta richiedendo più tempo del previsto. La connessione continuerà in automatico.");
    }
  }, 20000);

  aggiornaCaricamento("Verifica accesso…", 25);
  let profilo;
  try {
    const token = tokenAutenticazione();
    const opzioni = {
      credentials: "include",
      cache: "no-store",
      headers: token ? { Authorization: "Bearer " + token } : {}
    };
    let risposta = await fetch(ORIGINE_SERVER + "/api/me-menu", opzioni);
    if (token && (risposta.status === 401 || risposta.status === 403)) {
      risposta = await fetch(ORIGINE_SERVER + "/api/me-menu", { credentials: "include", cache: "no-store" });
      if (risposta.ok) {
        try { if (sessionStorage.getItem(CHIAVE_TOKEN_AUTH) === token) sessionStorage.removeItem(CHIAVE_TOKEN_AUTH); } catch (_) {}
      }
    }
    if (risposta.status === 401 || risposta.status === 403) {
      paginaInChiusura = true;
      window.location.href = ORIGINE_SERVER + "/login.html?redirect=" + encodeURIComponent(window.location.href);
      return;
    }
    if (risposta.ok) {
      profilo = await risposta.json();
      if (profilo && profilo.uid) mioUid = profilo.uid;
      if (profilo?.uid && !spettatore) window.MusicaYouTube?.avvia(profilo.preferenze, ORIGINE_SERVER, tokenAutenticazione);
    }
  } catch (errore) {
    console.warn("Verifica HTTP non disponibile, provo il WebSocket:", errore);
  }

  window.PreferenzaMazzo.collega({
    selettore: el("mazzo-regionale"), mazzi: window.mazziScopa, profilo,
    origine: ORIGINE_SERVER, leggiToken: tokenAutenticazione,
    applica: applicaMazzo, stato: el("stato-mazzo")
  });
  aggiornaCaricamento("Connessione alla partita…", 55);
  connetti();
}

/* =========================================================
   EVENTI UI
   ========================================================= */

window.MenuPartita.inizializza(() => {
  chiudiChat();
  chiudiPannelloGiocatori();
});

const btnGiocatori = document.getElementById("btn-giocatori");
if (btnGiocatori) {
  btnGiocatori.onclick = evento => {
    evento.stopPropagation();
    const pannello = document.getElementById("pannello-giocatori");
    if (!pannello) return;
    const staPerAprirsi = !pannello.classList.contains("aperto");
    if (staPerAprirsi) {
      chiudiMenu();
      chiudiChat();
    }
    const aperto = pannello.classList.toggle("aperto");
    document.getElementById("backdrop-giocatori")?.classList.toggle("aperto", aperto);
    btnGiocatori.setAttribute("aria-expanded", aperto ? "true" : "false");
    btnGiocatori.setAttribute("aria-label", aperto ? "Nascondi giocatori" : "Mostra giocatori");
  };
}

document.getElementById("backdrop-giocatori")?.addEventListener("click", chiudiPannelloGiocatori);

const btnChat = document.getElementById("btn-chat");
if (btnChat) {
  btnChat.onclick = evento => {
    evento.stopPropagation();
    const pannello = document.getElementById("pannello-chat");
    if (!pannello) return;
    const staPerAprirsi = pannello.classList.contains("nascosto");
    if (staPerAprirsi) {
      chiudiMenu();
      chiudiPannelloGiocatori();
    }
    const aperto = pannello.classList.toggle("nascosto") === false;
    btnChat.setAttribute("aria-expanded", aperto ? "true" : "false");
    btnChat.setAttribute("aria-label", aperto ? "Chiudi chat" : "Apri chat");
    if (aperto) {
      messaggiChatNonLetti = 0;
      aggiornaBadgeChatPartita();
      setTimeout(() => document.getElementById("chat-input")?.focus(), 0);
    }
  };
}

document.getElementById("chat-input")?.addEventListener("keydown", evento => {
  if (evento.key === "Enter" && !evento.isComposing) {
    evento.preventDefault();
    inviaChatPartita();
  }
});

document.addEventListener("keydown", evento => {
  if (evento.key !== "Escape") return;
  chiudiMenu(true);
  chiudiChat();
  chiudiPannelloGiocatori();
  if (risolviConfermaGioco) chiudiConfermaGioco(false);
});

window.addEventListener("beforeunload", () => {
  pulisciMediaPagina();
});

aggiornaInterfacciaMedia(mediaRichiestaDaLobby ? "Verifica impostazioni del tavolo…" : "Non attiva", false);
setInterval(aggiornaCountdownTurno, 250);
avvia();
