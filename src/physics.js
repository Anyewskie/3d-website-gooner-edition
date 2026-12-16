
import * as THREE from 'three';

export const colliderSpecs = [
  {name:'pelvis',center:[-.015,.43,.045],radius:.205},
  {name:'hip L',center:[-.105,.39,.02],radius:.163},
  {name:'hip R',center:[.105,.39,.02],radius:.163},
  {name:'leg L',center:[-.125,.22,-.04],radius:.145},
  {name:'leg R',center:[.125,.22,-.04],radius:.145},
  {name:'waist',center:[-.025,.58,-.055],radius:.12},
];

// Stretchy fabric configuration
export const clothSettings = {
  maxDrag: .48,
  maxLift: .38,
  maxDown: .15,
  grabForce: 850,
  grabRadius: .045,
  grabStiffness: .12,
  normalStiffness: .78,
  grabRecovery: 28,
  normalRecovery: 58,
  damping: .965,
  gravity: 1.8,
  solverIterations: 8
};

export function projectSphere(p, center, radius, margin=.008) {
  const r = radius + margin;
  const dy = p.y - center.y;

  if (Math.abs(dy) >= r) return false;

  const crossRadius = Math.sqrt(r*r-dy*dy);

  const d = new THREE.Vector2(
    p.x-center.x,
    p.z-center.z
  );

  if (d.lengthSq() >= crossRadius*crossRadius)
    return false;

  if (d.lengthSq() < 1e-12)
    d.set(1,0);

  d.setLength(crossRadius);

  p.x = center.x+d.x;
  p.z = center.z+d.y;

  return true;
}

export class SpringSkirt {

  constructor(mesh, colliderRoot, specs=colliderSpecs) {

    this.mesh = mesh;
    this.root = colliderRoot;
    this.specs = specs;

    this.time = 0;
    this.accumulator = 0;
    this.pokes = 0;

    this.nodes = [];
    this.edges = [];
    this.wind = .35;
    this.grab = null;

    mesh.updateWorldMatrix(true,true);

    for (const bone of mesh.skeleton.bones) {

      const match = /skirt_(\d+)_(\d+)/.exec(bone.name);

      if (!match) continue;

      const rest = bone.getWorldPosition(
        new THREE.Vector3()
      );

      this.nodes.push({
        bone,
        c: +match[1],
        j: +match[2],
        restLocal: this.root.worldToLocal(rest.clone()),
        p: rest.clone(),
        previous: rest.clone(),
        rest: rest.clone(),
        pinned: +match[2] === 0
      });
    }

    this.nodes.sort(
      (a,b) => a.j-b.j || a.c-b.c
    );

    const get = (c,j) =>
      this.nodes.find(n => n.c===c && n.j===j);

    for (const n of this.nodes) {

      for (const b of [
        get(n.c,n.j+1),
        get((n.c+1)%16,n.j),
        get((n.c+1)%16,n.j+1)
      ]) {

        if (b) {
          this.edges.push({
            a: n,
            b,
            length: n.p.distanceTo(b.p)
          });
        }
      }
    }

    this.restPositions =
      mesh.geometry.attributes.position.array.slice();

    const pinnedBones = new Set(
      this.nodes
        .filter(n => n.pinned)
        .map(n => mesh.skeleton.bones.indexOf(n.bone))
    );

    const skinIds = mesh.geometry.attributes.skinIndex;
    const skinWeights = mesh.geometry.attributes.skinWeight;

    this.pinnedVertices = new Set();

    for (let i=0; i<skinIds.count; i++) {

      let pinnedWeight = 0;

      for (let k=0; k<4; k++) {

        if (pinnedBones.has(skinIds.getComponent(i,k))) {

          pinnedWeight += skinWeights.getComponent(i,k);
        }
      }

      if (pinnedWeight > .9999)
        this.pinnedVertices.add(i);
    }

    this.colliders = [];
    this.refreshColliders();
  }

  refreshColliders() {

    this.colliders = this.specs.map(s => ({
      center: this.root.localToWorld(
        new THREE.Vector3(...s.center)
      ),
      radius:
        s.radius *
        this.root.getWorldScale(new THREE.Vector3()).x
    }));
  }

  reset() {

    this.grab = null;

    this.root.updateMatrixWorld(true);

    for (const n of this.nodes) {

      n.p.copy(
        this.root.localToWorld(n.restLocal.clone())
      );

      n.previous.copy(n.p);
    }

    this.accumulator = 0;

    this.applyBones();
  }

  impulse(point, direction, power=.6) {

    for (const n of this.nodes) {

      if (n.pinned) continue;

      const w = Math.exp(
        -n.p.distanceToSquared(point)/.035
      );

      n.previous.addScaledVector(
        direction,
        -power*w/60
      );
    }

    this.pokes++;
  }

  // Begin stretchy fabric interaction
  beginGrab(point) {

    this.grab = {
      point: point.clone(),

      offset: new THREE.Vector3(),

      weights: this.nodes.map(n => {

        if (n.pinned) return 0;

        return Math.exp(
          -n.p.distanceToSquared(point) /
          clothSettings.grabRadius
        );
      })
    };
  }

