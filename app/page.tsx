import Hero from "@/components/Hero";
import About from "@/components/About";
import Experience from "@/components/Experience";
import { involvements } from "@/lib/content";
import Education from "@/components/Education";
import Publications from "@/components/Publications";
// import Projects from "@/components/Projects";
import Footer from "@/components/Footer";
import SectionCounter from "@/components/SectionCounter";

export default function Home() {
  return (
    <div className="relative flex flex-1 flex-col">
      <link
        rel="preload"
        href="/models/so101/so101.bin.gz"
        as="fetch"
        crossOrigin="anonymous"
      />
      <SectionCounter />
      <main className="mx-auto w-full max-w-3xl px-6 sm:px-8">
        <Hero />
        <About />
        <Experience />
        <Publications />
        <Experience id="involvements" entries={involvements} />
        <Education />
        {/* <Projects /> */}
      </main>
      <div className="mx-auto w-full max-w-3xl px-6 sm:px-8">
        <Footer />
      </div>
    </div>
  );
}
