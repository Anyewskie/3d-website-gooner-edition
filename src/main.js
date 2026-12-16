
import * as THREE from 'three';

import {
  OrbitControls
} from 'three/addons/controls/OrbitControls.js';

import {
  GLTFLoader
} from 'three/addons/loaders/GLTFLoader.js';

import {
  SpringSkirt,
  colliderSpecs
} from './physics.js';

import './style.css';

const canvas = document.querySelector('canvas');
const status = document.querySelector('#status');

canvas.style.touchAction = 'none';

// Renderer
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true
});

renderer.setPixelRatio(
  Math.min(devicePixelRatio,2)
);

renderer.setSize(innerWidth,innerHeight);

renderer.outputColorSpace = THREE.SRGBColorSpace;

renderer.toneMapping = THREE.ACESFilmicToneMapping;

renderer.toneMappingExposure = 1.2;

renderer.shadowMap.enabled = true;

renderer.shadowMap.type = THREE.PCFSoftShadowMap;

// Scene
const scene = new THREE.Scene();

scene.background = new THREE.Color('#e9eeea');

scene.fog = new THREE.Fog('#e9eeea',7,14);

// Camera
const camera = new THREE.PerspectiveCamera(
  32,
  innerWidth/innerHeight,
  .01,
  40
);

camera.position.set(1.15,1.1,3.7);

// Orbit controls
const controls = new OrbitControls(camera,canvas);

controls.target.set(0,.83,0);

controls.enableDamping = true;

controls.minDistance = 1.3;

controls.maxDistance = 6;

controls.maxPolarAngle = Math.PI*.83;

// Lighting
scene.add(
  new THREE.HemisphereLight(
    0xf2faff,
    0x686d60,
    2.4
  )
);

function light(color,intensity,x,y,z) {

  const l = new THREE.DirectionalLight(
    color,
    intensity
  );

  l.position.set(x,y,z);

  scene.add(l);

  return l;
}

const key = light(0xfff4e5,3,2,4,3);

key.castShadow = true;

key.shadow.mapSize.set(2048,2048);

key.shadow.camera.left = -2;
key.shadow.camera.right = 2;
key.shadow.camera.top = 3;
key.shadow.camera.bottom = -1;

key.shadow.bias = -.0003;

light(0xc9ddff,1.5,-3,2,1);

light(0xffffff,2,0,3,-3);

// Ground
const ground = new THREE.Mesh(

  new THREE.PlaneGeometry(100,100),

  new THREE.MeshStandardMaterial({
    color: '#dce4dd',
    roughness: .95
  })
);

ground.rotation.x = -Math.PI/2;

ground.position.y = -.15;

ground.receiveShadow = true;

scene.add(ground);

// Model root
const modelRoot = new THREE.Group();

scene.add(modelRoot);

// Debug colliders
const debug = new THREE.Group();

modelRoot.add(debug);

debug.visible = false;

for (const s of colliderSpecs) {

  const m = new THREE.Mesh(

    new THREE.SphereGeometry(
      s.radius,
      20,
      12
    ),

    new THREE.MeshBasicMaterial({
      color: 0xffb05b,
      wireframe: true,
      transparent: true,
      opacity: .5,
      depthTest: false
    })
  );

  m.position.set(...s.center);

  debug.add(m);
}

const loader = new GLTFLoader();

let physics;
let skirtMesh;
let mixer;

const loadMessages = [];

// Prepare meshes
function prepare(root) {

  root.traverse(o => {

    if (o.isMesh) {

      o.castShadow = true;

      o.receiveShadow = true;

      const mats = Array.isArray(o.material)
        ? o.material
        : [o.material];

      for (const m of mats) {

        m.side = THREE.DoubleSide;
      }
    }
  });
}

// Fallback character
function placeholderCharacter() {

  const group = new THREE.Group();

  const skin = new THREE.MeshStandardMaterial({
    color: '#b8c4bd',
    roughness: .6
  });

  for (const [r,l,x,y] of [

    [.13,.15,-.12,.2],
    [.13,.15,.12,.2],
    [.17,.25,0,.78],
    [.12,.16,0,1.24]

  ]) {

    const o = new THREE.Mesh(

      new THREE.CapsuleGeometry(r,l,8,20),

      skin
    );

    o.position.set(x,y,0);

    group.add(o);
  }

  return group;
}

// Fallback skirt
function placeholderSkirt() {

  const vertices = [];
  const indices = [];

  const n = 64;
  const rows = 20;

  for (let j=0; j<=rows; j++) {

    const t = j/rows;

    const r =
      .17+.105*Math.sin(t*Math.PI/2);

    for (let i=0; i<n; i++) {

      const a = i/n*Math.PI*2;

      vertices.push(
        r*Math.cos(a),
        .64-.43*t,
        r*.83*Math.sin(a)
      );
    }
  }

  for (let j=0; j<rows; j++) {

    for (let i=0; i<n; i++) {

      const a = j*n+i;

      const b = j*n+(i+1)%n;

      indices.push(
        a,a+n,b,
        b,a+n,b+n
      );
    }
  }

  const g = new THREE.BufferGeometry();

  g.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(vertices,3)
  );

  g.setIndex(indices);

  g.computeVertexNormals();

  return new THREE.Mesh(

    g,

    new THREE.MeshStandardMaterial({
      color: '#10244c',
      roughness: .8,
      side: THREE.DoubleSide
    })
  );
}

