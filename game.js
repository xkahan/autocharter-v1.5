const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
const btnPlayGame = document.getElementById('btn-play');
const btnPauseGame = document.getElementById('btn-pause');
const scoreDisplay = document.getElementById('score-display');
const comboDisplay = document.getElementById('combo-display');
const hitFeedback = document.getElementById('hit-feedback');

// UI Settings Elements
const shapeSelect = document.getElementById('shape-select');
const splashSelect = document.getElementById('splash-select');
const sizeRange = document.getElementById('size-range');
const sizeVal = document.getElementById('size-val');
const previewCanvas = document.getElementById('preview-canvas');
const pCtx = previewCanvas.getContext('2d');
const visualizerCanvas = document.getElementById('visualizer-canvas');
const vCtx = visualizerCanvas.getContext('2d');
const healthBar = document.getElementById('health-bar'); 

// Visualizer State
let analyser = null;
let dataArray = null;
let bufferLength = 0;

// State globals
let noteShape = 'circle';
let splashStyle = 'rings';
let noteSize = 45;
let scrollDirection = 'down';
let showVisualizer = true; // NEW: Toggle visualizer

window.isPlaying = false;
window.isPaused = false;
window.isGameOver = false;
let isAutoPlay = false;
let startTime = 0;
let audioSourceNode = null;
let score = 0;
let combo = 0;
let health = 50;

function playClickSound() {
    if (!window.audioContext) return;
    const osc = window.audioContext.createOscillator();
    const gainNode = window.audioContext.createGain();
    
    // Un "click" mecánico claro (tono alto que decae rapidísimo)
    osc.type = 'square';
    osc.frequency.setValueAtTime(1200, window.audioContext.currentTime);
    osc.frequency.exponentialRampToValueAtTime(100, window.audioContext.currentTime + 0.03);

    const volSfxInput = document.getElementById('vol-sfx');
    const baseVol = volSfxInput ? parseFloat(volSfxInput.value) : 0.4;
    gainNode.gain.setValueAtTime(baseVol, window.audioContext.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.01, window.audioContext.currentTime + 0.03);
    
    osc.connect(gainNode);
    gainNode.connect(window.audioContext.destination);
    
    osc.start();
    osc.stop(window.audioContext.currentTime + 0.04);
}

// Performance Counters
let countPerfect = 0;
let countGreat = 0;
let countOk = 0;
let countMiss = 0;
let maxCombo = 0;

let fallDuration = 1500; 
const columns = 4;
const keysList = ['D', 'F', 'J', 'K', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'ArrowRight'];
const colorMap = ['#e91e63', '#2196f3', '#4caf50', '#ffeb3b']; 
let heldKeys = new Set();
let hitZoneY = 0; 
let colWidth = 0;
let particles = [];

// -------- Library (Saved Songs) --------
const LIB_STORAGE_KEY = 'neonbeat.library.v1';

function safeJsonParse(raw, fallback) {
    try { return JSON.parse(raw); } catch { return fallback; }
}

function getLocalStorageSafe() {
    try { return window.localStorage; } catch { return null; }
}

