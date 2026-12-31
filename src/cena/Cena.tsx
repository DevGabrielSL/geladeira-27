import { Canvas, useFrame, useThree } from '@react-three/fiber'
import gsap from 'gsap'
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useLoja } from '../estado/loja'
import { paletaDe } from '../nucleo/catalogo'
import type { Produto } from '../nucleo/tipos'
import { menosMovimento, relatarQuadros, type Qualidade } from '../ui/preferencias'
import { fotoDe, visualDe } from './fotos'
import { gesto, ouvirGesto } from './gesto'
import { desenharOmbro, desenharRotulo, PERFIL, TOPO_PINTADO } from './rotulo'

const MM = 0.01
const ALTURA = 155.7 * MM
/** Quanto a tela sobe além da prateleira, para o jato de gás não ser cortado. */
export const SOBRA = 0.7

function torno(pontos: [number, number][], suave: number, segmentos: number): THREE.LatheGeometry {
  const v = pontos.map(([r, h]) => new THREE.Vector2(r * MM, h * MM))
  const curva = suave > 0 ? new THREE.SplineCurve(v).getPoints(suave).map((p) => new THREE.Vector2(Math.max(0, p.x), p.y)) : v
  return new THREE.LatheGeometry(curva, segmentos)
}

/** O rótulo é mapeado pela altura real, para a arte não esticar no pescoço. */
function corpo(segmentos: number): THREE.LatheGeometry {
  const g = torno(PERFIL.corpo, 0, segmentos)
  const pos = g.attributes['position'] as THREE.BufferAttribute
  const uv = g.attributes['uv'] as THREE.BufferAttribute
  const [ini, fim] = [PERFIL.corpo[0]![1] * MM, PERFIL.corpo.at(-1)![1] * MM]
  for (let i = 0; i < pos.count; i++) uv.setY(i, (pos.getY(i) - ini) / (fim - ini))
  return g
}

/** Só a parte pintada do ombro, um fio acima do metal. */
function ombroPintado(segmentos: number): THREE.LatheGeometry {
  const curva = new THREE.SplineCurve(PERFIL.ombro.map(([r, h]) => new THREE.Vector2(r * MM, h * MM))).getPoints(110)
  const fim = curva.findIndex((p) => p.y > TOPO_PINTADO * MM)
  const parte = curva.slice(0, fim).map((p) => new THREE.Vector2(p.x + 0.06 * MM, p.y))
  const g = new THREE.LatheGeometry(parte, segmentos)
  const pos = g.attributes['position'] as THREE.BufferAttribute
  const uv = g.attributes['uv'] as THREE.BufferAttribute
  const ini = PERFIL.ombro[0]![1] * MM
  for (let i = 0; i < pos.count; i++) uv.setY(i, (pos.getY(i) - ini) / (TOPO_PINTADO * MM - ini))
  return g
}

/** Interior da geladeira refletido na lata: painéis frios e vãos escuros. */
function ambiente(gl: THREE.WebGLRenderer, noite: boolean): THREE.Texture {
  const cena = new THREE.Scene()
  const painel = (cor: string, forca: number, l: number, a: number, pos: [number, number, number]) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(l, a), new THREE.MeshBasicMaterial({ color: new THREE.Color(cor).multiplyScalar(forca), side: THREE.DoubleSide }))
    m.position.set(...pos)
    m.lookAt(0, 0, 0)
    cena.add(m)
  }
  cena.background = new THREE.Color(noite ? '#0b2740' : '#7f9cab').multiplyScalar(noite ? 0.7 : 0.62)
  const f = noite ? 0.62 : 1
  painel('#f4fcff', 9 * f, 7, 2.2, [0, 6, 1.5]) // luz do teto
  painel('#e6f6ff', 4.6 * f, 1.5, 8, [-5.4, 1.5, 2.4]) // porta aberta à esquerda
  painel('#ffffff', 3 * f, 0.5, 8, [5.2, 1, 2.8]) // fresta à direita
  painel('#bfe3f2', 1.5 * f, 6, 4, [0, 1.5, -6]) // fundo de alumínio
  painel('#06222e', 1, 2.2, 9, [-3.2, 0, 5.4])
  painel('#06222e', 1, 2.6, 9, [3.4, 0, 5])
  painel(noite ? '#2c5a72' : '#a9c6d3', 0.8, 9, 9, [0, -5, 0]) // prateleira
  painel('#cfefff', noite ? 5 : 2, 0.7, 7, [4.6, 1, -3.4]) // contraluz que recorta a silhueta
  const pm = new THREE.PMREMGenerator(gl)
  const t = pm.fromScene(cena, 0.025, 0.1, 30).texture
  pm.dispose()
  cena.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      ;(o.geometry as THREE.BufferGeometry).dispose()
      ;(o.material as THREE.Material).dispose()
    }
  })
  return t
}

