(() => {
  "use strict";

  const suspects = ["scarlett", "mustard", "white", "green", "peacock", "plum"];
  const weaponIds = ["corda", "pugnale", "rivoltella", "tubo", "candeliere", "chiave"];
  const names = {
    scarlett: "Scarlett", mustard: "Mustard", white: "White", green: "Green",
    peacock: "Peacock", plum: "Plum", corda: "corda", pugnale: "pugnale",
    rivoltella: "rivoltella", tubo: "tubo di piombo", candeliere: "candeliere",
    chiave: "chiave inglese"
  };

  function shuffle(values) {
    const ordered = [...values];
    for (let i = ordered.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [ordered[i], ordered[j]] = [ordered[j], ordered[i]];
    }
    return ordered;
  }

  function newGame(ids) {
    if (!Array.isArray(ids) || ids.length < 3 || ids.length > 6 ||
        new Set(ids).size !== ids.length || [...ids].some(id => !suspects.includes(id))) return false;
    const board = window.Board;
    const rooms = Object.keys(board.rooms);
    const shuffledGroups = [suspects, weaponIds, rooms].map(shuffle);
    const solution = shuffledGroups.map(group => group.pop());
    const deck = shuffle(shuffledGroups.flat());
    // Seats are supplied clockwise. Seat zero follows the vacant Scarlett seat if she is absent.
    const first = ids.includes("scarlett") ? ids.indexOf("scarlett") : 0;
    const seating = ids.slice(first).concat(ids.slice(0, first));
    const players = seating.map(id => ({id, hand: [], notes: {}, summoned: false, out: false}));
    deck.forEach((card, index) => {
      const player = players[index % players.length];
      player.hand.push(card);
      player.notes[card] = "seen";
    });
    const weaponRooms = shuffle(rooms);
    return {
      players, turn: 0, round: 1, phase: "start", positions: {...board.starts},
      weapons: Object.fromEntries(weaponIds.map((id,i) => [id,weaponRooms[i]])),
      solution, dice: [], moves: [], question: null, response: null, log: [], winner: null
    };
  }

  function roll(state) {
    if (state.phase !== "start") return false;
    const player = state.players[state.turn];
    state.rollStamp = Date.now();
    state.dice = Array.from({length: 2}, () => Math.floor(Math.random() * 6) + 1);
    player.summoned = false;
    state.moves = window.Board.reachable(state.positions[player.id], state.dice[0] + state.dice[1],
      Object.keys(state.positions).filter(id => id !== player.id).map(id => state.positions[id]));
    state.phase = state.moves.length ? "move" : "done";
    state.log.push(names[player.id] + " ha tirato " + state.dice.join(" e ") + ".");
    if (!state.moves.length) state.log.push(names[player.id] + " non ha un percorso libero.");
    return true;
  }

  function move(state, destination) {
    if (state.phase !== "move" || !state.moves.includes(destination)) return false;
    const id = state.players[state.turn].id;
    state.positions[id] = destination;
    state.moves = [];
    const room = window.Board.rooms[destination];
    state.phase = room ? "room" : "done";
    state.log.push(room ? names[id] + " raggiunge la stanza " + room.name + "." :
      names[id] + " termina il movimento in corridoio.");
    return true;
  }

  function passage(state) {
    if (state.phase !== "start") return false;
    const player = state.players[state.turn];
    const destination = window.Board.passages[state.positions[player.id]];
    if (!destination) return false;
    state.positions[player.id] = destination;
    player.summoned = false;
    state.phase = "room";
    state.log.push(names[player.id] + " usa il passaggio segreto verso " + window.Board.rooms[destination].name + ".");
    return true;
  }

  function suggest(state, suspect, weapon) {
    const player = state.players[state.turn];
    const room = state.positions[player.id];
    if (!(state.phase === "room" || (state.phase === "start" && player.summoned)) ||
        !window.Board.rooms[room] || !suspects.includes(suspect) || !weaponIds.includes(weapon)) return false;
    const namedPlayer = state.players.find(p => p.id === suspect);
    if (state.positions[suspect] !== room && namedPlayer && !namedPlayer.out) namedPlayer.summoned = true;
    state.positions[suspect] = room;
    state.weapons[weapon] = room;
    player.summoned = false;
    state.log.push(names[player.id] + " sospetta " + names[suspect] + ". Arma: " +
      names[weapon] + ". Stanza: " + window.Board.rooms[room].name + ".");
    state.question = [suspect, weapon, room];
    return askNext(state, (state.turn + 1) % state.players.length);
  }

  function askNext(state, by) {
    if (by === state.turn) {
      state.response = null;
      state.phase = "unrefuted";
      state.log.push("Tutti hanno risposto «Per me può essere».");
      return true;
    }
    // Detectives who have made a wrong accusation must still respond.
    state.response = {by, choices: state.players[by].hand.filter(card => state.question.includes(card)), card: null};
    state.phase = "refute";
    return true;
  }

  function pass(state) {
    if (state.phase !== "refute" || state.response.choices.length) return false;
    const by = state.response.by;
    state.log.push(names[state.players[by].id] + " dice «Per me può essere».");
    return askNext(state, (by + 1) % state.players.length);
  }

  function show(state, card) {
    if (state.phase !== "refute" || !state.response.choices.includes(card)) return false;
    state.response.card = card;
    state.players[state.turn].notes[card] = "seen";
    state.log.push(names[state.players[state.response.by].id] + " dice «Per me non può essere» e mostra una carta in privato.");
    state.phase = "shown";
    return true;
  }

  function accuse(state, suspect, weapon, accusedRoom) {
    const player = state.players[state.turn];
    const room = accusedRoom ?? state.positions[player.id];
    if (!["start", "room", "done", "unrefuted"].includes(state.phase) || typeof room !== "string" ||
        !Object.hasOwn(window.Board.rooms,room) ||
        !suspects.includes(suspect) || !weaponIds.includes(weapon)) return false;
    player.summoned = false;
    state.log.push(names[player.id] + " accusa " + names[suspect] + ". Arma: " +
      names[weapon] + ". Stanza: " + window.Board.rooms[room].name + ".");
    if ([suspect, weapon, room].every((card,i) => card === state.solution[i])) {
      state.phase = "won";
      state.winner = player.id;
      state.log.push(names[player.id] + " ha risolto il caso.");
    } else {
      player.out = true;
      state.phase = "wrong";
      state.log.push("L’accusa di " + names[player.id] + " è errata.");
      // Keep doorways usable even though this detective no longer takes turns.
      const doorway = Object.keys(window.Board.doors).find(id =>
        window.Board.doors[id].includes(state.positions[player.id]));
      if (doorway) {
        state.positions[player.id] = doorway;
        state.log.push("La pedina di " + names[player.id] + " entra nella stanza per lasciare libera la porta.");
      }
    }
    return true;
  }

  function end(state) {
    if (!["room", "shown", "unrefuted", "done", "wrong"].includes(state.phase)) return false;
    if (state.phase === "room") state.log.push(names[state.players[state.turn].id] + " rinuncia all’ipotesi.");
    state.rollStamp = 0;
    state.question = null;
    state.response = null;
    state.dice = [];
    state.moves = [];
    if (state.players.every(p => p.out)) {
      state.phase = "unsolved";
      state.log.push("Tutti i detective hanno esaurito la loro accusa.");
      return true;
    }
    do {
      state.turn = (state.turn + 1) % state.players.length;
      if (state.turn === 0) state.round++;
    } while (state.players[state.turn].out);
    state.phase = "start";
    return true;
  }

  window.Game = {newGame, roll, move, passage, suggest, pass, show, accuse, end};
})();
