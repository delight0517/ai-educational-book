# Search and measurement setup

The six language pages describe Windows writing and study workflows. They are included in the sitemap and linked from the homepage. Search indexing is decided by search engines.

For optional GA4 measurement set repository variable AIEB_GA4_MEASUREMENT_ID to the web stream ID (G-…). Visitors must opt in. No analytics script loads before consent. The site records page views and install link clicks, not installations or desktop activity.

For daily reports set AIEB_GA4_PROPERTY_ID to the numeric GA4 property ID and AIEB_GA4_SERVICE_ACCOUNT_JSON to a repository Actions secret containing a service account JSON with Viewer access to that property and the Analytics Data API enabled. Never commit credentials. Reports are stored as Actions artifacts. The first positive 28-day view count is retained as the baseline in successive reports. Session conversion is estimated from sessions with install_click divided by sessions. Desktop active usage requires separate opt-in instrumentation and is currently unmeasured. Configure a dedicated property or ensure the path filter uniquely identifies this site.

Verify the site in Google Search Console and submit the sitemap. Check indexing and queries by country there. GA4 measures consenting web visitors only and cannot prove total reach.
