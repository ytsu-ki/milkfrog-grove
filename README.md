# Echoes of the Grove

Echoes of the Grove is a browser top-down pixel action RPG written in TypeScript with zero runtime dependencies. It started as a web port of [clear-code-projects/Zelda](https://github.com/clear-code-projects/Zelda) and grew into a complete HTML5 Canvas 2D game with 8-direction sword and bow combat, four spells, a three-phase final boss, flow-field navigation, and mobile touch controls.

![Live boss combat preview](docs/media/gameplay.gif)

## Screenshots

| Title screen | Overworld combat |
| :---: | :---: |
| ![Title screen](docs/media/title.png) | ![Overworld combat](docs/media/combat.png) |

| Final boss encounter | Sanctuary of Power |
| :---: | :---: |
| ![Final boss encounter](docs/media/boss-fight.png) | ![Sanctuary of Power](docs/media/sanctuary.png) |

| Mobile touch controls |
| :---: |
| ![Mobile touch controls](docs/media/mobile.png) |

## What is in the game

- Fixed 60 Hz simulation. The game loop runs on a `1000 / 60` ms fixed timestep with frame delta clamped to `100` ms, so movement and cooldowns match across 60 Hz, 120 Hz, and 144 Hz displays.
- Crisp Canvas 2D renderer. The viewport renders at `1280 x 720` logical pixels with `imageSmoothingEnabled = false`, y-sorted sprites, canopy transparency when the player walks behind trees, and radial lighting around torches, shrines, and projectiles.
- Sword and bow combat loop. The sword executes a 3-hit directional arc combo, a hold-to-charge spin slash, projectile parries, and dash cancels out of recovery frames. The bow holds `6` arrows, refills `1` arrow every `3.2` seconds or `2` arrows per sword hit, and fires a piercing power shot when released inside the timed flash window.
- Four elemental spells. Players swap between Flame, Heal, Frost, and Thunder and spend regenerating mana to burn, freeze, stun, or recover health.
- Overworld progression. The `50 x 57` tile map (`3648 x 3200` pixels) holds `35` enemies, `137` cuttable grass tiles, `6` treasure chests, `3` relic shrines, healing fountains, an Ancient Grove Guardian mini-boss, and a three-phase final boss called The Great Milk Frog.
- Boss pathfinding and destructible trees. Boss movement combines a 4x4 sub-cell Minkowski collision grid, an 8-neighbor Dijkstra flow field, and 16-direction context steering. The boss smashes `62` destructible trees out of its path while routing around `29` indestructible stone props.
- Upgrade sanctuary and New Game+. Players spend earned experience points across `5` stats (`health`, `energy`, `attack`, `magic`, `speed`) in the Sanctuary of Power menu and can carry their build into New Game+ after clearing the final boss.
- Mobile adaptation and single-request asset packing. Coarse-pointer devices activate a multi-touch layout with a floating 8-direction joystick, thumb-arc combat buttons, direct canvas taps for menus, and a vertical split deck that leaves the canvas unobstructed. Production builds combine the sprites, maps, manifest, and arcade font in `dist/assets/game-pack.bin`. Audio and the CJK font load separately.

## Controls

### Keyboard

| Action | Keys |
| :--- | :--- |
| Move and aim in 8 directions | `W`, `A`, `S`, `D` or `Arrow` keys |
| Sword combo, spin charge, or bow draw and release | `Space` or `J` |
| Dash and perfect dodge | `L`, `C`, or `Right Shift` |
| Cast active spell | `K`, `Left Shift`, or `Left Control` |
| Switch weapon between sword and bow | `Q` |
| Cycle spell | `E` |
| Open chest or activate shrine | `F` |
| Open Sanctuary of Power upgrade menu | `M` |
| Toggle minimap | `Tab` |
| Open Field Journal | `H` |
| Toggle audio mute | `N` |
| Restart after Game Over | `R` |
| Start New Game+ after Victory | `Enter` |

### Touch devices

Touch controls appear automatically on phones and tablets, or on desktop when `?mobile=1` is appended to the URL. Horizontal orientation floats translucent controls over the screen edges and docks utility buttons on the right bezel. Vertical orientation places the `16:9` game canvas above a dedicated controller deck so thumbs do not cover the map.

## Running locally

Node.js `20` or newer is required.

```bash
npm install
npm run dev
```

Open `http://localhost:5173` in a browser.

### Scripts

| Command | Purpose |
| :--- | :--- |
| `npm run dev` | Start the local Vite development server on port `5173`. |
| `npm run build` | Run strict TypeScript checking, bundle `dist/`, and generate `dist/assets/game-pack.bin`. |
| `npm run preview` | Serve the production `dist/` output on port `4173`. |
| `npm test` | Run all `96` Vitest unit tests across `8` test files. |

## Project structure

```text
milkfrog-grove/
├── docs/media/         # Gameplay GIF and screenshots
├── public/assets/      # Manifest, CSV maps, audio, fonts, and pixel sprite sheets
├── src/
│   ├── main.ts         # Entry point, asset preload screen, and 60 Hz fixed loop
│   ├── assets.ts       # Manifest loader, sprite slicer, and binary pack reader
│   ├── level.ts        # World state, combat collisions, shrines, chests, and boss flow
│   ├── player.ts       # 8-direction movement, sword combo, bow draw, and dash cancels
│   ├── boss.ts         # Guardian and three-phase Milk Frog state machines
│   ├── navigation.ts   # Minkowski collision grid, Dijkstra flow field, context steering
│   ├── enemy.ts        # Four enemy archetypes with knockback and status effects
│   ├── ui.ts           # HUD, boss bar, minimap, title screen, and Field Journal
│   ├── upgrade.ts      # Sanctuary of Power menu with keyboard and tap support
│   ├── touchControls.ts# Multi-touch joystick, combat cluster, and modal action bars
│   ├── input.ts        # Unified keyboard, virtual key, and canvas tap input manager
│   ├── audio.ts        # HTMLAudio soundtrack and Web Audio synthesized sound effects
│   └── ...             # Camera, tiles, weapons, projectiles, magic, particles, juice
├── tests/              # Vitest suites for maps, collisions, combat, upgrades, UI, and touch
└── vite.config.ts      # Vite and Vitest configuration plus the asset pack build plugin
```

## Credits and licenses

Code in `src/` and `tests/` is licensed under the [MIT License](./LICENSE). Pixel art, audio, fonts, and tutorial references retain their original licenses as documented in [CREDITS.md](./CREDITS.md).
