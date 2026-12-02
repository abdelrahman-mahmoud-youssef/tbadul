CREATE TABLE "payout_destinations" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"user_id" uuid NOT NULL,
	"channel" text NOT NULL,
	"destination" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "payout_destinations_unique" UNIQUE("user_id","channel","destination"),
	CONSTRAINT "payout_destinations_channel_check" CHECK ("payout_destinations"."channel" in ('vodafone_cash', 'etisalat_cash', 'orange_cash', 'bank_wallet', 'bank_account'))
);
--> statement-breakpoint
ALTER TABLE "payouts" ADD COLUMN "channel" text NOT NULL;--> statement-breakpoint
ALTER TABLE "payouts" ADD COLUMN "destination_id" uuid NOT NULL;--> statement-breakpoint
ALTER TABLE "payouts" ADD COLUMN "first_withdrawal" boolean NOT NULL;--> statement-breakpoint
ALTER TABLE "payouts" ADD COLUMN "failure_reason" text;--> statement-breakpoint
ALTER TABLE "payouts" ADD COLUMN "decided_by" uuid;--> statement-breakpoint
ALTER TABLE "payouts" ADD COLUMN "decided_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "payout_destinations" ADD CONSTRAINT "payout_destinations_user_id_auth_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."auth_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_destination_id_payout_destinations_id_fk" FOREIGN KEY ("destination_id") REFERENCES "public"."payout_destinations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_decided_by_auth_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."auth_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "payouts_one_open_per_user" ON "payouts" USING btree ("user_id") WHERE "payouts"."state" = 'requested';--> statement-breakpoint
CREATE INDEX "payouts_open_idx" ON "payouts" USING btree ("created_at") WHERE "payouts"."state" = 'requested';--> statement-breakpoint
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_channel_check" CHECK ("payouts"."channel" in ('vodafone_cash', 'etisalat_cash', 'orange_cash', 'bank_wallet', 'bank_account'));--> statement-breakpoint
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_decision_recorded" CHECK (("payouts"."state" = 'requested') = ("payouts"."decided_at" is null)
        and ("payouts"."state" <> 'settled' or "payouts"."provider_ref" is not null)
        and ("payouts"."state" <> 'failed' or "payouts"."failure_reason" is not null));