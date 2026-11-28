import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js'
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js'
import { Pane, inner } from '../../src/kit.js'

const stop = e => e.stopPropagation()
const LOAD = {
  glb: url => new GLTFLoader().loadAsync(url).then(g => g.scene),
  gltf: url => new GLTFLoader().loadAsync(url).then(g => g.scene),
  stl: (url, color) => new STLLoader().loadAsync(url).then(g => new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, metalness: 0.2, roughness: 0.6 }))),
  obj: url => new OBJLoader().loadAsync(url),
}

function View({ card }) {
  const host = useRef(null)
  const [state, setState] = useState('loading')
  useEffect(() => {
    const el = host.current, token = name => getComputedStyle(el).getPropertyValue(name).trim()
    const ext = card.file.split('.').pop().toLowerCase()
    const renderer = new THREE.WebGLRenderer({ antialias: true })
    renderer.setPixelRatio(devicePixelRatio)
    renderer.setSize(inner.w, inner.h)
    el.appendChild(renderer.domElement)
    const scene = new THREE.Scene()
    scene.background = new THREE.Color(token('--paper'))
    scene.add(new THREE.HemisphereLight(token('--white'), token('--ink-soft'), 2))
    const sun = new THREE.DirectionalLight(token('--white'), 2)
    scene.add(sun)
    const camera = new THREE.PerspectiveCamera(40, inner.w / inner.h, 0.01, 1000)
    const controls = new OrbitControls(camera, renderer.domElement)
    const draw = () => { sun.position.copy(camera.position); renderer.render(scene, camera) }
    controls.addEventListener('change', draw)
    el.addEventListener('wheel', stop)
    let gone = false
    LOAD[ext](`/api/model/${encodeURIComponent(card.id)}?v=${card.updatedAt}`, token('--dim')).then(model => {
      if (gone) return
      const box = new THREE.Box3().setFromObject(model), size = box.getSize(new THREE.Vector3()).length() || 1, mid = box.getCenter(new THREE.Vector3())
      scene.add(model)
      camera.near = size / 100; camera.far = size * 100; camera.updateProjectionMatrix()
      camera.position.copy(mid).add(new THREE.Vector3(0.6, 0.45, 0.8).multiplyScalar(size * 1.5))
      controls.target.copy(mid); controls.update()
      draw(); setState('ready')
    }, () => !gone && setState('failed'))
    return () => { gone = true; el.removeEventListener('wheel', stop); controls.dispose(); scene.traverse(o => { o.geometry?.dispose(); [o.material].flat().forEach(m => { m?.map?.dispose(); m?.dispose() }) }); renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove() }
  }, [card.id, card.file, card.updatedAt])
  return (
    <Pane frameKey={`${card.id}:body`} box={inner}>
      <div className="model" ref={host} data-wheel onPointerDown={stop} />
      {state === 'loading' && <div className="pane-loading"><div className="spinner" /></div>}
      {state === 'failed' && <div className="pane-empty">This model does not open here.</div>}
    </Pane>
  )
}

export default {
  kind: 'model',
  does: 'Turn a 3D model',
  icon: <><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" /><path d="m3.3 7 8.7 5 8.7-5" /><path d="M12 22V12" /></>,
  color: { bg: 'var(--ok-bg)', fg: 'var(--ok)' },
  View,
}
