// Előre elkészített nézőtér-sablonok.
// A székek koordinátái SVG-egységben vannak: a színpad a székek fölött, középen áll (x = 0),
// a sorok a színpadtól távolodva a nagyobb y felé folytatódnak.
// A szekciók (zónák) sorokból állnak, a sorok középre igazítva; egy szekció elforgatható.

export const SEAT_SIZE = 13; // egy szék mérete
export const DX = 17; // székek távolsága a soron belül
export const DY = 17; // sorok távolsága

export type Zone = {
  id: string; // belső azonosító
  name: string; // a szekció neve (ez kerül a jegyre)
  label?: string; // ha meg van adva, ez a felirat jelenik meg a szekció fölött a térképen
  rows: number[]; // székek száma soronként
  rowStart: number; // az első sor sorszáma (a szomszédos szekciók folytathatják a számozást)
  x: number; // az első sor középpontja
  y: number;
  rotate: number; // forgatás fokban
};

export type Venue = {
  key: string;
  name: string;
  description: string;
  stageWidth: number;
  zones: Zone[];
};

export type SeatGeo = {
  zoneId: string;
  zoneName: string;
  row: number;
  seat: number;
  x: number;
  y: number;
};

const same = (count: number, seats: number) => Array.from({ length: count }, () => seats);
const r1 = (n: number) => Math.round(n * 10) / 10;

// Egy szekción belüli (lx, ly) pont átváltása a térkép koordinátáira (forgatással)
function place(zone: Zone, lx: number, ly: number) {
  const rad = (zone.rotate * Math.PI) / 180;
  return {
    x: zone.x + lx * Math.cos(rad) - ly * Math.sin(rad),
    y: zone.y + lx * Math.sin(rad) + ly * Math.cos(rad),
  };
}

// Egy szekció összes széke koordinátákkal
export function zoneSeats(zone: Zone): SeatGeo[] {
  const out: SeatGeo[] = [];
  zone.rows.forEach((count, r) => {
    for (let s = 0; s < count; s++) {
      const p = place(zone, (s - (count - 1) / 2) * DX, r * DY);
      out.push({
        zoneId: zone.id,
        zoneName: zone.name,
        row: zone.rowStart + r,
        seat: s + 1,
        x: r1(p.x),
        y: r1(p.y),
      });
    }
  });
  return out;
}

export function venueSeats(venue: Venue): SeatGeo[] {
  return venue.zones.flatMap((zone) => zoneSeats(zone));
}

// A térkép díszítőelemei: színpad, szekciófeliratok, sorszámok és a látható terület
export type VenueLayout = {
  rowLabels: { text: string; x: number; y: number }[];
  zoneLabels: { text: string; x: number; y: number }[];
  stage: { x: number; y: number; w: number; h: number };
  viewBox: { x: number; y: number; w: number; h: number };
};

const layoutCache = new Map<string, VenueLayout>();

export function venueLayout(venue: Venue): VenueLayout {
  const cached = layoutCache.get(venue.key);
  if (cached) return cached;

  const seats = venueSeats(venue);

  // A sorszám a sor első széke mellett, balra
  const rowLabels = venue.zones.flatMap((zone) =>
    zone.rows.map((count, r) => {
      const p = place(zone, -(((count - 1) / 2) * DX + 15), r * DY);
      return { text: String(zone.rowStart + r), x: r1(p.x), y: r1(p.y) };
    })
  );

  // A szekciófelirat a szekció fölött, középen
  const zoneLabels = venue.zones
    .filter((zone) => zone.label)
    .map((zone) => {
      const zs = seats.filter((s) => s.zoneId === zone.id);
      const xs = zs.map((s) => s.x);
      const ys = zs.map((s) => s.y);
      return {
        text: zone.label as string,
        x: r1((Math.min(...xs) + Math.max(...xs)) / 2),
        y: r1(Math.min(...ys) - 14),
      };
    });

  // A színpad a legelső sor fölött
  const minSeatY = Math.min(...seats.map((s) => s.y));
  const stage = { x: -venue.stageWidth / 2, y: minSeatY - 85, w: venue.stageWidth, h: 40 };

  // A látható terület automatikusan igazodik a tartalomhoz
  const xs: number[] = [stage.x, stage.x + stage.w];
  const ys: number[] = [stage.y, stage.y + stage.h];
  for (const s of seats) {
    xs.push(s.x - 8, s.x + 8);
    ys.push(s.y - 8, s.y + 8);
  }
  for (const l of rowLabels) {
    xs.push(l.x - 8, l.x + 8);
  }
  for (const l of zoneLabels) {
    const half = l.text.length * 3.5;
    xs.push(l.x - half, l.x + half);
    ys.push(l.y - 10);
  }
  const minX = Math.min(...xs) - 20;
  const maxX = Math.max(...xs) + 20;
  const minY = Math.min(...ys) - 20;
  const maxY = Math.max(...ys) + 20;

  const layout: VenueLayout = {
    rowLabels,
    zoneLabels,
    stage,
    viewBox: { x: minX, y: minY, w: maxX - minX, h: maxY - minY },
  };
  layoutCache.set(venue.key, layout);
  return layout;
}

