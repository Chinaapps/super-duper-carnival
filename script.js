/* ============================================
   砂糖的炼金工坊 - 主游戏脚本
   Sucrose Alchemy Workshop - Main Game Script

   操作说明：
   - WASD / 虚拟摇杆：移动
   - 空格 / 屏幕右侧跳跃按钮区域：跳跃
   - 鼠标左键 / 攻击按钮：普通攻击（四段连击）
   - E键 / 战技按钮：风灵作成·陆叁零捌
   - Q键 / 爆发按钮：禁·风灵作成·柒伍同构贰型
   - F键 / 采集提示：采集甜甜花
   - Shift（按住）：奔跑
   - 设置齿轮：调整画质与延迟
   ============================================ */

// ============================================
// 1. 全局常量与状态
// ============================================
const GAME = {
  // 玩家状态
  hp: 100,
  maxHp: 100,
  energy: 0,
  maxEnergy: 100,
  flowersCollected: 0,
  totalFlowers: 20,

  // 移动状态
  moveInput: { x: 0, z: 0 },
  isRunning: false,
  isGrounded: true,
  velocity: new THREE.Vector3(),
  speed: 4,
  runSpeed: 8,
  jumpForce: 12,
  gravity: 30,

  // 技能冷却
  attackCombo: 0,
  attackComboTimer: 0,
  skillCooldown: 0,
  skillMaxCooldown: 6,
  burstCooldown: 0,
  burstMaxCooldown: 15,
  burstEnergyCost: 60,

  // 动画状态
  animState: 'idle', // idle, walk, run, jump, attack, skill, burst, hit
  animTime: 0,

  // 云游戏模拟
  simulatedLatency: 0,
  qualityLevel: 1,
  shadowMapSize: 1024,

  // 游戏对象数组
  enemies: [],
  flowers: [],
  projectiles: [],
  effects: [],
  elementOrbs: [],

  // 时间
  deltaTime: 0,
  totalTime: 0,

  // 输入
  keys: {},
  joystickActive: false,
  joystickVector: { x: 0, y: 0 },

  // 相机
  cameraYaw: 0,
  cameraPitch: 0.3,
  cameraDistance: 8,
  cameraTarget: new THREE.Vector3(),
};

// ============================================
// 2. Three.js 核心初始化
// ============================================
const canvas = document.getElementById('game-canvas');
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x87CEEB, 0.015);

// 相机
const camera = new THREE.PerspectiveCamera(
  60, window.innerWidth / window.innerHeight, 0.1, 200
);
camera.position.set(0, 5, 8);

// 渲染器
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  alpha: false,
  powerPreference: 'high-performance'
});
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;

// ============================================
// 3. 灯光系统（含日夜循环）
// ============================================
const ambientLight = new THREE.AmbientLight(0x6688cc, 0.4);
scene.add(ambientLight);

const sunLight = new THREE.DirectionalLight(0xfff5e6, 1.2);
sunLight.position.set(50, 80, 30);
sunLight.castShadow = true;
sunLight.shadow.mapSize.width = 1024;
sunLight.shadow.mapSize.height = 1024;
sunLight.shadow.camera.near = 0.5;
sunLight.shadow.camera.far = 150;
sunLight.shadow.camera.left = -50;
sunLight.shadow.camera.right = 50;
sunLight.shadow.camera.top = 50;
sunLight.shadow.camera.bottom = -50;
sunLight.shadow.bias = -0.0005;
scene.add(sunLight);

const hemiLight = new THREE.HemisphereLight(0x87CEEB, 0x7cb342, 0.5);
scene.add(hemiLight);

// ============================================
// 4. 天空与云朵（ShaderMaterial）
// ============================================
const skyGeo = new THREE.SphereGeometry(100, 32, 32);
const skyMat = new THREE.ShaderMaterial({
  uniforms: {
    uTime: { value: 0 },
    uSunPos: { value: new THREE.Vector3(0.3, 0.8, 0.2) }
  },
  vertexShader: `
    varying vec3 vWorldPos;
    void main() {
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorldPos = wp.xyz;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform float uTime;
    uniform vec3 uSunPos;
    varying vec3 vWorldPos;

    // 噪声函数
    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
    }
    float noise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      float a = hash(i);
      float b = hash(i + vec2(1.0, 0.0));
      float c = hash(i + vec2(0.0, 1.0));
      float d = hash(i + vec2(1.0, 1.0));
      return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
    }
    float fbm(vec2 p) {
      float v = 0.0;
      float a = 0.5;
      for(int i = 0; i < 4; i++) {
        v += a * noise(p);
        p *= 2.0;
        a *= 0.5;
      }
      return v;
    }

    void main() {
      vec3 dir = normalize(vWorldPos);
      float y = dir.y;

      // 渐变天空：底部淡蓝 -> 顶部淡粉
      vec3 skyBottom = vec3(0.53, 0.81, 0.92); // 淡蓝
      vec3 skyTop = vec3(0.96, 0.76, 0.82);    // 淡粉
      vec3 skyColor = mix(skyBottom, skyTop, smoothstep(-0.1, 0.6, y));

      // 太阳
      float sunDot = max(dot(dir, normalize(uSunPos)), 0.0);
      vec3 sunColor = vec3(1.0, 0.95, 0.8) * pow(sunDot, 64.0) * 2.0;
      vec3 sunGlow = vec3(1.0, 0.9, 0.7) * pow(sunDot, 8.0) * 0.3;

      // 云朵
      vec2 cloudUV = dir.xz / (dir.y + 0.3) * 0.5;
      cloudUV += uTime * 0.01;
      float cloudNoise = fbm(cloudUV * 3.0);
      float cloudMask = smoothstep(0.45, 0.65, cloudNoise) * smoothstep(0.0, 0.3, y);
      vec3 cloudColor = vec3(1.0, 1.0, 1.0) * 0.9;

      skyColor = mix(skyColor, cloudColor, cloudMask * 0.7);
      skyColor += sunColor + sunGlow;

      gl_FragColor = vec4(skyColor, 1.0);
    }
  `,
  side: THREE.BackSide,
  depthWrite: false
});
const skyMesh = new THREE.Mesh(skyGeo, skyMat);
scene.add(skyMesh);

// ============================================
// 5. 地形生成（连绵丘陵）
// ============================================
function createTerrain() {
  const size = 120;
  const segments = 80;
  const geo = new THREE.PlaneGeometry(size, size, segments, segments);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  const colors = [];
  const colorGrass = new THREE.Color(0x7cb342);
  const colorDirt = new THREE.Color(0x8d6e63);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    // 多层噪声生成丘陵
    let y = Math.sin(x * 0.08) * Math.cos(z * 0.08) * 2.5;
    y += Math.sin(x * 0.15 + 1.3) * Math.cos(z * 0.12 + 0.7) * 1.2;
    y += Math.sin(x * 0.05 + z * 0.03) * 3.0;
    y = Math.max(y, -2);
    pos.setY(i, y);

    // 顶点颜色：高处草绿，低处土褐
    const t = THREE.MathUtils.clamp((y + 2) / 6, 0, 1);
    const c = colorDirt.clone().lerp(colorGrass, t);
    colors.push(c.r, c.g, c.b);
  }

  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.9,
    metalness: 0.0
  });

  const terrain = new THREE.Mesh(geo, mat);
  terrain.receiveShadow = true;
  terrain.name = 'terrain';
  scene.add(terrain);

  return terrain;
}
const terrainMesh = createTerrain();

// 地形高度查询函数
function getTerrainHeight(x, z) {
  let y = Math.sin(x * 0.08) * Math.cos(z * 0.08) * 2.5;
  y += Math.sin(x * 0.15 + 1.3) * Math.cos(z * 0.12 + 0.7) * 1.2;
  y += Math.sin(x * 0.05 + z * 0.03) * 3.0;
  return Math.max(y, -2);
}

// ============================================
// 6. 植被系统（树木、灌木、草地）
// ============================================
function createVegetation() {
  // 树木
  const treeGroup = new THREE.Group();
  for (let i = 0; i < 40; i++) {
    const x = (Math.random() - 0.5) * 90;
    const z = (Math.random() - 0.5) * 90;
    const y = getTerrainHeight(x, z);
    if (y < -0.5) continue; // 不在太低处种树

    const tree = new THREE.Group();

    // 树干
    const trunkGeo = new THREE.CylinderGeometry(0.15, 0.25, 2.5, 6);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5d4037, roughness: 0.95 });
    const trunk = new THREE.Mesh(trunkGeo, trunkMat);
    trunk.position.y = 1.25;
    trunk.castShadow = true;
    tree.add(trunk);

    // 树冠（多层圆锥）
    const crownColors = [0x2e7d32, 0x388e3c, 0x43a047, 0x1b5e20];
    const crownColor = crownColors[Math.floor(Math.random() * crownColors.length)];
    for (let j = 0; j < 3; j++) {
      const coneGeo = new THREE.ConeGeometry(1.2 - j * 0.25, 1.8, 7);
      const coneMat = new THREE.MeshStandardMaterial({ color: crownColor, roughness: 0.8 });
      const cone = new THREE.Mesh(coneGeo, coneMat);
      cone.position.y = 2.8 + j * 1.0;
      cone.castShadow = true;
      tree.add(cone);
    }

    tree.position.set(x, y, z);
    const scale = 0.8 + Math.random() * 0.6;
    tree.scale.set(scale, scale, scale);
    treeGroup.add(tree);
  }
  scene.add(treeGroup);

  // 灌木（半圆球体）
  const bushGroup = new THREE.Group();
  for (let i = 0; i < 60; i++) {
    const x = (Math.random() - 0.5) * 100;
    const z = (Math.random() - 0.5) * 100;
    const y = getTerrainHeight(x, z);

    const bushGeo = new THREE.SphereGeometry(0.4 + Math.random() * 0.5, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2);
    const bushMat = new THREE.MeshStandardMaterial({ 
      color: new THREE.Color().setHSL(0.25 + Math.random() * 0.08, 0.6, 0.35 + Math.random() * 0.15),
      roughness: 0.9 
    });
    const bush = new THREE.Mesh(bushGeo, bushMat);
    bush.position.set(x, y, z);
    bush.castShadow = true;
    bushGroup.add(bush);
  }
  scene.add(bushGroup);

  // 草地（InstancedMesh）
  const bladeGeo = new THREE.PlaneGeometry(0.08, 0.4);
  bladeGeo.translate(0, 0.2, 0);
  const bladeMat = new THREE.MeshStandardMaterial({ 
    color: 0x8bc34a, 
    side: THREE.DoubleSide,
    roughness: 0.8 
  });
  const grassCount = 3000;
  const grassMesh = new THREE.InstancedMesh(bladeGeo, bladeMat, grassCount);
  const dummy = new THREE.Object3D();

  for (let i = 0; i < grassCount; i++) {
    const x = (Math.random() - 0.5) * 100;
    const z = (Math.random() - 0.5) * 100;
    const y = getTerrainHeight(x, z);
    dummy.position.set(x, y, z);
    dummy.rotation.y = Math.random() * Math.PI;
    const s = 0.8 + Math.random() * 0.6;
    dummy.scale.set(s, s * (0.8 + Math.random() * 0.5), s);
    dummy.updateMatrix();
    grassMesh.setMatrixAt(i, dummy.matrix);
  }
  grassMesh.receiveShadow = true;
  grassMesh.name = 'grass';
  scene.add(grassMesh);
}
createVegetation();