function loadLibraryFromStorage() {
    const storage = getLocalStorageSafe();
    if (!storage) return [];
    try {
        const raw = storage.getItem(LIB_STORAGE_KEY);
        const parsed = safeJsonParse(raw, []);
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
}

function saveLibraryToStorage(songs) {
    const storage = getLocalStorageSafe();
    if (!storage) return;
    const persistable = (songs || []).map(s => ({
        id: s.id,
        fileName: s.fileName,
        title: s.title,
        createdAt: s.createdAt,
        difficulty: s.difficulty,
        fallSpeed: s.fallSpeed,
        noteCount: s.noteCount,
        duration: s.duration,
        map: s.map
    }));
    try {
        storage.setItem(LIB_STORAGE_KEY, JSON.stringify(persistable));
    } catch (e) {
        console.warn('No se pudo persistir la biblioteca (localStorage):', e);
    }
}

function cloneMap(map) {
    if (!Array.isArray(map)) return [];
    return map.map(n => ({
        time: n.time,
        endTime: (typeof n.endTime === 'number' && Number.isFinite(n.endTime)) ? n.endTime : null,
        col: n.col,
        type: (n && (n.type === 'hold' || (typeof n.endTime === 'number' && Number.isFinite(n.endTime)))) ? 'hold' : 'tap',
        active: true,
        scored: false,
        holdStarted: false,
        holdJudged: false,
        holdStartDiff: null,
        rawEnergy: n.rawEnergy
    }));
}

function formatCreatedAt(ts) {
    if (!ts) return '';
    try {
        const d = new Date(ts);
        return d.toLocaleString(undefined, { month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit' });
    } catch {
        return '';
    }

    if (!libraryList) return;

    if (!window.savedSongs || window.savedSongs.length === 0) {
        libraryList.innerHTML = '<div class="library-empty">LIBRARY_EMPTY</div>';
        return;
    }

    const itemsHtml = window.savedSongs.map(s => {
        const playable = !!s.audioBuffer;
        const meta = [
            s.difficulty ? `Diff: ${s.difficulty}` : null,
            typeof s.fallSpeed === 'number' ? `Vel: ${s.fallSpeed.toFixed(1)}x` : null,
            typeof s.noteCount === 'number' ? `${s.noteCount} notas` : null,
            s.createdAt ? formatCreatedAt(s.createdAt) : null
        ].filter(Boolean).join(' • ');

        const audioTag = playable ? '' : '<span class="lib-badge">sin audio</span>';

        return `
            <div class="library-item" data-song-id="${s.id}">
                <div class="library-item-top">
                    <div class="library-item-title" title="${(s.title || '').replace(/\"/g, '&quot;')}">${s.title || s.fileName || 'CanciÃ³n'}</div>
                    ${audioTag}
                </div>
                <div class="library-item-meta">${meta}</div>
                <div class="library-item-actions">
                    <button class="lib-btn" data-action="load">Cargar</button>
                    <button class="lib-btn lib-btn-primary" data-action="play" ${playable ? '' : 'disabled'}>Jugar</button>
                    <button class="lib-btn lib-btn-danger" data-action="delete">Borrar</button>
                </div>
            </div>
        `;
    }).join('');

    libraryList.innerHTML = `
        <div class="library-header-row">
            <div class="library-header-title">Tus mapas</div>
            <button class="lib-btn lib-btn-danger" data-action="clear-all">Limpiar</button>
        </div>
        <div class="library-items">${itemsHtml}</div>
        <div class="library-footer-hint">Nota: el audio no se guarda. Si recargas la pÃ¡gina, vuelve a subir el MP3.</div>
    `;

    {
        if (!libraryList) return;

    if (!window.savedSongs || window.savedSongs.length === 0) {
        libraryList.innerHTML = '<div class="library-empty">AÃºn no has generado canciones</div>';
        return;
    }

    const itemsHtml = window.savedSongs.map(s => {
        const playable = !!s.audioBuffer;
        const meta = [
            s.difficulty ? `Diff: ${s.difficulty}` : null,
            typeof s.fallSpeed === 'number' ? `Vel: ${s.fallSpeed.toFixed(1)}x` : null,
            typeof s.noteCount === 'number' ? `${s.noteCount} notas` : null,
            s.createdAt ? formatCreatedAt(s.createdAt) : null
        ].filter(Boolean).join(' • ');

        const audioTag = playable ? '' : '<span class="lib-badge">sin audio</span>';

        return `
            <div class="library-item" data-song-id="${s.id}">
                <div class="library-item-top">
                    <div class="library-item-title" title="${(s.title || '').replace(/\"/g, '&quot;')}">${s.title || s.fileName || 'CanciÃ³n'}</div>
                    ${audioTag}
                </div>
                <div class="library-item-meta">${meta}</div>
                <div class="library-item-actions">
                    <button class="lib-btn" data-action="load">Cargar</button>
                    <button class="lib-btn lib-btn-primary" data-action="play" ${playable ? '' : 'disabled'}>Jugar</button>
                    <button class="lib-btn lib-btn-danger" data-action="delete">Borrar</button>
                </div>
            </div>
        `;
    }).join('');

    libraryList.innerHTML = `
        <div class="library-header-row">
            <div class="library-header-title">Tus mapas</div>
            <button class="lib-btn lib-btn-danger" data-action="clear-all">Limpiar</button>
        </div>
        <div class="library-items">${itemsHtml}</div>
        <div class="library-footer-hint">Nota: el audio no se guarda. Si recargas la pÃ¡gina, vuelve a subir el MP3.</div>
    `;
    }
}

// Override helper (la funciÃ³n anterior quedÃ³ contaminada por un merge)
function formatCreatedAt(ts) {
    if (!ts) return '';
    try {
        const d = new Date(ts);
        return d.toLocaleString(undefined, { month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit' });
    } catch {
        return '';
    }
}

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function setDifficultyUI(difficulty) {
    const btns = document.querySelectorAll('.mode-btn[data-diff]');
    btns.forEach(b => b.classList.toggle('active', b.dataset.diff === difficulty));
    window.selectedDifficulty = difficulty;
}

function setSpeedUI(speed) {
    const sr = document.getElementById('speed-range');
    if (!sr) return;
    sr.value = String(speed);
    sr.dispatchEvent(new Event('input', { bubbles: true }));
}

function refreshSongUI(song) {
    const fileInfo = document.getElementById('file-info');
    const fileNameDisplay = document.getElementById('file-name-display');
    const status = document.getElementById('status-text');

    if (fileInfo && fileNameDisplay) {
        fileNameDisplay.innerText = song.title || song.fileName || 'Canción';
        fileInfo.classList.remove('hidden');
        fileInfo.style.opacity = '1';
    }

    if (typeof window.resetUploaderUI === 'function') {
        window.resetUploaderUI(true);
        if (fileInfo) fileInfo.classList.remove('hidden');
    }

    if (status) {
        const playable = !!song.audioBuffer;
        status.innerText = playable
            ? `Mapa cargado desde biblioteca: ${song.title || song.fileName} (${song.noteCount} notas).`
            : 'Mapa cargado (sin audio). Vuelve a cargar el MP3 para poder jugar.';
    }

    const btnProcess = document.getElementById('btn-process');
    if (btnProcess) {
        btnProcess.classList.add('hidden');
        btnProcess.disabled = true;
    }

    if (btnPlayGame) {
        btnPlayGame.classList.remove('hidden');
        btnPlayGame.disabled = !song.audioBuffer;
        btnPlayGame.title = song.audioBuffer ? '' : 'Requiere volver a cargar el audio (MP3).';
    }

    if (typeof window.updateExtremeDiffMsg === 'function') {
        window.updateExtremeDiffMsg(song.noteCount);
    }
}

// Global helper for the extreme difficulty message
window.updateExtremeDiffMsg = function(noteCount) {
    const extremeMsg = document.getElementById('extreme-diff-msg');
    if (!extremeMsg) return;
    
    if (noteCount > 3100) {
        extremeMsg.classList.remove('hidden');
    } else {
        extremeMsg.classList.add('hidden');
    }
};

window.addSongToLibrary = function(payload) {
    if (!payload || !payload.map) return;

    const now = Date.now();
    const id = `song_${now}_${Math.random().toString(16).slice(2)}`;
    const title = payload.fileName || 'Canción';

    const song = {
        id,
        fileName: payload.fileName || '',
        title,
        createdAt: now,
        difficulty: payload.difficulty || window.selectedDifficulty || 'normal',
        fallSpeed: payload.fallSpeed || window.fallSpeed || 1.5,
        noteCount: Array.isArray(payload.map) ? payload.map.length : 0,
        duration: payload.audioBuffer ? payload.audioBuffer.duration : null,
        audioBuffer: payload.audioBuffer || null, // solo memoria
        map: cloneMap(payload.map)
    };

    const existing = Array.isArray(window.savedSongs) ? window.savedSongs : [];
    window.savedSongs = [song, ...existing];
    saveLibraryToStorage(window.savedSongs);

    if (typeof window.renderLibrary === 'function') window.renderLibrary();
};

// Settings Events
shapeSelect.addEventListener('change', e => { noteShape = e.target.value; });
splashSelect.addEventListener('change', e => { splashStyle = e.target.value; });
sizeRange.addEventListener('input', e => { 
    noteSize = parseInt(e.target.value); 
    sizeVal.innerText = noteSize + 'px'; 
});

const visualizerToggle = document.getElementById('visualizer-toggle');
if (visualizerToggle) {
    visualizerToggle.addEventListener('change', e => {
        showVisualizer = e.target.checked;
        if (!showVisualizer) {
            vCtx.clearRect(0, 0, visualizerCanvas.width, visualizerCanvas.height);
        }
    });
}

const autoPlayToggle = document.getElementById('autoplay-toggle');
if (autoPlayToggle) {
    autoPlayToggle.addEventListener('change', e => {
        isAutoPlay = e.target.checked;
    });
}

const scrollSelector = document.getElementById('scroll-selector');
if (scrollSelector) {
    const scrollBtns = scrollSelector.querySelectorAll('.mode-btn');
    scrollBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            scrollBtns.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            scrollDirection = btn.dataset.dir;
            resizeCanvas();
            if (typeof window.drawReadyState === 'function') window.drawReadyState();
        });
    });
}

const btnTogglePanel = document.getElementById('btn-toggle-panel');
const leftPanel = document.querySelector('.left-panel');
if (btnTogglePanel && leftPanel) {
    btnTogglePanel.addEventListener('click', () => {
        leftPanel.classList.toggle('collapsed');
    });
}

window.userKeys = ['KeyD', 'KeyF', 'KeyJ', 'KeyK'];
const keyBindBtns = document.querySelectorAll('.key-bind-btn');
let activeBindCol = -1;

keyBindBtns.forEach((btn, idx) => {
    btn.addEventListener('click', () => {
        keyBindBtns.forEach(b => b.classList.remove('waiting'));
        btn.classList.add('waiting');
        btn.innerText = '?';
        activeBindCol = idx;
    });
});

const volMusicInput = document.getElementById('vol-music');
const volMusicVal = document.getElementById('vol-music-val');
if (volMusicInput && volMusicVal) {
    volMusicInput.addEventListener('input', (e) => {
        const v = parseFloat(e.target.value);
        if (window.musicGainNode) window.musicGainNode.gain.value = v;
        volMusicVal.innerText = Math.round(v * 100) + '%';
    });
}

const volSfxInput = document.getElementById('vol-sfx');
const volSfxVal = document.getElementById('vol-sfx-val');
if (volSfxInput && volSfxVal) {
    volSfxInput.addEventListener('input', (e) => {
        const v = parseFloat(e.target.value);
        volSfxVal.innerText = Math.round(v * 100) + '%';
    });
}

// LIBRARY TOGGLE (Robust Implementation)
function initLibraryToggle() {
    const libraryBtn = document.getElementById('btn-library');
    const libraryBox = document.getElementById('library-content');

    if (libraryBtn && libraryBox) {
        console.log('NeonBeat Library initialized.');
        
        libraryBtn.onclick = (e) => {
            e.stopPropagation();
            const isHidden = libraryBox.classList.contains('hidden');
            
            // Cerrar otros dropdowns si los hubiera
            libraryBox.classList.toggle('hidden');
            console.log('Library toggled:', !isHidden);
        };
        
        document.addEventListener('click', (e) => {
            if (libraryBox && !libraryBox.contains(e.target) && e.target !== libraryBtn) {
                libraryBox.classList.add('hidden');
            }
        });
    } else {
        console.warn('Library elements NOT found in DOM!');
    }
}

// Global Library Refresh Function
window.renderLibrary = function() {
    const libraryCount = document.getElementById('library-count');
    const libraryList = document.getElementById('library-content');
    
    const songs = Array.isArray(window.savedSongs) ? window.savedSongs : [];
    if (libraryCount) {
        libraryCount.innerText = `(${songs.length})`;
    }
    
    if (!libraryList) return;

    if (songs.length === 0) {
        libraryList.innerHTML = '<div class="library-empty">AÃºn no has generado canciones</div>';
        return;
    }

    const itemsHtml = songs.map(s => {
        const playable = !!s.audioBuffer;
        const title = escapeHtml(s.title || s.fileName || 'CanciÃ³n');

        const metaParts = [];
        if (s.difficulty) metaParts.push(`Diff: ${escapeHtml(s.difficulty)}`);
        if (typeof s.fallSpeed === 'number') metaParts.push(`Vel: ${s.fallSpeed.toFixed(1)}x`);
        if (typeof s.noteCount === 'number') metaParts.push(`${s.noteCount} notas`);
        if (s.createdAt) metaParts.push(escapeHtml(formatCreatedAt(s.createdAt)));
        const meta = metaParts.join(' â€¢ ');

        const audioTag = playable ? '' : '<span class="lib-badge">sin audio</span>';
        const playDisabled = playable ? '' : 'disabled';
        const songId = escapeHtml(s.id);

        return `
            <div class="library-item" data-song-id="${songId}">
                <div class="library-item-top">
                    <div class="library-item-title" title="${title}">${title}</div>
                    ${audioTag}
                </div>
                <div class="library-item-meta">${meta}</div>
                <div class="library-item-actions">
                    <button class="lib-btn" data-action="load">Cargar</button>
                    <button class="lib-btn lib-btn-primary" data-action="play" ${playDisabled}>Jugar</button>
                    <button class="lib-btn lib-btn-danger" data-action="delete">Borrar</button>
                </div>
            </div>
        `;
    }).join('');

    libraryList.innerHTML = `
        <div class="library-header-row">
            <div class="library-header-title">Tus mapas</div>
            <button class="lib-btn lib-btn-danger" data-action="clear-all">Limpiar</button>
        </div>
        <div class="library-items">${itemsHtml}</div>
        <div class="library-footer-hint">Nota: el audio no se guarda. Si recargas la pÃ¡gina, vuelve a subir el MP3.</div>
    `;

    if (false) {
        libraryList.innerHTML = '<div class="library-empty">Aún no has generado canciones</div>';
    }
};

function ensureLibraryLoaded() {
    const stored = loadLibraryFromStorage();
    if (!Array.isArray(window.savedSongs) || window.savedSongs.length === 0) {
        window.savedSongs = stored;
        return;
    }

    if (stored.length === 0) return;

    const byId = new Map(window.savedSongs.map(s => [s.id, s]));
    for (const s of stored) {
        if (!byId.has(s.id)) byId.set(s.id, s);
    }
    window.savedSongs = Array.from(byId.values());
}

function getSongById(id) {
    if (!id || !Array.isArray(window.savedSongs)) return null;
    return window.savedSongs.find(s => s.id === id) || null;
}

function deleteSongById(id) {
    if (!id || !Array.isArray(window.savedSongs)) return;
    window.savedSongs = window.savedSongs.filter(s => s.id !== id);
    saveLibraryToStorage(window.savedSongs);
    window.renderLibrary();
}

function clearAllSongs() {
    window.savedSongs = [];
    saveLibraryToStorage([]);
    window.renderLibrary();
}

function loadSong(song) {
    if (!song) return;

    if (typeof stopPreviousAudio === 'function') stopPreviousAudio();

    window.audioMap = cloneMap(song.map);
    window.audioBuffer = song.audioBuffer || null;
    window.currentFileName = song.fileName || song.title || '';

    refreshSongUI(song);

    if (typeof window.drawReadyState === 'function') window.drawReadyState();
}

function wireLibraryActions() {
    const libraryList = document.getElementById('library-content');
    if (!libraryList) return;

    // Evitar duplicar handlers si se vuelve a llamar
    if (libraryList.dataset.libraryWired === '1') return;
    libraryList.dataset.libraryWired = '1';

    libraryList.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-action]');
        if (!btn) return;

        const action = btn.dataset.action;

        if (action === 'clear-all') {
            clearAllSongs();
            return;
        }

        const item = btn.closest('.library-item');
        const songId = item ? item.dataset.songId : null;
        const song = getSongById(songId);
        if (!song) return;

        if (action === 'delete') {
            deleteSongById(songId);
            return;
        }

        if (action === 'load') {
            loadSong(song);
            return;
        }

        if (action === 'play') {
            loadSong(song);
            if (song.audioBuffer) btnPlayGame.click();
            return;
        }
    });
}

