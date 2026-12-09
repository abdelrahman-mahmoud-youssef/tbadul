ALTER TABLE "ledger_accounts" DROP CONSTRAINT "ledger_accounts_kind_check";--> statement-breakpoint
ALTER TABLE "ledger_accounts" DROP CONSTRAINT "ledger_accounts_owner_matches_kind";--> statement-breakpoint
ALTER TABLE "ledger_accounts" ADD CONSTRAINT "ledger_accounts_kind_check" CHECK ("ledger_accounts"."kind" in ('user_wallet', 'user_pending', 'user_campaign', 'user_earnings', 'user_earnings_pending', 'campaign_escrow', 'platform_revenue', 'provider_clearing', 'payout_in_flight', 'promo_pool'));--> statement-breakpoint
ALTER TABLE "ledger_accounts" ADD CONSTRAINT "ledger_accounts_owner_matches_kind" CHECK ((("ledger_accounts"."kind" in ('user_wallet', 'user_pending', 'user_campaign', 'user_earnings', 'user_earnings_pending', 'payout_in_flight')) = ("ledger_accounts"."owner_user_id" is not null))
        and (("ledger_accounts"."kind" = 'campaign_escrow') = ("ledger_accounts"."campaign_id" is not null))
        and (("ledger_accounts"."kind" = 'provider_clearing') = ("ledger_accounts"."provider" is not null)));
--> statement-breakpoint
CREATE FUNCTION "ledger_campaign_money_stays"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "ledger_postings" p JOIN "ledger_accounts" a ON a."id" = p."account_id"
    WHERE p."entry_id" = NEW."entry_id" AND a."kind" = 'user_campaign' AND p."amount" < 0
  ) AND EXISTS (
    SELECT 1 FROM "ledger_postings" p JOIN "ledger_accounts" a ON a."id" = p."account_id"
    WHERE p."entry_id" = NEW."entry_id" AND a."kind" IN ('user_earnings', 'user_earnings_pending') AND p."amount" > 0
  ) THEN
    RAISE EXCEPTION 'ledger entry % moves campaign money into earnings', NEW."entry_id";
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER "ledger_postings_campaign_money_stays" AFTER INSERT ON "ledger_postings" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "ledger_campaign_money_stays"();
