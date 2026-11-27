import { PrismaClient, subscription_plan } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { env } from "../src/core/config/env";

const planRows = [
  {
    code: subscription_plan.free,
    name: "Free",
    description: "Starter tier with limited listings and standard payouts.",
    pricePerCycle: 0,
    listingFeePercent: 8,
    perks: ["Up to 5 active listings", "Manual payouts", "Community support"],
    limits: { maxActiveListings: 5, antiSnipingExtensions: 2 },
  },
  {
    code: subscription_plan.pro,
    name: "Pro",
    description: "Unlimited listings plus daily payout reviews and priority support.",
    pricePerCycle: 4999,
    listingFeePercent: 6,
    perks: ["Unlimited listings", "Daily payout review", "Priority support queue"],
    limits: { maxActiveListings: 999, antiSnipingExtensions: 4, payoutFrequency: "daily" },
  },
  {
    code: subscription_plan.business,
    name: "Business",
    description: "Concierge service, bulk uploads, and custom payout cadence.",
    pricePerCycle: 8999,
    listingFeePercent: 4,
    perks: ["Dedicated account manager", "Custom payout cadence", "Bulk upload assistance"],
    limits: { maxActiveListings: 999, antiSnipingExtensions: 6, payoutFrequency: "custom" },
  },
];

async function seed() {
  for (const plan of planRows) {
    await prisma.subscription_plan_configs.upsert({
      where: { code: plan.code },
      create: {
        code: plan.code,
        name: plan.name,
        description: plan.description,
        price_per_cycle: plan.pricePerCycle,
        listing_fee_percent: plan.listingFeePercent,
        perks: plan.perks,
        limits: plan.limits,
      },
      update: {
        name: plan.name,
        description: plan.description,
        price_per_cycle: plan.pricePerCycle,
        listing_fee_percent: plan.listingFeePercent,
        perks: plan.perks,
        limits: plan.limits,
      },
    });
  }
}

if (!env.DATABASE_URL) {
  throw new Error("DATABASE_URL is required for seeding");
}

const shadowAdapter = new PrismaPg({
  connectionString: env.DATABASE_URL,
});

const prisma = new PrismaClient({
  adapter: shadowAdapter,
  log: ["error", "warn"],
});

seed()
  .then(() => {
    console.log("Subscription plan catalog seeded.");
  })
  .catch((error) => {
    console.error("Subscription seed failed", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
