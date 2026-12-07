import HeroSection from "./components/HeroSection";
import LoadingStinger from "./components/LoadingStinger";
import HomeHero from "./components/home/HomeHero";

/**
 * The home page, one section per line. Each line is either a part of the previous page
 * (HeroSection with a `part`) or its replacement from the redesign.
 */
export default function Home() {
  return (
    <main className="relative">
      {/* Mounted here, not in the layout, so the chapter sites keep their own entrance. */}
      <LoadingStinger />
      <HomeHero />
      <HeroSection part="what" />
      <HeroSection part="community" />
      <HeroSection part="cta" />
    </main>
  );
}
