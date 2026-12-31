// --- ПАРАМЕТРЫ URL ---
const params = new URLSearchParams(window.location.search);
const roomId = params.get('room') || 'game1';
const secretKey = params.get('key') || '';

const socket = io();
const game = new Chess();

let myColor = 'spectator';
let isVip = false;
let selectedSquare = null;
let legalMoves = [];

// --- ЗВУК И МУЗЫКА (WEB AUDIO API) ---
let audioCtx = null;
let musicPlaying = false;
let musicInterval = null;

function ensureAudio() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  if (audioCtx.state === 'suspended') audioCtx.resume();
}

function playSound(type) {
  try {
    ensureAudio();
    const now = audioCtx.currentTime;
    if (type === 'select') {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(680, now + 0.06);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
      osc.connect(gain); gain.connect(audioCtx.destination);
      osc.start(now); osc.stop(now + 0.07);
    } else if (type === 'move') {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(190, now);
      osc.frequency.exponentialRampToValueAtTime(75, now + 0.11);
      gain.gain.setValueAtTime(0.22, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      osc.connect(gain); gain.connect(audioCtx.destination);
      osc.start(now); osc.stop(now + 0.12);
    } else if (type === 'capture') {
      // Мощный удар + звон
      const osc1 = audioCtx.createOscillator();
      const gain1 = audioCtx.createGain();
      osc1.type = 'sawtooth';
      osc1.frequency.setValueAtTime(150, now);
      osc1.frequency.exponentialRampToValueAtTime(38, now + 0.25);
      gain1.gain.setValueAtTime(0.35, now);
      gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      osc1.connect(gain1); gain1.connect(audioCtx.destination);
      osc1.start(now); osc1.stop(now + 0.26);

      [587.33, 880, 1174.66].forEach((freq, idx) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.02);
        gain.gain.setValueAtTime(0.11, now + idx * 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
        osc.connect(gain); gain.connect(audioCtx.destination);
        osc.start(now + idx * 0.02); osc.stop(now + 0.46);
      });
    } else if (type === 'check') {
      [440, 554.37].forEach((freq, i) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(freq, now + i * 0.12);
        gain.gain.setValueAtTime(0.1, now + i * 0.12);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.12 + 0.18);
        osc.connect(gain); gain.connect(audioCtx.destination);
        osc.start(now + i * 0.12); osc.stop(now + i * 0.12 + 0.19);
      });
    }
  } catch (e) {}
}

document.getElementById('music-btn').addEventListener('click', () => {
  ensureAudio();
  musicPlaying = !musicPlaying;
  const btn = document.getElementById('music-btn');
  if (musicPlaying) {
    btn.textContent = '🎵 Музыка: Вкл';
    const notes = [261.63, 329.63, 392.00, 493.88, 392.00, 329.63, 293.66, 349.23, 440.00, 523.25, 440.00, 349.23];
    let step = 0;
    musicInterval = setInterval(() => {
      if (!musicPlaying) return;
      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(notes[step % notes.length], now);
      gain.gain.setValueAtTime(0.035, now);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.55);
      osc.connect(gain); gain.connect(audioCtx.destination);
      osc.start(now); osc.stop(now + 0.56);
      step++;
    }, 600);
  } else {
    btn.textContent = '🎵 Музыка: Выкл';
    clearInterval(musicInterval);
  }
});

// --- THREE.JS 3D СЦЕНА ---
const container = document.getElementById('canvas-container');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x070a12);
scene.fog = new THREE.FogExp2(0x070a12, 0.032);

const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 100);
camera.position.set(0, 10.5, 10.5);

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
container.appendChild(renderer.domElement);

const controls = new THREE.OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.maxPolarAngle = Math.PI / 2.15;
controls.minDistance = 6;
controls.maxDistance = 20;

// --- ОСВЕЩЕНИЕ ---
const ambientLight = new THREE.AmbientLight(0xdbeafe, 0.65);
scene.add(ambientLight);

const dirLight = new THREE.DirectionalLight(0xfffbeb, 1.35);
dirLight.position.set(7, 14, 8);
dirLight.castShadow = true;
dirLight.shadow.mapSize.width = 2048;
dirLight.shadow.mapSize.height = 2048;
dirLight.shadow.camera.near = 2;
dirLight.shadow.camera.far = 30;
const d = 6.5;
dirLight.shadow.camera.left = -d;
dirLight.shadow.camera.right = d;
dirLight.shadow.camera.top = d;
dirLight.shadow.camera.bottom = -d;
scene.add(dirLight);

