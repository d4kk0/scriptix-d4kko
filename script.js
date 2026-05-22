let currentUser = null;
let editingId = null;
let detailId = null;
let deferredInstall = null;

function getData(){ return JSON.parse(localStorage.getItem('dx_data')||'{"projects":[],"notes":[],"activity":[]}') }
function saveData(d){ localStorage.setItem('dx_data', JSON.stringify(d)) }
function uid(){ return Date.now().toString(36)+Math.random().toString(36).slice(2,6) }

function timeAgo(ts){
  const s = Math.floor((Date.now()-ts)/1000);
  if(s<60) return 'just now';
  if(s<3600) return Math.floor(s/60)+'m ago';
  if(s<86400) return Math.floor(s/3600)+'h ago';
  return Math.floor(s/86400)+'d ago';
}

function addActivity(text){
  const d = getData();
  d.activity.unshift({text, ts: Date.now(), user: currentUser});
  if(d.activity.length > 30) d.activity = d.activity.slice(0,30);
  saveData(d);
}

// AUTH
function login(user){
  currentUser = user;
  localStorage.setItem('dx_user', user);
  document.getElementById('lock-screen').style.display = 'none';
  document.getElementById('app').style.display = 'flex';
  const isD4 = user === 'd4kko';
  document.getElementById('user-pill').className = 'user-pill ' + (isD4?'d4':'sx');
  document.getElementById('user-name-display').textContent = user;
  document.getElementById('dash-greeting-name').textContent = user;
  document.getElementById('add-project-btn').className = 'tb-btn accent-' + (isD4?'d4':'sx');
  document.getElementById('modal-save-btn').className = 'modal-btn save ' + (isD4?'d4':'sx');
  document.getElementById('f-progress').style.accentColor = isD4?'var(--d4)':'var(--sx)';
  renderAll();
  showPage('dashboard');
  checkInstall();
}

function logout(){
  currentUser = null;
  localStorage.removeItem('dx_user');
  document.getElementById('lock-screen').style.display = 'flex';
  document.getElementById('app').style.display = 'none';
  closeDetail();
}

window.addEventListener('DOMContentLoaded', ()=>{
  const saved = localStorage.getItem('dx_user');
  if(saved) login(saved);
  window.addEventListener('beforeinstallprompt', e=>{ e.preventDefault(); deferredInstall=e; checkInstall(); });
});

function checkInstall(){
  if(deferredInstall && !window.matchMedia('(display-mode: standalone)').matches)
    document.getElementById('install-banner').classList.add('show');
}
async function installApp(){
  if(!deferredInstall) return;
  deferredInstall.prompt();
  const {outcome} = await deferredInstall.userChoice;
  if(outcome==='accepted') document.getElementById('install-banner').classList.remove('show');
}

