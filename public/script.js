const $ = id => document.getElementById(id);
const GEN = [[28,"Action"],[35,"Comedy"],[18,"Drama"],[53,"Thriller"],[27,"Horror"],[10749,"Romance"],[878,"Sci-Fi"],[16,"Animation"],[80,"Crime"],[14,"Fantasy"]];
const LANG = [["hi","Hindi"],["te","Telugu"],["ta","Tamil"],["kn","Kannada"],["ml","Malayalam"],["bn","Bengali"],["en","English"],["ko","Korean"],["ja","Japanese"]];
// rating sources: [naam, color]
const SRC = {imdb:["IMDb","#f5c518"],tomatoes:["Rotten Tomatoes","#fa320a"],tomatoesaudience:["RT Audience","#fa7a0a"],metacritic:["Metacritic","#66cc33"],metacriticuser:["Metacritic Users","#4aa82a"],letterboxd:["Letterboxd","#00c030"],rogerebert:["Roger Ebert","#c9a227"],trakt:["Trakt","#ed1c24"],tmdb:["TMDB","#01b4e4"]};
const fmt = (k,s) => ["tomatoes","tomatoesaudience","trakt"].includes(k) ? s+"%" : k.startsWith("metacritic") ? s+"/100" : (s/10).toFixed(1)+"/10";
const label = r => r>=8?["Perfection","perf"]:r>=7?["Go for it","go"]:r>=6?["Timepass","time"]:["Skip","skip"];
const bg = id => `linear-gradient(160deg,hsl(${id*47%360} 70% 38%),hsl(${(id*47+40)%360} 60% 14%))`;

const api = async p => { const r = await fetch("/api"+p); const d = await r.json().catch(()=>({})); if(!r.ok) throw new Error(d.error||r.status); return d; };
const seen = new Map();
let liked = new Map(JSON.parse(localStorage.getItem("liked2")||"[]"));
let genre="", lang="", q="", sort="popularity.desc", page=1, pages=1, onlyList=false, trend=[], slide=0, timer;

const poster = m => `<div class="poster" style="background:${bg(m.id)}">${m.title}${m.poster?`<img src="${m.poster}" alt="${m.title} poster" loading="lazy" onerror="this.remove()">`:""}`;
function card(m){
  seen.set(m.id,m); const on=liked.has(m.id), [l,c]=label(m.rating);
  return `<div class="card" data-id="${m.id}" tabindex="0">${poster(m)}
    <span class="score">★ ${m.rating}</span>
    <button class="heart ${on?"on":""}" data-like="${m.id}" aria-label="Like">${on?"❤":"♡"}</button>
    <div class="over">${(m.overview||"").slice(0,140)}…</div></div>
    <div class="info"><b>${m.title}</b><small>${m.year} · ${m.lang.toUpperCase()}</small><br><span class="tag r-${c}">${l}</span></div></div>`;
}
const err = e => `<p class="empty">Data nahi aa paya: ${e.message}. Server chal raha hai aur .env mein keys sahi hain?</p>`;

