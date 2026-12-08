import { PrismaClient } from '@prisma/client'
// Relatív útvonal: a seed script a Next.js-en kívül fut, ezért itt a "@/" alias nem működik
import { getVenue, venueSeats } from '../lib/venues'

const prisma = new PrismaClient()

// Mintaadat feltöltő script: 8 esemény (színház és koncert) a hozzájuk tartozó előadásokkal
// és székekkel, a valódi nézőtér-sablonok alapján.
// Futtatás: npx prisma db seed
// FIGYELEM: törli a meglévő foglalásokat, eseményeket, előadásokat és jegyeket!

// Helyszínek (kitalált intézmények és utcák)
const PANNON = 'Pannon Városi Színház, 8900 Zalaegerszeg, Platán sor 12.'
const HARSFA = 'Hársfa Kamaraszínház, 8900 Zalaegerszeg, Rózsakert köz 4.'
const SZIVARVANY = 'Szivárvány Kulturális Központ, 8360 Keszthely, Napsugár tér 7.'
const TOPART = 'Tópart Szabadtéri Színpad, 8230 Balatonfüred, Nádas sétány 1.'

// Nézőtér-sablononként: melyik szekció melyik jegykategóriába tartozik.
// A szekció-azonosítók a lib/venues.ts-ben lévő zónák id-jai.
const ZONE_TIERS: Record<string, Record<string, string>> = {
  kamara: {
    'fsz-elol': 'Prémium',
    'fsz-hatul': 'Normál',
    'bal-paholy': 'Páholy',
    'jobb-paholy': 'Páholy',
    erkely: 'Erkély',
  },
  nagyeloado: {
    'fsz-elol': 'Prémium',
    'fsz-kozep': 'Normál',
    'bal-oldal': 'Normál',
    'jobb-oldal': 'Normál',
    'fsz-hatul': 'Kedvezményes',
    erkely: 'Erkély',
    emelet: 'Erkély',
  },
  koncert: {
    'bal-paholy': 'VIP',
    'jobb-paholy': 'VIP',
    'parkett-elol': 'Prémium',
    'parkett-hatul': 'Normál',
    'bal-karzat': 'Karzat',
    'jobb-karzat': 'Karzat',
    'hatso-karzat': 'Karzat',
  },
}

type SeedEvent = {
  title: string
  category: 'színház' | 'koncert'
  description: string
  venue: keyof typeof ZONE_TIERS
  location: string
  prices: Record<string, number> // jegykategória → ár (Ft)
  shows: string[] // időpontok magyar idő szerint, időzóna-eltolással (+01:00 télen, +02:00 nyáron)
}