// Inicializar cuando el DOM esté listo
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initLibraryToggle);
} else {
    initLibraryToggle();
}

ensureLibraryLoaded();
wireLibraryActions();
window.renderLibrary();

// Live Preview Animation Loop
function drawPreviewTick() {
    pCtx.clearRect(0,0, previewCanvas.width, previewCanvas.height);
    
    pCtx.strokeStyle = 'rgba(255,255,255,0.3)';
    pCtx.lineWidth = 4;
    pCtx.beginPath();
    drawNotePath(pCtx, 100, 40, noteSize + 5, noteShape, 1);
    pCtx.closePath();
    pCtx.stroke();
    
    const time = Date.now() / 300;
    const pulseY = 40 + Math.sin(time) * 10;
    
    drawNoteShape(pCtx, 100, pulseY, noteSize, colorMap[1], noteShape, 1);
    
    requestAnimationFrame(drawPreviewTick);
}
requestAnimationFrame(drawPreviewTick);

// Resizing
function resizeCanvas() {
    const rect = canvas.parentElement.getBoundingClientRect();
    canvas.width = rect.width;
    canvas.height = rect.height;
    
    visualizerCanvas.width = window.innerWidth;
    visualizerCanvas.height = window.innerHeight;
    
    colWidth = canvas.width / columns;
    hitZoneY = (scrollDirection === 'down') ? (canvas.height - 120) : 120; 
}
window.addEventListener('resize', resizeCanvas);
resizeCanvas(); 

function updateHealth(amount) {
    if (window.isGameOver) return;
    health = Math.min(100, Math.max(0, health + amount));
    if (healthBar) healthBar.style.width = health + '%';
    
    if (health > 60) {
        healthBar.style.backgroundColor = 'var(--success)';
        healthBar.style.boxShadow = '0 0 10px var(--success)';
    } else if (health > 30) {
        healthBar.style.backgroundColor = 'var(--color-lane-4)'; // Amarillo
        healthBar.style.boxShadow = '0 0 10px var(--color-lane-4)';
    } else {
        healthBar.style.backgroundColor = 'var(--color-lane-1)'; // Rojo
        healthBar.style.boxShadow = '0 0 10px var(--color-lane-1)';
    }

    if (health <= 0 && !window.isGameOver) gameOver();
}

