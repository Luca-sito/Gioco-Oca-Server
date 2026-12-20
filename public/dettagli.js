(() => {
  const gioco = document.getElementById("cambiaGioco");
  const pulsante = document.getElementById("apriIndice");
  const indice = document.getElementById("indiceGuida");
  const ricerca = document.getElementById("cercaRegola");
  const azzera = document.getElementById("azzeraRicerca");
  const esito = document.getElementById("esitoRicerca");
  const strumenti = document.querySelector(".strumenti");
  const mobile = matchMedia("(max-width: 800px)");
  const normalizza = testo => testo.trim().replace(/\s+/g," ").replace(/’/g,"'").toLocaleLowerCase("it");
  const voci = Array.from(indice.querySelectorAll("a"), link => {
    const sezione = document.getElementById(link.hash.slice(1));
    return {link, sezione, testo: normalizza(sezione.textContent)};
  });
  const caselle = new Map();
  for (const casella of document.querySelectorAll(".oca #speciali .casella")) {
    caselle.set(casella.querySelector(".casella-numero").textContent.trim(), casella);
  }
  const traguardo = document.querySelector(".oca #speciali .traguardo");
  if (traguardo) caselle.set("63", traguardo);
  document.documentElement.classList.add("con-js");

  function mostraIndice(aperto) {
    pulsante.setAttribute("aria-expanded", String(aperto));
    indice.classList.toggle("aperto", aperto);
    if (aperto) gioco.open = false;
  }

  pulsante.addEventListener("click", () => mostraIndice(!indice.classList.contains("aperto")));
  mobile.addEventListener("change", () => mostraIndice(false));
  document.addEventListener("click", evento => {
    if (!gioco.contains(evento.target)) gioco.open = false;
    if (!strumenti.contains(evento.target)) mostraIndice(false);
  });
  document.addEventListener("focusin", evento => {
    if (!gioco.contains(evento.target)) gioco.open = false;
    if (!strumenti.contains(evento.target)) mostraIndice(false);
  });
  document.addEventListener("keydown", evento => {
    if (evento.key !== "Escape") return;
    if (gioco.open) {
      gioco.open = false;
      gioco.querySelector("summary").focus();
    } else if (indice.classList.contains("aperto")) {
      mostraIndice(false);
      pulsante.focus();
    }
  });

  // L'indice segue la sezione che raggiunge il margine di lettura.
  let corrente;
  let frame;
  function posizione() {
    frame = null;
    const soglia = mobile.matches ? strumenti.offsetHeight + 44 : 72;
    const visibili = voci.filter(voce => !voce.sezione.hidden);
    let prossima = visibili[0];
    for (const voce of visibili) {
      if (voce.sezione.getBoundingClientRect().top > soglia) break;
      prossima = voce;
    }
    if (scrollY + innerHeight >= document.documentElement.scrollHeight - 2 && scrollY > 0) {
      prossima = visibili.at(-1);
    }
    if (corrente === prossima) return;
    corrente?.link.removeAttribute("aria-current");
    corrente = prossima;
    corrente?.link.setAttribute("aria-current", "location");
  }
  function aggiornaIndice() {
    if (!frame) frame = requestAnimationFrame(posizione);
  }
  window.addEventListener("scroll", aggiornaIndice, {passive:true});
  window.addEventListener("resize", aggiornaIndice);
  window.addEventListener("pageshow", aggiornaIndice);
  indice.addEventListener("click", evento => {
    const link = evento.target.closest("a");
    if (!link || evento.metaKey || evento.ctrlKey || evento.shiftKey) return;
    mostraIndice(false);
    document.getElementById(link.hash.slice(1)).focus({preventScroll:true});
  });

  function evidenzia(sezione, termine) {
    const albero = document.createTreeWalker(sezione, NodeFilter.SHOW_TEXT);
    const nodi = [];
    while (albero.nextNode()) {
      if (!albero.currentNode.parentElement.closest("svg,.scacchiera-schema")) nodi.push(albero.currentNode);
    }
    for (const nodo of nodi) {
      const testo = nodo.data.toLocaleLowerCase("it").replace(/’/g,"'");
      let inizio = testo.indexOf(termine);
      if (inizio < 0) continue;
      const parti = document.createDocumentFragment();
      let da = 0;
      while (inizio >= 0) {
        const fine = inizio + termine.length;
        const mark = document.createElement("mark");
        mark.textContent = nodo.data.slice(inizio, fine);
        parti.append(nodo.data.slice(da, inizio), mark);
        da = fine;
        inizio = testo.indexOf(termine, da);
      }
      parti.append(nodo.data.slice(da));
      nodo.replaceWith(parti);
    }
  }

  function filtra() {
    const termine = normalizza(ricerca.value);
    const numero = termine.match(/^(?:casella )?(\d{1,2})$/)?.[1];
    const speciale = caselle.get(numero);
    mostraIndice(false);
    azzera.hidden = !ricerca.value;
    let trovate = 0;
    for (const casella of caselle.values()) {
      casella.hidden = Boolean(speciale && speciale !== casella);
    }
    for (const {sezione, link, testo} of voci) {
      for (const mark of sezione.querySelectorAll("mark")) {
        const padre = mark.parentElement;
        mark.replaceWith(mark.textContent);
        padre.normalize();
      }
      sezione.hidden = link.hidden = speciale ? sezione.id !== "speciali" : !testo.includes(termine);
      if (sezione.hidden) continue;
      trovate++;
      if (speciale) evidenzia(speciale, numero);
      else if (termine) evidenzia(sezione, termine);
    }
    esito.hidden = !termine;
    esito.textContent = speciale ? "Casella " + numero
      : !trovate ? "Nessuna regola trovata. Prova con un’altra parola."
      : trovate === 1 ? "1 sezione trovata" : trovate + " sezioni trovate";
    pulsante.disabled = !trovate;
    if (document.querySelector(".contenuto").getBoundingClientRect().top < 0) {
      document.querySelector(".contenuto").scrollIntoView();
    }
    aggiornaIndice();
  }
  ricerca.addEventListener("input", filtra);
  azzera.addEventListener("click", () => {
    ricerca.value = "";
    filtra();
    ricerca.focus({preventScroll:true});
  });
  window.addEventListener("hashchange", () => {
    const target = document.getElementById(location.hash.slice(1));
    if (target?.classList.contains("sezione") && target.hidden) {
      ricerca.value = "";
      filtra();
      target.scrollIntoView();
    }
  });
  if (ricerca.value) filtra();
  aggiornaIndice();
})();
