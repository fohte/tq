# public.task_link_parses

## Description

Task references extracted from each task description, page, and comment, reused while the content is unchanged.

## Columns

| Name         | Type                     | Default | Nullable | Children | Parents                                         | Comment                                                                                                                              |
| ------------ | ------------------------ | ------- | -------- | -------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| id           | bigint                   |         | false    |          |                                                 |                                                                                                                                      |
| task_id      | text                     |         | false    |          | [public.tasks](public.tasks.md)                 | Task that owns the parsed content.                                                                                                   |
| page_id      | text                     |         | true     |          | [public.task_pages](public.task_pages.md)       | Parsed page; null unless the content is a page.                                                                                      |
| comment_id   | text                     |         | true     |          | [public.task_comments](public.task_comments.md) | Parsed comment; null unless the content is a comment. The content is the task description when page_id and comment_id are both null. |
| content_hash | text                     |         | false    |          |                                                 | Hash of the extraction rules and the content the references were extracted from.                                                     |
| refs         | jsonb                    |         | false    |          |                                                 | Task numbers and IDs written in the content, before they are resolved to tasks.                                                      |
| created_at   | timestamp with time zone | now()   | false    |          |                                                 |                                                                                                                                      |
| updated_at   | timestamp with time zone | now()   | false    |          |                                                 |                                                                                                                                      |

## Constraints

| Name                                            | Type        | Definition                                                              |
| ----------------------------------------------- | ----------- | ----------------------------------------------------------------------- |
| task_link_parses_content_hash_not_null          | n           | NOT NULL content_hash                                                   |
| task_link_parses_created_at_not_null            | n           | NOT NULL created_at                                                     |
| task_link_parses_id_not_null                    | n           | NOT NULL id                                                             |
| task_link_parses_refs_not_null                  | n           | NOT NULL refs                                                           |
| task_link_parses_target_exclusive_check         | CHECK       | CHECK ((NOT ((page_id IS NOT NULL) AND (comment_id IS NOT NULL))))      |
| task_link_parses_task_id_not_null               | n           | NOT NULL task_id                                                        |
| task_link_parses_updated_at_not_null            | n           | NOT NULL updated_at                                                     |
| task_link_parses_comment_id_task_comments_id_fk | FOREIGN KEY | FOREIGN KEY (comment_id) REFERENCES task_comments(id) ON DELETE CASCADE |
| task_link_parses_page_id_task_pages_id_fk       | FOREIGN KEY | FOREIGN KEY (page_id) REFERENCES task_pages(id) ON DELETE CASCADE       |
| task_link_parses_task_id_tasks_id_fk            | FOREIGN KEY | FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE            |
| task_link_parses_pkey                           | PRIMARY KEY | PRIMARY KEY (id)                                                        |
| task_link_parses_body_unique                    | UNIQUE      | UNIQUE NULLS NOT DISTINCT (task_id, page_id, comment_id)                |

## Indexes

| Name                            | Definition                                                                                                                                |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| task_link_parses_pkey           | CREATE UNIQUE INDEX task_link_parses_pkey ON public.task_link_parses USING btree (id)                                                     |
| task_link_parses_body_unique    | CREATE UNIQUE INDEX task_link_parses_body_unique ON public.task_link_parses USING btree (task_id, page_id, comment_id) NULLS NOT DISTINCT |
| idx_task_link_parses_page_id    | CREATE INDEX idx_task_link_parses_page_id ON public.task_link_parses USING btree (page_id) WHERE (page_id IS NOT NULL)                    |
| idx_task_link_parses_comment_id | CREATE INDEX idx_task_link_parses_comment_id ON public.task_link_parses USING btree (comment_id) WHERE (comment_id IS NOT NULL)           |

## Relations

```mermaid
erDiagram

"public.task_link_parses" }o--|| "public.tasks" : "FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE"
"public.task_link_parses" }o--o| "public.task_pages" : "FOREIGN KEY (page_id) REFERENCES task_pages(id) ON DELETE CASCADE"
"public.task_link_parses" }o--o| "public.task_comments" : "FOREIGN KEY (comment_id) REFERENCES task_comments(id) ON DELETE CASCADE"

"public.task_link_parses" {
  bigint id
  text task_id FK
  text page_id FK
  text comment_id FK
  text content_hash
  jsonb refs
  timestamp_with_time_zone created_at
  timestamp_with_time_zone updated_at
}
"public.tasks" {
  text id
  text title
  text description
  text status
  date start_date
  date due_date
  text parent_id FK
  text project_id FK
  text recurrence_rule_id FK
  text context
  timestamp_with_time_zone created_at
  timestamp_with_time_zone updated_at
  integer number
  text status_reason
  timestamp_with_time_zone remind_at
  text template_id FK
  date occurrence_date
  uuid description_template_id FK
  integer priority
}
"public.task_pages" {
  text id
  text task_id FK
  text title
  text content
  integer sort_order
  timestamp_with_time_zone created_at
  timestamp_with_time_zone updated_at
  text format
}
"public.task_comments" {
  text id
  text task_id FK
  text content
  timestamp_with_time_zone created_at
  timestamp_with_time_zone updated_at
}
```

---

> Generated by [tbls](https://github.com/k1LoW/tbls)