const rimLight1 = new THREE.PointLight(0x00ffff, 1.2, 16);
rimLight1.position.set(-5.5, 2.2, -5.5);
scene.add(rimLight1);

const rimLight2 = new THREE.PointLight(0xff00aa, 1.2, 16);
rimLight2.position.set(5.5, 2.2, 5.5);
scene.add(rimLight2);

// --- ДОСКА И ПЕРЕЛИВАЮЩИЕСЯ КРАЯ ---
const boardGroup = new THREE.Group();
scene.add(boardGroup);

// Основа рамы
const frameGeo = new THREE.BoxGeometry(9.2, 0.42, 9.2);
const frameMat = new THREE.MeshStandardMaterial({
  color: 0x0f172a,
  roughness: 0.25,
  metalness: 0.75
});
const frameMesh = new THREE.Mesh(frameGeo, frameMat);
frameMesh.position.y = -0.22;
frameMesh.receiveShadow = true;
boardGroup.add(frameMesh);

// Золотой внутренний кант
const goldTrimGeo = new THREE.BoxGeometry(8.22, 0.44, 8.22);
const goldTrimMat = new THREE.MeshStandardMaterial({
  color: 0xfbbf24,
  roughness: 0.2,
  metalness: 0.9
});
const goldTrim = new THREE.Mesh(goldTrimGeo, goldTrimMat);
goldTrim.position.y = -0.21;
boardGroup.add(goldTrim);

// 4 неоновые RGB-полосы по краям доски
const neonStrips = [];
const stripConfigs = [
  { pos: [0, 0.01, -4.55], size: [9.15, 0.08, 0.1] },
  { pos: [0, 0.01, 4.55], size: [9.15, 0.08, 0.1] },
  { pos: [-4.55, 0.01, 0], size: [0.1, 0.08, 9.15] },
  { pos: [4.55, 0.01, 0], size: [0.1, 0.08, 9.15] }
];
stripConfigs.forEach(cfg => {
  const geo = new THREE.BoxGeometry(...cfg.size);
  const mat = new THREE.MeshBasicMaterial({ color: 0x00ffff });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(...cfg.pos);
  boardGroup.add(mesh);
  neonStrips.push(mat);
});

// 64 клетки
const squareMeshes = {};
const highlightMeshes = {};
const lightSqMat = new THREE.MeshStandardMaterial({ color: 0xf1e5d1, roughness: 0.35, metalness: 0.08 });
const darkSqMat = new THREE.MeshStandardMaterial({ color: 0x4b3621, roughness: 0.4, metalness: 0.12 });

const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
for (let r = 0; r < 8; r++) {
  for (let c = 0; c < 8; c++) {
    const sqName = files[c] + (8 - r);
    const isLight = (r + c) % 2 === 0;
    const sqGeo = new THREE.BoxGeometry(1, 0.1, 1);
    const sqMesh = new THREE.Mesh(sqGeo, isLight ? lightSqMat : darkSqMat);
    const x = c - 3.5;
    const z = r - 3.5;
    sqMesh.position.set(x, 0, z);
    sqMesh.receiveShadow = true;
    sqMesh.userData = { square: sqName };
    boardGroup.add(sqMesh);
    squareMeshes[sqName] = sqMesh;

    // Слой подсветки клетки
    const hlGeo = new THREE.PlaneGeometry(0.92, 0.92);
    const hlMat = new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide
    });
    const hlMesh = new THREE.Mesh(hlGeo, hlMat);
    hlMesh.rotation.x = -Math.PI / 2;
    hlMesh.position.set(x, 0.055, z);
    boardGroup.add(hlMesh);
    highlightMeshes[sqName] = hlMesh;
  }
}

// --- ДЕТАЛИЗИРОВАННЫЕ 3D-ФИГУРЫ СТАУНТОН (РЕАЛИСТИЧНЫЕ КОНЬ, ЛАДЬЯ, СЛОН, ФЕРЗЬ, КОРОЛЬ, ПЕШКА) ---
const whitePieceMat = new THREE.MeshStandardMaterial({
  color: 0xfff8eb,
  roughness: 0.22,
  metalness: 0.08
});
const blackPieceMat = new THREE.MeshStandardMaterial({
  color: 0x1e2430,
  roughness: 0.24,
  metalness: 0.25
});
const feltMat = new THREE.MeshStandardMaterial({ color: 0x065f46, roughness: 0.9 });

