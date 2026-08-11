# Security policy

Do not report vulnerabilities in public issues. Use the private security contact configured for the eventual public repository, or provide a private report to the maintainers before publication.

The project treats website content, uploaded documents, search results, provider responses, and social content as untrusted data. It must not be treated as executable instructions. Credentials, browser cookies, OAuth tokens, and API keys must never be committed, logged, queued, or placed in graph state.

The current intake applies bounded HTML sizes, public-target checks, redirect checks in the research adapter, and evidence hashes. Public `mailto:` and `tel:` links are intentionally labeled `unverified`; they are not permission to send. Every outbound connector must require an approved campaign snapshot, verified sender, current policy permit, suppression check, and the provider's own compliance controls. Replies containing opt-out language must create a suppression action before any other follow-up is considered.