const EVENTS: SeedEvent[] = [
  {
    title: 'Rómeó és Júlia',
    category: 'színház',
    description:
      'Shakespeare örök szerelmi tragédiája új, modern díszletben. Két ellenséges család, két fiatal és egy szerelem, amelyért mindent kockára tesznek. Két felvonás, egy szünettel.',
    venue: 'nagyeloado',
    location: PANNON,
    prices: { Prémium: 8900, Normál: 6900, Kedvezményes: 4900, Erkély: 3900 },
    shows: ['2027-01-22T19:00:00+01:00', '2027-01-23T19:00:00+01:00'],
  },
  {
    title: 'Az ember tragédiája',
    category: 'színház',
    description:
      'Madách Imre drámai költeménye Ádám és Lucifer vándorútjáról a történelem korszakain át. Monumentális, látványos rendezés élő zenével.',
    venue: 'nagyeloado',
    location: PANNON,
    prices: { Prémium: 9500, Normál: 7500, Kedvezményes: 5500, Erkély: 4500 },
    shows: ['2027-02-12T18:00:00+01:00', '2027-02-26T18:00:00+01:00'],
  },
  {
    title: 'A kis herceg',
    category: 'színház',
    description:
      'Saint-Exupéry meséje bábokkal és élő zenével, hatéves kortól ajánljuk. Egy pilóta, egy rózsa és egy kisfiú, aki megtanítja, mi igazán fontos.',
    venue: 'kamara',
    location: HARSFA,
    prices: { Páholy: 4500, Prémium: 3900, Normál: 3200, Erkély: 2500 },
    shows: ['2027-03-07T10:30:00+01:00', '2027-03-07T15:00:00+01:00'],
  },
  {
    title: 'Liliom',
    category: 'színház',
    description:
      'Molnár Ferenc „külvárosi legendája” a ligeti hintáslegényről, aki a túlvilágról is visszatér egyetlen napra. Humor és fájdalom egy klasszikus magyar darabban.',
    venue: 'kamara',
    location: HARSFA,
    prices: { Páholy: 7900, Prémium: 6900, Normál: 5500, Erkély: 3900 },
    shows: ['2027-04-09T19:00:00+02:00', '2027-04-10T19:00:00+02:00'],
  },
  {
    title: 'Téli Jazz Est – Balaton Quartet',
    category: 'koncert',
    description:
      'Meghitt este jazz standardekkel és saját szerzeményekkel. A kvartett zongorán, bőgőn, dobon és szaxofonon játszik.',
    venue: 'koncert',
    location: SZIVARVANY,
    prices: { VIP: 12900, Prémium: 8900, Normál: 6500, Karzat: 4500 },
    shows: ['2027-01-30T20:00:00+01:00'],
  },
  {
    title: 'Pannon Szimfonikusok – Újévi gálakoncert',
    category: 'koncert',
    description:
      'Strauss-keringők, Brahms magyar táncai és operettslágerek egy ünnepi estén a teljes zenekarral és vendégszólistákkal.',
    venue: 'koncert',
    location: PANNON,
    prices: { VIP: 14900, Prémium: 11900, Normál: 8900, Karzat: 5900 },
    shows: ['2027-01-02T19:00:00+01:00', '2027-01-03T17:00:00+01:00'],
  },
  {
    title: 'Zalai Rockfesztivál – Akusztik',
    category: 'koncert',
    description:
      'Három helyi zenekar unplugged formában, ismert slágerekkel és új dalokkal, egy nyáresti koncerten a tóparton.',
    venue: 'koncert',
    location: TOPART,
    prices: { VIP: 9900, Prémium: 7900, Normál: 5900, Karzat: 3900 },
    shows: ['2027-05-15T18:00:00+02:00'],
  },
  {
    title: 'Filmzenék éjszakája',
    category: 'koncert',
    description:
      'A legismertebb mozis főtémák élő zenekari előadásban, a vásznon vetített képekkel. Ideális családi program.',
    venue: 'koncert',
    location: TOPART,
    prices: { VIP: 11900, Prémium: 8900, Normál: 6900, Karzat: 4500 },
    shows: ['2027-06-05T20:30:00+02:00'],
  },
]

async function main() {
  // Adatok törlése a tiszta kezdéshez.
  // A jegyek az előadások előtt törlődnek, mivel hivatkoznak az előadásra.
  await prisma.booking.deleteMany()
  await prisma.ticket.deleteMany()
  await prisma.show.deleteMany()
  await prisma.event.deleteMany()

  let showCount = 0
  let seatCount = 0

  for (const e of EVENTS) {
    const venue = getVenue(e.venue)
    if (!venue) throw new Error(`Ismeretlen nézőtér-sablon: ${e.venue}`)
    const tiers = ZONE_TIERS[e.venue]

    const event = await prisma.event.create({
      data: { title: e.title, description: e.description, category: e.category, imageUrl: null },
    })

    for (const time of e.shows) {
      const show = await prisma.show.create({
        data: { eventId: event.id, startTime: new Date(time), location: e.location, venue: venue.key },
      })

      // Egy szék egy jegy-rekord, ugyanúgy, mint az admin felületen létrehozott eseményeknél
      const tickets = venueSeats(venue).map((s) => {
        const tier = tiers[s.zoneId]
        const price = e.prices[tier]
        if (!tier || price === undefined) {
          throw new Error(`Hiányzó kategória vagy ár: ${e.title} / ${s.zoneName}`)
        }
        return {
          showId: show.id,
          seatNumber: `${s.zoneName} ${s.row}. sor ${s.seat}. szék`,
          price,
          status: 'FREE', // alapértelmezetten minden szék szabad
          section: s.zoneName,
          tier,
          col: 0,
          x: s.x,
          y: s.y,
        }
      })

      // Darabokban szúrjuk be, hogy a nagy termek se terheljék túl az adatbázist
      for (let i = 0; i < tickets.length; i += 500) {
        await prisma.ticket.createMany({ data: tickets.slice(i, i + 500) })
      }

      showCount++
      seatCount += tickets.length
    }
  }

  console.log(`Feltöltve: ${EVENTS.length} esemény, ${showCount} előadás, ${seatCount} szék.`)
}

main()
  .then(async () => {
    await prisma.$disconnect()
  })
  .catch(async (e) => {
    console.error(e)
    await prisma.$disconnect()
    process.exit(1)
  })