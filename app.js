// ============================================================
//  TaskFlow — Smart Task Manager
//  Features: DOM manipulation, events, data structures,
//            validation, localStorage (fallback), IndexedDB,
//            fetch + REST API, async/await, search,
//            categories, inline edit, due-today banner
// ============================================================


// ─── 1. STATE ────────────────────────────────────────────────
let tasks         = [];
let currentFilter = 'all';
let currentSort   = 'newest';
let currentCat    = 'All';
let searchQuery   = '';
let editingId     = null;   // tracks which task is being edited


// ─── 2. INDEXEDDB SETUP ──────────────────────────────────────
// IndexedDB is a full in-browser database — much more powerful than localStorage.
// It is asynchronous and works with object stores (like tables).

const DB_NAME    = 'taskflow-db';
const DB_VERSION = 1;
const STORE_NAME = 'tasks';
let db = null;   // will hold the open database connection

// Open (or create) the database
function openDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    // Runs when the DB is created for the first time (or version changes)
    request.onupgradeneeded = function(event) {
      const database = event.target.result;
      // Create an object store — like a table with 'id' as the primary key
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };

    request.onsuccess = function(event) {
      db = event.target.result;
      resolve(db);
    };

    request.onerror = function(event) {
      console.error('IndexedDB error:', event.target.error);
      reject(event.target.error);
    };
  });
}

// Save the entire tasks array into IndexedDB
function saveToIndexedDB() {
  if (!db) return;
  // Open a read-write transaction on our object store
  const transaction = db.transaction(STORE_NAME, 'readwrite');
  const store       = transaction.objectStore(STORE_NAME);

  // Clear existing records then re-add all tasks
  store.clear();
  tasks.forEach(task => store.put(task));

  // Also keep localStorage as a quick fallback
  localStorage.setItem('taskflow-tasks', JSON.stringify(tasks));
}

// Load all tasks from IndexedDB
function loadFromIndexedDB() {
  return new Promise((resolve, reject) => {
    if (!db) { resolve([]); return; }
    const transaction = db.transaction(STORE_NAME, 'readonly');
    const store       = transaction.objectStore(STORE_NAME);
    const request     = store.getAll();   // get every record

    request.onsuccess = () => resolve(request.result || []);
    request.onerror   = () => {
      // Fallback to localStorage if IndexedDB fails
      const stored = localStorage.getItem('taskflow-tasks');
      resolve(stored ? JSON.parse(stored) : []);
    };
  });
}


// ─── 3. FETCH + REST API + ASYNC/AWAIT ───────────────────────
// Fetch a motivational quote from a public REST API

async function loadQuote() {
  const quoteEl = document.getElementById('quote-text');
  try {
    const response = await fetch('https://api.quotable.io/random?tags=inspirational');
    if (!response.ok) throw new Error('Network response was not ok');
    const data = await response.json();
    quoteEl.textContent = `"${data.content}" — ${data.author}`;
  } catch (error) {
    quoteEl.textContent = '"The secret of getting ahead is getting started." — Mark Twain';
    console.warn('Quote API unavailable:', error.message);
  }
}


// ─── 4. DUE-TODAY BANNER ─────────────────────────────────────
// On load, check if any tasks are due today or overdue — show a banner

function checkDueTasks() {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const urgent = tasks.filter(t => {
    if (!t.date || t.done) return false;
    const due = new Date(t.date);
    return due <= today;
  });

  const banner   = document.getElementById('due-banner');
  const bannerTx = document.getElementById('due-banner-text');

  if (urgent.length === 0) {
    banner.classList.remove('visible');
    return;
  }

  const overdue = urgent.filter(t => new Date(t.date) < today).length;
  const dueNow  = urgent.length - overdue;

  let msg = '⚠️ Attention: ';
  if (overdue > 0) msg += `${overdue} overdue task${overdue > 1 ? 's' : ''}`;
  if (overdue > 0 && dueNow > 0) msg += ' and ';
  if (dueNow  > 0) msg += `${dueNow} task${dueNow > 1 ? 's' : ''} due today`;
  msg += '. Take action now!';

  bannerTx.textContent = msg;
  banner.classList.add('visible');
}


// ─── 5. DATA VALIDATION ──────────────────────────────────────
function validateInputs(title, date) {
  const errorEl = document.getElementById('error-msg');

  if (title.trim() === '') {
    errorEl.textContent = '⚠ Please enter a task title.';
    return false;
  }
  if (title.trim().length < 3) {
    errorEl.textContent = '⚠ Task title must be at least 3 characters.';
    return false;
  }
  if (date) {
    const today    = new Date();
    today.setHours(0, 0, 0, 0);
    const selected = new Date(date);
    if (selected < today) {
      errorEl.textContent = '⚠ Due date cannot be in the past.';
      return false;
    }
  }
  errorEl.textContent = '';
  return true;
}


