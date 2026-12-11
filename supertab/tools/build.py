import re, html, sys
import os
root = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
DEMO_CLIENT = 'test_client.55b17d66-91d7-446c-a949-06f6ab7316ec'
DEMO_OFFERING = 'offering.2ea17398-8408-438b-bc03-7b87338cfadd'
DEMO_SETTINGS = '7EFOlAIKmt78Ob'
src = open(root + '/uc-supertab.js').read()
parts = {}
for m in re.finditer(r'  // ---- (\d+)\. [^\n]*\n(.*?)(?=\n  // ---- \d+\.|\n\}\)\(\);)', src, re.S):
    parts[int(m.group(1))] = m.group(2).rstrip()
CMP_TAGS = '''<script src="https://web.cmp.usercentrics.eu/tcf/stub.js"></script>
<script id="usercentrics-cmp" src="https://web.cmp.usercentrics.eu/ui/loader.js" data-settings-id="YOUR_SETTINGS_ID" async></script>'''
SNIPPET = '<!-- Supertab x Usercentrics Consent or Pay -->\n<script>\n' + src.rstrip() + '\n</script>\n\n<!-- Usercentrics CMP -->\n' + CMP_TAGS

def code(n):
    body = '\n'.join(l[2:] if l.startswith('  ') else l for l in parts[n].split('\n'))
    return '<div class="codebox"><button class="btn copy" onclick="copyCode(this)">Copy</button><pre><code>' + html.escape(body) + '</code></pre></div>'

UC = 'https://usercentrics.document360.io/docs/en/'
ST = 'https://docs.supertab.co/'
PUB = '<span class="tag pub">Public API</span>'
NP = '<span class="tag np">Not documented</span>'
def api(items):
    return '<ul class="apis">' + ''.join('<li>%s <code>%s</code>, <a href="%s">docs</a></li>' % (PUB if pub else NP, name, url) if url else '<li>%s %s</li>' % (PUB if pub else NP, name) for pub, name, url in items) + '</ul>'

steps = [
 (1, 'Configuration', 'Your two Supertab IDs, and the two hash values you entered in the Admin UI (step 2).', []),
 (2, 'Hide the banner for readers with active access', 'Runs before the CMP loads. If this browser holds an unexpired Supertab entitlement, the banner is suppressed. The CMP still loads and serves its APIs.', [(True, 'UC_UI_SUPPRESS_CMP_DISPLAY', UC + 'control-ui')]),
 (3, 'Wait for the CMP', 'Every <code>__ucCmp</code> call waits until the CMP is ready, using the documented guard pattern.', [(True, 'UC_UI_INITIALIZED', UC + 'uc-ui-initialized'), (True, '__ucCmp.isInitialized()', UC + 'control-functionality')]),
 (4, 'Load Supertab.js on demand', 'Supertab.js is loaded only when the reader clicks Subscribe or Log in, or when access is cached. Readers who accept consent never load it. <code>withTimeout</code> covers a Supertab.js behaviour: <code>createPurchase</code> does not reject when the client ID is unknown.', [(True, 'supertab.global.js, loadSupertab(), new Supertab({ clientId })', ST + 'supertab-js/installation')]),
 (5, 'Check, grant and revoke access', 'Access is checked against all content keys of the Supertab Website. Granting access stores the entitlement, records the rejection of consent and closes the banner. Revoking clears it and shows the banner.', [(True, 'api.retrieveSite(), api.checkEntitlement()', ST + 'supertab-js/reference/api'), (True, '__ucCmp.denyAllConsents(), __ucCmp.saveConsents()', UC + 'control-functionality'), (True, '__ucCmp.closeCmp(), __ucCmp.showFirstLayer()', UC + 'control-ui')]),
 (6, 'Subscribe', 'Closes the banner and opens Supertab checkout on top of the page. Completed: access is granted. Abandoned or failed: the banner comes back.', [(True, 'createPurchase(), startPurchase(), destroy()', ST + 'supertab-js/reference/create-purchase')]),
 (7, 'Log in', 'Opens the Supertab login window, then checks access.', [(True, 'auth.start()', ST + 'supertab-js/reference/auth')]),
 (8, 'Banner links', 'The banner link opens the URL from the Admin UI. On that page, only the hash changes: the script reacts, removes the hash so the next click works again, and starts the flow. On any other page of your site, the browser loads the Admin UI page first. The script then starts the flow on load and sends the reader back to the article afterwards.', [(False, 'A hash in the Reject and Subscribe URL and Login URL fields. The fields are documented as redirect URLs. The CMP follows them as a normal navigation, which keeps the page when only the hash differs. Verified on CMP 4.37.0.', None)]),
 (9, 'Re-check access on later page loads', 'Every 60 minutes (or once access has expired) the script asks Supertab again. Still active: the expiry is updated, which also covers renewed subscriptions. Ended: the banner comes back. No Supertab session in this browser: the cached state is kept until it expires.', [(True, 'auth.start({ silently: true })', ST + 'supertab-js/reference/auth')]),
 (10, 'Page API', 'For your own buttons and for reacting to access, see Events below.', []),
]
walk = ''
for n, title, text, apis in steps:
    walk += '<h3>%d. %s</h3><p>%s</p>%s%s' % (n, title, text, api(apis), code(n))

