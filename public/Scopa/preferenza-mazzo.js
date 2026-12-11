(() => {
  const mazzi = window.mazziScopa;
  const chiave = "scopa:mazzo-regionale";
  let attivo = mazzi.find(mazzo => mazzo.id === "napoletane") || mazzi[0];
  try {
    const salvato = localStorage.getItem(chiave);
    attivo = mazzi.find(mazzo => mazzo.id === salvato) || attivo;
  } catch { /* Il selettore funziona anche senza memoria locale. */ }

  function collega(selettore, aggiorna) {
    selettore.replaceChildren(...mazzi.map(mazzo => new Option(mazzo.nome, mazzo.id)));
    selettore.value = attivo.id;
    selettore.addEventListener("change", () => {
      attivo = mazzi.find(mazzo => mazzo.id === selettore.value) || attivo;
      try { localStorage.setItem(chiave, attivo.id); } catch { /* Preferenza di questa pagina. */ }
      for (const altro of document.querySelectorAll("select[data-mazzo]")) altro.value = attivo.id;
      aggiorna?.(attivo);
    });
    aggiorna?.(attivo);
  }
  window.PreferenzaMazzo = { collega };
})();