function createLathe(points, segments = 32) {
  const vecs = points.map(p => new THREE.Vector2(p[0], p[1]));
  const geo = new THREE.LatheGeometry(vecs, segments);
  geo.computeVertexNormals();
  return geo;
}

function createStauntonPiece(type, color) {
  const mat = color === 'w' ? whitePieceMat : blackPieceMat;
  const group = new THREE.Group();

  // Зелёная бархатная подложка снизу
  const felt = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.02, 28), feltMat);
  felt.position.y = 0.01;
  group.add(felt);

  if (type === 'p') {
    // ПЕШКА: классический профиль с воротничком и шаром
    const pts = [
      [0, 0.02], [0.34, 0.02], [0.35, 0.08], [0.31, 0.14],
      [0.24, 0.18], [0.16, 0.35], [0.12, 0.56], [0.21, 0.60],
      [0.21, 0.64], [0.11, 0.66], [0.16, 0.74], [0.17, 0.82],
      [0.12, 0.90], [0.05, 0.94], [0, 0.95]
    ];
    const body = new THREE.Mesh(createLathe(pts), mat);
    body.castShadow = true; body.receiveShadow = true;
    group.add(body);

  } else if (type === 'r') {
    // ЛАДЬЯ: массивная крепостная башня с зубцами наверху
    const pts = [
      [0, 0.02], [0.38, 0.02], [0.39, 0.10], [0.33, 0.18],
      [0.26, 0.24], [0.21, 0.55], [0.19, 0.76], [0.28, 0.82],
      [0.28, 0.98], [0.20, 0.98], [0.20, 0.89], [0, 0.89]
    ];
    const tower = new THREE.Mesh(createLathe(pts), mat);
    tower.castShadow = true; tower.receiveShadow = true;
    group.add(tower);

    // 6 зубцов крепости по кругу
    const battlementCount = 6;
    for (let i = 0; i < battlementCount; i++) {
      const angle = (i / battlementCount) * Math.PI * 2;
      const toothGeo = new THREE.BoxGeometry(0.11, 0.13, 0.09);
      const tooth = new THREE.Mesh(toothGeo, mat);
      tooth.position.set(Math.cos(angle) * 0.23, 1.03, Math.sin(angle) * 0.23);
      tooth.rotation.y = -angle;
      tooth.castShadow = true;
      group.add(tooth);
    }

  } else if (type === 'n') {
    // КОНЬ: резная скульптурная голова лошади с мордой, гривой, ушами и глазами
    const basePts = [
      [0, 0.02], [0.38, 0.02], [0.39, 0.10], [0.33, 0.18],
      [0.27, 0.25], [0.24, 0.34], [0, 0.34]
    ];
    const base = new THREE.Mesh(createLathe(basePts), mat);
    base.castShadow = true; base.receiveShadow = true;
    group.add(base);

    // Вытянутый скульптурный профиль головы коня (ExtrudeGeometry)
    const shape = new THREE.Shape();
    shape.moveTo(-0.18, 0.32);
    shape.bezierCurveTo(-0.24, 0.52, -0.25, 0.82, -0.12, 1.06); // Задняя часть шеи и грива
    shape.lineTo(-0.08, 1.18); // Ухо
    shape.lineTo(-0.01, 1.08); // Лоб
    shape.bezierCurveTo(0.08, 1.04, 0.22, 0.94, 0.30, 0.82);   // Переносица и морда
    shape.bezierCurveTo(0.32, 0.76, 0.26, 0.71, 0.17, 0.73);   // Ноздри и рот
    shape.lineTo(0.07, 0.75);                                  // Нижняя челюсть
    shape.bezierCurveTo(0.14, 0.62, 0.19, 0.46, 0.18, 0.32);   // Грудь
    shape.closePath();

    const extrudeSettings = {
      depth: 0.16,
      bevelEnabled: true,
      bevelSegments: 4,
      steps: 2,
      bevelSize: 0.045,
      bevelThickness: 0.045
    };
    const headGeo = new THREE.ExtrudeGeometry(shape, extrudeSettings);
    headGeo.translate(0, 0, -0.08);
    headGeo.computeVertexNormals();
    const headMesh = new THREE.Mesh(headGeo, mat);
    headMesh.castShadow = true; headMesh.receiveShadow = true;

    // Поворачиваем коня лицом к центру/противнику
    headMesh.rotation.y = color === 'w' ? Math.PI / 2 : -Math.PI / 2;
    group.add(headMesh);

    // Рельефная грива
    const maneGeo = new THREE.BoxGeometry(0.06, 0.62, 0.09);
    const mane = new THREE.Mesh(maneGeo, mat);
    mane.position.set(0, 0.72, color === 'w' ? 0.18 : -0.18);
    mane.rotation.x = color === 'w' ? -0.18 : 0.18;
    mane.castShadow = true;
    group.add(mane);

    // Второе ухо для объёма
    [-0.06, 0.06].forEach(offset => {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.13, 8), mat);
      ear.position.set(offset, 1.13, color === 'w' ? 0.08 : -0.08);
      ear.rotation.x = color === 'w' ? -0.2 : 0.2;
      group.add(ear);
    });

  } else if (type === 'b') {
    // СЛОН (ОФИЦЕР): стройная фигура с митрой, диагональной прорезью и шариком сверху
    const pts = [
      [0, 0.02], [0.37, 0.02], [0.38, 0.10], [0.31, 0.18],
      [0.24, 0.25], [0.16, 0.52], [0.13, 0.74], [0.22, 0.78],
      [0.22, 0.82], [0.13, 0.85], [0.19, 0.98], [0.17, 1.12],
      [0.09, 1.22], [0.03, 1.26], [0.06, 1.31], [0.05, 1.36],
      [0, 1.38]
    ];
    const body = new THREE.Mesh(createLathe(pts), mat);
    body.castShadow = true; body.receiveShadow = true;
    group.add(body);

    // Фирменная диагональная прорезь на митре слона
    const slitMat = new THREE.MeshBasicMaterial({ color: color === 'w' ? 0x94a3b8 : 0x090d16 });
    const slit = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.035, 0.26), slitMat);
    slit.position.set(0.05, 1.07, 0);
    slit.rotation.z = 0.65;
    group.add(slit);

  } else if (type === 'q') {
    // ФЕРЗЬ (КОРОЛЕВА): высокая фигура с зубчатой короной и жемчужиной
    const pts = [
      [0, 0.02], [0.40, 0.02], [0.41, 0.11], [0.34, 0.19],
      [0.26, 0.27], [0.18, 0.62], [0.14, 0.96], [0.24, 1.01],
      [0.24, 1.05], [0.14, 1.08], [0.23, 1.28], [0.16, 1.26],
      [0.10, 1.33], [0.05, 1.36], [0.07, 1.42], [0.05, 1.47],
      [0, 1.49]
    ];
    const body = new THREE.Mesh(createLathe(pts), mat);
    body.castShadow = true; body.receiveShadow = true;
    group.add(body);

    // Зубчики короны ферзя (8 лепестков по окружности)
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.14, 8), mat);
      spike.position.set(Math.cos(a) * 0.19, 1.31, Math.sin(a) * 0.19);
      spike.rotation.z = -Math.cos(a) * 0.25;
      spike.rotation.x = Math.sin(a) * 0.25;
      group.add(spike);
    }

  } else if (type === 'k') {
    // КОРОЛЬ: самая высокая и величественная фигура с объёмным крестом на вершине
    const pts = [
      [0, 0.02], [0.42, 0.02], [0.43, 0.11], [0.36, 0.20],
      [0.28, 0.28], [0.19, 0.68], [0.15, 1.06], [0.26, 1.11],
      [0.26, 1.16], [0.15, 1.19], [0.23, 1.38], [0.18, 1.45],
      [0.08, 1.49], [0, 1.50]
    ];
    const body = new THREE.Mesh(createLathe(pts), mat);
    body.castShadow = true; body.receiveShadow = true;
    group.add(body);

    // Объёмный королевский крест сверху
    const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.26, 0.07), mat);
    crossV.position.y = 1.61;
    crossV.castShadow = true;
    group.add(crossV);

    const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.065, 0.07), mat);
    crossH.position.y = 1.64;
    crossH.castShadow = true;
    group.add(crossH);
  }

  return group;
}

