import * as THREE from "three";
import { OrbitControls, RGBELoader, RoundedBoxGeometry, Reflector } from "three-stdlib";
import * as CANNON from "cannon-es";

// ------------------- Renderer -------------------
console.log("[Dice3D] boot");
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio ?? 1, 1.5));
// Better tonemapping and color space
// @ts-ignore - property exists in three r160
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;

const app = document.getElementById("app")!;
app.appendChild(renderer.domElement);
console.log("[Dice3D] canvas appended");

// ------------------- Scene & Camera -------------------
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xf5f5f5);
const camera = new THREE.PerspectiveCamera(45, window.innerWidth/window.innerHeight, 0.05, 50);
camera.position.set(1.6, 1.2, 1.6);
camera.lookAt(0, 0.15, 0);

// Controls
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.enablePan = false;
controls.minDistance = 1.2;
controls.maxDistance = 2.4;
controls.target.set(0, 0.15, 0);

// ------------------- Lighting & Environment -------------------
const pmrem = new THREE.PMREMGenerator(renderer);
let envReady = false;

// Try to load an HDRI. If not present, fall back to procedural env.
new RGBELoader().setPath("./env/").load(
  "studio_small_03_2k.hdr",
  (hdr) => {
    const envRT = pmrem.fromEquirectangular(hdr);
    scene.environment = envRT.texture;
    hdr.dispose(); pmrem.dispose();
    envReady = true;
  },
  undefined,
  () => {
    // Fallback: procedural ambient light + gradient
    const ambient = new THREE.AmbientLight(0xffffff, 0.7);
    scene.add(ambient);
    console.warn("[Dice3D] HDRI no encontrada. Usando luz ambiental");
  }
);

// Key light for crisp shadow
const key = new THREE.DirectionalLight(0xffffff, 2.0);
key.position.set(2.5, 5, 2.5);
key.castShadow = true;
key.shadow.mapSize.set(1024, 1024);
key.shadow.radius = 4;
scene.add(key);

// Reflective floor + white backer (with safe fallback if Reflector unavailable)
const floorSize = 20;
try {
  const reflectorGeo = new THREE.PlaneGeometry(floorSize, floorSize);
  const reflector = new Reflector(reflectorGeo, {
    textureWidth: Math.floor(window.innerWidth * Math.min(window.devicePixelRatio ?? 1, 1.5)),
    textureHeight: Math.floor(window.innerHeight * Math.min(window.devicePixelRatio ?? 1, 1.5)),
    color: 0xffffff,
  });
  reflector.rotation.x = -Math.PI / 2;
  reflector.position.y = 0;
  scene.add(reflector);
} catch (e) {
  // Fallback: simple white floor
  const fallback = new THREE.Mesh(
    new THREE.PlaneGeometry(floorSize, floorSize),
    new THREE.MeshPhysicalMaterial({ color: 0xf3f3f3, roughness: 0.25, metalness: 0.0 })
  );
  fallback.rotation.x = -Math.PI / 2;
  fallback.position.y = 0;
  fallback.receiveShadow = true;
  scene.add(fallback);
}

// ------------------- Physics -------------------
const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -9.82, 0) });
// Broadphase and sleeping to improve stability and performance
// @ts-ignore - available in cannon-es
world.broadphase = new (CANNON as any).SAPBroadphase(world);
world.allowSleep = true;

const defaultContact = new CANNON.Material({ friction: 0.45, restitution: 0.35 });
const groundBody = new CANNON.Body({
  type: CANNON.Body.STATIC,
  shape: new CANNON.Plane(),
  material: new CANNON.Material({ friction: 0.35, restitution: 0.25 })
});
groundBody.quaternion.setFromEuler(-Math.PI/2, 0, 0);
world.addBody(groundBody);

// Visible and physical camera-bounded walls
const bounds = 0.6; // half-extent X/Z
const wallHeight = 0.5;
const wallThickness = 0.02;

function addWall(x: number, z: number, rotY: number) {
  // Visual wall
  const wallMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2 * bounds, wallHeight),
    new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.08, roughness: 0.2 })
  );
  wallMesh.position.set(x, wallHeight / 2, z);
  wallMesh.rotation.y = rotY;
  scene.add(wallMesh);

  // Physics box
  const wallBody = new CANNON.Body({ type: CANNON.Body.STATIC, material: new CANNON.Material({ friction: 0.35, restitution: 0.1 }) });
  wallBody.addShape(new CANNON.Box(new CANNON.Vec3(bounds, wallHeight / 2, wallThickness / 2)));
  wallBody.position.set(x, wallHeight / 2, z);
  wallBody.quaternion.setFromEuler(0, rotY, 0);
  world.addBody(wallBody);
}

addWall(0, bounds, 0);
addWall(0, -bounds, 0);
addWall(bounds, 0, Math.PI / 2);
addWall(-bounds, 0, Math.PI / 2);

function syncThreeToCannon(mesh: THREE.Object3D, body: CANNON.Body){
  mesh.position.set(body.position.x, body.position.y, body.position.z);
  mesh.quaternion.set(body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w);
}

