(function installScopaEngine() {
  "use strict";

  const SUITS = Object.freeze(["denari", "coppe", "spade", "bastoni"]);
  const TARGET = 11;
  const PRIMIERA = Object.freeze([0, 16, 12, 13, 14, 15, 18, 21, 10, 10, 10]);
  const DECK = Object.freeze(
    SUITS.flatMap(suit => Array.from({length: 10}, (_, rank) => suit + "-" + (rank + 1)))
  );
  const CARD_IDS = new Set(DECK);

  function fail(code, message) {
    throw Object.assign(new Error(message), {code});
  }

  function rank(cardId) {
    return Number(cardId.slice(cardId.indexOf("-") + 1));
  }

  function suit(cardId) {
    return cardId.slice(0, cardId.indexOf("-"));
  }

  function shuffled(rng) {
    const deck = [...DECK];
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    return deck;
  }

  function dealHands(state) {
    for (let card = 0; card < 3; card++) {
      state.hands[1 - state.dealer].push(state.deck.shift());
      state.hands[state.dealer].push(state.deck.shift());
    }
  }

  function openingDeck(rng) {
    for (let attempt = 0; attempt < 64; attempt++) {
      const deck = shuffled(rng);
      if (deck.slice(6, 10).filter(card => rank(card) === 10).length < 3) return deck;
    }
    fail("INVALID_SHUFFLE", "Non è stato possibile mescolare il mazzo.");
  }

  function openRound(state, rng) {
    const deck = openingDeck(rng);
    state.round++;
    state.turn = 1 - state.dealer;
    state.phase = "playing";
    state.deck = deck;
    state.hands = [[], []];
    state.captured = [[], []];
    state.sweeps = [0, 0];
    state.lastCapture = null;
    state.lastMove = null;
    state.roundResult = null;
    dealHands(state);
    state.table = state.deck.splice(0, 4);
    return state;
  }

  function newMatch({players = 2, target = TARGET, rng = Math.random} = {}) {
    if (players !== 2) fail("PLAYER_COUNT", "Questa modalità prevede due giocatori.");
    if (!Number.isSafeInteger(target) || target < 1) fail("TARGET_SCORE", "Traguardo non valido.");
    return openRound({
      players, target, scores: [0, 0], winner: null, round: 0,
      dealer: rng() < .5 ? 0 : 1
    }, rng);
  }

  function nextRound(state, rng = Math.random) {
    if (state.phase !== "roundOver") fail("ROUND_NOT_OVER", "La smazzata non può ricominciare.");
    // Shuffle before mutating the caller's prior result.
    const next = openRound({...state, dealer: 1 - state.dealer}, rng);
    return Object.assign(state, next);
  }

  function legalCaptures(cardId, table) {
    if (!CARD_IDS.has(cardId) || !Array.isArray(table)) {
      fail("INVALID_CARD", "Carta non valida.");
    }
    const value = rank(cardId);
    const equal = table.filter(card => rank(card) === value);
    if (equal.length) return equal.map(card => [card]);

    const selections = [];
    const choices = table.map(card => ({card, value: rank(card)}));
    const selected = [];
    function search(start, remaining) {
      if (remaining === 0) {
        selections.push([...selected]);
        return;
      }
      for (let i = start; i < choices.length; i++) {
        const {card, value: next} = choices[i];
        if (next > remaining) continue;
        selected.push(card);
        search(i + 1, remaining - next);
        selected.pop();
      }
    }
    search(0, value);
    return selections;
  }

  function primiera(pile) {
    const bySuit = SUITS.map(s => pile.reduce((high, card) => (
      suit(card) === s ? Math.max(high, PRIMIERA[rank(card)]) : high
    ), 0));
    return bySuit.every(Boolean) ? bySuit.reduce((sum, value) => sum + value, 0) : null;
  }

  function scorePiles(captured, sweeps) {
    const counts = captured.map((pile, seat) => ({
      cards: pile.length,
      denari: pile.filter(card => suit(card) === "denari").length,
      settebello: Number(pile.includes("denari-7")),
      primiera: primiera(pile),
      scope: sweeps[seat]
    }));
    const points = counts.map((own, seat) => {
      const other = counts[1 - seat];
      const row = {
        cards: Number(own.cards > other.cards),
        denari: Number(own.denari > other.denari),
        settebello: own.settebello,
        primiera: Number((own.primiera ?? 0) > (other.primiera ?? 0)),
        scope: own.scope
      };
      return {...row, total: Object.values(row).reduce((sum, value) => sum + value, 0)};
    });
    return {points, counts};
  }

  function closeRound(state) {
    const leftovers = state.table;
    if (state.lastCapture !== null) state.captured[state.lastCapture].push(...leftovers);
    state.table = [];
    const {points, counts} = scorePiles(state.captured, state.sweeps);
    state.roundResult = {points, counts, leftovers, lastCapture: state.lastCapture};
    state.scores = state.scores.map((score, seat) => score + points[seat].total);
    state.turn = null;
    const [first, second] = state.scores;
    if (Math.max(first, second) >= state.target && first !== second) {
      state.winner = first > second ? 0 : 1;
      state.phase = "matchOver";
    } else {
      state.phase = "roundOver";
    }
  }

  function play(state, seat, cardId, captureIds = []) {
    if (state.phase !== "playing") fail("ROUND_CLOSED", "La smazzata è conclusa.");
    if (seat !== state.turn) fail("OUT_OF_TURN", "Non è il tuo turno.");
    const hand = state.hands[seat];
    if (!hand.includes(cardId)) fail("CARD_NOT_IN_HAND", "La carta scelta non è nella tua mano.");
    if (!Array.isArray(captureIds) || captureIds.length > 10 || new Set(captureIds).size !== captureIds.length) {
      fail("INVALID_CAPTURE", "Selezione delle carte non valida.");
    }

    const legal = legalCaptures(cardId, state.table);
    const selected = new Set(captureIds);
    const valid = legal.length
      ? legal.some(group => group.length === selected.size && group.every(card => selected.has(card)))
      : selected.size === 0;
    if (!valid) fail("ILLEGAL_CAPTURE", "Questa presa non è consentita.");

    hand.splice(hand.indexOf(cardId), 1);
    const emptyHands = state.hands.every(cards => cards.length === 0);
    const finalMove = emptyHands && !state.deck.length;
    const captured = state.table.filter(card => selected.has(card));
    const scopa = captured.length > 0 && captured.length === state.table.length && !finalMove;
    state.lastMove = {seat, card: cardId, captured, scopa};
    if (captured.length) {
      state.captured[seat].push(cardId, ...captured);
      state.table = state.table.filter(card => !selected.has(card));
      state.lastCapture = seat;
      if (scopa) state.sweeps[seat]++;
    } else {
      state.table.push(cardId);
    }

    if (finalMove) closeRound(state);
    else {
      state.turn = 1 - seat;
      if (emptyHands) dealHands(state);
    }
    return state;
  }

  function view(state, seat = null) {
    const hand = [...(seat === 0 || seat === 1 ? state.hands[seat] : [])];
    const legalMoves = state.phase === "playing" && state.turn === seat
      ? Object.fromEntries(hand.map(card => [card, legalCaptures(card, state.table)]))
      : {};
    return {
      seat, players: state.players, target: state.target, round: state.round,
      dealer: state.dealer, turn: state.turn,
      table: [...state.table], hand, handCounts: state.hands.map(cards => cards.length),
      deckCount: state.deck.length, capturedCounts: state.captured.map(cards => cards.length),
      sweeps: [...state.sweeps], scores: [...state.scores],
      lastMove: state.lastMove && {...state.lastMove, captured: [...state.lastMove.captured]},
      phase: state.phase, winner: state.winner, legalMoves,
      roundResult: state.roundResult && {
        points: state.roundResult.points.map(row => ({...row})),
        counts: state.roundResult.counts.map(row => ({...row})),
        leftovers: [...state.roundResult.leftovers],
        lastCapture: state.roundResult.lastCapture
      }
    };
  }

  function chooseMove(position, rng = Math.random) {
    if (position.turn !== position.seat || position.phase !== "playing") return null;
    let best = null;
    let bestValue = -Infinity;
    for (const [card, groups] of Object.entries(position.legalMoves)) {
      for (const capture of groups.length ? groups : [[]]) {
        const taken = [card, ...capture];
        const remaining = capture.length
          ? position.table.filter(other => !capture.includes(other))
          : [...position.table, card];
        const tableValue = remaining.reduce((sum, item) => sum + rank(item), 0);
        const finalMove = position.deckCount === 0 && position.handCounts.every((count, i) => (
          i === position.seat ? count === 1 : count === 0
        ));
        let value = rng() * .28;
        if (capture.length) {
          value += taken.length + taken.filter(item => suit(item) === "denari").length * 1.4;
          value += taken.filter(item => rank(item) === 7).length * 1.9;
          if (taken.includes("denari-7")) value += 11;
          if (!remaining.length && !finalMove) value += 9;
        } else if (card === "denari-7") {
          value -= 8;
        }
        if (tableValue > 0 && tableValue <= 10 && !finalMove) value -= 3;
        if (value > bestValue) {
          best = {card, capture: [...capture]};
          bestValue = value;
        }
      }
    }
    return best;
  }

  const api = Object.freeze({
    newMatch, play, nextRound, view, legalCaptures, chooseMove, rank, suit,
    SUITS, TARGET, PRIMIERA, DECK
  });
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else window.ScopaEngine = api;
})();
