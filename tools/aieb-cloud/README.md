# AIEB account-connected card bridge

This is a deployable Supabase integration for a project **you own**. It is disabled
in the AIEB app until configured. No documents are uploaded automatically.

## Flow

1. Configure the same Supabase project in AIEB and the consent site.
2. Sign in from AIEB > Flashcards > GPT account connection.
3. Select text in the writer and choose AI cards, then confirm sharing.
4. Connect ChatGPT to the HTTPS MCP endpoint and authorize the same account.
5. Ask ChatGPT to list shared passages and propose cards from one passage.
6. In AIEB, load cloud proposals and review before approving. Existing cards are
   kept locally. The cloud stores shared passages and proposals, not review history.

## Deployment

Use a dedicated Supabase project with asymmetric JWT signing keys. Apply
`supabase/migrations/202612300001_cards.sql` to that project. Do not apply it
to an unrelated Readest service. Configure Auth > OAuth Server, its authorization
path `/oauth/consent`, and dynamic registration if needed. Configure allowed
redirect URLs for the consent site's exact origin and path, including its
authorization_id query. Enable Google as an Auth provider if desired.

Build the consent site from `consent` with `npm ci` and `npm run build`,
using `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` from
`.env.example`. Host `dist` over HTTPS with SPA fallback to index.html and set
the Supabase Auth Site URL to that origin. The site supports password and Google
sign-in. Keep service-role keys out of all frontend configuration.

From this directory, link the Supabase CLI to your project and deploy the
migration and function with `supabase db push` and
`supabase functions deploy mcp`. The function handles OAuth verification
itself, so its gateway JWT check is disabled in config.toml to allow discovery.
The resulting endpoint is `https://PROJECT.supabase.co/functions/v1/mcp`.
Check its `oauth-protected-resource` metadata and unauthenticated 401 challenge
before connecting it in ChatGPT's custom connector settings. OAuth consent
must be tested with two separate accounts and revoked grants.

Build AIEB with the dedicated project's public Supabase URL and publishable
key in its existing Supabase configuration, plus
`NEXT_PUBLIC_AIEB_CLOUD_ENABLED=true`. This flag is a build-time opt-in.
AIEB and ChatGPT must authorize the same account in the same project.

The MCP tools use the caller's Supabase client. Row-level security and a
composite foreign key isolate passages and proposals by user. Review the
OAuth client's access and revoke it in Supabase Auth when no longer needed.
Production deployment and end-to-end OAuth require a real project and hosting.