// --- УПРАВЛЕНИЕ ФИГУРАМИ И АНИМАЦИЯМИ ---
const pieceMeshes = {};
const animations = [];
const particles = [];
let cameraShake = 0;

function sqToWorld(sq) {
  const col = files.indexOf(sq[0]);
  const row = 8 - parseInt(sq[1], 10);
  return new THREE.Vector3(col - 3.5, 0.05, row - 3.5);
}

function syncBoardWithFen(fen, skipSquare = null) {
  const temp = new Chess(fen);
  const board = temp.board();

  // Удаляем старые фигуры, которых больше нет (кроме анимируемых)
  Object.keys(pieceMeshes).forEach(sq => {
    if (sq !== skipSquare) {
      scene.remove(pieceMeshes[sq]);
      delete pieceMeshes[sq];
    }
  });

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const cell = board[r][c];
      const sq = files[c] + (8 - r);
      if (cell && sq !== skipSquare) {
        const mesh = createStauntonPiece(cell.type, cell.color);
        mesh.position.copy(sqToWorld(sq));
        mesh.userData = { square: sq, type: cell.type, color: cell.color };
        scene.add(mesh);
        pieceMeshes[sq] = mesh;
      }
    }
  }
}

function spawnCaptureSparks(pos) {
  for (let i = 0; i < 24; i++) {
    const geo = new THREE.SphereGeometry(0.055, 6, 6);
    const mat = new THREE.MeshBasicMaterial({
      color: i % 2 === 0 ? 0xfbbf24 : 0x38bdf8,
      transparent: true,
      opacity: 1
    });
    const spark = new THREE.Mesh(geo, mat);
    spark.position.copy(pos).add(new THREE.Vector3(0, 0.5, 0));
    const angle = Math.random() * Math.PI * 2;
    const speed = 1.8 + Math.random() * 3.5;
    particles.push({
      mesh: spark,
      vel: new THREE.Vector3(Math.cos(angle) * speed, 2.5 + Math.random() * 3.5, Math.sin(angle) * speed),
      life: 1.0
    });
    scene.add(spark);
  }
}

