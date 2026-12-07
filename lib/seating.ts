// Az ülésrend szekciókból áll (pl. Földszint, Erkély, Páholy).
// Minden szekciónak saját sor- és székszáma, jegykategóriája és ára van,
// a sorokban folyosók (üres helyek) adhatók meg.

export const ROW_LETTERS = 'ABCDEFGHIJKLMNOPQRST';
export const MAX_ROWS = 20; // összes sor az előadásban
export const MAX_SEATS_PER_ROW = 30;
export const MAX_AISLES = 3;

export type SectionInput = {
  name: string; // szekció neve
  tier: string; // jegykategória neve
  price: number;
  rows: number;
  seatsPerRow: number;
  aisles: number[]; // ezen székek után van folyosó (pl. [6, 18])
};

// "6, 18" -> [6, 18] (rendezve, ismétlődés nélkül; az érvénytelen értékek NaN-ként maradnak,
// hogy az ellenőrzés hibát jelezzen rájuk)
export function parseAisles(text: string): number[] {
  const values = text.split(/[\s,;]+/).filter(Boolean).map(Number);
  return Array.from(new Set(values)).sort((a, b) => a - b);
}

// Hibaüzenetet ad vissza, ha valami nem megfelelő, egyébként null-t.
export function validateSections(sections: SectionInput[]): string | null {
  if (sections.length === 0) return 'Legalább egy szekciót meg kell adni.';

  let totalRows = 0;
  for (const s of sections) {
    if (!s.name || s.name.length > 40) {
      return 'Minden szekciónak legyen neve (legfeljebb 40 karakter).';
    }
    if (!s.tier || s.tier.length > 30) {
      return `A(z) „${s.name}” szekció jegykategóriája hiányzik vagy túl hosszú (legfeljebb 30 karakter).`;
    }
    if (!Number.isInteger(s.price) || s.price < 0 || s.price > 1000000) {
      return `A(z) „${s.name}” szekció ára érvénytelen (0 és 1 000 000 Ft között, egész szám).`;
    }
    if (!Number.isInteger(s.rows) || s.rows < 1 || s.rows > MAX_ROWS) {
      return `A(z) „${s.name}” szekció sorainak száma 1 és ${MAX_ROWS} között lehet.`;
    }
    if (!Number.isInteger(s.seatsPerRow) || s.seatsPerRow < 1 || s.seatsPerRow > MAX_SEATS_PER_ROW) {
      return `A(z) „${s.name}” szekció székeinek száma soronként 1 és ${MAX_SEATS_PER_ROW} között lehet.`;
    }
    if (s.aisles.length > MAX_AISLES) {
      return `A(z) „${s.name}” szekcióban legfeljebb ${MAX_AISLES} folyosó adható meg.`;
    }
    if (s.aisles.some((a) => !Number.isInteger(a) || a < 1 || a >= s.seatsPerRow)) {
      return `A(z) „${s.name}” szekció folyosói érvénytelenek: 1 és ${s.seatsPerRow - 1} közötti székszámokat adj meg, vesszővel elválasztva.`;
    }
    totalRows += s.rows;
  }

  if (totalRows > MAX_ROWS) {
    return `Az összes sor száma legfeljebb ${MAX_ROWS} lehet (jelenleg ${totalRows}).`;
  }
  return null;
}

// A székek legenerálása. A sorok betűjelei a szekciókon át folytatódnak (A, B, C...),
// így a székjel (pl. "F3") az egész előadásban egyedi.
// A "col" a szék oszlop-pozíciója a rácson: tartalmazza a folyosókat,
// és a keskenyebb szekciókat középre igazítja a legszélesebbhez képest.
export function buildSeats(sections: SectionInput[]) {
  const widths = sections.map((s) => s.seatsPerRow + s.aisles.length);
  const maxWidth = Math.max(...widths);
  const seats: {
    seatNumber: string;
    price: number;
    status: string;
    section: string;
    tier: string;
    col: number;
  }[] = [];

  let rowIndex = 0;
  sections.forEach((s, si) => {
    const offset = Math.floor((maxWidth - widths[si]) / 2);
    for (let r = 0; r < s.rows; r++) {
      const letter = ROW_LETTERS[rowIndex++];
      for (let i = 1; i <= s.seatsPerRow; i++) {
        // hány folyosó van a szék előtt
        const gapsBefore = s.aisles.filter((a) => a < i).length;
        seats.push({
          seatNumber: `${letter}${i}`,
          price: s.price,
          status: 'FREE',
          section: s.name,
          tier: s.tier,
          col: offset + i + gapsBefore,
        });
      }
    }
  });
  return seats;
}