function gameOver() {
    window.isGameOver = true;
    window.isPlaying = false;
    stopPreviousAudio();
    document.getElementById('status-text').innerText = '¡HAS FALLADO!';
    btnPlayGame.innerText = 'Reintentar';
    btnPlayGame.classList.remove('hidden');
    btnPauseGame.classList.add('hidden');
    showFeedback('GAME OVER', 'feedback-miss');

    // Efecto oscuro/rojo generalizado para la pantalla de Falla final
    document.body.classList.add('extreme-mode', 'flash-miss');

    setTimeout(() => {
        showResults();
    }, 10);
}

function drawNotePath(tCtx, cx, cy, radius, shape, colIndex = 0) {
    if (shape === 'circle') {
        tCtx.arc(cx, cy, radius, 0, Math.PI * 2);
    } else if (shape === 'diamond') {
        tCtx.moveTo(cx, cy - radius);
        tCtx.lineTo(cx + radius, cy);
        tCtx.lineTo(cx, cy + radius);
        tCtx.lineTo(cx - radius, cy);
    } else if (shape === 'bar') {
        tCtx.rect(cx - radius * 1.2, cy - radius*0.4, radius * 2.4, radius*0.8);
    } else if (shape === 'arrow') {
        let angle = 0;
        if(colIndex === 0) angle = -Math.PI/2;
        if(colIndex === 1) angle = Math.PI;
        if(colIndex === 3) angle = Math.PI/2;
        
        tCtx.translate(cx, cy);
        tCtx.rotate(angle);
        
        tCtx.moveTo(0, -radius);
        tCtx.lineTo(radius, radius*0.3);
        tCtx.lineTo(radius*0.4, radius*0.3);
        tCtx.lineTo(radius*0.4, radius);
        tCtx.lineTo(-radius*0.4, radius);
        tCtx.lineTo(-radius*0.4, radius*0.3);
        tCtx.lineTo(-radius, radius*0.3);
        
        tCtx.rotate(-angle);
        tCtx.translate(-cx, -cy);
    } else if (shape === 'hexagon') {
        const a = Math.PI * 2 / 6;
        tCtx.moveTo(cx + radius * Math.cos(0), cy + radius * Math.sin(0));
        for (let i = 1; i <= 6; i++) {
            tCtx.lineTo(cx + radius * Math.cos(a * i), cy + radius * Math.sin(a * i));
        }
    } else if (shape === 'triangle') {
        const offset = (colIndex % 2 === 0) ? 1 : -1;
        tCtx.moveTo(cx, cy - radius * offset);
        tCtx.lineTo(cx + radius * 0.866, cy + radius * 0.5 * offset);
        tCtx.lineTo(cx - radius * 0.866, cy + radius * 0.5 * offset);
    } else if (shape === 'cross') {
        const w = radius * 0.35;
        tCtx.moveTo(cx - w, cy - radius);
        tCtx.lineTo(cx + w, cy - radius);
        tCtx.lineTo(cx + w, cy - w);
        tCtx.lineTo(cx + radius, cy - w);
        tCtx.lineTo(cx + radius, cy + w);
        tCtx.lineTo(cx + w, cy + w);
        tCtx.lineTo(cx + w, cy + radius);
        tCtx.lineTo(cx - w, cy + radius);
        tCtx.lineTo(cx - w, cy + w);
        tCtx.lineTo(cx - radius, cy + w);
        tCtx.lineTo(cx - radius, cy - w);
        tCtx.lineTo(cx - w, cy - w);
    }
}

// Draw util
function drawNoteShape(tCtx, cx, cy, radius, color, shape, colIndex = 0) {
    tCtx.fillStyle = color;
    tCtx.shadowBlur = 15;
    tCtx.shadowColor = color;
    tCtx.lineWidth = 2;
    tCtx.strokeStyle = '#fff';
    
    tCtx.beginPath();
    drawNotePath(tCtx, cx, cy, radius, shape, colIndex);
    tCtx.closePath();
    tCtx.fill();
    tCtx.shadowBlur = 0;
    tCtx.stroke();
}

function isColumnHeld(col) {
    return heldKeys.has(keysList[col]) || heldKeys.has(keysList[col + 4]);
}

function timeToY(noteTime, currentTime, currentFallSec) {
    const timeUntilHit = noteTime - currentTime;
    const progress = 1 - (timeUntilHit / currentFallSec);
    if (scrollDirection === 'down') {
        return progress * hitZoneY;
    }
    return canvas.height - (progress * (canvas.height - hitZoneY));
}

function drawHoldTail(tCtx, x, yA, yB, col, held) {
    const y1 = Math.min(yA, yB);
    const y2 = Math.max(yA, yB);
    const h = y2 - y1;
    if (h < 2) return;

    const width = Math.max(6, noteSize * 0.55);

    tCtx.save();
    tCtx.lineCap = 'round';
    tCtx.strokeStyle = held ? (colorMap[col] + 'cc') : (colorMap[col] + '66');
    tCtx.lineWidth = width;
    tCtx.beginPath();
    tCtx.moveTo(x, y1);
    tCtx.lineTo(x, y2);
    tCtx.stroke();

    // Borde brillante
    tCtx.strokeStyle = 'rgba(255,255,255,0.55)';
    tCtx.lineWidth = 2;
    tCtx.beginPath();
    tCtx.moveTo(x, y1);
    tCtx.lineTo(x, y2);
    tCtx.stroke();
    tCtx.restore();
}

function spawnParticles(x, y, color, style) {
    if (style === 'rings') {
        particles.push({ type: 'ring', x, y, radius: 10, maxRadius: 70, alpha: 1, color });
    } else if (style === 'sparks') {
        for(let i=0; i<12; i++) {
            let angle = Math.random() * Math.PI * 2;
            let speed = 2 + Math.random() * 6;
            particles.push({ type: 'spark', x, y, vx: Math.cos(angle)*speed, vy: Math.sin(angle)*speed, life: 1, color });
        }
    } else if (style === 'stars') {
        for(let i=0; i<6; i++) {
            let angle = Math.random() * Math.PI * 2;
            let speed = 1 + Math.random() * 3;
            particles.push({ type: 'star', x, y, vx: Math.cos(angle)*speed, vy: Math.sin(angle)*speed, life: 1, rot: Math.random()*Math.PI, color });
        }
    } else if (style === 'firework') {
        for(let i=0; i<25; i++) {
            let angle = Math.random() * Math.PI * 2;
            let speed = 4 + Math.random() * 8;
            particles.push({ type: 'firework', x, y, vx: Math.cos(angle)*speed, vy: Math.sin(angle)*speed, life: 1, color });
        }
    } else if (style === 'shockwave') {
        particles.push({ type: 'shockwave', x, y, radius: 5, alpha: 1, color });
    } else if (style === 'laser') {
        particles.push({ type: 'laser', x, y, h: 0, alpha: 1, color });
    }
}

