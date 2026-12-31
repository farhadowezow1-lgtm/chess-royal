const urlParams = new URLSearchParams(window.location.search);
const roomId = urlParams.get('room') || 'game1';
const secretKey = urlParams.get('key') || '';
const isVip = secretKey === 'vip777';

const socket = io({ query: { room: roomId, key: secretKey } });
const game = new Chess();

let myColor = null;
let selectedSquare = null;
let pieceMeshes = {};
let squareMeshes = {};
let highlightMeshes = [];
let fallingPieces = [];
let hintArrow = null;
let musicPlaying = false;
let audioCtx = null;

// --- КНОПКА ПОДСКАЗКИ В ВЕРХНЕЙ ПАНЕЛИ (ТОЛЬКО ПО СЕКРЕТНОМУ КЛЮЧУ) ---
const btnGroup = document.querySelector('.btn-group')  document.querySelector('.controls-row')  document.body;
const topUi = document.getElementById('top-ui') || document.body;

let hintBtn = null;
let hintBanner = null;

if (isVip) {
  const oldPanel = document.getElementById('admin-panel');
  if (oldPanel) oldPanel.style.display = 'none';

  hintBtn = document.createElement('button');
  hintBtn.className = 'ui-btn';
  hintBtn.style.cssText = 'background: linear-gradient(135deg, #059669, #10b981); border-color: #34d399; color: #fff; font-weight: 700; box-shadow: 0 0 12px rgba(16,185,129,0.6);';
  hintBtn.textContent = '💡 Подсказка';
  btnGroup.prepend(hintBtn);

  hintBanner = document.createElement('div');
  hintBanner.style.cssText = 'background: rgba(6,78,59,0.95); border: 1px solid #10b981; color: #a7f3d0; padding: 6px 12px; border-radius: 8px; font-size: 13px; font-weight: 600; display: none; pointer-events: auto; align-self: flex-start;';
  topUi.appendChild(hintBanner);
}

const statusColor = document.getElementById('color-badge') || document.getElementById('player-color');
const statusTurn = document.getElementById('status-text') || document.getElementById('turn-status');

// --- ЗВУКИ И МУЗЫКА ---
function initAudio() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  if (audioCtx.state === 'suspended') audioCtx.resume();
}

function playSound(type) {
  try {
    initAudio();
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    if (type === 'move') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(90, now + 0.12);
      gain.gain.setValueAtTime(0.25, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.12);
      osc.start(now);
      osc.stop(now + 0.13);
    } else if (type === 'capture') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(150, now);
      osc.frequency.exponentialRampToValueAtTime(40, now + 0.3);
      gain.gain.setValueAtTime(0.45, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.3);
      osc.start(now);
      osc.stop(now + 0.32);
    }
  } catch (e) {}
}

let musicInterval = null;
const musicBtn = document.getElementById('music-btn') || document.getElementById('btn-music');
if (musicBtn) {
  musicBtn.addEventListener('click', () => {
    initAudio();
    musicPlaying = !musicPlaying;
    musicBtn.textContent = musicPlaying ? '🎵 Музыка: Вкл' : '🎵 Музыка: Выкл';
    if (musicPlaying) {
      const notes = [261.63, 329.63, 392.00, 493.88, 392.00, 329.63];
      let idx = 0;
      musicInterval = setInterval(() => {
        if (!musicPlaying) return;
        const now = audioCtx.currentTime;
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(notes[idx % notes.length], now);
        gain.gain.setValueAtTime(0.06, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.7);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now);
        osc.stop(now + 0.75);
        idx++;
      }, 800);
    } else {
      clearInterval(musicInterval);
    }
  });
}
const inviteBtn = document.getElementById('invite-btn') || document.getElementById('btn-invite');
if (inviteBtn) {
  inviteBtn.addEventListener('click', async () => {
    const cleanUrl = ${window.location.origin}/?room=${roomId};
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Royal 3D Chess', text: 'Сыграем в 3D-шахматы!', url: cleanUrl });
        return;
      } catch (e) {}
    }
    navigator.clipboard.writeText(cleanUrl);
    alert('Ссылка для друга скопирована:\n' + cleanUrl);
  });
}

