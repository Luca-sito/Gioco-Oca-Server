"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const creaScopa = require("../scopa/server.cjs");
const motore = require("../scopa/motore.cjs");
const regole = creaScopa("segreto-locale-per-test");

function nuova(puntiVittoria) {
  const partita = {
    id: "scopa_prova", numeroMossa: 0,
    puntiVittoria,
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

test("in attesa e dopo il ripristino vale la scelta del creatore, di default 11", () => {
  for (const [valore, punti] of [[7, 7], ["7", 7], [11, 11], [undefined, 11], [1, 11], ["7abc", 11]]) {
    const attesa = regole.salva({puntiVittoria: valore});
    assert.deepEqual(attesa, {puntiVittoria: punti});
    const partita = nuova(attesa.puntiVittoria);
    const ripresa = {...nuova(), ...regole.salva(partita)};
    regole.ripristina(ripresa);
    assert.equal(regole.opzioni(ripresa).puntiVittoria, punti);
    for (const uid of ["alice", "bruno", "spettatore"]) {
      assert.equal(regole.vista(ripresa, uid).scopa.target, punti);
    }
  }
});

test("il 7 a 4 chiude il tavolo a 7, mentre a 11 si prosegue e il pareggio non chiude mai", () => {
  for (const [target, totale, avversario, vincitore] of [
    [7, 7, 4, "bianco"], [11, 7, 4, undefined],
    [7, 7, 7, undefined], [11, 11, 11, undefined]
  ]) {
    const partita = nuova(target);
    const stato = partita.motoreScopa;
    const card = "denari-4";
    const table = ["coppe-4"];
    const resto = motore.DECK.filter(c => c !== card && !table.includes(c));
    const bruno = resto.filter(c => !c.endsWith("-7") && !c.startsWith("denari")).slice(0, 16);
    Object.assign(stato, {
      turn: 0, dealer: 0, hands: [[card], []], deck: [], table,
      captured: [resto.filter(c => !bruno.includes(c)), bruno],
      scores: [totale - 4, avversario]
    });
    const esito = regole.gioca(partita, "alice", {numeroMossa: 0, card, capture: [...table], puntiVittoria: 1});
    assert.equal(esito.ok, true);
    assert.equal(esito.vincitore, vincitore);
    assert.deepEqual(stato.scores, [totale, avversario]);
    assert.equal(stato.target, target);
    assert.equal(stato.round, 1);
    assert.equal(stato.phase, vincitore ? "matchOver" : "roundOver");
    if (!vincitore) {
      assert.deepEqual(stato.hands, [[], []]);
      assert.ok(stato.ripresaScopa > Date.now());
      assert.equal(regole.pronto(partita, "alice", 1), false);
      assert.equal(regole.pronto(partita, "alice", 1), false);
      assert.equal(regole.pronto(partita, "spettatore", 1), false);
      assert.equal(regole.pronto(partita, "bruno", 0), false);
      assert.equal(regole.pronto(partita, "bruno", 1), true);
    }
    assert.equal(regole.riprendi(partita), !vincitore);
    assert.equal(regole.riprendi(partita), false);
    assert.equal(stato.round, vincitore ? 1 : 2);
  }
});

for (const traguardo of [7, 11]) test(`distribuisce le smazzate successive fino alla vittoria a ${traguardo} punti`, () => {
  const partita = nuova(traguardo);
  const scores = [0, 0];
  let vincitore;
  while (!vincitore) {
    assert.ok(partita.numeroMossa < 3600, "la partita deve finire");
    const {uid, dati} = mossa(partita);
    const precedente = partita.motoreScopa.round;
    const risultato = regole.gioca(partita, uid, dati);
    assert.equal(risultato.ok, true);
    vincitore = risultato.vincitore;
    if (vincitore || partita.motoreScopa.phase === "roundOver") {
      const riepilogo = partita.ultimaSmazzata;
      assert.equal(riepilogo.round, precedente);
      assert.equal(riepilogo.counts[0].cards + riepilogo.counts[1].cards, 40);
      riepilogo.points.forEach((punti, i) => { scores[i] += punti.total; });
      assert.deepEqual(scores, partita.motoreScopa.scores);
      if (!vincitore) {
        assert.ok(Math.max(...scores) < traguardo || scores[0] === scores[1]);
        const ripresa = {...partita, ...regole.salva(partita)};
        regole.ripristina(ripresa);
        assert.deepEqual(regole.vista(ripresa, uid), regole.vista(partita, uid));
        assert.equal(regole.riprendi(partita), true);
        assert.deepEqual(partita.motoreScopa.hands.map(mano => mano.length), [3, 3]);
      }
    }
  }
  const indice = vincitore === "bianco" ? 0 : 1;
  assert.equal(partita.motoreScopa.winner, indice);
  assert.ok(scores[indice] >= traguardo && scores[indice] > scores[1 - indice]);
});
