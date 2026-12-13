(() => {
  "use strict";

  const retro = "carte/back.svg";
  const posa = 250;
  const evidenzaPresa = 800;
  const raccolta = 360;
  const area = document.getElementById("area-tabellone");
  const inCorso = new Set();
  const timerAttivi = new Set();
  let conteggioFinale = null;

  function attivi() {
    // La classe riflette l'opzione di gioco, con la preferenza di sistema come valore iniziale.
    return document.body.classList.contains("animazioni-carte") &&
      !document.hidden && typeof Element.prototype.animate === "function";
  }

  function mostraConteggio(numero) {
    document.getElementById("rimaste").textContent = numero ? String(numero) : "";
  }

  function programma(ritardo, azione) {
    const timer = setTimeout(() => {
      timerAttivi.delete(timer);
      azione();
    }, ritardo);
    timerAttivi.add(timer);
  }

  function ferma() {
    for (const animazione of inCorso) animazione.cancel();
    inCorso.clear();
    for (const timer of timerAttivi) clearTimeout(timer);
    timerAttivi.clear();
    if (conteggioFinale !== null) {
      mostraConteggio(conteggioFinale);
      conteggioFinale = null;
    }
  }

  function anima(elemento, fotogrammi, opzioni, pulisci) {
    const animazione = elemento.animate(fotogrammi, opzioni);
    inCorso.add(animazione);
    const termina = () => {
      inCorso.delete(animazione);
      if (pulisci) pulisci();
    };
    animazione.onfinish = termina;
    animazione.oncancel = termina;
  }

  function inclinazione(elemento) {
    if (!elemento) return 0;
    const stile = getComputedStyle(elemento);
    const rotazione = parseFloat(stile.rotate) || 0;
    if (stile.transform === "none") return rotazione;
    const matrice = new DOMMatrixReadOnly(stile.transform);
    return rotazione + Math.round(Math.atan2(matrice.b, matrice.a) * 180 / Math.PI);
  }

  function misura(elemento, limiti) {
    if (!elemento) return null;
    const rettangolo = elemento.getBoundingClientRect();
    if (!rettangolo.width || !rettangolo.height) return null;
    return {
      x: rettangolo.left - limiti.left + rettangolo.width / 2,
      y: rettangolo.top - limiti.top + rettangolo.height / 2,
      angolo: inclinazione(elemento), w: elemento.offsetWidth, h: elemento.offsetHeight
    };
  }

  function zona(id, limiti) {
    const gruppo = document.getElementById(id);
    return Array.from(gruppo?.children || [], elemento => {
      const immagine = elemento.matches("img") ? elemento : elemento.querySelector("img");
      return {
        elemento, id: elemento.dataset.carta, src: immagine?.src,
        posizione: misura(elemento, limiti)
      };
    }).filter(carta => carta.src && carta.posizione);
  }

  function prima() {
    if (!attivi()) return null;
    if (inCorso.size) ferma();
    const limiti = area.getBoundingClientRect();
    return {
      locale: zona("mano-locale", limiti), altro: zona("mano-altra", limiti),
      tavolo: zona("carte-tavolo", limiti),
      mazzo: misura(document.querySelector("#mazzo img"), limiti),
      centro: misura(document.getElementById("carte-tavolo"), limiti),
      targhettaLocale: misura(area.querySelector(".giocatore .targhetta"), limiti),
      targhettaAltro: misura(area.querySelector(".avversario .targhetta"), limiti)
    };
  }

  function vola(src, percorso, durata, ritardo = 0, evidenzia = false) {
    if (!src) return;
    const img = document.createElement("img");
    img.src = src;
    img.alt = "";
    img.setAttribute("aria-hidden", "true");
    img.className = "scopa-carta-in-volo";
    img.style.cssText = "position:absolute;pointer-events:none;z-index:1;object-fit:contain;border-radius:6%;margin:0;max-width:none;max-height:none;opacity:0;";
    if (src === retro) img.style.filter = "grayscale(1) contrast(1.13)";
    // Fissa il formato più grande per evitare di ridimensionare e ridisegnare l'immagine a ogni frame.
    const base = percorso.reduce((prima, seconda) => prima.h >= seconda.h ? prima : seconda);
    img.style.width = base.w + "px";
    img.style.height = base.h + "px";
    img.style.left = -base.w / 2 + "px";
    img.style.top = -base.h / 2 + "px";
    const fotogrammi = percorso.map(p => ({
      offset: p.offset,
      transform: `translate3d(${p.x}px, ${p.y}px, 0) rotate(${p.angolo}deg) scale(${p.w / base.w}, ${p.h / base.h})`,
      opacity: 1,
      easing: "ease-in-out"
    }));
    area.append(img);
    anima(img, fotogrammi, {duration: durata, delay: ritardo}, () => img.remove());
    if (evidenzia) {
      const alone = {boxShadow:"0 0 0 2px #c12450, 0 0 13px 3px #ab134aa8"};
      anima(img, [alone, alone], {duration: evidenzaPresa, delay: posa});
    }
  }

  function nascondiFino(elemento, durata) {
    anima(elemento, [{visibility:"hidden"}, {visibility:"hidden"}], {duration: durata});
  }

  function distribuisci(vista, stato, ancheTavolo, ritardo) {
    if (!vista.mazzo) return;
    const postoLocale = stato.seat === 1 ? 1 : 0;
    const primoLocale = (1 - stato.dealer) === postoLocale;
    const primaMano = primoLocale ? vista.locale : vista.altro;
    const secondaMano = primoLocale ? vista.altro : vista.locale;
    const carte = [];
    for (let indice = 0; indice < Math.max(primaMano.length, secondaMano.length); indice++) {
      if (primaMano[indice]) carte.push(primaMano[indice]);
      if (secondaMano[indice]) carte.push(secondaMano[indice]);
    }
    if (ancheTavolo) carte.push(...vista.tavolo);
    conteggioFinale = stato.deckCount;
    const iniziale = conteggioFinale + carte.length;
    mostraConteggio(iniziale);
    carte.forEach((carta, indice) => {
      const partenza = ritardo + indice * 190;
      programma(partenza, () => {
        mostraConteggio(iniziale - indice - 1);
        if (indice === carte.length - 1) conteggioFinale = null;
        window.suonaCarta?.("distribuzione");
      });
      nascondiFino(carta.elemento, partenza + 280);
      vola(retro, [vista.mazzo, carta.posizione], 280, partenza);
    });
  }

  function destinazioneMano(vista, locale) {
    const nome = locale ? vista.targhettaLocale : vista.targhettaAltro;
    if (!nome) return {x:area.clientWidth / 2, y:locale ? area.clientHeight : 0, w:12, h:20, angolo:0};
    return {...nome, h: nome.h * .8, w: nome.h * .5, angolo: locale ? 12 : 168};
  }

  function posizionePresa(tavolo, origine, centro, locale) {
    const formato = tavolo[0].posizione;
    const lato = locale ? 1 : -1;
    const margine = lato * Math.max(...tavolo.map(({posizione}) => lato * posizione.y + posizione.h / 2));
    const spazio = Math.max(0, lato * (origine.y - margine) - origine.h / 2);
    const altezza = Math.min(formato.h, Math.max(formato.h * .66, spazio - 18));
    return {
      x: centro.x, y: margine + lato * Math.min(altezza / 2 + 9, spazio / 2),
      w: formato.w * altezza / formato.h, h: altezza, angolo: locale ? 3 : 177
    };
  }

  function riposiziona(vecchia, nuova, ritardo = 0) {
    if (!nuova) return;
    const da = vecchia.posizione;
    const a = nuova.posizione;
    anima(nuova.elemento, [
      {translate: `${da.x - a.x}px ${da.y - a.y}px`, rotate: da.angolo + "deg", scale: String(da.h / a.h)},
      {translate:"0px 0px", rotate: a.angolo + "deg", scale: "1"}
    ], {delay: ritardo, duration: posa, fill:"backwards", easing:"ease-out"});
  }

  function gioca(vecchia, nuova, attuale, nuovaSmazzata) {
    const stato = attuale.scopa;
    const mossa = stato.lastMove || attuale.ultimoMovimento;
    if (!mossa?.card) return 0;
    const locale = mossa.seat === (stato.seat === 1 ? 1 : 0);
    const mano = locale ? vecchia.locale : vecchia.altro;
    const origine = mano.find(c => c.id === mossa.card) || mano[mano.length - 1];
    if (!origine || !nuova.centro) return 0;
    const sulTavolo = !nuovaSmazzata && nuova.tavolo.find(c => c.id === mossa.card);
    const immaginePubblica = origine.id ? origine.src :
      (sulTavolo?.src || window.immagineCarta(mossa.card));
    const catturate = vecchia.tavolo.filter(c => mossa.captured.includes(c.id));
    const presa = catturate.length > 0;
    const pila = destinazioneMano(vecchia, locale);
    const risultato = nuovaSmazzata ? attuale.ultimaSmazzata : stato.roundResult;
    const ultimaPila = destinazioneMano(vecchia, risultato?.lastCapture === (stato.seat === 1 ? 1 : 0));
    const avanzi = risultato?.leftovers || [];
    const ultimoScarto = avanzi.includes(mossa.card);
    const bersaglio = (presa || ultimoScarto) && vecchia.tavolo.length
      ? posizionePresa(vecchia.tavolo, origine.posizione, nuova.centro, locale)
      : sulTavolo?.posizione || {...origine.posizione, x: nuova.centro.x, y: nuova.centro.y};
    const inizioPresa = posa + evidenzaPresa;
    const finePresa = inizioPresa + raccolta;
    // Gli scarti finali spettano a chi ha preso per ultimo e si raccolgono a parte, senza alone.
    const inizioAvanzi = (presa ? finePresa : posa) + 200;
    const fineAvanzi = inizioAvanzi + raccolta;
    if (presa) programma(inizioPresa, () => window.suonaCarta?.("raccolta"));
    if (avanzi.length) programma(inizioAvanzi, () => window.suonaCarta?.("raccolta"));
    const durata = presa ? finePresa : ultimoScarto ? fineAvanzi : posa;
    const percorso = [origine.posizione, {...bersaglio, offset: posa / durata}];
    if (presa) percorso.push({...bersaglio, offset: inizioPresa / durata}, pila);
    if (ultimoScarto) percorso.push({...bersaglio, offset: inizioAvanzi / durata}, ultimaPila);
    vola(immaginePubblica, percorso, durata, 0, presa);
    const nuovaMano = locale ? nuova.locale : nuova.altro;
    mano.filter(carta => carta !== origine).forEach((carta, indice) => riposiziona(carta, nuovaMano[indice]));
    if (sulTavolo) nascondiFino(sulTavolo.elemento, posa);
    for (const carta of vecchia.tavolo) {
      const inclusa = catturate.includes(carta);
      if (inclusa || avanzi.includes(carta.id)) {
        const fine = inclusa ? finePresa : fineAvanzi;
        vola(carta.src, [
          carta.posizione,
          {...carta.posizione, offset: (fine - raccolta) / fine},
          inclusa ? pila : ultimaPila
        ], fine, 0, inclusa);
      } else {
        const rimasta = nuova.tavolo.find(restante => restante.id === carta.id);
        riposiziona(carta, rimasta, presa ? inizioPresa : 0);
      }
    }
    return avanzi.length ? fineAvanzi : durata;
  }

  function dopo(vecchia, precedente, attuale) {
    if (!attuale?.scopa || !attivi()) { ferma(); return; }
    const stato = attuale.scopa;
    const primaPartita = !precedente?.scopa;
    if (primaPartita && Number(attuale.numeroMossa) !== 0) return;
    if (!primaPartita && attuale.numeroMossa === precedente.numeroMossa) return;
    ferma();
    mostraConteggio(stato.deckCount);
    if (!primaPartita && attuale.numeroMossa !== precedente.numeroMossa + 1) return;
    const nuova = prima();
    if (!nuova) return;
    const nuovaSmazzata = primaPartita || stato.round !== precedente.scopa.round;
    const ritardo = vecchia && !primaPartita ? gioca(vecchia, nuova, attuale, nuovaSmazzata) : 0;
    if (stato.phase === "playing" && (nuovaSmazzata || stato.deckCount < precedente.scopa.deckCount)) {
      distribuisci(nuova, stato, nuovaSmazzata, ritardo);
    }
    return ritardo;
  }

  window.addEventListener("resize", ferma);
  document.addEventListener("click", evento => {
    if (evento.target.closest("#mano-locale .carta:enabled")) ferma();
  }, true);
  document.addEventListener("visibilitychange", ferma);
  function distribuisciSmazzata(stato) {
    const vista = prima();
    if (vista) distribuisci(vista, stato, true, 0);
  }
  window.MovimentiScopa = {prima, dopo, ferma, distribuisciSmazzata, inCorso: () => inCorso.size > 0};
})();
