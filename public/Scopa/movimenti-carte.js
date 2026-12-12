(() => {
  "use strict";

  const retro = "carte/back.svg";
  const area = document.getElementById("area-tabellone");
  const inCorso = new Set();
  const timerMazzo = new Set();
  let conteggioFinale = null;
  const riduci = window.matchMedia("(prefers-reduced-motion: reduce)");

  function attivi() {
    return document.body.classList.contains("animazioni-carte") && !riduci.matches &&
      !document.hidden && typeof Element.prototype.animate === "function";
  }

  function mostraConteggio(numero) {
    document.getElementById("rimaste").textContent = numero ? String(numero) : "";
  }

  function ferma() {
    for (const animazione of inCorso) animazione.cancel();
    for (const timer of timerMazzo) clearTimeout(timer);
    timerMazzo.clear();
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

  function fotogramma(posizione) {
    return {
      left: posizione.x + "px", top: posizione.y + "px", width: posizione.w + "px", height: posizione.h + "px",
      transform: "translate(-50%, -50%) rotate(" + posizione.angolo + "deg)",
      visibility: "visible", easing: "ease-in-out"
    };
  }

  function vola(src, fotogrammi, durata, ritardo = 0) {
    if (!src) return;
    const img = document.createElement("img");
    img.src = src;
    img.alt = "";
    img.setAttribute("aria-hidden", "true");
    img.className = "scopa-carta-in-volo";
    img.style.cssText = "position:absolute;pointer-events:none;z-index:1;object-fit:contain;border-radius:6%;margin:0;max-width:none;max-height:none;visibility:hidden;";
    if (src === retro) img.style.filter = "grayscale(1) contrast(1.13)";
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
      const timer = setTimeout(() => {
        timerMazzo.delete(timer);
        mostraConteggio(iniziale - indice - 1);
        if (!timerMazzo.size) conteggioFinale = null;
      }, partenza);
      timerMazzo.add(timer);
      nascondiFino(carta.elemento, partenza + 280);
      vola(retro, [fotogramma(vista.mazzo), fotogramma(carta.posizione)], 280, partenza);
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

  function gioca(vecchia, nuova, attuale, nuovaSmazzata) {
    const stato = attuale.scopa;
    const mossa = stato.lastMove || attuale.ultimoMovimento;
    if (!mossa?.card) return 0;
    const locale = mossa.seat === (stato.seat === 1 ? 1 : 0);
    const mano = locale ? vecchia.locale : vecchia.altro;
    const origine = mano.find(c => c.id === mossa.card) || mano[mano.length - 1];
    if (!origine || !nuova.centro) return 0;
    const sulTavolo = nuova.tavolo.find(c => c.id === mossa.card);
    const immaginePubblica = origine.id ? origine.src :
      (sulTavolo?.src || window.immagineCarta(mossa.card));
    const catturate = vecchia.tavolo.filter(c => mossa.captured.includes(c.id));
    const pila = destinazioneMano(vecchia, locale);
    const bersaglio = catturate.length
      ? posizionePresa(vecchia.tavolo, origine.posizione, nuova.centro, locale)
      : sulTavolo?.posizione || {...origine.posizione, x: nuova.centro.x, y: nuova.centro.y};
    const risultato = nuovaSmazzata ? attuale.ultimaSmazzata : stato.roundResult;
    const ultimaPila = destinazioneMano(vecchia, risultato?.lastCapture === (stato.seat === 1 ? 1 : 0));
    const avanzi = risultato?.leftovers || [];
    const arrivo = catturate.length ? pila : avanzi.includes(mossa.card) ? ultimaPila : null;
    const posa = 250;
    const attesa = posa + (arrivo ? 800 : 0);
    const durata = attesa + (arrivo || avanzi.length ? 360 : 0);
    const alone = "0 0 0 2px #c12450, 0 0 13px 3px #ab134aa8";
    const posata = fotogramma(bersaglio);
    const percorso = [fotogramma(origine.posizione), {...posata, offset: posa / durata}];
    if (arrivo) {
      percorso[1].boxShadow = alone;
      percorso.push({...posata, offset: attesa / durata, boxShadow: alone}, {...fotogramma(arrivo), boxShadow:"none"});
    }
    vola(immaginePubblica, percorso, durata);
    if (sulTavolo && !nuovaSmazzata) nascondiFino(sulTavolo.elemento, posa);
    for (const carta of vecchia.tavolo) {
      if (catturate.includes(carta) || avanzi.includes(carta.id)) {
        const raccolta = catturate.includes(carta);
        const iniziale = fotogramma(carta.posizione);
        const evidenziata = {...iniziale, boxShadow: raccolta ? alone : "none"};
        vola(carta.src, [
          {...iniziale, boxShadow:"none"},
          {...evidenziata, offset: posa / durata},
          {...evidenziata, offset: attesa / durata},
          {...fotogramma(raccolta ? pila : ultimaPila), boxShadow:"none"}
        ], durata);
      } else {
        const rimasta = nuova.tavolo.find(restante => restante.id === carta.id);
        if (!rimasta) continue;
        const dx = carta.posizione.x - rimasta.posizione.x;
        const dy = carta.posizione.y - rimasta.posizione.y;
        anima(rimasta.elemento, [
          {translate: dx + "px " + dy + "px", rotate: carta.posizione.angolo + "deg"},
          {translate:"0px 0px", rotate: rimasta.posizione.angolo + "deg"}
        ], {delay: catturate.length ? attesa : 0, duration: posa, fill:"backwards", easing:"ease-out"});
      }
    }
    return durata;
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
  }

  window.addEventListener("resize", ferma);
  document.addEventListener("click", evento => {
    if (evento.target.closest("#mano-locale .carta:enabled, #btn-animazioni-scopa, #mazzo-regionale")) ferma();
  }, true);
  riduci.addEventListener("change", ferma);
  document.addEventListener("visibilitychange", ferma);
  window.MovimentiScopa = {prima, dopo};
})();
