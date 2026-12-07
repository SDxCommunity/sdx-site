import HeroSection from "./components/HeroSection";
import LoadingStinger from "./components/LoadingStinger";

export default function Home() {
  return (
    <main className="pt-16">
      {/* Mounted here, not in the layout, so the chapter sites keep their own entrance. */}
      <LoadingStinger />
      <HeroSection />
    </main>
  );
}