// ============================================
// 7. 粒子氛围（花瓣、晶蝶）
// ============================================
function createAmbientParticles() {
  // 花瓣
  const petalCount = 200;
  const petalGeo = new THREE.PlaneGeometry(0.1, 0.1);
  const petalMat = new THREE.MeshBasicMaterial({ 
    color: 0xffb7c5, 
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.7
  });
  const petals = new THREE.InstancedMesh(petalGeo, petalMat, petalCount);
  const petalData = [];
  const dummy = new THREE.Object3D();

  for (let i = 0; i < petalCount; i++) {
    const x = (Math.random() - 0.5) * 80;
    const y = 2 + Math.random() * 8;
    const z = (Math.random() - 0.5) * 80;
    dummy.position.set(x, y, z);
    dummy.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, 0);
    dummy.updateMatrix();
    petals.setMatrixAt(i, dummy.matrix);
    petalData.push({
      x, y, z,
      rx: Math.random() * Math.PI,
      ry: Math.random() * Math.PI,
      speed: 0.3 + Math.random() * 0.5,
      drift: (Math.random() - 0.5) * 0.5
    });
  }
  petals.name = 'petals';
  petals.userData = { data: petalData };
  scene.add(petals);

  // 晶蝶（发光小平面）
  const butterflyCount = 15;
  const bfGeo = new THREE.PlaneGeometry(0.15, 0.1);
  const bfMat = new THREE.MeshBasicMaterial({ 
    color: 0x00e5ff, 
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.8
  });
  const butterflies = new THREE.InstancedMesh(bfGeo, bfMat, butterflyCount);
  const bfData = [];

  for (let i = 0; i < butterflyCount; i++) {
    const x = (Math.random() - 0.5) * 60;
    const y = 1.5 + Math.random() * 4;
    const z = (Math.random() - 0.5) * 60;
    dummy.position.set(x, y, z);
    dummy.updateMatrix();
    butterflies.setMatrixAt(i, dummy.matrix);
    bfData.push({
      x, y, z,
      angle: Math.random() * Math.PI * 2,
      radius: 2 + Math.random() * 4,
      speed: 0.5 + Math.random() * 1.0,
      height: y,
      wingSpeed: 5 + Math.random() * 5
    });
  }
  butterflies.name = 'butterflies';
  butterflies.userData = { data: bfData };
  scene.add(butterflies);
}
createAmbientParticles();

// ============================================
// 8. 元素球（火水冰雷）
// ============================================
function createElementOrbs() {
  const elements = [
    { type: 'pyro', color: 0xff5722, pos: [15, 3, 10] },
    { type: 'hydro', color: 0x2196f3, pos: [-12, 3, 18] },
    { type: 'cryo', color: 0x00bcd4, pos: [20, 3, -15] },
    { type: 'electro', color: 0x9c27b0, pos: [-18, 3, -8] }
  ];

  elements.forEach(el => {
    const group = new THREE.Group();

    // 核心球
    const coreGeo = new THREE.SphereGeometry(0.4, 16, 16);
    const coreMat = new THREE.MeshStandardMaterial({
      color: el.color,
      emissive: el.color,
      emissiveIntensity: 0.6,
      transparent: true,
      opacity: 0.9
    });
    const core = new THREE.Mesh(coreGeo, coreMat);
    group.add(core);

    // 外圈光环
    const ringGeo = new THREE.TorusGeometry(0.6, 0.05, 8, 24);
    const ringMat = new THREE.MeshBasicMaterial({ color: el.color, transparent: true, opacity: 0.5 });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = Math.PI / 2;
    group.add(ring);

    group.position.set(el.pos[0], el.pos[1], el.pos[2]);
    group.userData = { 
      type: 'elementOrb', 
      element: el.type, 
      color: el.color,
      baseY: el.pos[1],
      ring: ring
    };
    scene.add(group);
    GAME.elementOrbs.push(group);
  });
}
createElementOrbs();

console.log("[初始化] 场景、灯光、地形、植被、氛围粒子、元素球 加载完成");

// ============================================
// 9. 砂糖角色模型构建（基本几何体组合）
// ============================================

const Sucrose = {
  mesh: null,
  parts: {},

  build() {
    const group = new THREE.Group();
    group.name = 'sucrose';

    // --- 材质定义 ---
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xfce4d6, roughness: 0.6 });
    const hairMainMat = new THREE.MeshStandardMaterial({ color: 0xaed581, roughness: 0.7 });
    const hairBlueMat = new THREE.MeshStandardMaterial({ color: 0x4fc3f7, roughness: 0.6 });
    const dressMat = new THREE.MeshStandardMaterial({ color: 0x1a237e, roughness: 0.5 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 });
    const blackMat = new THREE.MeshStandardMaterial({ color: 0x212121, roughness: 0.6 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xffd54f, metalness: 0.6, roughness: 0.3 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.1, metalness: 0.8 });
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0xc68a3c, roughness: 0.3 });
    const pupilMat = new THREE.MeshStandardMaterial({ color: 0x3e2723, roughness: 0.2 });
    const earMat = new THREE.MeshStandardMaterial({ color: 0x8bc34a, roughness: 0.7 });
    const earDarkMat = new THREE.MeshStandardMaterial({ color: 0x33691e, roughness: 0.8 });
    const capeMat = new THREE.MeshStandardMaterial({ 
      color: 0xffffff, 
      transparent: true, 
      opacity: 0.6, 
      side: THREE.DoubleSide,
      roughness: 0.8 
    });
    const anemoMat = new THREE.MeshStandardMaterial({ 
      color: 0x00e5ff, 
      emissive: 0x00e5ff, 
      emissiveIntensity: 0.5,
      roughness: 0.2,
      metalness: 0.3
    });

    // ========== 头部 ==========
    const headGroup = new THREE.Group();
    headGroup.name = 'head';

    // 头部球体
    const headGeo = new THREE.SphereGeometry(0.25, 16, 16);
    const head = new THREE.Mesh(headGeo, skinMat);
    head.castShadow = true;
    headGroup.add(head);

    // 眼睛（琥珀色）
    const eyeGeo = new THREE.SphereGeometry(0.045, 12, 12);
    const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
    leftEye.position.set(-0.08, 0.02, 0.2);
    leftEye.scale.set(1, 0.8, 0.5);
    headGroup.add(leftEye);

    const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
    rightEye.position.set(0.08, 0.02, 0.2);
    rightEye.scale.set(1, 0.8, 0.5);
    headGroup.add(rightEye);

    // 瞳孔
    const pupilGeo = new THREE.CircleGeometry(0.025, 12);
    const leftPupil = new THREE.Mesh(pupilGeo, pupilMat);
    leftPupil.position.set(-0.08, 0.02, 0.235);
    headGroup.add(leftPupil);

    const rightPupil = new THREE.Mesh(pupilGeo, pupilMat);
    rightPupil.position.set(0.08, 0.02, 0.235);
    headGroup.add(rightPupil);

    // 眼镜（两个圆环+鼻梁）
    const glassRingGeo = new THREE.TorusGeometry(0.08, 0.015, 8, 16);
    const leftGlass = new THREE.Mesh(glassRingGeo, glassMat);
    leftGlass.position.set(-0.08, 0.04, 0.22);
    headGroup.add(leftGlass);

    const rightGlass = new THREE.Mesh(glassRingGeo, glassMat);
    rightGlass.position.set(0.08, 0.04, 0.22);
    headGroup.add(rightGlass);

    const bridgeGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.08, 6);
    const bridge = new THREE.Mesh(bridgeGeo, glassMat);
    bridge.rotation.z = Math.PI / 2;
    bridge.position.set(0, 0.04, 0.22);
    headGroup.add(bridge);

    // 兽耳（扁平圆锥）
    function createEar(side) {
      const earGroup = new THREE.Group();
      const earGeo = new THREE.ConeGeometry(0.08, 0.2, 8);
      earGeo.scale(1, 1, 0.4);
      const ear = new THREE.Mesh(earGeo, earMat);
      ear.position.y = 0.1;
      earGroup.add(ear);

      // 耳朵内侧深色
      const innerGeo = new THREE.ConeGeometry(0.05, 0.15, 8);
      innerGeo.scale(1, 1, 0.3);
      const inner = new THREE.Mesh(innerGeo, earDarkMat);
      inner.position.set(0, 0.1, 0.02);
      earGroup.add(inner);

      earGroup.position.set(side * 0.22, 0.15, 0);
      earGroup.rotation.z = side * 0.3;
      earGroup.rotation.x = -0.2;
      return earGroup;
    }
    headGroup.add(createEar(-1));
    headGroup.add(createEar(1));

    // 发型（主发 - 多个扁长方体组合成短发低马尾）
    const hairGroup = new THREE.Group();
    hairGroup.name = 'hair';

    // 头顶发束
    const topHairGeo = new THREE.BoxGeometry(0.45, 0.12, 0.4);
    const topHair = new THREE.Mesh(topHairGeo, hairMainMat);
    topHair.position.set(0, 0.22, -0.05);
    hairGroup.add(topHair);

    // 刘海（前侧）
    const bangGeo = new THREE.BoxGeometry(0.4, 0.15, 0.15);
    const bang = new THREE.Mesh(bangGeo, hairMainMat);
    bang.position.set(0, 0.15, 0.18);
    hairGroup.add(bang);

    // 侧发
    const sideHairGeo = new THREE.BoxGeometry(0.08, 0.3, 0.2);
    const leftSideHair = new THREE.Mesh(sideHairGeo, hairMainMat);
    leftSideHair.position.set(-0.22, 0.05, 0);
    hairGroup.add(leftSideHair);

    const rightSideHair = new THREE.Mesh(sideHairGeo, hairMainMat);
    rightSideHair.position.set(0.22, 0.05, 0);
    hairGroup.add(rightSideHair);

    // 低马尾
    const ponytailGeo = new THREE.BoxGeometry(0.15, 0.35, 0.12);
    const ponytail = new THREE.Mesh(ponytailGeo, hairMainMat);
    ponytail.position.set(0, -0.05, -0.22);
    ponytail.rotation.x = 0.3;
    hairGroup.add(ponytail);

    // 挑染（右侧刘海蓝色）
    const highlightGeo = new THREE.BoxGeometry(0.04, 0.25, 0.06);
    const highlight = new THREE.Mesh(highlightGeo, hairBlueMat);
    highlight.position.set(0.18, 0.1, 0.2);
    highlight.rotation.z = -0.2;
    hairGroup.add(highlight);

    headGroup.add(hairGroup);
    headGroup.position.y = 1.55;
    group.add(headGroup);
    this.parts.head = headGroup;
    this.parts.hair = hairGroup;

    // ========== 身体 ==========
    const bodyGroup = new THREE.Group();
    bodyGroup.name = 'body';

    // 上衣（蓝黑色短裙）
    const dressGeo = new THREE.BoxGeometry(0.35, 0.5, 0.25);
    const dress = new THREE.Mesh(dressGeo, dressMat);
    dress.position.y = 1.15;
    dress.castShadow = true;
    bodyGroup.add(dress);

    // 裙子下摆（梯形）
    const skirtGeo = new THREE.CylinderGeometry(0.22, 0.32, 0.25, 8);
    const skirt = new THREE.Mesh(skirtGeo, dressMat);
    skirt.position.y = 0.78;
    skirt.castShadow = true;
    bodyGroup.add(skirt);

    // 肩部金色装饰
    const shoulderGeo = new THREE.BoxGeometry(0.1, 0.1, 0.1);
    const leftShoulder = new THREE.Mesh(shoulderGeo, goldMat);
    leftShoulder.position.set(-0.22, 1.32, 0);
    bodyGroup.add(leftShoulder);

    const rightShoulder = new THREE.Mesh(shoulderGeo, goldMat);
    rightShoulder.position.set(0.22, 1.32, 0);
    bodyGroup.add(rightShoulder);

    // 内衬白色长袖
    const sleeveGeo = new THREE.CylinderGeometry(0.06, 0.05, 0.35, 8);
    const leftSleeve = new THREE.Mesh(sleeveGeo, whiteMat);
    leftSleeve.position.set(-0.22, 1.15, 0);
    leftSleeve.rotation.z = 0.2;
    bodyGroup.add(leftSleeve);

    const rightSleeve = new THREE.Mesh(sleeveGeo, whiteMat);
    rightSleeve.position.set(0.22, 1.15, 0);
    rightSleeve.rotation.z = -0.2;
    bodyGroup.add(rightSleeve);

    // 手套（白色厚实）
    const gloveGeo = new THREE.SphereGeometry(0.06, 8, 8);
    gloveGeo.scale(1, 1.3, 1);
    const leftGlove = new THREE.Mesh(gloveGeo, whiteMat);
    leftGlove.position.set(-0.28, 0.95, 0.05);
    bodyGroup.add(leftGlove);

    const rightGlove = new THREE.Mesh(gloveGeo, whiteMat);
    rightGlove.position.set(0.28, 0.95, 0.05);
    bodyGroup.add(rightGlove);

    // 披风（半透明薄片）
    const capeGeo = new THREE.PlaneGeometry(0.35, 0.6);
    const leftCape = new THREE.Mesh(capeGeo, capeMat);
    leftCape.position.set(-0.12, 1.0, -0.15);
    leftCape.rotation.y = 0.15;
    bodyGroup.add(leftCape);

    const rightCape = new THREE.Mesh(capeGeo, capeMat);
    rightCape.position.set(0.12, 1.0, -0.15);
    rightCape.rotation.y = -0.15;
    bodyGroup.add(rightCape);

    this.parts.capes = [leftCape, rightCape];

    // 绒领（黑色圆环）
    const collarGeo = new THREE.TorusGeometry(0.13, 0.04, 8, 16);
    const collar = new THREE.Mesh(collarGeo, blackMat);
    collar.position.set(0, 1.38, 0);
    collar.rotation.x = Math.PI / 2;
    bodyGroup.add(collar);

    // 神之眼（领口风元素标志）
    const visionGroup = new THREE.Group();
    const visionBaseGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.03, 16);
    const visionBase = new THREE.Mesh(visionBaseGeo, anemoMat);
    visionBase.rotation.x = Math.PI / 2;
    visionGroup.add(visionBase);

    // 风元素标志（圆环+三叶）
    const vRingGeo = new THREE.TorusGeometry(0.035, 0.008, 8, 16);
    const vRing = new THREE.Mesh(vRingGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }));
    vRing.position.z = 0.02;
    visionGroup.add(vRing);

    for (let i = 0; i < 3; i++) {
      const leafGeo = new THREE.ConeGeometry(0.015, 0.04, 4);
      const leaf = new THREE.Mesh(leafGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }));
      const angle = (i / 3) * Math.PI * 2;
      leaf.position.set(Math.cos(angle) * 0.02, Math.sin(angle) * 0.02, 0.02);
      leaf.rotation.z = angle - Math.PI / 2;
      visionGroup.add(leaf);
    }

    visionGroup.position.set(0.12, 1.35, 0.12);
    bodyGroup.add(visionGroup);

    group.add(bodyGroup);
    this.parts.body = bodyGroup;

    // ========== 手臂（独立用于动画） ==========
    function createArm(side) {
      const armGroup = new THREE.Group();

      // 上臂
      const upperArmGeo = new THREE.CylinderGeometry(0.045, 0.04, 0.3, 8);
      const upperArm = new THREE.Mesh(upperArmGeo, whiteMat);
      upperArm.position.y = -0.15;
      upperArm.castShadow = true;
      armGroup.add(upperArm);

      // 前臂
      const forearmGeo = new THREE.CylinderGeometry(0.04, 0.035, 0.28, 8);
      const forearm = new THREE.Mesh(forearmGeo, whiteMat);
      forearm.position.y = -0.42;
      forearm.castShadow = true;
      armGroup.add(forearm);

      // 手套
      const handGeo = new THREE.SphereGeometry(0.045, 8, 8);
      const hand = new THREE.Mesh(handGeo, whiteMat);
      hand.position.y = -0.58;
      armGroup.add(hand);

      armGroup.position.set(side * 0.22, 1.3, 0);
      return armGroup;
    }

    const leftArm = createArm(-1);
    const rightArm = createArm(1);
    group.add(leftArm);
    group.add(rightArm);
    this.parts.leftArm = leftArm;
    this.parts.rightArm = rightArm;

    // ========== 腿部 ==========
    function createLeg(side) {
      const legGroup = new THREE.Group();

      // 大腿
      const thighGeo = new THREE.CylinderGeometry(0.055, 0.05, 0.35, 8);
      const thigh = new THREE.Mesh(thighGeo, blackMat);
      thigh.position.y = -0.175;
      thigh.castShadow = true;
      legGroup.add(thigh);

      // 小腿（吊带袜）
      const calfGeo = new THREE.CylinderGeometry(0.045, 0.04, 0.35, 8);
      const calf = new THREE.Mesh(calfGeo, blackMat);
      calf.position.y = -0.52;
      calf.castShadow = true;
      legGroup.add(calf);

      // 靴子
      const bootGeo = new THREE.BoxGeometry(0.1, 0.12, 0.14);
      const boot = new THREE.Mesh(bootGeo, whiteMat);
      boot.position.y = -0.72;
      boot.castShadow = true;
      legGroup.add(boot);

      // 靴头
      const toeGeo = new THREE.SphereGeometry(0.05, 8, 8);
      toeGeo.scale(1, 0.6, 1.2);
      const toe = new THREE.Mesh(toeGeo, whiteMat);
      toe.position.set(0, -0.75, 0.04);
      legGroup.add(toe);

      legGroup.position.set(side * 0.1, 0.65, 0);
      return legGroup;
    }

    const leftLeg = createLeg(-1);
    const rightLeg = createLeg(1);
    group.add(leftLeg);
    group.add(rightLeg);
    this.parts.leftLeg = leftLeg;
    this.parts.rightLeg = rightLeg;

    // 初始位置
    group.position.set(0, 0, 0);
    scene.add(group);
    this.mesh = group;

    return group;
  },

  // 获取角色世界位置
  getPosition() {
    return this.mesh.position.clone();
  },

  // 设置角色朝向
  setRotation(y) {
    this.mesh.rotation.y = y;
  }
};

