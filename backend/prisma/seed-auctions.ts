import { prisma } from "../src/core/config/prisma";

const sampleAuctions = [
  {
    title: "2018 Toyota Hilux - Reliable workhorse",
    description:
      "Well maintained Toyota Hilux with new tyres, regular service history, ideal for both business and farm work. Reserve met in 24h of listing.",
    category: "vehicles" as const,
    startingPrice: 2_300_000,
    reservePrice: 2_800_000,
    currentPrice: 2_300_000,
    buyItNowPrice: 3_250_000,
    minBidIncrement: 25_000,
  },
  {
    title: "Malawian Bamboo Furniture Set (5 pieces)",
    description:
      "Handcrafted bamboo dining set with chairs, sustainably sourced locally. Great for eco-conscious collectors and lodges.",
    category: "art_collectibles" as const,
    startingPrice: 450_000,
    reservePrice: 550_000,
    currentPrice: 450_000,
    buyItNowPrice: 680_000,
    minBidIncrement: 10_000,
  },
  {
    title: "Lenovo ThinkPad X13 Gen 3 - Business ready",
    description:
      "Core i7, 16GB RAM, 512GB SSD, FHD display, MPP stylus included. Lightly used and verified by our tech team.",
    category: "digital_assets" as const,
    startingPrice: 1_100_000,
    reservePrice: 1_250_000,
    currentPrice: 1_100_000,
    buyItNowPrice: 1_450_000,
    minBidIncrement: 15_000,
  },
  {
    title: "Safari Lodge Trip for Two (5 nights)",
    description:
      "Experience the beauty of Malawi's wilderness with a fully catered safari package for two guests. Valid for travel within 12 months.",
    category: "real_estate" as const,
    startingPrice: 850_000,
    reservePrice: 1_000_000,
    currentPrice: 850_000,
    buyItNowPrice: 1_200_000,
    minBidIncrement: 20_000,
  },
  {
    title: "Limited Edition Vinyl Collection",
    description:
      "A curated set of rare Malawian jazz and afrobeat pressings, sealed and numbered. Ships with protective sleeve set.",
    category: "art_collectibles" as const,
    startingPrice: 190_000,
    reservePrice: 220_000,
    currentPrice: 190_000,
    buyItNowPrice: 280_000,
    minBidIncrement: 5_000,
  },
  {
    title: "Yamaha MT-03 (2021) Street Bike",
    description:
      "Lightweight naked bike, single-owner, full service record. Ideal for in-town riding and quick commutes.",
    category: "vehicles" as const,
    startingPrice: 900_000,
    reservePrice: 1_050_000,
    currentPrice: 900_000,
    buyItNowPrice: 1_250_000,
    minBidIncrement: 15_000,
  },
  {
    title: "Commercial Cold Storage Units (pack of 2)",
    description:
      "Two industrial walk-in coolers; perfect for hotels or restaurants scaling up their cold chain.",
    category: "real_estate" as const,
    startingPrice: 1_750_000,
    reservePrice: 2_000_000,
    currentPrice: 1_750_000,
    buyItNowPrice: 2_450_000,
    minBidIncrement: 30_000,
  },
  {
    title: "DJ Console Starter Bundle",
    description:
      "All-in-one DJ kit with mixer, controllers, headphones, and custom flight case. Brand-new with warranty.",
    category: "digital_assets" as const,
    startingPrice: 620_000,
    reservePrice: 750_000,
    currentPrice: 620_000,
    buyItNowPrice: 890_000,
    minBidIncrement: 12_000,
  },
];

async function ensureSeller(): Promise<string> {
  const existing = await prisma.user.findFirst({
    where: {
      roles: {
        has: "seller",
      },
    },
    select: { id: true },
  });
  if (existing) {
    return existing.id;
  }

  const email = process.env.SEED_SELLER_EMAIL ?? "seeded-seller@kwachaauctions.com";
  const created = await prisma.user.create({
    data: {
      email,
      passwordHash: "seeded-password",
      name: "Seeded Seller",
      roles: ["seller"],
    },
  });
  return created.id;
}

async function run() {
  const sellerId = await ensureSeller();
  const now = new Date();
  const endTime = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);

  const creations = sampleAuctions.map((sample) =>
    prisma.auction.create({
      data: {
        title: sample.title,
        description: sample.description,
        category: sample.category,
        startingPrice: sample.startingPrice,
        currentPrice: sample.currentPrice,
        reservePrice: sample.reservePrice,
        buyItNowPrice: sample.buyItNowPrice,
        min_bid_increment: sample.minBidIncrement,
        sellerId,
        images: ["https://via.placeholder.com/640x480?text=" + encodeURIComponent(sample.title)],
        start_time: now,
        end_time: endTime,
        original_end_time: endTime,
        status: "active",
        metadata: { systemAuction: true },
      },
    }),
  );

  await Promise.all(creations);
  console.log("Seeded buyer-ready auctions for manual bidding.");
}

run()
  .catch((error) => {
    console.error("Auction seed failed", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
