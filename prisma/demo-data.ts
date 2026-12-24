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
  UserStatus,
} from "@prisma/client";
import bcrypt from "bcryptjs";
import { v2 as cloudinary } from "cloudinary";
import dotenv from "dotenv";
import { Pool } from "pg";

dotenv.config({ quiet: true });

const connectionString = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
if (!connectionString) {
  console.error("Missing DIRECT_URL or DATABASE_URL.");
  process.exit(1);
}

const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
const cloudKey = process.env.CLOUDINARY_API_KEY?.trim();
const cloudSecret = process.env.CLOUDINARY_API_SECRET?.trim();
if (!cloudName || !cloudKey || !cloudSecret) {
  console.error(
    "Missing Cloudinary credentials (CLOUDINARY_CLOUD_NAME/API_KEY/API_SECRET). Stopping without inserting hotlinks.",
  );
  process.exit(1);
}

cloudinary.config({
  cloud_name: cloudName,
  api_key: cloudKey,
  api_secret: cloudSecret,
});

const pool = new Pool({ connectionString });
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

// Anchored to Asia/Dhaka date helpers so repeated runs never create drifting slotKeys
function dhakaDateAt(ymd: string): Date {
  return new Date(`${ymd}T00:00:00.000Z`);
}

function dhakaTimestamp(ymd: string, hour: number, minute = 0): Date {
  const hh = String(hour).padStart(2, "0");
  const mm = String(minute).padStart(2, "0");
  return new Date(`${ymd}T${hh}:${mm}:00+06:00`);
}