Sucrose.build();
console.log("[模型] 砂糖角色模型构建完成");

// ============================================
// 10. 动画状态机系统
// ============================================

const Animator = {
  // 各部位初始旋转/位置记录
  initialState: {},

  init() {
    // 记录初始姿态用于复位
    this.initialState = {
      headY: Sucrose.parts.head.rotation.y,
      leftArmRot: Sucrose.parts.leftArm.rotation.clone(),
      rightArmRot: Sucrose.parts.rightArm.rotation.clone(),
      leftLegRot: Sucrose.parts.leftLeg.rotation.clone(),
      rightLegRot: Sucrose.parts.rightLeg.rotation.clone(),
      bodyY: Sucrose.parts.body.position.y
    };
  },

  // 主更新函数，每帧调用
  update(dt, time) {
    const s = GAME.animState;
    const t = GAME.animTime;
    const parts = Sucrose.parts;
    const mesh = Sucrose.mesh;

    // 基础呼吸（所有状态都有）
    const breath = Math.sin(time * 2) * 0.015;
    parts.body.position.y = 1.15 + breath;
    parts.head.position.y = 1.55 + breath * 0.5;

    // 头发和披风摆动
    const wind = Math.sin(time * 3) * 0.05;
    parts.hair.rotation.z = wind * 0.3;
    parts.capes.forEach((cape, i) => {
      cape.rotation.z = (i === 0 ? 0.15 : -0.15) + wind * (i === 0 ? -0.5 : 0.5);
    });

    switch (s) {
      case 'idle':
        this.animateIdle(time);
        break;
      case 'walk':
        this.animateWalk(time);
        break;
      case 'run':
        this.animateRun(time);
        break;
      case 'jump':
        this.animateJump(t);
        break;
      case 'attack':
        this.animateAttack(t);
        break;
      case 'skill':
        this.animateSkill(t);
        break;
      case 'burst':
        this.animateBurst(t);
        break;
      case 'hit':
        this.animateHit(t);
        break;
    }

    // 动画计时器更新
    GAME.animTime += dt;
  },

  // --- 待机动画 ---
  animateIdle(time) {
    const parts = Sucrose.parts;
    // 轻微身体起伏已在基础呼吸中
    // 手臂自然下垂轻微摆动
    parts.leftArm.rotation.z = 0.2 + Math.sin(time * 1.5) * 0.05;
    parts.rightArm.rotation.z = -0.2 - Math.sin(time * 1.5 + 1) * 0.05;
    parts.leftArm.rotation.x = 0;
    parts.rightArm.rotation.x = 0;

    // 腿部直立
    parts.leftLeg.rotation.x = 0;
    parts.rightLeg.rotation.x = 0;
    parts.leftLeg.position.z = 0;
    parts.rightLeg.position.z = 0;

    // 头部轻微转动
    parts.head.rotation.y = Math.sin(time * 0.7) * 0.1;
    parts.head.rotation.x = 0;
  },

  // --- 行走动画 ---
  animateWalk(time) {
    const parts = Sucrose.parts;
    const speed = 6;
    const amp = 0.4;

    // 身体前倾
    Sucrose.mesh.rotation.x = THREE.MathUtils.lerp(Sucrose.mesh.rotation.x, 0.05, 0.1);

    // 手臂交替摆动
    parts.leftArm.rotation.x = Math.sin(time * speed) * amp;
    parts.rightArm.rotation.x = Math.sin(time * speed + Math.PI) * amp;
    parts.leftArm.rotation.z = 0.2;
    parts.rightArm.rotation.z = -0.2;

    // 腿部踏步
    parts.leftLeg.rotation.x = Math.sin(time * speed + Math.PI) * amp * 0.8;
    parts.rightLeg.rotation.x = Math.sin(time * speed) * amp * 0.8;

    // 身体上下
    Sucrose.mesh.position.y = Math.abs(Math.sin(time * speed * 2)) * 0.05;
  },

  // --- 奔跑动画 ---
  animateRun(time) {
    const parts = Sucrose.parts;
    const speed = 10;
    const amp = 0.7;

    // 身体俯冲姿态
    Sucrose.mesh.rotation.x = THREE.MathUtils.lerp(Sucrose.mesh.rotation.x, 0.15, 0.1);

    // 手臂大幅摆动
    parts.leftArm.rotation.x = Math.sin(time * speed) * amp;
    parts.rightArm.rotation.x = Math.sin(time * speed + Math.PI) * amp;
    parts.leftArm.rotation.z = 0.3;
    parts.rightArm.rotation.z = -0.3;

    // 腿部大步
    parts.leftLeg.rotation.x = Math.sin(time * speed + Math.PI) * amp;
    parts.rightLeg.rotation.x = Math.sin(time * speed) * amp;

    // 身体更明显的上下
    Sucrose.mesh.position.y = Math.abs(Math.sin(time * speed * 2)) * 0.08;

    // 头发和披风向后飘
    parts.hair.rotation.x = -0.2;
    parts.capes.forEach(cape => {
      cape.rotation.x = 0.3;
    });
  },

  // --- 跳跃动画（基于动画时间t） ---
  animateJump(t) {
    const parts = Sucrose.parts;

    if (t < 0.15) {
      // 起跳蓄力：腿收缩
      const p = t / 0.15;
      parts.leftLeg.rotation.x = -0.5 * p;
      parts.rightLeg.rotation.x = -0.5 * p;
      parts.body.position.y = 1.15 - 0.1 * p;
      parts.leftArm.rotation.x = -0.3 * p;
      parts.rightArm.rotation.x = -0.3 * p;
    } else if (t < 0.5) {
      // 滞空：手臂上举
      const p = (t - 0.15) / 0.35;
      parts.leftArm.rotation.x = -0.3 - 2.0 * p;
      parts.rightArm.rotation.x = -0.3 - 2.0 * p;
      parts.leftLeg.rotation.x = 0.3;
      parts.rightLeg.rotation.x = 0.3;
      parts.hair.rotation.x = -0.4;
    } else if (t < 0.7) {
      // 落地缓冲：蹲下
      const p = (t - 0.5) / 0.2;
      parts.leftLeg.rotation.x = 0.3 + 0.4 * p;
      parts.rightLeg.rotation.x = 0.3 + 0.4 * p;
      parts.body.position.y = 1.15 - 0.15 * p;
      parts.leftArm.rotation.x = -2.0 + 1.5 * p;
      parts.rightArm.rotation.x = -2.0 + 1.5 * p;
    } else {
      // 恢复站立
      const p = (t - 0.7) / 0.3;
      parts.leftLeg.rotation.x = 0.7 * (1 - p);
      parts.rightLeg.rotation.x = 0.7 * (1 - p);
      parts.body.position.y = 1.0 + 0.15 * p;
      parts.leftArm.rotation.x = -0.5 * (1 - p);
      parts.rightArm.rotation.x = -0.5 * (1 - p);

      if (t > 1.0) {
        GAME.animState = GAME.isGrounded ? 'idle' : 'jump';
        GAME.animTime = 0;
      }
    }
  },

  // --- 攻击动画（四段连击） ---
  animateAttack(t) {
    const parts = Sucrose.parts;
    const combo = GAME.attackCombo;
    const duration = 0.35;
    const p = Math.min(t / duration, 1);

    // 根据连击段数决定手臂挥动方向
    let armAngle = 0;
    let bodyTwist = 0;

    switch (combo) {
      case 1: // 第一段：右手向前挥
        armAngle = Math.sin(p * Math.PI) * 1.5;
        parts.rightArm.rotation.x = -armAngle;
        parts.rightArm.rotation.z = -0.5;
        parts.leftArm.rotation.x = 0.3;
        bodyTwist = -0.2 * Math.sin(p * Math.PI);
        break;
      case 2: // 第二段：左手横扫
        armAngle = Math.sin(p * Math.PI) * 1.5;
        parts.leftArm.rotation.x = -armAngle;
        parts.leftArm.rotation.z = 0.5;
        parts.rightArm.rotation.x = 0.3;
        bodyTwist = 0.2 * Math.sin(p * Math.PI);
        break;
      case 3: // 第三段：双手下劈
        armAngle = Math.sin(p * Math.PI) * 2.0;
        parts.leftArm.rotation.x = -armAngle;
        parts.rightArm.rotation.x = -armAngle;
        bodyTwist = 0;
        break;
      case 4: // 第四段：转身大范围挥击
        armAngle = Math.sin(p * Math.PI) * 2.5;
        parts.rightArm.rotation.x = -armAngle;
        parts.rightArm.rotation.y = armAngle * 0.5;
        parts.leftArm.rotation.x = -armAngle * 0.5;
        bodyTwist = Math.sin(p * Math.PI) * 0.8;
        break;
    }

    Sucrose.mesh.rotation.y += bodyTwist;

    // 攻击结束回归idle
    if (t > duration + 0.15) {
      GAME.animState = 'idle';
      GAME.animTime = 0;
    }
  },

  // --- 元素战技动画 ---
  animateSkill(t) {
    const parts = Sucrose.parts;
    const duration = 0.8;
    const p = Math.min(t / duration, 1);

    if (p < 0.3) {
      // 蓄力：手臂后拉，身体后仰
      const phase = p / 0.3;
      parts.leftArm.rotation.x = -1.2 * phase;
      parts.rightArm.rotation.x = -1.2 * phase;
      parts.leftArm.rotation.z = 0.3 * phase;
      parts.rightArm.rotation.z = -0.3 * phase;
      Sucrose.mesh.rotation.x = -0.15 * phase;
    } else if (p < 0.5) {
      // 前推
      const phase = (p - 0.3) / 0.2;
      parts.leftArm.rotation.x = -1.2 + 2.0 * phase;
      parts.rightArm.rotation.x = -1.2 + 2.0 * phase;
      Sucrose.mesh.rotation.x = -0.15 + 0.3 * phase;
    } else {
      // 恢复
      const phase = (p - 0.5) / 0.5;
      parts.leftArm.rotation.x = 0.8 * (1 - phase);
      parts.rightArm.rotation.x = 0.8 * (1 - phase);
      Sucrose.mesh.rotation.x = 0.15 * (1 - phase);
    }

    if (t > duration + 0.2) {
      GAME.animState = 'idle';
      GAME.animTime = 0;
    }
  },

  // --- 元素爆发动画 ---
  animateBurst(t) {
    const parts = Sucrose.parts;
    const duration = 1.2;
    const p = Math.min(t / duration, 1);

    if (p < 0.25) {
      // 双手举过头顶
      const phase = p / 0.25;
      parts.leftArm.rotation.x = -Math.PI * 0.8 * phase;
      parts.rightArm.rotation.x = -Math.PI * 0.8 * phase;
      parts.leftArm.rotation.z = 0.5 * phase;
      parts.rightArm.rotation.z = -0.5 * phase;
    } else if (p < 0.5) {
      // 保持高举
      parts.leftArm.rotation.x = -Math.PI * 0.8;
      parts.rightArm.rotation.x = -Math.PI * 0.8;
    } else if (p < 0.7) {
      // 向前抛掷
      const phase = (p - 0.5) / 0.2;
      parts.leftArm.rotation.x = -Math.PI * 0.8 + Math.PI * 1.3 * phase;
      parts.rightArm.rotation.x = -Math.PI * 0.8 + Math.PI * 1.3 * phase;
      Sucrose.mesh.rotation.x = 0.2 * phase;
    } else {
      // 恢复
      const phase = (p - 0.7) / 0.3;
      parts.leftArm.rotation.x = 0.5 * (1 - phase);
      parts.rightArm.rotation.x = 0.5 * (1 - phase);
      Sucrose.mesh.rotation.x = 0.2 * (1 - phase);
    }

    if (t > duration + 0.3) {
      GAME.animState = 'idle';
      GAME.animTime = 0;
    }
  },

  // --- 受击动画 ---
  animateHit(t) {
    const parts = Sucrose.parts;
    const p = Math.min(t / 0.4, 1);

    // 身体后仰
    Sucrose.mesh.rotation.x = -0.3 * Math.sin(p * Math.PI);
    parts.leftArm.rotation.x = 0.5 * Math.sin(p * Math.PI);
    parts.rightArm.rotation.x = 0.5 * Math.sin(p * Math.PI);

    if (t > 0.5) {
      GAME.animState = 'idle';
      GAME.animTime = 0;
    }
  }
};

