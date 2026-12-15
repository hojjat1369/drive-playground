import {Canvas, useFrame} from '@react-three/fiber'
import {KeyboardControls, useKeyboardControls, Grid, useGLTF, Environment} from '@react-three/drei'
import {Suspense, useEffect, useRef, type RefObject} from 'react'
import {Physics, RigidBody, CuboidCollider, type RapierRigidBody} from '@react-three/rapier'
import * as THREE from 'three'
import {Perf} from 'r3f-perf'
import {Track, TRACK_START, CHECKPOINTS, CP_RADIUS} from './Track'
import {race} from './race'

const keys = [
    {name: 'forward', keys: ['KeyW', 'ArrowUp']},
    {name: 'back', keys: ['KeyS', 'ArrowDown']},
    {name: 'left', keys: ['KeyA', 'ArrowLeft']},
    {name: 'right', keys: ['KeyD', 'ArrowRight']},
]

const offset = new THREE.Vector3(0, 4, 8)      // camera position behind the car
const tmpDir = new THREE.Vector3()
const tmpCam = new THREE.Vector3()

const tmpQuat = new THREE.Quaternion()
const tmpPos = new THREE.Vector3()
const UP = new THREE.Vector3(0, 1, 0)
const MAX_FWD = 14, MAX_REV = 5, ACCEL = 10, BRAKE = 20, DRAG = 4, STEER = 1.8
const WHEEL_NAMES = ['wheel-front-left', 'wheel-front-right', 'wheel-back-left', 'wheel-back-right'] // first two = front

// performance experiments: switch one off at a time and measure
const SHADOWS = true
const ENV = true
const GRID = false

function CarModel({steerRefs, spinRefs}: {
    steerRefs: RefObject<THREE.Object3D[]>
    spinRefs: RefObject<THREE.Object3D[]>
}) {
    const {scene, nodes} = useGLTF('/models/race.glb')

    useEffect(() => {
        scene.traverse((o) => {
            if ((o as THREE.Mesh).isMesh) {
                o.castShadow = true
                o.receiveShadow = true
            }
        })
        WHEEL_NAMES.forEach((name, i) => {
            const w = nodes[name]
            if (!w) return
            w.rotation.order = 'YXZ'          // steer (Y) first, then roll (X)
            w.userData.baseY = w.rotation.y   // remember the model's own wheel angle
            spinRefs.current[i] = w
            if (i < 2) steerRefs.current[i] = w
        })
    }, [scene, nodes, steerRefs, spinRefs])

    return <primitive object={scene} rotation-y={Math.PI} position={[0, -0.4, 0]}/>
}

function Car({lightRef}: { lightRef: RefObject<THREE.DirectionalLight> }) {
    const body = useRef<RapierRigidBody>(null!)
    const yaw = useRef(TRACK_START.yaw)
    const speed = useRef(0)
    const steerRefs = useRef<THREE.Object3D[]>([])
    const spinRefs = useRef<THREE.Object3D[]>([])
    const [, get] = useKeyboardControls()

    useFrame((state, dt) => {
        const b = body.current
        if (!b) return

        // safety net: respawn if the car fell through the world
        if (b.translation().y < -5) {
            const [sx, sy, sz] = TRACK_START.position
            b.setTranslation({x: sx, y: sy, z: sz}, true)
            b.setLinvel({x: 0, y: 0, z: 0}, true)
            yaw.current = TRACK_START.yaw
            speed.current = 0
            race.nextCp = 0
            race.lapStart = 0
        }

        const {forward, back, left, right} = get()
        let s = speed.current

        // crash: if physics slowed us down, accept the lower speed
        const v = b.linvel()
        const actual = v.x * tmpDir.x + v.z * tmpDir.z
        if (Math.abs(actual) < Math.abs(s) - 0.5) s = actual

        // throttle, brake, coast
        if (forward) s += (s < 0 ? BRAKE : ACCEL) * dt
        else if (back) s -= (s > 0 ? BRAKE : ACCEL) * dt
        else s -= Math.sign(s) * Math.min(Math.abs(s), DRAG * dt)
        s = THREE.MathUtils.clamp(s, -MAX_REV, MAX_FWD)
        speed.current = s

        // steering: only when moving, reversed when backing up
        const turn = (left ? 1 : 0) - (right ? 1 : 0)
        const grip = THREE.MathUtils.clamp(Math.abs(s) / 4, 0, 1)
        yaw.current += turn * STEER * grip * Math.sign(s) * dt
        tmpQuat.setFromAxisAngle(UP, yaw.current)
        b.setRotation(tmpQuat, true)

        tmpDir.set(0, 0, -1).applyQuaternion(tmpQuat)
        b.setLinvel({x: tmpDir.x * s, y: v.y, z: tmpDir.z * s}, true)

        // wheels: front ones steer, all roll (on top of each wheel's own base angle)
        steerRefs.current.forEach((w) => (w.rotation.y = w.userData.baseY + turn * 0.4))
        spinRefs.current.forEach((w) => (w.rotation.x -= Math.cos(w.userData.baseY) * (s * dt) / 0.3))

        const p = b.translation()
        tmpPos.set(p.x, p.y, p.z)

        // lap timing: checkpoints must be passed in order
        race.speed = s
        const cp = CHECKPOINTS[race.nextCp]
        if (Math.hypot(tmpPos.x - cp.x, tmpPos.z - cp.z) < CP_RADIUS) {
            if (race.nextCp === 0) {
                // crossing the start/finish line
                const now = performance.now()
                if (race.lapStart > 0) {
                    race.lastLap = now - race.lapStart
                    if (!race.bestLap || race.lastLap < race.bestLap) race.bestLap = race.lastLap
                    race.laps++
                }
                race.lapStart = now
            }
            race.nextCp = (race.nextCp + 1) % CHECKPOINTS.length
        }

        // follow camera, wider view at speed
        tmpCam.copy(offset).applyQuaternion(tmpQuat).add(tmpPos)
        state.camera.position.lerp(tmpCam, 1 - Math.pow(0.001, dt))
        state.camera.lookAt(tmpPos)
        const cam = state.camera as THREE.PerspectiveCamera
        cam.fov = THREE.MathUtils.lerp(cam.fov, 50 + Math.abs(s) * 1.2, 0.1)
        cam.updateProjectionMatrix()

        // sun follows car
        const light = lightRef.current
        light.position.set(tmpPos.x + 5, 10, tmpPos.z + 5)
        light.target.position.copy(tmpPos)
        light.target.updateMatrixWorld()
    })

    return (
        <RigidBody ref={body} position={TRACK_START.position} ccd enabledRotations={[false, false, false]} friction={0}
                   colliders={false}>
            <CuboidCollider args={[0.6, 0.3, 1]} position={[0, -0.1, 0]}/>
            <CarModel steerRefs={steerRefs} spinRefs={spinRefs}/>
        </RigidBody>
    )
}