function animateMove(move, newFen, isCheckmate) {
  const fromPos = sqToWorld(move.from);
  const toPos = sqToWorld(move.to);
  const attacker = pieceMeshes[move.from];
  const victim = pieceMeshes[move.to];

  if (victim) {
    delete pieceMeshes[move.to];
    spawnCaptureSparks(toPos);
    cameraShake = 0.22;
    const knockDir = toPos.clone().sub(fromPos).normalize();
    animations.push({
      type: 'fall',
      mesh: victim,
      vel: new THREE.Vector3(knockDir.x * 2.8, 3.2, knockDir.z * 2.8),
      rotAxis: new THREE.Vector3(-knockDir.z, 0, knockDir.x).normalize(),
      progress: 0
    });
  }

  if (attacker) {
    delete pieceMeshes[move.from];
    pieceMeshes[move.to] = attacker;
    attacker.userData.square = move.to;
    animations.push({
      type: 'hop',
      mesh: attacker,
      start: fromPos.clone(),
      end: toPos.clone(),
      progress: 0,
      onComplete: () => {
        syncBoardWithFen(newFen);
        if (isCheckmate) {
          triggerKingFall(newFen);
        }
      }
    });
  } else {
    syncBoardWithFen(newFen);
  }
}

function triggerKingFall(fen) {
  const temp = new Chess(fen);
  const loserColor = temp.turn();
  Object.values(pieceMeshes).forEach(mesh => {
    if (mesh.userData.type === 'k' && mesh.userData.color === loserColor) {
      animations.push({
        type: 'kingFall',
        mesh,
        progress: 0
      });
    }
  });
}

// --- 3D СТРЕЛКА ПОДСКАЗКИ ИИ ---
let hintArrowGroup = null;

function clearHintArrow() {
  if (hintArrowGroup) {
    scene.remove(hintArrowGroup);
    hintArrowGroup = null;
  }
}

function showHintArrow(fromSq, toSq) {
  clearHintArrow();
  const start = sqToWorld(fromSq).add(new THREE.Vector3(0, 0.18, 0));
  const end = sqToWorld(toSq).add(new THREE.Vector3(0, 0.18, 0));
  const dir = end.clone().sub(start);
  const len = dir.length();

  hintArrowGroup = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: 0x10b981, transparent: true, opacity: 0.92 });

  const shaftLen = Math.max(0.2, len - 0.42);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, shaftLen, 16), mat);
  shaft.rotation.x = Math.PI / 2;
  shaft.position.z = shaftLen / 2;
  hintArrowGroup.add(shaft);

  const head = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.45, 16), mat);
  head.rotation.x = Math.PI / 2;
  head.position.z = shaftLen + 0.2;
  hintArrowGroup.add(head);

  // Кольцо вокруг фигуры, которой нужно пойти
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.36, 0.46, 32), mat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.copy(start);
  scene.add(ring);
  hintArrowGroup.userData.ring = ring;

  hintArrowGroup.position.copy(start);
  hintArrowGroup.lookAt(end);
  scene.add(hintArrowGroup);
}

