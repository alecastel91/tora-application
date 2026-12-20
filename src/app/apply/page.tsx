"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useLanguage, isLanguageCode } from "@/contexts/LanguageContext";
import { AnimatePresence, motion } from "framer-motion";
import { IntroSplash } from "@/components/sections/infrared/IntroSplash";
import { ApplicationForm } from "@/components/sections/infrared/ApplicationForm";
import { Confirmation } from "@/components/sections/infrared/Confirmation";
import { WaveMesh } from "@/components/sections/home/WaveMesh";
import { ParallaxBackdrop } from "@/components/sections/home/ParallaxBackdrop";

type FlowState = "globe" | "form" | "confirmation";

function ApplyFlow() {
  // CTAs link to /apply?start=role to skip the globe intro and land straight
  // on the form's role-selection step; a bare /apply still shows the intro.
  // A link that already names the role (?role=Artist, from an offer email)
  // goes straight to the form too.
  const params = useSearchParams();
  const startAtForm = params.get("start") === "role" || !!params.get("role");
  const langParam = (params.get("lang") || "").toUpperCase();
  const { setLanguage } = useLanguage();
  const [view, setView] = useState<FlowState>(startAtForm ? "form" : "globe");
  const [formStep, setFormStep] = useState(0);
  const [showIntroContent, setShowIntroContent] = useState(false);

  // ?lang=jp (from the multilingual /founding CTAs) preselects the form
  // language. Write localStorage first: the provider's own restore effect runs
  // AFTER this child effect and re-reads it, so both land on the same value.
  useEffect(() => {
    if (isLanguageCode(langParam)) {
      try { localStorage.setItem("tora-language", langParam); } catch { /* non-fatal */ }
      setLanguage(langParam);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    // no bg-black on main: the body is already black, and the fixed ambient
    // layers (negative z) must stay visible through every flow state
    <main className="relative min-h-screen overflow-x-hidden overflow-y-auto font-sans selection:bg-infrared/30 selection:text-white">
      <ParallaxBackdrop />
      <WaveMesh opacity={0.35} />

      <AnimatePresence mode="wait">
        {view === "globe" && (
          <motion.div
            key="globe"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.5 }}
            className="absolute inset-0"
          >
            <IntroSplash
              onComplete={() => {}}
              onApply={() => setView("form")}
              onShowContent={setShowIntroContent}
              skipSplash
            />
          </motion.div>
        )}

        {view === "form" && (
          <motion.div
            key="form"
            initial={{ opacity: 0, x: 50, filter: "blur(5px)" }}
            animate={{ opacity: 1, x: 0, filter: "blur(0px)" }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.4 }}
            className="relative w-full min-h-screen"
          >
            <ApplicationForm
              onSubmit={() => setView("confirmation")}
              onStepChange={setFormStep}
            />
          </motion.div>
        )}

        {view === "confirmation" && (
          <motion.div
            key="confirmation"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.5 }}
            className="absolute inset-0"
          >
            <Confirmation />
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
}

export default function Apply() {
  // useSearchParams requires a Suspense boundary during prerender.
  return (
    <Suspense fallback={<main className="min-h-screen" />}>
      <ApplyFlow />
    </Suspense>
  );
}
