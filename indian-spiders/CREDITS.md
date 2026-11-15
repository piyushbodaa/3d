# Credits

**Arachnida Indica** stands on open-source software, CC0 scans, and Indian arachnological research.

## Engine & Inspiration

Adapted from [acher249/codevember-2026](https://github.com/acher249/codevember-2026) by Adam Chernick (MIT License) — including the shared WebGPU post-processing render stack (`Stage`, `Post`, `CameraRig`, `useGrabbable`, Web Audio synthesis engine) and Position-Based Dynamics silk and 6-segment arachnid IK foundations.

## Libraries

| Library | License |
| --- | --- |
| [three.js](https://threejs.org) (`three/webgpu` + `three/tsl`) | MIT |
| [React Three Fiber](https://github.com/pmndrs/react-three-fiber) | MIT |
| [@react-three/rapier](https://github.com/pmndrs/react-three-rapier) | MIT |
| [Rapier](https://rapier.rs) | Apache-2.0 |
| [Next.js](https://nextjs.org) | MIT |
| [React](https://react.dev) | MIT |
| [Framer Motion](https://motion.dev) | MIT |

`npm run build` writes the full license text of every runtime dependency and font in the built site to `public/THIRD_PARTY_NOTICES.txt`.

## Fonts

[Darker Grotesque](https://github.com/bettergui/DarkerGrotesque) and [Karla](https://github.com/googlefonts/karla), both under the SIL Open Font License 1.1. Full license texts are in [`licenses/`](licenses).

## CC0 Surface Scans

All CC0, courtesy of [Poly Haven](https://polyhaven.com) and [ambientCG](https://ambientcg.com):

| Asset | Author / Source |
| --- | --- |
| [Bark Brown 02](https://polyhaven.com/a/bark_brown_02) (`public/assets/bark/`) | Rob Tuytel (Poly Haven) |
| [Rock Face 03](https://polyhaven.com/a/rock_face_03), [Mossy Rock](https://polyhaven.com/a/mossy_rock), [Rock Moss Set 01](https://polyhaven.com/a/rock_moss_set_01) (`public/assets/moss/`) | Dario Barresi, Rico Cilliers, Rob Tuytel, Kless Gyzen (Poly Haven) |
| [Moss 003](https://ambientcg.com/view?id=Moss003) (`public/assets/moss/`) | Lennart Demes (ambientCG) |

## Techniques

- **Position-Based Dynamics (PBD)** for silk orbs, cruciform stabilimenta, and funnel curtains: Müller, Heidelberger, Hennix and Ratcliff (2007)
- **mulberry32** deterministic PRNG: Tommy Ettinger
- **Screen-space thin-strip subpixel coverage & diffraction rainbow glints**: Three.js Shading Language (TSL)

## Indian Arachnology References

- **01 · *Poecilotheria metallica***: Pocock, R. I. (1899), *Annals and Magazine of Natural History*; Molur, Daniel & Siliwal (2008), IUCN Red List Assessment (Nandyal–Giddalur Reserve Forest, Andhra Pradesh); Foelix et al. (2009), structural colour in *Poecilotheria* setae.
- **02 · *Argiope anasuja***: Thorell, T. (1887); Sebastian & Peter (2009), *Spiders of India*; Rao et al., UV reflectance and anti-predator web-pumping in *Argiope* cruciform stabilimenta.
- **03 · *Chrysilla volupe***: Pickard-Cambridge, O. (1879); Caleb, J. T. D., Sanap, R. V., et al. (2018), rediscovery of *Chrysilla volupe* and description of the female from Wayanad Wildlife Sanctuary, Kerala (*Arthropoda Selecta*).
- **04 · *Eriovixia gryffindori***: Ahmed, J., Khalap, R. & Sumukha, J. N. (2016), *A new species of dry foliage mimicking Eriovixia Archer, 1951 from central Western Ghats, India* (*Indian Journal of Arachnology*).
- **05 · *Hersilia savignyi***: Lucas, H. (1836); Baehr & Baehr (1993), revision of Oriental Hersiliidae and whirling spinneret prey-immobilisation behaviour.
- **06 · *Nephila pilipes***: Fabricius, J. C. (1793); Kuntner & Coddington (2009), extreme sexual size dimorphism and golden silk ecology in Nephilidae.
