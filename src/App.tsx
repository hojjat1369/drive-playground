import {Canvas, useFrame} from '@react-three/fiber'
import {KeyboardControls, useKeyboardControls, Grid} from '@react-three/drei'
import {Suspense, useRef, type RefObject} from 'react'
import {Physics, RigidBody, CuboidCollider, type RapierRigidBody} from '@react-three/rapier'
import * as THREE from 'three'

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
const WHEELS: [number, number][] = [[-0.55, -0.7], [0.55, -0.7], [-0.55, 0.7], [0.55, 0.7]] // first two = front

function Car({lightRef}: { lightRef: RefObject<THREE.DirectionalLight> }) {
    const body = useRef<RapierRigidBody>(null!)
    const yaw = useRef(0)
    const speed = useRef(0)
    const steerRefs = useRef<THREE.Group[]>([])
    const spinRefs = useRef<THREE.Group[]>([])
    const [, get] = useKeyboardControls()

    useFrame((state, dt) => {
        const b = body.current
        if (!b) return

        // safety net: respawn if the car fell through the world
        if (b.translation().y < -5) {
            b.setTranslation({x: 0, y: 1, z: 0}, true)
            b.setLinvel({x: 0, y: 0, z: 0}, true)
            speed.current = 0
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

        // wheels: front ones steer, all roll
        if (steerRefs.current.length === 4) {
            steerRefs.current[0].rotation.y = steerRefs.current[1].rotation.y = turn * 0.4
            spinRefs.current.forEach((w) => (w.rotation.x -= (s * dt) / 0.25))
        }

        const p = b.translation()
        tmpPos.set(p.x, p.y, p.z)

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
        <RigidBody ref={body} position={[0, 1, 0]} ccd enabledRotations={[false, false, false]} friction={0}
                   colliders={false}>
            <CuboidCollider args={[0.5, 0.4, 1]}/>
            <mesh castShadow position={[0, 0.1, 0]}>
                <boxGeometry args={[1, 0.4, 2]}/>
                <meshStandardMaterial color="orange"/>
            </mesh>
            <mesh castShadow position={[0, 0.45, 0.15]}>
                <boxGeometry args={[0.8, 0.3, 0.9]}/>
                <meshStandardMaterial color="#333"/>
            </mesh>
            {WHEELS.map(([x, z], i) => (
                <group key={i} position={[x, -0.15, z]} ref={(el) => {
                    if (el) steerRefs.current[i] = el
                }}>
                    <group ref={(el) => {
                        if (el) spinRefs.current[i] = el
                    }}>
                        <mesh rotation-z={Math.PI / 2} castShadow>
                            <cylinderGeometry args={[0.25, 0.25, 0.2, 16]}/>
                            <meshStandardMaterial color="#111"/>
                        </mesh>
                        {/* spokes so the rolling is visible */}
                        <mesh>
                            <boxGeometry args={[0.21, 0.4, 0.06]}/>
                            <meshStandardMaterial color="#eee"/>
                        </mesh>
                        <mesh>
                            <boxGeometry args={[0.21, 0.06, 0.4]}/>
                            <meshStandardMaterial color="#eee"/>
                        </mesh>
                    </group>
                </group>
            ))}
        </RigidBody>
    )
}

const walls: [number, number, number, number, number, number][] = [
    // x, y, z, width, height, depth
    [0, 1, -100, 200, 2, 1], [0, 1, 100, 200, 2, 1],
    [-100, 1, 0, 1, 2, 200], [100, 1, 0, 1, 2, 200],
    [0, 1, -15, 8, 2, 1], [10, 1, -8, 1, 2, 8], [-8, 1, 5, 4, 2, 4],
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

export default function App() {
    const lightRef = useRef<THREE.DirectionalLight>(null!)
    return (
        <KeyboardControls map={keys}>
            <Canvas shadows camera={{position: [0, 8, 10], fov: 50}} style={{height: '100vh'}}>
                <color attach="background" args={['#9fd3ff']}/>
                <Grid args={[200, 200]} cellColor="#4a8" sectionColor="#2a6" fadeDistance={60} position={[0, 0.01, 0]}/>
                <ambientLight intensity={0.4}/>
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
                    <Physics debug timeStep="vary">
                        <RigidBody type="fixed" colliders={false}>
                            <CuboidCollider args={[100, 1, 100]} position={[0, -1, 0]}/>
                            <mesh rotation-x={-Math.PI / 2} receiveShadow>
                                <planeGeometry args={[200, 200]}/>
                                <meshStandardMaterial color="#6a9"/>
                            </mesh>
                        </RigidBody>
                        <Walls/>
                        <Car lightRef={lightRef}/>
                    </Physics>
                </Suspense>
            </Canvas>
        </KeyboardControls>
    )
}