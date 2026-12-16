import type { Metadata } from "next";
import { GameConsole } from "@/components/game-console";

export const metadata: Metadata = {
  title: "Órbita · Symmetry Explore",
  description: "Explora la Tierra, sus territorios y el relieve de Colombia con Symmetry Explore.",
};

type SearchParams = Record<string, string | string[] | undefined>;

export default async function ExplorePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const country = Array.isArray(params.country) ? params.country[0] : params.country;
  const initialCountry = country?.toLowerCase() === "colombia"
    ? { name: "Colombia", code: "CO", coordinates: [-73.7, 4.2] as [number, number] }
    : null;
  const satellite = Array.isArray(params.satellite) ? params.satellite[0] : params.satellite;
  return <GameConsole initialCountry={initialCountry} initialSatellite={satellite} />;
}
