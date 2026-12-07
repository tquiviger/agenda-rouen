import EventList from "@/components/EventList";
import { loadEvents } from "@/lib/data";

export const dynamic = "force-static";

export default async function Home() {
  const { events, generated_at } = await loadEvents();

  return (
    <div className="min-h-screen bg-atmosphere">
      <EventList events={events} generatedAt={generated_at} />
    </div>
  );
}
