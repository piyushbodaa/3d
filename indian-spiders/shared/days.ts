// The Spiders of India field anthology: six iconic species, their taxonomy, Indian habitats, and live 3D scenes.

export type CodevemberDay = {
  day: number;
  word: string;
  species: string;
  commonName: string;
  family: string;
  region: string;
  status: string;
  sizeMm: string;
  accent: string;
  live: boolean;
  blurb: string;
};

export const days: CodevemberDay[] = [
  {
    day: 1,
    word: "Metallica",
    species: "Poecilotheria metallica",
    commonName: "Gooty Sapphire Tarantula",
    family: "Theraphosidae",
    region: "Nandyal–Giddalur, Eastern Ghats (Andhra Pradesh)",
    status: "Critically Endangered · Endemic",
    sizeMm: "150–200 mm legspan",
    accent: "#4da3ff",
    live: true,
    blurb:
      "Deep inside a hollowed teak trunk of Andhra Pradesh, the world's only metallic-blue tarantula waits behind an asymmetric funnel curtain. Brush the silk gently to coax her into the sunbeam—or pull hard to trigger her blazing yellow threat display."
  },
  {
    day: 2,
    word: "Anasuja",
    species: "Argiope anasuja",
    commonName: "Indian Signature Spider",
    family: "Araneidae",
    region: "Deccan Plateau & Peninsular Gardens",
    status: "Cruciform Stabilimentum",
    sizeMm: "12 mm body · 45 mm span",
    accent: "#ffd24c",
    live: true,
    blurb:
      "An orb web beaded with morning dew and signed across the hub with four white zig-zag silk ribbons. Pluck a thread to bring her running, switch into UV pollinator vision, or tap the hub to trigger her high-speed anti-predator web-pumping blur."
  },
  {
    day: 3,
    word: "Chrysilla",
    species: "Chrysilla volupe",
    commonName: "Wayanad Resurrected Jewel Jumper",
    family: "Salticidae",
    region: "Wayanad Wildlife Sanctuary, Western Ghats (Kerala)",
    status: "Rediscovered after 150 years",
    sizeMm: "5.5 mm body",
    accent: "#2ce6ff",
    live: true,
    blurb:
      "Lost to science from 1879 until 2018, armoured in vermilion and turquoise structural scales. Drag a hovering midge in 3D space to watch his binocular eyes lock on and leap on a silk dragline—or trigger his Salticid semaphore courtship dance."
  },
  {
    day: 4,
    word: "Gryffindori",
    species: "Eriovixia gryffindori",
    commonName: "Kans Sorting-Hat Foliage Spider",
    family: "Araneidae",
    region: "Kans Sacred Groves, Shivamogga (Karnataka)",
    status: "Western Ghats Endemic (2016)",
    sizeMm: "7 mm body",
    accent: "#dfa05b",
    live: true,
    blurb:
      "In the sacred Kans groves of Karnataka, a tiny orb-weaver tucks its legs by day so its bent, leaf-veined abdomen disappears among dry foliage. Rustle the curled leaves to spot her, then slide dusk into firefly night to watch her unfurl and spin."
  },
  {
    day: 5,
    word: "Hersilia",
    species: "Hersilia savignyi",
    commonName: "Indian Two-Tailed Bark Spider",
    family: "Hersiliidae",
    region: "Banyan & Teak Trunks across Peninsular India",
    status: "Twin-Spinneret Bark Ambush",
    sizeMm: "9 mm body · 70 mm span",
    accent: "#a9c48c",
    live: true,
    blurb:
      "Pressed wafer-flat against lichen-crusted teak bark, betrayed only by twin spinneret tails nearly as long as her abdomen. Tap the trunk or guide a wandering bark-ant across her tripwires and she whirls 360° in a blur of silk ribbons."
  },
  {
    day: 6,
    word: "Pilipes",
    species: "Nephila pilipes",
    commonName: "Malabar Giant Golden Orb-Weaver",
    family: "Nephilidae",
    region: "Malabar Rainforests & Northeast Monsoon Canopy",
    status: "Extreme Sexual Dimorphism",
    sizeMm: "45 mm ♀ · 5 mm ♂ · 180 mm span",
    accent: "#f2b830",
    live: true,
    blurb:
      "A colossal wheel of 24-karat golden silk swaying in the Southwest Monsoon. At the high hub hangs the giant striped female; near the upper frame waits the tiny crimson dwarf male, plucking cautious courtship rhythms between falling raindrops."
  }
];

export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

export const daySlug = (day: Pick<CodevemberDay, "day" | "word">) =>
  `${String(day.day).padStart(2, "0")}-${day.word.toLowerCase()}`;

export const dayHref = (day: Pick<CodevemberDay, "day" | "word">) => `/${daySlug(day)}`;

export const dayFromSlug = (slug: string) => days.find((day) => daySlug(day) === slug);

export const dayFromPath = (pathname: string) => {
  const stripped = BASE_PATH && pathname.startsWith(BASE_PATH) ? pathname.slice(BASE_PATH.length) : pathname;
  const slug = stripped.replace(/^\//, "").replace(/\/$/, "");
  return slug ? dayFromSlug(slug) : undefined;
};

// Highlight a featured species of the day cyclically across the 6 chapters.
export const promptDayFor = (date: Date) => ((date.getDate() - 1) % days.length) + 1;