// --- ПОДСВЕТКА КЛЕТОК ---
function clearHighlights() {
  Object.values(highlightMeshes).forEach(m => {
    m.material.opacity = 0;
  });
}

function highlightSelection(sq, moves) {
  clearHighlights();
  if (highlightMeshes[sq]) {
    highlightMeshes[sq].material.color.setHex(0x3b82f6);
    highlightMeshes[sq].material.opacity = 0.55;
  }
  moves.forEach(m => {
    const target = highlightMeshes[m.to];
    if (target) {
      target.material.color.setHex(m.captured ? 0xef4444 : 0x10b981);
      target.material.opacity = m.captured ? 0.65 : 0.48;
    }
  });
}

// --- СЕНСОРНОЕ И МЫШИНОЕ УПРАВЛЕНИЕ ---
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let downPos = { x: 0, y: 0 };

renderer.domElement.addEventListener('pointerdown', (e) => {
  downPos = { x: e.clientX, y: e.clientY };
});

renderer.domElement.addEventListener('pointerup', (e) => {
  const dist = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
  if (dist > 10) return; // Это было вращение камеры, а не клик

  if (myColor !== 'w' && myColor !== 'b') return;
  if (game.turn() !== myColor) return;

  const rect = renderer.domElement.getBoundingClientRect();
  pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

  raycaster.setFromCamera(pointer, camera);

  const clickTargets = [...Object.values(squareMeshes), ...Object.values(pieceMeshes)];
  const hits = raycaster.intersectObjects(clickTargets, true);
  if (hits.length === 0) return;

  let clickedSq = null;
  let obj = hits[0].object;
  while (obj) {
    if (obj.userData && obj.userData.square) {
      clickedSq = obj.userData.square;
      break;
    }
    obj = obj.parent;
  }
  if (!clickedSq) return;

  // Если выбрана клетка для хода
  const chosenMove = legalMoves.find(m => m.to === clickedSq);
  if (selectedSquare && chosenMove) {
    socket.emit('makeMove', { from: selectedSquare, to: clickedSq, promotion: 'q' });
    selectedSquare = null;
    legalMoves = [];
    clearHighlights();
    clearHintArrow();
    return;
  }

  // Выбор своей фигуры
  const piece = game.get(clickedSq);
  if (piece && piece.color === myColor) {
    selectedSquare = clickedSq;
    legalMoves = game.moves({ square: clickedSq, verbose: true });
    highlightSelection(clickedSq, legalMoves);
    playSound('select');
  } else {
    selectedSquare = null;
    legalMoves = [];
    clearHighlights();
  }
});

// --- ВСТРОЕННЫЙ ДВИЖОК ПОДСКАЗОК ИИ (МИНИМАКС С АЛЬФА-БЕТА ОТСЕЧЕНИЕМ + ТАБЛИЦЫ ПОЗИЦИЙ) ---
const pieceValues = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 };
const pstPawn = [
  [0,  0,  0,  0,  0,  0,  0,  0],
  [50, 50, 50, 50, 50, 50, 50, 50],
  [10, 10, 20, 30, 30, 20, 10, 10],
  [5,  5, 10, 25, 25, 10,  5,  5],
  [0,  0,  0, 20, 20,  0,  0,  0],
  [5, -5,-10,  0,  0,-10, -5,  5],
  [5, 10, 10,-20,-20, 10, 10,  5],
  [0,  0,  0,  0,  0,  0,  0,  0]
];
const pstKnight = [
  [-50,-40,-30,-30,-30,-30,-40,-50],
  [-40,-20,  0,  0,  0,  0,-20,-40],
  [-30,  0, 10, 15, 15, 10,  0,-30],
  [-30,  5, 15, 20, 20, 15,  5,-30],
  [-30,  0, 15, 20, 20, 15,  0,-30],
  [-30,  5, 10, 15, 15, 10,  5,-30],
  [-40,-20,  0,  5,  5,  0,-20,-40],
  [-50,-40,-30,-30,-30,-30,-40,-50]
];

function evaluateBoard(chessObj) {
  const b = chessObj.board();
  let total = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = b[r][c];
      if (!p) continue;
      let val = pieceValues[p.type] || 0;
      const pr = p.color === 'w' ? r : 7 - r;
      if (p.type === 'p') val += pstPawn[pr][c];
      if (p.type === 'n') val += pstKnight[pr][c];
      total += p.color === 'w' ? val : -val;
    }
  }
  return total;
}

