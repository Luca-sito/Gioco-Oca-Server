"use strict";

// Tracciati comuni ai menu di creazione e alle schede dei tavoli.
window.IconeLobby = Object.freeze({
  "numeroGiocatori": "M15 20v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2 M12 7a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0 M16 4a3.4 3.4 0 0 1 0 6.5 M17 13a5 5 0 0 1 5 5v2",
  "tempo": "M21 13a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M12 8v5l3 2 M10 1h4",
  "puntiVittoria": "M6 3h12v5a6 6 0 0 1-12 0Z M6 5H2v1q0 5 5 5 M18 5h4v1q0 5-5 5 M12 14v6 M8 21h8",
  "tipoPartita": "M3 9h18v12H3Z M7 9V7a5 5 0 0 1 10 0v2 M12 14v3",
  "mediaPartita": "M15 9l6-3v12l-6-3 M2 6h13v12H2Z",
  "tema": "M20 15a9 9 0 0 1-11-12 9.5 9.5 0 1 0 11 12Z",
  "pubblica": "M3 10h18v11H3Z M7 10V7a5 5 0 0 1 10 0 M12 14v3",
  "off": "M3 3l18 18 M6 6H2v12h13v-3 M10 6h5v4l6-4v11",
  "chiaro": "M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0 M12 1v2 M12 21v2 M1 12h2 M21 12h2 M4 4l1 1 M19 19l1 1 M4 20l1-1 M19 5l1-1",
  "creatore": "M3 19 2 6l6 5 4-8 4 8 6-5-1 13H3Z M4 15h16",
  "classifica": "M3 21V10h6v11 M9 21V3h6v18 M15 21V13h6v8H3",
  "divertimento": "M6 3H18Q21 3 21 6V18Q21 21 18 21H6Q3 21 3 18V6Q3 3 6 3 M8 8h.1 M12 12h.1 M16 16h.1 M8 16h.1 M16 8h.1",
  "spettatori": "M2 12Q12 -3 22 12Q12 27 2 12Z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
  "invito": "M12 5v14 M5 12h14",
  "avviata": "M6 3l14 9-14 9Z",
  "audio": "M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0Z M5 11a7 7 0 0 0 14 0 M12 18v4 M9 22h6"
});

window.SchedePartita = {
  icona(nome) {
    return '<svg class="icona-scheda" aria-hidden="true" viewBox="0 0 24 24"><path d="' + IconeLobby[nome] + '"/></svg>';
  },

  azioneSpettatore(partita, partecipa, paginaGioco, stanza) {
    if (partecipa || partita.spettatoriDisponibili !== true) return "";
    const massimo = Number(partita.maxSpettatori);
    const spettatori = Number(partita.numSpettatori);
    if (spettatori >= massimo) {
      return '<button type="button" class="btn-spettatore" disabled>Spettatori al completo</button>';
    }
    const link = new URL(paginaGioco, location.href);
    link.search = new URLSearchParams({ partita: partita.id, stanza, spettatore: "1" });
    return '<a class="btn-spettatore" href="' + link.href.replaceAll("&", "&amp;") + '">Fai da spettatore</a>';
  },

  disegna({ partita, creatore, cellulare, giocatori, azioni }) {
    const privata = partita.modalita === "privata";
    const secondi = Number(partita.tempo);
    const dettagli = [
      ["creatore", creatore],
      privata ? ["tipoPartita", "Privata"] : ["pubblica", "Pubblica"],
      partita.mediaAttiva !== true ? ["off", "Chiamata disattiva"] :
        cellulare ? ["audio", "Chiamata attiva · solo audio"] : ["mediaPartita", "Webcam e microfono attivi"],
      partita.classificata === false ? ["divertimento", "Divertimento · ELO invariato"] : ["classifica", "Classifica · ELO attivo"]
    ];
    if (partita.puntiVittoria != null) dettagli.push(["puntiVittoria", (partita.puntiVittoria === 7 ? 7 : 11) + " punti"]);
    dettagli.push(
      ["tempo", secondi + " secondi"],
      ["numeroGiocatori", Number(partita.numGiocatoriAttuali) + " su " + Number(partita.maxGiocatori)]
    );
    if (partita.spettatoriDisponibili) dettagli.push(["spettatori", Number(partita.numSpettatori) + " su " + Number(partita.maxSpettatori) + " spettatori"]);

    return `
      <article class="scheda-partita">
        <div class="corpo-scheda-partita">
          <div class="giocatori-mini">${giocatori}</div>
          <div class="info-partita">${dettagli.map(([icona, testo]) => `<span>${this.icona(icona)}${testo}</span>`).join("")}</div>
        </div>
        <div class="azioni-scheda">${azioni}</div>
      </article>`;
  }
};