const walls: [number, number, number, number, number, number][] = [
    // x, y, z, width, height, depth
    [0, 1, -100, 200, 2, 1], [0, 1, 100, 200, 2, 1],
    [-100, 1, 0, 1, 2, 200], [100, 1, 0, 1, 2, 200],
]

function Walls() {
    return (
        <>
            {walls.map(([x, y, z, w, h, d], i) => (
                <RigidBody key={i} type="fixed" position={[x, y, z]}>
                    <mesh castShadow receiveShadow>
                        <boxGeometry args={[w, h, d]}/>
                        <meshStandardMaterial color="#c96"/>
                    </mesh>
                </RigidBody>
            ))}
        </>
    )
}

function Hud() {
    const speedEl = useRef<HTMLDivElement>(null!)
    const lapEl = useRef<HTMLDivElement>(null!)
    const lastEl = useRef<HTMLDivElement>(null!)
    const bestEl = useRef<HTMLDivElement>(null!)
    const infoEl = useRef<HTMLDivElement>(null!)

    useEffect(() => {
        const fmt = (ms: number) => (ms ? (ms / 1000).toFixed(2) + ' s' : '--')
        let id = 0
        const tick = () => {
            speedEl.current.textContent = `${Math.round(Math.abs(race.speed) * 3.6)} km/h`
            lapEl.current.textContent = `Lap: ${race.lapStart ? fmt(performance.now() - race.lapStart) : 'cross the line'}`
            lastEl.current.textContent = `Last: ${fmt(race.lastLap)}`
            bestEl.current.textContent = `Best: ${fmt(race.bestLap)}`
            infoEl.current.textContent = `Laps: ${race.laps}  ·  Checkpoint ${race.nextCp}/${CHECKPOINTS.length}`
            id = requestAnimationFrame(tick)
        }
        tick()
        return () => cancelAnimationFrame(id)
    }, [])

    return (
        <div style={{
            position: 'fixed', top: 12, right: 12, padding: '10px 14px', borderRadius: 10,
            background: 'rgba(0,0,0,0.55)', color: '#fff', fontFamily: 'monospace', fontSize: 16,
            lineHeight: 1.5, pointerEvents: 'none', minWidth: 180,
        }}>
            <div ref={speedEl} style={{fontSize: 26, fontWeight: 'bold'}}/>
            <div ref={lapEl}/>
            <div ref={lastEl}/>
            <div ref={bestEl}/>
            <div ref={infoEl} style={{opacity: 0.7, fontSize: 13}}/>
        </div>
    )
}

export default function App() {
    const lightRef = useRef<THREE.DirectionalLight>(null!)
    return (
        <KeyboardControls map={keys}>
            <Canvas shadows={SHADOWS ? 'percentage' : false} camera={{position: [0, 8, 10], fov: 50}}
                    style={{height: '100vh'}}>
                {import.meta.env.DEV && <Perf position="top-left"/>}
                <color attach="background" args={['#9fd3ff']}/>
                {GRID && <Grid args={[200, 200]} cellColor="#4a8" sectionColor="#2a6" fadeDistance={60}
                               position={[0, 0.01, 0]}/>}
                <ambientLight intensity={0.2}/>
                {ENV && <Environment preset="sunset"/>}
                <directionalLight
                    ref={lightRef}
                    castShadow
                    intensity={1.5}
                    shadow-mapSize={[2048, 2048]}
                    shadow-camera-left={-15}
                    shadow-camera-right={15}
                    shadow-camera-top={15}
                    shadow-camera-bottom={-15}
                />

                <Suspense fallback={null}>
                    <Physics timeStep="vary">
                        <RigidBody type="fixed" colliders={false}>
                            <CuboidCollider args={[100, 1, 100]} position={[0, -1, 0]}/>
                            <mesh rotation-x={-Math.PI / 2} receiveShadow>
                                <planeGeometry args={[200, 200]}/>
                                <meshStandardMaterial color="#4f7f3a"/>
                            </mesh>
                        </RigidBody>
                        <Walls/>
                        <Track/>
                        <Car lightRef={lightRef}/>
                    </Physics>
                </Suspense>
            </Canvas>
            <Hud/>
        </KeyboardControls>
    )
}