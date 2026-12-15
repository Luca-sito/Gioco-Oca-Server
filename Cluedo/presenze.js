(() => {
  "use strict";
  // Stesse icone della lobby di Scopa. I due contatori funzionano anche senza il sito in LAN.
  const icons = {
    "PrimoPosto": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAYAAABXAvmHAAAACXBIWXMAAAsTAAALEwEAmpwYAAADX0lEQVR4nO2YTWwNURTHf6q0aQRJffYRHwkLK6SkQkkkxEYqpIkFCyIWLHzuqyLRIEVi2bwSkYawtGAlVIuNjQ3xkVRLqKClVOt15CbnJSc3d2Ze35uZh7xfchdv7n/O3DNz7/l4UKJEif+a08AgcCpA0wJ8C9HYNANfxb4fJ8XuGQpgAPCAMWCNj2ZQaWpzsLkcyMg9Az6aVWLPEyfypkOMmPEQmODQ3FCaOznYvK30t3w095XG2M+bRcCwMtbo0CwFRpVmY4C9dUr3G1jm0GxXml/AEgrknDL4GqhwaNqU5onPlzJ0Kl27Y34S8EJpWomA6UC/MnrUoUkBP5SmwaHZar3ZxQ7NIaX5DFRH4YBt+IuP4ValeQZMVHNlwFM1f8HnRX1SmsNEiPm0z5Xx8w7NDBW1zNit5nap6yaqzA7Zqq98tmpB6MM14nO4mpTmjSzCOP9SXTc5ICxY7CAmdHi76ZifAnxQmoPAAfXbbJGpjvuuK01XQBAomNUqwXgSFm2OqPn3wDv1+7hDX6dsjsnvWLmmFvTY8bYmS7j1rNEHVIWE1g4SYAHwUz10p5qrlT3e43CgR+Z0udGo5oflLCRCi5XcNgMPHIv2G+YsbbIO91kSZBrwMYeFZlThFjT6JQ8kij6s2fFdygqTdWuAchk1cq1NNPZ9x5JefCXQbS3CLG5ODvfOBdLWvd1xJK4gLlt1zd48bOyThJi1Y5xKhPXW2wtavKmBFoY44alRTwJ0W9vGxuSFDcAlSWR+5UOWtJWFY2WldWBde/6i45DeDbBZAwwprXlGbDSHvH3DVZkfVT1CkAP2VzhBjHSpB5mw6KJKElu1KhPCHGiweu/Y6FMPMuEwjFwdmKfsviUmylTznpEEFZUD5dLkZ7ee7ub+GQcyqlkyz4qFXvWpTfSIyoH5VtVa1EOsyecQd1LkMJqPA2ll1/TViSWysEh0T7Tm70Q/UlYiM/+dJlZKhBVg2ySubwnQXEkqB2Spt8qE/QXY2mPZWktCtKuHjkhVOV6M4yPjPFORUeFoaNI5htaUtW082TqJNjSGWQ4nhsSRBllotqVMyXlIWwfWk8XPpEhUOtrD8TT1bcV48y7qrL8dw8Yj6ez+OlZIPd8pZceojF651pREnI+SsjgLsxIlSsAfoJmpr0gNGo0AAAAASUVORK5CYII=",
    "SecondoPosto": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAYAAABXAvmHAAAACXBIWXMAAAsTAAALEwEAmpwYAAADnElEQVR4nO1YW0tUURT+MkuRqKjs4gRRkFAPUWFhlAVBvdVEIfRQRBE+VJBdHoICMwLtgvUDZKyHkG5P0UOvZVq95EMv3cHsalhalmk6sWINfGz2Puc4M+dMxHywYM7e315n7T1rr8sB8sgjj/8aDQD6AZz24DQC+ObDMVEP4Kvqd+GU6j2LDNAHIAlgFMAqB6efOBUBdC4FMKJr+hycFaovqZtIG62qROQ+gHEWzjXi3Amg8zbxbzo4d4kj+tPGfACDpKzawikHMEyc9R761hDvN4DFFs5W4vwCsBAZ4jwpfAWgyMJpJs4jxz8laCNei2V+AoBnxGlCFjAVQA8pPWzhxAD8IE7cwtlknOwCC+cgcXoBTM/GBkzFXxyKm4jzBMB4misA8JjmLzoO6jNxapFFyF/7lJRfsHBmUNQS2UlzO2hcososH1d96XDVjMCXa8hxueqI81qNkM2/oHHJAX7BYhtCAoe3G5b5SQA+Emc/gH30LC4y2bLuKnHaPYJAxlhJCSapYdHEIZp/D+AdPR+18CtJ56g+h4orZNBDy2lN1HCbNOQtgBKf0NqKCDAPwE966Xaaq1Af77JsoEvnuNyopvlBvQuRoNFIbhsB3LMY7RK5SxuMy30OEWIKgE8BDB2hws1LejQPRAq+rCn5rmWFZN0yAIUqZTrWrBxz3ZGojS8G0GEYIcbNDrB2DoCEsbYjjMTlhUtGXbMnDR17NSGm9MimIsFa4/T8jJc6yGsTSZIqRIAOw21s2KwNUL9eYinkdjm4CSMLh4rlxoW1+XytR7Q5Y+GXARggjrwjNNT7nH4pdWcfNF80UDkhpcISn3/hZJgbaKcXSVg0wWUz1zSLaPy4ZV2c5sX1QkM3vUi6MBNSYj8HcN0YL9Ro5cq4c0nvm5Bs/xtNUu4xokYFQUwboJSBtstcSBl72CdyRbIBMbLTKL1TnVZJrjYQxIUExxwRqFM/wSBXLhTkEk+jrxPd2ugf0ATldapx0iv9Qc7CKBtyS8MoywlH1ZmgddJXR5bIpDBj1AQonc04HzMSmXw7jayUMAuwcg2jvQ4Rt1pnrLkcVQ5Ioco4UTn1dLHb0LUaEaGFXjqkVeVYIRsfClAYhoIiS0OT0MLMDzHDbZLqOpE2NIKZlk0M6EbiamiqpZTfW3RuwGJ8KXKEYkt7OJamvjkXJ29DpfHZ0U8eaGf3z2GZxvk2DZnDKt06VhdFnM8mCsIszPLIIw/gD4H0y6yhQSxvAAAAAElFTkSuQmCC",
    "Vittorie": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAYAAABXAvmHAAAACXBIWXMAAAsTAAALEwEAmpwYAAACR0lEQVR4nO2ZzWoUQRDHf27cBW/qQfGDoK9gTn6cjBd9Bw14k9wC8SDkZvCqUYIiHnWNeIo5JU9gfAS9rb6Ahpg1ybY0VKRo0js7XbO9a5gfFAu9vf+q6qnp6ZqFmpqaVCaAOeAbsA+4BNsHvgILQIuMNIDVxKBjtgocy5XAbMXBO7EHuRL4opzOA81EnSbwUGl9ZgjcATaBbmTVrLXbiuh2xe9ta/C9gsteBa6P9SxJbA5Qt8NOwFlKS5fNqYjDKnCH6J1WYztVCvcbHzs/rk5gMFydwFFNYC/ywMqRQEuN+TiS+KFEpgocWnCH6E2psU6qcFuJrMkpNObQggv0GuLvYOxtqvD1QHwdmAZ21ZjvCyxMKK1d0d8IjhJXLQ6WCh7z54wJnC/Qf2rU53hBEjeN+rciuj0J3nqF/3FNarET7E7PjLrPg92mI35MZVOEL5s/4vQXcDZR5wzwU9X/BTKyolaundDP+vkflMY7MnMZ2FYBLJZIws97on7rdS4xAu4HN97KALuS33U+Br+bYYQsBMFsAS+lDZwETsinb09fyfd6/iPGgBm5mV0J8zfvXcYIv8pvpP3rF/hv4DVwkTHF9873gOUg8GVZ8ZP8R7iKD33ZqRPIwQ3gvTQ/+ozUz/y87/IE90f2keBPqS9Kbp0xWxK9rFQVvFNJZC0b7fwTcKXEa/am9LxrwfnfH9mz0A7azINeuSyNoH1M7n0tbyusHdl0FW8fyjLoblPW9nIlEPu3xmo7uRJYHEISXeBxrgRqao4KfwElGe+k8VCvIQAAAABJRU5ErkJggg==",
    "Partite": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAYAAABXAvmHAAAACXBIWXMAAAsTAAALEwEAmpwYAAADPElEQVR4nO2ZTUhVQRTHf33sNEgLkYSUxAiihQRF9EmEgVCrsl1Eixa1LdxaUbkpLGjR10Kij2UQfeAiSEQoCBR6PbAWEq5K0LKPJ6LGwHlwGWbuzNx7X13j/WFg7ntzzpz/mXvOnTkDVVRRRZZYAXQA94EC8ENaQX7rkDG5w3LgKDAGLDraOHAKWEkOsAw4BIx6GK63InD8X62IMvwwMGIwbBK4ArQDNdLa5bdJw/gR0aV0/hUcAN4aDJkBeoHVMbK1QDcwZZAfldewYtgJvDJMrIL0OtAQoGuVEPlm0DcM7M/S8O3AU8NEs8AtoDGF7rWyar8M+oeAPWkMV166ZzH8JtBEdmgSnbOG+e5IHAVBZYaXmqI5IdTsIV8PPJZXZFr6dR5yLTLHnDb389BsdVJT8AhoC5A/Y/Dk6QD5NiEdlT8RQmA4Itgjv20CzgGbPeTrhPSUtIeeK7AFOAu0yvMFLSa8MR0RLE/8WZ7ngQeBK+LCRiE5L3N8jLyKZTuUI7wRXboyxg0xcRdYn8LwZss7P+awJREB5fEnwIL2fwm4EZhOG0VmVtO1IHO0VoJAGdss34WfHh+0eomp75a8vzvQlkQEytgrk+qGqPjpA3aIwfXS77N8eYeAfSlt8RI6BnwFurSxncA7x87T1JRMZ0JbEgkV5fmDYbzaSR6Rg4vL8IKM1XefNgdlRqAkz78dB5uDkp0mIjomZEvQIWNMKFoclPkKKA/6oMfwMYxDyeKgzAiopf0SsGcPJVC0OKhiWShrAl0WB1WMgC3okhKwoWIE4rLSkiBQcmSl3BMoOrJS7gl0ObJSHAFX/OQ+C7niJ7UtpgONC7pX4wj4fNUV1iQ90ESPlOc9ZXSv+qxAwaHzYtIjZZJDve7VOAKu+GlLe6hXJYwXgWUV3atJslCL5Yj5LEkRuEZ2kIuWwtY6h1dDCDTFFLZuJyls6aXFAYNiVQ68GnOE7I6MVX0TGoBrltLigMydGVSdctBSlb4kR8coNgCfpKl+FGrsZZHV9Q2mrYm6sAt4XYHy+hu5LMnFBYcislUMrpV+b14uOExXTCYiub5i+m8u+WzXrP3Ae4mLGen35/matYoqWKL4AzqsKy/Kc7+5AAAAAElFTkSuQmCC",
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
    return '<h2>🏆 Top giocatori</h2><div id="ranking" class="cl-top">Caricamento…</div>'+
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
    const count = n => Number.isSafeInteger(n) && n>=0 ? n : "—";
    const line = (kind,n) => '<div class="top-player-stat"><img alt="" class="top-player-stat-icona" src="'+icons[kind]+'"><span>'+kind+': '+count(n)+'</span></div>';
    const html = rows.filter(r=>r?.name).sort((a,b)=>b.wins-a.wins).slice(0,2).map((g,i)=>
      '<div class="top-player"><div class="top-player-intestazione">'+
      '<img class="top-player-medaglia" src="'+(i?icons.SecondoPosto:icons.PrimoPosto)+'" alt="'+(i?"Secondo":"Primo")+' posto">'+
      '<b>'+link(g.name,esc(g.name))+'</b></div>'+line("Vittorie",g.wins)+line("Partite",g.played)+'</div>'
    ).join("");
    update($("ranking"),html || "Nessun giocatore ancora.");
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
