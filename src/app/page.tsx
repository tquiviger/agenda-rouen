import Magazine from "@/components/Magazine";
import SiteFooter from "@/components/SiteFooter";
import { loadEvents } from "@/lib/data";
import { parisToday } from "@/lib/dates";

export const dynamic = "force-static";

export default async function Home() {
  const { events, generated_at, sources } = await loadEvents();

  return (
    <div className="mx-auto flex min-h-dvh max-w-6xl flex-col px-4 sm:px-8">
      <main className="flex-1 pb-16">
        <Magazine events={events} buildDay={parisToday(new Date(generated_at))} />
      </main>
      <SiteFooter generatedAt={generated_at} sources={sources} />
    </div>
  );
}
