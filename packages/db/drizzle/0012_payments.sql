CREATE TABLE "payment_intents" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"user_id" uuid NOT NULL,
	"amount_minor" bigint NOT NULL,
	"provider" text NOT NULL,
	"special_reference" uuid NOT NULL,
	"provider_order_ref" text,
	"state" text NOT NULL,
	"version" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payment_intents_special_reference_unique" UNIQUE("special_reference"),
	CONSTRAINT "payment_intents_state_check" CHECK ("payment_intents"."state" in ('created', 'paid', 'failed', 'expired')),
	CONSTRAINT "payment_intents_amount_positive" CHECK ("payment_intents"."amount_minor" > 0)
);
--> statement-breakpoint
CREATE TABLE "payouts" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"user_id" uuid NOT NULL,
	"amount_minor" bigint NOT NULL,
	"currency" char(3) NOT NULL,
	"state" text NOT NULL,
	"provider" text NOT NULL,
	"provider_ref" text,
	"client_reference" uuid NOT NULL,
	"version" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payouts_client_reference_unique" UNIQUE("client_reference"),
	CONSTRAINT "payouts_state_check" CHECK ("payouts"."state" in ('requested', 'settled', 'failed')),
	CONSTRAINT "payouts_currency_check" CHECK ("payouts"."currency" in ('EGP')),
	CONSTRAINT "payouts_amount_positive" CHECK ("payouts"."amount_minor" > 0)
);
--> statement-breakpoint
ALTER TABLE "payment_intents" ADD CONSTRAINT "payment_intents_user_id_auth_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."auth_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_user_id_auth_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."auth_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "payment_intents_provider_order_unique" ON "payment_intents" USING btree ("provider_order_ref") WHERE "payment_intents"."provider_order_ref" is not null;--> statement-breakpoint
CREATE INDEX "payouts_user_idx" ON "payouts" USING btree ("user_id","created_at");
--> statement-breakpoint
CREATE TRIGGER "payouts_legal_transition" BEFORE UPDATE ON "payouts" FOR EACH ROW EXECUTE FUNCTION "refuse_illegal_transition"('requested>settled,requested>failed');
