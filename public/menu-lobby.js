(() => {
  "use strict";

  // Le select restano la fonte dei valori per i moduli esistenti e funzionano anche senza JS.
  const campi = {
    numeroGiocatori: ["Numero giocatori", IconeLobby.numeroGiocatori],
    tempo: ["Tempo di mossa", IconeLobby.tempo],
    puntiVittoria: ["Punti per vincere", IconeLobby.puntiVittoria],
    tipoPartita: ["Tipo partita", IconeLobby.tipoPartita],
    mediaPartita: ["Chiamata del tavolo", IconeLobby.mediaPartita],
    tema: ["Tema", IconeLobby.tema]
  };
  const alternative = {
    pubblica: IconeLobby.pubblica,
    off: IconeLobby.off,
    chiaro: IconeLobby.chiaro
  };
  function testo(opzione) {
    return opzione.text.replace(/^[^\p{L}\d]+/u, "");
  }
  const elenco = document.createElement("div");
  elenco.id = "elenco-lobby";
  elenco.setAttribute("role", "listbox");
  elenco.hidden = true;
  document.body.append(elenco);
  let corrente = null;
  let indice = -1;

  function icona(tratto) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS(svg.namespaceURI, "path");
    path.setAttribute("d", tratto);
    svg.append(path);
    return svg;
  }

  function chiudi() {
    if (!corrente) return;
    corrente.bottone.setAttribute("aria-expanded", "false");
    corrente.bottone.removeAttribute("aria-activedescendant");
    corrente = null;
    elenco.hidden = true;
    elenco.replaceChildren();
  }

  function posiziona() {
    if (!corrente) return;
    const r = corrente.bottone.getBoundingClientRect();
    if (!r.width || r.bottom <= 0 || r.top >= innerHeight) return chiudi();
    const sopra = r.top - 14;
    const sotto = innerHeight - r.bottom - 14;
    const larghezza = Math.min(innerWidth - 16, Math.max(r.width, 178));
    elenco.style.width = larghezza + "px";
    elenco.style.left = Math.max(8, Math.min(r.left, innerWidth - larghezza - 8)) + "px";
    const alto = sotto < elenco.scrollHeight + 4 && sopra > sotto;
    elenco.style.maxHeight = Math.min(346, alto ? sopra : sotto) + "px";
    elenco.style.top = (alto ? r.top - elenco.offsetHeight - 5 : r.bottom + 5) + "px";
  }

  function evidenzia(i) {
    elenco.children[indice]?.classList.remove("attiva");
    indice = Math.max(0, Math.min(i, elenco.children.length - 1));
    const voce = elenco.children[indice];
    voce.classList.add("attiva");
    corrente.bottone.setAttribute("aria-activedescendant", voce.id);
    if (voce.offsetTop < elenco.scrollTop) elenco.scrollTop = voce.offsetTop;
    if (voce.offsetTop + voce.offsetHeight > elenco.scrollTop + elenco.clientHeight) {
      elenco.scrollTop = voce.offsetTop + voce.offsetHeight - elenco.clientHeight;
    }
  }

  function conferma(i) {
    const {select, bottone} = corrente;
    chiudi();
    bottone.focus({preventScroll:true});
    if (select.selectedIndex === i) return;
    select.selectedIndex = i;
    select.dispatchEvent(new Event("input", {bubbles:true}));
    select.dispatchEvent(new Event("change", {bubbles:true}));
  }

  function apri(campo) {
    chiudi();
    corrente = campo;
    const {bottone, select} = campo;
    bottone.focus({preventScroll:true});
    bottone.setAttribute("aria-expanded", "true");
    elenco.setAttribute("aria-label", bottone.getAttribute("aria-label"));
    Array.from(select.options).forEach((opzione, i) => {
      const voce = document.createElement("div");
      voce.id = "opzione-lobby-" + i;
      voce.setAttribute("role", "option");
      voce.setAttribute("aria-selected", String(opzione.selected));
      voce.textContent = testo(opzione);
      if (opzione.selected) voce.append(icona("M4 12l5 5L20 6"));
      voce.onclick = () => conferma(i);
      elenco.append(voce);
    });
    elenco.hidden = false;
    posiziona();
    if (corrente) evidenzia(select.selectedIndex);
  }

  function prepara(select) {
    const tipo = select.id.replace(/Mobile$/, "");
    if (!campi[tipo] || select.hidden) return;
    const [titolo, tratto] = campi[tipo];
    const bottone = document.createElement("button");
    const valore = document.createElement("span");
    const campo = {select, bottone};
    bottone.type = "button";
    bottone.id = "scelta-" + select.id;
    bottone.className = "scelta-lobby";
    bottone.disabled = select.disabled;
    bottone.setAttribute("role", "combobox");
    bottone.setAttribute("aria-label", titolo);
    bottone.setAttribute("aria-controls", elenco.id);
    bottone.setAttribute("aria-expanded", "false");
    bottone.setAttribute("aria-haspopup", "listbox");
    if (tipo === "tema") bottone.classList.add("tema-lobby");
    const simbolo = icona(tratto);
    bottone.append(simbolo, valore);
    if (!select.disabled) bottone.append(icona("M6 9l6 6 6-6"));
    function aggiorna() {
      valore.textContent = testo(select.selectedOptions[0]);
      simbolo.firstChild.setAttribute("d", alternative[select.value] || tratto);
    }
    aggiorna();
    select.addEventListener("change", aggiorna);
    if (!select.id.endsWith("Mobile")) window.addEventListener("pageshow", aggiorna);
    bottone.onclick = () => corrente === campo ? chiudi() : apri(campo);
    bottone.onkeydown = evento => {
      if (evento.key === "Tab") { chiudi(); return; }
      if (!["ArrowDown","ArrowUp","Home","End","Escape","Enter"," "].includes(evento.key)) return;
      if (evento.key === "Escape" && corrente !== campo) return;
      evento.preventDefault();
      evento.stopPropagation();
      if (evento.key === "Escape") return chiudi();
      if (evento.key === "Enter" || evento.key === " ") return corrente === campo ? conferma(indice) : apri(campo);
      if (corrente !== campo) apri(campo);
      if (evento.key === "Home") evidenzia(0);
      else if (evento.key === "End") evidenzia(select.options.length - 1);
      else evidenzia(indice + (evento.key === "ArrowDown" ? 1 : -1));
    };
    for (const label of Array.from(select.labels)) label.htmlFor = bottone.id;
    select.hidden = true;
    select.after(bottone);
  }

  function preparaMenu(radice) {
    radice.querySelectorAll("select").forEach(prepara);
  }
  preparaMenu(document);
  const mobile = document.getElementById("contenutoMobile");
  if (mobile) new MutationObserver(() => {
    if (corrente && !corrente.bottone.isConnected) chiudi();
    preparaMenu(mobile);
  }).observe(mobile, {childList:true});
  document.addEventListener("pointerdown", e => {
    if (corrente && !elenco.contains(e.target) && !corrente.bottone.contains(e.target)) chiudi();
  }, true);
  elenco.addEventListener("mousedown", e => e.preventDefault());
  document.addEventListener("scroll", e => {
    if (corrente && e.target !== elenco) posiziona();
  }, true);
  window.addEventListener("resize", posiziona);
  window.addEventListener("blur", chiudi);
})();
