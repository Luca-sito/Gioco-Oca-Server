(() => {
  "use strict";

  // Ogni gioco può offrire un sottoinsieme del catalogo regionale.
  function collega({ selettore, mazzi, profilo, origine, leggiToken, applica, stato }) {
    const uid = profilo?.uid;
    const chiave = "giochi-societa:mazzo-regionale:" + uid;
    const perId = new Map(mazzi.map(mazzo => [mazzo.id, mazzo]));
    const predefinito = perId.get("napoletane") || mazzi[0];
    let attivo;
    let salvataggio = Promise.resolve();

    function leggi(nome) {
      try { return localStorage.getItem(nome); } catch { return null; }
    }

    function mostra(mazzo) {
      attivo = mazzo;
      selettore.value = mazzo.id;
      applica(mazzo);
    }

    function memorizza(mazzo) {
      try {
        localStorage.setItem(chiave, mazzo.id);
        localStorage.removeItem("scopa:mazzo-regionale");
      } catch { /* Il salvataggio nel profilo funziona anche senza memoria locale. */ }
    }

    async function salva(mazzo) {
      if (attivo !== mazzo) return;
      try {
        const headers = { "Content-Type": "application/json" };
        const token = leggiToken();
        if (token) headers.Authorization = "Bearer " + token;
        const risposta = await fetch(origine + "/api/preferenza-mazzo", {
          method: "POST", credentials: "include", headers, keepalive: true,
          body: JSON.stringify({ mazzoRegionale: mazzo.id })
        });
        if (!risposta.ok) throw new Error("Salvataggio non riuscito");
        if (attivo === mazzo) stato.textContent = "Mazzo salvato per tutti i giochi di carte.";
      } catch {
        if (attivo === mazzo) stato.textContent = "Sincronizzazione non riuscita. Riprova a scegliere il mazzo.";
      }
    }

    function scegli(mazzo) {
      mostra(mazzo);
      if (uid) memorizza(mazzo);
      stato.textContent = "Salvataggio in corso…";
      // L'ultima scelta deve arrivare al server dopo le precedenti, anche con una rete lenta.
      salvataggio = salvataggio.then(() => salva(mazzo));
    }

    selettore.replaceChildren(...mazzi.map(m => new Option(m.nome, m.id)));
    const remoto = profilo?.preferenze?.mazzoRegionale;
    const locale = uid && (leggi(chiave) || leggi("scopa:mazzo-regionale"));
    if (!remoto && perId.has(locale)) {
      scegli(perId.get(locale));
    } else {
      mostra(perId.get(remoto) || predefinito);
      if (uid && perId.has(remoto)) memorizza(attivo);
    }
    selettore.addEventListener("change", () => scegli(perId.get(selettore.value)));
  }

  window.PreferenzaMazzo = { collega };
})();
