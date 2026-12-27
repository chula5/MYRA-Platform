// Under the occasions: the browser extension. The mirror image of
// OccasionsSection — same card, type sizes and spacing — with the picture on the
// left and the copy on the right. On a phone the copy comes first, as it does there.
export default function ExtensionSection() {
  return (
    <section className="relative w-full px-5 sm:px-[clamp(24px,5vw,120px)] py-[clamp(72px,10vw,220px)]">
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-center gap-12 xl:gap-[clamp(48px,6vw,160px)]">
        {/* Copy */}
        <div className="xl:order-2">
          <p className="text-[clamp(18px,1.4vw,36px)] tracking-[0.22em] text-[#7C838B] mb-5 sm:mb-7">THE EXTENSION</p>
          <h2 className="text-[#0A0A0A] font-semibold uppercase tracking-[0.01em] leading-[1.02] text-[clamp(34px,4.2vw,110px)]">
            YOUR STYLIST, ON EVERY SHOP
          </h2>
          <p className="mt-6 sm:mt-8 max-w-[62ch] text-[#4A4E57] font-medium tracking-[0.02em] leading-[1.45] text-[clamp(22px,2.2vw,54px)]">
            OPEN ANY PIECE AND MYRA SHOWS YOU HOW TO WEAR IT: THREE COMPLETE OUTFITS. NO NEW APP TO
            CHECK. SHE&rsquo;S THERE WHEN YOU&rsquo;RE ALREADY SHOPPING.
          </p>
        </div>

        {/* The extension open on a shop's page */}
        <div className="xl:order-1 myra-pearl rounded-[26px] shadow-[0_24px_70px_-20px_rgba(0,0,0,0.3)] p-3 sm:p-[clamp(24px,2.4vw,56px)]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/extension/on-every-shop.webp"
            alt="The MYRA extension open beside a lace-trimmed top on a shop's website, showing complete outfits to wear with it"
            width={2000}
            height={1465}
            loading="lazy"
            className="block w-full h-auto rounded-[8px] sm:rounded-[14px]"
          />
        </div>
      </div>
    </section>
  )
}
