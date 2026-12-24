/**
 * Genres. GENRES is the main list, shown as buttons (mirrors tora-app
 * src/data/profiles.js and tora-backend src/config/searchVocab.js).
 * OTHER_GENRES are the ones members typed under "Other" (checked 2026-12-25):
 * never shown as buttons, only suggested while typing, so one genre is
 * always written one way.
 */
export const GENRES = [
    "Afro House",
    "Afrobeat",
    "Amapiano",
    "Ambient",
    "Bass",
    "Dancehall",
    "Deep House",
    "Disco",
    "Downtempo",
    "Drum & Bass",
    "Dub Techno",
    "Dubstep",
    "EBM",
    "Electro",
    "Experimental",
    "Funk/Soul",
    "Garage",
    "Hardcore",
    "Hip Hop",
    "House",
    "IDM",
    "Industrial",
    "Italo Disco",
    "Jazz",
    "Jungle",
    "Melodic Techno",
    "Minimal",
    "Noise",
    "Pop",
    "Progressive House",
    "Psytrance",
    "R&B",
    "Reggaeton",
    "Tech House",
    "Techno",
    "Trance",
];

export const OTHER_GENRES = [
    "Acid", "Acid House", "Afro Disco", "Afro Tech", "Bachata", "Baile Funk", "Balearic", "Bass House",
    "Bhangra", "Big Beat", "Bollywood", "Bossa Nova", "Breakbeat", "Breaks", "Chicago House", "Cosmic Disco",
    "Coupé Décalé", "Cumbia", "Dangdut", "Dark Wave", "Deep Tech", "Deep Techno", "Detroit Techno", "Disco House",
    "Dub", "EDM", "Electropunk", "Eurodance", "Footwork", "Ghetto House", "Ghettotech", "Global Bass", "Global Club",
    "Grime", "Groove House", "Hard House", "Hard Techno", "Hardgroove", "Hip House", "Hyperpop", "Hypnotic Techno",
    "Indie", "Indie Dance", "Jackin' House", "Jersey Club", "K-Pop", "Kuduro", "Kwaito", "Latin House", "Latin Tech",
    "Leftfield", "Lo-Fi House", "Melodic House", "Miami Bass", "Micro House", "Micro Techno", "Molam", "Neo Soul",
    "Organic House", "Post-Punk", "Progressive Trance", "Psychedelic", "Raï", "Rare Groove", "Rave", "Reggae",
    "Soca", "Soft Rock", "Soulful House", "Synth-Pop", "Trap", "Trip Hop", "UK Bass", "World Music",
];

/** Case, accents, spaces and punctuation do not make a different genre. */
const genreKey = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, "and").replace(/[^\p{L}\p{N}]+/gu, "");

// Other names for a genre above, by genreKey.
const ALIASES: Record<string, string> = {
    drumandbase: "Drum & Bass", drumnbass: "Drum & Bass", dnb: "Drum & Bass", housemusic: "House",
    brazilianfunk: "Baile Funk", funkcarioca: "Baile Funk", lowfihouse: "Lo-Fi House",
    psychadelic: "Psychedelic", raregrooves: "Rare Groove", world: "World Music",
    rnb: "R&B", hiphopmusic: "Hip Hop", funk: "Funk/Soul", soul: "Funk/Soul",
};

const ALL = [...GENRES, ...OTHER_GENRES];
const BY_KEY = new Map([...ALL.map((g) => [genreKey(g), g] as const), ...Object.entries(ALIASES)]);

/** The usual spelling of a typed genre; an unknown one stays as typed. */
export const canonicalGenre = (typed: string) => {
    const clean = typed.trim().replace(/\s+/g, " ").slice(0, 40).trim();
    return BY_KEY.get(genreKey(clean)) ?? clean;
};

export const sameGenre = (a: string, b: string) => a === b || (genreKey(a) !== "" && genreKey(a) === genreKey(b));

/** What was typed as separate genres: "Rave, breakbeat" is two. */
export const typedGenres = (typed: string) => typed.split(/[,、，;]/).map(canonicalGenre).filter(Boolean);

/** Known genres for a half-typed one: those starting with it first, then those with a word starting with it. */
export function suggestGenres(typed: string, picked: string[], max = 6): string[] {
    const key = genreKey(typed);
    if (key.length < 2) return [];
    const starts: string[] = [];
    const inside: string[] = [];
    const exact = BY_KEY.get(key);
    for (const g of ALL) {
        if (g === exact) continue;
        if (genreKey(g).startsWith(key)) starts.push(g);
        else if (g.split(/[\s/&-]+/).some((word) => genreKey(word).startsWith(key))) inside.push(g);
    }
    return [...(exact ? [exact] : []), ...starts, ...inside].filter((g) => !picked.includes(g)).slice(0, max);
}
