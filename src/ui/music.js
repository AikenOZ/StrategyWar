// Один проигрыватель живёт между лобби и партиями. Пауза симуляции его не касается.
const key='pantheon.music';
let volume=30, enabled=true, track='', player;
try {
  const saved=JSON.parse(localStorage.getItem(key));
  if(Number.isInteger(saved?.volume)) volume=Math.max(0,Math.min(100,saved.volume));
  if(typeof saved?.enabled==='boolean') enabled=saved.enabled;
} catch {}

function play() {
  if(!player || !enabled || !volume) return;
  player.play().catch(err=>{
    if(err.name!=='NotAllowedError' && err.name!=='AbortError') console.warn('Музыка недоступна',err);
  });
}
function resume() {
  if(player?.paused) play();
}
export function musicTrack(name) {
  if(typeof Audio==='undefined' || track===name) return;
  if(!player) {
    player=new Audio();
    player.loop=true;
    player.preload='metadata';
    for(const event of ['pointerup','keydown']) document.addEventListener(event,resume,true);
  }
  track=name;
  player.src=new URL('../../assets/'+name+'.mp3',import.meta.url).href;
  player.volume=volume/100;
  play();
}
export function musicControls() {
  return '<div class="range music"><button type="button" class="btn sm" data-music aria-pressed="'+enabled+'">'+
    (enabled?'Музыка включена':'Музыка выключена')+'</button>'+
    '<input aria-label="Громкость музыки" type="range" min="0" max="100" step="1" value="'+volume+'">'+
    '<output>'+volume+'%</output></div>';
}
export function bindMusic(root) {
  function update(box) {
    const btn=box.querySelector('[data-music]');
    btn.setAttribute('aria-pressed',String(enabled));
    btn.textContent=enabled?'Музыка включена':'Музыка выключена';
    box.querySelector('output').textContent=volume+'%';
    box.querySelector('input').value=volume;
    try { localStorage.setItem(key,JSON.stringify({volume,enabled})); } catch {}
    if(!player) return;
    player.volume=volume/100;
    if(!enabled || !volume) player.pause();
    else resume();
  }
  root.addEventListener('click',e=>{
    if(!e.target.matches('[data-music]')) return;
    enabled=!enabled;
    if(enabled && !volume) volume=30;
    update(e.target.closest('.music'));
  });
  root.addEventListener('input',e=>{
    if(!e.target.matches('.music input')) return;
    volume=e.target.valueAsNumber;
    enabled=volume>0;
    update(e.target.closest('.music'));
  });
}
