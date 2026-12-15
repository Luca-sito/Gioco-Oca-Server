(() => {
  "use strict";

  const back = '<span class="cl-card-back" aria-hidden="true"><span class="cl-card-seal">Cluedo</span></span>';
  const sheet = document.createElement("style");
  sheet.textContent = `
    .cl-card-back {
      position: relative; display: inline-grid; place-items: center; vertical-align: middle;
      width: 100%; aspect-ratio: 0.704; box-sizing: border-box; overflow: hidden;
      border-radius: 6.3% / 4.5%; isolation: isolate; container-type: inline-size;
      border: 1px solid #cebea0; color: #ead6a1;
      background-color: #183f3c;
      background-image: repeating-linear-gradient(48deg, transparent 0 3px, #acc49325 3px 3.7px, transparent 3.7px 6px),
                        repeating-linear-gradient(-48deg, transparent 0 3px, #acc49325 3px 3.7px, transparent 3.7px 6px),
                        radial-gradient(ellipse, #305b4e, #183c37 65%, #14352f);
      box-shadow: inset 0 0 0 2px #e1d7bf, inset 0 0 0 3px #476557;
    }
    .cl-card-back::before, .cl-card-back::after {
      content: ""; position: absolute; pointer-events: none;
      inset: 8% 10%; border: 1px solid #c3b889a6; border-radius: 16% / 10%;
    }
    .cl-card-back::after { inset: 11% 14%; border-radius: 33% / 19%; border-color: #c3b88975; }
    .cl-card-seal {
      color: #f2dfad; background: #21493f; padding: 4% 7%; border: 1px solid #c5b888;
      border-radius: 50%; line-height: 1.12; font-family: Georgia, serif;
      font-style: italic; font-weight: bold; letter-spacing: -.06em; font-size: 13px; font-size: 20cqi;
    }
    .cl-deal-layer { position: fixed; inset: 0; pointer-events: none; z-index: 2147483646; overflow: hidden; }
    .cl-flying-card {
      position: absolute; pointer-events: none; line-height: 0; transform-origin: center;
      will-change: transform, opacity; filter: drop-shadow(1px 3px 2px #10140d70);
    }
    .cl-flying-card > .cl-card-back { height: 100%; }
  `;
  document.head.append(sheet);

  let sharedAudio;
  function unlock(){
    const Audio=window.AudioContext||window.webkitAudioContext;
    if(!Audio)return;
    try { sharedAudio ||= new Audio(); sharedAudio.resume().catch(()=>{}); }catch{}
  }
  document.addEventListener("pointerdown",unlock,{once:true});
  function paperSound(enabled) {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!enabled || !Audio) return null;
    let audio;
    try {
      audio = sharedAudio || new Audio();
      audio.resume().catch(() => {});
      const noise = audio.createBuffer(1, Math.ceil(audio.sampleRate * 0.16), audio.sampleRate);
      const samples = noise.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
      function swipe(kind) {
        if (audio.state !== "running") return;
        const tap = kind === "tap";
        const duration = tap ? 0.035 : 0.12;
        const start = audio.currentTime;
        const source = audio.createBufferSource();
        const filter = audio.createBiquadFilter();
        const gain = audio.createGain();
        source.buffer = noise;
        source.playbackRate.value = (tap ? 1.34 : 0.85) + Math.random() * 0.15;
        filter.type = "bandpass";
        filter.Q.value = 0.75;
        filter.frequency.setValueAtTime(tap ? 900 : 3200, start);
        filter.frequency.exponentialRampToValueAtTime(tap ? 360 : 1050, start + duration);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(tap ? 0.13 : 0.1, start + 0.007);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
        source.connect(filter).connect(gain).connect(audio.destination);
        source.onended = () => { source.disconnect(); filter.disconnect(); gain.disconnect(); };
        source.start(start);
        source.stop(start + duration);
      }
      return {swipe, close: () => { if (audio!==sharedAudio && audio.state !== "closed") audio.close().catch(() => {}); }};
    } catch {
      if (audio && audio.state !== "closed") audio.close().catch(() => {});
      return null;
    }
  }

  let active = null;
  function play({deck, targets, players, sound = true, remaining, onCard, onFinish}) {
    if (active) active.cancel();
    const targetsBySeat = Array.from(targets);
    const counts = players.map(() => 0);
    const sequence = [];
    const handSizes = players.map(player => player.count ?? player.hand.length);
    const rounds = Math.max(...handSizes);
    for (let round = 0; round < rounds; round++) {
      handSizes.forEach((size, seat) => { if (round < size) sequence.push(seat); });
    }
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const audio = paperSound(sound);
    const layer = document.createElement("div");
    layer.className = "cl-deal-layer";
    layer.setAttribute("aria-hidden", "true");
    (deck.closest("dialog[open]") || document.body).append(layer);
    let delivered = 0;
    const timers = new Set();
    let ended = false;
    const connected = () => deck.isConnected && targetsBySeat.length === players.length &&
      targetsBySeat.every(target => target?.isConnected);
    const observer = new MutationObserver(() => { if (!connected()) cancel(); });
    observer.observe(document.body, {subtree: true, childList: true});

    function counter() {
      const left = sequence.length - delivered;
      if (typeof remaining === "function") remaining(left);
      else if (remaining && remaining.nodeType === 1) remaining.textContent = String(left);
    }
    function land() {
      if (delivered >= sequence.length) return;
      const seat = sequence[delivered++];
      counts[seat]++;
      counter();
      onCard?.(seat, counts[seat], sequence.length - delivered);
    }
    function cancel() {
      if (ended) return;
      ended = true;
      for (const timer of timers) clearTimeout(timer);
      timers.clear();
      observer.disconnect();
      document.removeEventListener("visibilitychange", visibility);
      layer.remove();
      audio?.close();
      active = null;
    }
    function finish() {
      if (ended) return;
      cancel();
      while (delivered < sequence.length) land();
      onFinish?.();
    }
    function visibility() {
      if (document.hidden) finish();
    }
    function schedule(fn, delay) {
      const timer = setTimeout(() => {
        timers.delete(timer);
        if (!connected()) { cancel(); return; }
        fn();
      }, delay);
      timers.add(timer);
    }
    function cardAt(origin) {
      const card = document.createElement("span");
      card.className = "cl-flying-card";
      card.innerHTML = back;
      const width = Math.max(23, Math.min(72, origin.width, origin.height * 0.704));
      const height = width / 0.704;
      card.style.width = width + "px";
      card.style.height = height + "px";
      card.style.left = (origin.left + (origin.width - width) / 2) + "px";
      card.style.top = (origin.top + (origin.height - height) / 2) + "px";
      layer.append(card);
      return card;
    }
    function moveCard(card, frames, duration) {
      if (typeof card.animate !== "function") { card.remove(); return; }
      const animation = card.animate(frames, {duration, easing: "linear", fill: "both"});
      animation.onfinish = () => card.remove();
    }
    function shuffle() {
      const box = deck.getBoundingClientRect();
      for (const side of [-1, 1]) {
        const card = cardAt(box);
        const spread = Math.min(26, box.width * 0.48) * side;
        moveCard(card, [
          {transform:"translate(0,0) rotate(0deg)"},
          {transform:`translate(${spread}px,-5px) rotate(${side * 14}deg)`, offset:0.35,easing:"ease-out"},
          {transform:`translate(${-spread * 0.25}px,-2px) rotate(${-side * 3}deg)`,offset:0.75},
          {transform:"translate(0,0) rotate(0deg)"}
        ], 440);
      }
      audio?.swipe();
      schedule(() => audio?.swipe(), 90);
      schedule(() => audio?.swipe(), 165);
      schedule(() => audio?.swipe("tap"), 270);
    }
    function fly(seat, index, duration) {
      const origin = deck.getBoundingClientRect();
      const target = targetsBySeat[seat].getBoundingClientRect();
      const dx = target.left + target.width / 2 - origin.left - origin.width / 2;
      const dy = target.top + target.height / 2 - origin.top - origin.height / 2;
      const direction = dx < 0 ? -1 : 1;
      const arc = Math.min(48, Math.hypot(dx,dy) * 0.13);
      const twist = [-11, 7, -4, 10, -8, 4][index % 6];
      const card = cardAt(origin);
      moveCard(card, [
        {transform:"translate(0,0) rotate(0deg) scale(1)",opacity:1,easing:"ease-out"},
        {transform:`translate(${dx * .49}px,${dy * .46 - arc}px) rotate(${direction * 15}deg) scale(1.05)`,offset:0.43},
        {transform:`translate(${dx}px,${dy}px) rotate(${twist}deg) scale(.75)`,opacity:1,offset:0.88},
        {transform:`translate(${dx}px,${dy}px) rotate(${twist * .8}deg) scale(.72)`,opacity:0}
      ], duration);
      audio?.swipe();
    }

    active = {finish, cancel};
    document.addEventListener("visibilitychange", visibility);
    counter();
    if (!connected() || !sequence.length) { finish(); return; }
    const shuffleMs = reduced ? 40 : 485;
    const interval = reduced ? 28 : 180;
    const flightMs = reduced ? 0 : 405;
    if (!reduced) shuffle();
    sequence.forEach((seat, index) => {
      const start = shuffleMs + index * interval;
      if (!reduced) schedule(() => fly(seat, index, flightMs), start);
      schedule(() => {
        land();
        if (!reduced) audio?.swipe("tap");
      }, start + flightMs);
    });
    schedule(finish, shuffleMs + (sequence.length - 1) * interval + flightMs + (reduced ? 30 : 170));
  }

  window.Deal = {
    backHTML: () => back,
    play,
    finish: () => active?.finish(),
    cancel: () => active?.cancel()
  };
})();