const resetBtn = document.getElementById('reset-btn') || document.getElementById('btn-reset');
if (resetBtn) {
  resetBtn.addEventListener('click', () => socket.emit('resetGame', roomId));
}

// --- ИИ ПОДСКАЗКИ ---
const pieceValues = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 };
function evaluateBoard(chessObj) {
  let total = 0;
  const board = chessObj.board();
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (p) total += (p.color === 'w' ? 1 : -1) * pieceValues[p.type];
    }
  }
  return total;
}

function getBestMove(chessObj, depth) {
  const moves = chessObj.moves({ verbose: true });
  if (!moves.length) return null;
  const isMax = chessObj.turn() === 'w';
  let bestMove = moves[0];
  let bestVal = isMax ? -999999 : 999999;

  for (const m of moves) {
    chessObj.move(m);
    const val = minimax(chessObj, depth - 1, -1000000, 1000000, !isMax);
    chessObj.undo();
    if (isMax ? val > bestVal : val < bestVal) {
      bestVal = val;
      bestMove = m;
    }
  }
  return bestMove;
}

function minimax(chessObj, depth, alpha, beta, isMax) {
  if (depth === 0 || chessObj.game_over()) return evaluateBoard(chessObj);
  const moves = chessObj.moves({ verbose: true });
  if (isMax) {
    let maxEval = -999999;
    for (const m of moves) {
      chessObj.move(m);
      maxEval = Math.max(maxEval, minimax(chessObj, depth - 1, alpha, beta, false));
      chessObj.undo();
      alpha = Math.max(alpha, maxEval);
      if (beta <= alpha) break;
    }
    return maxEval;
  } else {
    let minEval = 999999;
    for (const m of moves) {
      chessObj.move(m);
      minEval = Math.min(minEval, minimax(chessObj, depth - 1, alpha, beta, true));
      chessObj.undo();
      beta = Math.min(beta, minEval);
      if (beta <= alpha) break;
    }
    return minEval;
  }
}

if (hintBtn) {
  hintBtn.addEventListener('click', () => {
    if (myColor && game.turn() !== myColor) {
      hintBanner.textContent = '⏳ Сейчас ход соперника';
      hintBanner.style.display = 'block';
      return;
    }
    hintBanner.textContent = '⏳ ИИ думает...';
    hintBanner.style.display = 'block';
    setTimeout(() => {
      const clone = new Chess(game.fen());
      const best = getBestMove(clone, 2);
      if (best) {
        const names = { p: 'Пешка', n: 'Конь', b: 'Слон', r: 'Ладья', q: 'Ферзь', k: 'Король' };
        hintBanner.textContent = 💡 Ход: ${names[best.piece]} (${best.from.toUpperCase()} → ${best.to.toUpperCase()});
        drawHintArrow(best.from, best.to);
      }
    }, 40);
  });
}

// --- 3D СЦЕНА ---
const container = document.getElementById('canvas-wrap') || document.getElementById('canvas-container');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x070910);

const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 100);
camera.position.set(0, 9.8, 8.8);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
container.appendChild(renderer.domElement);

const controls = new THREE.OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI / 2.2;
controls.minDistance = 5;
controls.maxDistance = 18;
scene.add(new THREE.AmbientLight(0xffffff, 0.7));
const dirLight = new THREE.DirectionalLight(0xffffff, 0.9);
dirLight.position.set(6, 14, 8);
dirLight.castShadow = true;
scene.add(dirLight);

const rgbMat = new THREE.MeshBasicMaterial({ color: 0x00ffcc });
const borderMesh = new THREE.Mesh(new THREE.BoxGeometry(8.65, 0.25, 8.65), rgbMat);
borderMesh.position.y = -0.16;
scene.add(borderMesh);

