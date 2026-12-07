import { Prisma } from '@prisma/client';

// Ki mondta le a foglalást
export type CancelledBy = 'VISITOR' | 'ADMIN' | 'EVENT_DELETED';

// A lemondott foglalás adatai, lemondáskor elmentve. A székek lemondáskor felszabadulnak,
// ezért a foglalás tartalmát itt őrizzük meg a visszakövethetőséghez.
export type BookingSnapshot = {
  eventTitle: string;
  startTime: string; // ISO formátumú dátum
  location: string;
  seats: { label: string; price: number }[];
  total: number;
};

// A lemondás okának magyar felirata
export function cancelledByLabel(by: string | null) {
  if (by === 'VISITOR') return 'látogató által lemondva';
  if (by === 'ADMIN') return 'admin által lemondva';
  if (by === 'EVENT_DELETED') return 'az esemény törlésre került';
  return 'ismeretlen';
}

// A mentett adatok visszaolvasása (hibás vagy hiányzó adatnál null)
export function parseSnapshot(text: string): BookingSnapshot | null {
  if (!text) return null;
  try {
    const data = JSON.parse(text) as BookingSnapshot;
    if (!Array.isArray(data.seats)) return null;
    return data;
  } catch {
    return null;
  }
}

// A foglalás lemondása. Tranzakción belül kell hívni:
//   await prisma.$transaction((tx) => cancelBookingTx(tx, id, 'ADMIN'));
// Lépések: a foglalás adatainak elmentése, a székek felszabadítása, a foglalás "lemondott" státuszba tétele.
// Visszaadja, hogy történt-e lemondás (false, ha a foglalás nem létezik vagy már le van mondva,
// így a kétszeri lemondás nem okoz hibát).
export async function cancelBookingTx(
  tx: Prisma.TransactionClient,
  bookingId: string,
  by: CancelledBy
) {
  const booking = await tx.booking.findUnique({
    where: { id: bookingId },
    include: {
      tickets: {
        orderBy: { seatNumber: 'asc' },
        include: { show: { include: { event: true } } },
      },
    },
  });
  if (!booking || booking.status !== 'CONFIRMED') return false;

  // Egy foglalás egy előadásra szól, elég az első jegy előadását venni
  const show = booking.tickets[0]?.show;
  const snapshot: BookingSnapshot = {
    eventTitle: show?.event.title ?? '',
    startTime: show ? show.startTime.toISOString() : '',
    location: show?.location ?? '',
    seats: booking.tickets.map((t) => ({ label: t.seatNumber, price: t.price })),
    total: booking.tickets.reduce((sum, t) => sum + t.price, 0),
  };

  // A székek újra szabadok és foglalhatók
  await tx.ticket.updateMany({
    where: { bookingId },
    data: { status: 'FREE', bookingId: null },
  });

  // A foglalás megmarad, "lemondott" státusszal
  await tx.booking.update({
    where: { id: bookingId },
    data: {
      status: 'CANCELLED',
      cancelledAt: new Date(),
      cancelledBy: by,
      snapshot: JSON.stringify(snapshot),
    },
  });

  return true;
}