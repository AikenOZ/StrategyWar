import * as THREE from 'three';
import { makePortrait } from '../render/villagers.js';

// Один холст на открытые карточки. Перерисовка только при смене жителя или повороте.
export function createPortrait() {
  const scene = new THREE.Scene(), camera = new THREE.OrthographicCamera(-.63,.63,1.17,-.09,.01,10);
  camera.position.set(0,.28,3);
  camera.lookAt(0,0,0);
  const light = new THREE.DirectionalLight(0xffe8c5,2.15);
  light.position.set(3,5,4);
  scene.add(light,new THREE.HemisphereLight(0xfff8ef,0xd3e4ff,1.8));
  const renderer = new THREE.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true});
  renderer.setSize(240,240,false);
  const canvas=renderer.domElement;
  canvas.title='Потяни, чтобы повернуть модель';
  let model, key, drag;
  function draw() { renderer.render(scene,camera); }
  canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);drag=e.clientX;};
  canvas.onpointermove=e=>{
    if(drag==null)return;
    model.rotation.y+=(e.clientX-drag)*.025; drag=e.clientX; draw();
  };
  canvas.onlostpointercapture=()=>{drag=null;};
  function clear() {
    if (!model) return;
    scene.remove(model);
    model.traverse(m=>{m.material?.dispose();m.geometry?.dispose();});
  }
  return {
    show(node) {
      if(key!==node.dataset.portrait) {
        key=node.dataset.portrait;
        const [job,id]=key.split(':');
        clear(); model=makePortrait(job,+id); model.rotation.y=-.45; scene.add(model); draw();
      }
      if(canvas.parentNode!==node) node.append(canvas);
    },
    dispose(){clear(); renderer.dispose(); renderer.forceContextLoss();}
  };
}
