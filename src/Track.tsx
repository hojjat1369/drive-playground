import { useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { RigidBody, CuboidCollider } from '@react-three/rapier'

// track shape: edit these points to change the layout (x, z)
const POINTS: [number, number][] = [
    [0, 40], [40, 40], [70, 20], [70, -20], [45, -50], [10, -40],
    [-10, -60], [-50, -60], [-70, -30], [-55, 0], [-70, 30], [-40, 50],
]
const ROAD_WIDTH = 10
const SAMPLES = 400      // how finely the curve is cut into pieces
const BARRIER_STEP = 4   // one barrier block every N pieces
const UP = new THREE.Vector3(0, 1, 0)

const curve = new THREE.CatmullRomCurve3(
    POINTS.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'centripetal')
const pts = curve.getSpacedPoints(SAMPLES)                         // SAMPLES + 1 points, last = first
const tangents = pts.map((_, i) => curve.getTangentAt(i / SAMPLES)) // direction of the road at each point

// direction of the road at the start line
const t0 = tangents[0]
const START_YAW = Math.atan2(-t0.x, -t0.z)

// where the car starts: a few meters before the line, facing along the road
const SPAWN = SAMPLES - 8
const ts = tangents[SPAWN]
export const TRACK_START = {
    position: [pts[SPAWN].x, 1, pts[SPAWN].z] as [number, number, number],
    yaw: Math.atan2(-ts.x, -ts.z),
}

// checkpoints: evenly spaced along the track, index 0 = start/finish line
const CP_COUNT = 8
export const CHECKPOINTS = Array.from({ length: CP_COUNT }, (_, k) => pts[(k * SAMPLES) / CP_COUNT])
export const CP_RADIUS = ROAD_WIDTH / 2 + 1

function Road() {
    const geometry = useMemo(() => {
        const pos: number[] = []
        const idx: number[] = []
        const side = new THREE.Vector3()
        pts.forEach((p, i) => {
            // a vector pointing sideways from the road center, half a road wide
            side.set(-tangents[i].z, 0, tangents[i].x).multiplyScalar(ROAD_WIDTH / 2)
            pos.push(p.x - side.x, 0.02, p.z - side.z, p.x + side.x, 0.02, p.z + side.z)
            if (i < pts.length - 1) {
                const a = i * 2
                idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2) // two triangles per piece
            }
        })
        const g = new THREE.BufferGeometry()
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
        g.setIndex(idx)
        g.computeVertexNormals()
        return g
    }, [])

    return (
        <mesh geometry={geometry} receiveShadow>
            <meshStandardMaterial color="#3a3a3f" roughness={0.9} />
        </mesh>
    )
}

function Barriers() {
    const data = useMemo(() => {
        const list: { pos: THREE.Vector3; angle: number; len: number; red: boolean }[] = []
        const off = ROAD_WIDTH / 2 + 0.6 // distance from road center to barrier
        // the point at sample i, pushed sideways by s * off (s = -1 left, +1 right)
        const edge = (i: number, s: number) => {
            const t = tangents[i % SAMPLES]
            return pts[i % SAMPLES].clone().add(new THREE.Vector3(-t.z, 0, t.x).multiplyScalar(s * off))
        }
        for (let i = 0; i < SAMPLES; i += BARRIER_STEP) {
            for (const s of [-1, 1]) {
                const a = edge(i, s)                   // start of this block on its own side
                const b = edge(i + BARRIER_STEP, s)    // end of this block on its own side
                const dir = b.clone().sub(a)
                list.push({
                    pos: a.clone().add(b).multiplyScalar(0.5).setY(0.4), // middle of the two ends
                    angle: Math.atan2(dir.x, dir.z),
                    len: dir.length(),
                    red: (i / BARRIER_STEP) % 2 === 0,
                })
            }
        }
        return { list }
    }, [])

    const ref = useRef<THREE.InstancedMesh>(null!)

    useLayoutEffect(() => {
        const m = new THREE.Matrix4()
        const q = new THREE.Quaternion()
        const scale = new THREE.Vector3()
        const color = new THREE.Color()
        data.list.forEach((b, i) => {
            q.setFromAxisAngle(UP, b.angle)
            m.compose(b.pos, q, scale.set(1, 1, b.len))
            ref.current.setMatrixAt(i, m)
            ref.current.setColorAt(i, color.set(b.red ? '#d22' : '#eee'))
        })
        ref.current.instanceMatrix.needsUpdate = true
        if (ref.current.instanceColor) ref.current.instanceColor.needsUpdate = true
    }, [data])

    return (
        <RigidBody type="fixed" colliders={false}>
            {data.list.map((b, i) => (
                <CuboidCollider key={i} args={[0.25, 0.4, b.len / 2]}
                                position={b.pos.toArray()} rotation={[0, b.angle, 0]} />
            ))}
            <instancedMesh ref={ref} args={[undefined, undefined, data.list.length]}
                           castShadow receiveShadow frustumCulled={false}>
                <boxGeometry args={[0.5, 0.8, 1]} />
                <meshStandardMaterial />
            </instancedMesh>
        </RigidBody>
    )
}

function StartLine() {
    const texture = useMemo(() => {
        const c = document.createElement('canvas')
        c.width = 64
        c.height = 16
        const g = c.getContext('2d')!
        for (let x = 0; x < 8; x++) {
            for (let y = 0; y < 2; y++) {
                g.fillStyle = (x + y) % 2 ? '#111' : '#fff'
                g.fillRect(x * 8, y * 8, 8, 8)
            }
        }
        const t = new THREE.CanvasTexture(c)
        t.magFilter = THREE.NearestFilter // keep the squares sharp
        return t
    }, [])

    return (
        <mesh position={[pts[0].x, 0.03, pts[0].z]} rotation={[-Math.PI / 2, 0, START_YAW]}>
            <planeGeometry args={[ROAD_WIDTH, 2]} />
            <meshStandardMaterial map={texture} />
        </mesh>
    )
}

export function Track() {
    return (
        <>
            <Road />
            <Barriers />
            <StartLine />
        </>
    )
}