"use strict";

window.mostraRisultatoScopa = function (partita) {
  const dialogo = document.getElementById("overlay-vittoria");
  const dati = partita.scopa;
  const mioPosto = dati?.seat === 1 ? 1 : 0;
  const posti = [mioPosto, 1 - mioPosto];
  const giocatori = giocatoriStato();
  const sfidanti = posti.map(posto => {
    const colore = posto === 0 ? "bianco" : "nero";
    const giocatore = giocatori.find(g => g.colore === colore);
    return {
      nome: nomePosto(posto),
      avatar: giocatore?.avatar,
      elo: giocatore?.elo,
      risultato: partita.risultatiElo?.[giocatore?.uid],
      vincitore: Boolean(giocatore && giocatore.uid === partita.vincitoreUid)
    };
  });

  function elemento(tipo, testo, classe) {
    const nodo = document.createElement(tipo);
    if (testo != null) nodo.textContent = testo;
    if (classe) nodo.className = classe;
    return nodo;
  }

  function variazione(valore) {
    if (!Number.isFinite(valore)) return "—";
    return valore > 0 ? "+" + valore : String(valore);
  }

  function profilo(giocatore) {
    const blocco = elemento("div", null, "finale-profilo");
    const nome = elemento("strong", giocatore.nome);
    const stelle = elemento("span", null, "sfida-stelle");
    stelle.innerHTML = htmlStelle(giocatore.elo);
    stelle.setAttribute("aria-label", stelleDaElo(giocatore.elo) + " stelle su 5");
    blocco.append(creaAvatarMini(giocatore.nome, giocatore.avatar), nome, stelle);
    return blocco;
  }

  const vincitore = sfidanti.find(g => g.vincitore);
  if (vincitore) {
    el("testo-vincitore").replaceChildren(elemento("strong", vincitore.nome), " vince");
  } else {
    el("testo-vincitore").textContent = "Partita in parità";
  }
  el("scopa-motivo-fine").textContent = dati?.roundResult ? "" : partita.motivoFine || "";
  el("finale-sfida").replaceChildren(profilo(sfidanti[0]), elemento("b", "VS"), profilo(sfidanti[1]));

  function riga(pannello, titolo, valori, classe) {
    const riga = elemento("div", null, "finale-riga");
    if (classe) riga.classList.add(classe);
    const [sinistra, destra] = valori.map(valore => elemento("strong", valore ?? "—"));
    riga.append(sinistra, elemento("span", titolo), destra);
    pannello.append(riga);
    return [sinistra, destra];
  }

  // In caso di abbandono o tempo scaduto la smazzata incompleta non assegna punti.
  const ultima = dati?.roundResult;
  const punti = posti.map(i => ultima?.points[i]);
  const totali = posti.map(i => dati?.scores[i] ?? 0);
  const seme = semeVisibile("denari");
  const voci = [
    ["cards", "Carte"], ["denari", seme[0].toUpperCase() + seme.slice(1)],
    ["settebello", "Settebello"], ["primiera", "Primiera"], ["scope", "Scope"]
  ];
  const risultato = el("finale-risultato");
  const dettagli = el("finale-dettagli");
  if (ultima) {
    riga(risultato, "Precedente", totali.map((n, i) => n - punti[i].total), "precedente");
    const celle = riga(risultato, "Attuale", punti.map(p => p.total), "attuale");
    celle.forEach((cella, indice) => {
      for (const [chiave, voce] of voci) {
        const valore = punti[indice][chiave];
        if (valore) cella.append(elemento("small", chiave === "scope" ? (valore === 1 ? "Scopa" : valore + " scope") : voce));
      }
    });
    dettagli.append(elemento("p", "Ultima smazzata · conteggi e punti assegnati"));
    for (const [chiave, voce] of voci) {
      const valori = posti.map(i => {
        const conteggio = ultima.counts[i][chiave];
        const premio = ultima.points[i][chiave];
        return (conteggio ?? "—") + (premio ? " (+" + premio + ")" : "");
      });
      riga(dettagli, voce, valori);
    }
    riga(dettagli, "Punti", punti.map(p => p.total), "totale");
    if (ultima.leftovers.length) {
      const chi = nomePosto(ultima.lastCapture);
      const carte = ultima.leftovers.map(nomeCarta).join(", ");
      dettagli.append(elemento("p", "Carte rimaste a " + chi + " per l’ultima presa (" + carte + ")."));
    }
  } else {
    risultato.append(elemento("p", "Punteggio delle smazzate completate"));
    dettagli.append(elemento("p", "Smazzata interrotta. Si contano solo i punti già assegnati."));
    riga(dettagli, "Carte raccolte", posti.map(i => dati?.capturedCounts[i]));
    riga(dettagli, "Scope", posti.map(i => dati?.sweeps[i]));
  }
  riga(risultato, "Finale", totali, "totale");

  const elo = el("finale-elo");
  const esiti = sfidanti.map(g => g.risultato);
  if (esiti.every(Boolean)) {
    elo.append(elemento("p", partita.classificata === false ? "Partita divertimento · ELO invariato" : "Partita classificata"));
    riga(elo, "Precedente", esiti.map(e => e.eloPrima));
    riga(elo, "Variazione", esiti.map(e => variazione(e.variazione)));
    riga(elo, "Finale", esiti.map(e => e.eloDopo), "totale");
  } else {
    elo.append(elemento("p", "Aggiornamento ELO non disponibile."));
  }
  const delta = esiti[0]?.variazione;
  el("finale-variazione").textContent = variazione(delta);
  if (delta) el("finale-variazione").className = delta > 0 ? "positivo" : "negativo";
  const stelle = stelleDaElo(sfidanti[0].elo);
  el("finale-stelle").textContent = stelle + (stelle === 1 ? " stella" : " stelle");
  const raccolte = dati?.capturedCounts[mioPosto] ?? 0;
  el("finale-carte").textContent = raccolte + (raccolte === 1 ? " carta" : " carte");

  const schede = Array.from(dialogo.querySelectorAll('[role="tab"]'));
  function seleziona(scelta) {
    for (const scheda of schede) {
      const attiva = scelta === scheda;
      scheda.tabIndex = attiva ? 0 : -1;
      scheda.setAttribute("aria-selected", String(attiva));
      el(scheda.getAttribute("aria-controls")).hidden = !attiva;
    }
    scelta.focus();
  }
  schede.forEach((scheda, i) => {
    scheda.onclick = () => seleziona(scheda);
    scheda.onkeydown = evento => {
      const tasti = { ArrowRight: (i + 1) % 3, ArrowLeft: (i + 2) % 3, Home: 0, End: 2 };
      if (!Object.hasOwn(tasti, evento.key)) return;
      evento.preventDefault();
      seleziona(schede[tasti[evento.key]]);
    };
  });
  const riapri = el("apri-finale");
  riapri.hidden = false;
  riapri.onclick = () => dialogo.showModal();
  el("mostra-tavolo").onclick = () => dialogo.close();
  dialogo.onclose = () => riapri.focus();
  el("esci-partita").onclick = tornaAllaLobby;
  const scadenza = Date.now() + 300000;
  function aggiornaUscita() {
    const secondi = Math.max(0, Math.ceil((scadenza - Date.now()) / 1000));
    el("tempo-uscita").textContent = "Uscita tra " + secondi + " s";
    if (!secondi) {
      clearInterval(timer);
      tornaAllaLobby();
    }
  }
  const timer = setInterval(aggiornaUscita, 1000);
  aggiornaUscita();
  dialogo.showModal();
};