/** Mapa de normais da condensação, usado só no verniz: a tinta por baixo fica lisa. */
function gotas(l: number): THREE.DataTexture {
  const a = Math.round(l * 0.64)
  const alt = new Float32Array(l * a)
  let s = 7
  const rnd = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646
  for (let i = 0; i < l * 1.5; i++) {
    const r = (0.0016 + rnd() ** 5 * 0.0115) * l
    const [cx, cy] = [rnd() * l, rnd() * a]
    const ry = r * (1 + rnd() * 0.35)
    for (let y = Math.max(0, Math.floor(cy - ry)); y < Math.min(a, cy + ry); y++) {
      for (let x = Math.floor(cx - r); x < cx + r; x++) {
        const d = ((x - cx) / r) ** 2 + ((y - cy) / ry) ** 2
        if (d >= 1) continue
        const k = y * l + ((x + l) % l)
        alt[k] = Math.max(alt[k]!, Math.sqrt(1 - d) * r)
      }
    }
  }
  const px = new Uint8Array(l * a * 4)
  for (let y = 0; y < a; y++) {
    for (let x = 0; x < l; x++) {
      const k = y * l + x
      const dx = alt[y * l + ((x + 1) % l)]! - alt[y * l + ((x + l - 1) % l)]!
      const dy = alt[Math.min(a - 1, y + 1) * l + x]! - alt[Math.max(0, y - 1) * l + x]!
      const n = 1 / Math.hypot(dx * 0.6, dy * 0.6, 1)
      px[k * 4] = (-dx * 0.6 * n * 0.5 + 0.5) * 255
      px[k * 4 + 1] = (-dy * 0.6 * n * 0.5 + 0.5) * 255
      px[k * 4 + 2] = (n * 0.5 + 0.5) * 255
      px[k * 4 + 3] = 255
    }
  }
  const t = new THREE.DataTexture(px, l, a)
  t.wrapS = THREE.RepeatWrapping
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.magFilter = THREE.LinearFilter
  t.generateMipmaps = true
  t.needsUpdate = true
  return t
}

function formaAnel(): THREE.ExtrudeGeometry {
  const f = new THREE.Shape()
  // Nariz (+y) sobre a boca; argola (-y) onde o dedo puxa.
  f.moveTo(-5.2, 8)
  f.bezierCurveTo(-4.6, 10.6, 4.6, 10.6, 5.2, 8)
  f.bezierCurveTo(7.4, 3, 8.4, -3, 8.2, -8)
  f.bezierCurveTo(8, -15.6, 4.4, -17.4, 0, -17.4)
  f.bezierCurveTo(-4.4, -17.4, -8, -15.6, -8.2, -8)
  f.bezierCurveTo(-8.4, -3, -7.4, 3, -5.2, 8)
  const furo = new THREE.Path()
  furo.absellipse(0, -9.4, 5.1, 5, 0, Math.PI * 2, true)
  f.holes.push(furo)
  const g = new THREE.ExtrudeGeometry(f, { depth: 0.5, bevelEnabled: true, bevelThickness: 0.55, bevelSize: 0.6, bevelSegments: 4, curveSegments: 24 })
  g.scale(MM, MM, MM)
  g.rotateX(-Math.PI / 2)
  return g
}