page = '''<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Consent or Pay with Supertab - Implementation guide</title>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link href="https://fonts.googleapis.com/css2?family=Roboto:wght@400;500&family=Roboto+Condensed:wght@400;700&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="demo.css">
</head>
<body>
    <header class="masthead">
        <div class="masthead-inner">
            <a class="logo" href="index.html">UC <span>DAILY</span></a>
            <nav>
                <a href="index.html">Demo</a>
                <a href="guide.html" class="active">Implementation guide</a>
                <a href="../index.html">Consent or Pay demo</a>
            </nav>
        </div>
    </header>

    <main class="page single">
        <div class="guide">
            <div class="kicker">Usercentrics x Supertab</div>
            <h1>Consent or Pay with Supertab: implementation</h1>
            <p>"Reject and Subscribe" opens Supertab checkout on top of the page. Paying readers do not see the banner while their access is active. Requires Usercentrics CMP v3 (web) with Consent or Pay enabled, and a Supertab merchant account.</p>
            <p>Labels: %(PUB)s documented by Usercentrics or Supertab. %(NP)s works today, not documented.</p>

            <h2>1. Supertab Business Portal</h2>
            <ol>
                <li><strong>Organization &rarr; Websites</strong>: create a Website with the root URL of your domain (<code>https://www.yoursite.com</code>).</li>
                <li><strong>Offerings</strong>: create a subscription or time pass. Copy the offering ID from the page URL: <code>.../offerings/offering.xxxx/...</code></li>
                <li><strong>Organization &rarr; Websites &rarr; "..."</strong>: copy the test client ID (<code>test_client.xxxx</code>). Switch to the live client ID after the identity check.</li>
            </ol>

            <h2>2. Usercentrics Admin UI</h2>
            <p>Implementation &rarr; Consent or Pay:</p>
            <table>
                <tr><th>Field</th><th>Value</th></tr>
                <tr><td>Reject and Subscribe URL</td><td><code>https://www.yoursite.com/#supertab-subscribe</code> %(NP)s</td></tr>
                <tr><td>Login URL</td><td><code>https://www.yoursite.com/#supertab-login</code> %(NP)s</td></tr>
                <tr><td>Include TCF signal for paying users</td><td>Your choice. Decides whether ads with a TCF signal are shown to paying readers.</td></tr>
            </table>
            <p>Any page of your site that loads the script works as the URL. Readers on that page stay on it. Readers on other pages pass through it and return to their article after checkout or login. On those pages the Supertab window may need one extra click ("Continue"), because the click in the banner happened on the previous page.</p>

            <h2>3. Add the snippet to every page</h2>
            <p>Paste it in the <code>&lt;head&gt;</code> of every page, in place of your current Usercentrics tags, before any other tag. Replace the three values. The snippet loads Supertab.js itself, only when it is needed, so there is no separate Supertab tag.</p>
            <table>
                <tr><th>Value</th><th>Where to find it</th></tr>
                <tr><td><code>test_client.xxxx</code></td><td>Step 1.3</td></tr>
                <tr><td><code>offering.xxxx</code></td><td>Step 1.2</td></tr>
                <tr><td><code>YOUR_SETTINGS_ID</code></td><td>Usercentrics Admin UI, your configuration</td></tr>
            </table>
            %(SNIPPET)s

            <h2>4. Test</h2>
            <ol>
                <li>Private window: the banner shows.</li>
                <li>"Reject and Subscribe" &rarr; sign up in the Supertab window &rarr; card <code>4242 4242 4242 4242</code>, any future date, any CVC.</li>
                <li>Banner closes. Reload: banner stays hidden.</li>
                <li>Second browser: "Log in" in the banner with the same Supertab account &rarr; banner closes.</li>
            </ol>

            <h2>5. The snippet, step by step</h2>
            %(WALK)s

            <h2>Events</h2>
            <div class="codebox"><button class="btn copy" onclick="copyCode(this)">Copy</button><pre><code>window.addEventListener('ucSupertab', function (e) {
  // e.detail.type: access | revoked | abandoned | no-access | error
  // e.detail.data: the entitlement { contentKey, expires } or the error
});
ucSupertab.getEntitlement();  // { contentKey, expires, checkedAt } or null
ucSupertab.subscribe();       // open checkout from your own button
ucSupertab.login();           // open Supertab login from your own link</code></pre></div>

            <h2>Limits</h2>
            <ul>
                <li>One Supertab Website per domain.</li>
                <li>The Supertab window opens from the click in the banner. Browsers that block it show a Supertab "Continue" link instead.</li>
                <li>Supertab webhooks are not needed. Use them only to sync purchases into your own systems (server endpoint required).</li>
            </ul>

            <h2>Native option: Supertab started by the CMP</h2>
            <p>Three stages. Each removes code from the script and the one undocumented dependency.</p>
            <table>
                <tr><th>Stage</th><th>Admin UI</th><th>CMP change</th><th>Script change</th></tr>
                <tr><td>Today</td><td>Redirect URL fields: <code>https://www.yoursite.com/#supertab-subscribe</code>, <code>.../#supertab-login</code></td><td>None</td><td>This guide. Part 8 relies on the hash navigation %(NP)s</td></tr>
                <tr><td>A. Event instead of redirect</td><td>Same fields, value <code>#onUcSupertabSubscribeClick</code> and <code>#onUcSupertabLoginClick</code></td><td>Apply the documented <code>#onUc&hellip;Click</code> anchor convention (today used for the privacy policy and imprint links) to the two Consent or Pay fields: no navigation, fire a window event. Verified: not supported for these fields in CMP 4.37.0.</td><td>Part 8 becomes two listeners:<br><code>addEventListener('onUcSupertabSubscribeClick', subscribe)</code><br><code>addEventListener('onUcSupertabLoginClick', login)</code></td></tr>
                <tr><td>B. Subscriber API on web</td><td>No change</td><td>Web versions of the App SDK functions <code>notifySubscribeSuccess</code> and <code>notifySubscriptionLapsed</code></td><td>Part 5: <code>grant</code> calls <code>notifySubscribeSuccess()</code> instead of deny, save and close. <code>revoke</code> calls <code>notifySubscriptionLapsed()</code>.</td></tr>
                <tr><td>C. Payment provider in the Admin UI</td><td>New fields: provider (Supertab), client ID, offering ID(s)</td><td>The CMP loads Supertab, opens checkout and login, and checks the entitlement before showing the banner</td><td>No script. The publisher only enters the IDs.</td></tr>
            </table>
            <p>Sources: <a href="%(UC)sconsent-or-pay">Consent or Pay</a>, <a href="%(UC)sconsent-or-pay-app-sdk">Consent or Pay for the App SDK</a>, <a href="%(UC)sweb-cmp-v2-events">anchor custom events</a>.</p>
        </div>
    </main>

    <footer>Test implementation by Usercentrics. Supertab documentation: <a href="https://docs.supertab.co">docs.supertab.co</a></footer>

    <script>
    function copyCode(btn) {
        var text = btn.parentElement.querySelector('code').innerText;
        navigator.clipboard.writeText(text).then(function () {
            btn.textContent = 'Copied';
            setTimeout(function () { btn.textContent = 'Copy'; }, 1500);
        });
    }
    </script>
</body>
</html>
''' % {'PUB': PUB, 'NP': NP, 'WALK': walk, 'UC': UC,
       'SNIPPET': '<div class="codebox"><button class="btn copy" onclick="copyCode(this)">Copy</button><pre><code>' + html.escape(SNIPPET) + '</code></pre></div>'}
open(root + '/guide.html', 'w').write(page)

# demo pages run the same snippet, with the demo IDs
demo = src.replace('test_client.xxxx', DEMO_CLIENT).replace('offering.xxxx', DEMO_OFFERING)
inline = '    <!-- supertab-connector:start -->\n    <script>\n' + '\n'.join(('    ' + l) if l else l for l in demo.rstrip().split('\n')) + '\n    </script>\n    <!-- supertab-connector:end -->'
for name in ['index.html', 'login.html']:
    p = root + '/' + name
    s = open(p).read()
    a = s.index('    <!-- supertab-connector:start -->'); z = s.index('<!-- supertab-connector:end -->') + len('<!-- supertab-connector:end -->')
    open(p, 'w').write(s[:a] + inline + s[z:])
print('parts', sorted(parts), 'chars', len(page))