Animator.init();
console.log("[动画] 状态机初始化完成");

// ============================================
// 11. 技能与特效系统
// ============================================

const Skills = {

  // --- 普通攻击：简式风灵作成 ---
  normalAttack() {
    if (GAME.animState === 'attack' || GAME.animState === 'skill' || GAME.animState === 'burst') return;

    // 连击管理
    GAME.attackComboTimer = 0.6;
    GAME.attackCombo = (GAME.attackCombo % 4) + 1;
    GAME.animState = 'attack';
    GAME.animTime = 0;

    // 延迟发射风灵球（与动画同步）
    const delay = GAME.simulatedLatency / 1000 + 0.12;
    setTimeout(() => {
      this.spawnWindOrb();
      this.createAttackEffect();
    }, delay * 1000);

    // 播放音效（程序化）
    AudioSys.play('swing');
  },

  // 发射风灵球
  spawnWindOrb() {
    const pos = Sucrose.getPosition();
    const dir = new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), Sucrose.mesh.rotation.y);

    const orbGeo = new THREE.SphereGeometry(0.15, 12, 12);
    const orbMat = new THREE.MeshStandardMaterial({
      color: 0x88ffaa,
      emissive: 0x00e5ff,
      emissiveIntensity: 0.6,
      transparent: true,
      opacity: 0.8
    });
    const orb = new THREE.Mesh(orbGeo, orbMat);
    orb.position.copy(pos).add(new THREE.Vector3(0, 1.2, 0)).add(dir.clone().multiplyScalar(0.5));
    scene.add(orb);

    // 尾迹粒子
    const trailGeo = new THREE.BufferGeometry();
    const trailCount = 20;
    const trailPos = new Float32Array(trailCount * 3);
    trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPos, 3));
    const trailMat = new THREE.PointsMaterial({
      color: 0x88ffaa,
      size: 0.06,
      transparent: true,
      opacity: 0.6
    });
    const trail = new THREE.Points(trailGeo, trailMat);
    scene.add(trail);

    GAME.projectiles.push({
      mesh: orb,
      trail: trail,
      trailPositions: [],
      direction: dir,
      speed: 18,
      life: 2.0,
      damage: 15 + GAME.attackCombo * 5,
      type: 'windOrb'
    });
  },

  // 攻击特效
  createAttackEffect() {
    const pos = Sucrose.getPosition();
    const count = 8;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2;
      const pGeo = new THREE.PlaneGeometry(0.08, 0.08);
      const pMat = new THREE.MeshBasicMaterial({
        color: 0x88ffaa,
        transparent: true,
        opacity: 0.8,
        side: THREE.DoubleSide
      });
      const p = new THREE.Mesh(pGeo, pMat);
      p.position.copy(pos).add(new THREE.Vector3(0, 1.0, 0));
      p.userData = {
        velocity: new THREE.Vector3(Math.cos(angle) * 2, Math.random() * 2, Math.sin(angle) * 2),
        life: 0.4,
        maxLife: 0.4
      };
      scene.add(p);
      GAME.effects.push(p);
    }
  },

  // --- 元素战技：风灵作成·陆叁零捌 ---
  elementalSkill() {
    if (GAME.skillCooldown > 0) return;
    if (GAME.animState === 'skill' || GAME.animState === 'burst') return;

    GAME.skillCooldown = GAME.skillMaxCooldown;
    GAME.animState = 'skill';
    GAME.animTime = 0;

    const delay = GAME.simulatedLatency / 1000 + 0.3;
    setTimeout(() => {
      this.spawnTornado();
      AudioSys.play('tornado');
    }, delay * 1000);
  },

  // 生成龙卷风
  spawnTornado() {
    const pos = Sucrose.getPosition();
    const forward = new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), Sucrose.mesh.rotation.y);
    const spawnPos = pos.clone().add(forward.multiplyScalar(2));
    spawnPos.y = getTerrainHeight(spawnPos.x, spawnPos.z);

    const tornadoGroup = new THREE.Group();
    tornadoGroup.position.copy(spawnPos);

    // 多层扭曲圆柱
    const layers = 6;
    for (let i = 0; i < layers; i++) {
      const h = 0.5 + i * 0.6;
      const r = 0.8 - i * 0.1;
      const geo = new THREE.CylinderGeometry(r * 0.3, r, h, 12, 4, true);
      const mat = new THREE.MeshStandardMaterial({
        color: 0x88ffcc,
        emissive: 0x00e5ff,
        emissiveIntensity: 0.3,
        transparent: true,
        opacity: 0.25,
        side: THREE.DoubleSide
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.y = h / 2 + i * 0.4;
      mesh.userData = { spinSpeed: 3 + i * 1.5, offset: i * 0.5 };
      tornadoGroup.add(mesh);
    }

    // 中心粒子
    const pCount = 50;
    const pGeo = new THREE.BufferGeometry();
    const pPos = new Float32Array(pCount * 3);
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
    const pMat = new THREE.PointsMaterial({
      color: 0xccffee,
      size: 0.08,
      transparent: true,
      opacity: 0.7
    });
    const particles = new THREE.Points(pGeo, pMat);
    tornadoGroup.add(particles);

    scene.add(tornadoGroup);

    GAME.effects.push({
      mesh: tornadoGroup,
      particles: particles,
      particleData: Array(pCount).fill().map(() => ({
        angle: Math.random() * Math.PI * 2,
        radius: 0.2 + Math.random() * 0.6,
        height: Math.random() * 3,
        speed: 2 + Math.random() * 3
      })),
      life: 2.0,
      maxLife: 2.0,
      type: 'tornado',
      position: spawnPos.clone()
    });

    // 增加能量
    GAME.energy = Math.min(GAME.energy + 15, GAME.maxEnergy);
    updateUI();
  },

  // --- 元素爆发：禁·风灵作成·柒伍同构贰型 ---
  elementalBurst() {
    if (GAME.burstCooldown > 0 || GAME.energy < GAME.burstEnergyCost) return;
    if (GAME.animState === 'burst') return;

    GAME.burstCooldown = GAME.burstMaxCooldown;
    GAME.energy -= GAME.burstEnergyCost;
    GAME.animState = 'burst';
    GAME.animTime = 0;

    const delay = GAME.simulatedLatency / 1000 + 0.5;
    setTimeout(() => {
      this.spawnBurstField();
      AudioSys.play('burst');
    }, delay * 1000);
  },

  // 生成风灵领域
  spawnBurstField() {
    const pos = Sucrose.getPosition();
    const forward = new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), Sucrose.mesh.rotation.y);
    const spawnPos = pos.clone().add(forward.multiplyScalar(4));
    spawnPos.y = getTerrainHeight(spawnPos.x, spawnPos.z) + 1.5;

    // 大型半透明球体
    const fieldGeo = new THREE.SphereGeometry(3.5, 32, 32);
    const fieldMat = new THREE.MeshStandardMaterial({
      color: 0x88ffcc,
      emissive: 0x00e5ff,
      emissiveIntensity: 0.2,
      transparent: true,
      opacity: 0.15,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const field = new THREE.Mesh(fieldGeo, fieldMat);
    field.position.copy(spawnPos);
    scene.add(field);

    // 内部旋转粒子流
    const streamCount = 200;
    const streamGeo = new THREE.BufferGeometry();
    const streamPos = new Float32Array(streamCount * 3);
    streamGeo.setAttribute('position', new THREE.BufferAttribute(streamPos, 3));
    const streamMat = new THREE.PointsMaterial({
      color: 0xaaffee,
      size: 0.06,
      transparent: true,
      opacity: 0.8
    });
    const stream = new THREE.Points(streamGeo, streamMat);
    field.add(stream);

    // 周期性伤害光圈
    const ringGeo = new THREE.RingGeometry(2.5, 3.0, 32);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x00e5ff,
      transparent: true,
      opacity: 0.3,
      side: THREE.DoubleSide
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = Math.PI / 2;
    field.add(ring);

    scene.add(field);

    GAME.effects.push({
      mesh: field,
      stream: stream,
      streamData: Array(streamCount).fill().map(() => ({
        angle: Math.random() * Math.PI * 2,
        radius: Math.random() * 3,
        height: (Math.random() - 0.5) * 5,
        speed: 1 + Math.random() * 2,
        ySpeed: (Math.random() - 0.5) * 0.5
      })),
      ring: ring,
      life: 8.0,
      maxLife: 8.0,
      type: 'burstField',
      position: spawnPos.clone(),
      lastDamageTime: 0
    });

    updateUI();
  },

  // --- 元素反应：扩散 ---
  triggerSwirl(elementType, elementColor, position) {
    // 扩散爆炸特效
    const count = 30;
    for (let i = 0; i < count; i++) {
      const geo = new THREE.PlaneGeometry(0.1, 0.1);
      const mat = new THREE.MeshBasicMaterial({
        color: elementColor,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide
      });
      const p = new THREE.Mesh(geo, mat);
      p.position.copy(position);
      const angle = Math.random() * Math.PI * 2;
      const speed = 2 + Math.random() * 4;
      p.userData = {
        velocity: new THREE.Vector3(Math.cos(angle) * speed, Math.random() * 3 + 1, Math.sin(angle) * speed),
        life: 0.8,
        maxLife: 0.8,
        rotSpeed: (Math.random() - 0.5) * 10
      };
      scene.add(p);
      GAME.effects.push(p);
    }

    // 环境光变色
    const originalColor = ambientLight.color.clone();
    ambientLight.color.setHex(elementColor);
    setTimeout(() => {
      ambientLight.color.copy(originalColor);
    }, 1500);

    // 飘字
    showFloatingText(`扩散·${elementType === 'pyro' ? '火' : elementType === 'hydro' ? '水' : elementType === 'cryo' ? '冰' : '雷'}`, position, elementColor);

    AudioSys.play('swirl');
  }
};

