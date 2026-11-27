-- AddConstraint
ALTER TABLE "subscription_plan_configs"
ADD CONSTRAINT "subscription_plan_configs_code_key" UNIQUE ("code");
