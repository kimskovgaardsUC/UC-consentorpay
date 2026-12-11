# Usercentrics Consent or Pay with Supertab: setup guide (test version)

Readers who click "Reject and Subscribe" in the Usercentrics Consent or Pay banner pay with Supertab. Paying readers do not see the banner again for as long as their Supertab access lasts. One script connects the two: `uc-supertab.js`.

Live demo: https://kimskovgaardsuc.github.io/UC-consentorpay/supertab/

## What you need

- Usercentrics CMP (v3 web) with Consent or Pay enabled in the Admin UI.
- A Supertab merchant account: https://business.supertab.co
- In Supertab: a Website with your domain as URL, and one offering (time pass or subscription) to sell from the banner.

## Step 1: Supertab

1. In the Business Portal, create a Website. Use the URL of the page readers should return to after paying.
2. Create the offering, for example "Ad-free access, 1 month". Note the offering ID (`offering.…`).
3. Under Organization / Websites, open the "..." menu next to the Website and copy the test client ID (`test_client.…`). Use the live client ID once the identity check is done.

The Merchant API key and secret are not needed. Never put them in a web page.

## Step 2: the page

Add the connector directly before the Usercentrics script, without `async` or `defer`:

```html
<script src="uc-supertab.js"
        data-client-id="test_client.xxxx"
        data-offering-id="offering.xxxx"
        data-merchant-name="Your site"
        data-mode="overlay"></script>

<script src="https://web.cmp.usercentrics.eu/tcf/stub.js"></script>
<script id="usercentrics-cmp" src="https://web.cmp.usercentrics.eu/ui/loader.js" data-settings-id="YOUR_SETTINGS_ID" async></script>
```

Optional attributes: `data-content-key` (fix the Supertab content key instead of reading it from the offering), `data-recheck-minutes` (default 60), `data-provisional-hours` (default 24), `data-debug="true"`.

## Step 3: Usercentrics Admin UI

Choose one mode.

| Mode | What the reader sees | Admin UI setting |
| --- | --- | --- |
| `overlay` (recommended) | Supertab checkout opens on top of the page, the reader stays on the article | No link needed. The connector catches the clicks on "Reject and Subscribe" and "Log in". Set any Login URL (for example your login page) so the "Log in" link is shown in the banner. |
| `redirect` | The reader goes to Supertab's checkout page and comes back after paying | "Reject and Subscribe" URL = `https://purchase.supertab.co/?client_id=test_client.xxxx&offering_id=offering.xxxx`. Login URL = a page like `login.html` in this folder. Add that login page to "Exclude pages". |

In both modes:

- Decide whether a TCF string is passed on for paying readers. This decides whether ads are shown to them.
- Add Supertab to the service list as an essential service, since it runs for readers who rejected consent (to be confirmed with Legal).

## Step 4: test

1. Open the page in a private window. The Consent or Pay banner shows.
2. Click "Reject and Subscribe" and pay with the Supertab test card `4242 4242 4242 4242`, any future date, any CVC.
3. The banner closes and the CMP records "deny all". Reload: the banner stays hidden.
4. Open the page in a second browser and use "Log in" in the banner with the same Supertab account. The banner closes there too.

## How it works

| What has to happen | How the connector does it |
| --- | --- |
| Recognise paying readers before the banner loads | Reads the cached Supertab entitlement from localStorage and sets `UC_UI_SUPPRESS_CMP_DISPLAY = true` while it is valid |
| Take payment from the banner | `overlay`: catches the click and runs `createPurchase().startPurchase()` from Supertab.js. `redirect`: the banner link goes to Supertab's hosted checkout |
| Record the choice and close the banner | After a completed purchase: `__ucCmp.denyAllConsents()` and `__ucCmp.closeCmp()` |
| Let returning payers back in | "Log in" runs `auth.start()` and `api.checkEntitlement()` in Supertab.js |
| Show the banner again when access ends | The cache holds Supertab's expiry date. On later page loads the connector re-checks with Supertab in the background and calls `__ucCmp.showFirstLayer()` when access has ended |
| Keep Supertab away from readers who consent | Supertab.js is only loaded after a click on Subscribe or Log in, or when the browser already holds a Supertab entitlement |

Page events: `window.addEventListener('ucSupertab', e => …)` with `e.detail.type` = `access`, `revoked`, `abandoned`, `no-access` or `error`. Use them to hide ad slots or unlock content.

## Known limits of this test version

- The entitlement cache is client-side. A technical user can fake it, as with any cookie-based Consent or Pay setup. A server-side check needs the Supertab Merchant API and a backend.
- In `redirect` mode, the return from Supertab's checkout is not verified in the browser. Access is provisional (24 hours) until the reader logs in with Supertab once on the site.
- Webhooks and the event catalog in the Supertab Business Portal (for example `purchase.completed`) need a server endpoint. They are only needed to sync purchases into the publisher's own systems, not for the banner.
- Supertab.js sends a Google Analytics request and loads Sentry when it starts. This happens after the reader has rejected consent. To be reviewed with Supertab and Legal.
- One Supertab Website covers one domain. Several domains need one setup each.
- The connector depends on the banner's element IDs (`uc-cop-subscribe-button`, `cop-login-link`). A CMP release that changes them breaks `overlay` mode, `redirect` mode keeps working.
