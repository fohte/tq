CREATE TABLE "task_link_exclusions" (
	"source_task_id" text NOT NULL,
	"target_task_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "task_link_exclusions_source_task_id_target_task_id_pk" PRIMARY KEY("source_task_id","target_task_id")
);
--> statement-breakpoint
ALTER TABLE "task_link_exclusions" ADD CONSTRAINT "task_link_exclusions_source_task_id_tasks_id_fk" FOREIGN KEY ("source_task_id") REFERENCES "public"."tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_link_exclusions" ADD CONSTRAINT "task_link_exclusions_target_task_id_tasks_id_fk" FOREIGN KEY ("target_task_id") REFERENCES "public"."tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_task_link_exclusions_target_task_id" ON "task_link_exclusions" USING btree ("target_task_id");
