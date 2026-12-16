# AQUABOT — Autonomous Surface Cleaning Robot (3D Digital Twin)

Interactive browser-based 3D simulation and digital twin of a solar-powered autonomous catamaran surface-cleaning robot operating on a freshwater lake.

Built with **React**, **Vite**, **Three.js**, **React Three Fiber**, and **Drei** — 100% client-side in the browser with no backend, external AI API, or ROS installation required.

---

## Features

- **3D Freshwater Lake Environment:** Real-time planar water reflections, multi-directional wave normals, irregular PBR shoreline (`leafy_grass` & `brown_mud_02`), CC0 branching trees, shrubs, boulders, marine buoys, weathered wood floating dock, and realistic floating debris (bottles, cans, plastic bags, packaging).
- **Autonomous Catamaran Robot:** Sculpted twin hulls, 24-cell photovoltaic solar array, sloped front conveyor with animated slats & articulated gripper paddles, translucent waste storage hopper with live fill level, rotating 360° LiDAR turret, stereo CV camera, GNSS mast, ultrasonic sensors, and dual rear ducted thrusters with velocity-dependent wake.
- **Simulated Sensors & Navigation:**
  - 72-ray 360° LiDAR scanner with live 2D radar and obstacle avoidance detours.
  - Simulated forward Computer Vision camera feed with bounding boxes, classification, confidence scores, and distance.
  - 4-channel Ultrasonic proximity array (`FL`, `FR`, `PORT`, `STBD`) and virtual GPS localization.
  - Boustrophedon (lawnmower) coverage path, Return-to-Base (on completion, full bin, or low battery), and live Tactical SLAM Map.
- **Mission Controls & Teleoperation:** `START MISSION`, `PAUSE`, `RESUME`, `STOP`, `RESET`, `0.5x`–`4x` simulation speed, `AUTONOMOUS` / `MANUAL (WASD + Space)` modes, 5 camera views (`Orbit`, `Follow`, `Top`, `Front`, `Side`), Fullscreen presentation mode, and Post-Mission Summary Report.

---

## System Requirements

- **Node.js:** v18.0.0 or higher (tested on Node v26.13.1 & npm 11.20.0)
- **Browser:** Modern WebGL2-capable desktop browser (Chrome, Edge, Firefox)
- **Recommended Hardware:** 1080p display, dedicated or modern integrated GPU (e.g., NVIDIA RTX 4050 / 6 GB VRAM, 16 GB RAM)
- **Network:** Only needed once for `npm install`. All 3D models, PBR textures, and HDRI assets are bundled locally under `public/assets/` so the app runs offline after installation.

---

## Quick Start

### 1. Install Dependencies
```bash
npm install
```

### 2. Run Development Server
```bash
npm run dev -- --open
```
Or open the workspace in **VS Code / Antigravity** and press:
`Ctrl + Shift + P` → **Tasks: Run Task** → **Run All**

The app will open automatically at `http://localhost:5173/`.

### 3. Production Build & Preview
```bash
npm run build
npm run preview
```

---

## Controls

- **Autonomous Mode:** Click **START MISSION** in the bottom bar. Adjust speed (`0.5x`, `1x`, `2x`, `4x`) or switch camera angles (`Orbit`, `Follow`, `Top`, `Front`, `Side`, `Reset`).
- **Manual Mode:** Click **AUTONOMOUS** to toggle **MANUAL (WASD)**:
  - `W` / `S` — Forward / Reverse
  - `A` / `D` — Turn Left / Turn Right
  - `Space` — Emergency Stop
  - **CONVEYOR** button — Toggle front collection conveyor

---

## Project Structure

```text
aquabot/
├── .vscode/tasks.json          # "Run All" VS Code task (npm run dev -- --open)
├── public/assets/              # Local CC0 Poly Haven HDRI, PBR textures & 3D models
│   └── ASSET_MANIFEST.md       # Complete asset attribution & licence manifest
├── src/
│   ├── components/             # 3D Scene, Lake, Robot, Waste, & UI Dashboard panels
│   ├── simulation/             # Deterministic simulation engine, sensors, & CV logic
│   └── styles/                 # Engineering workstation CSS
├── package.json                # Node.js dependencies and scripts
├── requirements.txt            # Environment & dependency summary
└── vite.config.js              # Vite configuration
```

---

## Asset Licences

All external 3D models, PBR textures, and HDRI lighting are **CC0 1.0 Universal** from [Poly Haven](https://polyhaven.com/en/license) and stored locally in `public/assets/`. See [public/assets/ASSET_MANIFEST.md](public/assets/ASSET_MANIFEST.md) for the full list of assets and creators.