// ---------- Hero / rail / grid / recs ----------
function renderHero(){
  const m=trend[slide]; if(!m) return;
  $("hero").style.backgroundImage=`url(${m.backdrop||m.poster})`;
  $("hero").innerHTML=`<div class="in"><h1>${m.title}</h1><p>${(m.overview||"").slice(0,200)}</p>
   <div class="btns"><button class="btn" data-id="${m.id}">Details &amp; kahan dekhein</button><button class="btn ghost" data-like="${m.id}">${liked.has(m.id)?"❤ My List mein hai":"♡ My List mein jodo"}</button></div></div>
   <div class="dots">${trend.map((_,i)=>`<button data-slide="${i}" class="${i===slide?"on":""}" aria-label="Slide ${i+1}"></button>`).join("")}</div>`;
}
async function loadTrending(){
  try{ const d=await api("/trending"); trend=d.results.filter(m=>m.backdrop).slice(0,5);
    $("rail").innerHTML=d.results.map(card).join(""); renderHero();
    clearInterval(timer); timer=setInterval(()=>{slide=(slide+1)%trend.length;renderHero();},5000);
  }catch(e){ $("rail").innerHTML=err(e); }
}
async function loadGrid(reset){
  if(reset){ page=1; $("movies").innerHTML=""; }
  $("empty").hidden=true;
  if(onlyList){ $("movies").innerHTML=[...liked.values()].map(card).join(""); $("more").hidden=true;
    $("empty").hidden=liked.size>0; $("empty").textContent="My List khali hai. Kisi movie ke ♡ par click karo."; return; }
  try{
    const d=await api(q?`/search?q=${encodeURIComponent(q)}&page=${page}`:`/discover?genre=${genre}&lang=${lang}&sort=${sort}&page=${page}`);
    pages=d.pages; $("movies").insertAdjacentHTML("beforeend",d.results.map(card).join(""));
    $("empty").hidden=$("movies").children.length>0; $("empty").textContent="Kuch nahi mila. Doosra filter ya spelling try karo.";
    $("more").hidden=page>=pages;
  }catch(e){ $("empty").hidden=false; $("empty").textContent=err(e).replace(/<[^>]+>/g,""); }
}
async function loadRecs(){
  try{ const ids=[...liked.keys()].slice(-5).join(",");
    const d=ids?await api("/recommend?ids="+ids):await api("/discover?sort=vote_average.desc");
    $("recs").innerHTML=d.results.slice(0,6).map(card).join("");
  }catch(e){ $("recs").innerHTML=err(e); }
}
function renderChips(){
  $("genreChips").innerHTML=[["","All"],...GEN].map(([v,n])=>`<button class="chip ${v==genre?"active":""}" data-g="${v}">${n}</button>`).join("");
  $("langChips").innerHTML=[["","All"],...LANG].map(([v,n])=>`<button class="chip ${v==lang?"active":""}" data-l="${v}">${n}</button>`).join("");
}

// ---------- Details popup ----------
async function openModal(id){
  $("modal").hidden=false; $("detail").innerHTML=`<p class="sub" style="padding:40px 0;text-align:center">Details aur ratings la rahe hain…</p>`;
  try{
    const d=await api("/movie/"+id); seen.set(d.id,{...seen.get(d.id),id:d.id,title:d.title,year:d.year,lang:d.lang,rating:+(d.ratings.tmdb.score/10).toFixed(1),poster:d.poster,overview:d.overview});
    const on=liked.has(id);
    const rs=Object.keys(SRC).filter(k=>d.ratings[k]).map(k=>{ const r=d.ratings[k];
      return `<div class="rt"><span class="rn">${SRC[k][0]}</span><b style="color:${SRC[k][1]}">${fmt(k,r.score)}</b><div class="rbar"><i style="width:${r.score}%;background:${SRC[k][1]}"></i></div>${r.votes?`<small>${Number(String(r.votes).replace(/,/g,"")).toLocaleString("en-IN")} votes</small>`:""}</div>`; }).join("");
    const miss=Object.entries({omdb:"OMDB_KEY",mdblist:"MDBLIST_KEY",watchmode:"WATCHMODE_KEY"}).filter(([k])=>!d.sources[k]).map(([,v])=>v);
    const pv=d.providers.items.map(p=>{ const inner=`${p.logo?`<img src="${p.logo}" alt="">`:""}<span>${p.name}</span><em>${p.type}</em>`;
      return p.url?`<a class="prov" href="${p.url}" target="_blank" rel="noopener">${inner}</a>`:`<span class="prov">${inner}</span>`; }).join("");
    $("detail").innerHTML=`<div class="d-top">${poster(d)}</div>
      <div class="t"><h3>${d.title} <small>(${d.year})</small></h3>
      <p class="meta">${[d.rated,d.runtime&&d.runtime+" min",d.genres.join(", "),d.lang.toUpperCase()].filter(Boolean).join(" · ")}</p>
      ${d.tagline?`<p class="sub"><i>${d.tagline}</i></p>`:""}<p>${d.overview||""}</p>
      <p class="meta">${d.director?`Director: ${d.director}<br>`:""}${d.cast.length?`Cast: ${d.cast.join(", ")}`:""}${d.awards?`<br>🏆 ${d.awards}`:""}${d.boxOffice?`<br>Box office: ${d.boxOffice}`:""}</p>
      <div class="actions"><button class="btn ${on?"on":""}" data-like="${id}">${on?"❤ My List mein hai":"♡ My List mein jodo"}</button>
      ${d.trailer?`<a class="btn ghost" target="_blank" rel="noopener" href="https://www.youtube.com/watch?v=${d.trailer}">▶ Trailer</a>`:""}
      ${d.imdbId?`<a class="btn ghost" target="_blank" rel="noopener" href="https://www.imdb.com/title/${d.imdbId}/">IMDb</a>`:""}</div></div></div>
      <h4>⭐ Ratings</h4><div class="ratings">${rs}</div>
      ${miss.length?`<p class="note">Zyada ratings ke liye .env mein ${miss.join(", ")} jodo.</p>`:""}
      <h4>📺 Kahan dekhein (${d.providers.region})</h4>
      <div class="provs">${pv||`<span class="sub">Abhi ${d.providers.region} mein kisi streaming platform par nahi mili.</span>`}</div>
      ${d.providers.link?`<p class="note"><a href="${d.providers.link}" target="_blank" rel="noopener">Poori list (JustWatch via TMDB)</a></p>`:""}
      ${d.similar.length?`<h4>Isi tarah ki aur movies</h4><div class="grid">${d.similar.map(card).join("")}</div>`:""}`;
  }catch(e){ $("detail").innerHTML=err(e); }
}

