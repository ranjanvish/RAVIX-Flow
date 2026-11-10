# RAVIX Flow 2.1 — Privacy

RAVIX Flow 2.1 is designed so the extension itself does not collect, sell, or transmit your prompts, images, videos, Google account information, browsing history, or extension logs to the extension developer.

## What stays local
- Extension settings, queue state, usage counters, and diagnostic logs are stored in Chrome extension storage on your device.
- The local RAVIX Flow bridge communicates with the extension through localhost.
- RAVIX Flow does not use an analytics, telemetry, crash-reporting, or license-validation service.

## What the extension can access
The extension operates on Google Flow pages and uses only the Chrome capabilities required for its automation workflow. It can inspect and interact with the Flow tab, and it can observe relevant Flow network activity in the page to capture generation results. That information is used locally to operate the extension and download results.

## Third parties
Your normal use of Google Flow remains subject to Google's own privacy practices and account/session handling. Opening an external support, documentation, GitHub, or other web link is a normal browser navigation and is outside the extension's automatic data collection.

## Security limitation
No browser extension can guarantee zero risk from every future browser, website, or supply-chain vulnerability. This build minimizes permissions and removes the extension's automatic developer-controlled data channels.


## Selector update channel (v2.2)

To remain resilient when Google Flow changes its interface, v2.2 may request a small, public, static selector configuration from GitHub at:
`https://raw.githubusercontent.com/ranjanvish/RAVIX-Flow/main/flow-selectors.json`

This request contains no prompt, image, video, Google account information, generated media, queue contents, or extension logs. It is only a GET request for selector metadata. If the file is unavailable, invalid, or unreachable, the extension continues using its bundled selectors and any previously cached valid selector configuration.

GitHub may still observe normal network metadata such as the connecting IP address and request time. Users who require zero third-party network requests can remove the `raw.githubusercontent.com` host permission and disable this update channel; bundled/cached selectors remain the fallback.
