// Tema condiviso dal sito Wix e dalle pagine della piattaforma.
(() => {
  "use strict";
  const oggi = new Date();
  const mese = oggi.getMonth();
  if (mese !== 11 && !(mese === 0 && oggi.getDate() <= 6)) return;
  if (document.getElementById("gs-inverno")) return;

  const script = document.currentScript;
  const pagina = location.pathname.split("/").pop().toLowerCase();
  const wix = script.dataset.sito === "wix" || location.hostname.endsWith(".wixstudio.com");
  const partita = /^(gioco|scopa|othello|dama|scacchi)\.html$/.test(pagina);
  const compatto = partita || pagina.startsWith("lobby") || pagina.startsWith("messaggi");
  const stanze = pagina.startsWith("stanze");
  const modalita = wix ? "home" : partita ? "partita" : compatto ? "pannelli" :
    stanze ? "stanze" : /^(login|registrati|account)\.html$/.test(pagina) ? "accesso" : "pagina";

  const radice = document.documentElement;
  const stile = document.createElement("link");
  stile.rel = "stylesheet";
  stile.href = new URL("inverno.css?v=2", script.src).href;

  const scena = document.createElement("div");
  scena.id = "gs-inverno";
  scena.setAttribute("aria-hidden", "true");
  scena.hidden = true;
  const fiocchi = document.createElement("div");
  fiocchi.className = "gs-fiocchi";
  const neve = document.createElement("canvas");
  scena.append(fiocchi, neve);
  document.body.append(scena);

  // La stessa forma ritorna al ridimensionamento e passando da una pagina all'altra.
  function generatore(seme) {
    return () => {
      seme = Math.imul(seme, 1664525) + 1013904223 >>> 0;
      return seme / 4294967296;
    };
  }
  function nevicata() {
    const caso = generatore(2412);
    const frammento = document.createDocumentFragment();
    const quanti = Math.min(140, Math.max(38, Math.round(innerWidth * innerHeight / 9300)));
    for (let i = 0; i < (compatto ? quanti * .45 : quanti); i++) {
      const fiocco = document.createElement("i");
      const distanza = caso();
      const durata = 8 + distanza * 13 + caso() * 4;
      const dimensione = (1 - distanza) ** 2 * 5 + 2;
      const x = compatto ? (i % 2 ? 92 : 0) + caso() * 8 : caso() * 100;
      fiocco.style.cssText = "left:" + x + "%;width:" + dimensione + "px;opacity:" +
        (.95 - distanza * .45) + ";animation-duration:" + durata + "s;animation-delay:-" +
        caso() * durata + "s;--vento:" + ((caso() - .5) * (compatto ? 28 : 110)) + "px";
      frammento.append(fiocco);
    }
    fiocchi.replaceChildren(frammento);
  }

  // Il paesaggio è statico. Le sole animazioni continue sono le traslazioni dei fiocchi.
  function paesaggio() {
    const c = neve.getContext("2d");
    if (!c) return;
    const w = neve.clientWidth, h = neve.clientHeight;
    if (!w || !h) return;
    const scala = Math.min(2, devicePixelRatio || 1, 2600 / w);
    neve.width = Math.round(w * scala);
    neve.height = Math.round(h * scala);
    c.scale(scala, scala);
    const caso = generatore(1206);
    const cerchio = (x, y, r, colore) => {
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      c.fillStyle = colore;
      c.fill();
    };
    function sfera(x, y, r, colori) {
      c.save();
      c.translate(x, y);
      c.rotate(-.27);
      c.strokeStyle = "#b88b42";
      c.lineWidth = r * .05;
      c.beginPath();
      c.ellipse(0, -r * 1.18, r * .1, r * .14, 0, 0, 7);
      c.stroke();
      const oro = c.createLinearGradient(-r * .22, 0, r * .22, 0);
      ["#975b21","#ffed9e","#c79039","#fff4b7","#986526"].forEach((col, i) => oro.addColorStop(i / 4, col));
      c.fillStyle = oro;
      c.fillRect(-r * .22, -r * 1.13, r * .44, r * .22);
      const vetro = c.createRadialGradient(-r * .32, -r * .42, 0, 0, 0, r);
      colori.forEach((col,i) => vetro.addColorStop([0,.27,.68,.91,1][i],col));
      cerchio(0, 0, r, vetro);
      c.fillStyle = "#fff9";
      c.beginPath();
      c.ellipse(-r * .35, -r * .54, r * .22, r * .09, -.38, 0, 7);
      c.fill();
      cerchio(r * .55, -r * .2, r * .06, "#fff9");
      c.restore();
    }

    function ramo(x, y, lunghezza, angolo) {
      c.save();
      c.translate(x, y);
      c.rotate(angolo);
      c.lineCap = "round";
      c.fillStyle = "#604833";
      c.fillRect(0, -1.5, lunghezza, 3);
      for (let i = 0; i < 170; i++) {
        const t = caso();
        const a = (caso() > .5 ? 1 : -1) * (.25 + caso() * .8);
        const l = (.1 + caso() * .24) * lunghezza * (1 - .5 * t);
        c.strokeStyle = ["#062f2e","#0c4940","#14634f","#2a7b65","#4b967b","#b1cfbf"][Math.floor(caso() * 5.2)];
        c.lineWidth = .7 + caso() * 1.3;
        c.beginPath();
        c.moveTo(t * lunghezza, 0);
        c.lineTo(t * lunghezza + Math.cos(a) * l, Math.sin(a) * l);
        c.stroke();
      }
      c.restore();
    }
    function decorazione(lato) {
      const u = Math.min(h / 180, w / 670);
      const rosso = ["#fff1c8","#ff5946","#c00c26","#780722","#f74549"];
      const oro = ["#fffbea","#ffdf89","#e49b31","#995117","#fff1a7"];
      c.save();
      c.translate(lato ? w : 0, h * (lato ? .40 : .43));
      c.scale(lato ? -u : u, u);
      ramo(-25, 16, 106, -.85);
      ramo(18, 19, 110, -.43);
      ramo(60, 16, 96, -.2);
      ramo(0, 14, 75, -.15);
      sfera(114, -3, 19, lato ? rosso : oro);
      sfera(69, -17, 33, lato ? oro : rosso);
      sfera(28, -6, 15, lato ? rosso : oro);
      for (const [x,y] of [[15,-33],[44,-53],[93,-42],[134,-12],[158,0]]) {
        const luce = c.createRadialGradient(x, y, 0, x, y, 16);
        luce.addColorStop(0, "#ffe199");
        luce.addColorStop(1, "#ffb83b00");
        cerchio(x,y,16,luce);
        cerchio(x,y,2.4,"#fff9d6");
      }
      c.restore();
    }

    // Creste separate, con luce fredda radente e un'ombra più profonda sotto ogni dosso.
    const texture = document.createElement("canvas");
    texture.width = texture.height = 144;
    const tc = texture.getContext("2d");
    const grana = tc.createImageData(144,144);
    for (let j = 0; j < grana.data.length; j += 4) {
      const chiaro = caso() < .72;
      grana.data.set(chiaro ? [255,255,255,caso()*84] : [54,109,166,caso()*32], j);
    }
    tc.putImageData(grana,0,0);
    const polvere = c.createPattern(texture,"repeat");

    function cumulo(indice, base, dislivello, colori) {
      const cresta = new Path2D();
      cresta.moveTo(-2, h + 1);
      const fase = indice * 8.6;
      for (let x = -2; x <= w + 2; x++) {
        const t = x / w;
        const lato = Math.pow(Math.abs(2 * t - 1), 2.6);
        const ondulazione = .043 * Math.sin(17 * t + fase) + .022 * Math.sin(34 * t + fase * 2)
          + .012 * Math.cos(61 * t + fase) + .004 * Math.cos(118 * t + fase);
        const y = h * (base - dislivello * lato + ondulazione) + (caso() - .5) * 1.1;
        cresta.lineTo(x, y);
      }
      cresta.lineTo(w + 2, h + 1);
      cresta.closePath();
      c.save();
      c.shadowColor = "#1c538d55";
      c.shadowBlur = 12 * scala;
      c.shadowOffsetY = -2 * scala;
      c.fillStyle = "#fff";
      c.fill(cresta);
      c.restore();
      c.save();
      c.clip(cresta);
      // I toni seguono il crinale, anche quando lo schermo è molto largo.
      for (let i = 0; i < colori.length; i++) {
        c.save();
        c.translate(0, [0,.025,.09,.19,.32][i] * h);
        c.shadowBlur = [0,.025,.055,.095,.16][i] * h * scala;
        c.shadowColor = colori[i];
        c.fillStyle = colori[i];
        c.fill(cresta);
        c.restore();
      }
      const riflesso = c.createLinearGradient(0, 0, w, 0);
      for (let i = 0; i <= 12; i++) riflesso.addColorStop(i / 12, i % 3 === indice % 3 ? "#96b8e63d" : "#ffffff54");
      c.fillStyle = riflesso;
      c.fillRect(0,0,w,h);
      c.fillStyle = polvere;
      c.fillRect(0,0,w,h);
      for (let i = 0; i < w * .8; i++) cerchio(caso()*w, caso()*h, caso()*.97, "#ffffffd0");
      c.restore();
    }

    cumulo(0,.58,.36,["#fff","#f1f8ff","#c2d9f4","#96b7dd","#759bc3"]);
    if (!compatto) {
      decorazione(0);
      decorazione(1);
    }
    cumulo(1,.70,.34,["#fff","#f7fbff","#dbeafa","#b2cfee","#90b4dc"]);
    cumulo(2,.84,.27,["#fff","#f6fbff","#dfedfc","#b7d4ee","#a3c6e7"]);
    cumulo(3,.99,.24,["#fff","#f8fbff","#ecf5ff","#cee3f9","#abc8ed"]);
  }

  // Sul contenuto scorrevole la neve resta bassa finché non è visibile il fondo.
  let frame = 0;
  function posizione() {
    frame = 0;
    if (compatto) return;
    const distanza = Math.max(0, radice.scrollHeight - scrollY - innerHeight);
    const fine = Math.max(0, 1 - distanza / Math.max(1, neve.clientHeight));
    const testo = wix && scrollY < 180 && document.getElementById("comp-mt3ezez8");
    const spazio = testo ? innerHeight - testo.getBoundingClientRect().bottom - 12 : innerHeight;
    const inizio = wix ? Math.max(0, Math.min(1 - scrollY / 180, spazio / Math.max(1, neve.clientHeight))) : 0;
    neve.style.transform = "translateY(" + (1 - Math.max(inizio, fine)) * 78 + "%)";
  }
  function aggiorna() {
    if (!frame) frame = requestAnimationFrame(posizione);
  }
  function controlloNeve() {
    const ridotto = matchMedia("(prefers-reduced-motion: reduce)");
    const pulsante = document.createElement("button");
    pulsante.id = "gs-movimento-neve";
    pulsante.type = "button";
    function imposta(animato) {
      fiocchi.classList.toggle("gs-fermi", !animato);
      pulsante.title = animato ? "Ferma la neve" : "Avvia la neve";
      pulsante.setAttribute("aria-label", pulsante.title);
      pulsante.textContent = animato ? "Ⅱ" : "▶";
    }
    let scelta;
    try { scelta = sessionStorage.getItem("gs-neve"); } catch {}
    imposta(scelta ? scelta === "si" : !ridotto.matches);
    ridotto.addEventListener("change", () => {
      try { sessionStorage.removeItem("gs-neve"); } catch {}
      imposta(!ridotto.matches);
    });
    if (!wix && !stanze) return;
    pulsante.addEventListener("click", () => {
      const animato = fiocchi.classList.contains("gs-fermi");
      imposta(animato);
      try { sessionStorage.setItem("gs-neve", animato ? "si" : "no"); } catch {}
    });
    document.body.append(pulsante);
  }
  function prepara() {
    nevicata();
    paesaggio();
    posizione();
  }
  stile.addEventListener("load", () => {
    radice.dataset.gsNatale = modalita;
    scena.hidden = false;
    controlloNeve();
    prepara();
    let attesa;
    window.addEventListener("resize", () => {
      clearTimeout(attesa);
      attesa = setTimeout(prepara, 160);
    });
    if (!compatto) {
      window.addEventListener("scroll", aggiorna, {passive:true});
      if (window.ResizeObserver) new ResizeObserver(aggiorna).observe(document.body);
    }
  }, {once:true});
  document.head.append(stile);
})();
