import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {SpringSkirt,projectSphere} from './src/physics.js';

function fixture(){
 const root=new THREE.Group(),bones=[],positions=[],ids=[],weights=[];
 for(let c=0;c<16;c++)for(let j=0;j<5;j++){
  const a=c/16*Math.PI*2,p=new THREE.Vector3(.26*Math.cos(a),.64-j*.1,.23*Math.sin(a));
  const bone=new THREE.Bone();bone.name=`skirt_${c}_${j}`;
  if(j){bones.at(-1).add(bone);bone.position.set(0,-.1,0);}else bone.position.copy(p);
  bones.push(bone);positions.push(...p);ids.push(c*5+j,0,0,0);weights.push(1,0,0,0);
 }
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));g.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(ids,4));g.setAttribute('skinWeight',new THREE.Float32BufferAttribute(weights,4));
 const mesh=new THREE.SkinnedMesh(g,new THREE.MeshBasicMaterial());for(let c=0;c<16;c++)mesh.add(bones[c*5]);root.add(mesh);root.updateMatrixWorld(true);mesh.bind(new THREE.Skeleton(bones));
 return {root,mesh,sim:new SpringSkirt(mesh,root,[{center:[0,.35,0],radius:.2}])};
}
test('sphere projection preserves external points and resolves the center singularity',()=>{
 const p=new THREE.Vector3();projectSphere(p,new THREE.Vector3(),.2);assert.ok(Math.abs(p.length()-.208)<1e-9);
 const outside=new THREE.Vector3(1,0,0);assert.equal(projectSphere(outside,new THREE.Vector3(),.2),false);
});
test('collision does not lift fabric, and grab stretch is bounded and releasable',()=>{
 const point=new THREE.Vector3(.01,.5,0),height=point.y;
 projectSphere(point,new THREE.Vector3(0,.4,0),.2);assert.equal(point.y,height);
 const {sim}=fixture(),node=sim.nodes.find(n=>n.j===3),rest=node.p.clone();
 sim.beginGrab(rest);sim.moveGrab(new THREE.Vector3(.1,1,0));
 assert.ok(sim.grab.offset.y<=.018);
 for(let f=0;f<90;f++)sim.update(1/60);
 assert.ok(node.p.distanceTo(rest)>.001);
 assert.ok(sim.nodes.every(n=>n.p.y<=n.rest.y+.018001));
 sim.endGrab();assert.equal(sim.grab,null);
});
test('collision cannot separate pinned fabric vertices from the waistband seam',()=>{
 const {sim,mesh}=fixture();sim.specs=[{center:[0,.64,0],radius:.35}];
 sim.beginGrab(sim.nodes.find(n=>n.j===1).p);sim.moveGrab(new THREE.Vector3(.07,-.04,0));
 for(let f=0;f<30;f++)sim.update(1/60);
 assert.equal(sim.pinnedVertices.size,16);
 for(const i of sim.pinnedVertices)for(let axis=0;axis<3;axis++){
  assert.equal(mesh.geometry.attributes.position.array[i*3+axis],sim.restPositions[i*3+axis]);
 }
});
test('spring chain pins waist, responds to impulse, stays finite and keeps skin outside sphere',()=>{
 const {root,mesh,sim}=fixture();sim.wind=0;
 const before=sim.nodes.find(n=>n.j===4).p.clone();sim.impulse(before,new THREE.Vector3(1,.2,0),1);
 sim.update(1/60);assert.ok(sim.nodes.find(n=>n.j===4).p.distanceTo(before)>.001);
 for(let f=0;f<600;f++){
  root.position.x=Math.sin(f/60)*.02;root.updateMatrixWorld(true);sim.update(1/60);
  for(const n of sim.nodes){assert.ok(Number.isFinite(n.p.length()));if(n.pinned)assert.ok(n.p.distanceTo(n.rest)<1e-7);}
 }
 const p=new THREE.Vector3();
 for(let i=0;i<mesh.geometry.attributes.position.count;i++){
  mesh.getVertexPosition(i,p);p.applyMatrix4(mesh.matrixWorld);
  assert.ok(p.distanceTo(sim.colliders[0].center)>=.208-1e-5);
 }
 assert.equal(sim.pokes,1);
});