function updateAndDrawParticles() {
    for (let i = particles.length - 1; i >= 0; i--) {
        let p = particles[i];
        ctx.shadowBlur = 10;
        ctx.shadowColor = p.color;
        
        if (p.type === 'ring') {
            p.radius += 4;
            p.alpha -= 0.05;
            if(p.alpha <= 0) { particles.splice(i, 1); continue; }
            
            ctx.strokeStyle = p.color;
            ctx.globalAlpha = p.alpha;
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.radius, 0, Math.PI*2);
            ctx.stroke();
            ctx.globalAlpha = 1;

        } else if (p.type === 'spark') {
            p.x += p.vx;
            p.y += p.vy;
            p.life -= 0.04;
            if(p.life <= 0) { particles.splice(i, 1); continue; }
            
            ctx.fillStyle = p.color;
            ctx.globalAlpha = p.life;
            ctx.beginPath();
            ctx.arc(p.x, p.y, Math.max(1, p.life * 5), 0, Math.PI*2);
            ctx.fill();
            ctx.globalAlpha = 1;
            
        } else if (p.type === 'star') {
            p.x += p.vx;
            p.y += p.vy;
            p.rot += 0.1;
            p.life -= 0.02;
            if(p.life <= 0) { particles.splice(i, 1); continue; }
            
            ctx.save();
            ctx.translate(p.x, p.y);
            ctx.rotate(p.rot);
            ctx.globalAlpha = p.life;
            ctx.fillStyle = p.color;
            
            ctx.beginPath();
            for(let j=0; j<5; j++) {
                ctx.lineTo(Math.cos((18+j*72)/180*Math.PI)*12, -Math.sin((18+j*72)/180*Math.PI)*12);
                ctx.lineTo(Math.cos((54+j*72)/180*Math.PI)*5, -Math.sin((54+j*72)/180*Math.PI)*5);
            }
            ctx.closePath();
            ctx.fill();
            ctx.restore();
            
        } else if (p.type === 'firework') {
            p.x += p.vx;
            p.y += p.vy;
            p.vy += 0.3; // Gravity pull
            p.life -= 0.035;
            if(p.life <= 0) { particles.splice(i, 1); continue; }
            
            ctx.fillStyle = p.color;
            ctx.globalAlpha = p.life;
            ctx.beginPath();
            ctx.arc(p.x, p.y, Math.max(1, p.life * 4.5), 0, Math.PI*2);
            ctx.fill();
            ctx.globalAlpha = 1;
            
        } else if (p.type === 'shockwave') {
            p.radius += 5;
            p.alpha -= 0.04;
            if(p.alpha <= 0) { particles.splice(i, 1); continue; }
            
            ctx.strokeStyle = p.color;
            ctx.globalAlpha = p.alpha;
            ctx.lineWidth = 6 * p.alpha;
            
            for(let r = 0; r < 4; r++) {
                let rad = p.radius - r * 15;
                if(rad > 0) {
                    ctx.beginPath();
                    ctx.arc(p.x, p.y, rad, 0, Math.PI*2);
                    ctx.stroke();
                }
            }
            ctx.globalAlpha = 1;
            
        } else if (p.type === 'laser') {
            p.h += 40; // Laser grows super fast
            p.alpha -= 0.06;
            if(p.alpha <= 0) { particles.splice(i, 1); continue; }
            
            ctx.fillStyle = p.color;
            ctx.globalAlpha = p.alpha;
            let w = 16 * p.alpha; // Mantiene el as de luz con un borde soft
            
            // Halo glow for laser
            ctx.shadowBlur = 30;
            ctx.shadowColor = p.color;
            
            ctx.fillRect(p.x - w/2, p.y - p.h, w, p.h * 2);
            ctx.globalAlpha = 1;
        }
        ctx.shadowBlur = 0;
    }
}

// Game Loop
function drawGame(timestamp) {
    if (!window.isPlaying || window.isPaused || window.isGameOver) return; 
    
    // Advance time
    const currentTime = window.audioContext.currentTime - startTime;
    
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    // Draw columns
    for (let i = 0; i < columns; i++) {
        let x = i * colWidth;
        
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, canvas.height);
        ctx.stroke();
        
        const isHeld = isColumnHeld(i);
        
        ctx.strokeStyle = isHeld ? colorMap[i] : 'rgba(255,255,255,0.3)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        drawNotePath(ctx, x + colWidth / 2, hitZoneY, noteSize + 5, noteShape, i);
        ctx.closePath();
        ctx.stroke();

        if (isHeld) {
            ctx.fillStyle = colorMap[i] + '55'; 
            ctx.fill();
            ctx.shadowBlur = 20;
            ctx.shadowColor = colorMap[i];
            ctx.stroke();
            ctx.shadowBlur = 0;
        }
    }
    
    const currentFallDuration = fallDuration / window.fallSpeed;
    const currentFallSec = currentFallDuration / 1000;

    // Draw lines and checks
    if (window.audioMap) {
        for (let i = 0; i < window.audioMap.length; i++) {
            const note = window.audioMap[i];
            if (!note || !note.active) continue;

            const isHold = (note.type === 'hold' || (typeof note.endTime === 'number' && Number.isFinite(note.endTime)));
            const timeUntilHit = note.time - currentTime;
            const timeUntilEnd = isHold ? (note.endTime - currentTime) : null;

            // --- AUTO-PLAY (BOT MODE) ---
            if (isAutoPlay) {
                if (isHold) {
                    const keyCode = keysList[note.col];

                    if (!note.holdStarted && !note.scored && Math.abs(timeUntilHit) < 0.02) {
                        if (keyCode) heldKeys.add(keyCode);
                        playClickSound();
                        checkHit(note.col);
                    }

                    if (note.holdStarted && !note.holdJudged) {
                        if (keyCode) heldKeys.add(keyCode);
                    }

                    if (note.holdStarted && note.holdJudged) {
                        if (keyCode) heldKeys.delete(keyCode);
                    }
                } else if (!note.scored) {
                    if (Math.abs(timeUntilHit) < 0.02) {
                        playClickSound();
                        checkHit(note.col);
                    }
                }
            }

            // --- MISSES / RESOLUCIÓN ---
            if (isHold) {
                // Miss si nunca se inició el hold
                if (!note.scored && timeUntilHit < -0.3) {
                    note.scored = true;
                    note.holdJudged = true;
                    note.active = false;
                    if (isAutoPlay) {
                        const keyCode = keysList[note.col];
                        if (keyCode) heldKeys.delete(keyCode);
                    }
                    combo = 0;
                    comboDisplay.innerText = "0";
                    showFeedback('MISS', 'feedback-miss');
                    updateHealth(-8);
                    continue;
                }

                // Drop si se suelta antes de tiempo
                if (note.holdStarted && !note.holdJudged) {
                    const releaseGrace = 0.07;
                    const remaining = note.endTime - currentTime;
                    if (remaining > releaseGrace && !isColumnHeld(note.col)) {
                        note.holdJudged = true;
                        note.active = false;
                        if (isAutoPlay) {
                            const keyCode = keysList[note.col];
                            if (keyCode) heldKeys.delete(keyCode);
                        }
                        comboDisplay.innerText = "0";
                        showFeedback('MISS', 'feedback-miss');
                        updateHealth(-10);
                        continue;
                    }

                    // Completar al llegar al final del hold
                    if (remaining <= 0) {
                        note.holdJudged = true;
                        note.active = false;
                        if (isAutoPlay) {
                            const keyCode = keysList[note.col];
                            if (keyCode) heldKeys.delete(keyCode);
                        }
                        // El juicio depende del timing inicial
                        const diff = (typeof note.holdStartDiff === 'number' && Number.isFinite(note.holdStartDiff))
                            ? note.holdStartDiff
                            : 0.25;
                        // Aplicar puntuación sin texto (para no confundir: el input fue al inicio)
                        applyJudgement(diff, note.col, { showText: false, spawnFx: true });
                        continue;
                    }
                }

                // Render de hold (cola + cabeza)
                if (timeUntilEnd !== null && timeUntilEnd > -0.6 && (timeUntilHit <= currentFallSec || note.holdStarted)) {
                    const x = note.col * colWidth + colWidth / 2;
                    let headY = timeToY(note.time, currentTime, currentFallSec);
                    let tailY = timeToY(note.endTime, currentTime, currentFallSec);

                    if (currentTime >= note.time) headY = hitZoneY;
                    if (currentTime >= note.endTime) tailY = hitZoneY;

                    const clamp = (y) => Math.max(-noteSize, Math.min(canvas.height + noteSize, y));
                    headY = clamp(headY);
                    tailY = clamp(tailY);

                    drawHoldTail(ctx, x, headY, tailY, note.col, isColumnHeld(note.col));
                    drawNoteShape(ctx, x, headY, noteSize, colorMap[note.col], noteShape, note.col);
                }

                continue;
            }

            // --- Tap notes ---
            if (!note.scored && timeUntilHit < -0.3) {
                note.scored = true;
                countMiss++;
                combo = 0;
                comboDisplay.innerText = "0";
                showFeedback('MISS', 'feedback-miss');
                updateHealth(-8);
            }

            if (timeUntilHit < -0.5) {
                note.active = false;
                continue;
            }

            if (timeUntilHit <= currentFallSec && timeUntilHit > -0.5) {
                const x = note.col * colWidth + colWidth / 2;
                const y = timeToY(note.time, currentTime, currentFallSec);
                drawNoteShape(ctx, x, y, noteSize, colorMap[note.col], noteShape, note.col);
            }
        }
    }
    
    updateAndDrawParticles();
    requestAnimationFrame(drawGame);
}