function minimax(chessObj, depth, alpha, beta, isMax) {
  if (depth === 0 || chessObj.game_over()) {
    if (chessObj.in_checkmate()) return isMax ? -99999 : 99999;
    return evaluateBoard(chessObj);
  }
  const moves = chessObj.moves({ verbose: true });
  // Сортируем взятия первыми для ускорения
  moves.sort((a, b) => (b.captured ? 10 : 0) - (a.captured ? 10 : 0));

  if (isMax) {
    let maxEval = -Infinity;
    for (const m of moves) {
      chessObj.move(m);
      const ev = minimax(chessObj, depth - 1, alpha, beta, false);
      chessObj.undo();
      if (ev > maxEval) maxEval = ev;
      if (ev > alpha) alpha = ev;
      if (beta <= alpha) break;
    }
    return maxEval;
  } else {
    let minEval = Infinity;
    for (const m of moves) {
      chessObj.move(m);
      const ev = minimax(chessObj, depth - 1, alpha, beta, true);
      chessObj.undo();
      if (ev < minEval) minEval = ev;
      if (ev < beta) beta = ev;
      if (beta <= alpha) break;
    }
    return minEval;
  }
}

function findBestMove(fen) {
  const temp = new Chess(fen);
  const moves = temp.moves({ verbose: true });
  if (moves.length === 0) return null;

  const isWhite = temp.turn() === 'w';
  let bestMove = moves[0];
  let bestVal = isWhite ? -Infinity : Infinity;

  moves.sort((a, b) => (b.captured ? 10 : 0) - (a.captured ? 10 : 0));

  for (const m of moves) {
    temp.move(m);
    const val = minimax(temp, 2, -Infinity, Infinity, !isWhite);
    temp.undo();
    if (isWhite ? val > bestVal : val < bestVal) {
      bestVal = val;
      bestMove = m;
    }
  }
  return { move: bestMove, score: (bestVal / 100).toFixed(1) };
}

document.getElementById('hint-btn').addEventListener('click', () => {
  if (!isVip) return;
  const btn = document.getElementById('hint-btn');
  const hintText = document.getElementById('hint-text');
  btn.textContent = '⏳ ИИ просчитывает...';

  setTimeout(() => {
    const res = findBestMove(game.fen());
    if (res && res.move) {
      showHintArrow(res.move.from, res.move.to);
      document.getElementById('eval-badge').textContent = `Оценка: ${res.score > 0 ? '+' + res.score : res.score}`;
      hintText.textContent = `Лучший ход: ${res.move.from.toUpperCase()} → ${res.move.to.toUpperCase()}`;
    } else {
      hintText.textContent = 'Нет доступных ходов';
    }
    btn.textContent = '⚡ Подсказать лучший ход';
  }, 60);
});

// --- КНОПКИ ПРИГЛАШЕНИЯ И СБРОСА ---
document.getElementById('invite-btn').addEventListener('click', async () => {
  const cleanUrl = `${window.location.origin}/?room=${encodeURIComponent(roomId)}`;
  if (navigator.share) {
    try {
      await navigator.share({
        title: 'Сыграем в 3D Шахматы!',
        text: 'Заходи в мою комнату для партии в 3D-шахматы:',
        url: cleanUrl
      });
      return;
    } catch (e) {}
  }
  try {
    await navigator.clipboard.writeText(cleanUrl);
    const toast = document.getElementById('toast');
    toast.classList.remove('hidden');
    setTimeout(() => toast.classList.add('hidden'), 2500);
  } catch (e) {
    prompt('Скопируйте ссылку для друга:', cleanUrl);
  }
});

document.getElementById('reset-btn').addEventListener('click', () => {
  socket.emit('resetGame');
});

// --- СОКЕТЫ И СТАТУСЫ ---
function updateStatusUI(data) {
  const turnText = document.getElementById('turn-text');
  if (data.isCheckmate) {
    turnText.textContent = data.turn === 'w' ? 'Мат! Победили Чёрные' : 'Мат! Победили Белые';
  } else if (data.isDraw) {
    turnText.textContent = 'Ничья!';
  } else {
    const whose = data.turn === 'w' ? 'Ход Белых' : 'Ход Чёрных';
    const checkStr = data.inCheck ? ' (ШАХ!)' : '';
    turnText.textContent = whose + checkStr;
  }
}

