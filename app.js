import { ALL_ROLES, NIGHT_ORDER } from './roles.js';
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];

const DEFAULT_COUNTS = {
  mafia_visible: 1,
  mafia_hidden: 1,
  police: 1,
  police_helper: 0,
  doctor: 0,
  mother_teresa: 0,
  lovers: 0,
  friends: 0,
  snitch: 0,
  paid_killer: 0,
  kamikaze: 0,
  madness: 0,
  sick: 0,
  mayor: 0,
  citizen: 0
};

const state = {
  players: [],
  roleCounts: { ...DEFAULT_COUNTS },
  assignments: [],        // [{playerId, roleId}]
  pairs: { lovers: [], friends: [] },
  revealIndex: 0,
  phase: 'night',
  timer: 60,
  timerId: null
};

function init(){
  // Players UI
  $('#addPlayer').onclick = addPlayerFromInput;
  $('#newPlayer').addEventListener('keyup', e => { if(e.key==='Enter') addPlayerFromInput(); });

  $('#toRoles').onclick = goToRoles;
  $('#backToPlayers').onclick = ()=> showSection('playersSetup');

  // Build role config UI dynamically
  renderRoleConfig();
  $('#assignRoles').onclick = assignRolesFlow;

  // Reveal
  $('#showRoleBtn').onclick = showRole;
  $('#hideRoleBtn').onclick = hideRole;
  $('#startGameBtn').onclick = showFirstNight;
  $('#infoRoleBtn').onclick = showCurrentRoleInfo;

  // First night
  $('#goToGameBtn').onclick = () => { showSection('phases'); setPhase('night', true); };

  // Phases
  $('#toNight').onclick = ()=> setPhase('night', true);
  $('#toDay').onclick = ()=> setPhase('day', true);
  $('#toVote').onclick = ()=> setPhase('vote', false);
  $('#timerStart').onclick = startTimer;
  $('#timerReset').onclick = ()=> resetTimer(60);

  // Info modal close
  $('#infoClose').onclick = closeInfo;
  $('#infoModal').addEventListener('click', (e)=>{ if(e.target.id==='infoModal') closeInfo(); });

  // PWA install
  setupPWAInstall();

  restoreFromLocal();
  updateSums();
}

// ---------- Players ----------
function addPlayerFromInput(){
  const input = $('#newPlayer');
  const name = (input.value||'').trim();
  if(!name) return;
  addPlayer(name);
  input.value = '';
}
function addPlayer(name){
  const id = cryptoRandomId();
  state.players.push({id, name});
  renderPlayers();
  persist();
}
function removePlayer(id){
  state.players = state.players.filter(p=>p.id!==id);
  renderPlayers();
  persist();
}
function renderPlayers(){
  const ul = $('#playersList');
  ul.innerHTML = '';
  state.players.forEach(p=>{
    const li = document.createElement('li');
    li.textContent = p.name;
    const del = document.createElement('button');
    del.textContent = '✕';
    del.title = 'Αφαίρεση';
    del.onclick = ()=> removePlayer(p.id);
    li.appendChild(del);
    ul.appendChild(li);
  });
  $('#sumPlayers').textContent = String(state.players.length);
}

function goToRoles(){
  if(state.players.length < 4){
    alert('Χρειάζονται τουλάχιστον 4 παίκτες.');
    return;
  }
  showSection('rolesSetup');
  updateSums();
}

