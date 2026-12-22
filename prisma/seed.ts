import { PrismaPg } from "@prisma/adapter-pg";
import {
  BookingStatus,
  NotificationType,
  PaymentAttemptStatus,
  PaymentStatus,
  PrismaClient,
  Role,
  SportType,
  TurfStatus,
} from "@prisma/client";
import bcrypt from "bcryptjs";
import dotenv from "dotenv";
import { Pool } from "pg";

dotenv.config({ quiet: true });

const connectionString = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
if (!connectionString) {
  console.error("Missing DIRECT_URL or DATABASE_URL for seeding.");
  process.exit(1);
}

const pool = new Pool({ connectionString });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

function utcDateOffset(daysOffset: number): Date {
  const now = new Date();
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + daysOffset),
  );
}

function formatDateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function buildSlotKey(turfId: string, date: Date, startHour: number): string {
  return `${turfId}:${formatDateKey(date)}:${startHour}`;
}

async function main(): Promise<void> {
  const adminPassword = process.env.SEED_ADMIN_PASSWORD || "Admin@123";
  const ownerPassword = process.env.SEED_OWNER_PASSWORD || "Owner@123";
  const playerPassword = process.env.SEED_PLAYER_PASSWORD || "Player@123";

  const [adminHash, ownerHash, playerHash] = await Promise.all([
    bcrypt.hash(adminPassword, 10),
    bcrypt.hash(ownerPassword, 10),
    bcrypt.hash(playerPassword, 10),
  ]);

  const userSeeds = [
    {
      name: "Tariqul Islam",
      email: "admin@pitchora.com",
      passwordHash: adminHash,
      role: Role.ADMIN,
      phone: "+8801711000001",
    },
    {
      name: "Mahmudul Hasan",
      email: "owner@pitchora.com",
      passwordHash: ownerHash,
      role: Role.TURF_OWNER,
      phone: "+8801711000002",
    },
    {
      name: "Rafiqul Alam",
      email: "rafiq.owner@pitchora.com",
      passwordHash: ownerHash,
      role: Role.TURF_OWNER,
      phone: "+8801711000003",
    },
    {
      name: "Nafis Rahman",
      email: "player@pitchora.com",
      passwordHash: playerHash,
      role: Role.PLAYER,
      phone: "+8801711000004",
    },
    {
      name: "Farhan Chowdhury",
      email: "farhan@pitchora.com",
      passwordHash: playerHash,
      role: Role.PLAYER,
      phone: "+8801711000005",
    },
    {
      name: "Sadia Afrin",
      email: "sadia@pitchora.com",
      passwordHash: playerHash,
      role: Role.PLAYER,
      phone: "+8801711000006",
    },
    {
      name: "Tanvir Ahmed",
      email: "tanvir@pitchora.com",
      passwordHash: playerHash,
      role: Role.PLAYER,
      phone: "+8801711000007",
    },
  ];

  const usersByEmail = new Map<string, { id: string; email: string; role: Role }>();

  for (const userData of userSeeds) {
    // update: {} preserves any user's updated password/profile if re-seeded
    const user = await prisma.user.upsert({
      where: { email: userData.email },
      update: {},
      create: userData,
      select: { id: true, email: true, role: true },
    });
    usersByEmail.set(user.email, user);
  }

  console.log("Seeded users (email | role):");
  for (const user of usersByEmail.values()) {
    console.log(`  - ${user.email} | ${user.role}`);
  }

  const demoAdmin = usersByEmail.get("admin@pitchora.com")!;
  const demoOwner = usersByEmail.get("owner@pitchora.com")!;
  const extraOwner = usersByEmail.get("rafiq.owner@pitchora.com")!;
  const demoPlayer = usersByEmail.get("player@pitchora.com")!;
  const farhan = usersByEmail.get("farhan@pitchora.com")!;
  const sadia = usersByEmail.get("sadia@pitchora.com")!;
  const tanvir = usersByEmail.get("tanvir@pitchora.com")!;

  const turfSeeds = [
    {
      ownerId: demoOwner.id,
      name: "Mirpur Turf Arena",
      slug: "mirpur-turf-arena",
      description:
        "FIFA-grade synthetic turf located near Mirpur 11 with bright LED floodlights for late-night 7v7 matches. Includes covered dugouts, chilled drinking water, and clean changing rooms.",
      sportType: SportType.FOOTBALL,
      area: "Mirpur",
      address: "Plot 14, Avenue 3, Mirpur 11, Dhaka",
      pricePerHour: 1800,
      openingHour: 6,
      closingHour: 24,
      amenities: ["Floodlights", "Drinking Water", "Changing Room", "Parking", "First Aid"],
      status: TurfStatus.APPROVED,
      rejectionReason: null,
    },
    {
      ownerId: demoOwner.id,
      name: "Uttara Green Pitch",
      slug: "uttara-green-pitch",
      description:
        "Spacious net-enclosed cricket and box-turf pitch in Uttara Sector 7 built for fast-paced tape-tennis games. Equipped with high-visibility netting and shaded player seating.",
      sportType: SportType.CRICKET,
      area: "Uttara",
      address: "Road 12, Sector 7, Uttara, Dhaka",
      pricePerHour: 2200,
      openingHour: 6,
      closingHour: 23,
      amenities: ["Floodlights", "Equipment Rental", "Washroom", "Parking", "Spectator Seating"],
      status: TurfStatus.APPROVED,
      rejectionReason: null,
    },
    {
      ownerId: demoOwner.id,
      name: "Dhanmondi Lakeview Court",
      slug: "dhanmondi-lakeview-court",
      description:
        "Premium multi-sport rooftop court overlooking Dhanmondi Lake, ideal for 5v5 football and weekend corporate tournaments. Shock-absorbing artificial grass keeps play comfortable on knees.",
      sportType: SportType.MULTI_SPORT,
      area: "Dhanmondi",
      address: "House 28, Road 9/A, Dhanmondi, Dhaka",
      pricePerHour: 2500,
      openingHour: 7,
      closingHour: 23,
      amenities: ["Floodlights", "Locker Room", "Cafe", "Drinking Water", "Wi-Fi"],
      status: TurfStatus.APPROVED,
      rejectionReason: null,
    },
    {
      ownerId: extraOwner.id,
      name: "Mohammadpur Smash Hub",
      slug: "mohammadpur-smash-hub",
      description:
        "Indoor wooden-matte badminton court in Mohammadpur with glare-free overhead lighting and proper ventilation. Great for evening doubles sessions and beginner coaching.",
      sportType: SportType.BADMINTON,
      area: "Mohammadpur",
      address: "Block C, Tajmahal Road, Mohammadpur, Dhaka",
      pricePerHour: 800,
      openingHour: 6,
      closingHour: 22,
      amenities: ["Indoor Court", "Ventilation", "Racket Rental", "Drinking Water", "Washroom"],
      status: TurfStatus.APPROVED,
      rejectionReason: null,
    },
    {
      ownerId: extraOwner.id,
      name: "Bashundhara Kickoff Zone",
      slug: "bashundhara-kickoff-zone",
      description:
        "Full-width 8v8 football turf in Bashundhara R/A designed for competitive university and club fixtures. Features drainage channels for rain-ready evening play.",
      sportType: SportType.FOOTBALL,
      area: "Bashundhara R/A",
      address: "Block G, Road 6, Bashundhara R/A, Dhaka",
      pricePerHour: 2400,
      openingHour: 7,
      closingHour: 23,
      amenities: ["Floodlights", "Parking", "Changing Room", "First Aid", "Bibs & Balls"],
      status: TurfStatus.APPROVED,
      rejectionReason: null,
    },
    {
      ownerId: demoOwner.id,
      name: "Badda Strikers Field",
      slug: "badda-strikers-field",
      description:
        "Accessible multi-sport neighborhood turf in Middle Badda supporting both 6v6 football and indoor cricket. Well-maintained turf carpet with affordable weekday slots.",
      sportType: SportType.MULTI_SPORT,
      area: "Badda",
      address: "Link Road, Middle Badda, Dhaka",
      pricePerHour: 1500,
      openingHour: 6,
      closingHour: 23,
      amenities: ["Floodlights", "Drinking Water", "Washroom", "Prayer Space"],
      status: TurfStatus.APPROVED,
      rejectionReason: null,
    },
    {
      ownerId: extraOwner.id,
      name: "Banani Rooftop Arena",
      slug: "banani-rooftop-arena",
      description:
        "Newly constructed 5v5 football turf atop a commercial building in Banani Road 11. Offers skyline views, perimeter safety netting, and dedicated changing pods.",
      sportType: SportType.FOOTBALL,
      area: "Banani",
      address: "Road 11, Block F, Banani, Dhaka",
      pricePerHour: 2500,
      openingHour: 8,
      closingHour: 23,
      amenities: ["Floodlights", "Locker Room", "Cafe", "Parking"],
      status: TurfStatus.PENDING,
      rejectionReason: null,
    },
    {
      ownerId: demoOwner.id,
      name: "Jatrabari Sports Complex",
      slug: "jatrabari-sports-complex",
      description:
        "Community box-cricket venue located near Jatrabari Chowrasta for evening knockout matches. Built with galvanized side cages and practice crease markings.",
      sportType: SportType.CRICKET,
      area: "Jatrabari",
      address: "Shaheed Faruque Road, Jatrabari, Dhaka",
      pricePerHour: 1200,
      openingHour: 6,
      closingHour: 22,
      amenities: ["Floodlights", "Drinking Water", "Parking"],
      status: TurfStatus.REJECTED,
      rejectionReason:
        "Submitted facility photos were unclear and floodlight safety clearance details were missing.",
    },
  ];

  const turfsBySlug = new Map<
    string,
    { id: string; slug: string; pricePerHour: number; ownerId: string }
  >();

  for (const turfData of turfSeeds) {
    const turf = await prisma.turf.upsert({
      where: { slug: turfData.slug },
      update: {},
      create: turfData,
      select: { id: true, slug: true, pricePerHour: true, ownerId: true },
    });
    turfsBySlug.set(turf.slug, turf);
  }

  const mirpur = turfsBySlug.get("mirpur-turf-arena")!;
  const uttara = turfsBySlug.get("uttara-green-pitch")!;
  const dhanmondi = turfsBySlug.get("dhanmondi-lakeview-court")!;
  const mohammadpur = turfsBySlug.get("mohammadpur-smash-hub")!;
  const bashundhara = turfsBySlug.get("bashundhara-kickoff-zone")!;
  const badda = turfsBySlug.get("badda-strikers-field")!;

  interface SeedBookingInput {
    key: string;
    playerId: string;
    turf: { id: string; pricePerHour: number };
    dayOffset: number;
    startHour: number;
    status: BookingStatus;
    paymentStatus: PaymentStatus;
    holdSlot: boolean;
    teamName?: string;
    note?: string;
    cancelReason?: string;
    paymentTxId?: string;
    paymentAttemptStatus?: PaymentAttemptStatus;
  }

  const bookingSeeds: SeedBookingInput[] = [
    // 5 COMPLETED + PAID bookings (4 belong to demoPlayer)
    {
      key: "completed-1",
      playerId: demoPlayer.id,
      turf: mirpur,
      dayOffset: -6,
      startHour: 20,
      status: BookingStatus.COMPLETED,
      paymentStatus: PaymentStatus.PAID,
      holdSlot: true,
      teamName: "Mirpur United",
      note: "Need 2 extra bibs at reception",
      paymentTxId: "PITCHORA-SEED-01",
      paymentAttemptStatus: PaymentAttemptStatus.SUCCESS,
    },
    {
      key: "completed-2",
      playerId: demoPlayer.id,
      turf: uttara,
      dayOffset: -5,
      startHour: 18,
      status: BookingStatus.COMPLETED,
      paymentStatus: PaymentStatus.PAID,
      holdSlot: true,
      teamName: "Uttara Strikers",
      paymentTxId: "PITCHORA-SEED-02",
      paymentAttemptStatus: PaymentAttemptStatus.SUCCESS,
    },
    {
      key: "completed-3",
      playerId: demoPlayer.id,
      turf: dhanmondi,
      dayOffset: -4,
      startHour: 19,
      status: BookingStatus.COMPLETED,
      paymentStatus: PaymentStatus.PAID,
      holdSlot: true,
      teamName: "Lakeview VII",
      paymentTxId: "PITCHORA-SEED-03",
      paymentAttemptStatus: PaymentAttemptStatus.SUCCESS,
    },
    {
      key: "completed-4",
      playerId: demoPlayer.id,
      turf: mohammadpur,
      dayOffset: -3,
      startHour: 17,
      status: BookingStatus.COMPLETED,
      paymentStatus: PaymentStatus.PAID,
      holdSlot: true,
      note: "Doubles badminton session",
      paymentTxId: "PITCHORA-SEED-04",
      paymentAttemptStatus: PaymentAttemptStatus.SUCCESS,
    },
    {
      key: "completed-5",
      playerId: farhan.id,
      turf: bashundhara,
      dayOffset: -2,
      startHour: 21,
      status: BookingStatus.COMPLETED,
      paymentStatus: PaymentStatus.PAID,
      holdSlot: true,
      teamName: "NSU Kickers",
      paymentTxId: "PITCHORA-SEED-05",
      paymentAttemptStatus: PaymentAttemptStatus.SUCCESS,
    },
    // 4 CONFIRMED + PAID upcoming bookings
    {
      key: "confirmed-1",
      playerId: demoPlayer.id,
      turf: mirpur,
      dayOffset: 0,
      startHour: 22,
      status: BookingStatus.CONFIRMED,
      paymentStatus: PaymentStatus.PAID,
      holdSlot: true,
      teamName: "Night Owls FC",
      paymentTxId: "PITCHORA-SEED-06",
      paymentAttemptStatus: PaymentAttemptStatus.SUCCESS,
    },
    {
      key: "confirmed-2",
      playerId: farhan.id,
      turf: badda,
      dayOffset: 1,
      startHour: 18,
      status: BookingStatus.CONFIRMED,
      paymentStatus: PaymentStatus.PAID,
      holdSlot: true,
      teamName: "Badda Blazers",
      paymentTxId: "PITCHORA-SEED-07",
      paymentAttemptStatus: PaymentAttemptStatus.SUCCESS,
    },
    {
      key: "confirmed-3",
      playerId: sadia.id,
      turf: dhanmondi,
      dayOffset: 2,
      startHour: 16,
      status: BookingStatus.CONFIRMED,
      paymentStatus: PaymentStatus.PAID,
      holdSlot: true,
      teamName: "Crescent Club",
      paymentTxId: "PITCHORA-SEED-08",
      paymentAttemptStatus: PaymentAttemptStatus.SUCCESS,
    },
    {
      key: "confirmed-4",
      playerId: tanvir.id,
      turf: uttara,
      dayOffset: 3,
      startHour: 20,
      status: BookingStatus.CONFIRMED,
      paymentStatus: PaymentStatus.PAID,
      holdSlot: true,
      teamName: "Sector 7 Royals",
      paymentTxId: "PITCHORA-SEED-09",
      paymentAttemptStatus: PaymentAttemptStatus.SUCCESS,
    },
    // 2 PENDING_APPROVAL bookings
    {
      key: "pending-1",
      playerId: demoPlayer.id,
      turf: bashundhara,
      dayOffset: 1,
      startHour: 20,
      status: BookingStatus.PENDING_APPROVAL,
      paymentStatus: PaymentStatus.UNPAID,
      holdSlot: true,
      teamName: "Dhaka Rovers",
      note: "Friendly match, 14 players",
    },
    {
      key: "pending-2",
      playerId: sadia.id,
      turf: mirpur,
      dayOffset: 4,
      startHour: 19,
      status: BookingStatus.PENDING_APPROVAL,
      paymentStatus: PaymentStatus.UNPAID,
      holdSlot: true,
      teamName: "Mirpur Dynamos",
    },
    // 1 APPROVED + UNPAID booking (with 1 FAILED payment attempt)
    {
      key: "approved-unpaid-1",
      playerId: tanvir.id,
      turf: badda,
      dayOffset: 2,
      startHour: 19,
      status: BookingStatus.APPROVED,
      paymentStatus: PaymentStatus.UNPAID,
      holdSlot: true,
      teamName: "East End FC",
      paymentTxId: "PITCHORA-SEED-10",
      paymentAttemptStatus: PaymentAttemptStatus.FAILED,
    },
    // 1 CANCELLED booking (slotKey NULL)
    {
      key: "cancelled-1",
      playerId: farhan.id,
      turf: uttara,
      dayOffset: 5,
      startHour: 17,
      status: BookingStatus.CANCELLED,
      paymentStatus: PaymentStatus.UNPAID,
      holdSlot: false,
      teamName: "Uttara XI",
      cancelReason: "Two squad players unavailable due to exam schedule.",
    },
    // 1 REJECTED booking (slotKey NULL)
    {
      key: "rejected-1",
      playerId: tanvir.id,
      turf: dhanmondi,
      dayOffset: 6,
      startHour: 21,
      status: BookingStatus.REJECTED,
      paymentStatus: PaymentStatus.UNPAID,
      holdSlot: false,
      teamName: "Weekend Warriors",
      cancelReason: "Private corporate league maintenance window.",
    },
  ];

  const bookingsByKey = new Map<string, { id: string; totalPrice: number }>();

  for (const item of bookingSeeds) {
    const bookingDate = utcDateOffset(item.dayOffset);
    const slotKey = item.holdSlot
      ? buildSlotKey(item.turf.id, bookingDate, item.startHour)
      : null;

    const approvedAt =
      item.status === BookingStatus.APPROVED ||
      item.status === BookingStatus.CONFIRMED ||
      item.status === BookingStatus.COMPLETED
        ? new Date(bookingDate.getTime() - 12 * 3600 * 1000)
        : null;

    const completedAt =
      item.status === BookingStatus.COMPLETED
        ? new Date(bookingDate.getTime() + (item.startHour + 1) * 3600 * 1000)
        : null;

    const cancelledAt =
      item.status === BookingStatus.CANCELLED ? new Date() : null;

    const holdExpiresAt =
      item.status === BookingStatus.APPROVED
        ? new Date(Date.now() + 2 * 3600 * 1000)
        : null;

    let booking: { id: string; totalPrice: number };

    if (slotKey) {
      booking = await prisma.booking.upsert({
        where: { slotKey },
        update: {},
        create: {
          playerId: item.playerId,
          turfId: item.turf.id,
          bookingDate,
          startHour: item.startHour,
          endHour: item.startHour + 1,
          pricePerHour: item.turf.pricePerHour,
          totalPrice: item.turf.pricePerHour,
          status: item.status,
          paymentStatus: item.paymentStatus,
          slotKey,
          teamName: item.teamName ?? null,
          note: item.note ?? null,
          holdExpiresAt,
          approvedAt,
          cancelledAt,
          completedAt,
          cancelReason: item.cancelReason ?? null,
        },
        select: { id: true, totalPrice: true },
      });
    } else {
      // Released slots have slotKey = NULL, so deduplicate by natural booking tuple
      const existing = await prisma.booking.findFirst({
        where: {
          playerId: item.playerId,
          turfId: item.turf.id,
          startHour: item.startHour,
          status: item.status,
          slotKey: null,
        },
        select: { id: true, totalPrice: true },
      });

      booking =
        existing ??
        (await prisma.booking.create({
          data: {
            playerId: item.playerId,
            turfId: item.turf.id,
            bookingDate,
            startHour: item.startHour,
            endHour: item.startHour + 1,
            pricePerHour: item.turf.pricePerHour,
            totalPrice: item.turf.pricePerHour,
            status: item.status,
            paymentStatus: item.paymentStatus,
            slotKey: null,
            teamName: item.teamName ?? null,
            note: item.note ?? null,
            cancelledAt,
            cancelReason: item.cancelReason ?? null,
          },
          select: { id: true, totalPrice: true },
        }));
    }

    bookingsByKey.set(item.key, booking);

    if (item.paymentTxId && item.paymentAttemptStatus) {
      const isSuccess = item.paymentAttemptStatus === PaymentAttemptStatus.SUCCESS;
      await prisma.payment.upsert({
        where: { transactionId: item.paymentTxId },
        update: {},
        create: {
          bookingId: booking.id,
          provider: "SSLCOMMERZ",
          transactionId: item.paymentTxId,
          amount: booking.totalPrice,
          status: item.paymentAttemptStatus,
          paidAt: isSuccess ? new Date() : null,
          gatewayResponse: {
            tran_id: item.paymentTxId,
            status: isSuccess ? "VALID" : "FAILED",
            currency: "BDT",
            amount: String(booking.totalPrice),
          },
        },
      });
    }
  }

  // 6 Reviews: 5 linked to completed bookings + 1 from Sadia on an approved turf
  const reviewSeeds = [
    {
      playerId: demoPlayer.id,
      turfId: mirpur.id,
      bookingId: bookingsByKey.get("completed-1")!.id,
      rating: 5,
      comment: "Turf quality darun chilo, lights o khub bright. Late night slot e kono problem hoy nai.",
    },
    {
      playerId: demoPlayer.id,
      turfId: uttara.id,
      bookingId: bookingsByKey.get("completed-2")!.id,
      rating: 4,
      comment: "Cricket pitch bounce valo, parking space ektu tight peak hour e.",
    },
    {
      playerId: demoPlayer.id,
      turfId: dhanmondi.id,
      bookingId: bookingsByKey.get("completed-3")!.id,
      rating: 5,
      comment: "Rooftop breeze ar lake view osthir! Management khub cooperative.",
    },
    {
      playerId: demoPlayer.id,
      turfId: mohammadpur.id,
      bookingId: bookingsByKey.get("completed-4")!.id,
      rating: 3,
      comment: "Court surface okay ache, kintu evening e ventilation aro better hote parto.",
    },
    {
      playerId: farhan.id,
      turfId: bashundhara.id,
      bookingId: bookingsByKey.get("completed-5")!.id,
      rating: 5,
      comment: "Best 8v8 turf around Bashundhara. Drainage worked great even after light rain.",
    },
    {
      playerId: sadia.id,
      turfId: badda.id,
      bookingId: null,
      rating: 4,
      comment: "Budget friendly turf for weekly practice, easy booking process.",
    },
  ];

  for (const review of reviewSeeds) {
    await prisma.review.upsert({
      where: {
        playerId_turfId: {
          playerId: review.playerId,
          turfId: review.turfId,
        },
      },
      update: {},
      create: review,
    });
  }

  // Wishlist: demo player wishlists 2 approved turfs
  for (const turf of [dhanmondi, bashundhara]) {
    await prisma.wishlist.upsert({
      where: {
        userId_turfId: {
          userId: demoPlayer.id,
          turfId: turf.id,
        },
      },
      update: {},
      create: {
        userId: demoPlayer.id,
        turfId: turf.id,
      },
    });
  }

  // Notifications across demo owner, demo player, and demo admin
  const notificationSeeds = [
    {
      userId: demoOwner.id,
      type: NotificationType.BOOKING_REQUEST,
      title: "New booking request at Mirpur Turf Arena",
      message: "Sadia Afrin requested the 7:00 PM slot for Mirpur Dynamos.",
      link: "/dashboard/owner/bookings",
      isRead: false,
    },
    {
      userId: demoOwner.id,
      type: NotificationType.PAYMENT_SUCCESS,
      title: "Booking payment confirmed",
      message: "Nafis Rahman paid 1,800 BDT for tonight's 10:00 PM slot at Mirpur Turf Arena.",
      link: "/dashboard/owner/bookings",
      isRead: true,
    },
    {
      userId: demoPlayer.id,
      type: NotificationType.BOOKING_APPROVED,
      title: "Slot confirmed at Mirpur Turf Arena",
      message: "Your 10:00 PM booking for Night Owls FC is confirmed and ready for kickoff.",
      link: "/dashboard/player/bookings",
      isRead: false,
    },
    {
      userId: demoPlayer.id,
      type: NotificationType.PAYMENT_SUCCESS,
      title: "Payment receipt for PITCHORA-SEED-06",
      message: "Your payment of 1,800 BDT via SSLCommerz has been verified.",
      link: "/dashboard/player/bookings",
      isRead: true,
    },
    {
      userId: demoAdmin.id,
      type: NotificationType.GENERAL,
      title: "New turf awaiting approval",
      message: "Banani Rooftop Arena has been submitted for verification.",
      link: "/dashboard/admin/turfs",
      isRead: false,
    },
  ];

  for (const notification of notificationSeeds) {
    const existing = await prisma.notification.findFirst({
      where: {
        userId: notification.userId,
        type: notification.type,
        title: notification.title,
      },
      select: { id: true },
    });

    if (!existing) {
      await prisma.notification.create({ data: notification });
    }
  }

  const [
    userCount,
    turfCount,
    bookingCount,
    paymentCount,
    reviewCount,
    wishlistCount,
    notificationCount,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.turf.count(),
    prisma.booking.count(),
    prisma.payment.count(),
    prisma.review.count(),
    prisma.wishlist.count(),
    prisma.notification.count(),
  ]);

  console.log("Table counts:", {
    users: userCount,
    turfs: turfCount,
    bookings: bookingCount,
    payments: paymentCount,
    reviews: reviewCount,
    wishlist: wishlistCount,
    notifications: notificationCount,
  });
}

main()
  .catch((error) => {
    console.error("Seed failed:", error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
    await pool.end();
  });
