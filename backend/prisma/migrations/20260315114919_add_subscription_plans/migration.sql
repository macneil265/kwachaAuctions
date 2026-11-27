-- CreateTable
CREATE TABLE "subscription_plan_configs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" "subscription_plan" NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "price_per_cycle" INT NOT NULL DEFAULT 0,
    "listing_fee_percent" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "perks" JSONB,
    "limits" JSONB,
    "created_at" TIMESTAMPTZ(6) DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "subscription_plan_configs_pkey" PRIMARY KEY ("id")
);
