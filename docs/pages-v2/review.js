// This page only changes its own DOM. The evidence is rendered at build time.
const $ = selector => document.querySelector(selector);
const all = selector => [...document.querySelectorAll(selector)];
const hashes = $(".dark").dataset;
const brief = hash => hash.slice(0,8) + "…" + hash.slice(-6);
function part(tag, attributes) {
  const el = document.createElementNS("http://www.w3.org/2000/svg",tag);
  for (const [key,value] of Object.entries(attributes)) el.setAttribute(key,value);
  return el;
}

// Orthographic version of the app's 8×8 block. One column per hex digit.
function block(svg, hash, gold) {
  const group = part("g",{});
  const path = (d,fill) => group.append(part("path",{d,fill}));
  path("M8 105l100 48 100-48v6l-100 48L8 111Z",gold?"#b76f00":"#79818c");
  path("M8 105l100-48 100 48-100 48Z",gold?"#ffe8a0":"#ecf1f6");
  for(let i=0;i<64;i++) {
    const col=i%8, row=Math.floor(i/8), x=108+12*(col-row), y=64+5.7*(col+row);
    const h=9+parseInt(hash[i],16)*3.1;
    const top=y-h;
    path(`M${x-11} ${top}l11 5.3v${h}l-11 -5.3Z`, gold?"#e59504":"#acb5c0");
    path(`M${x+11} ${top}l-11 5.3v${h}l11 -5.3Z`, gold?"#a96800":"#687481");
    path(`M${x} ${top-5.3}l11 5.3-11 5.3-11 -5.3Z`, gold?"#ffce3e":"#f5f8fb");
  }
  svg.replaceChildren(group);
}

// Flat hash print, following app/src/ui/Print.tsx.
function print(svg,hash) {
  svg.replaceChildren(...Array.from(hash,(digit,i)=>{
    const size = 8.8*(0.2 + parseInt(digit,16)/15*0.8);
    return part("rect",{x:i%8*10+5-size/2, y:Math.floor(i/8)*10+5-size/2,
      width:size,height:size,rx:1.2});
  }));
}

const steps=all(".steps a"), scenes=all(".scene");
function compare(fresh) {
  const code=fresh?hashes.replacement:hashes.original;
  all("[data-version]").forEach(button=>button.setAttribute("aria-pressed",String(fresh===(button.dataset.version==="new"))));
  $("#signed-hash").textContent=code;
  $("#signed-label").textContent=fresh?"Newly signed pool":"Originally signed pool";
  print($(".print"),code);
  $(".compare").classList.toggle("match",fresh);
  $("#decision").textContent=fresh
    ?"Match · A new signature accepted the upgraded pool. The wallet spent 100 IN and received 201 OUT."
    :"Mismatch · #4204. The old approval authorized different code. Neither token moved.";
}

function show(index) {
  const pool=index===0?hashes.original:hashes.replacement;
  scenes.forEach((scene,i)=>scene.hidden=i!==index);
  steps.forEach((step,i)=>i===index?step.setAttribute("aria-current","step"):step.removeAttribute("aria-current"));
  $("#phase").textContent=["Original versions","Pool changed","Pool mismatch","New code approved"][index];
  if ($("#pool").dataset.hash!==pool) {
    block($("#pool"),pool,true);
    $("#pool").dataset.hash=pool;
  }
  $("#pool-code").textContent=brief(pool);
  $(".dark").classList.toggle("refused",index===2);
  compare(index===3);
}

block($("#router"),hashes.router,false);
print(all(".print")[1],hashes.replacement);
const position=()=>scenes.findIndex(el=>"#"+el.id===location.hash);
show(Math.max(position(),0));
window.addEventListener("hashchange",()=>{if(position()>=0) show(position())});
function select(index, advance) {
  show(index);
  if (advance) scenes[index].querySelector("button").focus({preventScroll:true});
  if (matchMedia("(max-width: 760px)").matches || $(".desk").getBoundingClientRect().top<0)
    $(".desk").scrollIntoView({block:"start"});
}
steps.forEach((step,i)=>step.addEventListener("click",event=>{
  if (event.ctrlKey||event.metaKey||event.shiftKey||event.altKey) return;
  event.preventDefault();
  select(i,false);
}));
all("[data-next]").forEach(b=>b.addEventListener("click",()=>select(Number(b.dataset.next),true)));
all("[data-version]").forEach(b=>b.addEventListener("click",()=>compare(b.dataset.version==="new")));

function calculate() {
  const debit=$("#debit").valueAsNumber, credit=$("#credit").valueAsNumber;
  $("#spent").value=debit+" IN";
  $("#received").value=credit+" OUT";
  const misses=[];
  if(debit>100) misses.push("Spend exceeds 100 IN");
  if(credit<200) misses.push("Return below 200 OUT");
  $("#result").textContent=misses.join(" · ") || "Both limits met";
  $("#result").classList.toggle("miss",!!misses.length);
}
all("input").forEach(input=>input.addEventListener("input",calculate));
$("#reset").addEventListener("click",()=>{
  all("input").forEach(input=>input.value=input.defaultValue);
  calculate();
});
calculate();
document.documentElement.classList.add("interactive");
