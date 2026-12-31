const socket = io();
const urlParams = new URLSearchParams(window.location.search);
const roomId = urlParams.get('room') || 'game1';
const secretKey = urlParams.get('key') || '';

let myColor = 'spectator';
let isAdmin = false;
let chess = new Chess();
let stockfish = null;

let scene, camera, renderer, controls;
let boardGroup = new THREE.Group();
let piecesGroup = new THREE.Group();
let fxGroup = new THREE.Group();
let highlightsGroup = new THREE.Group();
let hintGroup = new THREE.Group();

const squareMeshes = {};
const pieceMeshMap = {}; // Карта текущих живых фигур на клетках: { 'e2': mesh }
let selectedSquare = null;
const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

// Массивы активных 3D-анимаций и спецэффектов
const activeAnimations = [];
const neonStrips = [];
let neonLight1, neonLight2;
let cameraShake = 0;

// ==========================================
// 0. ЗВУКОВОЙ ДВИЖОК И ФОНОВАЯ МУЗЫКА
// ==========================================
let audioCtx = null;
let musicPlaying = false;
let musicInterval = null;
let musicStep = 0;

function ensureAudio() {
    if (!audioCtx) {
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (audioCtx.state === 'suspended') {
        audioCtx.resume();
    }
}

function playSelectSound() {
    ensureAudio();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(540, audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(720, audioCtx.currentTime + 0.06);
    gain.gain.setValueAtTime(0.08, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.06);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.06);
}

function playMoveSound() {
    ensureAudio();
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(195, now);
    osc.frequency.exponentialRampToValueAtTime(60, now + 0.12);
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
}

function playCaptureSound() {
    ensureAudio();
    const now = audioCtx.currentTime;

    // 1. Глубокий мощный удар
    const punchOsc = audioCtx.createOscillator();
    const punchGain = audioCtx.createGain();
    punchOsc.type = 'sine';
    punchOsc.frequency.setValueAtTime(175, now);
    punchOsc.frequency.exponentialRampToValueAtTime(34, now + 0.28);
    punchGain.gain.setValueAtTime(0.65, now);
    punchGain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    punchOsc.connect(punchGain);
    punchGain.connect(audioCtx.destination);
    punchOsc.start(now);
    punchOsc.stop(now + 0.3);

    // 2. Искристый треск удара
    const bufferSize = audioCtx.sampleRate * 0.11;
    const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.25));
    }
    const noise = audioCtx.createBufferSource();
    noise.buffer = buffer;
    const filter = audioCtx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1400;
    const noiseGain = audioCtx.createGain();
    noiseGain.gain.setValueAtTime(0.45, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.01, now + 0.11);
    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(audioCtx.destination);
    noise.start(now);

    // 3. Хрустальный перезвон исчезновения фигуры
    [523.25, 659.25, 783.99, 1046.50].forEach((freq, idx) => {
        const chime = audioCtx.createOscillator();
        const cGain = audioCtx.createGain();
        chime.type = 'sine';
        chime.frequency.setValueAtTime(freq, now + idx * 0.035);
        cGain.gain.setValueAtTime(0.09, now + idx * 0.035);
        cGain.gain.exponentialRampToValueAtTime(0.0005, now + 0.55 + idx * 0.035);
        chime.connect(cGain);
        cGain.connect(audioCtx.destination);
        chime.start(now + idx * 0.035);
        chime.stop(now + 0.58 + idx * 0.035);
    });
}

function playCheckSound() {
    ensureAudio();
    const now = audioCtx.currentTime;
    [440, 587.33].forEach((freq, i) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + i * 0.14);
        gain.gain.setValueAtTime(0.24, now + i * 0.14);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.14 + 0.26);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now + i * 0.14);
        osc.stop(now + i * 0.14 + 0.28);
    });
}

function playGameOverSound() {
    ensureAudio();
    const now = audioCtx.currentTime;
    [261.63, 329.63, 392.00, 523.25, 659.25, 783.99].forEach((freq, i) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + i * 0.1);
        gain.gain.setValueAtTime(0.16, now + i * 0.1);
        gain.gain.exponentialRampToValueAtTime(0.0005, now + i * 0.1 + 1.3);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now + i * 0.1);
        osc.stop(now + i * 0.1 + 1.35);
    });
}

