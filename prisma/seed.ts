import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

// Egyszerű mintaadat feltöltő script.
// Futtatás: npx prisma db seed
// Törli a meglévő eseményeket, előadásokat és jegyeket, majd újra létrehoz egy alap mintaeseményt.

async function main() {
  
  // Adatok törlése a tiszta kezdéshez.
  // Fontos hogy a jegyek az előadások előtt törlődjenek, mivel hivatkoznak az előadásra.
  await prisma.booking.deleteMany()
  await prisma.ticket.deleteMany()
  await prisma.show.deleteMany()
  await prisma.event.deleteMany()

  // Minta színházi előadás létrehozása egy előadási időponttal.
  const event = await prisma.event.create({
    data: {
      title: 'A Képzelt Beteg',
      description: 'Molière híres klasszikus vígjátéka két felvonásban.',
      category: 'színház',
      shows: {
        create: [
          {
            startTime: new Date('2026-11-15T19:00:00Z'),
            location: 'Nagyszínpad',
          },
        ],
      },
    },

    // Visszakéri az előadást, mert az azonosítója kell a jegyek létrehozásához.
    include: {
      shows: true,
    },
  })

  const showId = event.shows[0].id

  // Minta ülőhelyek.
  // 12 darab szék/jegy generálása az előadáshoz (A1-A6, B1-B6).
  // Egy szék egy jegy rekord, a státusza dönti el, hogy szabad vagy foglalt.
  const rows = ['A', 'B']
  const seatsPerRow = 6
  const ticketsData = []

  for (const row of rows) {
    for (let i = 1; i <= seatsPerRow; i++) {
      ticketsData.push({
        showId: showId,
        seatNumber: `${row}${i}`,
        price: 4500,
        status: 'FREE', // Alapértelmezetten minden szék szabad.
      })
    }
  }

  // Egyetlen lekérdezéssel hozza létre az összes jegyet.
  await prisma.ticket.createMany({
    data: ticketsData,
  })

  console.log('Minta esemény, előadás és 12 db ülőhely sikeresen feltöltve!')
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