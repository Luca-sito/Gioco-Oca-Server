"use strict";

const crypto = require("node:crypto");
const motore = require("./motore.cjs");

const colori = ["bianco", "nero"];
const mescola = () => crypto.randomInt(0x100000000) / 0x100000000;

module.exports = function creaScopa(segreto) {
  const chiave = crypto.hkdfSync("sha256", segreto, "", "giochisocieta/scopa/partite/v1", 32);

  // I tavoli creati prima dell'introduzione della scelta restano a 11 punti.
  function opzioni({puntiVittoria}) {
    return {puntiVittoria: puntiVittoria === 7 || puntiVittoria === "7" ? 7 : motore.TARGET};
  }

  function avvia(partita) {
    partita.motoreScopa = motore.newMatch({target: opzioni(partita).puntiVittoria, rng: mescola});
    partita.turno = colori[partita.motoreScopa.turn];
  }

  function vista(partita, uid) {
    if (!partita.motoreScopa) return {scopa: null};
    const indice = colori.indexOf(partita.giocatori[uid]?.colore);
    return {
      scopa: motore.view(partita.motoreScopa, indice < 0 ? null : indice),
      ultimaSmazzata: partita.ultimaSmazzata || null,
      ripresaScopa: partita.motoreScopa.ripresaScopa || null
    };
  }

  function gioca(partita, uid, dati) {
    if (dati.numeroMossa !== partita.numeroMossa) {
      return {ok: false, errore: "Il tavolo è cambiato. Scegli di nuovo la carta."};
    }
    const stato = partita.motoreScopa;
    const indice = colori.indexOf(partita.giocatori[uid].colore);
    try {
      motore.play(stato, indice, dati.card, dati.capture);
    } catch (errore) {
      if (!errore.code) throw errore;
      return {ok: false, errore: errore.message};
    }
    partita.ultimoMovimento = {uid, ...stato.lastMove};
    partita.numeroMossa++;
    if (stato.roundResult) {
      partita.ultimaSmazzata = {round: stato.round, ...stato.roundResult};
      if (stato.phase === "matchOver") {
        return {ok: true, vincitore: colori[stato.winner]};
      }
      // Durante il riepilogo nessuna mano è distribuita e il tempo di mossa è fermo.
      stato.ripresaScopa = Date.now() + 15000;
      partita.turno = null;
      return {ok: true};
    }
    partita.turno = colori[stato.turn];
    return {ok: true};
  }

  function pronto(partita, uid, numeroMossa) {
    if (partita.motoreScopa?.phase !== "roundOver" || numeroMossa !== partita.numeroMossa ||
        !Object.hasOwn(partita.giocatori, uid)) return false;
    partita.prontiScopa ??= new Set();
    partita.prontiScopa.add(uid);
    return partita.prontiScopa.size === 2;
  }

  function riprendi(partita) {
    const stato = partita.motoreScopa;
    if (stato?.phase !== "roundOver") return false;
    delete partita.prontiScopa;
    delete stato.ripresaScopa;
    motore.nextRound(stato, mescola);
    partita.turno = colori[stato.turn];
    return true;
  }

  // Salva anche mani vuote e ordine del mazzo al riavvio. La fotografia privata
  // viene cifrata prima di entrare nel ramo Firebase condiviso con i dati di stanza.
  function salva(partita) {
    if (!partita.motoreScopa) return opzioni(partita);
    const iv = crypto.randomBytes(12);
    const cifra = crypto.createCipheriv("aes-256-gcm", chiave, iv);
    cifra.setAAD(Buffer.from(partita.id));
    const dati = JSON.stringify({stato: partita.motoreScopa, ultimaSmazzata: partita.ultimaSmazzata || null});
    const cifrato = Buffer.concat([cifra.update(dati, "utf8"), cifra.final()]);
    return {salvataggioCarte: Buffer.concat([iv, cifra.getAuthTag(), cifrato]).toString("base64")};
  }

  function ripristina(partita) {
    const blob = Buffer.from(partita.salvataggioCarte, "base64");
    const decifra = crypto.createDecipheriv("aes-256-gcm", chiave, blob.subarray(0, 12));
    decifra.setAAD(Buffer.from(partita.id));
    decifra.setAuthTag(blob.subarray(12, 28));
    const dati = JSON.parse(Buffer.concat([decifra.update(blob.subarray(28)), decifra.final()]).toString("utf8"));
    partita.motoreScopa = dati.stato;
    partita.puntiVittoria = dati.stato.target;
    partita.ultimaSmazzata = dati.ultimaSmazzata;
    partita.turno = colori[dati.stato.turn] || null;
    delete partita.salvataggioCarte;
  }

  return {opzioni, avvia, vista, gioca, pronto, riprendi, salva, ripristina};
};