function toggleBackgroundMusic() {
    ensureAudio();
    const btn = document.getElementById('btn-music');
    if (musicPlaying) {
        musicPlaying = false;
        clearInterval(musicInterval);
        btn.textContent = 'Музыка: Выкл';
        btn.classList.remove('active');
    } else {
        musicPlaying = true;
        btn.textContent = 'Музыка: Вкл';
        btn.classList.add('active');
        const melody = [
            220.00, 261.63, 329.63, 440.00, 392.00, 329.63,
            174.61, 220.00, 261.63, 349.23, 329.63, 261.63,
            261.63, 329.63, 392.00, 523.25, 493.88, 392.00,
            196.00, 246.94, 293.66, 392.00, 349.23, 293.66
        ];
        musicStep = 0;
        playMusicNote(melody[0]);
        musicInterval = setInterval(() => {
            if (!musicPlaying) return;
            musicStep = (musicStep + 1) % melody.length;
            playMusicNote(melody[musicStep]);
        }, 680);
    }
}

function playMusicNote(freq) {
    if (!audioCtx || !musicPlaying) return;
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.045, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.0005, now + 1.2);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 1.25);
}

// ==========================================
// 1. ПОДКЛЮЧЕНИЕ И ОБНОВЛЕНИЕ ДОСКИ С АНИМАЦИЕЙ
// ==========================================
socket.emit('joinRoom', { roomId, secretKey });

socket.on('init', (data) => {
    myColor = data.color;
    isAdmin = data.isAdmin;
    chess.load(data.fen);

    const roleEl = document.getElementById('player-role');
    if (myColor === 'w') roleEl.textContent = 'Вы: Белые';
    else if (myColor === 'b') roleEl.textContent = 'Вы: Чёрные';
    else roleEl.textContent = 'Наблюдатель';

    const isPortrait = window.innerHeight > window.innerWidth;
    const dist = isPortrait ? 12.8 : 9.8;
    const height = isPortrait ? 11.8 : 9.2;

    if (myColor === 'b') {
        camera.position.set(0, height, -dist);
    } else {
        camera.position.set(0, height, dist);
    }
    controls.update();

    if (isAdmin) {
        document.getElementById('secret-panel').classList.remove('hidden');
        initStockfish();
    }

    rebuildAllPieces();
    updateTurnUI();
});

socket.on('playerCount', (count) => {
    document.getElementById('players-online').textContent = `${count}/2`;
});

socket.on('boardUpdate', (data) => {
    chess.load(data.fen);
    selectedSquare = null;
    clearHighlights();
    clearHint();
    updateTurnUI();

    // Если это сброс партии (Новая игра) — расставляем все фигуры заново
    if (!data.lastMove) {
        rebuildAllPieces();
        document.getElementById('game-over-modal').classList.add('hidden');
        return;
    }

    const { from, to, captured } = data.lastMove;
    highlightSquare(from, 0xfbc02d, 0.38);
    highlightSquare(to, 0xfbc02d, 0.48);

    // 1. АНИМАЦИЯ СБИТОЙ ФИГУРЫ (ПАДЕНИЕ + ИСКРЫ + РАСТВОРЕНИЕ)
    const victimMesh = pieceMeshMap[to];
    if (victimMesh && captured) {
        delete pieceMeshMap[to];
        animateCapturedPiece(victimMesh, from, to);
        cameraShake = 0.16; // Лёгкая вибрация камеры от удара
    } else if (victimMesh) {
        // На случай взятия на проходе или нестандартной ситуации
        piecesGroup.remove(victimMesh);
        delete pieceMeshMap[to];
    }

    // 2. ПЛАВНЫЙ ПОЛЁТ И ПРЫЖОК АТАКУЮЩЕЙ ФИГУРЫ
    const movingMesh = pieceMeshMap[from];
    if (movingMesh) {
        delete pieceMeshMap[from];
        pieceMeshMap[to] = movingMesh;
        movingMesh.userData.square = to;
        animateMovePiece(movingMesh, from, to, Boolean(captured));
    } else {
        rebuildAllPieces();
    }

    // Синхронизация превращения пешки или рокировки после завершения анимации
    setTimeout(() => {
        syncSpecialMoves();
    }, 450);

    // 3. ЗВУКИ И АНИМАЦИЯ ПОРАЖЕНИЯ КОРОЛЯ ПРИ МАТЕ
    if (data.isGameOver) {
        playGameOverSound();
        if (data.isCheckmate) {
            const losingColor = chess.turn(); // Чей сейчас ход — тот получил мат
            animateKingDefeat(losingColor);
        }
    } else if (data.inCheck) {
        playCheckSound();
    } else if (data.isCapture) {
        playCaptureSound();
    } else {
        playMoveSound();
    }

    if (data.isGameOver) {
        setTimeout(() => {
            const modal = document.getElementById('game-over-modal');
            const title = document.getElementById('game-over-title');
            const desc = document.getElementById('game-over-desc');
            modal.classList.remove('hidden');

            if (data.isCheckmate) {
                title.textContent = 'Шах и мат!';
                desc.textContent = chess.turn() === 'w' ? 'Победили чёрные!' : 'Победили белые!';
            } else {
                title.textContent = 'Ничья';
                desc.textContent = 'Партия завершилась вничью.';
            }
        }, 1200);
    }
});

