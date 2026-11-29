CREATE TABLE "campaign_targets" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"campaign_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"platform" text NOT NULL,
	"target_account_id" uuid,
	"content_id" text,
	"content_url" text,
	"companion_of_target_id" uuid,
	"slots_total" integer NOT NULL,
	"slots_taken" integer DEFAULT 0 NOT NULL,
	"reward_minor" bigint NOT NULL,
	"fee_minor" bigint NOT NULL,
	"comment_rules" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "campaign_targets_kind_check" CHECK ("campaign_targets"."kind" in ('follow', 'like', 'comment')),
	CONSTRAINT "campaign_targets_platform_check" CHECK ("campaign_targets"."platform" in ('tiktok')),
	CONSTRAINT "campaign_targets_slots_bounds" CHECK ("campaign_targets"."slots_total" > 0 and "campaign_targets"."slots_taken" >= 0 and "campaign_targets"."slots_taken" <= "campaign_targets"."slots_total"),
	CONSTRAINT "campaign_targets_amounts" CHECK ("campaign_targets"."reward_minor" >= 0 and "campaign_targets"."fee_minor" >= 0 and "campaign_targets"."reward_minor" + "campaign_targets"."fee_minor" > 0),
	CONSTRAINT "campaign_targets_subject" CHECK (("campaign_targets"."kind" = 'follow' and "campaign_targets"."target_account_id" is not null and "campaign_targets"."content_id" is null)
        or ("campaign_targets"."kind" <> 'follow' and "campaign_targets"."content_id" is not null))
);
--> statement-breakpoint
CREATE TABLE "campaigns" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"advertiser_user_id" uuid NOT NULL,
	"platform" text NOT NULL,
	"title" text NOT NULL,
	"state" text NOT NULL,
	"currency" char(3) NOT NULL,
	"budget_minor" bigint,
	"funded_at" timestamp with time zone,
	"ends_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"suspended_reason" text,
	"version" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "campaigns_platform_check" CHECK ("campaigns"."platform" in ('tiktok')),
	CONSTRAINT "campaigns_state_check" CHECK ("campaigns"."state" in ('draft', 'active', 'paused', 'cancelling', 'cancelled', 'completed', 'suspended')),
	CONSTRAINT "campaigns_currency_check" CHECK ("campaigns"."currency" in ('EGP')),
	CONSTRAINT "campaigns_budget_positive" CHECK ("campaigns"."budget_minor" is null or "campaigns"."budget_minor" > 0)
);
--> statement-breakpoint
CREATE TABLE "holds" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"reservation_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"campaign_id" uuid NOT NULL,
	"target_id" uuid NOT NULL,
	"performer_platform_account_id" uuid NOT NULL,
	"reward_minor" bigint NOT NULL,
	"fee_minor" bigint NOT NULL,
	"state" text NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"planned_checks" timestamp with time zone[] NOT NULL,
	"next_check_at" timestamp with time zone NOT NULL,
	"checks_done" integer DEFAULT 0 NOT NULL,
	"blocked_reason" text,
	"extended_until" timestamp with time zone,
	"resolved_at" timestamp with time zone,
	"resolution_reason" text,
	"version" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "holds_reservation_unique" UNIQUE("reservation_id"),
	CONSTRAINT "holds_state_check" CHECK ("holds"."state" in ('holding', 'released', 'reversed')),
	CONSTRAINT "holds_resolution_reason_check" CHECK ("holds"."resolution_reason" in ('verified', 'unverified_cap', 'unfollowed', 'unliked', 'comment_removed', 'account_gone', 'advertiser_rejected', 'unverifiable', 'admin')),
	CONSTRAINT "holds_amounts" CHECK ("holds"."reward_minor" >= 0 and "holds"."fee_minor" >= 0),
	CONSTRAINT "holds_period" CHECK ("holds"."ends_at" > "holds"."starts_at")
);
--> statement-breakpoint
CREATE TABLE "invariant_runs" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"results" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reservations" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"target_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"linked_account_id" uuid NOT NULL,
	"performer_platform_account_id" uuid NOT NULL,
	"state" text NOT NULL,
	"reserved_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"submitted_text" text,
	"text_fingerprint" text,
	"next_submit_at" timestamp with time zone,
	"reversal_reason" text,
	"ip_hash" text,
	"ua_hash" text,
	"version" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reservations_state_check" CHECK ("reservations"."state" in ('reserved', 'held', 'released', 'reversed', 'expired', 'cancelled')),
	CONSTRAINT "reservations_reversal_reason_check" CHECK ("reservations"."reversal_reason" in ('unfollowed', 'unliked', 'comment_removed', 'account_gone', 'advertiser_rejected', 'unverifiable', 'admin'))
);
--> statement-breakpoint
CREATE TABLE "task_checks" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"reservation_id" uuid NOT NULL,
	"purpose" text NOT NULL,
	"kind" text NOT NULL,
	"outcome" text NOT NULL,
	"source" text,
	"list_exhausted" boolean,
	"pages_read" integer,
	"checked_at" timestamp with time zone NOT NULL,
	"verification_check_id" uuid,
	CONSTRAINT "task_checks_purpose_check" CHECK ("task_checks"."purpose" in ('submit', 'recheck', 'gate', 'spot')),
	CONSTRAINT "task_checks_kind_check" CHECK ("task_checks"."kind" in ('follows', 'liked')),
	CONSTRAINT "task_checks_outcome_check" CHECK ("task_checks"."outcome" in ('verified', 'not_following', 'private', 'not_found', 'inconclusive'))
);
--> statement-breakpoint
CREATE TABLE "task_exclusions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"target_id" uuid NOT NULL,
	"platform_account_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"at" timestamp with time zone NOT NULL,
	CONSTRAINT "task_exclusions_target_account_unique" UNIQUE("target_id","platform_account_id"),
	CONSTRAINT "task_exclusions_reason_check" CHECK ("task_exclusions"."reason" in ('already_following', 'already_liked'))
);
--> statement-breakpoint
CREATE TABLE "strikes" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"user_id" uuid NOT NULL,
	"reservation_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"task_check_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "strikes_reservation_reason_unique" UNIQUE("reservation_id","reason"),
	CONSTRAINT "strikes_reason_check" CHECK ("strikes"."reason" in ('unfollowed_after_hold', 'unliked_after_hold', 'comment_removed_after_hold', 'admin'))
);
--> statement-breakpoint
CREATE TABLE "withdrawal_freezes" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"user_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"lifted_at" timestamp with time zone,
	"lifted_by" uuid
);
--> statement-breakpoint
ALTER TABLE "campaign_targets" ADD CONSTRAINT "campaign_targets_campaign_id_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaign_targets" ADD CONSTRAINT "campaign_targets_target_account_id_platform_accounts_id_fk" FOREIGN KEY ("target_account_id") REFERENCES "public"."platform_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaign_targets" ADD CONSTRAINT "campaign_targets_companion_of_target_id_campaign_targets_id_fk" FOREIGN KEY ("companion_of_target_id") REFERENCES "public"."campaign_targets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_advertiser_user_id_auth_users_id_fk" FOREIGN KEY ("advertiser_user_id") REFERENCES "public"."auth_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "holds" ADD CONSTRAINT "holds_reservation_id_reservations_id_fk" FOREIGN KEY ("reservation_id") REFERENCES "public"."reservations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "holds" ADD CONSTRAINT "holds_user_id_auth_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."auth_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "holds" ADD CONSTRAINT "holds_campaign_id_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "holds" ADD CONSTRAINT "holds_target_id_campaign_targets_id_fk" FOREIGN KEY ("target_id") REFERENCES "public"."campaign_targets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "holds" ADD CONSTRAINT "holds_performer_platform_account_id_platform_accounts_id_fk" FOREIGN KEY ("performer_platform_account_id") REFERENCES "public"."platform_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_target_id_campaign_targets_id_fk" FOREIGN KEY ("target_id") REFERENCES "public"."campaign_targets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_user_id_auth_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."auth_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_linked_account_id_linked_accounts_id_fk" FOREIGN KEY ("linked_account_id") REFERENCES "public"."linked_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_performer_platform_account_id_platform_accounts_id_fk" FOREIGN KEY ("performer_platform_account_id") REFERENCES "public"."platform_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_checks" ADD CONSTRAINT "task_checks_reservation_id_reservations_id_fk" FOREIGN KEY ("reservation_id") REFERENCES "public"."reservations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_exclusions" ADD CONSTRAINT "task_exclusions_target_id_campaign_targets_id_fk" FOREIGN KEY ("target_id") REFERENCES "public"."campaign_targets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_exclusions" ADD CONSTRAINT "task_exclusions_platform_account_id_platform_accounts_id_fk" FOREIGN KEY ("platform_account_id") REFERENCES "public"."platform_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strikes" ADD CONSTRAINT "strikes_user_id_auth_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."auth_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strikes" ADD CONSTRAINT "strikes_reservation_id_reservations_id_fk" FOREIGN KEY ("reservation_id") REFERENCES "public"."reservations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strikes" ADD CONSTRAINT "strikes_task_check_id_task_checks_id_fk" FOREIGN KEY ("task_check_id") REFERENCES "public"."task_checks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "withdrawal_freezes" ADD CONSTRAINT "withdrawal_freezes_user_id_auth_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."auth_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "withdrawal_freezes" ADD CONSTRAINT "withdrawal_freezes_lifted_by_auth_users_id_fk" FOREIGN KEY ("lifted_by") REFERENCES "public"."auth_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "campaign_targets_campaign_idx" ON "campaign_targets" USING btree ("campaign_id");--> statement-breakpoint
CREATE INDEX "campaign_targets_feed_idx" ON "campaign_targets" USING btree ("kind","created_at") WHERE "campaign_targets"."slots_taken" < "campaign_targets"."slots_total";--> statement-breakpoint
CREATE INDEX "campaigns_advertiser_idx" ON "campaigns" USING btree ("advertiser_user_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "campaigns_active_idx" ON "campaigns" USING btree ("id") WHERE "campaigns"."state" = 'active';--> statement-breakpoint
CREATE INDEX "holds_due_idx" ON "holds" USING btree ("next_check_at") WHERE "holds"."state" = 'holding';--> statement-breakpoint
CREATE INDEX "holds_performer_state_idx" ON "holds" USING btree ("performer_platform_account_id","state");--> statement-breakpoint
CREATE UNIQUE INDEX "reservations_one_per_user_target" ON "reservations" USING btree ("target_id","user_id") WHERE "reservations"."state" in ('reserved', 'held', 'released');--> statement-breakpoint
CREATE UNIQUE INDEX "reservations_comment_text_unique" ON "reservations" USING btree ("target_id","text_fingerprint") WHERE "reservations"."text_fingerprint" is not null and "reservations"."state" in ('reserved', 'held', 'released');--> statement-breakpoint
CREATE INDEX "reservations_user_state_idx" ON "reservations" USING btree ("user_id","state");--> statement-breakpoint
CREATE INDEX "reservations_expiry_idx" ON "reservations" USING btree ("expires_at") WHERE "reservations"."state" = 'reserved';--> statement-breakpoint
CREATE INDEX "reservations_performer_idx" ON "reservations" USING btree ("performer_platform_account_id");--> statement-breakpoint
CREATE INDEX "task_checks_reservation_idx" ON "task_checks" USING btree ("reservation_id","checked_at");--> statement-breakpoint
CREATE INDEX "strikes_user_idx" ON "strikes" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "withdrawal_freezes_one_active" ON "withdrawal_freezes" USING btree ("user_id") WHERE "withdrawal_freezes"."lifted_at" is null;
--> statement-breakpoint
CREATE FUNCTION "refuse_illegal_transition"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."state" IS DISTINCT FROM OLD."state"
    AND NOT (OLD."state" || '>' || NEW."state") = ANY (string_to_array(TG_ARGV[0], ',')) THEN
    RAISE EXCEPTION '% cannot change state from % to %', TG_TABLE_NAME, OLD."state", NEW."state";
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "campaigns_legal_transition" BEFORE UPDATE ON "campaigns" FOR EACH ROW EXECUTE FUNCTION "refuse_illegal_transition"('draft>active,draft>cancelled,active>paused,active>cancelling,active>completed,active>suspended,paused>active,paused>cancelling,paused>suspended,suspended>active,suspended>cancelling,cancelling>cancelled');
--> statement-breakpoint
CREATE TRIGGER "reservations_legal_transition" BEFORE UPDATE ON "reservations" FOR EACH ROW EXECUTE FUNCTION "refuse_illegal_transition"('reserved>held,reserved>expired,reserved>cancelled,held>released,held>reversed');
--> statement-breakpoint
CREATE TRIGGER "holds_legal_transition" BEFORE UPDATE ON "holds" FOR EACH ROW EXECUTE FUNCTION "refuse_illegal_transition"('holding>released,holding>reversed');
--> statement-breakpoint
CREATE TRIGGER "task_checks_append_only" BEFORE UPDATE OR DELETE ON "task_checks" FOR EACH ROW EXECUTE FUNCTION "refuse_append_only_change"();
--> statement-breakpoint
CREATE TRIGGER "strikes_append_only" BEFORE UPDATE OR DELETE ON "strikes" FOR EACH ROW EXECUTE FUNCTION "refuse_append_only_change"();
