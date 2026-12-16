import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';

const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-webgl','--ignore-gpu-blocklist']});
try{
 const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:5173');
 await page.waitForFunction(()=>window.demo?.ready,{timeout:30000});
 await page.waitForTimeout(1500);
 const before=await page.evaluate(()=>{
  const d=window.demo;document.querySelector('#motion').checked=false;
  const p=d.physics.nodes.find(n=>n.j===3&&n.c===12).p.clone().project(d.camera);
  return {x:(p.x+1)/2*innerWidth,y:(1-p.y)/2*innerHeight,nodes:d.physics.nodes.length,skins:d.skirtMesh.isSkinnedMesh};
 });
 assert.equal(before.nodes,80);assert.equal(before.skins,true);
 // Search visible front skirt area with actual pointer events, not direct impulse calls.
 for(let dy=-20;dy<=20;dy+=20){await page.mouse.click(before.x,before.y+dy);if(await page.evaluate(()=>demo.physics.pokes>0))break;}
 assert.ok(await page.evaluate(()=>demo.physics.pokes>0),'raycast tap should apply spring impulse');
 await page.mouse.move(before.x,before.y);await page.mouse.down();
 assert.ok(await page.evaluate(()=>!!demo.physics.grab),'drag should grab the skirt');
 await page.mouse.move(before.x+40,before.y-35,{steps:12});
 await page.waitForTimeout(300);
 assert.ok(await page.evaluate(()=>demo.physics.grab.offset.length()>.001),'drag should stretch fabric');
 await page.mouse.up();assert.equal(await page.evaluate(()=>demo.physics.grab),null);
 await page.waitForTimeout(2000);
 const result=await page.evaluate(()=>{
  const d=demo;let min=Infinity,maxPin=0,maxSeamGap=0;const v=d.physics.nodes[0].p.clone();
  let band;d.modelRoot.traverse(o=>{if(o.name==='Waistband')band=o;});
  const b=v.clone();
  for(const n of d.physics.nodes)if(n.pinned)maxPin=Math.max(maxPin,n.p.distanceTo(n.rest));
  for(let i=0;i<d.skirtMesh.geometry.attributes.position.count;i++){
   d.skirtMesh.getVertexPosition(i,v);v.applyMatrix4(d.skirtMesh.matrixWorld);
   if(d.physics.pinnedVertices.has(i)){
    let nearest=Infinity;
    for(let j=0;j<band.geometry.attributes.position.count;j++){b.fromBufferAttribute(band.geometry.attributes.position,j).applyMatrix4(band.matrixWorld);nearest=Math.min(nearest,b.distanceTo(v));}
    maxSeamGap=Math.max(maxSeamGap,nearest);continue;
   }
   for(const c of d.physics.colliders)min=Math.min(min,v.distanceTo(c.center)-c.radius);
  }
  return {minClearance:min,maxPin,maxSeamGap,pokes:d.physics.pokes,finite:d.physics.nodes.every(n=>Number.isFinite(n.p.length()))};
 });
 assert.ok(result.finite);assert.ok(result.maxPin<1e-6);assert.ok(result.minClearance>.006);
 assert.ok(result.maxSeamGap<.0001,'fabric must stay attached to waistband');
 assert.deepEqual(errors,[]);
 assert.equal(await page.evaluate(()=>demo.scene.children.some(o=>o.geometry?.type==='CylinderGeometry')),false,'platform removed');
 console.log('Loaded models / real raycast / spring bones / skin collision:',result);
 if(process.env.DEMO_SCREENSHOT)await page.screenshot({path:process.env.DEMO_SCREENSHOT});
 // Missing files independently fall back to a fully interactive skinned skirt.
 const fallback=await browser.newPage();
 await fallback.route('**/models/*.glb',route=>route.fulfill({status:404,body:'Not found'}));
 await fallback.goto('http://127.0.0.1:5173');await fallback.waitForFunction(()=>window.demo?.ready,{timeout:30000});
 assert.equal(await fallback.evaluate(()=>demo.physics.nodes.length),80);
 console.log('Missing-model fallback passed');
 await page.setViewportSize({width:390,height:844});await page.waitForTimeout(300);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 console.log('Mobile layout passed');
}finally{await browser.close();}