// Convert THREE.BufferGeometry to CANNON.Trimesh
function threeGeoToTrimesh(geometry: THREE.BufferGeometry): CANNON.Trimesh {
  const pos = geometry.attributes.position;
  const index = geometry.index;
  const vertices = new Float32Array(pos.array as ArrayLike<number>);
  let indices: Uint16Array | Uint32Array;
  if (index) {
    indices = new (index.array.constructor as any)(index.array as ArrayLike<number>);
  } else {
    // Build a trivial index
    const count = pos.count;
    indices = new Uint32Array(count);
    for (let i = 0; i < count; i++) indices[i] = i;
  }
  // Pass typed arrays directly for better performance and correctness
  return new CANNON.Trimesh(vertices, indices as Uint16Array | Uint32Array);
}

// ------------------- Dice Factory -------------------
function makeDiceGeometry(faces: number): THREE.BufferGeometry {
  const radius = 0.2; // size control
  switch (faces) {
    case 6:  return new RoundedBoxGeometry(radius*1.6, radius*1.6, radius*1.6, 3, radius*0.18);
    case 8:  return new THREE.OctahedronGeometry(radius, 0);
    case 12: return new THREE.DodecahedronGeometry(radius, 0);
    case 20: return new THREE.IcosahedronGeometry(radius, 0);
    default: return new RoundedBoxGeometry(radius*1.6, radius*1.6, radius*1.6, 3, radius*0.18);
  }
}

function makeDiceMaterial(): THREE.MeshPhysicalMaterial {
  const mat = new THREE.MeshPhysicalMaterial({
    color: 0xe6e6e6,
    roughness: 0.35,
    metalness: 0.0,
    clearcoat: 0.35,
    clearcoatRoughness: 0.2,
    sheen: 0.0
  });
  // subtle normal: generated noise-like normals can be added later
  mat.envMapIntensity = 1.1;
  return mat;
}

type Dice = { mesh: THREE.Mesh, body: CANNON.Body };
let dice: Dice | null = null;

function createDice(faces: number): Dice {
  const geo = makeDiceGeometry(faces);
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, makeDiceMaterial());
  mesh.castShadow = true;
  mesh.receiveShadow = false;
  scene.add(mesh);
  // Edge outline for visibility over white floor
  const edgeGeom = new THREE.EdgesGeometry(geo, 20);
  const edgeLines = new THREE.LineSegments(
    edgeGeom,
    new THREE.LineBasicMaterial({ color: 0x333333, transparent: true, opacity: 0.55 })
  );
  mesh.add(edgeLines);

  // Physics shape: optimized
  // - D6 uses CANNON.Box for stability and performance
  // - Other polyhedra fall back to Trimesh
  let shape: CANNON.Shape;
  if (faces === 6) {
    const size = 0.2 * 1.6; // keep in sync with geometry size
    shape = new CANNON.Box(new CANNON.Vec3(size/2, size/2, size/2));
  } else {
    shape = threeGeoToTrimesh(geo);
  }

  const body = new CANNON.Body({
    mass: 1,
    material: defaultContact,
    position: new CANNON.Vec3(0, 0.6, 0),
    angularDamping: 0.02,
    linearDamping: 0.01
  });
  body.addShape(shape);
  world.addBody(body);

  return { mesh, body };
}

function removeDice() {
  if (!dice) return;
  scene.remove(dice.mesh);
  world.removeBody(dice.body);
  // dispose geometry & material
  (dice.mesh.geometry as THREE.BufferGeometry).dispose();
  (dice.mesh.material as THREE.Material).dispose();
  dice = null;
}

function resetAndRoll() {
  if (!dice) return;
  dice.body.position.set(0, 0.6, 0);
  dice.body.quaternion.set(0, 0, 0, 1);
  dice.body.velocity.set(0,0,0);
  dice.body.angularVelocity.set(0,0,0);
  dice.body.applyImpulse(
    new CANNON.Vec3((Math.random()-0.5)*2, 2 + Math.random()*1.5, (Math.random()-0.5)*2),
    new CANNON.Vec3((Math.random()-0.5)*0.1, (Math.random()-0.5)*0.1, (Math.random()-0.5)*0.1)
  );
}

// ------------------- UI wiring -------------------
const facesSel = document.getElementById("faces") as HTMLSelectElement;
const rollBtn  = document.getElementById("roll")  as HTMLButtonElement;

facesSel.addEventListener("change", () => {
  const faces = parseInt(facesSel.value, 10);
  removeDice();
  dice = createDice(faces);
});

rollBtn.addEventListener("click", resetAndRoll);

// initial
try {
  dice = createDice(parseInt((facesSel?.value ?? "6"), 10));
} catch (e) {
  console.error("Error creando el dado:", e);
}

// ------------------- Resize -------------------
addEventListener("resize", () => {
  camera.aspect = innerWidth/innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// ------------------- Loop -------------------
let last = 0;
function tick(t: number){
  const dt = Math.min((t - last)/1000, 1/30);
  last = t;
  world.step(1/60, dt, 3);
  if (dice) syncThreeToCannon(dice.mesh, dice.body);
  controls.update();
  renderer.render(scene, camera);
  requestAnimationFrame(tick);
}
renderer.render(scene, camera); // ensure first paint
requestAnimationFrame(tick);