// ---------- Roles config ----------
function renderRoleConfig(){
  const container = $('#roleConfig');
  container.innerHTML = '';

  const rolesForConfig = ALL_ROLES.filter(r=> r.id !== 'citizen'); // οι πολίτες συμπληρώνονται

  rolesForConfig.forEach(role=>{
    const box = document.createElement('div');
    box.className = 'role-box';
    box.innerHTML = `
      <h3>
        <span>${role.name}</span>
        <button class="info-btn" data-role="${role.id}">ⓘ</button>
      </h3>
      <div class="row">
        <label>Πλήθος:</label>
        <input type="number" id="count_${role.id}" min="0" value="${state.roleCounts[role.id]??0}">
      </div>
    `;
    container.appendChild(box);
  });

  // Listeners
  rolesForConfig.forEach(role=>{
    const input = document.querySelector(`#count_${role.id}`);
    input.addEventListener('input', ()=>{
      let v = Math.max(0, Number(input.value||0));
      state.roleCounts[role.id] = v;
      updateSums();
      persist();
    });
  });

  // Info buttons
  $$('#roleConfig .info-btn').forEach(btn=>{
    btn.addEventListener('click', ()=> openRoleInfo(btn.dataset.role));
  });

  $('#autoFillCitizens').addEventListener('change', updateSums);
}

function updateSums(){
  const n = state.players.length;
  const sumSpecial = Object.entries(state.roleCounts)
    .filter(([id])=> id!=='citizen')
    .reduce((acc, [,v])=> acc + (v||0), 0);

  let remain = Math.max(0, n - sumSpecial);
  if (!$('#autoFillCitizens').checked) remain = 0;
  state.roleCounts.citizen = remain;

  $('#sumPlayers').textContent = String(n);
  $('#sumRoles').textContent = String(sumSpecial + (state.roleCounts.citizen||0));
  $('#sumRemain').textContent = String(remain);
}

// ---------- Assignment / Validation ----------
function validatePairs(){
  const pairRoles = ['lovers','friends'];
  for (const rid of pairRoles){
    const count = state.roleCounts[rid]||0;
    if (count % 2 !== 0){
      const rname = ALL_ROLES.find(r=>r.id===rid)?.name || rid;
      alert(`Ο ρόλος «${rname}» πρέπει να είναι σε ζευγάρια. Δώσε ζυγό αριθμό (π.χ. 2, 4).`);
      return false;
    }
  }
  return true;
}

function assignRolesFlow(){
  if (!validatePairs()) return;

  const n = state.players.length;
  const totals = Object.values(state.roleCounts).reduce((a,b)=>a+(b||0),0);
  if (totals !== n){
    alert(`Οι ρόλοι (${totals}) δεν ταιριάζουν με τους παίκτες (${n}). Ενεργοποίησε την αυτόματη συμπλήρωση Πολιτών ή ρύθμισε τα νούμερα.`);
    return;
  }

  // Build pool
  const pool = [];
  Object.entries(state.roleCounts).forEach(([roleId, count])=>{
    for(let i=0;i<count;i++) pool.push(roleId);
  });

  // Shuffle & assign
  const shuffledRoles = shuffle(pool);
  const shuffledPlayers = shuffle([...state.players]);
  state.assignments = shuffledPlayers.map((p, idx)=>({ playerId: p.id, roleId: shuffledRoles[idx] }));

  // Build pairs (lovers/friends)
  state.pairs = { lovers: [], friends: [] };
  ['lovers','friends'].forEach(rid=>{
    const ids = state.assignments.filter(a=>a.roleId===rid).map(a=>a.playerId);
    for (let i=0;i<ids.length;i+=2){
      state.pairs[rid].push([ids[i], ids[i+1]]);
    }
  });

  state.revealIndex = 0;
  $('#revealTotal').textContent = String(n);
  showSection('reveal');
  renderReveal();
  persist();
}

function renderReveal(){
  const idx = state.revealIndex;
  const entry = state.assignments[idx];
  const player = state.players.find(p=>p.id===entry.playerId);
  const role = ALL_ROLES.find(r=>r.id===entry.roleId);

  $('#currentPlayerName').textContent = player.name;
  $('#revealIndex').textContent = String(idx+1);
  $('#roleCard').classList.add('hidden');
  $('#showRoleBtn').disabled = false;
  $('#startGameBtn').hidden = true;

  // preload data for info
  $('#infoRoleBtn').dataset.role = role.id;
}

