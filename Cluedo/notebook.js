(() => {
  "use strict";

  const groups = [
    {
      cards: [["mustard", "Colonnello Mustard"], ["plum", "Professor Plum"], ["green", "Reverendo Green"], ["peacock", "Signora Peacock"], ["scarlett", "Signorina Scarlett"], ["white", "Signora White"]],
      top: [406, 330, 573, 332],
      bottom: [407, 581, 575, 581]
    },
    {
      cards: [["pugnale", "Pugnale"], ["candeliere", "Candeliere"], ["rivoltella", "Rivoltella"], ["corda", "Corda"], ["tubo", "Tubo di piombo"], ["chiave", "Chiave inglese"]],
      top: [407, 672, 576, 672],
      bottom: [409, 930, 578, 930]
    },
    {
      cards: [["anticamera", "Anticamera"], ["veranda", "Veranda"], ["pranzo", "Sala da pranzo"], ["cucina", "Cucina"], ["ballo", "Sala da ballo"], ["serra", "Serra"], ["biliardo", "Sala da biliardo"], ["biblioteca", "Biblioteca"], ["studio", "Studio"]],
      top: [410, 1027, 582, 1027],
      bottom: [414, 1418, 587, 1418]
    }
  ];
  const names = Object.fromEntries(groups.flatMap(group => group.cards));
  const marks = [
    {sign: "", name: "Da verificare"},
    {sign: "×", name: "Esclusa"},
    {sign: "?", name: "Possibile"},
    {sign: "✓", name: "Confermata"}
  ];

  const styles = `
    .nb-sheet {color:#eee8d8;font-size:1rem;line-height:1.4}
    .nb-sheet p {margin:0 0 .7rem}
    .nb-controls,.nb-pages,.nb-legend,.nb-seats {display:flex;align-items:center;flex-wrap:wrap;gap:.45rem .8rem}
    .nb-controls {justify-content:space-between;margin-bottom:.65rem}
    .nb-controls button {color:#e9e8da;background:transparent;border:1px solid #859583;padding:.35rem .65rem;border-radius:.3rem;font:inherit;font-size:.9rem}
    .nb-controls button[aria-pressed=true] {background:#ecdfc4;color:#20382b;border-color:#ecdfc4}
    .nb-seats {list-style:none;margin:.5rem 0 .75rem;padding:0;font-size:.9rem}
    .nb-seats li {display:flex;align-items:center;gap:.35rem}
    .nb-seats strong {font-size:.8rem;color:#e5cb91;border-bottom:1px solid #7b805f}
    .nb-legend {font-size:.87rem;margin-bottom:.7rem}
    .nb-legend b {color:#f1dba2;margin-right:.16rem}
    .nb-frame {width:100%;overflow:auto;max-height:min(75vh,60rem);border-radius:.25rem;background:#102119;scrollbar-color:#647460 #172a20}
    .nb-photo {width:min(100%,32rem);margin:0 auto;position:relative;container-type:inline-size;line-height:0}
    .nb-sheet[data-zoom=true] .nb-photo {width:max(100%,42rem)}
    .nb-photo>img {display:block;width:100%;height:auto;max-width:none;user-select:none}
    .nb-layer {position:absolute;inset:0}
    .nb-sheet [hidden] {display:none!important}
    .nb-sheet .nb-mark {position:absolute;display:flex;align-items:center;justify-content:center;box-sizing:border-box;min-height:0;min-width:0;padding:0;margin:0;border:0;border-radius:0;opacity:1;box-shadow:none;background:transparent;color:#203d6c;font:bold 1.25rem/1 Georgia,serif;font-size:5.6cqw;transform:translate(-50%,-50%);text-shadow:0 .02em .03em #f3dfba}
    .nb-sheet .nb-mark[data-mark="2"] {color:#704510}
    .nb-sheet .nb-mark[data-mark="3"] {color:#164d38}
    .nb-sheet .nb-mark:disabled {cursor:default;opacity:1}
    .nb-sheet .nb-mark:enabled:hover {background:#285d8c1a}
    .nb-sheet .nb-mark:focus-visible {outline:2px solid #153e73;outline-offset:-2px}
    .nb-sheet label {display:block;margin:1rem 0 .35rem;font-weight:600}
    .nb-sheet textarea {width:100%;box-sizing:border-box;min-height:4rem;background:#12251c;border:1px solid #859583;border-radius:.3rem;padding:.55rem;color:#f1eddf;resize:vertical;font:inherit}
  `;

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[char]);
  }
  function playerName(player, index) {
    return player.name?.trim() || names[player.id] || "Giocatore " + (index + 1);
  }

  // Interpolate the four measured edges of each printed grid on the 644 × 1520 photo.
  function cellStyle(group, row, printedColumn) {
    const u = (printedColumn + .5) / 4;
    const v = (row + .5) / group.cards.length;
    const edge = group.top.map((coord,i) => coord + (group.bottom[i] - coord) * v);
    const x = edge[0] + (edge[2] - edge[0]) * u;
    const y = edge[1] + (edge[3] - edge[1]) * u;
    const height = ((1-u) * (group.bottom[1] - group.top[1]) + u * (group.bottom[3] - group.top[3])) / group.cards.length;
    return "left:" + x / 644 * 100 + "%;top:" + y / 1520 * 100 + "%;width:" +
      (edge[2] - edge[0]) / 4 / 644 * 100 + "%;height:" + height / 1520 * 100 + "%";
  }

  function cardCell(group, row, playerColumn, viewerIndex, ownHand, notebook, allPlayers) {
    const [id, name] = group.cards[row];
    const held = ownHand.has(id);
    const fixed = held || playerColumn === viewerIndex;
    const stored = notebook.marks?.[id + "-" + playerColumn];
    const mark = fixed ? (held && playerColumn === viewerIndex ? 3 : 1) :
      (Number.isInteger(stored) && marks[stored] ? stored : 0);
    const label = escapeHTML([name, playerName(allPlayers[playerColumn], playerColumn), marks[mark].name].join(", "));
    return '<button type="button" class="nb-mark" data-card="' + id + '" data-column="' + playerColumn +
      '" data-mark="' + mark + '" style="' + cellStyle(group, row, playerColumn % 4) +
      '" aria-label="' + label + '" title="' + label + '"' + (fixed ? " disabled" : "") + ">" +
      marks[mark].sign + "</button>";
  }

  function html(state, viewerIndex) {
    const players = state.players;
    const viewer = players[viewerIndex];
    const ownHand = new Set(viewer.hand);
    const notebook = viewer.notebook || {};
    const photoPath = window.CLUEDO_ASSETS?.["assets/foglietto.jpg"] || "assets/foglietto.jpg";
    const pages = Array.from({length: Math.ceil(players.length / 4)}, (_, page) => {
      const first = page * 4;
      const seats = players.slice(first, first + 4).map((player, col) => {
        const index = first + col;
        return "<li><strong>" + (col + 1) + "</strong> " + escapeHTML(playerName(player,index)) +
          (index === viewerIndex ? " (tu)" : "") + "</li>";
      }).join("");
      const cells = groups.flatMap(group => group.cards.map((_, row) =>
        players.slice(first, first + 4).map((_, col) => cardCell(group, row, first + col, viewerIndex, ownHand, notebook, players)).join("")
      )).join("");
      const attr = ' data-sheet="' + page + '"' + (page ? " hidden" : "");
      return {
        header: '<ol class="nb-seats" aria-label="Colonne da sinistra a destra"' + attr + ">" + seats + "</ol>",
        overlay: '<div class="nb-layer"' + attr + ">" + cells + "</div>"
      };
    });
    const pageButtons = pages.length > 1 ? pages.map((_, page) =>
      '<button type="button" data-show-sheet="' + page + '" aria-pressed="' + (page === 0) + '">Foglio ' + (page + 1) + '</button>').join("") : "";
    return '<style>' + styles + '</style><section id="private-notebook" class="nb-sheet">' +
      '<p>Tocca una casella per cambiarne il segno. Ogni colonna corrisponde a un detective, da sinistra a destra.</p>' +
      '<div class="nb-legend"><span><b>×</b> Esclusa</span><span><b>?</b> Possibile</span><span><b>✓</b> Confermata</span></div>' +
      '<div class="nb-controls"><div class="nb-pages">' + pageButtons + '</div>' +
      '<button type="button" data-zoom-control aria-pressed="false">Ingrandisci foglio</button></div>' +
      pages.map(page => page.header).join("") +
      '<div class="nb-frame" tabindex="0" aria-label="Foglio fotografico di ' + escapeHTML(playerName(viewer, viewerIndex)) +
      '"><div class="nb-photo"><img src="' + escapeHTML(photoPath) + '" width="644" height="1520" alt="Foglietto Cluedo originale, 2006. Sospettati, armi e stanze." draggable="false">' +
      pages.map(page => page.overlay).join("") + '</div></div>' +
      '<label for="nb-notes">Appunti personali</label><textarea id="nb-notes" rows="3" placeholder="Annota ciò che hai dedotto…">' +
      escapeHTML(notebook.notes || "") + "</textarea></section>";
  }

  function bind(state, viewerIndex, savedCallback) {
    const root = document.getElementById("private-notebook");
    if (!root) return;
    const viewer = state.players[viewerIndex];
    const getBook = () => viewer.notebook ||= { marks: {}, notes: "" };
    root.onclick = event => {
      const button = event.target.closest("button");
      if (!button || button.disabled || !root.contains(button)) return;
      if (button.hasAttribute("data-show-sheet")) {
        const target = button.dataset.showSheet;
        root.querySelectorAll("[data-sheet]").forEach(panel => { panel.hidden = panel.dataset.sheet !== target; });
        root.querySelectorAll("[data-show-sheet]").forEach(tab => { tab.setAttribute("aria-pressed", tab === button); });
        return;
      }
      if (button.hasAttribute("data-zoom-control")) {
        const zoom = root.dataset.zoom !== "true";
        root.dataset.zoom = String(zoom);
        button.setAttribute("aria-pressed", zoom);
        button.textContent = zoom ? "Riduci foglio" : "Ingrandisci foglio";
        const frame = root.querySelector(".nb-frame");
        if (zoom) frame.scrollLeft = frame.scrollWidth - frame.clientWidth;
        return;
      }
      const { card, column } = button.dataset;
      if (!card) return;
      const mark = (Number(button.dataset.mark) + 1) % marks.length;
      const book = getBook();
      book.marks ||= {};
      const key = card + "-" + column;
      if (mark === 0) delete book.marks[key];
      else book.marks[key] = mark;
      button.dataset.mark = mark;
      button.textContent = marks[mark].sign;
      button.title = [names[card], playerName(state.players[column], Number(column)), marks[mark].name].join(", ");
      button.setAttribute("aria-label", button.title);
      savedCallback?.();
    };
    root.querySelector("textarea").oninput = event => {
      getBook().notes = event.target.value;
      savedCallback?.();
    };
  }

  window.Notebook = { html, bind };
})();