  // Increased movement range
  moveGrab(offset) {

    if (!this.grab) return;

    this.grab.offset
      .copy(offset)
      .clampLength(0,clothSettings.maxDrag);

    this.grab.offset.y = THREE.MathUtils.clamp(
      this.grab.offset.y,
      -clothSettings.maxDown,
      clothSettings.maxLift
    );
  }

  endGrab() {

    this.grab = null;
  }

  step(h) {

    this.time += h;

    this.refreshColliders();

    const isGrabbing = Boolean(this.grab);

    const recovery = isGrabbing
      ? clothSettings.grabRecovery
      : clothSettings.normalRecovery;

    const stiffness = isGrabbing
      ? clothSettings.grabStiffness
      : clothSettings.normalStiffness;

    for (let i=0; i<this.nodes.length; i++) {

      const n = this.nodes[i];

      n.rest.copy(
        this.root.localToWorld(n.restLocal.clone())
      );

      // Keep waistband fixed
      if (n.pinned) {

        n.p.copy(n.rest);
        n.previous.copy(n.p);

        continue;
      }

      const velocity = n.p.clone()
        .sub(n.previous)
        .multiplyScalar(clothSettings.damping);

      n.previous.copy(n.p);

      const acceleration = n.rest.clone()
        .sub(n.p)
        .multiplyScalar(recovery);

      acceleration.y -= clothSettings.gravity;

      // Natural wind movement
      acceleration.x +=
        this.wind *
        Math.sin(this.time*2+n.j*.5) *
        1.2;

      acceleration.z +=
        this.wind *
        Math.cos(this.time*1.4+n.c*.3) *
        .8;

      // Elastic grabbing force
      if (this.grab) {

        const w = this.grab.weights[i];

        acceleration.addScaledVector(
          this.grab.offset,
          clothSettings.grabForce*w
        );
      }

      n.p.add(velocity)
        .addScaledVector(acceleration,h*h);
    }

    // Flexible spring constraints
    for (
      let pass=0;
      pass<clothSettings.solverIterations;
      pass++
    ) {

      for (const e of this.edges) {

        const d = e.b.p.clone().sub(e.a.p);

        const len = d.length();

        if (len < 1e-8) continue;

        const wa = e.a.pinned ? 0 : 1;
        const wb = e.b.pinned ? 0 : 1;

        if (!(wa+wb)) continue;

        d.multiplyScalar(
          (len-e.length) /
          len *
          stiffness /
          (wa+wb)
        );

        e.a.p.addScaledVector(d,wa);
        e.b.p.addScaledVector(d,-wb);
      }

      for (const n of this.nodes) {

        if (n.pinned) {

          n.p.copy(n.rest);

          continue;
        }

        // Expanded vertical movement
        n.p.y = THREE.MathUtils.clamp(
          n.p.y,
          n.rest.y-clothSettings.maxDown,
          n.rest.y+clothSettings.maxLift
        );

        // Preserve body collision
        for (const c of this.colliders) {

          projectSphere(
            n.p,
            c.center,
            c.radius
          );
        }
      }
    }
  }

  applyBones() {

    for (const n of this.nodes) {

      n.bone.parent.updateWorldMatrix(true,false);

      n.bone.position.copy(
        n.bone.parent.worldToLocal(n.p.clone())
      );

      n.bone.updateMatrixWorld(true);
    }

    this.mesh.updateMatrixWorld(true);

    this.mesh.skeleton.update();
  }

  correctSurface() {

    const m = this.mesh;
    const g = m.geometry;

    const p = g.attributes.position;
    const ids = g.attributes.skinIndex;
    const weights = g.attributes.skinWeight;

    p.array.set(this.restPositions);

    const blend = new THREE.Matrix4();
    const boneMatrix = new THREE.Matrix4();
    const transform = new THREE.Matrix4();
    const v = new THREE.Vector3();

    for (let i=0; i<p.count; i++) {

      if (this.pinnedVertices.has(i)) continue;

      v.fromBufferAttribute(p,i);

      m.applyBoneTransform(i,v);

      v.applyMatrix4(m.matrixWorld);

      let changed = false;

      for (let pass=0; pass<4; pass++) {

        for (const c of this.colliders) {

          changed = projectSphere(
            v,
            c.center,
            c.radius,
            .009
          ) || changed;
        }
      }

      if (!changed) continue;

      blend.elements.fill(0);

      for (let k=0; k<4; k++) {

        const weight = weights.getComponent(i,k);

        if (!weight) continue;

        boneMatrix.fromArray(
          m.skeleton.boneMatrices,
          ids.getComponent(i,k)*16
        );

        for (let a=0; a<16; a++) {

          blend.elements[a] +=
            boneMatrix.elements[a]*weight;
        }
      }

      transform
        .copy(m.matrixWorld)
        .multiply(m.bindMatrixInverse)
        .multiply(blend)
        .multiply(m.bindMatrix)
        .invert();

      v.applyMatrix4(transform);

      p.setXYZ(i,v.x,v.y,v.z);
    }

    p.needsUpdate = true;

    g.computeVertexNormals();

    m.computeBoundingSphere();
    m.computeBoundingBox();
  }

  update(dt) {

    this.accumulator += Math.min(dt,.05);

    let steps = 0;

    while (
      this.accumulator >= 1/60 &&
      steps++ < 3
    ) {

      this.step(1/60);

      this.accumulator -= 1/60;
    }

    this.applyBones();

    this.correctSurface();
  }
}