function showRole(){
  const idx = state.revealIndex;
  const entry = state.assignments[idx];
  const role = ALL_ROLES.find(r=>r.id===entry.roleId);
  $('#roleImg').src = role.img;
  $('#roleImg').alt = role.name;
  $('#roleName').textContent = role.name;
  $('#roleDesc').textContent = role.desc;
  $('#roleCard').classList.remove('hidden');
  $('#showRoleBtn').disabled = true;
}

function hideRole(){
  $('#roleCard').classList.add('hidden');
  state.revealIndex++;
  if (state.revealIndex >= state.assignments.length){
    $('#startGameBtn').hidden = false;
  } else {
    renderReveal();
  }
  persist();
}

// ---------- First Night Guidance ----------
function showFirstNight(){
  // Build guidance list based on roles actually present
  const list = $('#firstNightList');
  list.innerHTML = '';

  const byRole = id => state.assignments.filter(a=>a.roleId===id).map(a=>a.playerId);
  const nameOf = pid => state.players.find(p=>p.id===pid)?.name || '—';

  const vis = byRole('mafia_visible');
  const hid = byRole('mafia_hidden');
  const pol = byRole('police');
  const aid = byRole('police_helper');
  const sn  = byRole('snitch');
  const kam = byRole('kamikaze');

  // Step 0: Everyone sleeps
  addStep('Όλοι κλείνουν τα μάτια.');

  // Step 1: Mafia recognize each other
  if (vis.length+hid.length >= 2){
    const names = [...vis, ...hid].map(nameOf).join(', ');
    addStep(`Οι δύο Δολοφόνοι ανοίγουν τα μάτια και αναγνωρίζονται μεταξύ τους: ${names}.`);
  }

  // Step 2: Police sees visible mafia
  if (pol.length && vis.length){
    addStep(`Ο Φανερός Δολοφόνος σηκώνει το χέρι. Ο Αστυνομικός ανοίγει τα μάτια και τον βλέπει: ${nameOf(vis[0])}.`);
  }

  // Step 3: Police helper sees police
  if (aid.length && pol.length){
    addStep(`Ο Βοηθός Αστυνομικού ανοίγει τα μάτια και βλέπει τον Αστυνομικό: ${nameOf(pol[0])}.`);
  }

  // Step 4: Snitch sees both killers (αν υπάρχουν)
  if (sn.length && (vis.length || hid.length)){
    const kn = [...vis, ...hid].map(nameOf).join(', ');
    addStep(`Ο Ρουφιάνος ανοίγει τα μάτια και βλέπει τους Δολοφόνους: ${kn}.`);
  }

  // Step 5: Kamikaze γνωρίζει τους δολοφόνους (αν υπάρχει)
  if (kam.length && (vis.length || hid.length)){
    const kn = [...vis, ...hid].map(nameOf).join(', ');
    addStep(`Ο Καμικάζι ανοίγει τα μάτια και βλέπει τους Δολοφόνους: ${kn}.`);
  }

  // Step 6: Lovers recognize per pair
  if (state.pairs.lovers.length){
    state.pairs.lovers.forEach(([a,b])=>{
      addStep(`Οι Ερωτευμένοι ανοίγουν λίγο τα μάτια για να αναγνωριστούν: ${nameOf(a)} ❤ ${nameOf(b)}.`);
    });
  }

  // Step 7: Friends recognize per pair
  if (state.pairs.friends.length){
    state.pairs.friends.forEach(([a,b])=>{
      addStep(`Οι Φίλοι ανοίγουν τα μάτια και αναγνωρίζονται: ${nameOf(a)} & ${nameOf(b)}.`);
    });
  }

  // Final: All sleep / end first night guidance
  addStep('Όλοι ξανακλείνουν τα μάτια. Η πρώτη νύχτα ολοκληρώθηκε.' );

  showSection('firstNight');
}

function addStep(text){
  const li = document.createElement('li');
  li.textContent = text;
  $('#firstNightList').appendChild(li);
}

