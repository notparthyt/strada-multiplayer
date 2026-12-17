# STRADA · Passo Sera

**[Play Strada in your browser](https://notparthyt.github.io/strada-multiplayer/)** · [Quick start](#development) · [Film notes](FILMS.md) · [MIT license](LICENSE)

[![Verona Corsa 6S driving through the forest in Strada](media/Strada.png)](https://notparthyt.github.io/strada-multiplayer/)

One continuous mountain road, 24 km (14.9 mi) from Lago di Sera to the lighthouse at Punta Stella. You can explore at your own pace, run a timed point-to-point drive with a ghost, or race five other cars. The solo game runs locally in the browser. The AI drivers use the same driving simulation. The online edition also has an invitation-only [peer-to-peer drive](#private-drive) for up to 12 players.

## First drive

Open the link above or double-click `play/Strada.html` in the offline edition. A current desktop browser with WebGL 2, graphics acceleration and gzip decompression is recommended. The first launch loads the landscape and compiles shaders. The gallery of nine in-game photographs closes as soon as the first frame is ready.

Press **W** to set off. Browser audio starts with an input. Press **Esc** for the pause menu, then choose **Host multiplayer** (with the private host pass loaded) or **Join multiplayer**. Use **Settings → Video → GPU preference** to choose browser default, prefer a dedicated GPU, or prefer an integrated GPU. This is a browser hint that the operating system may override; reload to apply. The pause menu also includes **Change car**, **Route**, **Photo mode**, **Controls**, **Road race** and **Time trial**. Race and trial rules limit some actions after launch.

| Key | Action |
| --- | --- |
| W / ↑ | Accelerate |
| S / ↓ | Brake and reverse |
| A D / ← → | Steer |
| Space | Handbrake |
| Z / X | Shift down / up with Paddles selected |
| C | Cycle chase, wide, hood, bumper and driver views |
| Q / E / B | Look left, right or behind |
| R | Recover and repair |
| V | Engage or disengage cruise in free drive |
| M / N | Toggle sound / change music |
| H / F | Toggle instruments / fullscreen |
| P | Open or close Photo mode |
| Esc | Pause or go back |

A standard gamepad uses the left stick for steering, triggers for braking and acceleration, the right stick for looking around, the bottom face button for the handbrake and the top face button for the camera. The two bumpers shift gears with Paddles enabled. On a touch screen, drag the steering wheel horizontally while pressing the accelerator with the other thumb. You can slide from the accelerator onto the brake without lifting. **Settings → Touch** switches between thumb steering and two buttons, swaps the pedal side and adjusts steering travel, size and visibility. Landscape orientation leaves more room for the road.

**Photo mode** freezes the simulation. Use C for the chase, three-quarter, nose, driver, passenger, steering-wheel and centre-console cameras. Drag to reframe. Use the wheel or plus and minus to zoom. F changes aperture and G sets the focus target. Press Enter or choose **Save photo** to export a PNG.

### Private drive

The host opens the private host pass, chooses a car and one of the six route regions, selects **Free drive** or **Point-to-point race**, then chooses **Host a drive**. Share the resulting 12-character code or invite link only with the intended drivers. They open the link or choose **Pause → Join multiplayer**, enter the code, select a car and request to join. A room has 12 seats total, including the host. The host starts the drive or race when the lobby shows the expected players. A race uses the shared countdown, the selected region as its start, the route's sector gates as checkpoints and Punta Stella as the finish. Standings and finish times use the same peer-to-peer position stream as the drive. During a drive, the host can choose **Pause → Back to multiplayer lobby** to let more players join, then start the group again. The invitation code is the admission credential; keep it private.

All cars share the selected starting region, road, weather and lighting. Each driver keeps their own camera, controls, graphics and units. Vehicles stream directly between peers over encrypted WebRTC data channels; the Worker is used for room admission and encrypted connection setup, not vehicle-state relay. Every browser maintains up to 11 peer connections. ICE uses Cloudflare STUN and, when Baton credentials are configured, Baton TURN as a relay fallback for restrictive NATs and firewalls. Direct paths remain peer-to-peer; only connections that select a relay consume Baton's relay allowance. The Worker issues short-lived credentials only to active room members and rate-limits credential requests. Each client resolves its own car contacts from the latest peer snapshots, so collision response is real-time but can differ slightly across devices under latency. Network setup can expose connection addresses to other drivers. There is no voice or video chat.

Baton currently advertises a free plan with 20 simultaneous relayed sessions and 100 GB/month. A 12-player full mesh has up to 66 peer pairs, so a group where many pairs require relay may exceed the free concurrent-session limit; the free plan pauses relaying after its monthly data allowance is used. See [Baton plans and limits](https://getbaton.io/docs/limits).

Invitations expire after 15 minutes. A started room expires after two hours; inactive seats are released after 45 seconds. Reopening the same tab can restore its authenticated seat while it remains active. **Remember this device** saves the host pass in this browser. **Forget host pass** removes the saved copy from the current browser and tab.

The Worker stores a room setup, hashed room and seat credentials, heartbeat times, and short-lived encrypted WebRTC offers/answers. It does not store car snapshots or driving history. Leaving removes the seat; the host can end and delete the room.

GitHub Pages hosts only the static game. Internet multiplayer requires the separate Cloudflare Worker and D1 database to be deployed and configured. The Pages build needs the repository variable `VITE_MULTIPLAYER_API` set to the Worker URL ending in `/api/drive12`; until configured, the Pages build keeps the multiplayer menu disabled.

### Garage

| Verona | Engine | Character |
| --- | --- | --- |
| Corsa 6S | Twin-turbo flat six | Broad torque and a traditional analogue cluster |
| Falco R | Naturally aspirated V10 | Fast shifts, high revs and a digital race instrument |
| Strale 82 | Turbocharged V6 | Light, rear-led handling and mechanical instruments |

Paint, wheels and trim are saved per car. New profiles start in mph. Use **Settings → View → Speed & distance** for km/h. The game stores preferences, previous times and a free-drive bookmark in the current browser profile. The public site and the local file can have different saves.

### Route

| Distance | Region | Look for |
| --- | --- | --- |
| 0 km | Lago di Sera | Lake road, long viaducts and the island fortress |
| 4 km | Bosco Verde | Waterfall, woodland creek and rock shelters |
| 8 km | San Luca | Harbour, footbridge and villages |
| 12 km | Val di Rocca | Upper valley, tunnels and the high bridge |
| 16 km | Passo delle Aquile | Eight alternating mountain hairpins, a long tunnel, a high bridge and a lowered inside-lane shortcut |
| 20 km | Costa d’Oro | Clifftop villages and the sunset run to Punta Stella |

The route menu lets you revisit locations. A clean time trial starts at the beginning. Hits and recovery cost time. In free drive, press **R** or tap the repair warning to recover. Each tyre has its own pressure, tread heat, abrasion and fatigue. A wheel-arch strike can rupture a tyre immediately. A smaller cut can start a leak and eventually tear the sidewall under load. A damaged tyre changes rolling resistance, grip and steering. The warning shows which wheel failed. Body panels, lights, glass and barriers react to contact. Damage is an approximation for real-time play.

### Performance

Start with **Settings → Video → Graphics** and enable **Adaptive resolution**. Low and a 30 FPS limit can help on phones. Auto is the default for new players. Adaptive changes the internal shading resolution, shadow resolution and reflection workload during driving. The chosen road and forest distances stay in place. The display is reconstructed across frames. Parked views and photos return to the preset’s full budget. Disabling adaptive resolution holds that preset’s pixel budget while moving and can be much slower.

On smaller touchscreens, Auto and Low cap the main render at 1.28 and 0.96 megapixels respectively. Supported browsers also load smaller versions of sky, building and distant landscape textures into graphics memory at these two settings. Road markings, signs, dashboard instruments and car textures keep their original detail. The download size stays the same. Switching to Medium or higher restores the larger textures progressively.

The frame rate display measures presented game frames during motion. It can show a dash when stopped. Leave the frame limit at 60 or above to test 60 Hz. Other GPU applications, the weather, the camera and power settings affect the result. The films use a fixed simulation step. Measure performance in the game on your own device.

## Development

The source archive includes the runtime files, original editable Blender projects, procedural geometry and sound scripts, tests and film tools. It omits generated builds, dependencies, temporary captures and external music files. The game already includes its own two playable tracks.

Use Node.js 22.22 or a compatible recent Node.js release. Run these commands from the extracted project root. On Windows PowerShell, `npm.cmd` also works.

```sh
npm ci
npm run dev
```

Open the local address printed by Vite. Run `npm run build` to create the static website in `dist/`. Run `npm run portable` to build the standalone HTML file in `play/`. That file embeds all geometry, surfaces, music, gallery images and executable code. It can be copied to another computer as a single file.

```sh
npm test
npm run verify:route
npm run verify:portable
node tools/check-canopy.mjs
node tools/check-signs.mjs long
node tools/check-audio.mjs --quick
```

`npm run verify:shaders` requires the Khronos `glslangValidator` executable on PATH or in `GLSLANG_VALIDATOR`. The optional browser checks use the installed Google Chrome and Playwright. `node tools/drive-check.mjs` tests the offline version silently. Set `WEBSITE` to a game URL to check a hosted build instead.

### Testing multiplayer locally

The portable file and plain static hosts support solo play. To exercise the Worker API and WebRTC lobby on one development machine, run the following after `npm ci`.

```sh
npm run build
node tools/drive-preview.mjs
```

Open the temporary host URL printed in your terminal, then use a second browser profile for the invitation. The preview listens on the loopback interface and uses an in-memory SQLite database. Closing it clears test credentials. The checks below each start an isolated preview with disposable credentials. Run them one at a time after the build with Chrome installed. The interface and driving checks use hardware-accelerated WebGL.

```sh
# Legacy two-seat endpoint validation
node tools/check-link.mjs
# Phone and desktop menus, audio sliders, touch layout and QR code size
node tools/check-interface.mjs
# Direct peer-to-peer driving, manual code entry, collisions and repair
node tools/check-duo.mjs --same --code --retina --reload-host --impact
# Shared host-started multiplayer race and live standings
node tools/check-duo.mjs --race
```

### Deploying multiplayer

GitHub Pages is deployed by `.github/workflows/pages.yml`. The live site is `https://notparthyt.github.io/strada-multiplayer/`. Internet multiplayer uses the Cloudflare Worker configured in `wrangler.jsonc` and its D1 database. Apply database migrations and deploy with:

```sh
npx wrangler d1 migrations apply strada-multiplayer --remote
npx wrangler deploy
```

To enable Baton, create a project in its dashboard and add the project's **TURN secret** and **project value** to the Worker as secrets:

```sh
npx wrangler secret put BATON_TURN_SECRET
npx wrangler secret put BATON_PROJECT
```

Paste each value into Wrangler's secure prompt; never put the TURN secret in the repository or browser code. The Worker uses `global.turn.getbaton.io` by default. If the project dashboard gives you a different relay host, set `BATON_TURN_HOST` as a Worker variable. Until both Baton secrets are configured, clients explicitly fall back to direct/STUN P2P. The credential endpoint authenticates the room seat and allows up to 24 credential requests per seat per minute; this limits credential issuance, not relayed bandwidth. Apply the new D1 migration before deploying the Worker. GitHub Actions uses the repository variable `VITE_MULTIPLAYER_API` for the Worker URL ending in `/api/drive12`; the Worker’s `MULTIPLAYER_ORIGIN` must exactly match the Pages origin, `https://notparthyt.github.io`.

The shipped Sites deployment uses the same content with an additional lossless geometry packing step. `tools/site-static.mjs` expects a separately initialized Sites checkout. `tools/check-site.mjs` verifies unpacked model and asset hashes against `dist/`. A standard static web server can use the regular `dist/` output directly.

### Editing the world

- `art/Verona.blend` contains the three player cars. `art/Lampglass.blend` holds the lamp optics. `art/Cockpits.blend` contains the three interiors. The corresponding Python scripts construct meshes in metres. Blender 5.2 was used to generate them.
- `src/route.js` defines the road and terrain. A landscape worker streams 80 m packets. `src/renderer.js` coordinates light, road reflections, cabin mirrors and camera views. `src/fidelity.js` defines the six presets.
- `src/drive.js` advances the simulation. `src/damage-core.js` computes panel deformation. `src/contact-trails.js` follows tyre contact positions. `src/engine.js` connects the real-time synthesizers to the AudioWorklet.
- `src/instrument-type.js` holds the original vector legends. `src/cockpit-dials.js` draws the working instruments. `public/plates/` contains the owner’s nine Photo mode pictures.
- Regenerate affected terrain tables with `node tools/crinale.mjs`, `node tools/riva.mjs` and `node tools/relief.mjs` after changing the route. Recheck pre-positioned props and bridges.
- Scripts in `art/` include tool requirements. Some surface and music generators use a separate Python environment with NumPy, Pillow, SciPy, Numba, ModernGL or FFmpeg. They are unnecessary for playing or building from the included assets.

To regenerate the cabins, run the following in a working copy. These commands recreate the editable scene and runtime export from the scripts, replacing manual edits to those outputs.

```sh
node tools/cockpit-layout.mjs
blender -b --factory-startup --threads 1 --python-exit-code 1 --python art/cockpit.py --
```

## Films

The 40-second trailer uses all three cars, race cameras, a staged guardrail impact driven by the collision solver, the mountain pass and the final coastal road. The revised 30-second Falco cut has its own soundtrack. See [Film workflow](FILMS.md) for reproduction and credits. Include the relevant music credit and links when posting either film.

## License

The game code, original assets, procedural generators and Blender scenes are released under the [MIT license](LICENSE). The two separately licensed film tracks are not bundled. See [FILMS.md](FILMS.md) for the corresponding credits and links.

Three.js and other libraries retain their own licences. The source kit includes [Three.js](THREE-LICENSE.txt) and [QR Code Generator](QR-LICENSE.txt) licence notices. The offline HTML and hosted edition include both notices.
