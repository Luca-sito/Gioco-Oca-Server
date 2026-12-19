(() => {
  "use strict";

  const classifiche = new WeakMap();
  const icona = tratti => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + tratti + '</svg>';
  const coppa = icona('<path d="M6 3h12v5c0 4-2.8 7-6 7s-6-3-6-7zM6 5H2c0 4 1 6 5 7m11-7h4c0 4-1 6-5 7m-5 3v4m-4 2h8m-6-2h4"/><path d="m12 5 1 2.2 2.4.3-1.8 1.7.5 2.4-2.1-1.2-2.1 1.2.5-2.4-1.8-1.7 2.4-.3z" fill="currentColor" stroke="none"/>');
  const dado = icona('<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M8 8h.1M16 8h.1m-4 4h.1M8 16h.1m7.9 0h.1" stroke-width="2.7"/>');
  const avanti = icona('<path d="m9 6 6 6-6 6"/>');
  const lente = icona('<circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/>');
  const chiudi = icona('<path d="m6 6 12 12M6 18 18 6"/>');
  const formato = new Intl.NumberFormat("it-IT");
  const numero = n => Number.isSafeInteger(n) && n >= 0 ? formato.format(n) : "—";
  const testo = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

  // I colori di bordo, smalto e nastri dipendono dalla posizione.
  function posto(n) {
    if (n > 3) return '<span class="gs-top-numero">' + n + '</span>';
    return `<span class="gs-top-medaglia" role="img" aria-label="${n}° posto">
      <svg viewBox="0 0 48 52" aria-hidden="true">
        <path fill="var(--nastro)" d="m12 29 13 5-7 17-5-7-8 2zm24 0-13 5 7 17 5-7 8 2z"/>
        <path fill="#fff" opacity=".34" d="m13 34 3 1-4 9-3 1zm22 0-3 1 4 9 3 1z"/>
        <circle cx="24" cy="21" r="19.5" fill="var(--bordo)"/>
        <circle cx="24" cy="19.6" r="19.2" fill="var(--metallo)"/>
        <path fill="#fff" opacity=".48" d="M5 19.6a19 19 0 0 1 38 0q-4-16-19-16T5 19.6"/>
        <circle cx="24" cy="20" r="15" fill="var(--smalto)" stroke="var(--bordo)" stroke-width="1.2"/>
        <path d="M10 22a14 14 0 0 1 26-9L14 30q-3-3-4-8Z" fill="#fff" opacity=".28"/>
        <path d="M15 31q9 7 18 0" fill="none" stroke="#fff" stroke-width="1.2" opacity=".7"/>
        <text x="24" y="27" text-anchor="middle" fill="var(--incisione)">${n}</text>
      </svg></span>`;
  }

  function riga(g, i, profili) {
    const nome = testo(g.nickname);
    const elo = Number.isFinite(g.elo);
    const vinte = numero(g.vinte);
    const vittorie = g.vinte === 1 ? "vittoria" : "vittorie";
    const partite = numero(g.giocate) + (g.giocate === 1 ? " partita" : " partite");
    const dettagli = (elo ? `<span>${vinte} ${g.vinte === 1 ? "vinta" : "vinte"}</span>` : "") +
      (g.giocate == null ? "" : `<span>${elo ? "" : dado}${partite}</span>`);
    const riga = `${posto(i + 1)}
      <span class="gs-top-dati"><bdi class="gs-top-nome" title="${nome}">${nome}</bdi>
        ${dettagli ? `<span class="gs-top-partite">${dettagli}</span>` : ""}</span>
      <span class="gs-top-punti"><strong>${elo ? formato.format(g.elo) : vinte}</strong>${elo ? "Elo" : vittorie}</span>`;
    const attr = `class="gs-top-riga" data-posto="${i+1}"`;
    if (!profili) return `<div ${attr}>${riga}</div>`;
    const link = encodeURIComponent(g.nickname.replace(/[\uD800-\uDFFF]/gu,"\uFFFD"));
    const nuova = profili === "nuova" ? ' target="_blank" rel="noopener noreferrer"' : "";
    return `<a ${attr} href="/profilo-pubblico.html?nickname=${link}"${nuova}>${riga}${avanti}</a>`;
  }

  function lista(dati, tutti) {
    if (!dati.righe.length) {
      const tasto = dati.riprova ? '<button type="button" class="gs-top-riprova">Riprova</button>' : "";
      return `<div role="status" class="gs-top-stato">${coppa}${dati.stato || "Nessun giocatore ancora."}${tasto}</div>`;
    }
    const righe = tutti ? dati.righe : dati.righe.slice(0, 3);
    return '<ol class="gs-top-lista">' + righe.map((g,i) => "<li>" + riga(g,i,dati.profili) + "</li>").join("") + "</ol>";
  }

  function mostra(box, righe, {profili=true, stato, riprova} = {}) {
    if (!box) return;
    const dati = {righe, profili, stato, riprova};
    classifiche.set(box,dati);
    const titolo = box.previousElementSibling;
    if (titolo && !titolo.querySelector("svg")) titolo.insertAdjacentHTML("afterbegin",coppa);
    const espandi = righe.length > 3 ? `<button type="button" class="gs-top-apri" aria-haspopup="dialog">Vedi classifica${avanti}</button>` : "";
    box.innerHTML = lista(dati,false) + espandi;
    const apri = box.querySelector(".gs-top-apri");
    if (apri) apri.onclick = () => dettaglio(box);
    const retry = box.querySelector(".gs-top-riprova");
    if (retry) retry.onclick = riprova;
    if (finestra?.origine === box) aggiornaFinestra(dati);
  }

  async function carica(box, url) {
    mostra(box, [], {stato:"Caricamento…"});
    try {
      const risposta = await fetch(url);
      if (!risposta.ok) throw new Error();
      const dati = await risposta.json();
      if (!Array.isArray(dati.giocatori)) throw new Error();
      mostra(box, dati.giocatori.filter(g => typeof g?.nickname === "string" && g.nickname.trim()));
    } catch {
      mostra(box, [], {stato:"Classifica non disponibile.", riprova:() => carica(box,url)});
    }
  }

  // Il pannello esteso usa la stessa risposta della lobby, senza altre richieste.
  let finestra;
  function aggiornaFinestra(dati) {
    const {risultati, ricerca, nessuno} = finestra;
    risultati.innerHTML = lista(dati,true);
    const retry = risultati.querySelector(".gs-top-riprova");
    if (retry) retry.onclick = dati.riprova;
    ricerca.parentElement.hidden = dati.righe.length <= 10;
    ricerca.closest("dialog").classList.toggle("con-ricerca", !ricerca.parentElement.hidden);
    if (ricerca.parentElement.hidden) ricerca.value = "";
    const elementi = risultati.querySelectorAll("li");
    ricerca.oninput = () => {
      const filtro = ricerca.value.trim().toLocaleLowerCase("it");
      let trovati = 0;
      elementi.forEach((el,i) => {
        el.hidden = !dati.righe[i].nickname.toLocaleLowerCase("it").includes(filtro);
        if (!el.hidden) trovati++;
      });
      nessuno.hidden = !elementi.length || trovati > 0;
      risultati.scrollTop = 0;
    };
    ricerca.oninput();
  }

  function dettaglio(box) {
    if (finestra || !box) return;
    const dialog = document.createElement("dialog");
    dialog.className = "gs-top-dialog";
    dialog.setAttribute("aria-labelledby","gs-top-dettaglio");
    if (box.closest(".gs-dark")) dialog.classList.add("gs-dark");
    dialog.innerHTML = `<h2 class="gs-top-titolo" id="gs-top-dettaglio">${coppa}Top giocatori
      <button type="button" aria-label="Chiudi classifica" autofocus>${chiudi}</button></h2>
      <label class="gs-top-ricerca">${lente}<input type="search" aria-label="Cerca giocatore" placeholder="Cerca giocatore"></label>
      <div class="gs-top-risultati"></div><p role="status" hidden>Nessun giocatore trovato.</p>`;
    document.body.append(dialog);
    finestra = {origine:box, risultati:dialog.querySelector(".gs-top-risultati"), ricerca:dialog.querySelector("input"), nessuno:dialog.querySelector("p")};
    aggiornaFinestra(classifiche.get(box) || {righe:[], stato:"Caricamento…"});
    dialog.querySelector("button").onclick = () => dialog.close();
    dialog.onclick = e => {
      if (e.target !== dialog) return;
      const b = dialog.getBoundingClientRect();
      if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) dialog.close();
    };
    dialog.onclose = () => { dialog.remove(); finestra = null; };
    dialog.showModal();
  }
  function accessoMobile() {
    return `<button type="button" class="gs-top-apri" aria-haspopup="dialog" onclick="TopGiocatori.dettaglio(document.getElementById('top'))">${coppa}Top giocatori${avanti}</button>`;
  }
  window.TopGiocatori = {carica, mostra, dettaglio, accessoMobile};
})();
