import type { Metadata } from "next";
import { GameConsole, type CountrySelection, type DepartmentSelection } from "@/components/game-console";

export const metadata: Metadata = {
  title: "Visor territorial · Symmetry Explore",
  description: "Visor satelital y relieve para explorar un territorio.",
};

type SearchParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function coordinate(value: string | string[] | undefined) {
  const parsed = Number(first(value));
  return Number.isFinite(parsed) ? parsed : null;
}

export default async function ExploreInsidePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const countryName = first(params.country);
  const countryLng = coordinate(params.countryLng);
  const countryLat = coordinate(params.countryLat);
  const initialCountry: CountrySelection | null = countryName && countryLng !== null && countryLat !== null
    ? { name: countryName, code: first(params.countryCode) || undefined, coordinates: [countryLng, countryLat] }
    : null;

  const departmentName = first(params.department);
  const departmentCode = first(params.departmentCode);
  const departmentLng = coordinate(params.departmentLng);
  const departmentLat = coordinate(params.departmentLat);
  const initialDepartment: DepartmentSelection | null = departmentName && departmentCode && departmentLng !== null && departmentLat !== null
    ? { name: departmentName, code: departmentCode, coordinates: [departmentLng, departmentLat] }
    : null;

  return <GameConsole initialScreen="farm" initialCountry={initialCountry} initialDepartment={initialDepartment} />;
}