// Render estático del marco 0
window.drawReadyState = function() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    // Draw columns
    for (let i = 0; i < columns; i++) {
        let x = i * colWidth;
        
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, canvas.height);
        ctx.stroke();
        
        ctx.strokeStyle = 'rgba(255,255,255,0.3)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        drawNotePath(ctx, x + colWidth / 2, hitZoneY, noteSize + 5, noteShape, i);
        ctx.closePath();
        ctx.stroke();
    }
    
    // Render the notes corresponding to their initial spawn position before the song starts
    const currentFallSec = (fallDuration / window.fallSpeed) / 1000;
    
    // Suponer que el map se carga en tiempo negativo de anticipación
    let simulatedCurrentTime = -currentFallSec; 
    
    if (window.audioMap) {
        for (let i = 0; i < window.audioMap.length; i++) {
            const note = window.audioMap[i];
            if (!note) continue;

            const isHold = (note.type === 'hold' || (typeof note.endTime === 'number' && Number.isFinite(note.endTime)));
            const timeUntilHit = note.time - simulatedCurrentTime;

            if (timeUntilHit > currentFallSec) continue;

            const x = note.col * colWidth + colWidth / 2;
            const clamp = (y) => Math.max(-noteSize, Math.min(canvas.height + noteSize, y));

            if (isHold) {
                const headY = clamp(timeToY(note.time, simulatedCurrentTime, currentFallSec));
                const tailY = clamp(timeToY(note.endTime, simulatedCurrentTime, currentFallSec));
                drawHoldTail(ctx, x, headY, tailY, note.col, false);
                drawNoteShape(ctx, x, headY, noteSize, colorMap[note.col], noteShape, note.col);
            } else {
                const y = clamp(timeToY(note.time, simulatedCurrentTime, currentFallSec));
                drawNoteShape(ctx, x, y, noteSize, colorMap[note.col], noteShape, note.col);
            }
        }
    }
};

function stopPreviousAudio() {
    if (audioSourceNode) {
        audioSourceNode.onended = null; // Importante: evitar que el evento 'onended' dispare lógica de fin de juego al detenerlo manualmente
        try {
            audioSourceNode.stop();
            audioSourceNode.disconnect();
        } catch(e) {
            // Ya estaba detenido o no iniciado
        }
        audioSourceNode = null;
    }
    
    // Resetear estado de pausa
    window.isPaused = false;
    window.isPauseTransitioning = false;
    const gameContainer = document.getElementById('game-container');
    if (gameContainer) gameContainer.classList.remove('paused');
    btnPauseGame.innerText = '⏸ Pausa / Reanudar (P)';
    
    // Asegurar que la zona de subida sea visible si queremos cambiar de canción
    if (typeof window.resetUploaderUI === 'function') {
        window.resetUploaderUI(true);
    }
    
    document.body.classList.remove('extreme-mode', 'flash-miss');
}

