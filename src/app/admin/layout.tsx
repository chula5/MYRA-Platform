import { redirect } from 'next/navigation'
import { createServerClient } from '@/lib/supabase-server'
import ScrollToTop from '@/components/admin/ScrollToTop'
import { NOINDEX } from '@/lib/site'

export const metadata = { ...NOINDEX }

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const supabase = await createServerClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  // Both conditions must pass: valid session AND user ID matches ADMIN_USER_ID
  if (!user || user.id !== process.env.ADMIN_USER_ID) {
    redirect('/')
  }

  return (
    <div className="min-h-screen bg-[#FAFAF8]">
      {/* Admin navigation bar */}
      <nav className="bg-[#0A0A0A] text-white px-10 h-14 flex items-center justify-between gap-8">
        <a href="/admin" className="text-[11px] tracking-[0.113em] hover:text-white/70 transition-colors duration-300 flex-shrink-0">MYRA ADMIN STUDIO</a>
        <div className="flex items-center gap-5 overflow-x-auto [&>a]:flex-shrink-0">
          <a
            href="/admin"
            className="text-[11px] tracking-[0.09em] text-white/70 hover:text-white transition-colors duration-300"
          >
            DASHBOARD
          </a>
          <a
            href="/admin/items"
            className="text-[11px] tracking-[0.09em] text-white/70 hover:text-white transition-colors duration-300"
          >
            ITEMS
          </a>
          <a
            href="/admin/stock-impact"
            className="text-[11px] tracking-[0.09em] text-white/70 hover:text-white transition-colors duration-300"
          >
            STOCK
          </a>
          <a
            href="/admin/sales"
            className="text-[11px] tracking-[0.09em] text-white/70 hover:text-white transition-colors duration-300"
          >
            SALES
          </a>
          <a
            href="/admin/projects"
            className="text-[11px] tracking-[0.09em] text-white/70 hover:text-white transition-colors duration-300"
          >
            PROJECTS
          </a>
          <a
            href="/admin/composer"
            className="text-[11px] tracking-[0.09em] text-white/70 hover:text-white transition-colors duration-300"
          >
            COMPOSER
          </a>
          <a
            href="/admin/outfit-review"
            className="text-[11px] tracking-[0.09em] text-white/70 hover:text-white transition-colors duration-300"
          >
            OUTFIT REVIEW
          </a>
          <a
            href="/admin/pipeline"
            className="text-[11px] tracking-[0.09em] text-white/70 hover:text-white transition-colors duration-300"
          >
            PIPELINE
          </a>
          <a
            href="/admin/stylists"
            className="text-[11px] tracking-[0.09em] text-white/70 hover:text-white transition-colors duration-300"
          >
            STYLISTS
          </a>
          <a
            href="/admin/private-stylist"
            className="text-[11px] tracking-[0.09em] text-white/70 hover:text-white transition-colors duration-300"
          >
            PRIVATE STYLIST
          </a>
          <a
            href="/admin/wardrobe"
            className="text-[11px] tracking-[0.09em] text-white/70 hover:text-white transition-colors duration-300"
          >
            WARDROBE
          </a>
          <a
            href="/studio/taste"
            className="text-[11px] tracking-[0.09em] text-white/70 hover:text-white transition-colors duration-300"
          >
            TASTE INSPECTOR
          </a>
          <a
            href="/admin/audit"
            className="text-[11px] tracking-[0.09em] text-white/70 hover:text-white transition-colors duration-300"
          >
            AUDIT
          </a>
          <a
            href="/admin/extra-styles"
            className="text-[11px] tracking-[0.09em] text-white/70 hover:text-white transition-colors duration-300"
          >
            EXTRA STYLES
          </a>
          <a
            href="/admin/vectors"
            className="text-[11px] tracking-[0.09em] text-white/70 hover:text-white transition-colors duration-300"
          >
            VECTORS
          </a>
          <a
            href="/admin/style-brain"
            className="text-[11px] tracking-[0.09em] text-white/70 hover:text-white transition-colors duration-300"
          >
            STYLE BRAIN
          </a>
          <a
            href="/admin/the-edit"
            className="text-[11px] tracking-[0.09em] text-white/70 hover:text-white transition-colors duration-300"
          >
            THE EDIT
          </a>
          <a
            href="/admin/picks"
            className="text-[11px] tracking-[0.09em] text-white/70 hover:text-white transition-colors duration-300"
          >
            OUR PICKS
          </a>
          <a
            href="/admin/social"
            className="text-[11px] tracking-[0.09em] text-white/70 hover:text-white transition-colors duration-300"
          >
            SOCIAL
          </a>
          <a
            href="/admin/instagram"
            className="text-[11px] tracking-[0.09em] text-white/70 hover:text-white transition-colors duration-300"
          >
            INSTAGRAM
          </a>
          <a
            href="/admin/early-access"
            className="text-[11px] tracking-[0.09em] text-white/70 hover:text-white transition-colors duration-300"
          >
            EARLY ACCESS
          </a>
          <a
            href="/admin/brand-logos"
            className="text-[11px] tracking-[0.09em] text-white/70 hover:text-white transition-colors duration-300"
          >
            BRAND LOGOS
          </a>
          <a
            href="/admin/ingest"
            className="text-[11px] tracking-[0.09em] text-white/70 hover:text-white transition-colors duration-300"
          >
            INGEST
          </a>
          <a
            href="/admin/ingest-compose"
            className="text-[11px] tracking-[0.09em] text-white/70 hover:text-white transition-colors duration-300"
          >
            ADD &amp; COMPOSE
          </a>
          <a
            href="/admin/collections"
            className="text-[11px] tracking-[0.09em] text-white/70 hover:text-white transition-colors duration-300"
          >
            COLLECTIONS
          </a>
          <a
            href="/admin/brand-watch"
            className="text-[11px] tracking-[0.09em] text-white/70 hover:text-white transition-colors duration-300"
          >
            BRAND WATCH
          </a>
          <a
            href="/admin/second-hand"
            className="text-[11px] tracking-[0.09em] text-white/70 hover:text-white transition-colors duration-300"
          >
            SECOND-HAND
          </a>
          <a
            href="/admin/runway-search"
            className="text-[11px] tracking-[0.09em] text-white/70 hover:text-white transition-colors duration-300"
          >
            RUNWAY SEARCH
          </a>
          <a
            href="/admin/applications"
            className="text-[11px] tracking-[0.09em] text-white/70 hover:text-white transition-colors duration-300"
          >
            APPLICATIONS
          </a>
          <a
            href="/admin/new-brands"
            className="text-[11px] tracking-[0.09em] text-white/70 hover:text-white transition-colors duration-300"
          >
            NEW BRANDS
          </a>
          <a
            href="/admin/signups"
            className="text-[11px] tracking-[0.09em] text-white/70 hover:text-white transition-colors duration-300"
          >
            SIGN UPS
          </a>
          <a
            href="/admin/people"
            className="text-[11px] tracking-[0.09em] text-white/70 hover:text-white transition-colors duration-300"
          >
            PEOPLE
          </a>
          <a
            href="/admin/commissions"
            className="text-[11px] tracking-[0.09em] text-white/70 hover:text-white transition-colors duration-300"
          >
            COMMISSIONS
          </a>
          <a
            href="/admin/ad-spend"
            className="text-[11px] tracking-[0.09em] text-white/70 hover:text-white transition-colors duration-300"
          >
            AD SPEND
          </a>
          <a
            href="/admin/analytics"
            className="text-[11px] tracking-[0.09em] text-white/70 hover:text-white transition-colors duration-300"
          >
            ANALYTICS
          </a>
          <a
            href="/admin/signup-preferences"
            className="text-[11px] tracking-[0.09em] text-white/70 hover:text-white transition-colors duration-300"
          >
            PREFERENCES
          </a>
          <a
            href="/admin/product-view"
            className="text-[11px] tracking-[0.09em] text-white/70 hover:text-white transition-colors duration-300"
          >
            PRODUCT VIEW
          </a>
          <a
            href="/admin/merchants"
            className="text-[11px] tracking-[0.09em] text-[#C4A882] hover:text-white transition-colors duration-300"
          >
            MERCHANTS
          </a>
          <a
            href="/admin/ledger"
            className="text-[11px] tracking-[0.09em] text-[#C4A882] hover:text-white transition-colors duration-300"
          >
            LEDGER
          </a>
          <a
            href="/admin/reconciliation"
            className="text-[11px] tracking-[0.09em] text-[#C4A882] hover:text-white transition-colors duration-300"
          >
            RECONCILE
          </a>
          <a
            href="/admin/webhook-log"
            className="text-[11px] tracking-[0.09em] text-[#C4A882] hover:text-white transition-colors duration-300"
          >
            WEBHOOK LOG
          </a>
          <a
            href="/admin/applications/brands"
            className="text-[11px] tracking-[0.09em] text-[#C4A882] hover:text-white transition-colors duration-300"
          >
            BRAND APPLICATIONS
          </a>
          <a
            href="/"
            className="text-[11px] tracking-[0.09em] text-white/50 hover:text-white transition-colors duration-300"
          >
            ← FRONT END
          </a>
        </div>
      </nav>

      <div className="max-w-[1440px] mx-auto px-10 py-10">
        {children}
      </div>
      <ScrollToTop />
    </div>
  )
}
