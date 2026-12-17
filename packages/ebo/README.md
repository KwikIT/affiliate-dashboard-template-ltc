# @kwikit/ebo

Enroll on behalf of (EBO): a rep signs up a new **customer** from the dashboard, under a sponsor from
their downline, and the customer lands in the store's enrollment with everything prefilled.

- **The dashboard never writes to ByDesign.** The customer becomes a rep only after purchase and
  signup in the store; the store handles that.
- **Sponsor rule** (`authorizeEbo(scope, sponsorRepDid)`): the sponsor is the acting rep or someone in
  their ByDesign downline, as `@kwikit/rep-scope` sees it (tree rule included). Refused and logged otherwise.
  `searchSponsors` feeds the picker with the same rule.
- **Redirect** (`buildEnrollLink`, `enrollParams`): the theme contract, with strict encoding
  (`+` → `%2B`, space → `%20`), built on `@kwikit/obo`'s link code.
- **Market address formatters** (`formatterRegistry`, `MarketFormatter`): one per country. CN ships as the
  reference (`cnFormatter`: district in front of address1, Shopify zone codes, +86 mobiles).
- **The submit handler** (`enrollOnBehalf`): form check, market check, sponsor check, optional
  "email already has an account" hook, then the link. Session-as-self: the acting rep never changes.

Framework-free. The skill is [integrate-ebo](SKILL.md). The AVA review is in [AVA-REVIEW.md](AVA-REVIEW.md).
