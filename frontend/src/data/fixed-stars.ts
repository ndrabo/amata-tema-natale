/**
 * Curated list of named fixed stars commonly used in Italian Western astrology.
 * Includes the four Royal Stars, the 15 Behenian Fixed Stars (medieval magical
 * tradition), and other notable named stars cited in mainstream Italian
 * astrology literature.
 *
 * The `name` field is the Swiss Ephemeris name that resolves via swe.fixstar()
 * against the bundled sefstars.txt catalog.
 */

export type FixedStarCategory = 'royal' | 'behenian' | 'major' | 'other';

export interface FixedStarMeta {
  name: string;        // Swiss Ephemeris name
  nameIt: string;      // Italian display name
  category: FixedStarCategory;
  note?: string;       // Short Italian note (Stella Reale, Beheniana, ecc.)
}

export const FIXED_STARS: readonly FixedStarMeta[] = [
  // --- Stelle Reali (Royal Stars / Guardiani del Cielo) ---
  { name: 'Aldebaran',     nameIt: 'Aldebaran',     category: 'royal',    note: 'Stella Reale - Guardiano dell\'Oriente' },
  { name: 'Regulus',       nameIt: 'Regulus',       category: 'royal',    note: 'Stella Reale - Guardiano del Nord' },
  { name: 'Antares',       nameIt: 'Antares',       category: 'royal',    note: 'Stella Reale - Guardiano dell\'Occidente' },
  { name: 'Fomalhaut',     nameIt: 'Fomalhaut',     category: 'royal',    note: 'Stella Reale - Guardiano del Sud' },

  // --- Stelle Beheniane (15 Behenian Fixed Stars - tradizione magica medievale) ---
  { name: 'Algol',         nameIt: 'Algol',         category: 'behenian', note: 'Stella Beheniana - Testa di Medusa' },
  { name: 'Alcyone',       nameIt: 'Alcyone',       category: 'behenian', note: 'Stella Beheniana - Pleiadi' },
  { name: 'Capella',       nameIt: 'Capella',       category: 'behenian', note: 'Stella Beheniana' },
  { name: 'Sirius',        nameIt: 'Sirio',         category: 'behenian', note: 'Stella Beheniana - Stella del Cane' },
  { name: 'Procyon',       nameIt: 'Procione',      category: 'behenian', note: 'Stella Beheniana' },
  { name: 'Alkaid',        nameIt: 'Alkaid',        category: 'behenian', note: 'Stella Beheniana - Coda dell\'Orsa' },
  { name: 'Algorab',       nameIt: 'Algorab',       category: 'behenian', note: 'Stella Beheniana - Corvo' },
  { name: 'Spica',         nameIt: 'Spica',         category: 'behenian', note: 'Stella Beheniana' },
  { name: 'Arcturus',      nameIt: 'Arturo',        category: 'behenian', note: 'Stella Beheniana' },
  { name: 'Alphecca',      nameIt: 'Alphecca',      category: 'behenian', note: 'Stella Beheniana - Corona Boreale' },
  { name: 'Vega',          nameIt: 'Vega',          category: 'behenian', note: 'Stella Beheniana' },
  { name: 'Deneb Algedi',  nameIt: 'Deneb Algedi',  category: 'behenian', note: 'Stella Beheniana' },

  // --- Altre stelle maggiori ---
  { name: 'Achernar',      nameIt: 'Achernar',      category: 'major',    note: 'Fine del Fiume' },
  { name: 'Acrux',         nameIt: 'Acrux',         category: 'major',    note: 'Croce del Sud' },
  { name: 'Altair',        nameIt: 'Altair',        category: 'major',    note: 'Aquila' },
  { name: 'Bellatrix',     nameIt: 'Bellatrix',     category: 'major',    note: 'Spalla di Orione' },
  { name: 'Betelgeuse',    nameIt: 'Betelgeuse',    category: 'major',    note: 'Spalla di Orione' },
  { name: 'Canopus',       nameIt: 'Canopo',        category: 'major',    note: 'Carena' },
  { name: 'Castor',        nameIt: 'Castore',       category: 'major',    note: 'Gemelli' },
  { name: 'Pollux',        nameIt: 'Polluce',       category: 'major',    note: 'Gemelli' },
  { name: 'Denebola',      nameIt: 'Denebola',      category: 'major',    note: 'Coda del Leone' },
  { name: 'El Nath',       nameIt: 'El Nath',       category: 'major',    note: 'Corno del Toro' },
  { name: 'Hamal',         nameIt: 'Hamal',         category: 'major',    note: 'Testa dell\'Ariete' },
  { name: 'Markab',        nameIt: 'Markab',        category: 'major',    note: 'Spalla di Pegaso' },
  { name: 'Mirach',        nameIt: 'Mirach',        category: 'major',    note: 'Andromeda' },
  { name: 'Polaris',       nameIt: 'Polare',        category: 'major',    note: 'Stella del Nord' },
  { name: 'Rigel',         nameIt: 'Rigel',         category: 'major',    note: 'Piede di Orione' },
  { name: 'Scheat',        nameIt: 'Scheat',        category: 'major',    note: 'Gamba di Pegaso' },
  { name: 'Vindemiatrix',  nameIt: 'Vindemiatrice', category: 'major',    note: 'Vergine' },
  { name: 'Zosma',         nameIt: 'Zosma',         category: 'major',    note: 'Schiena del Leone' },
];

export const FIXED_STAR_ASPECT_ORB = 1.0; // Max orb in degrees per Amata's request