// ============================================
// 12. 程序化音效系统（Web Audio API）
// ============================================

const AudioSys = {
  ctx: null,

  init() {
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    } catch (e) {
      console.warn("[音频] Web Audio API 不可用");
    }
  },

  play(type) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;

    switch (type) {
      case 'swing': // 挥击
        this.playTone(ctx, t, 600, 0.08, 'sawtooth', 0.1);
        this.playTone(ctx, t + 0.05, 800, 0.06, 'sawtooth', 0.08);
        break;
      case 'tornado': // 龙卷风
        this.playNoise(ctx, t, 1.5, 0.15, 200, 800);
        break;
      case 'burst': // 爆发
        this.playTone(ctx, t, 200, 0.3, 'sine', 0.2);
        this.playTone(ctx, t + 0.1, 300, 0.4, 'sine', 0.15);
        this.playTone(ctx, t + 0.2, 500, 0.5, 'sine', 0.1);
        break;
      case 'swirl': // 扩散
        this.playTone(ctx, t, 400, 0.2, 'square', 0.1);
        this.playTone(ctx, t + 0.1, 600, 0.15, 'square', 0.08);
        break;
      case 'collect': // 采集
        this.playTone(ctx, t, 880, 0.1, 'sine', 0.1);
        this.playTone(ctx, t + 0.1, 1100, 0.15, 'sine', 0.08);
        break;
      case 'hit': // 受击
        this.playTone(ctx, t, 150, 0.2, 'sawtooth', 0.15);
        break;
      case 'jump': // 跳跃
        this.playTone(ctx, t, 300, 0.1, 'sine', 0.08);
        break;
    }
  },

  playTone(ctx, time, freq, duration, type, volume) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, time);
    gain.gain.setValueAtTime(volume, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(time);
    osc.stop(time + duration);
  },

  playNoise(ctx, time, duration, volume, freq1, freq2) {
    const bufferSize = ctx.sampleRate * duration;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * 0.3;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freq1, time);
    filter.frequency.linearRampToValueAtTime(freq2, time + duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    source.start(time);
  }
};

AudioSys.init();
console.log("[技能] 技能系统与音效系统初始化完成");

// ============================================
// 13. 史莱姆AI系统
// ============================================

const SlimeAI = {
  spawn(count = 3) {
    const colors = [0x4caf50, 0x2196f3, 0x8bc34a]; // 绿、蓝、浅绿
    const sizes = [0.5, 0.6, 0.45];

    for (let i = 0; i < count; i++) {
      const group = new THREE.Group();

      // 史莱姆身体（圆球）
      const bodyGeo = new THREE.SphereGeometry(sizes[i], 16, 16);
      const bodyMat = new THREE.MeshStandardMaterial({
        color: colors[i],
        roughness: 0.3,
        metalness: 0.1,
        transparent: true,
        opacity: 0.9
      });
      const body = new THREE.Mesh(bodyGeo, bodyMat);
      body.position.y = sizes[i] * 0.7;
      body.castShadow = true;
      group.add(body);

      // 眼睛
      const eyeGeo = new THREE.SphereGeometry(0.06, 8, 8);
      const eyeMat = new THREE.MeshBasicMaterial({ color: 0x000000 });
      const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
      leftEye.position.set(-0.15, sizes[i] * 0.9, sizes[i] * 0.6);
      group.add(leftEye);

      const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
      rightEye.position.set(0.15, sizes[i] * 0.9, sizes[i] * 0.6);
      group.add(rightEye);

      // 高光
      const hlGeo = new THREE.SphereGeometry(0.02, 6, 6);
      const hlMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const hl = new THREE.Mesh(hlGeo, hlMat);
      hl.position.set(-0.12, sizes[i] * 0.95, sizes[i] * 0.68);
      group.add(hl);

      // 随机位置
      const x = (Math.random() - 0.5) * 60;
      const z = (Math.random() - 0.5) * 60;
      const y = getTerrainHeight(x, z);
      group.position.set(x, y, z);

      // AI数据
      group.userData = {
        type: 'slime',
        hp: 50,
        maxHp: 50,
        patrolCenter: new THREE.Vector3(x, y, z),
        patrolRadius: 8 + Math.random() * 7,
        state: 'patrol', // patrol, chase, jump
        stateTimer: 0,
        jumpTimer: 0,
        velocity: new THREE.Vector3(),
        body: body,
        baseY: y,
        size: sizes[i]
      };

      scene.add(group);
      GAME.enemies.push(group);
    }
  },

  update(dt, time) {
    const playerPos = Sucrose.getPosition();

    GAME.enemies.forEach((slime, idx) => {
      if (slime.userData.hp <= 0) return;

      const data = slime.userData;
      const dist = slime.position.distanceTo(playerPos);

      // 状态机
      if (dist < 8 && dist > 1.2) {
        data.state = 'chase';
      } else if (dist >= 8) {
        data.state = 'patrol';
      }

      // 跳跃动画（史莱姆移动方式是跳跃）
      data.jumpTimer += dt;
      const jumpInterval = data.state === 'chase' ? 0.8 : 1.5;

      if (data.jumpTimer > jumpInterval) {
        data.jumpTimer = 0;

        // 计算跳跃方向
        let target;
        if (data.state === 'chase') {
          target = playerPos.clone();
        } else {
          const angle = Math.random() * Math.PI * 2;
          target = data.patrolCenter.clone().add(new THREE.Vector3(
            Math.cos(angle) * data.patrolRadius,
            0,
            Math.sin(angle) * data.patrolRadius
          ));
        }

        const dir = new THREE.Vector3().subVectors(target, slime.position);
        dir.y = 0;
        dir.normalize();

        const speed = data.state === 'chase' ? 3 : 1.5;
        data.velocity.x = dir.x * speed;
        data.velocity.z = dir.z * speed;
        data.velocity.y = 4; // 跳跃初速度

        // 朝向
        slime.lookAt(target.x, slime.position.y, target.z);
      }

      // 物理更新
      data.velocity.y -= GAME.gravity * dt;
      slime.position.x += data.velocity.x * dt;
      slime.position.z += data.velocity.z * dt;
      slime.position.y += data.velocity.y * dt;

      // 地面碰撞
      const groundY = getTerrainHeight(slime.position.x, slime.position.z);
      if (slime.position.y <= groundY + data.size * 0.5) {
        slime.position.y = groundY + data.size * 0.5;
        data.velocity.y = 0;
        data.velocity.x *= 0.8;
        data.velocity.z *= 0.8;

        // 着地时的挤压效果
        data.body.scale.set(1.2, 0.7, 1.2);
      } else {
        // 空中拉伸
        data.body.scale.lerp(new THREE.Vector3(0.9, 1.2, 0.9), 0.2);
      }

      // 恢复形状
      data.body.scale.lerp(new THREE.Vector3(1, 1, 1), 0.1);

      // 碰撞检测（玩家受伤）
      if (dist < 1.0 && data.state === 'chase') {
        this.damagePlayer(8);
        // 弹开史莱姆
        const pushDir = new THREE.Vector3().subVectors(slime.position, playerPos).normalize();
        data.velocity.x = pushDir.x * 5;
        data.velocity.z = pushDir.z * 5;
        data.velocity.y = 3;
      }

      // 更新血条位置
      updateEnemyLabel(slime, idx);
    });
  },

  damagePlayer(amount) {
    if (GAME.animState === 'hit') return;
    GAME.hp = Math.max(0, GAME.hp - amount);
    GAME.animState = 'hit';
    GAME.animTime = 0;
    AudioSys.play('hit');

    // 屏幕闪红
    const flash = document.createElement('div');
    flash.style.cssText = 'position:fixed;inset:0;background:rgba(255,0,0,0.3);z-index:999;pointer-events:none;transition:opacity 0.3s';
    document.body.appendChild(flash);
    setTimeout(() => { flash.style.opacity = '0'; }, 50);
    setTimeout(() => { flash.remove(); }, 350);

    updateUI();

    if (GAME.hp <= 0) {
      showFloatingText('倒下...', Sucrose.getPosition(), 0xff5252);
      GAME.hp = GAME.maxHp;
      Sucrose.mesh.position.set(0, 0, 0);
    }
  },

  takeDamage(slime, amount) {
    slime.userData.hp -= amount;

    // 受伤闪烁
    slime.userData.body.material.emissive.setHex(0xff0000);
    slime.userData.body.material.emissiveIntensity = 0.5;
    setTimeout(() => {
      if (slime.userData.body) {
        slime.userData.body.material.emissive.setHex(0x000000);
        slime.userData.body.material.emissiveIntensity = 0;
      }
    }, 150);

    // 飘伤害数字
    const screenPos = toScreenPosition(slime.position.clone().add(new THREE.Vector3(0, 1, 0)));
    showDamageText(amount, screenPos);

    if (slime.userData.hp <= 0) {
      // 死亡特效
      for (let i = 0; i < 15; i++) {
        const geo = new THREE.PlaneGeometry(0.1, 0.1);
        const mat = new THREE.MeshBasicMaterial({
          color: slime.userData.body.material.color,
          transparent: true,
          side: THREE.DoubleSide
        });
        const p = new THREE.Mesh(geo, mat);
        p.position.copy(slime.position);
        p.userData = {
          velocity: new THREE.Vector3((Math.random()-0.5)*4, Math.random()*4, (Math.random()-0.5)*4),
          life: 0.6,
          maxLife: 0.6
        };
        scene.add(p);
        GAME.effects.push(p);
      }

      scene.remove(slime);
      GAME.enemies = GAME.enemies.filter(e => e !== slime);
      removeEnemyLabel(slime);

      // 复活计时
      setTimeout(() => {
        this.spawn(1);
      }, 10000);
    }
  }
};