function formatDhakaYmd(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function addDaysYmd(baseYmd: string, offsetDays: number): string {
  const d = new Date(`${baseYmd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

function buildSlotKey(turfId: string, ymd: string, startHour: number): string {
  return `${turfId}:${ymd}:${startHour}`;
}

async function fetchImageBuffer(url: string): Promise<Buffer> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) {
      throw new Error(`Image fetch failed (${res.status}) for ${url}`);
    }
    const ct = res.headers.get("content-type") ?? "";
    if (!ct.startsWith("image/")) {
      throw new Error(`Non-image content-type (${ct}) for ${url}`);
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 2000) {
      throw new Error(`Unexpected tiny image (${buf.length} bytes) for ${url}`);
    }
    return buf;
  } finally {
    clearTimeout(timer);
  }
}

async function uploadToCloudinary(
  sourceUrl: string,
  folder: string,
  publicId: string,
): Promise<{ url: string; publicId: string }> {
  const buffer = await fetchImageBuffer(sourceUrl);
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder,
        public_id: publicId,
        overwrite: true,
        resource_type: "image",
      },
      (err, result) => {
        if (err || !result?.secure_url || !result.public_id) {
          reject(err ?? new Error(`Cloudinary upload failed for ${folder}/${publicId}`));
          return;
        }
        resolve({ url: result.secure_url, publicId: result.public_id });
      },
    );
    stream.end(buffer);
  });
}

function pexelsTurf(id: number, slugName?: string): string {
  if (slugName) {
    return `https://images.pexels.com/photos/${id}/${slugName}-${id}.jpeg?auto=compress&cs=tinysrgb&w=1200`;
  }
  return `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&w=1200`;
}

function pexelsAvatar(id: number): string {
  return `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&w=400`;
}

const SPORT_GALLERIES: Record<SportType, string[]> = {
  FOOTBALL: [
    pexelsTurf(1646735),
    pexelsTurf(33210166),
    pexelsTurf(29920213),
    pexelsTurf(186239),
  ],
  CRICKET: [
    pexelsTurf(30719566),
    pexelsTurf(31723741),
    pexelsTurf(19714741),
    pexelsTurf(30401064),
  ],
  BADMINTON: [
    pexelsTurf(35300321),
    pexelsTurf(35647228),
    pexelsTurf(4931355),
    pexelsTurf(19902436),
  ],
  MULTI_SPORT: [
    pexelsTurf(32099033),
    pexelsTurf(14690053),
    pexelsTurf(47343, "the-ball-stadion-horn-corner"),
    pexelsTurf(39222204),
  ],
};

async function cleanupStaleTestRows(): Promise<void> {
  const staleUsers = await prisma.user.findMany({
    where: {
      OR: [
        { email: { startsWith: "audit." } },
        { email: { startsWith: "pitchora.step" } },
        { email: { endsWith: "@indoroot.com" } },
        { email: { endsWith: "@getslabel.com" } },
        { email: { endsWith: "@konceptuel.com" } },
        { email: { contains: "chapmangreenleaf" } },
      ],
    },
    select: { id: true, email: true },
  });

  if (staleUsers.length > 0) {
    const ids = staleUsers.map((u) => u.id);
    await prisma.payment.deleteMany({ where: { booking: { playerId: { in: ids } } } });
    await prisma.review.deleteMany({ where: { playerId: { in: ids } } });
    await prisma.wishlist.deleteMany({ where: { userId: { in: ids } } });
    await prisma.notification.deleteMany({ where: { userId: { in: ids } } });
    await prisma.booking.deleteMany({ where: { playerId: { in: ids } } });
    await prisma.turf.deleteMany({ where: { ownerId: { in: ids } } });
    const delU = await prisma.user.deleteMany({ where: { id: { in: ids } } });
    console.log(`Cleaned ${delU.count} stale test user(s).`);
  }

  const staleTurfs = await prisma.turf.findMany({
    where: {
      OR: [
        { slug: "purnendu-sarkar" },
        { name: { startsWith: "Audit " } },
        { name: { startsWith: "Cloudinary Probe" } },
      ],
    },
    select: { id: true },
  });
  if (staleTurfs.length > 0) {
    const tIds = staleTurfs.map((t) => t.id);
    await prisma.payment.deleteMany({ where: { booking: { turfId: { in: tIds } } } });
    await prisma.booking.deleteMany({ where: { turfId: { in: tIds } } });
    await prisma.turf.deleteMany({ where: { id: { in: tIds } } });
    console.log(`Cleaned ${staleTurfs.length} stale test turf(s).`);
  }
}

interface UserSeedDef {
  key: string;
  name: string;
  email: string;
  password: string;
  role: Role;
  phone: string;
  avatarSourceUrl: string;
  isHero?: boolean;
  daysAgo?: number;
}

interface TurfSeedDef {
  name: string;
  slug: string;
  ownerEmail: string;
  sportType: SportType;
  area: string;
  address: string;
  pricePerHour: number;
  openingHour: number;
  closingHour: number;
  status: TurfStatus;
  rejectionReason?: string;
  description: string;
  amenities: string[];
  photoUrls: string[];
  daysAgo: number;
}

async function main(): Promise<void> {
  // Connectivity guard for Cloudinary before writing demo data
  await cloudinary.api.ping();
  console.log("Cloudinary ping OK.");

  await cleanupStaleTestRows();

  const todayYmd = formatDhakaYmd(new Date());
  const d = (offset: number) => addDaysYmd(todayYmd, offset);

  const userDefs: UserSeedDef[] = [
    // 3 Hero Accounts (Owner-provided)
    {
      key: "hero-admin",
      name: "Purnendu Sarkar",
      email: "dsr102.purnendu@gmail.com",
      password: process.env.HERO_ADMIN_PASSWORD || "HeroAdmin@123",
      role: Role.ADMIN,
      phone: "+8801711223301",
      avatarSourceUrl: pexelsAvatar(2379004),
      isHero: true,
      daysAgo: 21,
    },
    {
      key: "hero-owner",
      name: "Purnendu Sarker",
      email: "hellopurnendusarkar590@gmail.com",
      password: process.env.HERO_OWNER_PASSWORD || "HeroOwner@123",
      role: Role.TURF_OWNER,
      phone: "+8801711223302",
      avatarSourceUrl: pexelsAvatar(2182970),
      isHero: true,
      daysAgo: 20,
    },
    {
      key: "hero-player",
      name: "Saikat Rahman",
      email: "saikat21112@gmail.com",
      password: process.env.HERO_PLAYER_PASSWORD || "HeroPlayer@123",
      role: Role.PLAYER,
      phone: "+8801711223303",
      avatarSourceUrl: pexelsAvatar(1222271),
      isHero: true,
      daysAgo: 19,
    },
    // Supporting Admins & Turf Owners
    {
      key: "admin-tariqul",
      name: "Tariqul Islam",
      email: "admin@pitchora.com",
      password: process.env.SEED_ADMIN_PASSWORD || "Admin@123",
      role: Role.ADMIN,
      phone: "+8801711000001",
      avatarSourceUrl: pexelsAvatar(220453),
      daysAgo: 28,
    },
    {
      key: "owner-mahmudul",
      name: "Mahmudul Hasan",
      email: "owner@pitchora.com",
      password: process.env.SEED_OWNER_PASSWORD || "Owner@123",
      role: Role.TURF_OWNER,
      phone: "+8801711000002",
      avatarSourceUrl: pexelsAvatar(614810),
      daysAgo: 26,
    },
    {
      key: "owner-rafiq",
      name: "Rafiqul Alam",
      email: "rafiq.owner@pitchora.com",
      password: process.env.SEED_OWNER_PASSWORD || "Owner@123",
      role: Role.TURF_OWNER,
      phone: "+8801711000003",
      avatarSourceUrl: pexelsAvatar(91227),
      daysAgo: 24,
    },
    {
      key: "owner-shafiq",
      name: "Shafiqur Rahman",
      email: "shafiq.owner@pitchora.com",
      password: process.env.SEED_OWNER_PASSWORD || "Owner@123",
      role: Role.TURF_OWNER,
      phone: "+8801812334401",
      avatarSourceUrl: pexelsAvatar(1516680),
      daysAgo: 17,
    },
    {
      key: "owner-imran",
      name: "Imran Hossain",
      email: "imran.owner@pitchora.com",
      password: process.env.SEED_OWNER_PASSWORD || "Owner@123",
      role: Role.TURF_OWNER,
      phone: "+8801812334402",
      avatarSourceUrl: pexelsAvatar(1681010),
      daysAgo: 15,
    },
    {
      key: "owner-faria",
      name: "Faria Sultana",
      email: "faria.owner@pitchora.com",
      password: process.env.SEED_OWNER_PASSWORD || "Owner@123",
      role: Role.TURF_OWNER,
      phone: "+8801912334403",
      avatarSourceUrl: pexelsAvatar(774909),
      daysAgo: 14,
    },
    // Supporting Players
    {
      key: "player-nafis",
      name: "Nafis Rahman",
      email: "player@pitchora.com",
      password: process.env.SEED_PLAYER_PASSWORD || "Player@123",
      role: Role.PLAYER,
      phone: "+8801711000004",
      avatarSourceUrl: pexelsAvatar(1043471),
      daysAgo: 22,
    },
    {
      key: "player-farhan",
      name: "Farhan Chowdhury",
      email: "farhan@pitchora.com",
      password: process.env.SEED_PLAYER_PASSWORD || "Player@123",
      role: Role.PLAYER,
      phone: "+8801711000005",
      avatarSourceUrl: pexelsAvatar(1040880),
      daysAgo: 18,
    },
    {
      key: "player-sadia",
      name: "Sadia Afrin",
      email: "sadia@pitchora.com",
      password: process.env.SEED_PLAYER_PASSWORD || "Player@123",
      role: Role.PLAYER,
      phone: "+8801711000006",
      avatarSourceUrl: pexelsAvatar(733872),
      daysAgo: 16,
    },
    {
      key: "player-tanvir",
      name: "Tanvir Ahmed",
      email: "tanvir@pitchora.com",
      password: process.env.SEED_PLAYER_PASSWORD || "Player@123",
      role: Role.PLAYER,
      phone: "+8801711000007",
      avatarSourceUrl: pexelsAvatar(3777943),
      daysAgo: 15,
    },
    {
      key: "player-mehedi",
      name: "Mehedi Hasan",
      email: "mehedi.player@pitchora.com",
      password: process.env.SEED_PLAYER_PASSWORD || "Player@123",
      role: Role.PLAYER,
      phone: "+8801612445501",
      avatarSourceUrl: pexelsAvatar(2379005),
      daysAgo: 12,
    },
    {
      key: "player-nusrat",
      name: "Nusrat Jahan",
      email: "nusrat.player@pitchora.com",
      password: process.env.SEED_PLAYER_PASSWORD || "Player@123",
      role: Role.PLAYER,
      phone: "+8801612445502",
      avatarSourceUrl: pexelsAvatar(1239291),
      daysAgo: 11,
    },
    {
      key: "player-rakibul",
      name: "Rakibul Islam",
      email: "rakibul.player@pitchora.com",
      password: process.env.SEED_PLAYER_PASSWORD || "Player@123",
      role: Role.PLAYER,
      phone: "+8801612445503",
      avatarSourceUrl: pexelsAvatar(1674752),
      daysAgo: 9,
    },
    {
      key: "player-tasnim",
      name: "Tasnim Tabassum",
      email: "tasnim.player@pitchora.com",
      password: process.env.SEED_PLAYER_PASSWORD || "Player@123",
      role: Role.PLAYER,
      phone: "+8801512445504",
      avatarSourceUrl: pexelsAvatar(415829),
      daysAgo: 8,
    },
    {
      key: "player-zayed",
      name: "Zayed Khan",
      email: "zayed.player@pitchora.com",
      password: process.env.SEED_PLAYER_PASSWORD || "Player@123",
      role: Role.PLAYER,
      phone: "+8801512445505",
      avatarSourceUrl: pexelsAvatar(1181686),
      daysAgo: 6,
    },
    {
      key: "player-labiba",
      name: "Labiba Karim",
      email: "labiba.player@pitchora.com",
      password: process.env.SEED_PLAYER_PASSWORD || "Player@123",
      role: Role.PLAYER,
      phone: "+8801912445506",
      avatarSourceUrl: pexelsAvatar(774909),
      daysAgo: 5,
    },
  ];

  const usersByEmail = new Map<string, { id: string; email: string; name: string; role: Role }>();

  for (const def of userDefs) {
    const existing = await prisma.user.findUnique({
      where: { email: def.email },
      select: { id: true, avatarUrl: true },
    });

    let avatarUrl = existing?.avatarUrl ?? null;
    if (!avatarUrl || !avatarUrl.startsWith("https://res.cloudinary.com/")) {
      const uploaded = await uploadToCloudinary(
        def.avatarSourceUrl,
        "pitchora/avatars",
        def.key,
      );
      avatarUrl = uploaded.url;
    }

    const passwordHash = await bcrypt.hash(def.password, 10);

    const user = await prisma.user.upsert({
      where: { email: def.email },
      update: def.isHero
        ? {
            name: def.name,
            phone: def.phone,
            role: def.role,
            status: UserStatus.ACTIVE,
            passwordHash,
            avatarUrl,
          }
        : {
            avatarUrl,
            phone: def.phone,
          },
      create: {
        name: def.name,
        email: def.email,
        passwordHash,
        role: def.role,
        status: UserStatus.ACTIVE,
        phone: def.phone,
        avatarUrl,
        createdAt: dhakaTimestamp(d(-def.daysAgo!), 10),
      },
      select: { id: true, email: true, name: true, role: true },
    });

    usersByEmail.set(user.email, user);
  }

  // Hero Owner owns 5 approved venues + 1 pending venue; supporting owners own the rest (15 total turfs)
  const heroOwnerEmail = "hellopurnendusarkar590@gmail.com";
  const heroPlayerEmail = "saikat21112@gmail.com";
  const heroAdminEmail = "dsr102.purnendu@gmail.com";

  const turfDefs: TurfSeedDef[] = [
    {
      name: "Gulshan Elite Pitch",
      slug: "gulshan-elite-pitch",
      ownerEmail: heroOwnerEmail,
      sportType: SportType.FOOTBALL,
      area: "Gulshan",
      address: "Road 71, Gulshan 2, Dhaka 1212",
      pricePerHour: 3000,
      openingHour: 6,
      closingHour: 24,
      status: TurfStatus.APPROVED,
      description:
        "FIFA-grade 7v7 artificial turf in Gulshan 2 featuring glare-free LED stadium floodlights, shaded player dugouts, chilled hydration station, and dedicated basement parking.",
      amenities: ["Floodlights", "Parking", "Changing Room", "Drinking Water", "Washroom", "First Aid"],
      photoUrls: [
        SPORT_GALLERIES.FOOTBALL[0]!,
        SPORT_GALLERIES.FOOTBALL[1]!,
        SPORT_GALLERIES.FOOTBALL[3]!,
      ],
      daysAgo: 18,
    },
    {
      name: "Banani Crown Futsal",
      slug: "banani-crown-futsal",
      ownerEmail: heroOwnerEmail,
      sportType: SportType.MULTI_SPORT,
      area: "Banani",
      address: "Road 11, Block F, Banani, Dhaka 1213",
      pricePerHour: 2600,
      openingHour: 7,
      closingHour: 23,
      status: TurfStatus.APPROVED,
      description:
        "Prime Banani Road 11 multi-sport cage built with shock-absorbing synthetic turf, 360-degree safety netting, team scoreboard, and cafe lounge overlooking the court.",
      amenities: ["Floodlights", "Lounge", "Changing Room", "Drinking Water", "Locker"],
      photoUrls: [
        SPORT_GALLERIES.MULTI_SPORT[1]!,
        SPORT_GALLERIES.MULTI_SPORT[0]!,
        SPORT_GALLERIES.FOOTBALL[2]!,
      ],
      daysAgo: 17,
    },
    {
      name: "Dhanmondi Lakeview Court",
      slug: "dhanmondi-lakeview-court",
      ownerEmail: heroOwnerEmail,
      sportType: SportType.MULTI_SPORT,
      area: "Dhanmondi",
      address: "Road 8/A, Near Dhanmondi Lake, Dhaka 1209",
      pricePerHour: 2500,
      openingHour: 6,
      closingHour: 23,
      status: TurfStatus.APPROVED,
      description:
        "Multi-sport rooftop venue beside Dhanmondi Lake configured for quick switchovers between 5v5 football and evening box cricket with crisp lakeside breeze.",
      amenities: ["Rooftop View", "Floodlights", "Washroom", "Drinking Water", "Gallery"],
      photoUrls: [
        SPORT_GALLERIES.MULTI_SPORT[2]!,
        SPORT_GALLERIES.MULTI_SPORT[3]!,
        SPORT_GALLERIES.FOOTBALL[1]!,
      ],
      daysAgo: 16,
    },
    {
      name: "Mirpur Turf Arena",
      slug: "mirpur-turf-arena",
      ownerEmail: heroOwnerEmail,
      sportType: SportType.FOOTBALL,
      area: "Mirpur",
      address: "Plot 14, Section 11 Main Road, Mirpur, Dhaka 1216",
      pricePerHour: 1800,
      openingHour: 6,
      closingHour: 23,
      status: TurfStatus.APPROVED,
      description:
        "High-density synthetic 6v6 football turf in Mirpur 11 with FIFA-spec grass pile, stadium LED floodlights, shaded benches, and match bibs included.",
      amenities: ["Floodlights", "Parking", "Drinking Water", "Changing Room", "First Aid"],
      photoUrls: [
        SPORT_GALLERIES.FOOTBALL[2]!,
        SPORT_GALLERIES.FOOTBALL[0]!,
        SPORT_GALLERIES.FOOTBALL[3]!,
      ],
      daysAgo: 15,
    },
    {
      name: "Lalmatia Box Cricket Hub",
      slug: "lalmatia-box-cricket-hub",
      ownerEmail: heroOwnerEmail,
      sportType: SportType.CRICKET,
      area: "Lalmatia",
      address: "Block D, Lalmatia Housing Society, Dhaka 1207",
      pricePerHour: 2100,
      openingHour: 7,
      closingHour: 23,
      status: TurfStatus.APPROVED,
      description:
        "Dedicated enclosed box-cricket arena in Lalmatia with true-bounce batting mat, sight-screen backdrop, taped match balls, and digital over counter.",
      amenities: ["Equipment Rental", "Floodlights", "Seating", "Drinking Water", "Parking"],
      photoUrls: [
        SPORT_GALLERIES.CRICKET[0]!,
        SPORT_GALLERIES.CRICKET[1]!,
        SPORT_GALLERIES.CRICKET[2]!,
      ],
      daysAgo: 13,
    },
    {
      name: "Uttara Green Pitch",
      slug: "uttara-green-pitch",
      ownerEmail: "owner@pitchora.com",
      sportType: SportType.CRICKET,
      area: "Uttara",
      address: "House 22, Road 9, Sector 7, Uttara, Dhaka 1230",
      pricePerHour: 2200,
      openingHour: 6,
      closingHour: 22,
      status: TurfStatus.APPROVED,
      description:
        "Covered box-cricket arena in Uttara Sector 7 featuring high netting, scoreboard stand, true-bounce matting wicket, and evening lighting.",
      amenities: ["Floodlights", "Parking", "Seating", "Equipment Rental"],
      photoUrls: [
        SPORT_GALLERIES.CRICKET[1]!,
        SPORT_GALLERIES.CRICKET[2]!,
        SPORT_GALLERIES.CRICKET[3]!,
      ],
      daysAgo: 19,
    },
    {
      name: "Bashundhara Kickoff Zone",
      slug: "bashundhara-kickoff-zone",
      ownerEmail: "owner@pitchora.com",
      sportType: SportType.FOOTBALL,
      area: "Bashundhara R/A",
      address: "Block I, Road 4, Bashundhara R/A, Dhaka 1229",
      pricePerHour: 2400,
      openingHour: 6,
      closingHour: 24,
      status: TurfStatus.APPROVED,
      description:
        "Spacious 7v7 football ground inside Bashundhara R/A with shock-pad turf underlay, locker rooms, and post-match refreshment counter.",
      amenities: ["Floodlights", "Parking", "Changing Room", "Locker", "Washroom"],
      photoUrls: [
        SPORT_GALLERIES.FOOTBALL[3]!,
        SPORT_GALLERIES.FOOTBALL[1]!,
        SPORT_GALLERIES.MULTI_SPORT[0]!,
      ],
      daysAgo: 18,
    },
    {
      name: "Badda Strikers Field",
      slug: "badda-strikers-field",
      ownerEmail: "rafiq.owner@pitchora.com",
      sportType: SportType.MULTI_SPORT,
      area: "Badda",
      address: "Progoti Sarani Lane 3, Middle Badda, Dhaka 1212",
      pricePerHour: 1500,
      openingHour: 7,
      closingHour: 23,
      status: TurfStatus.APPROVED,
      description:
        "Community-friendly outdoor turf in Middle Badda built for 5-a-side football, cricket practice, and late-night office league fixtures.",
      amenities: ["Floodlights", "Drinking Water", "Washroom"],
      photoUrls: [
        SPORT_GALLERIES.MULTI_SPORT[0]!,
        SPORT_GALLERIES.FOOTBALL[2]!,
      ],
      daysAgo: 17,
    },
    {
      name: "Mohammadpur Smash Hub",
      slug: "mohammadpur-smash-hub",
      ownerEmail: "rafiq.owner@pitchora.com",
      sportType: SportType.BADMINTON,
      area: "Mohammadpur",
      address: "Tajmahal Road, Block C, Mohammadpur, Dhaka 1207",
      pricePerHour: 800,
      openingHour: 6,
      closingHour: 23,
      status: TurfStatus.APPROVED,
      description:
        "Indoor BWF-mat badminton hall with anti-glare overhead lighting, ventilated ceiling fans, racket rental desk, and spectator benches.",
      amenities: ["Indoor", "Floodlights", "Changing Room", "Equipment Rental"],
      photoUrls: [
        SPORT_GALLERIES.BADMINTON[0]!,
        SPORT_GALLERIES.BADMINTON[1]!,
        SPORT_GALLERIES.BADMINTON[2]!,
      ],
      daysAgo: 16,
    },
    {
      name: "Jatrabari Kings Arena",
      slug: "jatrabari-kings-arena",
      ownerEmail: "shafiq.owner@pitchora.com",
      sportType: SportType.FOOTBALL,
      area: "Jatrabari",
      address: "Shaheed Faruque Road, North Jatrabari, Dhaka 1204",
      pricePerHour: 1400,
      openingHour: 6,
      closingHour: 23,
      status: TurfStatus.APPROVED,
      description:
        "Full-fenced 6v6 turf pitch in Jatrabari offering affordable evening rates, drainage-ready artificial grass, and dedicated goalkeeper warm-up zone.",
      amenities: ["Floodlights", "Drinking Water", "First Aid", "Parking"],
      photoUrls: [
        SPORT_GALLERIES.FOOTBALL[1]!,
        SPORT_GALLERIES.FOOTBALL[0]!,
      ],
      daysAgo: 12,
    },
    {
      name: "Khilgaon Shuttle Court",
      slug: "khilgaon-shuttle-court",
      ownerEmail: "faria.owner@pitchora.com",
      sportType: SportType.BADMINTON,
      area: "Khilgaon",
      address: "Taltola Market Road, Block B, Khilgaon, Dhaka 1219",
      pricePerHour: 900,
      openingHour: 7,
      closingHour: 23,
      status: TurfStatus.APPROVED,
      description:
        "Air-cooled double badminton complex in Khilgaon Taltola with synthetic non-slip court mats, clean washrooms, and evening coaching sessions.",
      amenities: ["Indoor", "Washroom", "Drinking Water", "Seating"],
      photoUrls: [
        SPORT_GALLERIES.BADMINTON[3]!,
        SPORT_GALLERIES.BADMINTON[0]!,
      ],
      daysAgo: 10,
    },
    {
      name: "Baridhara Skylight Turf",
      slug: "baridhara-skylight-turf",
      ownerEmail: "imran.owner@pitchora.com",
      sportType: SportType.CRICKET,
      area: "Baridhara",
      address: "Road 12, Baridhara J Block, Dhaka 1212",
      pricePerHour: 2700,
      openingHour: 6,
      closingHour: 23,
      status: TurfStatus.APPROVED,
      description:
        "Premium indoor-outdoor net cricket complex in Baridhara with automatic bowling machine lane access, cafe seating, and tournament floodlights.",
      amenities: ["Floodlights", "Parking", "Lounge", "Changing Room"],
      photoUrls: [
        SPORT_GALLERIES.CRICKET[2]!,
        SPORT_GALLERIES.CRICKET[0]!,
      ],
      daysAgo: 9,
    },
    // Pending & Rejected turfs for Admin Moderation Showcase
    {
      name: "Banani Rooftop Arena",
      slug: "banani-rooftop-arena",
      ownerEmail: "owner@pitchora.com",
      sportType: SportType.FOOTBALL,
      area: "Banani",
      address: "Level 9, Kemal Ataturk Avenue, Banani, Dhaka 1213",
      pricePerHour: 2800,
      openingHour: 7,
      closingHour: 23,
      status: TurfStatus.PENDING,
      description:
        "Skyline rooftop 5-a-side football turf overlooking Kemal Ataturk Avenue with cushioned turf, perimeter safety netting, and chill-out cafe.",
      amenities: ["Floodlights", "Rooftop View", "Washroom", "Parking"],
      photoUrls: [
        SPORT_GALLERIES.FOOTBALL[0]!,
        SPORT_GALLERIES.MULTI_SPORT[3]!,
      ],
      daysAgo: 2,
    },
    {
      name: "Panthapath Sky Turf",
      slug: "panthapath-sky-turf",
      ownerEmail: heroOwnerEmail,
      sportType: SportType.MULTI_SPORT,
      area: "Panthapath",
      address: "Level 7, Green Road Crossing, Panthapath, Dhaka 1205",
      pricePerHour: 2000,
      openingHour: 7,
      closingHour: 23,
      status: TurfStatus.PENDING,
      description:
        "Newly completed central Dhaka rooftop court tailored for office after-work football and tape-tennis cricket tournaments.",
      amenities: ["Floodlights", "Parking", "Drinking Water"],
      photoUrls: [
        SPORT_GALLERIES.MULTI_SPORT[1]!,
        SPORT_GALLERIES.FOOTBALL[2]!,
      ],
      daysAgo: 1,
    },
    {
      name: "Jatrabari Sports Complex",
      slug: "jatrabari-sports-complex",
      ownerEmail: "rafiq.owner@pitchora.com",
      sportType: SportType.CRICKET,
      area: "Jatrabari",
      address: "Plot 5, Dholaipar Crossing, Jatrabari, Dhaka 1204",
      pricePerHour: 1200,
      openingHour: 6,
      closingHour: 21,
      status: TurfStatus.REJECTED,
      rejectionReason:
        "Please upload clearer floodlight safety certification and full perimeter net photos before re-submitting for approval.",
      description:
        "Neighborhood cricket pitch and practice net complex near Dholaipar junction supporting corporate evening tape-ball matches.",
      amenities: ["Drinking Water", "Seating"],
      photoUrls: [SPORT_GALLERIES.CRICKET[3]!, SPORT_GALLERIES.CRICKET[1]!],
      daysAgo: 4,
    },
  ];

  const turfsBySlug = new Map<
    string,
    { id: string; slug: string; name: string; pricePerHour: number; ownerId: string; status: TurfStatus }
  >();

  for (const def of turfDefs) {
    const owner = usersByEmail.get(def.ownerEmail);
    if (!owner) {
      throw new Error(`Missing owner ${def.ownerEmail} for turf ${def.slug}`);
    }

    const turf = await prisma.turf.upsert({
      where: { slug: def.slug },
      update: {
        ownerId: owner.id,
        name: def.name,
        description: def.description,
        sportType: def.sportType,
        area: def.area,
        address: def.address,
        pricePerHour: def.pricePerHour,
        openingHour: def.openingHour,
        closingHour: def.closingHour,
        amenities: def.amenities,
        status: def.status,
        rejectionReason: def.rejectionReason ?? null,
      },
      create: {
        ownerId: owner.id,
        name: def.name,
        slug: def.slug,
        description: def.description,
        sportType: def.sportType,
        area: def.area,
        address: def.address,
        pricePerHour: def.pricePerHour,
        openingHour: def.openingHour,
        closingHour: def.closingHour,
        amenities: def.amenities,
        status: def.status,
        rejectionReason: def.rejectionReason ?? null,
        createdAt: dhakaTimestamp(d(-def.daysAgo), 12),
      },
      select: {
        id: true,
        slug: true,
        name: true,
        pricePerHour: true,
        ownerId: true,
        status: true,
      },
    });

    turfsBySlug.set(turf.slug, turf);

    // Ensure real Cloudinary images exist without duplicating on repeated runs
    const existingCloudImgs = await prisma.turfImage.findMany({
      where: { turfId: turf.id, url: { startsWith: "https://res.cloudinary.com/" } },
      select: { id: true, sortOrder: true },
    });

    if (existingCloudImgs.length < def.photoUrls.length) {
      await prisma.turfImage.deleteMany({
        where: { turfId: turf.id, NOT: { url: { startsWith: "https://res.cloudinary.com/" } } },
      });

      for (let idx = 0; idx < def.photoUrls.length; idx++) {
        const already = existingCloudImgs.find((img) => img.sortOrder === idx);
        if (already) continue;

        const uploaded = await uploadToCloudinary(
          def.photoUrls[idx]!,
          `pitchora/turfs/${turf.slug}`,
          `photo-${idx + 1}`,
        );
        await prisma.turfImage.create({
          data: {
            turfId: turf.id,
            url: uploaded.url,
            publicId: uploaded.publicId,
            sortOrder: idx,
          },
        });
      }
    }
  }

  interface BookingDef {
    tag: string;
    playerEmail: string;
    turfSlug: string;
    dayOffset: number;
    startHour: number;
    status: BookingStatus;
    paymentStatus: PaymentStatus;
    holdSlot: boolean;
    teamName?: string;
    cancelReason?: string;
    paymentTxId?: string;
    paymentAttemptStatus?: PaymentAttemptStatus;
    review?: { rating: number; comment: string };
  }

  // Spread across last 7 days (-6..0) and upcoming (+1..+4) with zero slot collisions
  const bookingDefs: BookingDef[] = [
    // --- HERO PLAYER + HERO OWNER RICH TIMELINE ---
    {
      tag: "hp-comp-gulshan-d6",
      playerEmail: heroPlayerEmail,
      turfSlug: "gulshan-elite-pitch",
      dayOffset: -6,
      startHour: 19,
      status: BookingStatus.COMPLETED,
      paymentStatus: PaymentStatus.PAID,
      holdSlot: true,
      teamName: "Gulshan Flyers",
      paymentTxId: "DEMO-HP-GULSHAN-D6",
      paymentAttemptStatus: PaymentAttemptStatus.SUCCESS,
      review: {
        rating: 5,
        comment: "Awesome FIFA-grade turf ar floodlights! Evening 7v7 match khele khub bhalo laglo.",
      },
    },
    {
      tag: "hp-comp-banani-d4",
      playerEmail: heroPlayerEmail,
      turfSlug: "banani-crown-futsal",
      dayOffset: -4,
      startHour: 20,
      status: BookingStatus.COMPLETED,
      paymentStatus: PaymentStatus.PAID,
      holdSlot: true,
      teamName: "Dhaka Strikers",
      paymentTxId: "DEMO-HP-BANANI-D4",
      paymentAttemptStatus: PaymentAttemptStatus.SUCCESS,
      review: {
        rating: 5,
        comment: "Banani Road 11-e location super convenient, net ar cafe lounge duitai top class.",
      },
    },
    {
      tag: "hp-comp-mirpur-d2",
      playerEmail: heroPlayerEmail,
      turfSlug: "mirpur-turf-arena",
      dayOffset: -2,
      startHour: 18,
      status: BookingStatus.COMPLETED,
      paymentStatus: PaymentStatus.PAID,
      holdSlot: true,
      teamName: "Mirpur United",
      paymentTxId: "DEMO-HP-MIRPUR-D2",
      paymentAttemptStatus: PaymentAttemptStatus.SUCCESS,
      review: {
        rating: 4,
        comment: "Smooth slot booking ar instant approval. Changing room ta aro clean hole 5/5.",
      },
    },
    {
      tag: "hp-comp-lalmatia-noreview",
      playerEmail: heroPlayerEmail,
      turfSlug: "lalmatia-box-cricket-hub",
      dayOffset: -1,
      startHour: 17,
      status: BookingStatus.COMPLETED,
      paymentStatus: PaymentStatus.PAID,
      holdSlot: true,
      teamName: "Lalmatia Blazers",
      paymentTxId: "DEMO-HP-LALMATIA-D1",
      paymentAttemptStatus: PaymentAttemptStatus.SUCCESS,
      // Intentionally unreviewed so hero player can demonstrate writing a review
    },
    {
      tag: "hp-conf-gulshan-f1",
      playerEmail: heroPlayerEmail,
      turfSlug: "gulshan-elite-pitch",
      dayOffset: 1,
      startHour: 19,
      status: BookingStatus.CONFIRMED,
      paymentStatus: PaymentStatus.PAID,
      holdSlot: true,
      teamName: "Gulshan Flyers",
      paymentTxId: "DEMO-HP-GULSHAN-F1",
      paymentAttemptStatus: PaymentAttemptStatus.SUCCESS,
    },
    {
      tag: "hp-conf-dhanmondi-f2",
      playerEmail: heroPlayerEmail,
      turfSlug: "dhanmondi-lakeview-court",
      dayOffset: 2,
      startHour: 20,
      status: BookingStatus.CONFIRMED,
      paymentStatus: PaymentStatus.PAID,
      holdSlot: true,
      teamName: "Lakeview XI",
      paymentTxId: "DEMO-HP-DHANMONDI-F2",
      paymentAttemptStatus: PaymentAttemptStatus.SUCCESS,
    },
    {
      tag: "hp-appr-banani-f1",
      playerEmail: heroPlayerEmail,
      turfSlug: "banani-crown-futsal",
      dayOffset: 1,
      startHour: 21,
      status: BookingStatus.APPROVED,
      paymentStatus: PaymentStatus.UNPAID,
      holdSlot: true,
      teamName: "Banani Night Owls",
    },
    {
      tag: "hp-appr-uttara-f3",
      playerEmail: heroPlayerEmail,
      turfSlug: "uttara-green-pitch",
      dayOffset: 3,
      startHour: 18,
      status: BookingStatus.APPROVED,
      paymentStatus: PaymentStatus.UNPAID,
      holdSlot: true,
      teamName: "Uttara Knights",
    },
    {
      tag: "hp-pend-mirpur-f2",
      playerEmail: heroPlayerEmail,
      turfSlug: "mirpur-turf-arena",
      dayOffset: 2,
      startHour: 17,
      status: BookingStatus.PENDING_APPROVAL,
      paymentStatus: PaymentStatus.UNPAID,
      holdSlot: true,
      teamName: "Weekend Wolves",
    },
    {
      tag: "hp-canc-badda",
      playerEmail: heroPlayerEmail,
      turfSlug: "badda-strikers-field",
      dayOffset: 2,
      startHour: 16,
      status: BookingStatus.CANCELLED,
      paymentStatus: PaymentStatus.UNPAID,
      holdSlot: false,
      cancelReason: "Two teammates stuck in office traffic.",
    },

    // --- HERO OWNER QUEUE + 7-DAY REVENUE SPREAD ---
    {
      tag: "ho-comp-banani-d5",
      playerEmail: "farhan@pitchora.com",
      turfSlug: "banani-crown-futsal",
      dayOffset: -5,
      startHour: 19,
      status: BookingStatus.COMPLETED,
      paymentStatus: PaymentStatus.PAID,
      holdSlot: true,
      teamName: "Corporate Legends",
      paymentTxId: "DEMO-HO-BANANI-D5",
      paymentAttemptStatus: PaymentAttemptStatus.SUCCESS,
      review: {
        rating: 5,
        comment: "Office league match er jonno best futsal cage in Banani.",
      },
    },
    {
      tag: "ho-comp-dhanmondi-d3",
      playerEmail: "sadia@pitchora.com",
      turfSlug: "dhanmondi-lakeview-court",
      dayOffset: -3,
      startHour: 18,
      status: BookingStatus.COMPLETED,
      paymentStatus: PaymentStatus.PAID,
      holdSlot: true,
      teamName: "Crescent Squad",
      paymentTxId: "DEMO-HO-DHANMONDI-D3",
      paymentAttemptStatus: PaymentAttemptStatus.SUCCESS,
      review: {
        rating: 4,
        comment: "Rooftop lakeside breeze ar evening lighting darun chilo!",
      },
    },
    {
      tag: "ho-comp-gulshan-d1",
      playerEmail: "tanvir@pitchora.com",
      turfSlug: "gulshan-elite-pitch",
      dayOffset: -1,
      startHour: 20,
      status: BookingStatus.COMPLETED,
      paymentStatus: PaymentStatus.PAID,
      holdSlot: true,
      teamName: "Midnight Eagles",
      paymentTxId: "DEMO-HO-GULSHAN-D1",
      paymentAttemptStatus: PaymentAttemptStatus.SUCCESS,
      review: {
        rating: 5,
        comment: "Turf grip, parking, chilled water—everything well managed.",
      },
    },
    {
      tag: "ho-comp-lalmatia-d3",
      playerEmail: "mehedi.player@pitchora.com",
      turfSlug: "lalmatia-box-cricket-hub",
      dayOffset: -3,
      startHour: 19,
      status: BookingStatus.COMPLETED,
      paymentStatus: PaymentStatus.PAID,
      holdSlot: true,
      teamName: "Lalmatia Hitters",
      paymentTxId: "DEMO-HO-LALMATIA-D3",
      paymentAttemptStatus: PaymentAttemptStatus.SUCCESS,
      review: {
        rating: 5,
        comment: "Cricket pitch bounce ekdom consistent. Tape ball match darun hoise.",
      },
    },
    {
      tag: "ho-pend-gulshan-f2",
      playerEmail: "rakibul.player@pitchora.com",
      turfSlug: "gulshan-elite-pitch",
      dayOffset: 2,
      startHour: 21,
      status: BookingStatus.PENDING_APPROVAL,
      paymentStatus: PaymentStatus.UNPAID,
      holdSlot: true,
      teamName: "Gulshan United",
    },
    {
      tag: "ho-pend-banani-f3",
      playerEmail: "nusrat.player@pitchora.com",
      turfSlug: "banani-crown-futsal",
      dayOffset: 3,
      startHour: 18,
      status: BookingStatus.PENDING_APPROVAL,
      paymentStatus: PaymentStatus.UNPAID,
      holdSlot: true,
      teamName: "Dhaka Kickers",
    },
    {
      tag: "ho-rej-lalmatia",
      playerEmail: "zayed.player@pitchora.com",
      turfSlug: "lalmatia-box-cricket-hub",
      dayOffset: 3,
      startHour: 22,
      status: BookingStatus.REJECTED,
      paymentStatus: PaymentStatus.UNPAID,
      holdSlot: false,
      cancelReason: "Slot reserved for academy net maintenance.",
    },

    // --- SUPPORTING TURFS COMPLETING ALL 12 APPROVED VENUES ---
    {
      tag: "sup-comp-uttara-d5",
      playerEmail: "player@pitchora.com",
      turfSlug: "uttara-green-pitch",
      dayOffset: -5,
      startHour: 17,
      status: BookingStatus.COMPLETED,
      paymentStatus: PaymentStatus.PAID,
      holdSlot: true,
      teamName: "Sector 7 Royals",
      paymentTxId: "DEMO-SUP-UTTARA-D5",
      paymentAttemptStatus: PaymentAttemptStatus.SUCCESS,
      review: {
        rating: 5,
        comment: "Covered cricket box tai brishti-teo khela jay. Highly recommended.",
      },
    },
    {
      tag: "sup-comp-bashundhara-d4",
      playerEmail: "mehedi.player@pitchora.com",
      turfSlug: "bashundhara-kickoff-zone",
      dayOffset: -4,
      startHour: 19,
      status: BookingStatus.COMPLETED,
      paymentStatus: PaymentStatus.PAID,
      holdSlot: true,
      teamName: "Block I Stars",
      paymentTxId: "DEMO-SUP-BASH-D4",
      paymentAttemptStatus: PaymentAttemptStatus.SUCCESS,
      review: {
        rating: 4,
        comment: "Shock-pad grass valo quality, parking-o easy.",
      },
    },
    {
      tag: "sup-comp-badda-d3",
      playerEmail: "tasnim.player@pitchora.com",
      turfSlug: "badda-strikers-field",
      dayOffset: -3,
      startHour: 20,
      status: BookingStatus.COMPLETED,
      paymentStatus: PaymentStatus.PAID,
      holdSlot: true,
      teamName: "Badda Rovers",
      paymentTxId: "DEMO-SUP-BADDA-D3",
      paymentAttemptStatus: PaymentAttemptStatus.SUCCESS,
      review: {
        rating: 3,
        comment: "Budget friendly turf for late night games; seating space ektu boro kora jay.",
      },
    },
    {
      tag: "sup-comp-mohammadpur-d2",
      playerEmail: "labiba.player@pitchora.com",
      turfSlug: "mohammadpur-smash-hub",
      dayOffset: -2,
      startHour: 19,
      status: BookingStatus.COMPLETED,
      paymentStatus: PaymentStatus.PAID,
      holdSlot: true,
      teamName: "Smash Duo",
      paymentTxId: "DEMO-SUP-MOHAMMADPUR-D2",
      paymentAttemptStatus: PaymentAttemptStatus.SUCCESS,
      review: {
        rating: 5,
        comment: "Anti-glare lighting ar wooden-grip mat er jonno badminton khele moja paisi!",
      },
    },
    {
      tag: "sup-comp-jatrabari-d2",
      playerEmail: "rakibul.player@pitchora.com",
      turfSlug: "jatrabari-kings-arena",
      dayOffset: -2,
      startHour: 17,
      status: BookingStatus.COMPLETED,
      paymentStatus: PaymentStatus.PAID,
      holdSlot: true,
      teamName: "Kings South",
      paymentTxId: "DEMO-SUP-JATRABARI-D2",
      paymentAttemptStatus: PaymentAttemptStatus.SUCCESS,
      review: {
        rating: 4,
        comment: "Jatrabari side-e eto bhalo 6v6 turf khub dorkar chilo, fair price.",
      },
    },
    {
      tag: "sup-comp-khilgaon-d1",
      playerEmail: "nusrat.player@pitchora.com",
      turfSlug: "khilgaon-shuttle-court",
      dayOffset: -1,
      startHour: 20,
      status: BookingStatus.COMPLETED,
      paymentStatus: PaymentStatus.PAID,
      holdSlot: true,
      teamName: "Taltola Shuttlers",
      paymentTxId: "DEMO-SUP-KHILGAON-D1",
      paymentAttemptStatus: PaymentAttemptStatus.SUCCESS,
      review: {
        rating: 5,
        comment: "Clean indoor court, non-slip mat ar affordable hourly rate!",
      },
    },
    {
      tag: "sup-comp-baridhara-d1",
      playerEmail: "zayed.player@pitchora.com",
      turfSlug: "baridhara-skylight-turf",
      dayOffset: -1,
      startHour: 21,
      status: BookingStatus.COMPLETED,
      paymentStatus: PaymentStatus.PAID,
      holdSlot: true,
      teamName: "Baridhara XI",
      paymentTxId: "DEMO-SUP-BARIDHARA-D1",
      paymentAttemptStatus: PaymentAttemptStatus.SUCCESS,
      review: {
        rating: 5,
        comment: "Premium cricket nets ar lighting quality outstanding!",
      },
    },
    {
      tag: "sup-exp-bashundhara",
      playerEmail: "tanvir@pitchora.com",
      turfSlug: "bashundhara-kickoff-zone",
      dayOffset: -2,
      startHour: 15,
      status: BookingStatus.EXPIRED,
      paymentStatus: PaymentStatus.UNPAID,
      holdSlot: false,
      cancelReason: "30-minute payment window elapsed.",
    },
  ];

  for (const item of bookingDefs) {
    const player = usersByEmail.get(item.playerEmail);
    const turf = turfsBySlug.get(item.turfSlug);
    if (!player || !turf) {
      throw new Error(`Invalid booking ref ${item.tag}`);
    }

    const ymd = d(item.dayOffset);
    const bookingDate = dhakaDateAt(ymd);
    const endHour = item.startHour + 1;
    const slotKey = item.holdSlot ? buildSlotKey(turf.id, ymd, item.startHour) : null;
    const holdExpiresAt =
      item.status === BookingStatus.PENDING_APPROVAL
        ? new Date(Date.now() + 6 * 60 * 60 * 1000)
        : item.status === BookingStatus.APPROVED
          ? new Date(Date.now() + 28 * 60 * 1000)
          : null;

    const bookingCreatedAt =
      item.dayOffset < 0
        ? dhakaTimestamp(ymd, Math.max(8, item.startHour - 3))
        : dhakaTimestamp(todayYmd, 9);

    const commonData = {
      playerId: player.id,
      turfId: turf.id,
      bookingDate,
      startHour: item.startHour,
      endHour,
      pricePerHour: turf.pricePerHour,
      totalPrice: turf.pricePerHour,
      status: item.status,
      paymentStatus: item.paymentStatus,
      slotKey,
      teamName: item.teamName ?? null,
      holdExpiresAt,
      approvedAt:
        item.status === BookingStatus.APPROVED ||
        item.status === BookingStatus.CONFIRMED ||
        item.status === BookingStatus.COMPLETED
          ? bookingCreatedAt
          : null,
      completedAt:
        item.status === BookingStatus.COMPLETED
          ? dhakaTimestamp(ymd, endHour, 5)
          : null,
      cancelledAt:
        item.status === BookingStatus.CANCELLED ||
        item.status === BookingStatus.REJECTED
          ? dhakaTimestamp(todayYmd, 10)
          : null,
      cancelReason: item.cancelReason ?? null,
    };

    let booking: { id: string };
    if (slotKey) {
      booking = await prisma.booking.upsert({
        where: { slotKey },
        update:
          item.status === BookingStatus.APPROVED
            ? { holdExpiresAt }
            : {},
        create: {
          ...commonData,
          createdAt: bookingCreatedAt,
        },
        select: { id: true },
      });
    } else {
      const existingTerminal = await prisma.booking.findFirst({
        where: {
          playerId: player.id,
          turfId: turf.id,
          bookingDate,
          startHour: item.startHour,
          status: item.status,
        },
        select: { id: true },
      });
      booking =
        existingTerminal ??
        (await prisma.booking.create({
          data: { ...commonData, createdAt: bookingCreatedAt },
          select: { id: true },
        }));
    }

    if (item.paymentTxId && item.paymentAttemptStatus) {
      const paidAt =
        item.paymentAttemptStatus === PaymentAttemptStatus.SUCCESS
          ? dhakaTimestamp(ymd, Math.max(9, item.startHour - 2))
          : null;
      await prisma.payment.upsert({
        where: { transactionId: item.paymentTxId },
        update: {},
        create: {
          bookingId: booking.id,
          transactionId: item.paymentTxId,
          amount: turf.pricePerHour,
          status: item.paymentAttemptStatus,
          paidAt,
          createdAt: paidAt ?? bookingCreatedAt,
          gatewayResponse: { val_id: `VAL-${item.paymentTxId}`, status: "VALID", currency: "BDT" },
        },
      });
    }

    if (item.review) {
      await prisma.review.upsert({
        where: {
          playerId_turfId: { playerId: player.id, turfId: turf.id },
        },
        update: {},
        create: {
          playerId: player.id,
          turfId: turf.id,
          bookingId: booking.id,
          rating: item.review.rating,
          comment: item.review.comment,
          createdAt: dhakaTimestamp(ymd, endHour + 1),
        },
      });
    }
  }

  // Wishlists for Hero Player & Supporting Players
  const wishlistPairs: Array<[string, string]> = [
    [heroPlayerEmail, "gulshan-elite-pitch"],
    [heroPlayerEmail, "banani-crown-futsal"],
    [heroPlayerEmail, "dhanmondi-lakeview-court"],
    [heroPlayerEmail, "baridhara-skylight-turf"],
    ["player@pitchora.com", "uttara-green-pitch"],
    ["sadia@pitchora.com", "dhanmondi-lakeview-court"],
    ["farhan@pitchora.com", "banani-crown-futsal"],
  ];

  for (const [email, slug] of wishlistPairs) {
    const user = usersByEmail.get(email);
    const turf = turfsBySlug.get(slug);
    if (!user || !turf) continue;
    await prisma.wishlist.upsert({
      where: { userId_turfId: { userId: user.id, turfId: turf.id } },
      update: {},
      create: { userId: user.id, turfId: turf.id },
    });
  }

  // Realistic mixed read/unread Notifications for Hero accounts
  const notificationDefs: Array<{
    email: string;
    type: NotificationType;
    title: string;
    message: string;
    link: string;
    isRead: boolean;
  }> = [
    {
      email: heroPlayerEmail,
      type: NotificationType.BOOKING_APPROVED,
      title: "Booking approved — pay within 30 mins",
      message: "Banani Crown Futsal approved your slot. Complete SSLCommerz payment to confirm.",
      link: "/dashboard/player/bookings",
      isRead: false,
    },
    {
      email: heroPlayerEmail,
      type: NotificationType.GENERAL,
      title: "Leave a review for Lalmatia Box Cricket Hub",
      message: "Your Lalmatia match is completed. Share your 1–5 star rating with Dhaka players.",
      link: "/turfs/lalmatia-box-cricket-hub",
      isRead: false,
    },
    {
      email: heroPlayerEmail,
      type: NotificationType.PAYMENT_SUCCESS,
      title: "Payment verified for Gulshan Elite Pitch",
      message: "SSLCommerz confirmed your BDT 3,000 booking. PDF invoice is ready.",
      link: "/dashboard/player/payments",
      isRead: true,
    },
    {
      email: heroOwnerEmail,
      type: NotificationType.BOOKING_REQUEST,
      title: "New booking request for Gulshan Elite Pitch",
      message: "Gulshan United requested an evening slot. Approve or reject from your queue.",
      link: "/dashboard/owner/bookings",
      isRead: false,
    },
    {
      email: heroOwnerEmail,
      type: NotificationType.BOOKING_REQUEST,
      title: "New booking request for Banani Crown Futsal",
      message: "Dhaka Kickers submitted a slot request. Review availability in Owner Queue.",
      link: "/dashboard/owner/bookings",
      isRead: false,
    },
    {
      email: heroOwnerEmail,
      type: NotificationType.PAYMENT_SUCCESS,
      title: "Payout recorded — BDT 3,000",
      message: "SSLCommerz payment confirmed for Gulshan Elite Pitch.",
      link: "/dashboard/owner/payments",
      isRead: true,
    },
    {
      email: heroAdminEmail,
      type: NotificationType.GENERAL,
      title: "2 turf submissions awaiting moderation",
      message: "Banani Rooftop Arena and Panthapath Sky Turf are pending admin approval.",
      link: "/dashboard/admin/turfs",
      isRead: false,
    },
    {
      email: heroAdminEmail,
      type: NotificationType.TURF_APPROVED,
      title: "Baridhara Skylight Turf approved",
      message: "Baridhara Skylight Turf is now live in the public Pitchora catalog.",
      link: "/dashboard/admin/turfs",
      isRead: true,
    },
  ];

  for (const n of notificationDefs) {
    const user = usersByEmail.get(n.email);
    if (!user) continue;
    const exists = await prisma.notification.findFirst({
      where: { userId: user.id, title: n.title, message: n.message },
      select: { id: true },
    });
    if (!exists) {
      await prisma.notification.create({
        data: {
          userId: user.id,
          type: n.type,
          title: n.title,
          message: n.message,
          link: n.link,
          isRead: n.isRead,
        },
      });
    }
  }

  // Print summary counts
  const [usersByRole, turfsByStatus, imageCount, bookingsByStatus, paymentsByStatus, reviewCount, wishlistCount, notificationCount] =
    await Promise.all([
      prisma.user.groupBy({ by: ["role"], _count: { _all: true } }),
      prisma.turf.groupBy({ by: ["status"], _count: { _all: true } }),
      prisma.turfImage.count(),
      prisma.booking.groupBy({ by: ["status"], _count: { _all: true } }),
      prisma.payment.groupBy({ by: ["status"], _count: { _all: true } }),
      prisma.review.count(),
      prisma.wishlist.count(),
      prisma.notification.count(),
    ]);

  console.log(
    JSON.stringify(
      {
        usersByRole,
        turfsByStatus,
        imageCount,
        bookingsByStatus,
        paymentsByStatus,
        reviewCount,
        wishlistCount,
        notificationCount,
      },
      null,
      2,
    ),
  );
}

main()
  .catch((error) => {
    console.error("Demo data script failed:", error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
    await pool.end();
  });