// Automatic 16 x 5 bone rig
function autoRig(mesh) {

  const geo = mesh.geometry.clone();

  geo.applyMatrix4(mesh.matrixWorld);

  geo.computeBoundingBox();

  const box = geo.boundingBox;

  const center = box.getCenter(
    new THREE.Vector3()
  );

  const bones = [];

  for (let c=0; c<16; c++) {

    for (let j=0; j<5; j++) {

      const a = c/16*Math.PI*2;

      const t = j/4;

      const y = THREE.MathUtils.lerp(
        box.max.y,
        box.min.y,
        t
      );

      const radius = THREE.MathUtils.lerp(
        .17,
        .29,
        t
      );

      const target = new THREE.Vector3(

        center.x+radius*Math.cos(a),

        y,

        center.z+radius*.83*Math.sin(a)
      );

      let best = Infinity;

      const pos = geo.attributes.position;

      const point = new THREE.Vector3();

      const desired = target.clone();

      for (let i=0; i<pos.count; i++) {

        point.fromBufferAttribute(pos,i);

        const score =
          point.distanceToSquared(desired);

        if (score < best) {

          best = score;

          target.copy(point);
        }
      }

      const b = new THREE.Bone();

      b.name =
        `skirt_${String(c).padStart(2,'0')}_${String(j).padStart(2,'0')}`;

      b.userData.target = target.clone();

      if (j) {

        const parent = bones[c*5+j-1];

        parent.add(b);

        b.position.copy(target)
          .sub(parent.userData.target);

      } else {

        b.position.copy(target);
      }

      bones.push(b);
    }
  }

  const ids = [];
  const weights = [];

  const p = geo.attributes.position;

  const v = new THREE.Vector3();

  for (let i=0; i<p.count; i++) {

    v.fromBufferAttribute(p,i);

    const pinned = v.y > box.max.y-.002;

    const list = bones.map((b,k) => ({

      k,

      d: b.userData.target.distanceToSquared(v)

    }))

    .filter(a => !pinned || a.k%5===0)

    .sort((a,b) => a.d-b.d)

    .slice(0,4);

    const ws = list.map(
      a => 1/Math.max(a.d,1e-6)
    );

    const sum = ws.reduce(
      (a,b) => a+b,
      0
    );

    ids.push(
      ...list.map(a => a.k)
    );

    weights.push(
      ...ws.map(w => w/sum)
    );
  }

  geo.setAttribute(

    'skinIndex',

    new THREE.Uint16BufferAttribute(ids,4)
  );

  geo.setAttribute(

    'skinWeight',

    new THREE.Float32BufferAttribute(weights,4)
  );

  const result = new THREE.SkinnedMesh(
    geo,
    mesh.material
  );

  for (let c=0; c<16; c++) {

    result.add(bones[c*5]);
  }

  result.bind(
    new THREE.Skeleton(bones)
  );

  return result;
}

// Load character and skirt
async function start() {

  let character;

  try {

    const gltf = await loader.loadAsync(
      '/models/character.glb'
    );

    character = gltf.scene;

    if (gltf.animations.length) {

      mixer = new THREE.AnimationMixer(character);

      mixer.clipAction(
        gltf.animations[0]
      ).play();
    }

    loadMessages.push('Character loaded');

  } catch (e) {

    console.warn(
      'Using character placeholder',
      e
    );

    character = placeholderCharacter();

    loadMessages.push('Character placeholder');
  }

  modelRoot.add(character);

  prepare(character);

  let skirt;

  try {

    skirt = (
      await loader.loadAsync('/models/skirt.glb')
    ).scene;

    loadMessages.push('Skirt loaded');

  } catch (e) {

    console.warn(
      'Using skirt placeholder',
      e
    );

    skirt = new THREE.Group();

    skirt.add(placeholderSkirt());

    loadMessages.push('Skirt placeholder');
  }

  modelRoot.add(skirt);

  modelRoot.updateMatrixWorld(true);

  skirt.traverse(o => {

    if (

      o.isSkinnedMesh &&

      !skirtMesh &&

      o.skeleton.bones.some(
        b => /skirt_\d+_\d+/.test(b.name)
      )

    ) {

      skirtMesh = o;
    }
  });

  if (!skirtMesh) {

    let source;

    skirt.traverse(o => {

      if (o.isMesh && !source) {

        source = o;
      }
    });

    if (!source) {

      throw Error('Skirt contains no mesh');
    }

    skirtMesh = autoRig(source);

    source.visible = false;

    modelRoot.add(skirtMesh);
  }

  prepare(skirt);

  prepare(skirtMesh);

  physics = new SpringSkirt(
    skirtMesh,
    modelRoot
  );

  physics.reset();

  if (!physics.nodes.length) {

    throw Error(
      'Rig needs skirt_CC_JJ bone names. Use bundled skirt or an unrigged replacement.'
    );
  }

  status.textContent =
    loadMessages.join(' · ');

  window.demo = {

    physics,
    scene,
    camera,
    renderer,
    skirtMesh,
    modelRoot,
    ready: true
  };
}

