(() => {
  "use strict";
  const strumenti = document.querySelector(".strumenti");
  const indice = document.getElementById("indice");
  const testo = document.getElementById("testo");
  const form = strumenti.querySelector("form");
  const ricerca = form.querySelector("input");
  const stato = strumenti.querySelector(".esito");
  const apri = strumenti.querySelector(".apri-indice");
  const nessuna = testo.querySelector(".nessuna");
  const stampa = document.querySelector(".stampa");
  const stretto = matchMedia("(max-width: 800px)");
  const semplifica = valore => valore.toLocaleLowerCase("it").normalize("NFD").replace(/\p{M}/gu,"").replace(/[’‘]/g,"'");
  const sezioni = [...indice.querySelectorAll("a[href^='#']")].map(link => {
    const nodo = document.getElementById(link.hash.slice(1));
    return {link, nodo, voce: link.closest("li"), testo: semplifica(nodo.textContent + " " + link.textContent)};
  });
  let attiva = null;
  let frame = 0;
  let termine = "";
  let timer;

  function evidenzia(sezione) {
    if (attiva === sezione) return;
    attiva?.link.removeAttribute("aria-current");
    attiva = sezione;
    if (!attiva) return;
    attiva.link.setAttribute("aria-current", "location");
    if (stretto.matches || !indice.clientHeight) return;
    const riga = attiva.link.getBoundingClientRect();
    const box = indice.getBoundingClientRect();
    if (riga.bottom > box.bottom) indice.scrollTop += riga.bottom - box.bottom;
    else if (riga.top < box.top) indice.scrollTop -= box.top - riga.top;
  }

  function aggiornaPosizione() {
    frame = 0;
    const margine = stretto.matches ? strumenti.offsetHeight + 50 : 75;
    const visibili = sezioni.filter(s => !s.nodo.hidden);
    let prossima = visibili[0];
    for (const sezione of visibili) {
      if (sezione.nodo.getBoundingClientRect().top > margine) break;
      prossima = sezione;
    }
    if (window.scrollY > 0 && innerHeight + scrollY >= document.documentElement.scrollHeight - 3) {
      prossima = visibili[visibili.length - 1];
    }
    evidenzia(prossima);
  }

  function programmaPosizione() {
    if (!frame) frame = requestAnimationFrame(aggiornaPosizione);
  }

  function mostraIndice(aperto) {
    apri.hidden = !stretto.matches;
    apri.setAttribute("aria-expanded", String(aperto || !stretto.matches));
    indice.hidden = stretto.matches && !aperto;
    if (!indice.hidden && stretto.matches && attiva) {
      const differenza = attiva.link.getBoundingClientRect().top - indice.getBoundingClientRect().top;
      indice.scrollTop += differenza - 12;
    }
  }

  function togliSegni() {
    const genitori = new Set();
    for (const segno of testo.querySelectorAll("mark[data-ricerca]")) {
      genitori.add(segno.parentNode);
      segno.replaceWith(document.createTextNode(segno.textContent));
    }
    for (const genitore of genitori) genitore.normalize();
  }

  function segna(nodo, parola) {
    const lettore = document.createTreeWalker(nodo, NodeFilter.SHOW_TEXT);
    const frammenti = [];
    while (lettore.nextNode()) {
      const parte = lettore.currentNode;
      if (parte.parentElement.closest("button, .titolo-sezione-numero, [role='status']")) continue;
      const valore = semplifica(parte.data);
      if (valore.includes(parola) && valore.length === parte.length) frammenti.push([parte, valore]);
    }
    for (const [parte, valore] of frammenti) {
      const blocco = document.createDocumentFragment();
      let inizio = 0;
      for (let i = valore.indexOf(parola); i !== -1; i = valore.indexOf(parola, inizio)) {
        const segno = document.createElement("mark");
        segno.dataset.ricerca = "";
        segno.textContent = parte.data.slice(i, i + parola.length);
        blocco.append(parte.data.slice(inizio, i), segno);
        inizio = i + parola.length;
      }
      blocco.append(parte.data.slice(inizio));
      parte.replaceWith(blocco);
    }
  }

  function filtra(scorri = false) {
    clearTimeout(timer);
    const parola = semplifica(ricerca.value.trim());
    if (parola === termine) return;
    const sposta = scorri && strumenti.getBoundingClientRect().top <= 20;
    termine = parola;
    togliSegni();
    let conteggio = 0;
    for (const sezione of sezioni) {
      const mostra = sezione.testo.includes(parola);
      sezione.voce.hidden = sezione.nodo.hidden = !mostra;
      if (!mostra) continue;
      conteggio++;
      if (parola.length >= 2) segna(sezione.nodo, parola);
    }
    nessuna.hidden = conteggio > 0;
    stato.textContent = !parola ? "" : conteggio === 1 ? "1 sezione trovata" : conteggio + " sezioni trovate";
    indice.scrollTop = 0;
    if (sposta) strumenti.parentElement.scrollIntoView({block:"start"});
    programmaPosizione();
  }

  function azzera() {
    ricerca.value = "";
    filtra(true);
    ricerca.focus({preventScroll:true});
  }

  function ripristinaDestinazione() {
    if (!location.hash) return;
    const destinazione = document.getElementById(location.hash.slice(1));
    if (destinazione?.closest("section[hidden]")) {
      ricerca.value = "";
      filtra();
      destinazione.scrollIntoView({block:"start"});
    }
    programmaPosizione();
  }

  stampa.hidden = false;
  stampa.addEventListener("click", () => window.print());
  form.hidden = false;
  strumenti.classList.add("interattiva");
  apri.addEventListener("click", () => mostraIndice(indice.hidden));
  indice.addEventListener("click", e => {
    const link = e.target.closest("a");
    if (!link || e.ctrlKey || e.metaKey || e.shiftKey) return;
    mostraIndice(false);
    document.getElementById(link.hash.slice(1))?.focus({preventScroll:true});
  });
  document.addEventListener("click", e => {
    if (stretto.matches && !indice.hidden && !strumenti.contains(e.target)) mostraIndice(false);
  });
  strumenti.addEventListener("keydown", e => {
    if (e.key !== "Escape") return;
    if (stretto.matches && !indice.hidden) {
      e.preventDefault();
      mostraIndice(false);
      apri.focus({preventScroll:true});
    } else if (ricerca.value) {
      e.preventDefault();
      azzera();
    }
  });
  ricerca.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(() => filtra(true), 110);
  });
  form.addEventListener("submit", e => {
    e.preventDefault();
    filtra();
    mostraIndice(false);
    const prima = sezioni.find(s => !s.nodo.hidden);
    if (prima) prima.link.click();
    else nessuna.scrollIntoView({block:"center"});
  });
  nessuna.querySelector("button").addEventListener("click", azzera);
  stretto.addEventListener("change", () => mostraIndice(false));
  window.addEventListener("hashchange", ripristinaDestinazione);
  window.addEventListener("scroll", programmaPosizione, {passive:true});
  window.addEventListener("resize", programmaPosizione);
  window.addEventListener("pageshow", () => { filtra(); programmaPosizione(); });
  mostraIndice(false);
  programmaPosizione();
})();
