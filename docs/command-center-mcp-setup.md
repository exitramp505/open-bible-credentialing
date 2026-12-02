# Private Command Center MCP — staged setup

This is a first implementation for active East applicant lookup and attachment intake, not an activated production integration.

Intended resource: https://open-bible-credentialing.netlify.app/mcp
Authorization server: https://mlooqudhhjujqyheeypl.supabase.co/auth/v1
Consent page: https://open-bible-credentialing.netlify.app/oauth/consent

Keep dynamic OAuth client registration disabled. Register one dedicated client with the exact redirect URI displayed by the ChatGPT plugin management page, and configure CC_MCP_CLIENT_ID and CC_MCP_REDIRECT_URI in Netlify functions only. Use email scope; do not request openid unless asymmetric signing is configured and validated. Do not store the OAuth client secret in GitHub.

IMPORTANT: Supabase currently may issue aud=authenticated instead of the RFC 8707 resource audience. Before enabling the plugin, verify that the project's existing custom access token hook (if any) can be safely extended to bind ONLY the dedicated client's tokens to the MCP resource. Preserve all other claims and existing login behavior. Confirm through an actual OAuth exchange and refresh that the dedicated client ID and exact resource audience are present and the Auth server accepts the token. If this cannot be accomplished safely, use a separate standards-compliant OAuth broker. Do not relax token validation. Audit existing RLS and API endpoints for OAuth-client token access before granting production authorization.

CC_MCP_FILE_HOSTS must contain exact trusted OpenAI file download hostnames, verified using a non-confidential test attachment; no wildcards, arbitrary hosts, redirects or public buckets. One file per call, max 20 MB. Document bytes are hashed and verified after private storage upload; receipt and index are retryable and existing completion decisions are untouched. If the transfer fails, it must not be reported as complete. Never log attachment URLs or access tokens.

Activation sequence: pass CI; verify protected-resource discovery; configure dedicated OAuth client and resource-bound tokens; test non-staff denial, expired/wrong audience/client denial, consent, token refresh, and revocation; verify a synthetic attachment and duplicate retry; test private document preview/download; only then authorize and transfer actual applicant documents. No changes to existing production database authentication or hooks are made in this branch.