function updateTurnUI() {
    const turnEl = document.getElementById('turn-indicator');
    turnEl.textContent = chess.turn() === 'w' ? 'Ход белых' : 'Ход чёрных';
    if (chess.in_check()) {
        turnEl.textContent += ' (ШАХ!)';
    }
}

// ==========================================
// 2. 3D-СЦЕНА И ПЕРЕЛИВАЮЩАЯСЯ НЕОНОВАЯ РАМКА ДОСКИ
// ==========================================
function init3D() {
    const container = document.getElementById('canvas-container');
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b0d13);
    scene.fog = new THREE.FogExp2(0x0b0d13, 0.022);

    camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 100);
    camera.position.set(0, 11, 11);

    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    controls = new THREE.OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.maxPolarAngle = Math.PI / 2.1;
    controls.minDistance = 6;
    controls.maxDistance = 22;

    // Основное освещение
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.55);
    scene.add(ambientLight);

    const dirLight = new THREE.DirectionalLight(0xfff5e4, 0.9);
    dirLight.position.set(6, 15, 8);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.width = 1024;
    dirLight.shadow.mapSize.height = 1024;
    scene.add(dirLight);

    // Динамические цветные огни, подсвечивающие фигуры от переливающейся рамки
    neonLight1 = new THREE.PointLight(0x00ffff, 1.1, 16);
    neonLight1.position.set(-4.8, 1.5, -4.8);
    scene.add(neonLight1);

    neonLight2 = new THREE.PointLight(0xff00ff, 1.1, 16);
    neonLight2.position.set(4.8, 1.5, 4.8);
    scene.add(neonLight2);

    buildBoard();
    scene.add(boardGroup);
    scene.add(highlightsGroup);
    scene.add(hintGroup);
    scene.add(piecesGroup);
    scene.add(fxGroup);

    window.addEventListener('resize', onWindowResize);
    setupTouchAndClick();

    animate();
}