// Iniciar Partida
btnPlayGame.addEventListener('click', async () => {
    const statusEl = document.getElementById('status-text');

    if (!window.audioContext || !window.audioBuffer) {
        if (statusEl) statusEl.innerText = 'Primero carga un MP3 y genera un mapa.';
        return;
    }

    if (!Array.isArray(window.audioMap) || window.audioMap.length === 0) {
        if (statusEl) statusEl.innerText = 'No hay notas para jugar. Genera el mapa primero.';
        return;
    }
    btnPlayGame.classList.add('hidden');
    btnPauseGame.classList.remove('hidden');
    document.getElementById('status-text').innerText = '¡Juego en curso!';
    
    stopPreviousAudio();
    
    // Wait for the context to properly resume before continuing initialization
    if (window.audioContext.state === 'suspended') {
        try {
            await window.audioContext.resume();
        } catch(e) {}
    }
    
    // Limpiar teclas atascadas del reinicio o pausa anterior
    heldKeys.clear();
    
    score = 0;
    combo = 0;
    health = 50; 
    window.isPaused = false;
    window.isGameOver = false;
    particles = [];
    scoreDisplay.innerText = score;
    comboDisplay.innerText = combo;
    updateHealth(0); // init ui

    // Ocultar mensaje de dificultad al empezar
    const extremeMsg = document.getElementById('extreme-diff-msg');
    if (extremeMsg) extremeMsg.classList.add('hidden');
    
    // Hard-reset visual
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    if (window.audioMap) {
        window.audioMap.forEach(n => {
            n.active = true;
            n.scored = false;
            n.holdStarted = false;
            n.holdJudged = false;
            n.holdStartDiff = null;
        });
    }
    
    let fallSpeed = Number(window.fallSpeed);
    if (!Number.isFinite(fallSpeed) || fallSpeed <= 0) fallSpeed = 1.5;
    const leadInTime = (fallDuration / fallSpeed) / 1000;
    
    audioSourceNode = window.audioContext.createBufferSource();
    audioSourceNode.buffer = window.audioBuffer;
    
    // Configurar Analizador para Visualizer (con supresión de ruido)
    if (!analyser) {
        analyser = window.audioContext.createAnalyser();
        analyser.fftSize = 128; 
        analyser.smoothingTimeConstant = 0.85; // Suavizado para evitar brincos bruscos
        analyser.minDecibels = -85; // Supresión de ruido base (ignora sonidos muy débiles)
        bufferLength = analyser.frequencyBinCount;
        dataArray = new Uint8Array(bufferLength);
    }
    
    audioSourceNode.connect(analyser);
    
    if (!window.musicGainNode && window.audioContext) {
        window.musicGainNode = window.audioContext.createGain();
        window.musicGainNode.connect(window.audioContext.destination);
    }
    const volMusicInputEl = document.getElementById('vol-music');
    window.musicGainNode.gain.value = volMusicInputEl ? parseFloat(volMusicInputEl.value) : 1.0;
    
    analyser.connect(window.musicGainNode);
    
    // Calcular Multiplicador de Score (100,000 pts limit)
    const totalMapNotes = (window.audioMap && window.audioMap.length > 0) ? window.audioMap.length : 1;
    window.pointsPerNote = 100000 / totalMapNotes;

    const redBg = document.getElementById('red-bg-overlay');
    if (redBg) redBg.classList.remove('expand-center');

    // EXTREME MODE BACKGROUND CHECK (Ahora solo para >5000 junto con las manchas)
    if (window.audioMap && window.audioMap.length > 5000) {
        document.body.classList.add('extreme-mode');
    } else {
        document.body.classList.remove('extreme-mode');
    }

    if (window.audioMap && window.audioMap.length > 5000) {
        if (redBg) {
            redBg.offsetWidth; /* trigger reflow */
            redBg.classList.add('expand-center');
        }

        const luckMsg = document.getElementById('luck-msg');
        if (luckMsg) {
            luckMsg.classList.remove('hidden');
            luckMsg.style.animation = 'none';
            luckMsg.offsetHeight; /* trigger reflow */
            luckMsg.style.animation = null;
            setTimeout(() => {
                luckMsg.classList.add('hidden');
            }, 3200);
        }
    }

    // Critical fix: grab exactly one hardware time measurement and base everything off it.
    const startHardwareTime = window.audioContext.currentTime;
    audioSourceNode.start(startHardwareTime + leadInTime);
    startTime = startHardwareTime + leadInTime;
    
    window.isPlaying = true;
    window.isGameOver = false;
    
    // Reset Counters
    score = 0; combo = 0; health = 50;
    countPerfect = 0; countGreat = 0; countOk = 0; countMiss = 0; maxCombo = 0;
    scoreDisplay.innerText = "0";
    comboDisplay.innerText = "0";
    updateHealth(0);
    document.getElementById('results-screen').classList.add('hidden');
    
    resizeCanvas();
    requestAnimationFrame(drawGame);
    requestAnimationFrame(drawVisualizer);

    audioSourceNode.onended = () => {
        if (window.isGameOver) return; 

        // Forzar resolución de notas pendientes al terminar el audio
        const endTime = window.audioContext.currentTime - startTime;
        if (Array.isArray(window.audioMap)) {
            for (const note of window.audioMap) {
                if (!note || !note.active) continue;

                const isHold = (note.type === 'hold' || (typeof note.endTime === 'number' && Number.isFinite(note.endTime)));

                if (isHold) {
                    if (note.holdStarted && !note.holdJudged) {
                        const remaining = note.endTime - endTime;
                        if (remaining <= 0.15) {
                            note.holdJudged = true;
                            note.active = false;
                            const diff = (typeof note.holdStartDiff === 'number' && Number.isFinite(note.holdStartDiff))
                                ? note.holdStartDiff
                                : 0.15;
                            applyJudgement(diff, note.col, { showText: false, spawnFx: false, applyHealth: false });
                        } else {
                            note.holdJudged = true;
                            note.active = false;
                            countMiss++;
                            combo = 0;
                        }
                    } else if (!note.scored) {
                        note.scored = true;
                        note.holdJudged = true;
                        note.active = false;
                        countMiss++;
                        combo = 0;
                    }
                } else if (!note.scored) {
                    note.scored = true;
                    note.active = false;
                    countMiss++;
                    combo = 0;
                }
            }
            comboDisplay.innerText = combo;
            scoreDisplay.innerText = score;
        }

        window.isPlaying = false;

        // Mostrar Pantalla de Resultados
        setTimeout(() => showResults(), 1000);
    };
});

window.isPauseTransitioning = false;
async function togglePause() {
    if (!window.isPlaying || window.isGameOver || window.isPauseTransitioning) return;
    
    window.isPauseTransitioning = true;
    const gameContainer = document.getElementById('game-container');
    
    try {
        if (window.isPaused) {
            await window.audioContext.resume();
            btnPauseGame.innerText = '⏸ Pausa / Reanudar (P)';
            window.isPaused = false;
            gameContainer.classList.remove('paused');
            requestAnimationFrame(drawGame);
            requestAnimationFrame(drawVisualizer);
            document.getElementById('status-text').innerText = '¡Juego en curso!';
        } else {
            await window.audioContext.suspend();
            btnPauseGame.innerText = '▶ Reanudar (P)';
            window.isPaused = true;
            gameContainer.classList.add('paused');
            document.getElementById('status-text').innerText = 'JUEGO PAUSADO';
        }
    } catch(e) {
        console.error("Pause failure", e);
    } finally {
        window.isPauseTransitioning = false;
    }
}
btnPauseGame.addEventListener('click', togglePause);

// Tab and window swapping will auto-pause exactly out-of-focus
window.addEventListener('blur', () => {
    if (window.isPlaying && !window.isPaused && !window.isGameOver && !window.isPauseTransitioning) {
        togglePause();
    }
});

// Manejo de Inputs (Hit Detection y GHOST TAPPING)
window.addEventListener('keydown', e => {
    if (e.repeat) return; 

    if (activeBindCol !== -1) {
        e.preventDefault();
        window.userKeys[activeBindCol] = e.code;
        let shortName = e.code.replace('Key', '').replace('Arrow', '');
        if (!shortName || shortName.length > 5) shortName = e.key.toUpperCase().substring(0,3);
        keyBindBtns[activeBindCol].innerText = shortName;
        keyBindBtns[activeBindCol].classList.remove('waiting');
        activeBindCol = -1;
        return;
    }
    
    if (!window.isPlaying && !btnPlayGame.classList.contains('hidden') && e.code === 'Space') {
        e.preventDefault();
        btnPlayGame.click();
        return;
    }
    
    if (window.isPlaying && !window.isGameOver && (e.code === 'Escape' || e.code === 'KeyP' || e.key.toLowerCase() === 'p')) {
        togglePause();
        return;
    }
    
    if (window.isPaused || !window.isPlaying || window.isGameOver) return; 
    
    let col = window.userKeys.indexOf(e.code);
    if (col === -1) {
        const arrowIdx = ['ArrowLeft', 'ArrowDown', 'ArrowUp', 'ArrowRight'].indexOf(e.code);
        if (arrowIdx !== -1) col = arrowIdx;
    }
    const keyIndex = e.code;
    
    if (col !== -1 && !heldKeys.has(keyIndex)) {
        heldKeys.add(keyIndex);
        checkHit(col);
    }
});

window.addEventListener('keyup', e => {
    const keyIndex = e.code;
    let col = window.userKeys.indexOf(e.code);
    if (col === -1) {
        const arrowIdx = ['ArrowLeft', 'ArrowDown', 'ArrowUp', 'ArrowRight'].indexOf(e.code);
        if (arrowIdx !== -1) col = arrowIdx;
    }

    if (heldKeys.has(keyIndex)) {
        heldKeys.delete(keyIndex);
    }
});


function getTimingFeedback(diff) {
    if (diff <= 0.08) return { css: 'feedback-perfect', tier: 'perfect' };
    if (diff <= 0.14) return { css: 'feedback-good', tier: 'great' };
    if (diff <= 0.20) return { css: 'feedback-good', tier: 'ok' };
    return { css: 'feedback-miss', tier: 'bad' };
}

