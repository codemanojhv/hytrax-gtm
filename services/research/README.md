# Research service

This service is the isolated Python boundary for public-web extraction, Crawl4AI, and Agent Reach adapters.

It is not exposed directly to the internet. In production it runs as a non-root Cloudflare Container invoked by a Worker through an authenticated internal route. It receives a signed, bounded job and returns normalized evidence only.

Agent Reach session-dependent capabilities remain on the user’s local Reach Runner. Browser cookies and provider credentials must never be sent to this service or persisted in the SaaS database.