SlimeAI.spawn(3);

// ============================================
// 14. 甜甜花采集系统
// ============================================

const FlowerSystem = {
  spawn() {
    for (let i = 0; i < GAME.totalFlowers; i++) {
      const x = (Math.random() - 0.5) * 80;
      const z = (Math.random() - 0.5) * 80;
      const y = getTerrainHeight(x, z);

      const group = new THREE.Group();

      // 花茎
      const stemGeo = new THREE.CylinderGeometry(0.02, 0.02, 0.3, 6);
      const stemMat = new THREE.MeshStandardMaterial({ color: 0x4caf50 });
      const stem = new THREE.Mesh(stemGeo, stemMat);
      stem.position.y = 0.15;
      group.add(stem);

      // 花朵（黄色发光球）
      const flowerGeo = new THREE.SphereGeometry(0.12, 12, 12);
      const flowerMat = new THREE.MeshStandardMaterial({
        color: 0xffeb3b,
        emissive: 0xffd740,
        emissiveIntensity: 0.4
      });
      const flower = new THREE.Mesh(flowerGeo, flowerMat);
      flower.position.y = 0.35;
      group.add(flower);

      // 光晕
      const glowGeo = new THREE.SphereGeometry(0.2, 8, 8);
      const glowMat = new THREE.MeshBasicMaterial({
        color: 0xffeb3b,
        transparent: true,
        opacity: 0.15
      });
      const glow = new THREE.Mesh(glowGeo, glowMat);
      glow.position.y = 0.35;
      group.add(glow);

      group.position.set(x, y, z);
      group.userData = { type: 'flower', collected: false, glow: glow, flower: flower };
      scene.add(group);
      GAME.flowers.push(group);
    }
  },

  update(time) {
    const playerPos = Sucrose.getPosition();
    let nearFlower = null;
    let minDist = Infinity;

    GAME.flowers.forEach(flower => {
      if (flower.userData.collected) return;

      // 花朵浮动动画
      flower.userData.flower.position.y = 0.35 + Math.sin(time * 2 + flower.position.x) * 0.05;
      flower.userData.glow.scale.setScalar(1 + Math.sin(time * 3) * 0.2);

      const dist = flower.position.distanceTo(playerPos);
      if (dist < minDist && dist < 2.5) {
        minDist = dist;
        nearFlower = flower;
      }
    });

    // 显示/隐藏采集提示
    const hint = document.getElementById('interact-hint');
    if (nearFlower) {
      hint.classList.add('visible');
      GAME.nearFlower = nearFlower;
    } else {
      hint.classList.remove('visible');
      GAME.nearFlower = null;
    }
  },

  collect() {
    if (!GAME.nearFlower || GAME.nearFlower.userData.collected) return;

    const flower = GAME.nearFlower;
    flower.userData.collected = true;

    // 采集特效
    for (let i = 0; i < 10; i++) {
      const geo = new THREE.PlaneGeometry(0.06, 0.06);
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffeb3b,
        transparent: true,
        side: THREE.DoubleSide
      });
      const p = new THREE.Mesh(geo, mat);
      p.position.copy(flower.position).add(new THREE.Vector3(0, 0.3, 0));
      p.userData = {
        velocity: new THREE.Vector3((Math.random()-0.5)*2, Math.random()*3+1, (Math.random()-0.5)*2),
        life: 0.5,
        maxLife: 0.5
      };
      scene.add(p);
      GAME.effects.push(p);
    }

    scene.remove(flower);
    GAME.flowers = GAME.flowers.filter(f => f !== flower);

    GAME.flowersCollected++;
    updateUI();
    AudioSys.play('collect');

    // 飘字
    showFloatingText('+1 甜甜花', flower.position.clone().add(new THREE.Vector3(0, 1, 0)), 0xffd740);

    // 恢复少量HP
    GAME.hp = Math.min(GAME.hp + 5, GAME.maxHp);
    updateUI();

    if (GAME.flowersCollected >= GAME.totalFlowers) {
      showFloatingText('采集完成！', Sucrose.getPosition().add(new THREE.Vector3(0, 2, 0)), 0x69f0ae);
    }
  }
};

FlowerSystem.spawn();

// ============================================
// 15. 投射物与特效更新
// ============================================

function updateProjectiles(dt) {
  for (let i = GAME.projectiles.length - 1; i >= 0; i--) {
    const proj = GAME.projectiles[i];
    proj.life -= dt;

    if (proj.life <= 0) {
      // 到达最大距离，产生扩散光圈
      createWindBurst(proj.mesh.position);
      scene.remove(proj.mesh);
      scene.remove(proj.trail);
      GAME.projectiles.splice(i, 1);
      continue;
    }

    // 移动
    proj.mesh.position.add(proj.direction.clone().multiplyScalar(proj.speed * dt));

    // 尾迹更新
    proj.trailPositions.push(proj.mesh.position.clone());
    if (proj.trailPositions.length > 20) proj.trailPositions.shift();

    const positions = proj.trail.geometry.attributes.position.array;
    for (let j = 0; j < 20; j++) {
      const idx = proj.trailPositions.length - 1 - j;
      if (idx >= 0) {
        positions[j*3] = proj.trailPositions[idx].x;
        positions[j*3+1] = proj.trailPositions[idx].y;
        positions[j*3+2] = proj.trailPositions[idx].z;
      }
    }
    proj.trail.geometry.attributes.position.needsUpdate = true;

    // 碰撞检测 - 史莱姆
    for (const slime of GAME.enemies) {
      if (slime.userData.hp <= 0) continue;
      if (proj.mesh.position.distanceTo(slime.position) < slime.userData.size + 0.3) {
        SlimeAI.takeDamage(slime, proj.damage);
        createWindBurst(proj.mesh.position);
        scene.remove(proj.mesh);
        scene.remove(proj.trail);
        GAME.projectiles.splice(i, 1);
        break;
      }
    }

    // 碰撞检测 - 元素球（扩散反应）
    for (const orb of GAME.elementOrbs) {
      if (proj.mesh.position.distanceTo(orb.position) < 1.0) {
        Skills.triggerSwirl(orb.userData.element, orb.userData.color, proj.mesh.position);
        createWindBurst(proj.mesh.position);
        scene.remove(proj.mesh);
        scene.remove(proj.trail);
        GAME.projectiles.splice(i, 1);
        break;
      }
    }
  }
}

// 风灵扩散光圈
function createWindBurst(pos) {
  const ringGeo = new THREE.RingGeometry(0.1, 0.3, 24);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x88ffaa,
    transparent: true,
    opacity: 0.8,
    side: THREE.DoubleSide
  });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.position.copy(pos);
  ring.rotation.x = -Math.PI / 2;
  scene.add(ring);

  GAME.effects.push({
    mesh: ring,
    life: 0.5,
    maxLife: 0.5,
    type: 'burstRing',
    scaleSpeed: 8
  });
}

// 特效更新
function updateEffects(dt, time) {
  for (let i = GAME.effects.length - 1; i >= 0; i--) {
    const eff = GAME.effects[i];

    if (eff.type === 'tornado') {
      // 龙卷风特效
      eff.life -= dt;
      const p = 1 - eff.life / eff.maxLife;

      // 旋转各层
      eff.mesh.children.forEach((child, idx) => {
        if (child.userData && child.userData.spinSpeed) {
          child.rotation.y += child.userData.spinSpeed * dt;
          child.material.opacity = 0.25 * (1 - p);
        }
      });

      // 粒子螺旋
      const positions = eff.particles.geometry.attributes.position.array;
      eff.particleData.forEach((pd, idx) => {
        pd.angle += pd.speed * dt;
        pd.height += Math.sin(time * 3 + idx) * 0.01;
        positions[idx*3] = Math.cos(pd.angle) * pd.radius;
        positions[idx*3+1] = pd.height;
        positions[idx*3+2] = Math.sin(pd.angle) * pd.radius;
      });
      eff.particles.geometry.attributes.position.needsUpdate = true;

      // 牵引效果
      GAME.enemies.forEach(slime => {
        if (slime.userData.hp <= 0) return;
        const dist = slime.position.distanceTo(eff.position);
        if (dist < 3) {
          const pullDir = new THREE.Vector3().subVectors(eff.position, slime.position);
          pullDir.y = 0;
          pullDir.normalize();
          slime.position.x += pullDir.x * 3 * dt;
          slime.position.z += pullDir.z * 3 * dt;
        }
      });

      if (eff.life <= 0) {
        scene.remove(eff.mesh);
        GAME.effects.splice(i, 1);

        // 结束时击飞
        GAME.enemies.forEach(slime => {
          if (slime.userData.hp <= 0) return;
          const dist = slime.position.distanceTo(eff.position);
          if (dist < 4) {
            slime.userData.velocity.y = 8;
            const pushDir = new THREE.Vector3().subVectors(slime.position, eff.position).normalize();
            slime.userData.velocity.x = pushDir.x * 5;
            slime.userData.velocity.z = pushDir.z * 5;
          }
        });
      }

    } else if (eff.type === 'burstField') {
      // 元素爆发领域
      eff.life -= dt;
      const p = 1 - eff.life / eff.maxLife;

      // 球体脉动
      eff.mesh.scale.setScalar(1 + Math.sin(time * 2) * 0.05);
      eff.mesh.material.opacity = 0.15 * (1 - p * 0.5);

      // 旋转粒子流
      const positions = eff.stream.geometry.attributes.position.array;
      eff.streamData.forEach((sd, idx) => {
        sd.angle += sd.speed * dt;
        sd.height += sd.ySpeed * dt;
        if (sd.height > 2.5) sd.height = -2.5;
        if (sd.height < -2.5) sd.height = 2.5;
        positions[idx*3] = Math.cos(sd.angle) * sd.radius;
        positions[idx*3+1] = sd.height;
        positions[idx*3+2] = Math.sin(sd.angle) * sd.radius;
      });
      eff.stream.geometry.attributes.position.needsUpdate = true;

      // 光圈闪烁
      eff.ring.material.opacity = 0.2 + Math.sin(time * 4) * 0.15;

      // 周期性伤害和牵引
      if (time - eff.lastDamageTime > 1.0) {
        eff.lastDamageTime = time;
        GAME.enemies.forEach(slime => {
          if (slime.userData.hp <= 0) return;
          const dist = slime.position.distanceTo(eff.position);
          if (dist < 3.5) {
            SlimeAI.takeDamage(slime, 20);
            const pullDir = new THREE.Vector3().subVectors(eff.position, slime.position);
            pullDir.normalize();
            slime.userData.velocity.x += pullDir.x * 4;
            slime.userData.velocity.z += pullDir.z * 4;
            slime.userData.velocity.y += 2;
          }
        });
      }

      if (eff.life <= 0) {
        scene.remove(eff.mesh);
        GAME.effects.splice(i, 1);
      }

    } else if (eff.type === 'burstRing') {
      // 扩散光圈
      eff.life -= dt;
      eff.mesh.scale.addScalar(eff.scaleSpeed * dt);
      eff.mesh.material.opacity = (eff.life / eff.maxLife) * 0.8;
      if (eff.life <= 0) {
        scene.remove(eff.mesh);
        GAME.effects.splice(i, 1);
      }

    } else if (eff.mesh && eff.mesh.userData && eff.mesh.userData.velocity) {
      // 通用粒子
      eff.mesh.userData.life -= dt;
      eff.mesh.position.add(eff.mesh.userData.velocity.clone().multiplyScalar(dt));
      eff.mesh.userData.velocity.y -= 5 * dt; // 重力

      if (eff.mesh.userData.rotSpeed) {
        eff.mesh.rotation.z += eff.mesh.userData.rotSpeed * dt;
      }

      if (eff.mesh.material) {
        eff.mesh.material.opacity = (eff.mesh.userData.life / eff.mesh.userData.maxLife) * 
          (eff.mesh.userData.maxLife === 0.8 ? 0.9 : 0.6);
      }

      if (eff.mesh.userData.life <= 0) {
        scene.remove(eff.mesh);
        GAME.effects.splice(i, 1);
      }
    }
  }
}