function applyJudgement(diff, col, options = {}) {
    const showText = options.showText !== false;
    const spawnFx = options.spawnFx !== false;
    const applyHealth = options.applyHealth !== false;

    let pText = '';
    let pClass = '';

    if (diff <= 0.08) {
        score += window.pointsPerNote;
        combo++;
        countPerfect++;
        pText = 'PERFECT'; pClass = 'feedback-perfect';
        if (spawnFx) spawnParticles(col * colWidth + colWidth / 2, hitZoneY, colorMap[col], splashStyle);
        if (applyHealth) updateHealth(2);
    } else if (diff <= 0.14) {
        score += window.pointsPerNote * 0.8;
        combo++;
        countGreat++;
        pText = 'GREAT'; pClass = 'feedback-good';
        if (spawnFx && (splashStyle === 'stars' || splashStyle === 'sparks')) spawnParticles(col * colWidth + colWidth / 2, hitZoneY, colorMap[col], splashStyle);
        if (applyHealth) updateHealth(1);
    } else if (diff <= 0.20) {
        score += window.pointsPerNote * 0.5;
        combo++;
        countOk++;
        pText = 'OK'; pClass = 'feedback-good';
        if (applyHealth) updateHealth(0.5);
    } else {
        countMiss++;
        combo = 0;
        pText = 'BAD'; pClass = 'feedback-miss';
        if (applyHealth) updateHealth(-5);
    }

    if (combo > maxCombo) maxCombo = combo;

    scoreDisplay.innerText = Math.round(score);
    comboDisplay.innerText = combo;
    if (showText) showFeedback(pText, pClass);

    return { text: pText, css: pClass };
}

function checkHit(columnClicked) {
    if (!window.isPlaying || window.isGameOver) return;
    
    const currentTime = window.audioContext.currentTime - startTime;
    const hitWindow = 0.25; 

    let closestNote = null;
    let closestDiff = Infinity;

    for (let i = 0; i < window.audioMap.length; i++) {
        let note = window.audioMap[i];
        // Nota viva en esa columna, que no haya marcado
        if (note.active && !note.scored && note.col === columnClicked) {
            let diff = Math.abs(note.time - currentTime);
            if (diff < closestDiff && (note.time - currentTime > -0.25)) {
                closestDiff = diff;
                closestNote = note;
            }
        }
    }

    if (closestNote && closestDiff <= hitWindow) {
        const isHold = (closestNote.type === 'hold' || (typeof closestNote.endTime === 'number' && Number.isFinite(closestNote.endTime)));

        if (isHold) {
            closestNote.scored = true;
            closestNote.holdStarted = true;
            closestNote.holdJudged = false;
            closestNote.holdStartDiff = closestDiff;

            const timing = getTimingFeedback(closestDiff);
            showFeedback('HOLD', timing.css);
            if (timing.tier === 'perfect' || timing.tier === 'great') {
                spawnParticles(closestNote.col * colWidth + colWidth / 2, hitZoneY, colorMap[closestNote.col], splashStyle);
            }
            return;
        }

        closestNote.active = false;
        closestNote.scored = true;
        applyJudgement(closestDiff, closestNote.col, { showText: true, spawnFx: true });

    } else {
        // GHOST TAPPING
        countMiss++;
        combo = 0;
        comboDisplay.innerText = combo;
        showFeedback('MISS', 'feedback-miss');
        updateHealth(-10);
    }
}

let feedbackTimeout;
function showFeedback(text, cssClass) {
    if (!hitFeedback) return;
    
    hitFeedback.innerText = text;
    hitFeedback.className = 'feedback-text ' + cssClass;
    void hitFeedback.offsetWidth;
    hitFeedback.classList.add('show');
    
    clearTimeout(feedbackTimeout);
    feedbackTimeout = setTimeout(() => {
        hitFeedback.classList.remove('show');
    }, 500);
}

// RESULTADOS FINALES Y RANGOS
function showResults() {
    const totalNotes = window.audioMap.length;
    
    // Cálculo de precisión (Acorde al plan)
    const accuracy = totalNotes > 0
        ? ((countPerfect * 1.0 + countGreat * 0.8 + countOk * 0.5) / totalNotes) * 100
        : 0;
    
    let rank = 'D';
    let rankClass = 'rank-D';
    
    // Rango P (Full Perfect)
    if (totalNotes > 0 && countPerfect === totalNotes) {
        rank = 'P'; rankClass = 'rank-P';
    } else if (accuracy >= 95) {
        rank = 'S'; rankClass = 'rank-S';
    } else if (accuracy >= 85) {
        rank = 'A'; rankClass = 'rank-A';
    } else if (accuracy >= 70) {
        rank = 'B'; rankClass = 'rank-B';
    } else if (accuracy >= 50) {
        rank = 'C'; rankClass = 'rank-C';
    }
    
    // Poblar DOM
    document.getElementById('result-rank').innerText = rank;
    document.getElementById('result-rank').className = 'result-rank ' + rankClass;
    document.getElementById('res-perfect').innerText = countPerfect;
    document.getElementById('res-great').innerText = countGreat;
    document.getElementById('res-ok').innerText = countOk;
    document.getElementById('res-miss').innerText = countMiss;
    document.getElementById('res-max-combo').innerText = maxCombo;
    document.getElementById('res-score').innerText = Math.round(score);
    
    document.getElementById('results-screen').classList.remove('hidden');
    
    // Al finalizar, permitir volver a jugar o subir otra
    btnPlayGame.innerText = 'Rejugar';
    btnPlayGame.classList.remove('hidden');
    btnPauseGame.classList.add('hidden');
}

// Botones de Resultados
document.getElementById('btn-results-retry').addEventListener('click', () => {
    document.getElementById('results-screen').classList.add('hidden');
    btnPlayGame.click(); // Dispara la lógica de inicio que ya resetea todo
});

document.getElementById('btn-results-close').addEventListener('click', () => {
    document.getElementById('results-screen').classList.add('hidden');
    document.body.classList.remove('extreme-mode', 'flash-miss'); // Restaurar azul al cerrar resultados
    // Mostrar la zona de subida de nuevo al cerrar resultados
    if (typeof window.resetUploaderUI === 'function') {
        window.resetUploaderUI(true);
    }
});


// BARRAS DE FONDO SIMÉTRICAS (TOTAL BACKGROUND VISUALIZER)
function drawVisualizer() {
    if (!showVisualizer || !window.isPlaying || window.isPaused || window.isGameOver) return;
    
    requestAnimationFrame(drawVisualizer);
    analyser.getByteFrequencyData(dataArray);
    
    vCtx.clearRect(0, 0, visualizerCanvas.width, visualizerCanvas.height);
    
    // Dibujo Simétrico: Barras desde el centro hacia afuera
    const halfWidth = visualizerCanvas.width / 2;
    const barWidth = halfWidth / (bufferLength * 0.8); // Ajustar para cubrir mejor
    let barHeight;
    
    for (let i = 0; i < bufferLength; i++) {
        // --- SUPRESIÓN DE RUIDO MANUAL ---
        // Si el valor es muy bajo (ruido de fondo), lo forzamos a 0
        let val = dataArray[i];
        if (val < 15) val = 0; 
        else val = (val - 15) * 1.1; // Re-escalar para mantener la fuerza
        
        barHeight = (val / 255) * visualizerCanvas.height * 0.45;
        
        const gradient = vCtx.createLinearGradient(0, visualizerCanvas.height, 0, visualizerCanvas.height - barHeight);
        gradient.addColorStop(0, 'rgba(99, 102, 241, 0.05)'); 
        gradient.addColorStop(0.5, 'rgba(168, 85, 247, 0.2)');
        gradient.addColorStop(1, 'rgba(236, 72, 153, 0.5)'); 
        vCtx.fillStyle = gradient;

        // Derecha
        vCtx.fillRect(halfWidth + (i * barWidth), visualizerCanvas.height - barHeight, barWidth - 1, barHeight);
        // Izquierda (Espejo)
        vCtx.fillRect(halfWidth - (i * barWidth) - barWidth, visualizerCanvas.height - barHeight, barWidth - 1, barHeight);
    }
}
