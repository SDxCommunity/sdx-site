import HeroSection from "./components/HeroSection";
import LoadingStinger from "./components/LoadingStinger";
import WhatWeDo from "./components/home/WhatWeDo";

/**
 * The home page, one section per line. Each line is either a part of the previous page
 * (HeroSection with a `part`) or its replacement from the redesign.
 */
export default function Home() {
  return (
    <main className="pt-16">
      {/* Mounted here, not in the layout, so the chapter sites keep their own entrance. */}
      <LoadingStinger />
      <HeroSection part="hero" />
      <WhatWeDo />
      <HeroSection part="community" />
      <HeroSection part="cta" />
    </main>
  );
}
