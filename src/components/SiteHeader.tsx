import Link from "next/link";

/** Logo back to the agenda, for pages other than the agenda (whose logo resets its filters instead). */
export default function SiteHeader() {
  return (
    <header className="flex h-[4.5rem] items-center pt-2">
      <Link href="/" className="headline text-2xl tracking-wide">
        Rouen<span className="text-accent">/</span>Sorties
      </Link>
    </header>
  );
}