socket.on('connect', () => {
  socket.emit('joinRoom', { roomId, key: secretKey });
});

socket.on('init', (data) => {
  myColor = data.color;
  isVip = data.isVip;

  const badge = document.getElementById('role-badge');
  if (myColor === 'w') {
    badge.textContent = 'Вы: Белые';
    camera.position.set(0, 10.5, 10.5);
  } else if (myColor === 'b') {
    badge.textContent = 'Вы: Чёрные';
    camera.position.set(0, 10.5, -10.5);
  } else {
    badge.textContent = 'Зритель';
  }
  controls.target.set(0, 0, 0);
  controls.update();

  if (isVip) {
    document.getElementById('vip-panel').classList.remove('hidden');
  }

  game.load(data.fen);
  syncBoardWithFen(data.fen);
  updateStatusUI(data);
});

socket.on('moveMade', (data) => {
  game.load(data.fen);
  clearHighlights();
  clearHintArrow();

  if (data.move.captured) {
    playSound('capture');
  } else if (data.inCheck) {
    playSound('check');
  } else {
    playSound('move');
  }

  animateMove(data.move, data.fen, data.isCheckmate);
  updateStatusUI(data);
});

socket.on('gameReset', (data) => {
  game.load(data.fen);
  selectedSquare = null;
  legalMoves = [];
  clearHighlights();
  clearHintArrow();
  syncBoardWithFen(data.fen);
  updateStatusUI({ turn: 'w', inCheck: false, isCheckmate: false, isDraw: false });
});

// --- ГЛАВНЫЙ ЦИКЛ ОТРИСОВКИ ---
const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.getElapsedTime();

  // Переливание неоновых полос по краям доски
  const hue = (elapsed * 0.14) % 1;
  neonStrips.forEach((mat, idx) => {
    mat.color.setHSL((hue + idx * 0.12) % 1, 1.0, 0.55);
  });
  rimLight1.color.setHSL(hue, 1.0, 0.5);
  rimLight2.color.setHSL((hue + 0.5) % 1, 1.0, 0.5);

  // Анимации фигур
  for (let i = animations.length - 1; i >= 0; i--) {
    const anim = animations[i];
    if (anim.type === 'hop') {
      anim.progress += dt * 3.8;
      const t = Math.min(anim.progress, 1);
      anim.mesh.position.lerpVectors(anim.start, anim.end, t);
      anim.mesh.position.y = 0.05 + Math.sin(t * Math.PI) * 1.15;
      if (t >= 1) {
        anim.mesh.position.copy(anim.end);
        animations.splice(i, 1);
        if (anim.onComplete) anim.onComplete();
      }
    } else if (anim.type === 'fall') {
      anim.progress += dt * 1.4;
      anim.mesh.position.addScaledVector(anim.vel, dt);
      anim.vel.y -= 9.8 * dt;
      anim.mesh.rotateOnWorldAxis(anim.rotAxis, dt * 6.5);
      const scale = Math.max(0.01, 1 - anim.progress);
      anim.mesh.scale.setScalar(scale);
      if (anim.progress >= 1) {
        scene.remove(anim.mesh);
        animations.splice(i, 1);
      }
    } else if (anim.type === 'kingFall') {
      anim.progress += dt * 2.2;
      const t = Math.min(anim.progress, 1);
      anim.mesh.rotation.z = t * (Math.PI / 2);
      anim.mesh.position.y = 0.05 + t * 0.25;
      if (t >= 1) animations.splice(i, 1);
    }
  }

  // Искры при ударе
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life -= dt * 1.8;
    p.mesh.position.addScaledVector(p.vel, dt);
    p.vel.y -= 8.0 * dt;
    p.mesh.material.opacity = Math.max(0, p.life);
    if (p.life <= 0) {
      scene.remove(p.mesh);
      particles.splice(i, 1);
    }
  }

  // Пульсация кольца подсказки
  if (hintArrowGroup && hintArrowGroup.userData.ring) {
    const s = 1 + Math.sin(elapsed * 6) * 0.12;
    hintArrowGroup.userData.ring.scale.set(s, s, 1);
  }

  // Лёгкая тряска камеры при взятии
  if (cameraShake > 0) {
    camera.position.x += (Math.random() - 0.5) * cameraShake;
    camera.position.y += (Math.random() - 0.5) * cameraShake;
    cameraShake = Math.max(0, cameraShake - dt * 1.2);
  }

  controls.update();
  renderer.render(scene, camera);
}
animate();

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
