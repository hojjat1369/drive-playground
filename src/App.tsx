import { Canvas, useFrame } from '@react-three/fiber'
import { KeyboardControls, useKeyboardControls, Grid } from '@react-three/drei'
import { useRef, type RefObject } from 'react'
import * as THREE from 'three'

const keys = [
    { name: 'forward', keys: ['KeyW', 'ArrowUp'] },
    { name: 'back', keys: ['KeyS', 'ArrowDown'] },
    { name: 'left', keys: ['KeyA', 'ArrowLeft'] },
    { name: 'right', keys: ['KeyD', 'ArrowRight'] },
]

const offset = new THREE.Vector3(0, 4, 8)      // camera position behind the car
const tmpDir = new THREE.Vector3()
const tmpCam = new THREE.Vector3()

function Car({ lightRef }: { lightRef: RefObject<THREE.DirectionalLight> }) {
    const ref = useRef<THREE.Mesh>(null!)
    const [, get] = useKeyboardControls()

    useFrame((state, dt) => {
        const car = ref.current
        const { forward, back, left, right } = get()

        if (left) car.rotation.y += 2 * dt
        if (right) car.rotation.y -= 2 * dt
        tmpDir.set(0, 0, -1).applyQuaternion(car.quaternion)
        if (forward) car.position.addScaledVector(tmpDir, 6 * dt)
        if (back) car.position.addScaledVector(tmpDir, -6 * dt)

        // follow camera
        tmpCam.copy(offset).applyQuaternion(car.quaternion).add(car.position)
        state.camera.position.lerp(tmpCam, 1 - Math.pow(0.001, dt))
        state.camera.lookAt(car.position)

        // keep the car on the floor (temporary invisible walls)
        car.position.x = THREE.MathUtils.clamp(car.position.x, -95, 95)
        car.position.z = THREE.MathUtils.clamp(car.position.z, -95, 95)

        // move the sun with the car so its shadow box follows
        const light = lightRef.current
        light.position.set(car.position.x + 5, 10, car.position.z + 5)
        light.target.position.copy(car.position)
        light.target.updateMatrixWorld()
    })

    return (
        <mesh ref={ref} position={[0, 0.5, 0]} castShadow>
            <boxGeometry args={[1, 0.6, 2]} />
            <meshStandardMaterial color="orange" />
        </mesh>
    )
}

export default function App() {
    const lightRef = useRef<THREE.DirectionalLight>(null!)
    return (
        <KeyboardControls map={keys}>
            <Canvas shadows camera={{ position: [0, 8, 10], fov: 50 }} style={{ height: '100vh' }}>
                <color attach="background" args={['#9fd3ff']} />
                <Grid args={[200, 200]} cellColor="#4a8" sectionColor="#2a6" fadeDistance={60} position={[0, 0.01, 0]} />
                <ambientLight intensity={0.4} />
                <mesh rotation-x={-Math.PI / 2} receiveShadow>
                    <planeGeometry args={[200, 200]} />
                    <meshStandardMaterial color="#6a9" />
                </mesh>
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
                <Car lightRef={lightRef} />
            </Canvas>
        </KeyboardControls>
    )
}