console.log("[系统] 史莱姆AI、采集系统、特效更新初始化完成");

// ============================================
// 16. 输入系统（键盘 + 触屏摇杆 + 按钮）
// ============================================

const Input = {
  init() {
    // 键盘事件
    document.addEventListener('keydown', (e) => {
      GAME.keys[e.code] = true;

      if (e.code === 'Space') {
        e.preventDefault();
        this.jump();
      }
      if (e.code === 'KeyE') {
        e.preventDefault();
        Skills.elementalSkill();
      }
      if (e.code === 'KeyQ') {
        e.preventDefault();
        Skills.elementalBurst();
      }
      if (e.code === 'KeyF') {
        e.preventDefault();
        FlowerSystem.collect();
      }
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        GAME.isRunning = true;
      }
    });

    document.addEventListener('keyup', (e) => {
      GAME.keys[e.code] = false;
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        GAME.isRunning = false;
      }
    });

    // 鼠标攻击
    document.addEventListener('mousedown', (e) => {
      if (e.target.closest('.skill-btn') || e.target.closest('#joystick-zone') || e.target.closest('#settings-btn')) return;
      Skills.normalAttack();
    });

    // 虚拟摇杆
    this.initJoystick();

    // 技能按钮
    this.initSkillButtons();

    // 设置面板
    this.initSettings();
  },

  initJoystick() {
    const zone = document.getElementById('joystick-zone');
    const knob = document.getElementById('joystick-knob');
    const maxDist = 42; // 最大拖动距离
    let startX, startY, active = false;

    const handleStart = (e) => {
      e.preventDefault();
      const touch = e.touches ? e.touches[0] : e;
      const rect = zone.getBoundingClientRect();
      startX = rect.left + rect.width / 2;
      startY = rect.top + rect.height / 2;
      active = true;
      GAME.joystickActive = true;
    };

    const handleMove = (e) => {
      if (!active) return;
      e.preventDefault();
      const touch = e.touches ? e.touches[0] : e;
      let dx = touch.clientX - startX;
      let dy = touch.clientY - startY;
      const dist = Math.sqrt(dx * dx + dy * dy);

      if (dist > maxDist) {
        dx = (dx / dist) * maxDist;
        dy = (dy / dist) * maxDist;
      }

      knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;

      // 归一化输入
      GAME.joystickVector.x = dx / maxDist;
      GAME.joystickVector.y = -dy / maxDist; // Y轴翻转（上为正）

      // 推到底视为奔跑
      GAME.isRunning = dist > maxDist * 0.8;
    };

    const handleEnd = (e) => {
      active = false;
      GAME.joystickActive = false;
      GAME.joystickVector.x = 0;
      GAME.joystickVector.y = 0;
      GAME.isRunning = false;
      knob.style.transform = 'translate(-50%, -50%)';
    };

    zone.addEventListener('touchstart', handleStart, { passive: false });
    zone.addEventListener('touchmove', handleMove, { passive: false });
    zone.addEventListener('touchend', handleEnd);
    zone.addEventListener('touchcancel', handleEnd);

    // 鼠标支持（桌面端测试用）
    zone.addEventListener('mousedown', handleStart);
    document.addEventListener('mousemove', handleMove);
    document.addEventListener('mouseup', handleEnd);
  },

  initSkillButtons() {
    // 普通攻击
    const btnAttack = document.getElementById('btn-attack');
    const handleAttack = (e) => {
      e.preventDefault();
      e.stopPropagation();

      // 涟漪效果
      const ripple = document.createElement('div');
      ripple.className = 'ripple';
      ripple.style.cssText = `position:absolute;inset:0;border-radius:50%;`;
      btnAttack.appendChild(ripple);
      setTimeout(() => ripple.remove(), 600);

      Skills.normalAttack();
    };
    btnAttack.addEventListener('touchstart', handleAttack, { passive: false });
    btnAttack.addEventListener('mousedown', handleAttack);

    // 元素战技
    const btnSkill = document.getElementById('btn-skill');
    const handleSkill = (e) => {
      e.preventDefault();
      e.stopPropagation();
      Skills.elementalSkill();
    };
    btnSkill.addEventListener('touchstart', handleSkill, { passive: false });
    btnSkill.addEventListener('mousedown', handleSkill);

    // 元素爆发
    const btnBurst = document.getElementById('btn-burst');
    const handleBurst = (e) => {
      e.preventDefault();
      e.stopPropagation();
      Skills.elementalBurst();
    };
    btnBurst.addEventListener('touchstart', handleBurst, { passive: false });
    btnBurst.addEventListener('mousedown', handleBurst);

    // 采集提示点击
    document.getElementById('interact-hint').addEventListener('click', () => {
      FlowerSystem.collect();
    });
    document.getElementById('interact-hint').addEventListener('touchstart', (e) => {
      e.preventDefault();
      FlowerSystem.collect();
    }, { passive: false });
  },

  initSettings() {
    const btn = document.getElementById('settings-btn');
    const drawer = document.getElementById('settings-drawer');
    let open = false;

    const toggle = (e) => {
      e.preventDefault();
      e.stopPropagation();
      open = !open;
      drawer.classList.toggle('open', open);
      btn.classList.toggle('open', open);
    };

    btn.addEventListener('click', toggle);
    btn.addEventListener('touchstart', toggle, { passive: false });

    // 画质滑块
    const qSlider = document.getElementById('quality-slider');
    const qValue = document.getElementById('quality-value');
    qSlider.addEventListener('input', (e) => {
      const val = parseFloat(e.target.value);
      GAME.qualityLevel = val;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, val));
      qValue.textContent = val < 1 ? '低' : val < 1.5 ? '中' : '高';
    });

    // 延迟滑块
    const lSlider = document.getElementById('latency-slider');
    const lValue = document.getElementById('latency-value');
    lSlider.addEventListener('input', (e) => {
      const val = parseInt(e.target.value);
      GAME.simulatedLatency = val;
      lValue.textContent = val + 'ms';
    });

    // 阴影滑块
    const sSlider = document.getElementById('shadow-slider');
    const sValue = document.getElementById('shadow-value');
    sSlider.addEventListener('input', (e) => {
      const val = parseInt(e.target.value);
      GAME.shadowMapSize = val;
      sunLight.shadow.mapSize.width = val;
      sunLight.shadow.mapSize.height = val;
      sunLight.shadow.map.dispose();
      sunLight.shadow.map = null;
      sValue.textContent = val;
    });

    // 点击外部关闭抽屉
    document.addEventListener('click', (e) => {
      if (open && !drawer.contains(e.target) && e.target !== btn) {
        open = false;
        drawer.classList.remove('open');
        btn.classList.remove('open');
      }
    });
  },

  jump() {
    if (GAME.isGrounded && GAME.animState !== 'jump') {
      GAME.velocity.y = GAME.jumpForce;
      GAME.isGrounded = false;
      GAME.animState = 'jump';
      GAME.animTime = 0;
      AudioSys.play('jump');
    }
  },

  // 获取移动输入（键盘+摇杆合并）
  getMoveInput() {
    let x = 0, z = 0;

    // 键盘
    if (GAME.keys['KeyW'] || GAME.keys['ArrowUp']) z -= 1;
    if (GAME.keys['KeyS'] || GAME.keys['ArrowDown']) z += 1;
    if (GAME.keys['KeyA'] || GAME.keys['ArrowLeft']) x -= 1;
    if (GAME.keys['KeyD'] || GAME.keys['ArrowRight']) x += 1;

    // 摇杆（优先）
    if (GAME.joystickActive) {
      x = GAME.joystickVector.x;
      z = -GAME.joystickVector.y;
    }

    // 归一化
    const len = Math.sqrt(x*x + z*z);
    if (len > 1) {
      x /= len;
      z /= len;
    }

    return { x, z };
  }
};

Input.init();

// ============================================
// 17. 相机跟随系统
// ============================================

const CameraSystem = {
  update(dt) {
    const target = Sucrose.getPosition().clone().add(new THREE.Vector3(0, 1.5, 0));

    // 平滑跟随
    GAME.cameraTarget.lerp(target, 5 * dt);

    // 计算相机位置（球坐标）
    const yaw = GAME.cameraYaw;
    const pitch = THREE.MathUtils.clamp(GAME.cameraPitch, 0.1, 0.8);
    const dist = GAME.cameraDistance;

    const camX = GAME.cameraTarget.x + Math.sin(yaw) * Math.cos(pitch) * dist;
    const camY = GAME.cameraTarget.y + Math.sin(pitch) * dist;
    const camZ = GAME.cameraTarget.z + Math.cos(yaw) * Math.cos(pitch) * dist;

    camera.position.lerp(new THREE.Vector3(camX, camY, camZ), 4 * dt);
    camera.lookAt(GAME.cameraTarget);

    // 相机自动旋转（轻微环绕）
    if (GAME.animState === 'idle' && !GAME.joystickActive) {
      // 不自动旋转，保持当前视角
    }
  },

  // 鼠标控制相机（桌面端）
  initMouseControl() {
    let isDragging = false;
    let lastX = 0, lastY = 0;

    document.addEventListener('mousedown', (e) => {
      if (e.target.closest('.skill-btn') || e.target.closest('#joystick-zone') || e.target.closest('#settings-btn') || e.target.closest('#settings-drawer')) return;
      isDragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
    });

    document.addEventListener('mousemove', (e) => {
      if (!isDragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      GAME.cameraYaw -= dx * 0.005;
      GAME.cameraPitch += dy * 0.005;
      GAME.cameraPitch = THREE.MathUtils.clamp(GAME.cameraPitch, 0.1, 0.8);
      lastX = e.clientX;
      lastY = e.clientY;
    });

    document.addEventListener('mouseup', () => { isDragging = false; });

    // 滚轮缩放
    document.addEventListener('wheel', (e) => {
      GAME.cameraDistance += e.deltaY * 0.01;
      GAME.cameraDistance = THREE.MathUtils.clamp(GAME.cameraDistance, 3, 15);
    }, { passive: true });
  }
};

CameraSystem.initMouseControl();

// ============================================
// 18. 玩家移动与物理
// ============================================

function updatePlayerMovement(dt) {
  const input = Input.getMoveInput();
  const speed = GAME.isRunning ? GAME.runSpeed : GAME.speed;

  // 移动方向（相对于相机）
  const forward = new THREE.Vector3(
    Math.sin(GAME.cameraYaw),
    0,
    Math.cos(GAME.cameraYaw)
  );
  const right = new THREE.Vector3(
    Math.sin(GAME.cameraYaw + Math.PI/2),
    0,
    Math.cos(GAME.cameraYaw + Math.PI/2)
  );

  const moveDir = new THREE.Vector3()
    .addScaledVector(forward, -input.z)
    .addScaledVector(right, input.x);

  if (moveDir.length() > 0.1) {
    moveDir.normalize();

    // 应用移动
    Sucrose.mesh.position.x += moveDir.x * speed * dt;
    Sucrose.mesh.position.z += moveDir.z * speed * dt;

    // 角色朝向
    const targetRot = Math.atan2(moveDir.x, moveDir.z);
    let rotDiff = targetRot - Sucrose.mesh.rotation.y;
    while (rotDiff > Math.PI) rotDiff -= Math.PI * 2;
    while (rotDiff < -Math.PI) rotDiff += Math.PI * 2;
    Sucrose.mesh.rotation.y += rotDiff * 10 * dt;

    // 动画状态切换
    if (GAME.isGrounded) {
      GAME.animState = GAME.isRunning ? 'run' : 'walk';
    }
  } else if (GAME.isGrounded && GAME.animState !== 'attack' && GAME.animState !== 'skill' && GAME.animState !== 'burst' && GAME.animState !== 'jump' && GAME.animState !== 'hit') {
    GAME.animState = 'idle';
  }

  // 重力
  GAME.velocity.y -= GAME.gravity * dt;
  Sucrose.mesh.position.y += GAME.velocity.y * dt;

  // 地面碰撞
  const groundH = getTerrainHeight(Sucrose.mesh.position.x, Sucrose.mesh.position.z);
  if (Sucrose.mesh.position.y <= groundH) {
    Sucrose.mesh.position.y = groundH;
    GAME.velocity.y = 0;

    if (!GAME.isGrounded) {
      GAME.isGrounded = true;
      // 落地缓冲已在动画中处理
    }
  } else {
    GAME.isGrounded = false;
  }
}

console.log("[输入] 键盘/摇杆/按钮输入系统初始化完成");

// ============================================
// 19. UI 更新系统
// ============================================

function updateUI() {
  // HP条
  const hpPercent = (GAME.hp / GAME.maxHp) * 100;
  document.getElementById('hp-bar').style.width = hpPercent + '%';

  // 能量条
  const energyPercent = (GAME.energy / GAME.maxEnergy) * 100;
  document.getElementById('energy-bar').style.width = energyPercent + '%';

  // 甜甜花计数
  document.getElementById('flower-count').textContent = GAME.flowersCollected;

  // 技能冷却
  updateCooldown('skill-cd', 'skill-cd-text', GAME.skillCooldown, GAME.skillMaxCooldown);

  // 爆发按钮状态
  const burstBtn = document.getElementById('btn-burst');
  const burstCd = document.getElementById('burst-cd');
  if (GAME.energy >= GAME.burstEnergyCost && GAME.burstCooldown <= 0) {
    burstBtn.classList.add('ready');
    burstBtn.classList.remove('disabled');
    burstCd.style.setProperty('--cd-angle', '360deg');
  } else {
    burstBtn.classList.remove('ready');
    if (GAME.burstCooldown > 0) {
      burstBtn.classList.add('disabled');
      const angle = (1 - GAME.burstCooldown / GAME.burstMaxCooldown) * 360;
      burstCd.style.setProperty('--cd-angle', angle + 'deg');
    } else {
      burstBtn.classList.remove('disabled');
    }
  }

  // 战技按钮状态
  const skillBtn = document.getElementById('btn-skill');
  if (GAME.skillCooldown > 0) {
    skillBtn.classList.add('disabled');
  } else {
    skillBtn.classList.remove('disabled');
  }
}

function updateCooldown(maskId, textId, current, max) {
  const mask = document.getElementById(maskId);
  const text = document.getElementById(textId);
  if (current > 0) {
    const angle = (1 - current / max) * 360;
    mask.style.setProperty('--cd-angle', angle + 'deg');
    text.textContent = Math.ceil(current) + 's';
    text.style.display = 'flex';
  } else {
    mask.style.setProperty('--cd-angle', '360deg');
    text.style.display = 'none';
  }
}

// 飘字效果
function showFloatingText(text, worldPos, color) {
  const screenPos = toScreenPosition(worldPos);
  if (screenPos.x < 0 || screenPos.x > 1 || screenPos.y < 0 || screenPos.y > 1) return;

  const el = document.createElement('div');
  el.className = 'floating-text';
  el.textContent = text;
  el.style.left = (screenPos.x * 100) + '%';
  el.style.top = (screenPos.y * 100) + '%';
  if (color) el.style.color = '#' + color.toString(16).padStart(6, '0');
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 1200);
}