// ---------- Phases ----------
function setPhase(p, playSound){
  state.phase = p;
  const map = {
    night: { title:'Νύχτα', tip:'Σειρά ρόλων: ' + NIGHT_ORDER.map(id=>ALL_ROLES.find(r=>r.id===id)?.name||id).join(' → '), sound:'assets/sounds/night.wav', t:60 },
    day:   { title:'Ημέρα', tip:'Συζήτηση & επιχειρήματα.', sound:'assets/sounds/day.wav', t:180 },
    vote:  { title:'Ψηφοφορία', tip:'Μετρήστε ψήφους και αποφασίστε.', sound:null, t:60 }
  };
  $('#phaseTitle').textContent = map[p].title;
  $('#phaseTip').textContent = map[p].tip;
  resetTimer(map[p].t);
  if (playSound && map[p].sound) new Audio(map[p].sound).play().catch(()=>{});
  persist();
}

// ---------- Info Modal ----------
function openRoleInfo(roleId){
  const role = ALL_ROLES.find(r=>r.id===roleId);
  if(!role) return;
  $('#infoTitle').textContent = role.name + infoTeamSuffix(role.team);
  $('#infoImg').src = role.img;
  $('#infoImg').alt = role.name;
  $('#infoText').textContent = role.desc;
  $('#infoModal').classList.remove('hidden');
}
function infoTeamSuffix(team){
  if(team==='mafia') return ' — Κακοί';
  if(team==='town') return ' — Καλοί';
  if(team==='neutral') return ' — Ουδέτερος';
  return '';
}
function closeInfo(){ $('#infoModal').classList.add('hidden'); }
function showCurrentRoleInfo(){
  const roleId = $('#infoRoleBtn').dataset.role;
  if(roleId) openRoleInfo(roleId);
}

// ---------- Timer ----------
function startTimer(){ if (state.timerId) return; state.timerId = setInterval(()=>{ state.timer--; if (state.timer <= 0){ clearInterval(state.timerId); state.timerId=null; } $('#timerDisplay').textContent = toMMSS(state.timer); }, 1000); }
function resetTimer(val=60){ if (state.timerId){ clearInterval(state.timerId); state.timerId=null; } state.timer = val; $('#timerDisplay').textContent = toMMSS(state.timer); }
const toMMSS = s => `${String(Math.floor(s/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`;

// ---------- Sections / Persist ----------
function showSection(id){ ['playersSetup','rolesSetup','reveal','firstNight','phases'].forEach(sec=>{ $(`#${sec}`).hidden = (sec!==id); }); }
function persist(){ localStorage.setItem('nip_state_v03', JSON.stringify({ players: state.players, roleCounts: state.roleCounts, assignments: state.assignments, pairs: state.pairs, revealIndex: state.revealIndex, phase: state.phase })); }
function restoreFromLocal(){ const raw = localStorage.getItem('nip_state_v03'); if (!raw) return; try{ const s = JSON.parse(raw); state.players = s.players || []; state.roleCounts = Object.assign({...DEFAULT_COUNTS}, s.roleCounts || {}); state.assignments = s.assignments || []; state.pairs = s.pairs || { lovers: [], friends: [] }; state.revealIndex = s.revealIndex || 0; state.phase = s.phase || 'night'; }catch{} renderPlayers(); renderRoleConfig(); updateSums(); }

// ---------- Utils ----------
function shuffle(arr){ return arr.map(x=>[Math.random(),x]).sort((a,b)=>a[0]-b[0]).map(x=>x[1]); }
function cryptoRandomId(){ return (crypto && crypto.randomUUID) ? crypto.randomUUID() : Math.random().toString(36).slice(2); }

// ---------- PWA ----------
let deferredPrompt=null; function setupPWAInstall(){ window.addEventListener('beforeinstallprompt', (e)=>{ e.preventDefault(); deferredPrompt=e; $('#installBtn').hidden=false; }); $('#installBtn').onclick= async ()=>{ $('#installBtn').hidden=true; if (!deferredPrompt) return; deferredPrompt.prompt(); await deferredPrompt.userChoice; deferredPrompt=null; }; }

if('serviceWorker' in navigator){ navigator.serviceWorker.register('service-worker.js').catch(()=>{}); }

window.addEventListener('DOMContentLoaded', init);