// NAV
function showPage(page){
  document.querySelectorAll('.page-view').forEach(p=>p.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(n=>n.classList.remove('active','d4-nav','sx-nav'));
  document.getElementById('page-'+page).classList.add('active');
  const nav = document.getElementById('nav-'+page);
  if(nav){ nav.classList.add('active'); if(page==='d4kko') nav.classList.add('d4-nav'); if(page==='scriptix') nav.classList.add('sx-nav'); }
  const titles = {dashboard:'dashboard',d4kko:"d4kko's projects",scriptix:"scriptix's projects",collab:'collab projects',notes:'shared notes',vault:'dev vault'};
  document.getElementById('topbar-page-title').textContent = titles[page]||page;
  if(page==='dashboard') renderDashboard();
  else if(page==='d4kko'||page==='scriptix'||page==='collab') renderGrid(page);
  else if(page==='arcade') { /* no initial render needed */ }
  else if(page==='notes') renderNotes();
  else if(page==='vault') renderVault();
}

// RENDER
function renderAll(){ updateCounts(); renderDashboard(); }

function updateCounts(){
  const d = getData();
  ['d4kko','scriptix','collab'].forEach(o=>{ document.getElementById('count-'+o).textContent = d.projects.filter(p=>p.owner===o).length; });
}

function statusLabel(s){ return {active:'in progress',planning:'planning',paused:'paused',done:'done'}[s]||s }
function statusClass(s){ return {active:'status-active',planning:'status-planning',paused:'status-paused',done:'status-done'}[s]||'' }
function ownerColor(o){ return o==='scriptix'?'var(--sx)':'var(--d4)' }

function checklistSummaryHTML(p){
  const items = p.checklist||[];
  if(!items.length) return '';
  const done = items.filter(i=>i.done).length;
  const pct = Math.round((done/items.length)*100);
  return `<div class="proj-checklist-preview">
    <div class="checklist-preview-bar"><div class="checklist-preview-fill" style="width:${pct}%"></div></div>
    <div class="checklist-preview-lbl">${done}/${items.length} tasks done</div>
  </div>`;
}

function projectCardHTML(p){
  const cc = p.owner==='scriptix'?'sx-card':'d4-card';
  const tags = (p.tags||[]).map(t=>`<span class="proj-tag">${t}</span>`).join('');
  const noteCount = (p.projNotes||[]).length;
  return `<div class="proj-card ${cc}" id="pcard-${p.id}">
    <div class="proj-card-accent"></div>
    <div class="proj-card-body">
      <div class="proj-card-top">
        <div class="proj-card-name" onclick="openDetail('${p.id}')">${p.name}</div>
        <span class="proj-status-badge ${statusClass(p.status)}">${statusLabel(p.status)}</span>
      </div>
      <div class="proj-desc">${p.desc||'no description yet.'}</div>
      <div class="proj-progress-row"><span class="proj-progress-lbl">progress</span><span class="proj-progress-pct">${p.progress||0}%</span></div>
      <div class="proj-bar"><div class="proj-bar-fill" style="width:${p.progress||0}%"></div></div>
      ${checklistSummaryHTML(p)}
      ${tags?`<div class="proj-tags">${tags}</div>`:''}
      ${noteCount?`<div style="font-family:'DM Mono',monospace;font-size:0.58rem;color:var(--t3);margin-bottom:0.75rem">💬 ${noteCount} note${noteCount!==1?'s':''}</div>`:''}
    </div>
    <div class="proj-card-footer">
      <button class="proj-action open-btn" onclick="openDetail('${p.id}')">open</button>
      <button class="proj-action" onclick="openEditModal('${p.id}')">edit</button>
      <button class="proj-action del" onclick="deleteProject('${p.id}')">delete</button>
    </div>
  </div>`;
}

function renderGrid(owner){
  const d = getData();
  const projects = d.projects.filter(p=>p.owner===owner);
  const gridId = {d4kko:'grid-d4kko',scriptix:'grid-scriptix',collab:'grid-collab'}[owner];
  const grid = document.getElementById(gridId);
  let html = projects.length===0
    ? `<div class="empty-state"><span class="empty-icon">🛠</span><div class="empty-text">no projects here yet.<br>hit add project to start.</div></div>`
    : projects.map(projectCardHTML).join('');
  html += `<div class="add-card" onclick="openAddModalFor('${owner}')"><div class="add-card-icon">+</div><div class="add-card-text">add project</div></div>`;
  grid.innerHTML = html;
}

function renderDashboard(){
  const d = getData();
  updateCounts();
  document.getElementById('stat-total').textContent = d.projects.length;
  document.getElementById('stat-active').textContent = d.projects.filter(p=>p.status==='active').length;
  document.getElementById('stat-done').textContent = d.projects.filter(p=>p.status==='done').length;
  document.getElementById('stat-collab').textContent = d.projects.filter(p=>p.owner==='collab').length;
  const active = d.projects.filter(p=>p.status==='active').length;
  document.getElementById('dash-subtitle').textContent = d.projects.length===0 ? 'no projects yet. add your first one!' : `you have ${active} project${active!==1?'s':''} in progress right now.`;

  function dashList(owner, elId, color){
    const projs = d.projects.filter(p=>p.owner===owner);
    const el = document.getElementById(elId);
    if(!projs.length){ el.innerHTML=`<div style="padding:0.75rem;text-align:center;color:var(--t3);font-size:0.78rem">nothing here yet</div>`; return; }
    el.innerHTML = projs.map(p=>`<div class="dash-proj-row" style="cursor:pointer" onclick="openDetail('${p.id}')">
      <div class="dash-proj-name">${p.name}</div>
      <div class="dash-proj-bar"><div class="dash-proj-bar-fill" style="width:${p.progress||0}%;background:${color}"></div></div>
      <div class="dash-proj-pct" style="color:${color}">${p.progress||0}%</div>
    </div>`).join('');
  }
  dashList('d4kko','dash-d4kko-list','var(--d4)');
  dashList('scriptix','dash-sx-list','var(--sx)');

  const actEl = document.getElementById('dash-activity');
  actEl.innerHTML = d.activity.length===0
    ? `<div style="padding:0.75rem;text-align:center;color:var(--t3);font-size:0.78rem">nothing yet</div>`
    : d.activity.slice(0,8).map(a=>`<div class="activity-item">
        <div class="activity-dot" style="background:${a.user==='d4kko'?'var(--d4)':'var(--sx)'}"></div>
        <div class="activity-text">${a.text}</div>
        <div class="activity-time">${timeAgo(a.ts)}</div>
      </div>`).join('');
}

function renderNotes(){
  const d = getData();
  const el = document.getElementById('notes-list');
  el.innerHTML = d.notes.length===0
    ? `<div class="empty-state"><span class="empty-icon">📝</span><div class="empty-text">no notes yet. write something for each other.</div></div>`
    : d.notes.map(n=>`<div class="note-item">
        <div class="note-header">
          <span class="note-who ${n.user==='d4kko'?'d4':'sx'}">${n.user}</span>
          <div style="display:flex;align-items:center;gap:0.5rem">
            <span class="note-date">${timeAgo(n.ts)}</span>
            <button class="note-del" onclick="deleteNote('${n.id}')">✕</button>
          </div>
        </div>
        <div class="note-text">${n.text}</div>
      </div>`).join('');
}

// MODAL
function openAddModal(){
  editingId = null;
  document.getElementById('modal-title').textContent = 'add project';
  document.getElementById('modal-sub').textContent = 'fill in the details and hit save.';
  document.getElementById('f-name').value='';
  document.getElementById('f-desc').value='';
  
  // Reset and show initial checklists/notes fields for NEW projects
  document.getElementById('f-check').value='';
  document.getElementById('f-note').value='';
  document.getElementById('form-row-check').style.display='block';
  document.getElementById('form-row-note').style.display='block';

  document.getElementById('f-owner').value = currentUser==='d4kko'?'d4kko':'scriptix';
  document.getElementById('f-status').value='active';
  document.getElementById('f-progress').value=0;
  document.getElementById('f-progress-val').textContent='0%';
  document.getElementById('f-tags').value='';
  document.getElementById('modal').classList.add('open');
}
function openAddModalFor(owner){ openAddModal(); document.getElementById('f-owner').value=owner; }

function openEditModal(id){
  const p = getData().projects.find(x=>x.id===id);
  if(!p) return;
  editingId = id;
  document.getElementById('modal-title').textContent = 'edit project';
  document.getElementById('modal-sub').textContent = 'update whatever needs changing.';
  document.getElementById('f-name').value = p.name;
  document.getElementById('f-desc').value = p.desc||'';
  
  // Hide initial checklist/notes fields when EDITING (they are managed in the slide-out panel instead)
  document.getElementById('form-row-check').style.display='none';
  document.getElementById('form-row-note').style.display='none';

  document.getElementById('f-owner').value = p.owner;
  document.getElementById('f-status').value = p.status;
  document.getElementById('f-progress').value = p.progress||0;
  document.getElementById('f-progress-val').textContent = (p.progress||0)+'%';
  document.getElementById('f-tags').value = (p.tags||[]).join(', ');
  document.getElementById('modal').classList.add('open');
}
function closeModal(){ document.getElementById('modal').classList.remove('open'); editingId=null; }
document.getElementById('modal').addEventListener('click', function(e){ if(e.target===this) closeModal(); });

function saveProject(){
  const name = document.getElementById('f-name').value.trim();
  if(!name){ document.getElementById('f-name').focus(); return; }
  const d = getData();
  const existing = editingId ? d.projects.find(p=>p.id===editingId) : null;
  
  let startingChecklist = [];
  let startingNote = '';
  if(!editingId){
    startingChecklist = document.getElementById('f-check').value
      .split(',').map(t => t.trim()).filter(Boolean)
      .map(text => ({ id: uid(), text, done: false }));
    startingNote = document.getElementById('f-note').value.trim();
  }

  const proj = {
    id: editingId || uid(),
    name,
    desc: document.getElementById('f-desc').value.trim(),
    owner: document.getElementById('f-owner').value,
    status: document.getElementById('f-status').value,
    progress: parseInt(document.getElementById('f-progress').value)||0,
    tags: document.getElementById('f-tags').value.split(',').map(t=>t.trim()).filter(Boolean),
    checklist: existing ? (existing.checklist||[]) : startingChecklist,
    projNotes: existing ? (existing.projNotes||[]) : (startingNote ? [{id: uid(), text: startingNote, user: currentUser, ts: Date.now()}] : []),
    updatedAt: Date.now()
  };
  
  if(editingId){
    d.projects[d.projects.findIndex(p=>p.id===editingId)] = proj;
    addActivity(`${currentUser} updated "${name}"`);
  } else {
    proj.createdAt = Date.now();
    d.projects.unshift(proj);
    addActivity(`${currentUser} added "${name}"`);
  }
  saveData(d);
  closeModal();
  renderAll();
  showPage(proj.owner);
}

function deleteProject(id){
  const d = getData();
  const p = d.projects.find(x=>x.id===id);
  if(!p||!confirm(`delete "${p.name}"? this cannot be undone.`)) return;
  const owner = p.owner;
  d.projects = d.projects.filter(x=>x.id!==id);
  addActivity(`${currentUser} deleted "${p.name}"`);
  saveData(d);
  closeDetail();
  renderAll();
  showPage(owner);
}

// DETAIL PANEL
function openDetail(id){
  detailId = id;
  renderDetail();
  document.getElementById('detail-overlay').classList.add('open');
  document.getElementById('detail-panel').classList.add('open');
}

function closeDetail(){
  document.getElementById('detail-overlay').classList.remove('open');
  document.getElementById('detail-panel').classList.remove('open');
  detailId = null;
}

function renderDetail(){
  if(!detailId) return;
  const d = getData();
  const p = d.projects.find(x=>x.id===detailId);
  if(!p){ closeDetail(); return; }

  const isD4 = p.owner!=='scriptix';
  const color = isD4 ? 'var(--d4)' : 'var(--sx)';

  document.getElementById('dp-title').textContent = p.name;
  document.getElementById('dp-meta').innerHTML = `
    <span class="proj-status-badge ${statusClass(p.status)}">${statusLabel(p.status)}</span>
    <span style="font-family:'DM Mono',monospace;font-size:0.62rem;color:var(--t3)">${p.owner}</span>
    ${(p.tags||[]).map(t=>`<span class="proj-tag">${t}</span>`).join('')}
  `;

  // progress
  const range = document.getElementById('dp-progress-range');
  range.value = p.progress||0;
  range.style.accentColor = color;
  document.getElementById('dp-progress-val').textContent = (p.progress||0)+'%';
  document.getElementById('dp-progress-val').style.color = color;
  document.getElementById('dp-progress-bar').style.width = (p.progress||0)+'%';
  document.getElementById('dp-progress-bar').style.background = color;

  // checklist
  const items = p.checklist||[];
  const done = items.filter(i=>i.done).length;
  document.getElementById('dp-checklist-summary').textContent = items.length
    ? `${done} of ${items.length} done`
    : 'no tasks yet';
  document.getElementById('dp-checklist').innerHTML = items.length===0
    ? `<div style="font-size:0.78rem;color:var(--t3);padding:0.5rem 0">add your first task below</div>`
    : items.map(item=>`<div class="check-item ${item.done?'done-item':''}" onclick="toggleCheck('${item.id}')">
        <div class="check-box">${item.done?'✓':''}</div>
        <div class="check-text">${item.text}</div>
        <button class="check-del" onclick="event.stopPropagation();deleteCheck('${item.id}')">✕</button>
      </div>`).join('');

  const notes = p.projNotes||[];
  document.getElementById('dp-notes').innerHTML = notes.length===0
    ? `<div style="font-size:0.78rem;color:var(--t3);padding:0.5rem 0">no notes yet. add one below.</div>`
    : notes.map(n=>`<div class="proj-note-item">
        <div class="proj-note-meta">
          <span class="proj-note-who ${n.user==='d4kko'?'d4':'sx'}">${n.user}</span>
          <div style="display:flex;align-items:center;gap:0.5rem">
            <span class="proj-note-time">${timeAgo(n.ts)}</span>
            <button class="proj-note-del" onclick="deleteProjNote('${n.id}')">✕</button>
          </div>
        </div>
        <div class="proj-note-text">${n.text}</div>
      </div>`).join('');
}

function updateDetailProgress(val){
  if(!detailId) return;
  document.getElementById('dp-progress-val').textContent = val+'%';
  document.getElementById('dp-progress-bar').style.width = val+'%';
  const d = getData();
  const p = d.projects.find(x=>x.id===detailId);
  if(!p) return;
  p.progress = parseInt(val);
  p.updatedAt = Date.now();
  saveData(d);
  addActivity(`${currentUser} updated progress on "${p.name}" to ${val}%`);
  renderAll();
  const card = document.getElementById('pcard-'+detailId);
  if(card){
    const fill = card.querySelector('.proj-bar-fill');
    const pct = card.querySelector('.proj-progress-pct');
    if(fill) fill.style.width = val+'%';
    if(pct) pct.textContent = val+'%';
  }
}

function addCheckItem(){
  const input = document.getElementById('new-check-input');
  const text = input.value.trim();
  if(!text||!detailId) return;
  const d = getData();
  const p = d.projects.find(x=>x.id===detailId);
  if(!p) return;
  if(!p.checklist) p.checklist = [];
  p.checklist.push({id:uid(), text, done:false, createdAt:Date.now()});
  p.updatedAt = Date.now();
  saveData(d);
  input.value = '';
  addActivity(`${currentUser} added a task to "${p.name}"`);
  renderDetail();
  renderAll();
}

function toggleCheck(checkId){
  if(!detailId) return;
  const d = getData();
  const p = d.projects.find(x=>x.id===detailId);
  if(!p) return;
  const item = (p.checklist||[]).find(i=>i.id===checkId);
  if(!item) return;
  item.done = !item.done;
  p.updatedAt = Date.now();
  saveData(d);
  renderDetail();
  renderAll();
}

function deleteCheck(checkId){
  if(!detailId) return;
  const d = getData();
  const p = d.projects.find(x=>x.id===detailId);
  if(!p) return;
  p.checklist = (p.checklist||[]).filter(i=>i.id!==checkId);
  saveData(d);
  renderDetail();
  renderAll();
}

function addProjNote(){
  const textarea = document.getElementById('new-proj-note');
  const text = textarea.value.trim();
  if(!text||!detailId) return;
  const d = getData();
  const p = d.projects.find(x=>x.id===detailId);
  if(!p) return;
  if(!p.projNotes) p.projNotes = [];
  p.projNotes.unshift({id:uid(), text, user:currentUser, ts:Date.now()});
  p.updatedAt = Date.now();
  saveData(d);
  textarea.value = '';
  addActivity(`${currentUser} added a note to "${p.name}"`);
  renderDetail();
  renderAll();
}

function deleteProjNote(noteId){
  if(!detailId) return;
  const d = getData();
  const p = d.projects.find(x=>x.id===detailId);
  if(!p) return;
  p.projNotes = (p.projNotes||[]).filter(n=>n.id!==noteId);
  saveData(d);
  renderDetail();
}

function openEditFromDetail(){
  if(!detailId) return;
  closeDetail();
  openEditModal(detailId);
}

function deleteFromDetail(){
  if(!detailId) return;
  deleteProject(detailId);
}

// SHARED NOTES
function postNote(){
  const text = document.getElementById('new-note-text').value.trim();
  if(!text) return;
  const d = getData();
  d.notes.unshift({id:uid(), text, user:currentUser, ts:Date.now()});
  saveData(d);
  document.getElementById('new-note-text').value='';
  addActivity(`${currentUser} posted a shared note`);
  renderNotes();
  renderDashboard();
}

function deleteNote(id){
  const d = getData();
  d.notes = d.notes.filter(n=>n.id!==id);
  saveData(d);
  renderNotes();
}

// ==========================================
// DEV VAULT LOGIC
// ==========================================
function renderVault(){
  const d = getData();
  const grid = document.getElementById('vault-grid');
  const vaultLinks = d.vault||[];
  
  grid.innerHTML = vaultLinks.length===0
    ? `<div class="empty-state" style="grid-column:1/-1"><span class="empty-icon">🗃️</span><div class="empty-text">Vault is empty. Save your first tutorial or doc!</div></div>`
    : vaultLinks.map(v=>`
        <div class="vault-card">
          <div style="display:flex;justify-content:space-between;align-items:flex-start">
            <div class="vault-title">${v.title}</div>
            <button class="proj-note-del" onclick="deleteVaultLink('${v.id}')">✕</button>
          </div>
          <a href="${v.url}" target="_blank" class="vault-link">${v.url}</a>
          <div style="font-family:'DM Mono',monospace;font-size:0.6rem;color:var(--t3)">Saved by ${v.user} • ${timeAgo(v.ts)}</div>
        </div>
      `).join('');
}

function saveVaultLink(){
  const title = document.getElementById('vault-title').value.trim();
  let url = document.getElementById('vault-url').value.trim();
  
  if(!title||!url) return alert('Please enter both a title and a link!');
  
  if(!url.startsWith('http://')&&!url.startsWith('https://')){
    url = 'https://'+url;
  }

  const d = getData();
  if(!d.vault) d.vault = [];
  
  d.vault.unshift({id:uid(), title, url, user:currentUser, ts:Date.now()});
  saveData(d);
  
  document.getElementById('vault-title').value = '';
  document.getElementById('vault-url').value = '';
  addActivity(`${currentUser} added "${title}" to the Dev Vault`);
  
  renderVault();
}

function deleteVaultLink(id){
  const d = getData();
  if(!d.vault) return;
  d.vault = d.vault.filter(v=>v.id!==id);
  saveData(d);
  renderVault();
}

// ==========================================
// ARCADE: BUG SMASHER LOGIC
// ==========================================
let bugInterval;
let gameTimer;
let arcadeScore = 0;
let gameActive = false;

function startBugSmasher() {
  if (gameActive) return;
  gameActive = true;
  arcadeScore = 0;
  document.getElementById('arcade-score').innerText = arcadeScore;
  
  const board = document.getElementById('arcade-board');
  board.innerHTML = ''; // Clear board

  let timeLeft = 15; // 15-second game duration
  
  const timerDisplay = document.createElement('div');
  timerDisplay.className = 'arcade-timer';
  timerDisplay.innerText = `Time Left: ${timeLeft}s`;
  board.appendChild(timerDisplay);

  const bug = document.createElement('div');
  bug.className = 'arcade-bug';
  bug.innerText = '🐛';
  board.appendChild(bug);

  function moveBug() {
    const maxX = board.clientWidth - 50; 
    const maxY = board.clientHeight - 50;
    bug.style.left = Math.floor(Math.random() * maxX) + 'px';
    bug.style.top = Math.floor(Math.random() * maxY) + 'px';
  }

  bug.onmousedown = function() {
    arcadeScore++;
    document.getElementById('arcade-score').innerText = arcadeScore;
    moveBug();
  };

  moveBug();
  bugInterval = setInterval(moveBug, 800);

  gameTimer = setInterval(() => {
    timeLeft--;
    timerDisplay.innerText = `Time Left: ${timeLeft}s`;
    
    if (timeLeft <= 0) {
      clearInterval(bugInterval);
      clearInterval(gameTimer);
      gameActive = false;
      
      board.innerHTML = `
        <div style="display:flex; height:100%; align-items:center; justify-content:center; flex-direction:column;">
          <h2 style="color:var(--green); font-size: 2rem; margin-bottom: 0.5rem;">Time's Up!</h2>
          <p style="color:var(--t1); font-size: 1.2rem;">You smashed ${arcadeScore} bugs.</p>
        </div>
      `;
      
      if (arcadeScore > 0) {
        let earnedXP = arcadeScore * 2;
        awardXP(earnedXP);
        addActivity(`🎮 ${currentUser} smashed ${arcadeScore} bugs and earned ${earnedXP} XP!`);
      }
    }
  }, 1000);
}

// ==========================================
// DEEP WORK FOCUS TIMER LOGIC
// ==========================================
let timerInterval = null;
let timeLeft = 25 * 60; // 25 minutes in seconds
let isTimerRunning = false;

function toggleTimer() {
  const btn = document.getElementById('timer-toggle');
  if (isTimerRunning) {
    clearInterval(timerInterval);
    isTimerRunning = false;
    btn.innerText = '▶';
  } else {
    isTimerRunning = true;
    btn.innerText = '⏸';
    timerInterval = setInterval(() => {
      timeLeft--;
      if (timeLeft <= 0) {
        clearInterval(timerInterval);
        isTimerRunning = false;
        btn.innerText = '▶';
        timeLeft = 25 * 60;
        alert("Deep work session complete! Take a 5-minute break.");
        addActivity(`${currentUser} locked in and completed a 25-minute focus session! 🧠🔥`);
        renderDashboard();
      }
      updateTimerDisplay();
    }, 1000);
  }
}

function updateTimerDisplay() {
  const m = Math.floor(timeLeft / 60).toString().padStart(2, '0');
  const s = (timeLeft % 60).toString().padStart(2, '0');
  document.getElementById('timer-display').innerText = `${m}:${s}`;
}

// ==========================================
// OMNI-SEARCH (CTRL + K) LOGIC
// ==========================================
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    openOmni();
  }
  if (e.key === 'Escape') {
    closeOmni();
  }
});

