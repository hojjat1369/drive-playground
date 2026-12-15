# Drive Playground

A small 3D driving game built with React Three Fiber, Three.js and Rapier physics.

**Live demo:** https://drive-playground.vercel.app/

## Features
- Physics-based car with acceleration, braking and speed-dependent steering
- Closed race track generated from a spline, with instanced barriers (about 200 blocks in 1 draw call)
- Checkpoint-based lap timer and HUD
- Follow camera, moving shadow camera, HDR environment lighting

## Controls
- **W / ↑**: accelerate
- **S / ↓**: brake / reverse
- **A / ←** and **D / →**: steer

## Run locally
    npm install
    npm run dev

## Tech
React, TypeScript, Vite, @react-three/fiber, @react-three/drei, @react-three/rapier

## Credits
Car model: [Kenney Car Kit](https://kenney.nl/assets/car-kit) (CC0)