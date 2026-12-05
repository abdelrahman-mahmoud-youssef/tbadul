CREATE TABLE "telegram_link_codes" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"code" text NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"telegram_user_id" text,
	CONSTRAINT "telegram_link_codes_code_unique" UNIQUE("code"),
	CONSTRAINT "telegram_link_codes_used_check" CHECK (("telegram_link_codes"."used_at" is null) = ("telegram_link_codes"."telegram_user_id" is null))
);
--> statement-breakpoint
CREATE TABLE "telegram_poll_offsets" (
	"id" integer PRIMARY KEY NOT NULL,
	"next_offset" bigint NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "telegram_poll_offsets_single_row" CHECK ("telegram_poll_offsets"."id" = 1)
);
--> statement-breakpoint
ALTER TABLE "telegram_link_codes" ADD CONSTRAINT "telegram_link_codes_user_id_auth_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."auth_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "telegram_link_codes_user_idx" ON "telegram_link_codes" USING btree ("user_id");