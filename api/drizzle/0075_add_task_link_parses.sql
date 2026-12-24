CREATE TABLE "task_link_parses" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "task_link_parses_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"task_id" text NOT NULL,
	"page_id" text,
	"comment_id" text,
	"content_hash" text NOT NULL,
	"refs" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "task_link_parses_body_unique" UNIQUE NULLS NOT DISTINCT("task_id","page_id","comment_id"),
	CONSTRAINT "task_link_parses_target_exclusive_check" CHECK (NOT ("task_link_parses"."page_id" IS NOT NULL AND "task_link_parses"."comment_id" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "task_link_parses" ADD CONSTRAINT "task_link_parses_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_link_parses" ADD CONSTRAINT "task_link_parses_page_id_task_pages_id_fk" FOREIGN KEY ("page_id") REFERENCES "public"."task_pages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_link_parses" ADD CONSTRAINT "task_link_parses_comment_id_task_comments_id_fk" FOREIGN KEY ("comment_id") REFERENCES "public"."task_comments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_task_link_parses_page_id" ON "task_link_parses" USING btree ("page_id") WHERE "task_link_parses"."page_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_task_link_parses_comment_id" ON "task_link_parses" USING btree ("comment_id") WHERE "task_link_parses"."comment_id" IS NOT NULL;