const baseMesh = new THREE.Mesh(new THREE.BoxGeometry(8.3, 0.28, 8.3), new THREE.MeshStandardMaterial({ color: 0x1a1e2e }));
baseMesh.position.y = -0.14;
scene.add(baseMesh);

const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
function squareToPos(sq) {
  const file = files.indexOf(sq[0]);
  const rank = parseInt(sq[1], 10) - 1;
  return { x: file - 3.5, z: 3.5 - rank };
}

for (let r = 0; r < 8; r++) {
  for (let f = 0; f < 8; f++) {
    const sqName = files[f] + (r + 1);
    const isLight = (r + f) % 2 !== 0;
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(1, 0.1, 1),
      new THREE.MeshStandardMaterial({ color: isLight ? 0xe8dcc5 : 0x6b4c35, roughness: 0.5 })
    );
    mesh.position.set(f - 3.5, 0, 3.5 - r);
    mesh.receiveShadow = true;
    mesh.userData = { square: sqName };
    scene.add(mesh);
    squareMeshes[sqName] = mesh;
  }
}

// --- РЕЗНЫЕ ФИГУРЫ СТАУНТОН ---
function buildStauntonPiece(type, color) {
  const group = new THREE.Group();
  const isWhite = color === 'w';
  const mat = new THREE.MeshStandardMaterial({
    color: isWhite ? 0xf8f5ee : 0x222634,
    roughness: 0.25,
    metalness: isWhite ? 0.1 : 0.35
  });

  const addMesh = (geo, y, rx = 0, ry = 0, rz = 0, px = 0, pz = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(px, y, pz);
    m.rotation.set(rx, ry, rz);
    m.castShadow = true;
    group.add(m);
    return m;
  };

  addMesh(new THREE.CylinderGeometry(0.36, 0.4, 0.12, 24), 0.11);
  addMesh(new THREE.CylinderGeometry(0.28, 0.35, 0.1, 24), 0.21);

  if (type === 'p') {
    addMesh(new THREE.CylinderGeometry(0.14, 0.26, 0.42, 20), 0.45);
    addMesh(new THREE.TorusGeometry(0.17, 0.035, 12, 24), 0.67, Math.PI / 2);
addMesh(new THREE.SphereGeometry(0.19, 20, 20), 0.82);
  } else if (type === 'r') {
    addMesh(new THREE.CylinderGeometry(0.22, 0.28, 0.58, 20), 0.54);
    addMesh(new THREE.CylinderGeometry(0.27, 0.24, 0.14, 20), 0.88);
    for (let i = 0; i < 6; i++) {
      const ang = (i * Math.PI) / 3;
      addMesh(new THREE.BoxGeometry(0.1, 0.12, 0.08), 1.0, 0, -ang, 0, Math.cos(ang) * 0.21, Math.sin(ang) * 0.21);
    }
  } else if (type === 'n') {
    addMesh(new THREE.CylinderGeometry(0.2, 0.28, 0.25, 20), 0.38);
    addMesh(new THREE.BoxGeometry(0.22, 0.52, 0.3), 0.68, 0.25);
    addMesh(new THREE.BoxGeometry(0.2, 0.24, 0.44), 0.94, 0.35, 0, 0, 0, 0.12);
    addMesh(new THREE.ConeGeometry(0.04, 0.14, 8), 1.08, 0, 0, 0, -0.06, -0.02);
    addMesh(new THREE.ConeGeometry(0.04, 0.14, 8), 1.08, 0, 0, 0, 0.06, -0.02);
    if (!isWhite) group.rotation.y = Math.PI;
  } else if (type === 'b') {
    addMesh(new THREE.CylinderGeometry(0.15, 0.27, 0.65, 20), 0.57);
    addMesh(new THREE.TorusGeometry(0.19, 0.035, 12, 24), 0.91, Math.PI / 2);
    const head = addMesh(new THREE.SphereGeometry(0.2, 20, 20), 1.08);
    head.scale.set(0.95, 1.35, 0.95);
    addMesh(new THREE.SphereGeometry(0.06, 12, 12), 1.36);
  } else if (type === 'q') {
    addMesh(new THREE.CylinderGeometry(0.16, 0.29, 0.82, 24), 0.66);
    addMesh(new THREE.TorusGeometry(0.22, 0.04, 12, 24), 1.08, Math.PI / 2);
    addMesh(new THREE.CylinderGeometry(0.25, 0.18, 0.18, 20), 1.18);
    for (let i = 0; i < 8; i++) {
      const ang = (i * Math.PI) / 4;
      addMesh(new THREE.ConeGeometry(0.04, 0.12, 8), 1.31, 0, 0, 0, Math.cos(ang) * 0.2, Math.sin(ang) * 0.2);
    }
    addMesh(new THREE.SphereGeometry(0.07, 14, 14), 1.32);
  } else if (type === 'k') {
    addMesh(new THREE.CylinderGeometry(0.17, 0.3, 0.92, 24), 0.71);
    addMesh(new THREE.TorusGeometry(0.23, 0.04, 12, 24), 1.18, Math.PI / 2);
    addMesh(new THREE.CylinderGeometry(0.24, 0.19, 0.18, 20), 1.28);
    addMesh(new THREE.BoxGeometry(0.07, 0.26, 0.07), 1.48);
    addMesh(new THREE.BoxGeometry(0.22, 0.07, 0.07), 1.5);
  }
  return group;
}