// Jegykategória-színek a legdrágábbtól a legolcsóbbig: sötétkékből világoszöldbe
export function tierPalette(count: number) {
  return Array.from({ length: count }, (_, i) => {
    const t = count <= 1 ? 0 : i / (count - 1);
    const hue = Math.round(210 - 120 * t);
    const light = Math.round(36 + 38 * t);
    return {
      fill: `hsl(${hue} 62% ${light}%)`,
      stroke: `hsl(${hue} 62% ${Math.max(light - 14, 10)}%)`,
      text: light < 56 ? '#ffffff' : '#1f2937',
    };
  });
}

export const VENUES: Venue[] = [
  {
    key: 'kamara',
    name: 'Kamaraszínház',
    description: 'Kisebb terem földszinttel, két páholylyal és erkéllyel.',
    stageWidth: 220,
    zones: [
      { id: 'fsz-elol', name: 'Földszint elöl', label: 'Földszint', rows: [10, 11, 12], rowStart: 1, x: 0, y: 0, rotate: 0 },
      { id: 'fsz-hatul', name: 'Földszint hátul', rows: [13, 14, 15, 16, 17], rowStart: 4, x: 0, y: 3 * DY, rotate: 0 },
      { id: 'bal-paholy', name: 'Bal páholy', label: 'Bal páholy', rows: same(4, 3), rowStart: 1, x: -185, y: 20, rotate: 12 },
      { id: 'jobb-paholy', name: 'Jobb páholy', label: 'Jobb páholy', rows: same(4, 3), rowStart: 1, x: 185, y: 20, rotate: -12 },
      { id: 'erkely', name: 'Erkély', label: 'Erkély', rows: [16, 18, 20], rowStart: 1, x: 0, y: 8 * DY + 55, rotate: 0 },
    ],
  },
  {
    key: 'nagyeloado',
    name: 'Nagyelőadó',
    description: 'Nagy terem földszinttel, két oldalszekcióval, erkéllyel és emelettel.',
    stageWidth: 300,
    zones: [
      { id: 'fsz-elol', name: 'Földszint elöl', label: 'Földszint', rows: [18, 19, 20, 21, 22, 23], rowStart: 1, x: 0, y: 0, rotate: 0 },
      { id: 'fsz-kozep', name: 'Földszint közép', rows: [24, 25, 26, 26, 27, 27, 28, 28], rowStart: 7, x: 0, y: 6 * DY, rotate: 0 },
      { id: 'fsz-hatul', name: 'Földszint hátul', rows: [28, 28, 28, 28, 26, 26], rowStart: 15, x: 0, y: 14 * DY, rotate: 0 },
      { id: 'bal-oldal', name: 'Bal oldal', label: 'Bal oldal', rows: same(12, 4), rowStart: 1, x: -270, y: 40, rotate: 20 },
      { id: 'jobb-oldal', name: 'Jobb oldal', label: 'Jobb oldal', rows: same(12, 4), rowStart: 1, x: 270, y: 40, rotate: -20 },
      { id: 'erkely', name: 'Erkély közép', label: 'Erkély közép', rows: [24, 26, 28], rowStart: 1, x: 0, y: 20 * DY + 60, rotate: 0 },
      { id: 'emelet', name: 'Emelet közép', label: 'Emelet közép', rows: [26, 28, 30], rowStart: 1, x: 0, y: 20 * DY + 60 + 3 * DY + 50, rotate: 0 },
    ],
  },
  {
    key: 'koncert',
    name: 'Koncertterem',
    description: 'Téglalap alakú terem parkettel, VIP páholyokkal és karzatokkal.',
    stageWidth: 340,
    zones: [
      { id: 'parkett-elol', name: 'Parkett elöl', label: 'Parkett', rows: same(6, 22), rowStart: 1, x: 0, y: 0, rotate: 0 },
      { id: 'parkett-hatul', name: 'Parkett hátul', rows: same(8, 26), rowStart: 7, x: 0, y: 6 * DY, rotate: 0 },
      { id: 'bal-paholy', name: 'VIP páholy bal', label: 'VIP páholy', rows: same(3, 3), rowStart: 1, x: -232, y: 0, rotate: 10 },
      { id: 'jobb-paholy', name: 'VIP páholy jobb', label: 'VIP páholy', rows: same(3, 3), rowStart: 1, x: 232, y: 0, rotate: -10 },
      { id: 'bal-karzat', name: 'Bal karzat', label: 'Bal karzat', rows: same(6, 4), rowStart: 1, x: -300, y: 110, rotate: 0 },
      { id: 'jobb-karzat', name: 'Jobb karzat', label: 'Jobb karzat', rows: same(6, 4), rowStart: 1, x: 300, y: 110, rotate: 0 },
      { id: 'hatso-karzat', name: 'Hátsó karzat', label: 'Hátsó karzat', rows: same(4, 30), rowStart: 1, x: 0, y: 14 * DY + 55, rotate: 0 },
    ],
  },
];

export function getVenue(key: string | null | undefined): Venue | undefined {
  return VENUES.find((v) => v.key === key);
}