(() => {
  "use strict";
  // Stesse icone della lobby di Scopa. I due contatori funzionano anche senza il sito in LAN.
  const icons = {
    "Amici": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAYAAABXAvmHAAAACXBIWXMAAAsTAAALEwEAmpwYAAADdUlEQVR4nO2YaYiNURjHf4wlMrKkIbLMiBCRMPYyojDzxfZBSCaFaFAi1GRQyk4SRTT4QBH5YI8xMo2RpezCjCWyZyejU/9bZ95579z3zn3vMnV/deve85zz3PM/73mf5zkHkiRJkqQu0AAYBWwGrgBPgXfAPeA8sALoWwu/TYFJwF6gDHipT5naJgJNIpl4PWAK8BCo9PA5B2R6XJB5wCsPPk2fuUBKuJNPBU5aju4Dq4HhQAegBZABjAN26ImYfv+AfIl3oxVw1vJ7DcjTE0wD2gL9gEVAidXvjMZ6wji6rYFvgVkeVqA5UAD80bijQENHn/bAA9nNVsn2MJcc60ndBVqGGtAIKNKAO0AXwiMLeK/xuY7JP1J7mX57xfS9qbGnQy3mBnV8BrShdvQBDmiLOSd/3csqumC27WuXhalCR+An8Bfojz/4MfkAk+WnHGiMC9vVYT+JN3kUGG7J33hcjBUy9ibxJh9ghXzuxEEvGZ6TuJNHYdz4vYSDbBmOkbiTR4GhUuG4CrNl2EVk7JGfN0Em3xpYDmxTsgyXbvJvypgqzJBhH5ExXtnY+CoEeiqDjgV2A1+t7FpUCxGjNPaC0zDaShSRslSh2K22MZn6sN61SoloFobvAo3b6DS008p9VjaOlEHAIZUM34FSRZBOsqdbIi57FNHAer/Mk6hGabAYGyXSlZS8isi1CksjphqLrQoxWDVJFKJKuQcRPbQ7KlXiu2IODy/UaQ6xIyOECBOaH8t+MNTiTlXHX8AwYiuiwkpStohitZd4PaGt14BPwMAoTDZLR9EBNYg4a5XNW4Dj4STFFIW6gAgTUfxkmXx/dBHR1Sqbg+71eIswEeRIDSLyZNsa6R+lKJbHWsQata/z44/8EDES+KIaKJiIL8qymxRATNsIfMIpIrMWAgKlxUoXEadcSo61+EykIqbVIGKoVcHmRynyVRPxOYSINJeayhaxympfoLYTxAAvItJVdRbrviiYiIt6BwK/zVUi8RAx2GFvoftTY7/qImK+S4m9mhiTorokmIjONYhItcbl6M4nLoQrInC3OdOqeuNOOCLMleMN68iZS4LgFDHEYe8O/Lb2/DeXpJbwIgLHxwlhnoHjJsKUBmPUPl1tH4IdBRNNRKG1XX5Y35dQR6ivciFwOHkCLIzhOdtXXK/BkyRJgi/8BysqTxuXSv35AAAAAElFTkSuQmCC",
    "Giocatori": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAYAAABXAvmHAAAACXBIWXMAAAsTAAALEwEAmpwYAAACyUlEQVR4nO2ZS2xNQRjHf9JKpK1HvEOkEiUW9boogliVJYnYCvFKY2NHCLEjSKkNEUSIjTYsrDwW4pWIepUiHiUV0g1KUFFUvuR/k9n03nOOe+9Mub9kkpN7vv/M/5w7Z+abGSjy75ECDgAPgU8qdr0fmEHADAGOA7+Bnl6K3TsGDCYwRgH3ZPIbUA/UAINUavQPdCnmLjCSQOgP3JCxVmBChtgq4LFirwOlBMAOGWoDhkeIt5hX0mzFM9aXO2VmQQzdQmk+qIt5Y4OMXEigvSTtOjxyTiZWJdCukbYJj7yUCfs44zJJ2hd45ItMlCXQlktrdXh/ADMTlwppP+ORPt+FzsrE6gTatdI24pH1MnExgfaytPYg3rBJ6KOM2OQUlUXSvAcG4pltMmPpwYgI8RbzWpotBECpErMeJWoTs3y4TxR7DSghECw1viNjXVrQzFGuZGUu0AB8V0xzxH+r4N/D0SwLml/AkRD6fSama/HS4iwpW7TImZZRWeQ/pgSYCWxSemxr3nbgq0q7fmtSTCqUEWgMsBl4k+HD7a10ALuBSh/GRwMngZ+OoWcahVbqDY9Tml2m65TuWcxzR9cNnCjULkU/YKOTPti4fgqYl6Cu+cBpZ26w9XGd2sgLA9Rg+s2dB8bnoN6xwBmn3saEC6Ssfb3ZeVNLc90AsEx1Wxu31E1zNsM+cBYfk8kfVcBTtfVI25V/veuWztttNh1K/hkm8+ntGvOQmHpV9FYjSaGoBN6p7b1JK5mlYfKHrgvNbA2x3Um25Uuc9HgX/tgjD7fjztwrnA3bnA9pMSh3NoKXxxFelcj2Pn1TJy9XogqmStCpzSffVDg74FOiCPYp+CDh0CBP5i0rNxVcSzjUypOdBEV+gMWEwxLnWCorOxVsh3bV+KcauC9P26PmPumDuJBKa5zjKMtHDmvV5Nt4B3CoQHlYkSL0Nf4AU7gii/wb2wwAAAAASUVORK5CYII="
  };
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const key = value => String(value || "").trim().normalize("NFC").toLocaleLowerCase("it");
  const encoded = value => encodeURIComponent(String(value).replace(/[\uD800-\uDFFF]/gu,"\uFFFD"));
  let profile = "", session, lastOnline, lastTop;
  const friends = new Set(), avatars = new Map();

  function color(n) {
    const palette = ["#6a2c70","#1e40af","#43a047","#f57c00","#c0ca33","#e53935","#00838f","#8d6e63"];
    let sum = 0;
    for (let i=0;i<n.length;i++) sum += n.charCodeAt(i);
    return palette[sum%palette.length];
  }
  function link(n, content, cls = "") {
    if (!profile || !n) return '<span class="'+cls+'">'+content+'</span>';
    return '<a class="'+cls+'" href="/profilo-pubblico.html?nickname='+encoded(n)+'" target="_blank" rel="noopener noreferrer" aria-label="Apri il profilo di '+esc(n)+'">'+content+'</a>';
  }
  function name(n) {
    const label = String(n || "Giocatore");
    if(profile && key(label)===key(profile))return '<strong>'+esc(label)+'</strong>';
    return '<span class="cl-nick-chat" style="--cl-ink:'+color(label)+'">'+link(label,esc(label))+'</span>';
  }
  function colonna() {
    return '<h2 class="gs-top-titolo">Top giocatori</h2><div id="ranking" class="gs-top">Caricamento…</div>'+
      '<h2 class="cl-stanza">CLUEDO<span class="conteggio-stanza">'+
      '<span class="contatore-icona"><img src="'+icons.Giocatori+'" data-counter="Giocatori" alt="Giocatori online"><span id="onlineCount">0</span></span>'+
      '<span class="contatore-icona"><img src="'+icons.Amici+'" data-counter="Amici" alt="Amici online"><span id="amiciOnline">0</span></span>'+
      '</span></h2><div id="onlineList" class="cl-online"></div>';
  }
  function update(box, html) {
    if (box && box.lastPresenze !== html) {
      box.lastPresenze = html;
      box.innerHTML = html;
    }
  }
  function top(data={}) {
    lastTop = data;
    let rows = Array.isArray(data.top) ? data.top : [];
    if (!rows.length && data.winners?.length) {
      const wins = new Map();
      for (const n of data.winners) wins.set(n,(wins.get(n)||0)+1);
      rows = Array.from(wins,([name,wins])=>({name,wins}));
    }
    const box = $("ranking");
    if (!box) return;
    const giocatori = rows.filter(r=>r?.name).sort((a,b)=>b.wins-a.wins).slice(0,3)
      .map(g=>({nickname:String(g.name),vinte:g.wins,giocate:g.played}));
    const firma = JSON.stringify([!!profile,giocatori]);
    if (box.lastPresenze === firma) return;
    box.lastPresenze = firma;
    TopGiocatori.mostra(box, giocatori, {profili:profile ? "nuova" : false});
  }
  function row(user) {
    const n = user.name, photo = avatars.get(key(n));
    const device = user.device==="mobile" ? "📱 Cellulare" : user.device==="tablet" ? "📲 Tablet" :
      user.device==="desktop" ? "🖥️ Computer" : "";
    const initial = Array.from(n)[0]?.toLocaleUpperCase("it") || "?";
    const avatar = '<span class="avatar-mini" aria-hidden="true" style="background:'+color(n)+'">'+esc(initial)+
      (photo?'<img alt="" src="'+esc(photo)+'">':'')+'</span>';
    return link(n,avatar+'<span><strong>'+esc(n)+'</strong>'+
      (device?'<span class="cl-dispositivo">'+device+'</span>':'')+
      '<span class="cl-stato'+(user.playing?' cl-in-gioco':'')+'">'+
      (user.playing?'🎲 In partita':'🟢 In lobby')+'</span></span>',"giocatore-online");
  }
  function render(data={}) {
    lastOnline = data;
    const list = $("onlineList");
    if (!list) return;
    const source = Array.isArray(data.users) && data.users.length ? data.users :
      (data.people || []).map(name=>({name}));
    const sorted = source.filter(u=>typeof u?.name==="string" && u.name.trim()).sort((a,b)=>a.name.localeCompare(b.name,"it"));
    const known = [], other = [];
    for (const u of sorted) (friends.has(key(u.name))?known:other).push(u);
    $("onlineCount").textContent=String(sorted.length);
    $("amiciOnline").textContent=String(known.length);
    const group = (title,users,cls) => users.length ?
      '<h3 class="'+cls+'">'+title+'</h3>'+users.map(row).join("") : "";
    update(list,group("AMICI ONLINE",known,"cl-amici")+group("ALTRI GIOCATORI",other,"cl-altri") ||
      '<p class="cl-vuoto">Nessun giocatore online</p>');
  }

  function stop() {
    session?.abort();
    session = null;
    lastOnline = lastTop = null;
    profile = "";
    friends.clear();
    avatars.clear();
  }
  async function setup(account) {
    session?.abort();
    const current = session = new AbortController();
    profile = String(account || "").trim();
    friends.clear();
    avatars.clear();
    $("onlineList")?.addEventListener("error",event=>{
      if (event.target.matches?.(".avatar-mini img")) event.target.remove();
    },{capture:true,signal:current.signal});
    for (const img of document.querySelectorAll(".cl-stanza [data-counter]")) {
      const type = img.dataset.counter;
      if (profile) {
        img.addEventListener("error",()=>{img.src=icons[type];},{once:true,signal:current.signal});
        img.src="/Immagini/"+type+".png";
      } else img.src=icons[type];
    }
    if (lastTop) top(lastTop);
    if (lastOnline) render(lastOnline);
    if (!profile) return;
    async function get(url) {
      try {
        const res = await fetch(url,{credentials:"same-origin",cache:"no-store",signal:current.signal});
        return res.ok ? await res.json() : null;
      } catch { return null; }
    }
    const [contacts,me] = await Promise.all([get("/api/amici"),get("/api/me-menu")]);
    if (session !== current) return;
    for (const friend of contacts?.amici || []) {
      const nick = key(friend?.nickname);
      if (!nick) continue;
      friends.add(nick);
      if (friend.avatar && friend.uid) avatars.set(nick,"/api/avatar/"+encoded(friend.uid));
    }
    if (me?.avatarPresente && me.uid) {
      avatars.set(key(profile),"/api/avatar/"+encoded(me.uid)+"?v="+encoded(me.avatarVersione||1));
    }
    if (lastOnline) render(lastOnline);
  }
  window.Presenze = {colonna,setup,render,top,stop,name};
})();