function buildBoard() {
    // Основание доски из тёмного полированного обсидиана / дерева
    const frameGeo = new THREE.BoxGeometry(8.9, 0.42, 8.9);
    const frameMat = new THREE.MeshStandardMaterial({
        color: 0x161922,
        roughness: 0.25,
        metalness: 0.6
    });
    const frame = new THREE.Mesh(frameGeo, frameMat);
    frame.position.y = -0.26;
    frame.receiveShadow = true;
    boardGroup.add(frame);

    // Внешний золотой ободок вокруг клеток
    const innerGoldGeo = new THREE.BoxGeometry(8.16, 0.14, 8.16);
    const innerGoldMat = new THREE.MeshStandardMaterial({
        color: 0xffd54f,
        roughness: 0.2,
        metalness: 0.85
    });
    const innerGold = new THREE.Mesh(innerGoldGeo, innerGoldMat);
    innerGold.position.y = -0.04;
    boardGroup.add(innerGold);

    // 4 СВЕТЯЩИЕСЯ НЕОНОВЫЕ ПОЛОСЫ ПО КРАЯМ ДОСКИ (ПЕРЕЛИВАНИЕ ЦВЕТОВ RGB)
    const stripConfigs = [
        { w: 9.05, h: 0.16, d: 0.14, x: 0, y: -0.18, z: 4.46 },  // Передний край
        { w: 9.05, h: 0.16, d: 0.14, x: 0, y: -0.18, z: -4.46 }, // Задний край
        { w: 0.14, h: 0.16, d: 9.05, x: 4.46, y: -0.18, z: 0 },  // Правый край
        { w: 0.14, h: 0.16, d: 9.05, x: -4.46, y: -0.18, z: 0 }  // Левый край
    ];

    stripConfigs.forEach((cfg, idx) => {
        const geo = new THREE.BoxGeometry(cfg.w, cfg.h, cfg.d);
        const mat = new THREE.MeshBasicMaterial({ color: 0x00ffff });
        const strip = new THREE.Mesh(geo, mat);
        strip.position.set(cfg.x, cfg.y, cfg.z);
        strip.userData.phase = idx * 0.25;
        neonStrips.push(strip);
        boardGroup.add(strip);
    });

    // Клетки доски (мрамор и тёмное дерево с лёгким глянцем)
    const lightMat = new THREE.MeshStandardMaterial({ color: 0xf0e2c8, roughness: 0.22, metalness: 0.1 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x4e342e, roughness: 0.28, metalness: 0.15 });
    const tileGeo = new THREE.BoxGeometry(1, 0.1, 1);

    for (let rank = 0; rank < 8; rank++) {
        for (let file = 0; file < 8; file++) {
            const isLight = (rank + file) % 2 === 0;
            const tile = new THREE.Mesh(tileGeo, isLight ? lightMat : darkMat);
            const x = file - 3.5;
            const z = rank - 3.5;
            tile.position.set(x, 0, z);
            tile.receiveShadow = true;

            const sqName = FILES[file] + (8 - rank);
            tile.userData = { square: sqName };
            squareMeshes[sqName] = tile;
            boardGroup.add(tile);
        }
    }
}

function createPieceMesh(type, color) {
    const isWhite = color === 'w';
    // Клонируем материал для каждой фигуры, чтобы при исчезновении она растворялась индивидуально
    const mat = new THREE.MeshStandardMaterial({
        color: isWhite ? 0xfafafa : 0x22262e,
        roughness: 0.2,
        metalness: 0.25,
        transparent: true,
        opacity: 1.0
    });

    const group = new THREE.Group();
    let points = [];
    if (type === 'p') {
        points = [[0,0], [0.32,0], [0.32,0.1], [0.22,0.2], [0.14,0.55], [0.22,0.65], [0.18,0.85], [0,0.9]];
    } else if (type === 'r') {
        points = [[0,0], [0.36,0], [0.36,0.12], [0.26,0.25], [0.22,0.85], [0.32,0.95], [0.32,1.1], [0.22,1.1], [0.22,1.0], [0,1.0]];
    } else if (type === 'n') {
        points = [[0,0], [0.36,0], [0.36,0.12], [0.24,0.25], [0.2,0.65], [0.28,0.95], [0.12,1.2], [0,1.15]];
    } else if (type === 'b') {
        points = [[0,0], [0.36,0], [0.36,0.12], [0.24,0.25], [0.16,0.85], [0.24,1.05], [0.12,1.3], [0,1.38]];
    } else if (type === 'q') {
        points = [[0,0], [0.4,0], [0.4,0.14], [0.28,0.28], [0.18,1.1], [0.3,1.35], [0.18,1.5], [0,1.58]];
    } else if (type === 'k') {
        points = [[0,0], [0.42,0], [0.42,0.14], [0.28,0.28], [0.18,1.2], [0.32,1.45], [0.22,1.6], [0,1.65]];
    }

    const lathePoints = points.map(p => new THREE.Vector2(p[0], p[1]));
    const bodyGeo = new THREE.LatheGeometry(lathePoints, 24);
    const body = new THREE.Mesh(bodyGeo, mat);
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    if (type === 'k') {
        const vBar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, 0.06), mat);
        vBar.position.y = 1.75;
        const hBar = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.06, 0.06), mat);
        hBar.position.y = 1.78;
        group.add(vBar, hBar);
    }

    group.userData.material = mat;
    group.userData.type = type;
    group.userData.color = color;
    return group;
}

function sqToCoords(sq) {
    const file = FILES.indexOf(sq[0]);
    const rank = 8 - parseInt(sq[1], 10);
    return { x: file - 3.5, z: rank - 3.5 };
}

