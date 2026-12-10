import { permanentRedirect } from "next/navigation";

export default function LegacyGamePage() {
  permanentRedirect("/explore");
}