const JATO_VS = /* glsl */ `
attribute vec4 sorte;
uniform float uT, uEscala;
varying float vA; varying float vN;
void main() {
  float nevoa = step(0.72, sorte.w);
  float nasce = sorte.x * 0.42;
  float t = clamp((uT - nasce) / (1.0 - 0.42), 0.0, 1.0);
  float vel = mix(1.75, 0.95, nevoa) * (0.55 + sorte.y * 0.75);
  float ang = sorte.z * 6.2831;
  float abre = mix(0.34, 0.26, nevoa) * sorte.y;
  vec3 p = position;
  float d = 1.0 - pow(1.0 - t, 2.4);
  p += vec3(cos(ang) * abre, 1.0, sin(ang) * abre) * vel * d;
  p.y -= (1.0 - nevoa) * 1.55 * t * t;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  vN = nevoa;
  vA = step(nasce, uT) * smoothstep(0.0, 0.05, t) * pow(1.0 - t, mix(0.7, 1.5, nevoa));
  gl_PointSize = uEscala * mix(0.014 + sorte.x * 0.026, 0.16 + t * 0.62, nevoa) / -mv.z;
}`
const JATO_FS = /* glsl */ `
uniform vec3 uCor;
varying float vA; varying float vN;
void main() {
  vec2 q = gl_PointCoord - 0.5;
  float r = length(q) * 2.0;
  float nevoa = pow(max(0.0, 1.0 - r), 1.6) * 0.3;
  float gota = smoothstep(1.0, 0.7, r) * (0.45 + 0.55 * smoothstep(0.55, 0.0, length(q - vec2(-0.12, -0.16)) * 2.0));
  float a = mix(gota, nevoa, vN) * vA;
  if (a < 0.004) discard;
  // Névoa branca e fria; a gota escurece na borda para aparecer na parede clara.
  vec3 agua = mix(vec3(0.16, 0.42, 0.5), mix(uCor, vec3(1.0), 0.6), smoothstep(0.95, 0.35, r));
  gl_FragColor = vec4(mix(agua, vec3(0.97, 0.995, 1.0), vN), a);
}`

const BOCA = new THREE.Vector3(0, 151.6 * MM, -12.4 * MM)
const GIRO_TAMPA = 0.62