function triggerFallEffect(sq) {
  const victim = pieceMeshes[sq];
  if (!victim) return;
  delete pieceMeshes[sq];
  fallingPieces.push({
    mesh: victim,
    life: 1.0,
    vx: (Math.random() - 0.5) * 0.08,
    vz: (Math.random() - 0.5) * 0.08
  });
}

function syncBoard() {
  Object.values(pieceMeshes).forEach(m => scene.remove(m));
  pieceMeshes = {};
  clearHighlights();

  const board = game.board();
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const p = board[r][f];
      if (p) {
        const sq = files[f] + (8 - r);
        const mesh = buildStauntonPiece(p.type, p.color);
        const pos = squareToPos(sq);
        mesh.position.set(pos.x, 0.05, pos.z);
        mesh.userData = { square: sq, color: p.color };
        scene.add(mesh);
        pieceMeshes[sq] = mesh;
      }
    }
  }
  updateUI();
}

function clearHighlights() {
  highlightMeshes.forEach(m => scene.remove(m));
  highlightMeshes = [];
  if (hintArrow) {
    scene.remove(hintArrow);
    hintArrow = null;
  }
}

function highlightMoves(sq) {
  clearHighlights();
  const moves = game.moves({ square: sq, verbose: true });
  moves.forEach(m => {
    const pos = squareToPos(m.to);
    const isCap = !!m.captured;
    const marker = new THREE.Mesh(
      new THREE.CylinderGeometry(isCap ? 0.42 : 0.18, isCap ? 0.42 : 0.18, 0.04, 24),
      new THREE.MeshBasicMaterial({ color: isCap ? 0xef4444 : 0x10b981, transparent: true, opacity: 0.85 })
    );
    marker.position.set(pos.x, 0.06, pos.z);
    scene.add(marker);
    highlightMeshes.push(marker);
  });
}