// ─── 6. ADD TASK ─────────────────────────────────────────────
function addTask() {
  const titleEl    = document.getElementById('task-input');
  const dateEl     = document.getElementById('task-date');
  const priorityEl = document.getElementById('task-priority');
  const categoryEl = document.getElementById('task-category');

  const title    = titleEl.value;
  const date     = dateEl.value;
  const priority = priorityEl.value;
  const category = categoryEl.value;

  if (!validateInputs(title, date)) return;

  const newTask = {
    id:        Date.now(),
    title:     title.trim(),
    date:      date,
    priority:  priority,
    category:  category,
    done:      false,
    createdAt: new Date().toISOString()
  };

  tasks.unshift(newTask);
  saveToIndexedDB();

  // Reset form
  titleEl.value        = '';
  dateEl.value         = '';
  priorityEl.value     = 'medium';
  categoryEl.value     = 'General';

  renderTasks();
  updateStats();
  checkDueTasks();
}


// ─── 7. TOGGLE DONE ──────────────────────────────────────────
function toggleDone(id) {
  const task = tasks.find(t => t.id === id);
  if (task) {
    task.done = !task.done;
    saveToIndexedDB();
    renderTasks();
    updateStats();
    checkDueTasks();
  }
}


// ─── 8. DELETE TASK ──────────────────────────────────────────
function deleteTask(id) {
  tasks = tasks.filter(t => t.id !== id);
  saveToIndexedDB();
  renderTasks();
  updateStats();
  checkDueTasks();
}


// ─── 9. INLINE EDIT ──────────────────────────────────────────
// Enter edit mode: replace the title text with an input field

function startEdit(id) {
  editingId = id;
  renderTasks();   // re-render will show the input field for this task
  // Focus the input after render
  const input = document.getElementById(`edit-input-${id}`);
  if (input) { input.focus(); input.select(); }
}

// Save the edited title
function saveEdit(id) {
  const input = document.getElementById(`edit-input-${id}`);
  if (!input) return;

  const newTitle = input.value.trim();
  if (newTitle.length < 3) {
    input.style.borderColor = 'var(--danger)';
    return;
  }

  const task = tasks.find(t => t.id === id);
  if (task) {
    task.title = newTitle;
    saveToIndexedDB();
  }

  editingId = null;
  renderTasks();
  updateStats();
}

// Cancel edit without saving
function cancelEdit() {
  editingId = null;
  renderTasks();
}


// ─── 10. SEARCH ──────────────────────────────────────────────
// Filter tasks in real time as the user types in the search bar

function handleSearch(event) {
  searchQuery = event.target.value.toLowerCase();
  renderTasks();
}


// ─── 11. FILTER, SEARCH & SORT PIPELINE ──────────────────────
// Returns a filtered + searched + sorted copy of tasks

function getVisibleTasks() {
  let result = tasks.filter(task => {
    // Status filter
    if (currentFilter === 'active' && task.done)              return false;
    if (currentFilter === 'done'   && !task.done)             return false;
    if (currentFilter === 'high'   && task.priority !== 'high') return false;

    // Category filter
    if (currentCat !== 'All' && task.category !== currentCat) return false;

    // Search filter — checks title and category
    if (searchQuery) {
      const inTitle = task.title.toLowerCase().includes(searchQuery);
      const inCat   = task.category.toLowerCase().includes(searchQuery);
      if (!inTitle && !inCat) return false;
    }

    return true;
  });

  // Sort
  const priorityOrder = { high: 0, medium: 1, low: 2 };
  result.sort((a, b) => {
    if (currentSort === 'newest')   return b.id - a.id;
    if (currentSort === 'oldest')   return a.id - b.id;
    if (currentSort === 'priority') return priorityOrder[a.priority] - priorityOrder[b.priority];
    if (currentSort === 'date') {
      if (!a.date && !b.date) return 0;
      if (!a.date) return 1;
      if (!b.date) return -1;
      return new Date(a.date) - new Date(b.date);
    }
    return 0;
  });

  return result;
}


