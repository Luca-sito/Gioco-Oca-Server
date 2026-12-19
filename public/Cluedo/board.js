(() => {
  'use strict';

  // Column centres at the top edge, in pixels on the supplied 2180 × 2154 photograph.
  // The lower edge is slightly narrower because of the camera angle.
  const columns = [204,282,358,434,511,587,662,737,812,887,962,1037,1110,1182,1255,1332,1408,1485,1561,1638,1714,1791,1867,1946];
  const rows = [138,218,295,373,450,527,602,677,754,831,906,981,1055,1132,1208,1283,1360,1432,1507,1582,1657,1732,1806,1881,1954];

  // Inclusive spans of stone tiles, read one row at a time from the photograph.
  // The six labelled start squares are included.
  const corridors = [
    [[9,9],[14,14]],
    [[7,9],[14,16]],
    [[6,7],[16,17]],
    [[6,7],[16,17]],
    [[6,7],[16,17]],
    [[6,7],[16,18]],
    [[6,7],[16,23]],
    [[0,7],[16,22]],
    [[1,17]],
    [[5,17]],
    [[8,9],[15,17]],
    [[8,9],[15,17]],
    [[8,9],[15,17]],
    [[8,9],[15,22]],
    [[8,9],[15,17]],
    [[8,9],[15,16]],
    [[1,9],[15,16]],
    [[0,16]],
    [[1,8],[15,17]],
    [[7,8],[15,23]],
    [[7,8],[15,22]],
    [[7,8],[15,16]],
    [[7,8],[15,16]],
    [[7,8],[15,16]],
    [[7,7],[16,16]]
  ];

  const cell = (column, row) => 'c' + column + 'r' + row;
  // Inverse of the photographic quadrilateral rectified into the square board asset.
  function percent(x, y) {
    const v = (y - 14) / 2126;
    const left = 24 + 3 * v;
    const width = 2134 - 26 * v;
    return {x: (x - left) * 100 / width, y: v * 100};
  }
  const nodes = {};
  const edges = {};
  const rooms = {};
  const doors = {};

  corridors.forEach((spans, row) => {
    for (const [first, last] of spans) {
      for (let col = first; col <= last; col++) {
        const id = cell(col,row);
        const lowerOffset = (row / 24) * (3 - 18 * col / 23);
        nodes[id] = {...percent(columns[col] + lowerOffset, rows[row]), col, row};
        edges[id] = [];
      }
    }
  });

  function connect(a, b) {
    if (!nodes[a] || !nodes[b]) throw Error('Casella mancante: ' + a + ' / ' + b);
    edges[a].push(b);
    edges[b].push(a);
  }

  for (const [id, {col,row}] of Object.entries(nodes)) {
    for (const neighbor of [cell(col + 1, row),cell(col, row + 1)]) {
      if (nodes[neighbor]) connect(id, neighbor);
    }
  }

  // A doorway connects its room to the single stone tile immediately outside.
  // The double doors on the north wall of the Anticamera face two separate tiles.
  const roomData = {
    cucina: ['Cucina',390,378,[[4,7]]],
    ballo: ['Sala da ballo',1070,434,[[7,5],[16,5],[9,8],[14,8]]],
    serra: ['Serra',1744,355,[[18,5]]],
    biliardo: ['Sala da biliardo',1740,940,[[17,9],[22,13]]],
    biblioteca: ['Biblioteca',1710,1360,[[16,16],[20,13]]],
    studio: ['Studio',1700,1846,[[17,20]]],
    anticamera: ['Anticamera',1060,1740,[[11,17],[12,17],[15,20]]],
    veranda: ['Veranda',432,1792,[[6,18]]],
    pranzo: ['Sala da pranzo',454,1060,[[8,12],[6,16]]]
  };
  for (const [id, [name, x, y, thresholds]] of Object.entries(roomData)) {
    rooms[id] = {...percent(x,y),name};
    nodes[id] = rooms[id];
    edges[id] = [];
    doors[id] = thresholds.map(([c,r]) => cell(c,r));
    for (const destination of doors[id]) connect(id,destination);
  }

  const starts = {
    scarlett: cell(7,24), mustard: cell(0,17), white: cell(9,0),
    green: cell(14,0), peacock: cell(23,6), plum: cell(23,19)
  };
  const passages = {cucina:'studio', studio:'cucina', serra:'veranda', veranda:'serra'};

  function reachable(from, steps, occupied = []) {
    if (!Object.hasOwn(nodes,from) || !Number.isInteger(steps) || steps < 1 || steps > 12) return [];
    const blocked = new Set(occupied);
    const visited = new Set([from]);
    const destinations = new Set();
    function walk(current, left) {
      for (const next of edges[current]) {
        if (visited.has(next)) continue;
        if (rooms[next]) {
          destinations.add(next);
          continue;
        }
        if (blocked.has(next)) continue;
        if (left === 1) {
          destinations.add(next);
        } else {
          visited.add(next);
          walk(next, left - 1);
          visited.delete(next);
        }
      }
    }
    walk(from, steps);
    return [...destinations];
  }

  window.Board = {nodes, rooms, starts, passages, doors, edges, reachable};
})();