start().catch(e => {

  status.textContent =
    `Could not initialize: ${e.message}`;

  console.error(e);
});

// Mouse and touchscreen interaction
const ray = new THREE.Raycaster();

const pointer = new THREE.Vector2();

const dragPlane = new THREE.Plane();

let drag = null;

function setRay(e) {

  const r = canvas.getBoundingClientRect();

  pointer.set(

    (e.clientX-r.left)/r.width*2-1,

    -(e.clientY-r.top)/r.height*2+1
  );

  ray.setFromCamera(pointer,camera);
}

// Start dragging
canvas.addEventListener('pointerdown',e => {

  if (!physics || drag || e.button!==0)
    return;

  setRay(e);

  const hit = ray.intersectObject(
    skirtMesh,
    false
  )[0];

  if (!hit) return;

  e.preventDefault();

  e.stopImmediatePropagation();

  controls.enabled = false;

  canvas.setPointerCapture(e.pointerId);

  const outward = hit.point.clone().sub(

    modelRoot.localToWorld(
      new THREE.Vector3(0,.4,0)
    )
  );

  outward.y = 0;

  outward.normalize();

  physics.impulse(
    hit.point,
    outward,
    .45
  );

  physics.beginGrab(hit.point);

  drag = {

    id: e.pointerId,

    start: hit.point.clone()
  };

  dragPlane.setFromNormalAndCoplanarPoint(

    camera.getWorldDirection(
      new THREE.Vector3()
    ),

    hit.point
  );

  canvas.style.cursor = 'grabbing';

},true);

// Stretch fabric while dragging
canvas.addEventListener('pointermove',e => {

  if (!drag || e.pointerId!==drag.id)
    return;

  e.preventDefault();

  setRay(e);

  const p = ray.ray.intersectPlane(

    dragPlane,

    new THREE.Vector3()
  );

  if (p) {

    const offset = p.sub(drag.start);

    physics.moveGrab(offset);
  }

},true);

// Release fabric
function release(e) {

  if (!drag || e.pointerId!==drag.id)
    return;

  physics.endGrab();

  drag = null;

  controls.enabled = true;

  canvas.style.cursor = '';

  if (canvas.hasPointerCapture(e.pointerId)) {

    canvas.releasePointerCapture(e.pointerId);
  }
}

for (const name of [

  'pointerup',

  'pointercancel',

  'lostpointercapture'

]) {

  canvas.addEventListener(
    name,
    release,
    true
  );
}

// Reset button
document.querySelector('#reset').onclick = () => {

  if (drag) {

    release({
      pointerId: drag.id
    });
  }

  physics?.reset();
};

// Collider debug toggle
document.querySelector('#colliders').onchange = e => {

  debug.visible = e.target.checked;
};

// Wind slider
document.querySelector('#wind').oninput = e => {

  if (physics) {

    physics.wind = +e.target.value;
  }
};

// Handle tab visibility
document.addEventListener('visibilitychange',() => {

  if (document.hidden && drag) {

    release({
      pointerId: drag.id
    });
  }

  if (!document.hidden) {

    last = performance.now();

    physics?.reset();
  }
});

// Responsive viewport
window.addEventListener('resize',() => {

  camera.aspect = innerWidth/innerHeight;

  camera.updateProjectionMatrix();

  renderer.setSize(innerWidth,innerHeight);
});

// Animation loop
let last = performance.now();

let time = 0;

let frame = 0;

renderer.setAnimationLoop(now => {

  const dt = Math.min(
    (now-last)/1000,
    .05
  );

  last = now;

  time += dt;

  const idle =
    document.querySelector('#motion').checked;

  modelRoot.position.x = idle
    ? Math.sin(time*.9)*.025
    : 0;

  modelRoot.rotation.z = idle
    ? Math.sin(time*.7)*.018
    : 0;

  modelRoot.updateMatrixWorld(true);

  mixer?.update(dt);

  physics?.update(dt);

  controls.update();

  renderer.render(scene,camera);

  if (frame++%20===0 && physics) {

    document.querySelector('#stats').textContent =

      `${physics.nodes.length} bones · ${physics.pokes} taps · stretchy physics ON · sphere collision ON`;
  }
});
