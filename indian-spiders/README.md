# Arachnida Indica — Spiders of India in Real-Time 3D

An interactive real-time WebGPU & Three.js Shading Language (TSL) field anthology of **six iconic spiders of the Indian subcontinent**, built on the [Codevember 2026](https://github.com/acher249/codevember-2026) WebGPU engine architecture (MIT).

Every specimen is constructed procedurally in Three.js r187 (`three/webgpu` + `three/tsl`) with anatomically proportioned 6-segment leg inverse kinematics (`coxa` → `femur` → `patella` → `tibia` → `metatarsus` → `tarsus`), custom TSL structural/camouflage shaders, Position-Based Dynamics silk physics, tactile pointer grabbing (`useGrabbable`), and synthesised Indian forest bioacoustics in Web Audio.

## Chapters

| # | Slug | Species | Indian Habitat | Signature Mechanics |
| --- | --- | --- | --- | --- |
| `01` | [`/01-metallica/`](01-metallica/index.tsx) | ***Poecilotheria metallica*** (Gooty Sapphire Tarantula) | Nandyal–Giddalur Teak Hollows, Eastern Ghats (Andhra Pradesh) | Photonic cobalt-to-violet velvet shader; PBD funnel curtain; gentle plucks coax her out while sharp tugs trigger her rear-up lemon-yellow threat display & stridulation |
| `02` | [`/02-anasuja/`](02-anasuja/index.tsx) | ***Argiope anasuja*** (Indian Signature Spider) | Deccan Plateau & Peninsular Gardens | Cruciform 4-arm zig-zag aciniform stabilimenta; paired X-leg hub stance; **UV Pollinator View** fluorescence; 9.4 Hz anti-predator web-pumping blur |
| `03` | [`/03-chrysilla/`](03-chrysilla/index.tsx) | ***Chrysilla volupe*** (Wayanad Resurrected Jewel Jumper) | Wayanad Wildlife Sanctuary, Western Ghats (Kerala) | Vermilion & turquoise iridescent scales; grabbable 3D hovering midge lure with live 2-axis binocular prosoma tracking, silk dragline pounce, and Salticid semaphore courtship |
| `04` | [`/04-gryffindori/`](04-gryffindori/index.tsx) | ***Eriovixia gryffindori*** (Kans Sorting-Hat Foliage Spider) | Kans Sacred Groves, Shivamogga (Karnataka) | Spring-hinged curled dry leaves you can part by day to spot her hooked wizard-hat abdomen; Day → Firefly Night slider that unfurls her legs and progressively spins her nocturnal orb web |
| `05` | [`/05-hersilia/`](05-hersilia/index.tsx) | ***Hersilia savignyi*** (Indian Two-Tailed Bark Spider) | Peninsular Banyan & Teak Trunks | Wafer-flat lichen crypsis with ultra-long legs I/II/IV, short leg III, and articulated twin spinneret tails; grab patrolling bark-ants onto her radial tripwires for a 360° silk-wrapping whirl |
| `06` | [`/06-pilipes/`](06-pilipes/index.tsx) | ***Nephila pilipes*** (Malabar Giant Golden Orb-Weaver) | Malabar Rainforests & Monsoon Canopy | 44-spoke high-hub 24-karat golden silk orb in Southwest Monsoon rain & lightning; giant yellow-striped female paired with her tiny crimson-amber dwarf male plucking courtship rhythms |

## Controls

- **Orbit / Inspect:** Drag empty space (or 1-finger drag on touch), scroll/pinch to zoom, `WASD` + `Q`/`E` to fly (`Shift` to boost).
- **Interact:** Drag silk threads, curled leaves, the hovering Wayanad midge, or patrolling bark-ants directly in 3D space.
- **Tune & Notes:** Open **Tune** (top right) for lighting/weather presets, sliders, behavioural triggers, and WebGPU quality tiers; open **How it works** (top left) for biological and technical notes.

## Development

```bash
npm install
npm run dev         # Start Next.js 16 dev server on http://localhost:3000
npm run typecheck   # Run TypeScript check
npm run lint        # Run ESLint
npm run build       # Generate THIRD_PARTY_NOTICES.txt and static export in out/
```

## License

MIT — see [`LICENSE`](LICENSE) and [`CREDITS.md`](CREDITS.md).
