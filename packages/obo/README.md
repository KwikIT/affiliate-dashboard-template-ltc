# @kwikit/obo

Order on behalf of (OBO): a rep orders in the store for someone in their downline.

- **Authorization** (`authorizeObo`): the target must be in the payer's ByDesign downline (genealogy).
  The rule is any depth or direct only (`OBO_TREE_RULE`). Every refusal is logged.
- **Recipient links** (`recipientOptions`, `storeUrl`, `orderParams`, `identityParams`): one store link per
  saved address, per the theme contract, with strict encoding (`+` → `%2B`, space → `%20`).
- **Order attributes** (`readOboAttributes`): reads the theme's attributes from an order and fails closed.
  Attribute names are config (`DEFAULT_ATTRIBUTE_NAMES` are AVA's).
- **Validation and attribution** (`validateObo`, `attributeOboOrder`, `secretMatches`): one decision for
  Shopify Flow's validate call and for the orders intake. The payer always comes from a session, never
  from the `obo_*` link params.
- **Attribution on ingest** (`withOboAttribution`): wraps the orders intake's store. An allowed OBO order is
  credited to the recipient (`rep_source = "obo"`); a refused or unverifiable one gets no rep, never the payer's.
- **Listings** (`placedForOthers`, `placedForMe`, `summarizePlacedOrder`): built on `@kwikit/rep-scope`
  predicates, so the rep always comes from the request's scope. Drizzle WHERE clauses in `@kwikit/obo/drizzle`.

Framework-free. Brand-specific lookups (Shopify customer, wallet → RepDID, phone format) are hooks.
The skill is [integrate-obo](SKILL.md). The AVA review is in [AVA-REVIEW.md](AVA-REVIEW.md).