// 伤害数字
function showDamageText(damage, screenPos) {
  const el = document.createElement('div');
  el.className = 'damage-text';
  el.textContent = damage;
  el.style.left = (screenPos.x * window.innerWidth) + 'px';
  el.style.top = (screenPos.y * window.innerHeight - 40) + 'px';
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 800);
}

// 世界坐标转屏幕坐标
function toScreenPosition(worldPos) {
  const vec = worldPos.clone();
  vec.project(camera);
  return {
    x: (vec.x + 1) / 2,
    y: (-vec.y + 1) / 2
  };
}

// ============================================
// 20. 敌人血条（2D投影）
// ============================================

const enemyLabels = new Map();

function updateEnemyLabel(enemy, idx) {
  if (enemy.userData.hp <= 0) return;

  let label = enemyLabels.get(enemy);
  if (!label) {
    label = document.createElement('div');
    label.className = 'enemy-hp-bar';
    label.innerHTML = '<div class="enemy-hp-fill" style="width:100%"></div>';
    document.getElementById('enemy-labels').appendChild(label);
    enemyLabels.set(enemy, label);
  }

  const screenPos = toScreenPosition(enemy.position.clone().add(new THREE.Vector3(0, enemy.userData.size * 2, 0)));

  if (screenPos.x > 0 && screenPos.x < 1 && screenPos.y > 0 && screenPos.y < 1) {
    label.style.display = 'block';
    label.style.left = (screenPos.x * 100) + '%';
    label.style.top = (screenPos.y * 100) + '%';
    const hpPercent = (enemy.userData.hp / enemy.userData.maxHp) * 100;
    label.querySelector('.enemy-hp-fill').style.width = hpPercent + '%';
  } else {
    label.style.display = 'none';
  }
}

function removeEnemyLabel(enemy) {
  const label = enemyLabels.get(enemy);
  if (label) {
    label.remove();
    enemyLabels.delete(enemy);
  }
}

// ============================================
// 21. 环境氛围更新（花瓣、晶蝶、元素球、日夜）
// ============================================

function updateAmbience(dt, time) {
  // 天空着色器时间
  skyMat.uniforms.uTime.value = time;

  // 日夜循环（缓慢旋转太阳）
  const dayCycle = (time * 0.02) % (Math.PI * 2);
  sunLight.position.set(
    Math.cos(dayCycle) * 50,
    Math.sin(dayCycle) * 50 + 30,
    Math.sin(dayCycle * 0.5) * 30
  );
  const sunHeight = Math.sin(dayCycle);
  sunLight.intensity = Math.max(0.2, sunHeight * 1.2);
  ambientLight.intensity = Math.max(0.2, sunHeight * 0.4 + 0.2);

  // 太阳颜色变化
  if (sunHeight < 0.2) {
    sunLight.color.setHex(0xff9966); // 黄昏
  } else {
    sunLight.color.setHex(0xfff5e6); // 白天
  }

  // 花瓣飘落
  const petals = scene.getObjectByName('petals');
  if (petals) {
    const dummy = new THREE.Object3D();
    petals.userData.data.forEach((d, i) => {
      d.y -= d.speed * dt;
      d.x += d.drift * dt;
      d.rx += dt;
      d.ry += dt * 0.5;
      if (d.y < 0) {
        d.y = 2 + Math.random() * 8;
        d.x = (Math.random() - 0.5) * 80;
        d.z = (Math.random() - 0.5) * 80;
      }
      dummy.position.set(d.x, d.y, d.z);
      dummy.rotation.set(d.rx, d.ry, 0);
      dummy.updateMatrix();
      petals.setMatrixAt(i, dummy.matrix);
    });
    petals.instanceMatrix.needsUpdate = true;
  }

  // 晶蝶飞舞
  const butterflies = scene.getObjectByName('butterflies');
  if (butterflies) {
    const dummy = new THREE.Object3D();
    butterflies.userData.data.forEach((d, i) => {
      d.angle += d.speed * dt;
      const x = d.x + Math.cos(d.angle) * d.radius;
      const z = d.z + Math.sin(d.angle) * d.radius;
      const y = d.height + Math.sin(time * d.wingSpeed) * 0.3;
      dummy.position.set(x, y, z);
      dummy.rotation.y = -d.angle + Math.PI / 2;
      dummy.scale.set(1, Math.abs(Math.sin(time * d.wingSpeed)), 1);
      dummy.updateMatrix();
      butterflies.setMatrixAt(i, dummy.matrix);
    });
    butterflies.instanceMatrix.needsUpdate = true;
  }

  // 元素球浮动
  GAME.elementOrbs.forEach(orb => {
    orb.position.y = orb.userData.baseY + Math.sin(time * 2 + orb.position.x) * 0.5;
    orb.rotation.y += dt;
    orb.children[1].rotation.z += dt * 2;
  });

  // 草地风吹摇摆
  const grass = scene.getObjectByName('grass');
  if (grass && grass.geometry.attributes.position) {
    const positions = grass.geometry.attributes.position;
    // 简化为整体轻微摆动（完整顶点动画开销大，这里用材质偏移模拟）
  }
}

// ============================================
// 22. 冷却与计时器更新
// ============================================

function updateCooldowns(dt) {
  if (GAME.skillCooldown > 0) GAME.skillCooldown -= dt;
  if (GAME.burstCooldown > 0) GAME.burstCooldown -= dt;
  if (GAME.attackComboTimer > 0) {
    GAME.attackComboTimer -= dt;
    if (GAME.attackComboTimer <= 0) GAME.attackCombo = 0;
  }

  // 能量自然恢复
  GAME.energy = Math.min(GAME.energy + dt * 2, GAME.maxEnergy);
}

// ============================================
// 23. 云游戏状态模拟
// ============================================

let frameCount = 0;
let lastFpsTime = 0;
let fps = 60;

function updateCloudStatus(time) {
  frameCount++;
  if (time - lastFpsTime >= 1.0) {
    fps = frameCount;
    frameCount = 0;
    lastFpsTime = time;
    document.getElementById('fps-display').textContent = fps + ' FPS';
  }

  // 模拟延迟波动
  const baseLatency = 20 + GAME.simulatedLatency;
  const jitter = Math.sin(time * 3) * 5 + Math.random() * 3;
  const displayLatency = Math.round(baseLatency + jitter);
  document.getElementById('latency-display').textContent = displayLatency + 'ms';

  // 云端状态文字
  const cloudText = document.getElementById('cloud-text');
  if (displayLatency > 100) {
    cloudText.textContent = '网络波动...';
    cloudText.style.color = '#ff5252';
  } else if (displayLatency > 50) {
    cloudText.textContent = '云端渲染中';
    cloudText.style.color = '#ffd740';
  } else {
    cloudText.textContent = '云端渲染中';
    cloudText.style.color = '#69f0ae';
  }
}

// ============================================
// 24. 加载界面
// ============================================

function initLoading() {
  const bar = document.getElementById('load-bar');
  const screen = document.getElementById('loading-screen');
  let progress = 0;

  const interval = setInterval(() => {
    progress += Math.random() * 15;
    if (progress >= 100) {
      progress = 100;
      clearInterval(interval);
      setTimeout(() => {
        screen.classList.add('hidden');
      }, 500);
    }
    bar.style.width = progress + '%';
  }, 200);
}

// ============================================
// 25. 窗口适配
// ============================================

function onWindowResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
}
window.addEventListener('resize', onWindowResize);

// 防止移动端橡皮筋效果
document.addEventListener('touchmove', (e) => {
  if (e.target === canvas) e.preventDefault();
}, { passive: false });

// ============================================
// 26. 游戏主循环
// ============================================

const clock = new THREE.Clock();

function gameLoop() {
  requestAnimationFrame(gameLoop);

  const dt = Math.min(clock.getDelta(), 0.05); // 限制最大delta防止卡顿跳帧
  const time = clock.getElapsedTime();
  GAME.deltaTime = dt;
  GAME.totalTime = time;

  // 更新各系统
  updatePlayerMovement(dt);
  Animator.update(dt, time);
  SlimeAI.update(dt, time);
  FlowerSystem.update(time);
  updateProjectiles(dt);
  updateEffects(dt, time);
  updateAmbience(dt, time);
  updateCooldowns(dt);
  CameraSystem.update(dt);
  updateCloudStatus(time);
  updateUI();

  // 渲染
  renderer.render(scene, camera);
}

// 启动
initLoading();
gameLoop();

console.log("[启动] 砂糖的炼金工坊 - 游戏主循环已启动！");
console.log("%c🌪️ 砂糖的炼金工坊已就绪！", "font-size:20px;color:#00e5ff;font-weight:bold");