function Lata({ produto, qualidade, noite, aoPronto }: { produto: Produto; qualidade: Qualidade; noite: boolean; aoPronto: () => void }) {
  const { gl, scene, camera, size, invalidate } = useThree()
  const alta = qualidade === 'alta'
  const baixa = qualidade === 'baixa'
  const seg = baixa ? 48 : 96

  const tudo = useRef<THREE.Group>(null)
  const giratorio = useRef<THREE.Group>(null)
  const anel = useRef<THREE.Group>(null)
  const painel = useRef<THREE.Group>(null)
  // Tudo que anima é função destes números. Por isso o desfazer roda ao contrário.
  const p = useRef({ x: 0, anel: 0, boca: 0, jato: 0, tomba: 0, salto: 0, troca: 0 }).current
  const quadros = useRef({ n: 0, soma: 0, ativo: false }).current

  // Material criado aqui, e não em JSX, para animar exatamente os uniformes que a GPU lê.
  const uniformes = useMemo(() => ({ uT: { value: 0 }, uEscala: { value: 1000 }, uCor: { value: new THREE.Color('#dff4ff') } }), [])
  const matJato = useMemo(() => new THREE.ShaderMaterial({ vertexShader: JATO_VS, fragmentShader: JATO_FS, uniforms: uniformes, transparent: true, depthWrite: false, toneMapped: false }), [uniformes])
  useEffect(() => () => matJato.dispose(), [matJato])

  useLayoutEffect(() => {
    const c = camera as THREE.PerspectiveCamera
    const alturaPalco = size.height / (1 + SOBRA)
    const elev = 0.47
    const dist = 4.34
    const centro = size.width < 700 ? 0.7 : 0.5 // no celular, o número divide a cena com a lata
    c.fov = 24
    c.position.set(0, ALTURA * 0.49 + Math.sin(elev) * dist, Math.cos(elev) * dist)
    c.lookAt(0, ALTURA * 0.49, 0)
    c.aspect = size.width / alturaPalco
    c.setViewOffset(size.width, alturaPalco, size.width * (0.5 - centro), -alturaPalco * SOBRA, size.width, size.height)
    c.updateProjectionMatrix()
    uniformes.uEscala.value = (alturaPalco * gl.getPixelRatio()) / (2 * Math.tan((12 * Math.PI) / 180))
    invalidate()
  }, [camera, size, gl, invalidate, uniformes])

  useEffect(() => {
    const t = ambiente(gl, noite)
    scene.environment = t
    scene.environmentIntensity = noite ? 1.12 : 1.08
    invalidate()
    return () => {
      scene.environment = null
      t.dispose()
    }
  }, [gl, scene, noite, invalidate])

  const geo = useMemo(
    () => ({
      corpo: corpo(seg),
      base: torno(PERFIL.base, baixa ? 16 : 40, seg),
      ombro: torno(PERFIL.ombro, baixa ? 34 : 110, seg),
      pintado: ombroPintado(seg),
      anel: formaAnel(),
      boca: new THREE.CircleGeometry(1, 40).scale(8.6 * MM, 10.4 * MM, 1).rotateX(-Math.PI / 2),
      vinco: new THREE.TorusGeometry(1, 0.035, 8, 56).scale(9.1 * MM, 10.9 * MM, 5 * MM).rotateX(-Math.PI / 2),
      prato: new THREE.CircleGeometry(20.4 * MM, 64).rotateX(-Math.PI / 2),
      rebaixo: new THREE.TorusGeometry(20.5 * MM, 0.5 * MM, 8, 72).rotateX(-Math.PI / 2),
      rebite: new THREE.SphereGeometry(2.6 * MM, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.55, 1),
      gota: new THREE.SphereGeometry(1, 12, 8),
    }),
    [seg, baixa],
  )
  useEffect(() => () => Object.values(geo).forEach((g) => g.dispose()), [geo])

  const visual = visualDe(produto)
  // Arte fotografada: a tinta fica fiel, sem o brilho furta-cor dos rótulos desenhados.
  const real = Boolean(fotoDe(produto))
  const rotulo = useMemo(() => {
    const t = new THREE.CanvasTexture(desenharRotulo(produto, baixa ? 1024 : 2048))
    t.colorSpace = THREE.SRGBColorSpace
    t.wrapS = THREE.RepeatWrapping
    t.anisotropy = baixa ? 2 : 8
    return t
  }, [visual, baixa]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => rotulo.dispose(), [rotulo])
  const ombro = useMemo(() => {
    const tela = desenharOmbro(produto, baixa ? 1024 : 2048)
    if (!tela) return null
    const t = new THREE.CanvasTexture(tela)
    t.colorSpace = THREE.SRGBColorSpace
    t.wrapS = THREE.RepeatWrapping
    t.anisotropy = baixa ? 2 : 8
    return t
  }, [visual, baixa]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => ombro?.dispose(), [ombro])

  const normais = useMemo(() => (baixa ? null : gotas(alta ? 1024 : 512)), [alta, baixa])
  useEffect(() => () => normais?.dispose(), [normais])

  const metal = useMemo(() => new THREE.MeshStandardMaterial({ color: '#e4ebef', metalness: 1, roughness: 0.2 }), [])
  const metalFosco = useMemo(() => new THREE.MeshStandardMaterial({ color: '#93a4ae', metalness: 1, roughness: 0.42 }), [])
  useEffect(() => () => (metal.dispose(), metalFosco.dispose()), [metal, metalFosco])

  const particulas = useMemo(() => {
    const n = baixa ? 120 : alta ? 420 : 260
    const g = new THREE.BufferGeometry()
    const pos = new Float32Array(n * 3)
    const sorte = new Float32Array(n * 4)
    for (let i = 0; i < n; i++) {
      pos.set([BOCA.x + (Math.random() - 0.5) * 0.07, BOCA.y, BOCA.z + (Math.random() - 0.5) * 0.09], i * 3)
      sorte.set([Math.random(), Math.random(), Math.random(), Math.random()], i * 4)
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('sorte', new THREE.BufferAttribute(sorte, 4))
    return g
  }, [alta, baixa])
  useEffect(() => () => particulas.dispose(), [particulas])
  const brilho = paletaDe(produto).cores[2]
  useEffect(() => void uniformes.uCor.value.set(brilho), [uniformes, brilho])

  // Gotas em relevo na metade de baixo, onde a água escorre e junta.
  const instancias = useRef<THREE.InstancedMesh>(null)
  const nGotas = baixa ? 0 : alta ? 190 : 90
  useLayoutEffect(() => {
    const m = instancias.current
    if (!m) return
    const o = new THREE.Object3D()
    let s = 11
    const rnd = () => ((s = (s * 48271) % 2147483647) - 1) / 2147483646
    for (let i = 0; i < nGotas; i++) {
      const a = rnd() * Math.PI * 2
      const h = (16 + rnd() ** 1.25 * 114) * MM
      const r = (0.32 + rnd() ** 4 * 1.25) * MM
      o.position.set(Math.sin(a) * 33 * MM, h, Math.cos(a) * 33 * MM)
      o.rotation.set(0, a, 0)
      o.scale.set(r, r * (1.05 + rnd() * 0.5), r * 0.5)
      o.updateMatrix()
      m.setMatrixAt(i, o.matrix)
    }
    m.instanceMatrix.needsUpdate = true
  }, [nGotas])

  const aplicar = () => {
    if (!tudo.current || !anel.current || !painel.current || !giratorio.current) return
    tudo.current.position.set(p.x, p.salto, 0)
    tudo.current.rotation.z = -p.tomba
    giratorio.current.rotation.y = gesto.giro + p.troca
    anel.current.rotation.x = -(gesto.puxada * 0.62 + p.anel * 1.32)
    painel.current.rotation.x = p.boca * 1.15
    painel.current.position.y = BOCA.y - p.boca * 0.05
    painel.current.visible = p.boca < 0.98
    uniformes.uT.value = p.jato
    invalidate()
  }
  const aplicarRef = useRef(aplicar)
  aplicarRef.current = aplicar

  useFrame((_, dt) => {
    if (quadros.ativo && dt < 0.5) {
      quadros.n++
      quadros.soma += dt * 1000
    }
  })

  useEffect(() => ouvirGesto(() => aplicarRef.current()), [])

  // Troca de sabor: a lata dá uma volta curta e o rótulo já é o novo.
  const primeira = useRef(true)
  useEffect(() => {
    if (primeira.current) {
      primeira.current = false
      aplicarRef.current()
      const id = requestAnimationFrame(() => requestAnimationFrame(aoPronto))
      return () => cancelAnimationFrame(id)
    }
    gesto.giro = 0
    if (menosMovimento()) return void aplicarRef.current()
    const t = gsap.fromTo(p, { troca: -2.4, salto: 0.05 }, { troca: 0, salto: 0, duration: 0.75, ease: 'power3.out', onUpdate: () => aplicarRef.current() })
    return () => void t.kill()
  }, [visual, p, aoPronto])

  useEffect(() => {
    const medir = (ativo: boolean) => {
      if (!ativo && quadros.ativo && quadros.n > 25) relatarQuadros(quadros.soma / quadros.n, qualidade)
      Object.assign(quadros, { n: 0, soma: 0, ativo })
    }
    const linha = gsap
      .timeline({ paused: true, onUpdate: () => aplicarRef.current(), onComplete: () => medir(false), onReverseComplete: () => medir(false) })
      .to(p, { anel: 1, duration: 0.13, ease: 'power4.in' }, 0)
      .to(p, { boca: 1, duration: 0.1, ease: 'power2.in' }, 0.07)
      .fromTo(p, { jato: 0 }, { jato: 1, duration: 1.05, ease: 'none' }, 0.1)
      .to(p, { salto: 0.045, duration: 0.07, ease: 'power2.out' }, 0.09)
      .to(p, { salto: 0, duration: 0.3, ease: 'bounce.out' }, 0.16)
      .to(p, { anel: 0.3, duration: 0.42, ease: 'back.out(2.6)' }, 0.2)
      .to(p, { x: 2.5, tomba: 0.16, duration: 0.5, ease: 'power2.in' }, 0.98)
      .set(p, { x: -2.5, anel: 0, boca: 0, tomba: -0.1 }, 1.49)
      .to(p, { x: 0, duration: 0.62, ease: 'power3.out' }, 1.5)
      .to(p, { tomba: 0, duration: 0.85, ease: 'elastic.out(1,0.55)' }, 1.62)

    const parar = useLoja.subscribe((s, antes) => {
      if (s.evento === antes.evento || !s.evento) return
      gesto.puxada = 0
      if (menosMovimento()) return void aplicarRef.current()
      medir(true)
      if (s.evento.tipo === 'desfez') linha.timeScale(1.5).reverse(linha.progress() > 0 ? undefined : 0)
      else if (s.evento.recipiente === 'lata') linha.timeScale(1).restart()
      else medir(false)
    })
    return () => {
      parar()
      linha.kill()
      Object.assign(p, { x: 0, anel: 0, boca: 0, jato: 0, tomba: 0, salto: 0, troca: 0 })
    }
  }, [p, quadros, qualidade])

  return (
    <group ref={tudo}>
      <directionalLight position={[-1.6, 2.6, 5]} intensity={noite ? 1.9 : 1.7} color="#f2fbff" />
      <group ref={giratorio}>
        <mesh geometry={geo.corpo} rotation-y={Math.PI}>
          {baixa ? (
            <meshStandardMaterial map={rotulo} metalness={real ? 0.1 : 0.45} roughness={0.3} />
          ) : (
            <meshPhysicalMaterial
              map={rotulo}
              metalness={real ? 0.06 : 0.28}
              roughness={0.36}
              clearcoat={0.85}
              clearcoatRoughness={0.06}
              clearcoatNormalMap={normais}
              clearcoatNormalScale={new THREE.Vector2(0.75, 0.75)}
              iridescence={produto.colecao === 'abissal' && !real ? 0.55 : 0}
              iridescenceIOR={1.6}
              iridescenceThicknessRange={[180, 420]}
            />
          )}
        </mesh>
        {ombro && (
          <mesh geometry={geo.pintado} rotation-y={Math.PI}>
            {baixa ? <meshStandardMaterial map={ombro} metalness={0.1} roughness={0.3} /> : <meshPhysicalMaterial map={ombro} metalness={0.06} roughness={0.36} clearcoat={0.85} clearcoatRoughness={0.08} />}
          </mesh>
        )}
        {nGotas > 0 && (
          <instancedMesh ref={instancias} args={[geo.gota, undefined, nGotas]} key={nGotas}>
            <meshStandardMaterial color="#e9f7ff" metalness={0.1} roughness={0.03} transparent opacity={0.34} envMapIntensity={1.9} depthWrite={false} />
          </instancedMesh>
        )}
      </group>
      <mesh geometry={geo.base} material={metal} />
      <mesh geometry={geo.ombro} material={metal} />
      <group rotation-y={GIRO_TAMPA}>
        <mesh geometry={geo.prato} material={metalFosco} position-y={151.12 * MM} />
        <mesh geometry={geo.rebaixo} material={metalFosco} position-y={151 * MM} />
        <mesh geometry={geo.boca} position={[BOCA.x, 151.25 * MM, BOCA.z]}>
          <meshBasicMaterial color="#04151c" />
        </mesh>
        <mesh geometry={geo.vinco} material={metal} position={[BOCA.x, 151.3 * MM, BOCA.z]} />
        <group ref={painel} position={BOCA}>
          <mesh geometry={geo.boca} material={metalFosco} />
        </group>
        <group ref={anel} position={[0, 152.6 * MM, 0]} scale={1.12}>
          <mesh geometry={geo.anel} material={metal} />
        </group>
        <mesh geometry={geo.rebite} material={metalFosco} position={[0, 153.7 * MM, 0]} />
        <points geometry={particulas} material={matJato} frustumCulled={false} renderOrder={5} />
      </group>
    </group>
  )
}

export default function Cena(props: { produto: Produto; qualidade: Qualidade; noite: boolean; aoPronto: () => void }) {
  const dpr = props.qualidade === 'alta' ? 2 : props.qualidade === 'media' ? 1.5 : 1
  return (
    <Canvas
      key={props.qualidade}
      aria-hidden
      frameloop="demand"
      dpr={[1, dpr]}
      camera={{ manual: true, near: 0.5, far: 20 } as never}
      gl={{ antialias: props.qualidade !== 'baixa', alpha: true, powerPreference: 'high-performance', toneMapping: THREE.NeutralToneMapping, toneMappingExposure: 1.02 }}
      style={{ pointerEvents: 'none' }}
    >
      <Lata {...props} />
    </Canvas>
  )
}
