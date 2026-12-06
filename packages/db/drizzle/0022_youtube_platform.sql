ALTER TABLE "account_claims" DROP CONSTRAINT "account_claims_platform_check";--> statement-breakpoint
ALTER TABLE "campaign_targets" DROP CONSTRAINT "campaign_targets_platform_check";--> statement-breakpoint
ALTER TABLE "campaigns" DROP CONSTRAINT "campaigns_platform_check";--> statement-breakpoint
ALTER TABLE "linked_accounts" DROP CONSTRAINT "linked_accounts_platform_check";--> statement-breakpoint
ALTER TABLE "platform_accounts" DROP CONSTRAINT "platform_accounts_platform_check";--> statement-breakpoint
ALTER TABLE "verification_checks" DROP CONSTRAINT "verification_checks_platform_check";--> statement-breakpoint
ALTER TABLE "account_claims" ADD CONSTRAINT "account_claims_platform_check" CHECK ("account_claims"."platform" in ('tiktok', 'instagram', 'telegram', 'youtube'));--> statement-breakpoint
ALTER TABLE "campaign_targets" ADD CONSTRAINT "campaign_targets_platform_check" CHECK ("campaign_targets"."platform" in ('tiktok', 'instagram', 'telegram', 'youtube'));--> statement-breakpoint
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_platform_check" CHECK ("campaigns"."platform" in ('tiktok', 'instagram', 'telegram', 'youtube'));--> statement-breakpoint
ALTER TABLE "linked_accounts" ADD CONSTRAINT "linked_accounts_platform_check" CHECK ("linked_accounts"."platform" in ('tiktok', 'instagram', 'telegram', 'youtube'));--> statement-breakpoint
ALTER TABLE "platform_accounts" ADD CONSTRAINT "platform_accounts_platform_check" CHECK ("platform_accounts"."platform" in ('tiktok', 'instagram', 'telegram', 'youtube'));--> statement-breakpoint
ALTER TABLE "verification_checks" ADD CONSTRAINT "verification_checks_platform_check" CHECK ("verification_checks"."platform" in ('tiktok', 'instagram', 'telegram', 'youtube'));