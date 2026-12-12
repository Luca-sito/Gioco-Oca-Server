"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const creaScopa = require("../scopa/server.cjs");
const motore = require("../scopa/motore.cjs");
const regole = creaScopa("segreto-locale-per-test");

function nuova() {
  const partita = {
    id: "scopa_prova", numeroMossa: 0,
    giocatori: {alice: {colore: "bianco"}, bruno: {colore: "nero"}}
  };
  regole.avvia(partita);
  return partita;
}

function mossa(partita) {
  const uid = partita.turno === "bianco" ? "alice" : "bruno";
  const posizione = regole.vista(partita, uid).scopa;
  const dati = {...motore.chooseMove(posizione), numeroMossa: partita.numeroMossa};
  return {uid, dati};
}

test("ogni giocatore riceve solo la propria mano, lo spettatore solo le carte visibili", () => {
  const partita = nuova();
  for (const [uid, seat] of [["alice", 0], ["bruno", 1], ["spettatore", null], [null, null]]) {
    const vista = regole.vista(partita, uid);
    const testo = JSON.stringify(vista);
    assert.equal(vista.scopa.seat, seat);
    assert.deepEqual(vista.scopa.hand, seat === null ? [] : partita.motoreScopa.hands[seat]);
    const nascoste = partita.motoreScopa.deck.concat(
      ...partita.motoreScopa.hands.filter((_, indice) => indice !== seat)
    );
    for (const carta of nascoste) assert.ok(!testo.includes(JSON.stringify(carta)), carta);
    assert.deepEqual(vista.scopa.handCounts, [3, 3]);
  }
});

test("Firebase può ripristinare lo stesso mazzo e le stesse mani, anche vuote", () => {
  const partita = nuova();
  for (let n = 0; n < 5; n++) {
    const {uid, dati} = mossa(partita);
    assert.equal(regole.gioca(partita, uid, dati).ok, true);
  }
  assert.ok(partita.motoreScopa.hands.some(mano => mano.length === 0));
  const salvato = regole.salva(partita);
  assert.deepEqual(Object.keys(salvato), ["salvataggioCarte"]);
  const ripresa = {...nuova(), ...salvato, numeroMossa: partita.numeroMossa};
  regole.ripristina(ripresa);
  assert.deepEqual(ripresa.motoreScopa, partita.motoreScopa);
  assert.deepEqual(regole.vista(ripresa, "bruno"), regole.vista(partita, "bruno"));
  assert.equal(ripresa.turno, partita.turno);
  assert.throws(() => regole.ripristina({...ripresa, ...salvato, id: "altro_tavolo"}));
  assert.throws(() => creaScopa("altro-segreto").ripristina({...ripresa, ...salvato}));
});

test("una mossa ripetuta o con carta altrui lascia il tavolo invariato", () => {
  const partita = nuova();
  const {uid, dati} = mossa(partita);
  const altraMano = partita.motoreScopa.hands[1 - partita.motoreScopa.turn];
  const iniziale = structuredClone(partita);
  assert.equal(regole.gioca(partita, uid, {...dati, card: altraMano[0]}).ok, false);
  assert.equal(regole.gioca(partita, uid, {...dati, numeroMossa: -1}).ok, false);
  assert.deepEqual(partita, iniziale);
  assert.equal(regole.gioca(partita, uid, dati).ok, true);
  const dopo = structuredClone(partita);
  assert.equal(regole.gioca(partita, uid, dati).ok, false);
  assert.deepEqual(partita, dopo);
});

test("2 e 4 non si prendono a vicenda e gli avanzi non sono una nuova presa", () => {
  for (const [card, tavolo] of [["coppe-2", "spade-4"], ["spade-4", "coppe-2"]]) {
    const partita = nuova();
    const stato = partita.motoreScopa;
    const resto = [...stato.deck, ...stato.table, ...stato.hands.flat()]
      .filter(c => c !== card && c !== tavolo);
    Object.assign(stato, {
      turn: 1, dealer: 1, hands: [[], [card]], deck: [], table: [tavolo],
      captured: [resto, []], lastCapture: 0
    });
    partita.turno = "nero";
    partita.numeroMossa = 35;
    const iniziale = structuredClone(partita);
    assert.equal(regole.gioca(partita, "bruno", {numeroMossa: 35, card, capture: [tavolo]}).ok, false);
    assert.deepEqual(partita, iniziale);
    assert.equal(regole.gioca(partita, "bruno", {numeroMossa: 35, card, capture: []}).ok, true);
    assert.deepEqual(partita.ultimoMovimento.captured, []);
    assert.deepEqual(partita.ultimaSmazzata.leftovers, [tavolo, card]);
    assert.equal(partita.ultimaSmazzata.lastCapture, 0);
    assert.equal(partita.ultimaSmazzata.counts[0].cards, 40);
  }
});

test("il 4 prende due 2 solo in assenza di un 4 sul tavolo", () => {
  const coppia = ["spade-2", "denari-2"];
  assert.deepEqual(motore.legalCaptures("coppe-4", coppia), [coppia]);
  assert.deepEqual(motore.legalCaptures("coppe-4", [...coppia, "bastoni-4"]), [["bastoni-4"]]);
});

test("distribuisce le smazzate successive e termina solo con il vincitore a 11 o più", () => {
  const partita = nuova();
  const scores = [0, 0];
  let vincitore;
  while (!vincitore) {
    assert.ok(partita.numeroMossa < 3600, "la partita deve finire");
    const {uid, dati} = mossa(partita);
    const precedente = partita.motoreScopa.round;
    const risultato = regole.gioca(partita, uid, dati);
    assert.equal(risultato.ok, true);
    vincitore = risultato.vincitore;
    if (vincitore || precedente !== partita.motoreScopa.round) {
      const riepilogo = partita.ultimaSmazzata;
      assert.equal(riepilogo.round, precedente);
      assert.equal(riepilogo.counts[0].cards + riepilogo.counts[1].cards, 40);
      riepilogo.points.forEach((punti, i) => { scores[i] += punti.total; });
      assert.deepEqual(scores, partita.motoreScopa.scores);
      if (!vincitore) {
        assert.deepEqual(partita.motoreScopa.hands.map(mano => mano.length), [3, 3]);
        const ripresa = {...partita, ...regole.salva(partita)};
        regole.ripristina(ripresa);
        assert.deepEqual(regole.vista(ripresa, uid), regole.vista(partita, uid));
      }
    }
  }
  const indice = vincitore === "bianco" ? 0 : 1;
  assert.equal(partita.motoreScopa.winner, indice);
  assert.ok(scores[indice] >= 11 && scores[indice] > scores[1 - indice]);
});
