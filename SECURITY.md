# Security policy

- Never commit API keys, `.env` files, raw marketplace datasets, private vector stores or identifiable experiment records.
- The local development API binds to `127.0.0.1` by default. Do not expose it publicly without production-grade authentication, rate limiting, TLS and secret management.
- If a credential has been committed or shared, revoke it at the provider immediately and create a replacement. Removing it from the latest commit does not remove it from Git history.
- Report security issues privately to the repository maintainer rather than publishing credentials or personal data in an issue.