function rebuildAllPieces() {
    while (piecesGroup.children.length > 0) {
        piecesGroup.remove(piecesGroup.children[0]);
    }
    for (const key in pieceMeshMap) {
        delete pieceMeshMap[key];
    }

    const board = chess.board();
    for (let rank = 0; rank < 8; rank++) {
        for (let file = 0; file < 8; file++) {
            const piece = board[rank][file];
            if (piece) {
                const mesh = createPieceMesh(piece.type, piece.color);
                const sqName = FILES[file] + (8 - rank);
                mesh.position.set(file - 3.5, 0.05, rank - 3.5);
                mesh.userData.square = sqName;
                piecesGroup.add(mesh);
                pieceMeshMap[sqName] = mesh;
            }
        }
    }
}

// Синхронизация превращения пешки в ферзя или ладьи при рокировке
function syncSpecialMoves() {
    const board = chess.board();
    for (let rank = 0; rank < 8; rank++) {
        for (let file = 0; file < 8; file++) {
            const piece = board[rank][file];
            const sqName = FILES[file] + (8 - rank);
            const existing = pieceMeshMap[sqName];

            if (!piece && existing) {
                piecesGroup.remove(existing);
                delete pieceMeshMap[sqName];
            } else if (piece && (!existing || existing.userData.type !== piece.type || existing.userData.color !== piece.color)) {
                if (existing) piecesGroup.remove(existing);
                const mesh = createPieceMesh(piece.type, piece.color);
                mesh.position.set(file - 3.5, 0.05, rank - 3.5);
                mesh.userData.square = sqName;
                piecesGroup.add(mesh);
                pieceMeshMap[sqName] = mesh;
            }
        }
    }
}

// ==========================================
// 3. СПЕЦЭФФЕКТЫ: ПАДЕНИЕ, ИСЧЕЗНОВЕНИЕ И УДАР
// ==========================================

// Плавный полёт атакующей фигуры по дуге
function animateMovePiece(mesh, fromSq, toSq, isAttack) {
    const start = { x: mesh.position.x, z: mesh.position.z };
    const end = sqToCoords(toSq);
    const duration = 0.35; // секунды
    let elapsed = 0;

    activeAnimations.push({
        update(dt) {
            elapsed += dt;
            const t = Math.min(elapsed / duration, 1);
            // Плавное ускорение и торможение
            const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

            mesh.position.x = start.x + (end.x - start.x) * ease;
            mesh.position.z = start.z + (end.z - start.z) * ease;
            // Высота дуги прыжка (выше при атаке)
            const jumpHeight = isAttack ? 1.45 : 0.65;
            mesh.position.y = 0.05 + Math.sin(t * Math.PI) * jumpHeight;

            if (t >= 1) {
                mesh.position.set(end.x, 0.05, end.z);
                return false; // Анимация завершена
            }
            return true;
        }
    });
}

// Падение сбитой фигуры набок, отлёт от удара и растворение в воздухе
function animateCapturedPiece(mesh, attackerFromSq, victimSq) {
    const fromPos = sqToCoords(attackerFromSq);
    const toPos = sqToCoords(victimSq);

    // Направление удара
    let dx = toPos.x - fromPos.x;
    let dz = toPos.z - fromPos.z;
    const len = Math.hypot(dx, dz) || 1;
    dx /= len;
    dz /= len;

    // Взрыв золотых и огненных искр на месте удара
    spawnCaptureBurst(toPos.x, toPos.z);

    // Ось опрокидывания перпендикулярна направлению удара
    const fallAxis = new THREE.Vector3(dz, 0, -dx).normalize();
    const startPos = mesh.position.clone();
    const duration = 0.95;
    let elapsed = 0;

    activeAnimations.push({
        update(dt) {
            elapsed += dt;
            const t = Math.min(elapsed / duration, 1);

            // Фигура отлетает назад по направлению удара и падает набок на 90 градусов
            const pushDist = 0.65 * (1 - Math.pow(1 - t, 3));
            mesh.position.x = startPos.x + dx * pushDist;
            mesh.position.z = startPos.z + dz * pushDist;
            mesh.position.y = 0.05 + Math.sin(t * Math.PI) * 0.35;

            // Поворот падения
            const angle = Math.min(t * 1.4, 1) * (Math.PI / 2);
            mesh.setRotationFromAxisAngle(fallAxis, angle);

            // Во второй половине анимации фигура красиво растворяется и уменьшается
            if (t > 0.45) {
                const fadeT = (t - 0.45) / 0.55;
                mesh.userData.material.opacity = 1 - fadeT;
                const scale = 1 - fadeT * 0.35;
                mesh.scale.set(scale, scale, scale);
            }

            if (t >= 1) {
                piecesGroup.remove(mesh);
                return false;
            }
            return true;
        }
    });
}