// ---------- Likes ----------
const toast = t => { const el=$("toast"); el.textContent=t; el.classList.add("show"); clearTimeout(toast.t); toast.t=setTimeout(()=>el.classList.remove("show"),1800); };
let recT;
function toggleLike(id){
  const m=seen.get(id); if(!m) return;
  if(liked.has(id)){ liked.delete(id); toast(`${m.title} My List se hata di`); } else { liked.set(id,m); toast(`❤ ${m.title} My List mein add`); }
  localStorage.setItem("liked2",JSON.stringify([...liked])); const on=liked.has(id);
  document.querySelectorAll(`[data-like="${id}"]`).forEach(b=>{ b.classList.toggle("on",on);
    b.textContent=b.classList.contains("heart")?(on?"❤":"♡"):(on?"❤ My List mein hai":"♡ My List mein jodo"); });
  $("count").textContent=liked.size; clearTimeout(recT); recT=setTimeout(loadRecs,600);
  if(onlyList) loadGrid(true);
}

// ---------- Events ----------
document.addEventListener("click",e=>{
  const t=e.target, like=t.closest("[data-like]");
  if(like){ e.stopPropagation(); toggleLike(+like.dataset.like); return; }
  const dot=t.closest("[data-slide]"); if(dot){ slide=+dot.dataset.slide; renderHero(); return; }
  const arr=t.closest(".arrow"); if(arr){ $("rail").scrollBy({left:+arr.dataset.dir*400,behavior:"smooth"}); return; }
  const c=t.closest("[data-id]"); if(c){ openModal(+c.dataset.id); return; }
  if(t.dataset.g!==undefined){ genre=t.dataset.g; onlyList=false; $("myListBtn").classList.remove("on"); renderChips(); loadGrid(true); }
  if(t.dataset.l!==undefined){ lang=t.dataset.l; onlyList=false; $("myListBtn").classList.remove("on"); renderChips(); loadGrid(true); }
  if(t===$("modal")||t===$("close")) $("modal").hidden=true;
});
document.addEventListener("keydown",e=>{ if(e.key==="Escape") $("modal").hidden=true; if(e.key==="Enter"&&e.target.classList.contains("card")) openModal(+e.target.dataset.id); });
document.addEventListener("mousemove",e=>{ const c=e.target.closest(".card"); if(!c||matchMedia("(hover:none)").matches) return;
  const r=c.getBoundingClientRect(),x=(e.clientX-r.left)/r.width-.5,y=(e.clientY-r.top)/r.height-.5;
  c.style.transform=`perspective(700px) rotateY(${x*10}deg) rotateX(${-y*10}deg) translateY(-4px)`; });
document.addEventListener("mouseout",e=>{ const c=e.target.closest(".card"); if(c&&!c.contains(e.relatedTarget)) c.style.transform=""; });
let st; $("search").addEventListener("input",e=>{ clearTimeout(st); st=setTimeout(()=>{ q=e.target.value.trim(); onlyList=false; loadGrid(true); },400); });
$("sort").addEventListener("change",e=>{ sort=e.target.value; loadGrid(true); });
$("more").addEventListener("click",()=>{ page++; loadGrid(false); });
$("surprise").addEventListener("click",()=>{ const a=[...seen.keys()]; if(a.length) openModal(a[Math.floor(Math.random()*a.length)]); });
$("myListBtn").addEventListener("click",e=>{ onlyList=!onlyList; e.currentTarget.classList.toggle("on",onlyList); loadGrid(true); $("grid").scrollIntoView({behavior:"smooth"}); });

$("count").textContent=liked.size; renderChips(); loadTrending(); loadGrid(true); loadRecs();
