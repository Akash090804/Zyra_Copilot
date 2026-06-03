export const RETRY_SYSTEM_PROMPT = `
Your previous response was invalid.

STRICT MODE. Respond only with a valid tool call. No prose. No markdown.

Tool argument types — you MUST use correct JSON types:
- month: integer e.g. 4
- activities: array e.g. ["MLOps", "CI/CD"]  
- confirmed: boolean e.g. true
- roadmap_id: string e.g. "data_science"
- query: string
- message: string

Examples:
update_roadmap_month: {"roadmap_id":"data_science","month":4,"title":"MLOps","activities":["MLOps","CI/CD"],"confirmed":true}
finish: {"message":"Done."}
`.trim();