// Эффект поражения проигравшего короля при Шахе и Мате (падает на бок и светится красным)
function animateKingDefeat(losingColor) {
    for (const sq in pieceMeshMap) {
        const mesh = pieceMeshMap[sq];
        if (mesh.userData.type === 'k' && mesh.userData.color === losingColor) {
            const fallAxis = new THREE.Vector3(1, 0, 0.4).normalize();
            let elapsed = 0;
            const duration = 0.9;

            // Красная вспышка поражения вокруг короля
            spawnCaptureBurst(mesh.position.x, mesh.position.z, 0xff1744);
            mesh.userData.material.emissive = new THREE.Color(0x880000);

            activeAnimations.push({
                update(dt) {
                    elapsed += dt;
                    const t = Math.min(elapsed / duration, 1);
                    const ease = 1 - Math.pow(1 - t, 3);
                    mesh.setRotationFromAxisAngle(fallAxis, ease * (Math.PI / 2));
                    mesh.position.y = 0.05 + ease * 0.25;
                    return t < 1;
                }
            });
            break;
        }
    }
}

// Вспышка света, ударная волна и разлетающиеся частицы при взятии фигуры
function spawnCaptureBurst(x, z, customColor) {
    const color = customColor || 0xffab00;

    // 1. Расходящееся световое кольцо ударной волны
    const ringGeo = new THREE.RingGeometry(0.15, 0.32, 32);
    const ringMat = new THREE.MeshBasicMaterial({
        color: color,
        transparent: true,
        opacity: 0.95,
        side: THREE.DoubleSide
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, 0.09, z);
    fxGroup.add(ring);

    // 2. 18 светящихся частиц-искр
    const particles = [];
    const pGeo = new THREE.SphereGeometry(0.055, 8, 8);
    for (let i = 0; i < 18; i++) {
        const pMat = new THREE.MeshBasicMaterial({
            color: i % 2 === 0 ? 0xffea00 : 0xff3d00,
            transparent: true,
            opacity: 1
        });
        const p = new THREE.Mesh(pGeo, pMat);
        p.position.set(x, 0.45, z);
        const angle = (Math.PI * 2 * i) / 18 + Math.random() * 0.3;
        const speed = 1.6 + Math.random() * 2.2;
        p.userData.vel = new THREE.Vector3(
            Math.cos(angle) * speed,
            2.2 + Math.random() * 2.0,
            Math.sin(angle) * speed
        );
        fxGroup.add(p);
        particles.push(p);
    }

    let elapsed = 0;
    const duration = 0.65;

    activeAnimations.push({
        update(dt) {
            elapsed += dt;
            const t = Math.min(elapsed / duration, 1);

            // Расширение ударной волны
            const s = 1 + t * 3.8;
            ring.scale.set(s, s, 1);
            ringMat.opacity = 1 - t;

            // Полёт искр с гравитацией
            particles.forEach(p => {
                p.position.addScaledVector(p.userData.vel, dt);
                p.userData.vel.y -= 7.5 * dt; // гравитация
                p.material.opacity = 1 - t;
                const ps = 1 - t * 0.6;
                p.scale.set(ps, ps, ps);
            });

            if (t >= 1) {
                fxGroup.remove(ring);
                particles.forEach(p => fxGroup.remove(p));
                return false;
            }
            return true;
        }
    });
}

// ==========================================
// 4. СЕНСОРНОЕ УПРАВЛЕНИЕ
// ==========================================
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let downPos = { x: 0, y: 0 };

function setupTouchAndClick() {
    const dom = renderer.domElement;
    dom.addEventListener('pointerdown', (e) => {
        ensureAudio();
        downPos = { x: e.clientX, y: e.clientY };
    });

    dom.addEventListener('pointerup', (e) => {
        const dist = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
        if (dist < 10) {
            processTap(e.clientX, e.clientY);
        }
    });
}

function processTap(clientX, clientY) {
    if (chess.turn() !== myColor || chess.isGameOver()) return;

    pointer.x = (clientX / window.innerWidth) * 2 - 1;
    pointer.y = -(clientY / window.innerHeight) * 2 + 1;

    raycaster.setFromCamera(pointer, camera);
    const intersects = raycaster.intersectObjects(boardGroup.children.concat(piecesGroup.children), true);

    if (intersects.length > 0) {
        let obj = intersects[0].object;
        while (obj && !obj.userData.square) {
            obj = obj.parent;
        }
        if (obj && obj.userData.square) {
            handleSquareClick(obj.userData.square);
        }
    }
}

function handleSquareClick(sq) {
    const piece = chess.get(sq);

    if (piece && piece.color === myColor) {
        selectedSquare = sq;
        playSelectSound();
        clearHighlights();
        highlightSquare(sq, 0x00e676, 0.65);

        const moves = chess.moves({ square: sq, verbose: true });
        moves.forEach(m => {
            highlightSquare(m.to, m.captured ? 0xff1744 : 0x69f0ae, 0.52);
        });
        return;
    }

    if (selectedSquare) {
        const moveObj = { from: selectedSquare, to: sq, promotion: 'q' };
        const testMove = chess.move(moveObj);
        if (testMove) {
            chess.undo();
            socket.emit('move', moveObj);
            selectedSquare = null;
            clearHighlights();
        }
    }
}

function highlightSquare(sq, hexColor, opacity) {
    const tile = squareMeshes[sq];
    if (!tile) return;
    const geo = new THREE.PlaneGeometry(0.92, 0.92);
    const mat = new THREE.MeshBasicMaterial({
        color: hexColor,
        transparent: true,
        opacity: opacity,
        side: THREE.DoubleSide
    });
    const plane = new THREE.Mesh(geo, mat);
    plane.rotation.x = -Math.PI / 2;
    plane.position.set(tile.position.x, 0.06, tile.position.z);
    highlightsGroup.add(plane);
}

function clearHighlights() {
    while (highlightsGroup.children.length > 0) {
        highlightsGroup.remove(highlightsGroup.children[0]);
    }
}

// ==========================================
// 5. ДВИЖОК STOCKFISH (ТОЛЬКО ДЛЯ ВАС)
// ==========================================
function initStockfish() {
    const stockfishUrl = 'https://cdnjs.cloudflare.com/ajax/libs/stockfish.js/10.0.2/stockfish.js';
    fetch(stockfishUrl)
        .then(res => res.text())
        .then(scriptText => {
            const blob = new Blob([scriptText], { type: 'application/javascript' });
            stockfish = new Worker(URL.createObjectURL(blob));
            stockfish.postMessage('uci');
            stockfish.postMessage('setoption name Skill Level value 18');

            stockfish.onmessage = function(event) {
                const line = event.data;
                if (line.startsWith('bestmove')) {
                    const bestMove = line.split(' ')[1];
                    if (bestMove && bestMove.length >= 4) {
                        const from = bestMove.substring(0, 2);
                        const to = bestMove.substring(2, 4);
                        showHintOnBoard(from, to);
                    }
                }
            };
        })
        .catch(() => {
            document.getElementById('hint-output').textContent = 'Ошибка загрузки ИИ. Обновите страницу.';
        });
}

function requestHint() {
    if (!isAdmin || !stockfish) return;
    if (chess.turn() !== myColor) {
        document.getElementById('hint-output').textContent = 'Сейчас ход соперника. Ждите своей очереди.';
        return;
    }

    document.getElementById('hint-output').textContent = 'Анализ позиции...';
    stockfish.postMessage('position fen ' + chess.fen());
    stockfish.postMessage('go depth 14');
}

function showHintOnBoard(from, to) {
    clearHint();
    const piece = chess.get(from);
    const names = { p: 'Пешка', r: 'Ладья', n: 'Конь', b: 'Слон', q: 'Ферзь', k: 'Король' };
    const pieceName = piece ? names[piece.type] : 'Фигура';

    document.getElementById('hint-output').innerHTML =
        `Ходите: <b>${pieceName}</b> (<b>${from.toUpperCase()}</b> → <b>${to.toUpperCase()}</b>)`;

    const tileFrom = squareMeshes[from];
    const tileTo = squareMeshes[to];
    if (!tileFrom || !tileTo) return;

    const ringGeo = new THREE.RingGeometry(0.32, 0.45, 32);
    const fromMat = new THREE.MeshBasicMaterial({ color: 0x00e5ff, side: THREE.DoubleSide });
    const toMat = new THREE.MeshBasicMaterial({ color: 0x00e676, side: THREE.DoubleSide });

    const ringFrom = new THREE.Mesh(ringGeo, fromMat);
    ringFrom.rotation.x = -Math.PI / 2;
    ringFrom.position.set(tileFrom.position.x, 0.07, tileFrom.position.z);

    const ringTo = new THREE.Mesh(ringGeo, toMat);
    ringTo.rotation.x = -Math.PI / 2;
    ringTo.position.set(tileTo.position.x, 0.07, tileTo.position.z);

    const startVec = new THREE.Vector3(tileFrom.position.x, 0.25, tileFrom.position.z);
    const endVec = new THREE.Vector3(tileTo.position.x, 0.25, tileTo.position.z);
    const dir = new THREE.Vector3().subVectors(endVec, startVec);
    const len = dir.length();
    const arrowHelper = new THREE.ArrowHelper(dir.normalize(), startVec, len, 0x00e676, 0.35, 0.25);

    hintGroup.add(ringFrom, ringTo, arrowHelper);
}

function clearHint() {
    while (hintGroup.children.length > 0) {
        hintGroup.remove(hintGroup.children[0]);
    }
}

// ==========================================
// 6. КНОПКИ ИНТЕРФЕЙСА И ГЛАВНЫЙ ЦИКЛ АНИМАЦИИ
// ==========================================
document.getElementById('btn-music').addEventListener('click', toggleBackgroundMusic);
document.getElementById('btn-hint').addEventListener('click', requestHint);

document.getElementById('btn-invite').addEventListener('click', () => {
    const cleanUrl = `${window.location.origin}/?room=${roomId}`;
    if (navigator.share) {
        navigator.share({
            title: 'Сыграем в 3D-шахматы!',
            text: 'Заходи по ссылке в мою комнату для игры в 3D-шахматы:',
            url: cleanUrl
        }).catch(() => {});
    } else {
        navigator.clipboard.writeText(cleanUrl).then(() => {
            const btn = document.getElementById('btn-invite');
            btn.textContent = 'Скопировано!';
            setTimeout(() => btn.textContent = 'Пригласить', 2000);
        });
    }
});

document.getElementById('btn-reset').addEventListener('click', () => {
    socket.emit('resetGame');
});

document.getElementById('btn-modal-reset').addEventListener('click', () => {
    socket.emit('resetGame');
});

function onWindowResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
}

