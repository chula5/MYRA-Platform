import Link from 'next/link'

export const metadata = {
  title: 'Privacy Policy',
  description: 'How MYRA collects, uses and protects your information.',
  alternates: { canonical: '/privacy' },
}

export default function PrivacyPage() {
  return (
    <main className="min-h-screen bg-white px-6 sm:px-10 py-16">
      <div className="max-w-[760px] mx-auto">
        <Link href="/" className="text-[11px] tracking-[0.10em] text-[#6B6B6B] hover:text-[#4A4E57] transition-colors">
          ← MYRA
        </Link>

        <h1 className="text-[clamp(26px,4vw,38px)] tracking-[0.04em] text-[#4A4E57] mt-8 mb-2">PRIVACY POLICY</h1>
        <p className="text-[11px] tracking-[0.10em] text-[#A8A8A4] mb-10">LAST UPDATED: DECEMBER 2026</p>

        <div className="space-y-8 text-[12px] sm:text-[13px] tracking-[0.03em] leading-[1.8] text-[#4A4E57] normal-case [text-transform:none]">
          <section>
            <p>
              MYRA (&ldquo;MYRA&rdquo;, &ldquo;we&rdquo;, &ldquo;us&rdquo;) is a private styling service: complete
              outfits built around your taste, your size and what you already own. This policy explains what information we collect, how we use it, and the choices you have.
              By using MYRA&rsquo;s website or app you agree to this policy.
            </p>
          </section>

          <section>
            <h2 className="text-[14px] tracking-[0.06em] text-[#4A4E57] mb-3">INFORMATION WE COLLECT</h2>
            <ul className="list-disc pl-5 space-y-2">
              <li><strong>Account &amp; contact details</strong> — your email address when you join the waitlist or create an early-access login, and a password (stored securely, hashed, by our authentication provider).</li>
              <li><strong>Taste &amp; preference data</strong> — the brands, age range and outfits you select during sign-up, and the outfits you save or like, so we can personalise recommendations.</li>
              <li><strong>Usage data</strong> — pages viewed, buttons and links clicked (including click-throughs to retailer websites), and referral source, used to understand engagement and improve the product.</li>
              <li><strong>Technical data</strong> — basic device and browser information needed to deliver and secure the service.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-[14px] tracking-[0.06em] text-[#4A4E57] mb-3">MYRA FOR CHROME (THE MIRROR EXTENSION)</h2>
            <ul className="list-disc pl-5 space-y-2">
              <li><strong>What it reads</strong> — only the shop pages you open in Chrome that contain a product listing or a single product: the product names, prices, images and product links on that page. It does nothing on any other page, and it never reads what you type.</li>
              <li><strong>What it sends</strong> — those product details, with your signed MYRA member token, to MYRA (myraassistant.co.uk) so we can order the page to your taste and, if you ask, save a piece or build looks around it. We do not keep a history of the sites you visit.</li>
              <li><strong>What it keeps in your browser</strong> — your MYRA connection (a signed token and your first name) and the list of sites you have switched it off for. Nothing else. Disconnecting from the extension&rsquo;s menu removes the connection.</li>
              <li><strong>What it is for</strong> — showing you the pieces you would wear first, and nothing unrelated. We do not sell or share this data, and we never use it to judge creditworthiness or for lending.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-[14px] tracking-[0.06em] text-[#4A4E57] mb-3">MYRA AND YOUR GOOGLE ACCOUNT (GMAIL)</h2>
            <p className="mb-3">
              Connecting your Gmail is optional. You choose it in MYRA (Dressing Room &rarr; Email Finds &rarr; Gmail),
              Google asks you to approve the permission, and you can disconnect at any time from MYRA or from your
              Google Account&rsquo;s security page. MYRA asks Google for two things only: read-only access to Gmail
              (<code>gmail.readonly</code>) and your Google account&rsquo;s email address (<code>userinfo.email</code>),
              so we can show you which inbox is connected.
            </p>
            <ul className="list-disc pl-5 space-y-2">
              <li><strong>What MYRA accesses</strong> — MYRA searches your inbox only for order confirmations, receipts, dispatch and delivery emails from fashion brands and retailers, and reads those messages. No other mail is opened. MYRA never sends, modifies, labels or deletes mail.</li>
              <li><strong>How it is used</strong> — from each order email MYRA takes the garment name, brand, colour, size, price, product image and product link, and adds the piece to your MYRA wardrobe so outfits can be built around what you own. That is the only use. Google data is never used for advertising, never used to judge creditworthiness or for lending, never sold, and never read by a human except with your permission, for support or security, or as the law requires.</li>
              <li><strong>Who it is shared with</strong> — only the service providers that run this feature for MYRA, under contract and only to provide it to you: <strong>Anthropic</strong> (the Claude AI model reads the order email to pick out the garment details), <strong>OpenAI</strong> (for a second-hand marketplace photo, places the garment on a clean white background), <strong>Cloudinary</strong> (stores the piece&rsquo;s picture), <strong>Supabase</strong> (our database) and <strong>Vercel</strong> (our hosting). Nothing is shared with advertisers, data brokers or anyone else.</li>
              <li><strong>No AI training</strong> — Google user data is never used to develop, improve or train general AI or machine-learning models, by MYRA or by anyone else; it only shapes your own styling (the taste MYRA learns for you alone). Anthropic and OpenAI do not train their models on data sent through their business APIs, and MYRA does not opt in to any such use.</li>
              <li><strong>How it is protected</strong> — every connection to and from MYRA is encrypted (HTTPS/TLS). The key Google gives MYRA to read your inbox is stored encrypted (AES-256-GCM), is used only by MYRA&rsquo;s servers, and is never shown in the app or sent to your device. Access to MYRA&rsquo;s systems is limited to the people who run it.</li>
              <li><strong>How long it is kept</strong> — the emails themselves are never stored; MYRA keeps only the garment details it found. Disconnecting Gmail revokes MYRA&rsquo;s access with Google and deletes the connection and its key straight away. The garment details stay in your wardrobe until you remove them, ask us to delete them, or delete your account (YOU &rarr; Delete your account), which deletes them and everything else we hold about you.</li>
              <li><strong>Limited Use</strong> — MYRA&rsquo;s use and transfer to any other app of information received from Google APIs will adhere to the <a href="https://developers.google.com/terms/api-services-user-data-policy" className="underline underline-offset-2" target="_blank" rel="noopener noreferrer">Google API Services User Data Policy</a>, including the Limited Use requirements. The use of raw or derived user data received from Google Workspace APIs will adhere to the Google User Data Policy, including the Limited Use requirements.</li>
            </ul>
            <p className="mt-3">
              <strong>Your iPhone calendar</strong> is separate and does not go through Google. If you allow it in the
              MYRA iPhone app, the app reads your upcoming events (title, date, time and location) on your phone and
              keeps only the ones worth dressing for. Turn it off at any time in Settings → MYRA → Calendars.
            </p>
          </section>

          <section>
            <h2 className="text-[14px] tracking-[0.06em] text-[#4A4E57] mb-3">HOW WE USE IT</h2>
            <ul className="list-disc pl-5 space-y-2">
              <li>To provide and personalise MYRA — curating outfits and recommendations to your taste.</li>
              <li>To operate the waitlist and early-access programme and contact you about access and launch.</li>
              <li>To understand which outfits, brands and items are popular and improve our curation.</li>
              <li>To maintain the security and reliability of the service.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-[14px] tracking-[0.06em] text-[#4A4E57] mb-3">HOW IT&rsquo;S STORED &amp; SHARED</h2>
            <p>
              Your data is stored using <strong>Supabase</strong> (our database and authentication provider) and{' '}
              <strong>Vercel</strong> (our hosting), with pictures on <strong>Cloudinary</strong>. To build and check
              looks we use AI service providers (<strong>Anthropic</strong> and <strong>OpenAI</strong>), which
              process data on our behalf and do not train their models on it. All of them act only on our
              instructions. Data is encrypted in transit, and you can delete your account at any time from YOU in the
              app, which deletes your data. When you click through to shop an item you are
              taken to a third-party retailer, whose own privacy policy then applies. We do <strong>not</strong> sell
              your personal information.
            </p>
          </section>

          <section>
            <h2 className="text-[14px] tracking-[0.06em] text-[#4A4E57] mb-3">YOUR CHOICES &amp; RIGHTS</h2>
            <p>
              You can request access to, correction of, or deletion of your personal data at any time. Depending on
              your location you may have additional rights under laws such as the UK GDPR. To make a request, contact
              us using the details below.
            </p>
          </section>

          <section>
            <h2 className="text-[14px] tracking-[0.06em] text-[#4A4E57] mb-3">CHILDREN</h2>
            <p>MYRA is intended for adults and is not directed at children under 16.</p>
          </section>

          <section>
            <h2 className="text-[14px] tracking-[0.06em] text-[#4A4E57] mb-3">CHANGES</h2>
            <p>We may update this policy from time to time. Material changes will be reflected by the date above.</p>
          </section>

          <section>
            <h2 className="text-[14px] tracking-[0.06em] text-[#4A4E57] mb-3">CONTACT</h2>
            <p>
              Questions or requests? Email us at{' '}
              <a href="mailto:chloe@myraassistant.co.uk" className="underline underline-offset-2">chloe@myraassistant.co.uk</a>.
            </p>
          </section>
        </div>
      </div>
    </main>
  )
}