function openOmni() {
  document.getElementById('omni-overlay').classList.add('open');
  document.getElementById('omni-input').value = '';
  document.getElementById('omni-results').innerHTML = '';
  setTimeout(() => document.getElementById('omni-input').focus(), 50);
}

function closeOmni() {
  document.getElementById('omni-overlay').classList.remove('open');
}

function runOmniSearch() {
  const query = document.getElementById('omni-input').value.toLowerCase().trim();
  const resultsBox = document.getElementById('omni-results');
  if (!query) {
    resultsBox.innerHTML = '';
    return;
  }

  const d = getData();
  let results = [];

  if (d.projects) {
    d.projects.forEach(p => {
      if (p.name.toLowerCase().includes(query) || (p.desc && p.desc.toLowerCase().includes(query))) {
        results.push({ 
          type: `Project (${p.owner})`, 
          title: p.name, 
          action: () => { closeOmni(); showPage(p.owner); openDetail(p.id); } 
        });
      }
    });
  }

  if (d.notes) {
    d.notes.forEach(n => {
      if (n.text.toLowerCase().includes(query)) {
        results.push({ 
          type: `Note by ${n.user}`, 
          title: n.text.substring(0, 50) + '...', 
          action: () => { closeOmni(); showPage('notes'); } 
        });
      }
    });
  }

  if (results.length === 0) {
    resultsBox.innerHTML = `<div style="padding: 1.5rem; color: var(--t3); text-align: center; font-size: 0.85rem;">No results found for "${query}"</div>`;
    return;
  }

  resultsBox.innerHTML = results.slice(0, 10).map((r, i) => `
    <div class="omni-result-item" onclick="executeOmniAction(${i})">
      <div class="omni-item-title">${r.title}</div>
      <div class="omni-item-type">${r.type}</div>
    </div>
  `).join('');
  window.omniActions = results.map(r => r.action);
}

function executeOmniAction(index) {
  if (window.omniActions && window.omniActions[index]) {
    window.omniActions[index]();
  }
}