let lastTime = performance.now();

function animate(now = performance.now()) {
    requestAnimationFrame(animate);
    const dt = Math.min((now - lastTime) / 1000, 0.1);
    lastTime = now;

    // 1. Плавное RGB-переливание неоновых краёв доски и цветных бликов
    const timeSec = now * 0.00025;
    neonStrips.forEach((strip) => {
        const hue = (timeSec + strip.userData.phase) % 1;
        strip.material.color.setHSL(hue, 1.0, 0.55);
    });
    if (neonLight1 && neonLight2) {
        neonLight1.color.setHSL(timeSec % 1, 1.0, 0.5);
        neonLight2.color.setHSL((timeSec + 0.5) % 1, 1.0, 0.5);
    }

    // 2. Обновление всех 3D-анимаций (полёты, падения, искры)
    for (let i = activeAnimations.length - 1; i >= 0; i--) {
        const alive = activeAnimations[i].update(dt);
        if (!alive) {
            activeAnimations.splice(i, 1);
        }
    }

    // 3. Лёгкая тряска камеры при мощном взятии фигуры
    if (cameraShake > 0.005) {
        camera.position.x += (Math.random() - 0.5) * cameraShake;
        camera.position.y += (Math.random() - 0.5) * cameraShake;
        cameraShake *= 0.85;
    }

    controls.update();
    renderer.render(scene, camera);
}

init3D();