function drawHintArrow(fromSq, toSq) {
  if (hintArrow) scene.remove(hintArrow);
  const p1 = squareToPos(fromSq);
  const p2 = squareToPos(toSq);
  const dir = new THREE.Vector3(p2.x - p1.x, 0, p2.z - p1.z);
  const len = dir.length();
  hintArrow = new THREE.ArrowHelper(dir.normalize(), new THREE.Vector3(p1.x, 0.35, p1.z), len, 0x00ff88, 0.45, 0.3);
  scene.add(hintArrow);
}
function updateUI() {
  if (statusColor) {
    statusColor.textContent = myColor === 'w' ? 'Вы: Белые' : (myColor === 'b' ? 'Вы: Чёрные' : 'Вы: Белые');
  }
  if (statusTurn) {
    if (game.in_checkmate()) statusTurn.textContent = 'МАТ! Победа!';
    else if (game.in_draw()) statusTurn.textContent = 'Ничья';
    else statusTurn.textContent = (game.turn() === 'w' ? 'Ход Белых' : 'Ход Чёрных') + (game.in_check() ? ' (ШАХ!)' : '');
  }
}

// --- НАЖАТИЯ ПАЛЬЦЕМ И МЫШЬЮ ---
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let downPos = { x: 0, y: 0 };

renderer.domElement.addEventListener('pointerdown', (e) => {
  downPos = { x: e.clientX, y: e.clientY };
});

renderer.domElement.addEventListener('pointerup', (e) => {
  if (Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) > 15) return;

  pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
  pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);

  const hits = raycaster.intersectObjects(Object.values(squareMeshes), false);
  let clickedSq = hits.length ? hits[0].object.userData.square : null;

  if (!clickedSq) {
    const pHits = raycaster.intersectObjects(Object.values(pieceMeshes), true);
    if (pHits.length) {
      let obj = pHits[0].object;
      while (obj && !obj.userData.square) obj = obj.parent;
      if (obj) clickedSq = obj.userData.square;
    }
  }
  if (!clickedSq) return;

  if (myColor && game.turn() !== myColor) return;

  const pieceOnSq = game.get(clickedSq);
  if (selectedSquare) {
    const move = game.move({ from: selectedSquare, to: clickedSq, promotion: 'q' });
    if (move) {
      if (move.captured) triggerFallEffect(clickedSq);
      playSound(move.captured ? 'capture' : 'move');
      selectedSquare = null;
      if (hintBanner) hintBanner.style.display = 'none';
      syncBoard();
      socket.emit('move', { room: roomId, move, fen: game.fen() });
      return;
    }
  }

  if (pieceOnSq && (!myColor || pieceOnSq.color === myColor)) {
    selectedSquare = clickedSq;
    highlightMoves(clickedSq);
  } else {
    selectedSquare = null;
    clearHighlights();
  }
});

socket.on('init', (data) => {
  myColor = data.color;
  if (data.fen) game.load(data.fen);
  camera.position.set(0, 9.8, myColor === 'b' ? -8.8 : 8.8);
  syncBoard();
});

socket.on('move', (data) => {
  if (data.fen) {
    if (data.move && data.move.captured) triggerFallEffect(data.move.to);
    game.load(data.fen);
    playSound(data.move && data.move.captured ? 'capture' : 'move');
    syncBoard();
  }
});

socket.on('resetGame', () => {
  game.reset();
  selectedSquare = null;
  if (hintBanner) hintBanner.style.display = 'none';
  syncBoard();
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

let hue = 0;
function animate() {
  requestAnimationFrame(animate);
  hue = (hue + 0.003) % 1;
  rgbMat.color.setHSL(hue, 0.9, 0.55);

  for (let i = fallingPieces.length - 1; i >= 0; i--) {
    const fp = fallingPieces[i];
    fp.life -= 0.025;
    fp.mesh.rotation.z += 0.12;
    fp.mesh.position.x += fp.vx;
    fp.mesh.position.z += fp.vz;
    fp.mesh.position.y += 0.03;
    fp.mesh.scale.setScalar(Math.max(0.01, fp.life));
    if (fp.life <= 0) {
      scene.remove(fp.mesh);
      fallingPieces.splice(i, 1);
    }
  }

  controls.update();
  renderer.render(scene, camera);
}

syncBoard();
animate();
