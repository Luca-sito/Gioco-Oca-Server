(() => {
  "use strict";

  const retro = "carte/back.svg";
  const posa = 250;
  const pausaPresa = 800;
  const raccolta = 470;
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
      centro: misura(document.getElementById("carte-tavolo"), limiti)
    };
  }

  function vola(src, percorso, durata, ritardo = 0, carta = null) {
    if (!src) return;
    const img = document.createElement("div");
    img.setAttribute("aria-hidden", "true");
    img.className = "scopa-carta-in-volo";
    const figura = document.createElement("img");
    figura.alt = "";
    figura.src = src;
    img.append(figura);
    if (carta) window.allineaCarta(figura, carta);
    else img.style.filter = "grayscale(1) contrast(1.13)";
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

  function destinazioneMano(formato, locale) {
    // Il mazzetto esce dal tavolo intero, anche quando il giocatore non ha più carte.
    return {...formato, x:area.clientWidth / 2, y:locale ? area.clientHeight + formato.h : -formato.h,
      angolo:locale ? 6 : 174};
  }

  function posizionePresa(tavolo, centro, locale) {
    const {w,h} = tavolo[0].posizione;
    const lato = locale ? 1 : -1;
    const bordo = Math.max(...tavolo.map(({posizione}) => lato * posizione.y));
    const limite = locale ? area.clientHeight - h * 1.95 : -h * 1.18;
    const y = lato * Math.min(bordo + h + 7, limite);
    // Con più file cerca lo spazio libero più vicino, senza ridurre il formato.
    for (let passo = 0; passo * (w + 7) + w / 2 < centro.w / 2; passo++) {
      for (const verso of passo ? [1,-1] : [1]) {
        const x = centro.x + verso * passo * (w + 7);
        if (tavolo.every(({posizione:p}) => Math.abs(p.x - x) >= w + 3 || Math.abs(p.y - y) >= h + 3)) {
          return {x, y, w, h, angolo:locale ? 3 : 177};
        }
      }
    }
    return {x:centro.x, y, w, h, angolo:locale ? 3 : 177};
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
    const risultato = nuovaSmazzata ? attuale.ultimaSmazzata : stato.roundResult;
    const avanzi = risultato?.leftovers || [];
    const ultimoScarto = avanzi.includes(mossa.card);
    const bersaglio = (presa || ultimoScarto) && vecchia.tavolo.length
      ? posizionePresa(vecchia.tavolo, nuova.centro, locale)
      : sulTavolo?.posizione || {...origine.posizione, x: nuova.centro.x, y: nuova.centro.y};
    const pila = destinazioneMano(bersaglio, locale);
    const ultimaPila = destinazioneMano(bersaglio, risultato?.lastCapture === (stato.seat === 1 ? 1 : 0));
    const inizioPresa = posa + pausaPresa;
    const finePresa = inizioPresa + raccolta;
    // Gli scarti finali spettano a chi ha preso per ultimo e si raccolgono a parte, senza alone.
    const inizioAvanzi = (presa ? finePresa : posa) + 200;
    const fineAvanzi = inizioAvanzi + raccolta;
    if (presa) programma(inizioPresa, () => window.suonaCarta?.("raccolta"));
    if (avanzi.length) programma(inizioAvanzi, () => window.suonaCarta?.("raccolta"));
    const durata = presa ? finePresa : ultimoScarto ? fineAvanzi : posa;
    const partenza = {...origine.posizione, w:bersaglio.w, h:bersaglio.h};
    const percorso = [partenza, {...bersaglio, offset: posa / durata}];
    // Prima si sovrappongono le carte, poi scivolano insieme verso chi ha preso.
    const unione = {...bersaglio, offset:(inizioPresa + raccolta * .45) / finePresa};
    if (presa) percorso.push(unione, pila);
    if (ultimoScarto) percorso.push({...bersaglio, offset: inizioAvanzi / durata}, ultimaPila);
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
          ...(inclusa ? [unione, pila] : [ultimaPila])
        ], fine, 0, carta.id);
      } else {
        const rimasta = nuova.tavolo.find(restante => restante.id === carta.id);
        riposiziona(carta, rimasta, presa ? inizioPresa : 0);
      }
    }
    vola(immaginePubblica, percorso, durata, 0, mossa.card);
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