// ─── 12. DOM MANIPULATION — RENDER ───────────────────────────
function renderTasks() {
  const listEl       = document.getElementById('task-list');
  const visibleTasks = getVisibleTasks();

  if (visibleTasks.length === 0) {
    listEl.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">📭</div>
        <p>${searchQuery ? 'No tasks match your search.' : 'No tasks here. Add one above!'}</p>
      </div>`;
    return;
  }

  listEl.innerHTML = visibleTasks.map(task => {
    const doneClass     = task.done ? 'done' : '';
    const badgeClass    = `badge-${task.priority}`;
    const priorityLabel = task.priority.charAt(0).toUpperCase() + task.priority.slice(1);
    const isEditing     = task.id === editingId;

    // Due date display
    let dateHtml = '';
    if (task.date) {
      const today   = new Date(); today.setHours(0,0,0,0);
      const dueDate = new Date(task.date);
      const overdue = !task.done && dueDate < today;
      const label   = overdue ? `⚠ Overdue: ${task.date}` : `📅 ${task.date}`;
      dateHtml = `<span class="task-date ${overdue ? 'overdue' : ''}">${label}</span>`;
    }

    // Title area — normal or edit mode
    const titleHtml = isEditing
      ? `<input class="task-title-input" id="edit-input-${task.id}"
            value="${escapeHTML(task.title)}"
            onkeydown="if(event.key==='Enter') saveEdit(${task.id}); if(event.key==='Escape') cancelEdit();"
         />`
      : `<div class="task-title">${escapeHTML(task.title)}</div>`;

    // Action buttons — edit mode shows save, normal mode shows edit + delete
    const actionsHtml = isEditing
      ? `<button class="btn-icon save" title="Save" onclick="saveEdit(${task.id})">✓</button>
         <button class="btn-icon delete" title="Cancel" onclick="cancelEdit()">✕</button>`
      : `<button class="btn-icon edit"   title="Edit task"   onclick="startEdit(${task.id})">✎</button>
         <button class="btn-icon delete" title="Delete task" onclick="deleteTask(${task.id})">✕</button>`;

    return `
      <div class="task-card ${doneClass}" data-priority="${task.priority}">
        <div class="task-check" onclick="toggleDone(${task.id})">
          <span class="task-check-inner">✓</span>
        </div>
        <div class="task-info">
          ${titleHtml}
          <div class="task-meta">
            <span class="priority-badge ${badgeClass}">${priorityLabel}</span>
            <span class="cat-badge">${escapeHTML(task.category)}</span>
            ${dateHtml}
          </div>
        </div>
        <div class="task-actions">${actionsHtml}</div>
      </div>`;
  }).join('');
}


// ─── 13. STATS & PROGRESS BAR ────────────────────────────────
function updateStats() {
  const total     = tasks.length;
  const doneCount = tasks.filter(t => t.done).length;
  const remaining = total - doneCount;
  const pct       = total === 0 ? 0 : Math.round((doneCount / total) * 100);

  document.getElementById('stat-total').textContent     = total;
  document.getElementById('stat-done').textContent      = doneCount;
  document.getElementById('stat-remaining').textContent = remaining;
  document.getElementById('progress-fill').style.width  = pct + '%';
  document.getElementById('progress-pct').textContent   = pct + '%';
}


// ─── 14. SECURITY ────────────────────────────────────────────
function escapeHTML(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}


// ─── 15. EVENT LISTENERS ─────────────────────────────────────

// Add button + Enter key
document.getElementById('add-btn').addEventListener('click', addTask);
document.getElementById('task-input').addEventListener('keydown', e => {
  if (e.key === 'Enter') addTask();
});

// Search bar — fires on every keystroke
document.getElementById('search-input').addEventListener('input', handleSearch);

// Status filter buttons
document.querySelectorAll('.filter-btn').forEach(btn => {
  btn.addEventListener('click', function() {
    document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
    this.classList.add('active');
    currentFilter = this.dataset.filter;
    renderTasks();
  });
});

// Category pills
document.querySelectorAll('.cat-pill').forEach(pill => {
  pill.addEventListener('click', function() {
    document.querySelectorAll('.cat-pill').forEach(p => p.classList.remove('active'));
    this.classList.add('active');
    currentCat = this.dataset.cat;
    renderTasks();
  });
});

// Sort dropdown
document.getElementById('sort-select').addEventListener('change', function() {
  currentSort = this.value;
  renderTasks();
});


// ─── 16. INIT ────────────────────────────────────────────────
// Everything starts here — runs once when the page loads

async function init() {
  await openDB();                          // open IndexedDB
  tasks = await loadFromIndexedDB();       // load saved tasks
  renderTasks();                           // draw the list
  updateStats();                           // update counters
  checkDueTasks();                         // show due/overdue banner
  loadQuote();                             // fetch API quote (non-blocking)
}

init();